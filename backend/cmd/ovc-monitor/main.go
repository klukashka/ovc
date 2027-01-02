package main

import (
	"ovc/backend/internal/adapters/clock"

	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/netip"
	"os"
	"ovc/backend/internal/core"
	"path/filepath"
	"regexp"
	"runtime"
	"runtime/debug"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"golang.org/x/sys/unix"
)

var errDenied = errors.New("invalid monitor configuration")
var dnsName = regexp.MustCompile(`^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$`)

type config struct {
	bind                            netip.AddrPort
	peer                            netip.Addr
	cert, key, input, assets, fonts string
	name                            string
}

func private(ip netip.Addr) bool { return ip.Is4() && (ip.IsLoopback() || ip.IsPrivate()) }
func settings(args []string) (config, error) {
	if len(args) != 7 && len(args) != 8 {
		return config{}, errDenied
	}
	bind, e := netip.ParseAddrPort(args[0])
	peer, f := netip.ParseAddr(args[1])
	if e != nil || f != nil || bind.Port() == 0 || !private(bind.Addr()) || !private(peer) || peer.IsLoopback() != bind.Addr().IsLoopback() {
		return config{}, errDenied
	}
	c := config{bind: bind, peer: peer, cert: args[2], key: args[3], input: args[4], assets: args[5], fonts: args[6]}
	if len(args) == 8 {
		c.name = args[7]
		if len(c.name) > 253 || !dnsName.MatchString(c.name) {
			return config{}, errDenied
		}
	}
	return c, nil
}
func security(c config) (*tls.Config, error) {
	pair, err := tls.LoadX509KeyPair(c.cert, c.key)
	if err != nil || pair.Leaf == nil || pair.Leaf.VerifyHostname(c.bind.Addr().String()) != nil {
		return nil, errDenied
	}
	if c.name != "" && !slices.Contains(pair.Leaf.DNSNames, c.name) {
		return nil, errDenied
	}
	return &tls.Config{Certificates: []tls.Certificate{pair}, MinVersion: tls.VersionTLS13, SessionTicketsDisabled: true}, nil
}

type asset struct {
	mime string
	body []byte
}

func readAsset(path string) ([]byte, error) { return readRegular(path, 1<<20) }
func readRegular(path string, limit int64) ([]byte, error) {
	dir, err := unix.Open(filepath.Dir(path), unix.O_RDONLY|unix.O_DIRECTORY|unix.O_NOFOLLOW|unix.O_CLOEXEC, 0)
	if err != nil {
		return nil, errDenied
	}
	name := filepath.Base(path)
	fd, openErr := unix.Openat(dir, name, unix.O_RDONLY|unix.O_NOFOLLOW|unix.O_NONBLOCK|unix.O_CLOEXEC, 0)
	dirCloseErr := unix.Close(dir)
	if openErr != nil || fd < 0 {
		return nil, errors.Join(errDenied, dirCloseErr)
	}
	if dirCloseErr != nil {
		return nil, errors.Join(errDenied, dirCloseErr, unix.Close(fd))
	}
	f := os.NewFile(uintptr(fd), name)
	opened, statErr := f.Stat()
	if statErr != nil || !opened.Mode().IsRegular() || opened.Size() > limit {
		return nil, errors.Join(errDenied, f.Close())
	}
	b, readErr := io.ReadAll(io.LimitReader(f, limit+1))
	if closeErr := f.Close(); readErr != nil || closeErr != nil || int64(len(b)) > limit {
		return nil, errDenied
	}
	return b, nil
}
func assets(c config) (map[string]asset, error) {
	files := map[string]asset{}
	for name, mime := range map[string]string{"index.html": "text/html; charset=utf-8", "style.css": "text/css", "panel.js": "text/javascript", "favicon.svg": "image/svg+xml"} {
		path := filepath.Join(c.assets, name)
		if name == "favicon.svg" {
			path = filepath.Join(c.assets, "..", "..", "frontend", "public", name)
		}
		buf, err := readAsset(path)
		if err != nil {
			return nil, errDenied
		}
		key := "/" + name
		if name == "index.html" {
			key = "/"
		}
		files[key] = asset{mime, buf}
	}
	for _, letters := range []string{"latin", "cyrillic"} {
		for _, weight := range []string{"400", "500", "600"} {
			name := "golos-text-" + letters + "-" + weight + "-normal.woff2"
			buf, err := readAsset(filepath.Join(c.fonts, name))
			if err != nil {
				return nil, errDenied
			}
			files["/"+name] = asset{"font/woff2", buf}
		}
	}
	return files, nil
}
func authority(host, bind, name string) bool {
	if host == bind || host+":443" == bind {
		return true
	}
	return name != "" && (strings.EqualFold(host, name) || strings.EqualFold(host, name+":443"))
}

