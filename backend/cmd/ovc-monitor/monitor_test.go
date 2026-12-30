package main

import (
	"ovc/backend/internal/adapters/clock"

	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"math/big"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"os"
	"ovc/backend/internal/core"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"testing"
	"time"
)

func require(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}
func fixture(t *testing.T, at time.Time) []byte {
	t.Helper()
	raw, err := os.ReadFile("../../../admin/example.json")
	require(t, err)
	return bytes.Replace(raw, []byte(`"at":0`), []byte(`"at":`+strconv.FormatInt(at.Unix(), 10)), 1)
}
func TestInvalidSample(t *testing.T) {
	now := (clock.System{}).Now()
	good := fixture(t, now)
	bad := [][]byte{nil, []byte("{}"), append(bytes.Clone(good), good...), bytes.Repeat([]byte{' '}, sampleLimit+1)}
	for _, pair := range [][2]string{{`"web":0`, `"web":0,"web":0`}, {`"web":0`, `"address":1`}, {`"web":0`, `"web":"up"`}, {`"users":1248`, `"users":1`}, {`"meet":0`, `"meet":3`}, {`"mainCPU":32`, `"mainCPU":101`}} {
		bad = append(bad, bytes.Replace(good, []byte(pair[0]), []byte(pair[1]), 1))
	}

	var accepted []int
	for i, raw := range bad {
		if parse(raw) != nil {
			accepted = append(accepted, i)
		}
	}

	if len(accepted) != 0 {
		t.Fatalf("accepted %v", accepted)
	}
}

func TestPartialSamplePreservesUnknownAndZero(t *testing.T) {
	raw := fixture(t, (clock.System{}).Now())
	raw = bytes.Replace(raw, []byte(`"users":1248`), []byte(`"users":null`), 1)
	raw = bytes.Replace(raw, []byte(`"mainCPU":32`), []byte(`"mainCPU":0`), 1)

	got := parse(raw)

	if got == nil || !bytes.Contains(got.variants[0], []byte(`"users":null`)) || !bytes.Contains(got.variants[0], []byte(`"mainCPU":0`)) {
		t.Fatal("partial snapshot lost a reading or turned an unavailable value into zero")
	}
}

func TestAllReadingsUnavailableClearsSnapshot(t *testing.T) {
	now := (clock.System{}).Now()
	data := new(cache)
	data.latest.Store(parse(fixture(t, now)))
	fields := make(map[string]*int64, len(limits))
	for name := range limits {
		fields[name] = nil
	}
	at := now.Unix()
	fields["at"] = &at
	raw, err := json.Marshal(fields)
	require(t, err)
	path := filepath.Join(t.TempDir(), "snapshot")
	require(t, os.WriteFile(path, raw, 0600))

	data.refresh(path)

	if data.latest.Load() != nil {
		t.Fatal("collector lost all sources but the previous sample survived")
	}
}

func TestSnapshotReaderRefusesFIFO(t *testing.T) {
	path := filepath.Join(t.TempDir(), "snapshot")
	require(t, syscall.Mkfifo(path, 0600))

	got := readSample(path)

	if got != nil {
		t.Fatal("snapshot reader accepted a FIFO")
	}
}

func TestSnapshotReaderAllowsAtomicReplacement(t *testing.T) {
	now := (clock.System{}).Now()
	raw := fixture(t, now)
	dir := t.TempDir()
	path, temp := filepath.Join(dir, "snapshot"), filepath.Join(dir, "next")
	require(t, os.WriteFile(path, raw, 0600))
	var writer sync.WaitGroup
	wrote := make(chan error, 1)

	writer.Go(func() {
		for range 64 {
			if err := os.WriteFile(temp, raw, 0600); err != nil {
				wrote <- err
				return
			}
			if err := os.Rename(temp, path); err != nil {
				wrote <- err
				return
			}
		}
		wrote <- nil
	})
	var unavailable int
	for range 64 {
		if readSample(path) == nil {
			unavailable++
		}
	}
	writer.Wait()

	require(t, <-wrote)
	if unavailable != 0 {
		t.Fatalf("valid snapshots were unavailable %d times", unavailable)
	}
}
func TestFreshness(t *testing.T) {
	now := (clock.System{}).Now().Truncate(time.Second)
	s := parse(fixture(t, now))

	before := s.valid(now.Add(-1))
	fresh := s.valid(now.Add(freshness - 1))
	expired := s.valid(now.Add(freshness))

	if before || !fresh || expired {
		t.Fatal("freshness boundary")
	}
}

