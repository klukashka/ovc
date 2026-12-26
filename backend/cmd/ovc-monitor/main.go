package main

import (
	"ovc/backend/internal/adapters/clock"

	"bytes"
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/pem"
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
	"strconv"
	"sync"
	"time"
)

var errDenied = errors.New("invalid monitor configuration")

type config struct {
	bind                                       netip.AddrPort
	peer                                       netip.Addr
	cert, key, ca, owner, input, assets, fonts string
}

func private(ip netip.Addr) bool { return ip.Is4() && (ip.IsLoopback() || ip.IsPrivate()) }
func settings(args []string) (config, error) {
	if len(args) != 9 {
		return config{}, errDenied
	}
	bind, e := netip.ParseAddrPort(args[0])
	peer, f := netip.ParseAddr(args[1])
	if e != nil || f != nil || bind.Port() == 0 || !private(bind.Addr()) || !private(peer) || peer.IsLoopback() != bind.Addr().IsLoopback() {
		return config{}, errDenied
	}
	return config{bind, peer, args[2], args[3], args[4], args[5], args[6], args[7], args[8]}, nil
}
func security(c config) (*tls.Config, error) {
	pair, err := tls.LoadX509KeyPair(c.cert, c.key)
	if err != nil || pair.Leaf == nil || pair.Leaf.VerifyHostname(c.bind.Addr().String()) != nil {
		return nil, errDenied
	}
	roots := x509.NewCertPool()
	ca, err := os.ReadFile(c.ca)
	if err != nil || !roots.AppendCertsFromPEM(ca) {
		return nil, errDenied
	}
	owner, err := os.ReadFile(c.owner)
	if err != nil {
		return nil, errDenied
	}
	block, rest := pem.Decode(owner)
	if block == nil || block.Type != "CERTIFICATE" || len(bytes.TrimSpace(rest)) != 0 {
		return nil, errDenied
	}
	leaf, err := x509.ParseCertificate(block.Bytes)
	if err != nil || leaf.IsCA {
		return nil, errDenied
	}
	if _, err = leaf.Verify(x509.VerifyOptions{Roots: roots, KeyUsages: []x509.ExtKeyUsage{x509.ExtKeyUsageClientAuth}}); err != nil {
		return nil, errDenied
	}
	return &tls.Config{Certificates: []tls.Certificate{pair}, ClientCAs: roots, ClientAuth: tls.RequireAndVerifyClientCert, MinVersion: tls.VersionTLS13, SessionTicketsDisabled: true, VerifyConnection: func(cs tls.ConnectionState) error {
		if len(cs.VerifiedChains) == 0 || len(cs.PeerCertificates) == 0 || !bytes.Equal(cs.PeerCertificates[0].Raw, leaf.Raw) {
			return errDenied
		}
		return nil
	}}, nil
}

type asset struct {
	mime string
	body []byte
}

func readAsset(path string) ([]byte, error) { return readRegular(path, 1<<20) }
func readRegular(path string, limit int64) ([]byte, error) {
	dir, err := os.OpenRoot(filepath.Dir(path))
	if err != nil {
		return nil, errDenied
	}
	b, readErr := readFrom(dir, filepath.Base(path), limit)
	if closeErr := dir.Close(); readErr != nil || closeErr != nil {
		return nil, errDenied
	}
	return b, nil
}

func readFrom(dir *os.Root, name string, limit int64) ([]byte, error) {
	info, err := dir.Lstat(name)
	if err != nil || !info.Mode().IsRegular() || info.Size() > limit {
		return nil, errDenied
	}
	f, err := dir.Open(name)
	if err != nil {
		return nil, errDenied
	}
	opened, statErr := f.Stat()
	if statErr != nil || !os.SameFile(info, opened) {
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
func authority(host, bind string) bool {
	return host == bind || host+":443" == bind
}

var validID = regexp.MustCompile(`^[A-Za-z0-9._-]{1,64}$`)

func viewer(bind string, files map[string]asset, data *cache) http.Handler {

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id := core.NewRandomID()
		if ids := r.Header.Values("X-Request-ID"); len(ids) == 1 && validID.MatchString(ids[0]) {
			id = ids[0]
		}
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
		if !authority(r.Host, bind) || r.Method != "GET" || r.RequestURI != r.URL.Path || r.ContentLength != 0 || r.TLS == nil || len(r.TLS.VerifiedChains) == 0 || !(clock.System{}).Now().Before(r.TLS.VerifiedChains[0][0].NotAfter) || site != "" && site != "none" && site != "same-origin" {
			w.WriteHeader(403)
			return
		}
		a, ok := files[r.URL.Path]
		if r.URL.Path == "/snapshot" {
			s := data.latest.Load()
			now := (clock.System{}).Now()
			if !s.valid(now) {
				w.WriteHeader(503)
				return
			}
			h.Set("X-Remaining-Ms", strconv.FormatInt((freshness-now.Sub(s.at)).Milliseconds(), 10))
			a, ok = asset{"application/json", s.body}, true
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
	return &http.Server{TLSConfig: tc, Handler: viewer(c.bind.String(), files, data), ErrorLog: logging.ServerErrorLog("monitor.http.error"), ReadTimeout: 4 * time.Second, ReadHeaderTimeout: 3 * time.Second, WriteTimeout: 5 * time.Second, IdleTimeout: 15 * time.Second, MaxHeaderBytes: 8192}, nil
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