func viewer(bind, name string, files map[string]asset, data *cache) http.Handler {

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id := core.NewRandomID()
		ctx := core.WithRequestID(r.Context(), id)
		w.Header().Set("X-Request-ID", id)
		defer func() {
			if recovered := recover(); recovered != nil {
				if err, ok := recovered.(error); ok && errors.Is(err, http.ErrAbortHandler) {
					panic(http.ErrAbortHandler)
				}
				core.LogPanic(ctx, slog.Default(), "monitor.http", fmt.Sprintf("%T", recovered))
				panic(http.ErrAbortHandler)
			}
		}()
		h := w.Header()
		h.Set("Cache-Control", "no-store")
		h.Set("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Cross-Origin-Resource-Policy", "same-origin")
		site := r.Header.Get("Sec-Fetch-Site")
		if !authority(r.Host, bind, name) || r.Method != "GET" || r.RequestURI != r.URL.Path || r.ContentLength != 0 || r.TLS == nil || site != "" && site != "none" && site != "same-origin" {
			w.WriteHeader(403)
			return
		}
		a, ok := files[r.URL.Path]
		if r.URL.Path == "/history" || r.URL.Path == "/sfu-history" {
			now := (clock.System{}).Now()
			p := data.history.Load()
			if r.URL.Path == "/sfu-history" {
				p = data.sfuHistory.Load()
			}
			if !data.latest.Load().valid(now) || !p.validAt(now.Unix()) || p.body == nil {
				w.WriteHeader(503)
				return
			}
			h.Set("X-Remaining-Ms", strconv.FormatInt(time.Unix(p.until, 0).Sub(now).Milliseconds(), 10))
			a, ok = asset{"application/json", p.body}, true
		}
		if r.URL.Path == "/snapshot" {
			s := data.latest.Load()
			now := (clock.System{}).Now()
			if !s.valid(now) {
				w.WriteHeader(503)
				return
			}
			body, webRemaining, apiRemaining := s.response(now, r.Header.Get("X-OVC-Web-TTL") == "1", r.Header.Get("X-OVC-API-TTL") == "1")
			if body == nil {
				w.WriteHeader(503)
				return
			}
			if video := data.current.Load(); video.validAt(now.Unix()) {
				h.Set("X-OVC-Video", string(video.body))
				h.Set("X-Video-Remaining-Ms", strconv.FormatInt(time.Unix(video.until, 0).Sub(now).Milliseconds(), 10))
			}
			if quality := data.sfu.Load(); quality.validAt(now.Unix()) {
				h.Set("X-OVC-SFU", string(quality.body))
				h.Set("X-SFU-Remaining-Ms", strconv.FormatInt(time.Unix(quality.until, 0).Sub(now).Milliseconds(), 10))
			}
			if webRemaining > 0 {
				h.Set("X-Web-Remaining-Ms", strconv.FormatInt(webRemaining.Milliseconds(), 10))
			}
			if apiRemaining > 0 {
				h.Set("X-API-Remaining-Ms", strconv.FormatInt(apiRemaining.Milliseconds(), 10))
			}
			h.Set("X-Remaining-Ms", strconv.FormatInt((freshness-now.Sub(s.at)).Milliseconds(), 10))
			a, ok = asset{"application/json", body}, true
		}
		if !ok {
			w.WriteHeader(404)
			return
		}
		h.Set("Content-Type", a.mime)
		if _, err := w.Write(a.body); err != nil {
			slog.ErrorContext(ctx, "monitor.request.failed", "kind", "write")
			panic(http.ErrAbortHandler)
		}
	})
}

type bounded struct {
	net.Listener
	peer  netip.Addr
	slots chan struct{}
}
type counted struct {
	net.Conn
	once    sync.Once
	release func()
}

func (c *counted) Close() error { err := c.Conn.Close(); c.once.Do(c.release); return err }
func (b *bounded) Accept() (net.Conn, error) {
	for {
		c, err := b.Listener.Accept()
		if err != nil {
			return nil, err
		}
		if remote, ok := c.RemoteAddr().(*net.TCPAddr); ok && remote.AddrPort().Addr().Unmap() == b.peer {
			select {
			case b.slots <- struct{}{}:
				return &counted{Conn: c, release: func() { <-b.slots }}, nil
			default:
			}
		}
		if err := c.Close(); err != nil {
			return nil, err
		}
	}
}
func server(c config, data *cache, logging *core.Logging) (*http.Server, error) {
	tc, err := security(c)
	if err != nil {
		return nil, err
	}
	files, err := assets(c)
	if err != nil {
		return nil, err
	}
	return &http.Server{TLSConfig: tc, Handler: viewer(c.bind.String(), c.name, files, data), ErrorLog: logging.ServerErrorLog("monitor.http.error"), ReadTimeout: 4 * time.Second, ReadHeaderTimeout: 3 * time.Second, WriteTimeout: 5 * time.Second, IdleTimeout: 15 * time.Second, MaxHeaderBytes: 8192}, nil
}
func run(logging *core.Logging) error {
	c, err := settings(os.Args[1:])
	if err != nil {
		return err
	}
	data := new(cache)
	srv, err := server(c, data, logging)
	if err != nil {
		return err
	}
	listener, err := (&net.ListenConfig{}).Listen(context.Background(), "tcp4", c.bind.String())
	if err != nil {
		return err
	}
	done := make(chan struct{})
	defer close(done)
	slog.Info("monitor.started")
	core.Go(context.Background(), logging.Logger, "monitor.collect", func(ctx context.Context) { data.collect(c.input, done) })
	return srv.Serve(tls.NewListener(&bounded{listener, c.peer, make(chan struct{}, 16)}, srv.TLSConfig))
}
func execute() int {
	logging := core.NewLogging(os.Stderr, slog.LevelInfo, core.LogFormatJSON)
	slog.SetDefault(logging.Logger.With("component", "monitor"))
	code := 0
	if run(logging) != nil {
		slog.Error("monitor.stopped", "kind", "startup_or_listener")
		code = 1
	}
	if err := logging.Close(); err != nil {
		return 1
	}
	return code
}

func main() {
	runtime.GOMAXPROCS(1)
	debug.SetMemoryLimit(48 << 20)
	os.Exit(execute())
}