func TestSiteHealthExpiresBeforeSnapshot(t *testing.T) {
	now := time.Unix(1000, 0)
	raw := bytes.Replace(fixture(t, now), []byte(`"web":0`), []byte(`"web":2,"webAt":855`), 1)
	s := parse(raw)
	if s == nil {
		t.Fatal("rejected valid timed site health")
	}

	fresh, remaining, _ := s.response(now, true, true)
	if remaining != 5*time.Second || !bytes.Contains(fresh, []byte(`"web":2`)) || bytes.Contains(fresh, []byte(`"webAt"`)) {
		t.Fatalf("unexpected response for active site health: %s, %v", fresh, remaining)
	}

	expiry := now.Add(5 * time.Second)
	expired, remaining, _ := s.response(expiry, true, true)
	if !s.valid(expiry) || remaining != 0 || !bytes.Contains(expired, []byte(`"web":null`)) ||
		!bytes.Contains(expired, []byte(`"mainCPU":32`)) {
		t.Fatalf("expected only the timed site health to expire: %s, %v", expired, remaining)
	}
	oldClient, remaining, _ := s.response(now, false, false)
	if remaining != 0 || !bytes.Equal(oldClient, expired) {
		t.Fatal("a client without independent expiry must not receive timed site health")
	}
}

func TestInvalidSiteHealthTimestamps(t *testing.T) {
	now := time.Unix(1000, 0)
	for _, field := range []string{
		`"web":0,"webAt":1001`, `"web":0,"webAt":850`, `"web":null,"webAt":1000`,
		`"web":0,"webAt":null`, `"web":0,"webAt":1000,"webAt":999`,
	} {
		t.Run(field, func(t *testing.T) {
			raw := bytes.Replace(fixture(t, now), []byte(`"web":0`), []byte(field), 1)
			if parse(raw) != nil {
				t.Fatal("accepted invalid site health timestamp")
			}
		})
	}
}

func TestAPIP95HasIndependentExpiry(t *testing.T) {
	now := time.Unix(1000, 0)
	raw := bytes.Replace(fixture(t, now), []byte(`"web":0`),
		[]byte(`"web":0,"webAt":855,"apiReadP95Ms":80,"apiP95At":860`), 1)
	s := parse(raw)
	if s == nil {
		t.Fatal("expected compatible snapshot with a single measured API class")
	}

	both, web, latency := s.response(now, true, true)
	noWeb, endedWeb, activeAPI := s.response(now.Add(5*time.Second), true, true)
	legacy, legacyWeb, legacyAPI := s.response(now, true, false)
	expired, expiredWeb, expiredAPI := s.response(now.Add(10*time.Second), true, true)

	if web != 5*time.Second || latency != 10*time.Second || !bytes.Contains(both, []byte(`"apiReadP95Ms":80`)) ||
		bytes.Contains(both, []byte(`"apiP95At"`)) {
		t.Fatalf("bad timed response: %s, %v, %v", both, web, latency)
	}
	if endedWeb != 0 || activeAPI != 5*time.Second || !bytes.Contains(noWeb, []byte(`"web":null`)) ||
		!bytes.Contains(noWeb, []byte(`"apiReadP95Ms":80`)) {
		t.Fatalf("site expiry hid the latency: %s, %v, %v", noWeb, endedWeb, activeAPI)
	}
	if legacyWeb != 5*time.Second || legacyAPI != 0 || bytes.Contains(legacy, []byte(`"apiReadP95Ms"`)) {
		t.Fatalf("old client received timed API latency: %s, %v, %v", legacy, legacyWeb, legacyAPI)
	}
	if expiredWeb != 0 || expiredAPI != 0 || bytes.Contains(expired, []byte(`"apiReadP95Ms"`)) ||
		!bytes.Contains(expired, []byte(`"mainCPU":32`)) {
		t.Fatalf("API expiry hid an independent reading: %s, %v, %v", expired, expiredWeb, expiredAPI)
	}
}

func TestNetworkPolicy(t *testing.T) {
	cases := []struct {
		local, peer string
		ok          bool
	}{
		{"0.0.0.0:443", "10.0.0.1", false}, {"192.0.2.1:443", "10.0.0.1", false}, {"10.0.0.1:443", "192.0.2.1", false},
		{"10.0.0.1:443", "10.0.0.2", true}, {"127.0.0.1:8000", "10.0.0.1", false}, {"127.0.0.1:8000", "127.0.0.1", true},
	}

	results := make([]bool, len(cases))
	for i, v := range cases {
		_, err := settings([]string{v.local, v.peer, "a", "b", "c", "d", "e"})
		results[i] = err == nil
	}

	for i, v := range cases {
		if results[i] != v.ok {
			t.Errorf("case %d", i)
		}
	}
	if _, err := settings([]string{"10.0.0.1:443", "10.0.0.2", "a", "b", "c", "d", "e", "f", "g"}); !errors.Is(err, errDenied) {
		t.Fatal("previous client-certificate arguments must fail closed")
	}
}

func TestNamedSettings(t *testing.T) {
	const approved = "admin.example.test"
	names := []string{approved, "", "*.example.test", "https://admin.example.test", "admin.example.test:443", "10.0.0.1"}
	for _, name := range names {
		t.Run(name, func(t *testing.T) {
			args := []string{"10.0.0.1:8443", "10.0.0.2", "a", "b", "c", "d", "e", name}

			c, err := settings(args)

			if name == approved {
				require(t, err)
				if c.name != approved {
					t.Fatal("dedicated hostname was ignored")
				}
			} else if !errors.Is(err, errDenied) {
				t.Errorf("accepted invalid hostname %q", name)
			}
		})
	}
}

type identity struct {
	cert  *x509.Certificate
	key   ed25519.PrivateKey
	paths [2]string
}

func issue(t *testing.T, dir string, serial int64, issuer *identity) identity {
	t.Helper()
	pub, key, err := ed25519.GenerateKey(rand.Reader)
	require(t, err)
	leaf := &x509.Certificate{SerialNumber: big.NewInt(serial), NotBefore: (clock.System{}).Now().Add(-time.Minute), NotAfter: (clock.System{}).Now().Add(time.Hour), BasicConstraintsValid: true, KeyUsage: x509.KeyUsageDigitalSignature}
	if issuer == nil {
		leaf.IsCA = true
		leaf.KeyUsage |= x509.KeyUsageCertSign
		issuer = &identity{cert: leaf, key: key}
	} else {
		leaf.IPAddresses = []net.IP{net.IPv4(127, 0, 0, 1)}
		leaf.DNSNames = []string{"admin.example.test"}
		leaf.ExtKeyUsage = []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth}
	}
	raw, err := x509.CreateCertificate(rand.Reader, leaf, issuer.cert, pub, issuer.key)
	require(t, err)
	cert, err := x509.ParseCertificate(raw)
	require(t, err)
	der, err := x509.MarshalPKCS8PrivateKey(key)
	require(t, err)
	path := filepath.Join(dir, fmt.Sprint(serial))
	require(t, os.WriteFile(path, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: raw}), 0600))
	require(t, os.WriteFile(path+".key", pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der}), 0600))
	return identity{cert, key, [2]string{path, path + ".key"}}
}
func TestSecurityRequiresNamedSAN(t *testing.T) {
	dir := t.TempDir()
	ca := issue(t, dir, 1, nil)
	site := issue(t, dir, 2, &ca)
	c := config{bind: netip.MustParseAddrPort("127.0.0.1:8443"), cert: site.paths[0], key: site.paths[1], name: "other.example.test"}

	_, err := security(c)

	if !errors.Is(err, errDenied) {
		t.Fatal("accepted an HTTPS certificate without the configured hostname")
	}
}

func TestPrivateListener(t *testing.T) {
	dir := t.TempDir()
	ca := issue(t, dir, 1, nil)
	site := issue(t, dir, 2, &ca)
	listener, err := (&net.ListenConfig{}).Listen(t.Context(), "tcp4", "127.0.0.1:0")
	require(t, err)
	bind := netip.MustParseAddrPort(listener.Addr().String())
	c := config{bind: bind, peer: bind.Addr(), cert: site.paths[0], key: site.paths[1], input: filepath.Join(dir, "sample"), assets: "../../../admin/web", fonts: dir, name: "admin.example.test"}
	for _, subset := range []string{"latin", "cyrillic"} {
		for _, weight := range []string{"400", "500", "600"} {
			require(t, os.WriteFile(filepath.Join(dir, "golos-text-"+subset+"-"+weight+"-normal.woff2"), []byte("fixture"), 0600))
		}
	}
	data := new(cache)
	logging := core.NewLogging(io.Discard, slog.LevelInfo, core.LogFormatJSON)
	t.Cleanup(func() { require(t, logging.Close()) })
	srv, err := server(c, data, logging)
	require(t, err)
	finished := make(chan error, 1)
	go func() {
		finished <- srv.Serve(tls.NewListener(&bounded{listener, c.peer, make(chan struct{}, 16)}, srv.TLSConfig))
	}()
	t.Cleanup(func() {
		require(t, srv.Close())
		if err := <-finished; !errors.Is(err, http.ErrServerClosed) {
			t.Error(err)
		}
	})
	roots := x509.NewCertPool()
	roots.AddCert(ca.cert)
	request := func(trust *x509.CertPool, method, path, serverName, host string) (int, error) {
		tc := &tls.Config{RootCAs: trust, MinVersion: tls.VersionTLS13}
		client := http.Client{Transport: &http.Transport{TLSClientConfig: tc, DisableKeepAlives: true}, Timeout: 3 * time.Second}
		r, err := http.NewRequestWithContext(t.Context(), method, "https://"+bind.String()+path, nil)
		require(t, err)
		tc.ServerName = serverName
		r.Host = host
		res, err := client.Do(r)
		if err != nil {
			return 0, err
		}
		_, readErr := io.Copy(io.Discard, res.Body)
		require(t, res.Body.Close())
		require(t, readErr)
		return res.StatusCode, nil
	}
	trustedRequest := func(method, path string) int {
		code, err := request(roots, method, path, "", bind.String())
		require(t, err)
		return code
	}
	require(t, os.WriteFile(c.input, fixture(t, (clock.System{}).Now()), 0600))
	data.refresh(c.input)

	_, untrusted := request(x509.NewCertPool(), "GET", "/", "", bind.String())
	named, namedErr := request(roots, "GET", "/snapshot", c.name, c.name)
	foreign, foreignErr := request(roots, "GET", "/snapshot", c.name, "foreign.example.test")
	allowed := trustedRequest("GET", "/")
	write := trustedRequest("POST", "/snapshot")
	unknown := trustedRequest("GET", "/users")
	require(t, os.Remove(c.input))
	cached := trustedRequest("GET", "/snapshot")
	data.refresh(c.input)
	missing := trustedRequest("GET", "/snapshot")

	if namedErr != nil || named != http.StatusOK || foreignErr != nil || foreign != http.StatusForbidden {
		t.Fatalf("unexpected HTTPS authority result: approved (%d, %v), foreign (%d, %v)", named, namedErr, foreign, foreignErr)
	}
	if !errors.As(untrusted, new(x509.UnknownAuthorityError)) || allowed != 200 || write != 403 || unknown != 404 || cached != 200 || missing != 503 {
		t.Fatal(untrusted, allowed, write, unknown, cached, missing)
	}
}

func TestAuthority(t *testing.T) {
	bind := "10.0.0.5:443"
	implicit := authority("10.0.0.5", bind, "")
	explicit := authority(bind, bind, "")
	foreign := authority("10.0.0.50", bind, "")
	otherPort := authority("10.0.0.5", "10.0.0.5:8443", "")
	if !implicit || !explicit || foreign || otherPort {
		t.Fatal("unexpected HTTPS authority decision")
	}
}

func TestNamedAuthority(t *testing.T) {
	const name = "admin.example.test"
	for _, c := range []struct {
		host string
		want bool
	}{
		{name, true}, {"Admin.example.test:443", true}, {name + ":8443", false},
		{name + ".other.test", false}, {"other.test", false}, {"", false},
	} {
		t.Run(c.host, func(t *testing.T) {
			allowed := authority(c.host, "10.0.0.5:8443", name)

			if allowed != c.want {
				t.Errorf("authority %q allowed=%t, want %t", c.host, allowed, c.want)
			}
		})
	}
}

func TestAssetLink(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "index.html")
	require(t, os.WriteFile(filepath.Join(dir, "real"), []byte("test"), 0600))
	require(t, os.Symlink("real", path))
	b, err := readAsset(path)
	if err == nil || b != nil {
		t.Fatal("followed a link")
	}
}

func TestBoundedListener(t *testing.T) {
	for _, wrongPeer := range []bool{true, false} {
		t.Run(strconv.FormatBool(wrongPeer), func(t *testing.T) {
			l, err := (&net.ListenConfig{}).Listen(t.Context(), "tcp4", "127.0.0.1:0")
			require(t, err)
			peer := netip.MustParseAddr("127.0.0.1")
			if wrongPeer {
				peer = netip.MustParseAddr("127.0.0.2")
			}
			listener := &bounded{l, peer, make(chan struct{}, 1)}
			if !wrongPeer {
				listener.slots <- struct{}{}
			}
			done := make(chan error, 1)
			go func() {
				c, err := listener.Accept()
				if c != nil {
					err = c.Close()
				}
				done <- err
			}()
			conn, err := (&net.Dialer{Timeout: time.Second}).DialContext(t.Context(), "tcp4", l.Addr().String())
			require(t, err)
			require(t, conn.SetDeadline((clock.System{}).Now().Add(time.Second)))

			var b [1]byte
			_, readErr := conn.Read(b[:])
			require(t, conn.Close())
			require(t, listener.Close())
			acceptErr := <-done

			if !errors.Is(readErr, io.EOF) || !errors.Is(acceptErr, net.ErrClosed) {
				t.Fatal("unauthorized or excess connection not rejected")
			}
		})
	}
}

func TestReaders(t *testing.T) {
	data := new(cache)
	fresh := parse(fixture(t, (clock.System{}).Now()))
	data.latest.Store(fresh)
	var readers sync.WaitGroup
	failures := make(chan bool, 8)

	for range 8 {
		readers.Go(func() {
			for range 1000 {
				v := data.latest.Load()
				if v != nil && !bytes.Equal(v.variants[0], fresh.variants[0]) {
					failures <- true
					return
				}
			}
		})
	}
	for range 1000 {
		data.latest.Store(nil)
		data.latest.Store(fresh)
	}
	readers.Wait()

	if len(failures) > 0 {
		t.Fatal("partial snapshot")
	}
}

func TestReadOnlyRoutes(t *testing.T) {
	data := new(cache)
	now := (clock.System{}).Now()
	data.latest.Store(parse(fixture(t, now)))
	handler := viewer("10.0.0.1:443", "", nil, data)
	for _, c := range []struct {
		name, host, path, site string
		code                   int
	}{
		{"owner", "10.0.0.1", "/snapshot", "same-origin", 200},
		{"missing history", "10.0.0.1", "/history", "same-origin", 503},
		{"history host", "10.0.0.2", "/history", "same-origin", 403},
		{"history cross site", "10.0.0.1", "/history", "cross-site", 403},
		{"history query", "10.0.0.1", "/history?refresh=true", "same-origin", 403},
		{"other host", "10.0.0.2", "/snapshot", "same-origin", 403},
		{"external", "10.0.0.1", "/snapshot", "cross-site", 403},
		{"query", "10.0.0.1", "/snapshot?refresh=true", "same-origin", 403},
		{"unknown", "10.0.0.1", "/accounts", "same-origin", 404},
	} {
		t.Run(c.name, func(t *testing.T) {
			r := httptest.NewRequestWithContext(t.Context(), http.MethodGet, c.path, nil)
			r.Host = c.host
			r.TLS = new(tls.ConnectionState)
			r.Header.Set("Sec-Fetch-Site", c.site)
			r.Header.Set("X-Request-ID", "client-provided-id")
			w := httptest.NewRecorder()

			handler.ServeHTTP(w, r)

			id, err := hex.DecodeString(w.Header().Get("X-Request-ID"))
			if err != nil || len(id) != 16 || w.Code != c.code || w.Header().Get("Cache-Control") != "no-store" || !strings.Contains(w.Header().Get("Content-Security-Policy"), "frame-ancestors 'none'") || w.Header().Get("Access-Control-Allow-Origin") != "" {
				t.Fatal("unexpected HTTP policy", w.Code)
			}
			if (c.code == 200) != (w.Body.Len() > 0 && w.Header().Get("X-Remaining-Ms") != "") {
				t.Fatal("unexpected response")
			}
		})
	}
}

func TestSafeTransitions(t *testing.T) {
	var out bytes.Buffer
	logging := core.NewLogging(&out, slog.LevelInfo, core.LogFormatJSON)
	old := slog.Default()
	slog.SetDefault(logging.Logger)
	defer slog.SetDefault(old)
	data := new(cache)
	path := filepath.Join(t.TempDir(), "private-file-name")
	good := fixture(t, (clock.System{}).Now())

	data.refresh(path)
	data.refresh(path)
	require(t, os.WriteFile(path, good, 0600))
	data.refresh(path)
	logging.ServerErrorLog("monitor.http.error").Print("TLS handshake error private-peer")
	require(t, logging.Close())

	events := out.String()
	if strings.Count(events, "monitor.snapshot.unavailable") != 1 || strings.Count(events, "monitor.snapshot.available") != 1 || !strings.Contains(events, "tls_handshake") || strings.Contains(events, "private-") || strings.Contains(events, "mainCPU") {
		t.Fatal("missing, duplicated or unsafe diagnostic")
	}
}

func TestLongWindowAPIP95AndSparseReadingExpireTogether(t *testing.T) {
	now := time.Unix(7205, 0)
	raw := bytes.Replace(fixture(t, now), []byte(`"web":0`), []byte(
		`"web":0,"apiLatency":{"at":7060,"read":{"hours":24,"coverageSec":3600,"count":22,"p95Ms":9,"lastMs":null},`+
			`"write":{"hours":168,"coverageSec":3600,"count":3,"p95Ms":null,"lastMs":5}}`), 1)
	s := parse(raw)
	if s == nil {
		t.Fatal("expected new timed API reading")
	}
	body, _, ttl := s.response(now, true, true)
	expired, _, expiredTTL := s.response(now.Add(5*time.Second), true, true)

	if ttl != 5*time.Second || !bytes.Contains(body, []byte(`"through":3600`)) ||
		!bytes.Contains(body, []byte(`"lastMs":5`)) || bytes.Contains(body, []byte(`"at":7060`)) {
		t.Fatalf("wrong timed response: %s %v", body, ttl)
	}
	if expiredTTL != 0 || bytes.Contains(expired, []byte(`"apiLatency"`)) || !bytes.Contains(expired, []byte(`"web":0`)) {
		t.Fatalf("latency metadata did not expire independently: %s %v", expired, expiredTTL)
	}
}
