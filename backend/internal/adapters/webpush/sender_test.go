package webpush

import (
	"bytes"
	"context"
	"crypto/ecdh"
	"crypto/rand"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/domain"
)

type pushPeerTransport struct {
	destination *url.URL
	base        http.RoundTripper
}

func (p pushPeerTransport) RoundTrip(request *http.Request) (*http.Response, error) {
	clone := request.Clone(request.Context())
	clone.URL.Scheme = p.destination.Scheme
	clone.URL.Host = p.destination.Host
	clone.Host = p.destination.Host
	return p.base.RoundTrip(clone)
}

type capturedPush struct {
	header http.Header
	body   []byte
	err    error
	method string
	tls    bool
}

const syntheticContact = "mailto:notifications@example.test"

func pushTestSender(t *testing.T, server *httptest.Server) (*Sender, *ecdh.PrivateKey, []byte) {
	t.Helper()
	peer, err := url.Parse(server.URL)
	if err != nil {
		t.Fatal(err)
	}
	signingKey, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	signer, err := NewVAPIDSigner(signingKey.Bytes(), syntheticContact)
	if err != nil {
		t.Fatal(err)
	}
	receiver, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	auth := make([]byte, 16)
	if _, err := rand.Read(auth); err != nil {
		t.Fatal(err)
	}
	return newSender(signer, pushPeerTransport{destination: peer, base: server.Client().Transport}), receiver, auth
}

func TestPushSenderAgainstFakeService(t *testing.T) {
	t.Parallel()
	received := make(chan capturedPush, 5)
	peer := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(io.LimitReader(r.Body, maximumResponseBytes+1))
		received <- capturedPush{method: r.Method, body: body, header: r.Header.Clone(), err: err, tls: r.TLS != nil}
		w.WriteHeader(http.StatusCreated)
	}))
	defer peer.Close()
	sender, receiver, auth := pushTestSender(t, peer)
	now := time.Date(2026, time.December, 26, 12, 0, 0, 0, time.UTC)

	for _, kind := range []string{
		"lesson.reminder_24h", "lesson.reminder_1h", "lesson.moved", "lesson.cancelled", "lesson.series_changed",
	} {
		payload := []byte(`{"k":"` + kind + `","id":"e2a43c3a-a401-4f41-9a15-b0122d5e7954"}`)
		prepared, err := sender.Prepare("https://fcm.googleapis.com/fixture", payload, receiver.PublicKey().Bytes(), auth, now)
		if err != nil {
			t.Fatal(err)
		}
		if result := prepared(t.Context(), now); result != (domain.PushDeliveryResult{Code: domain.PushDelivered, StatusClass: 2}) {
			t.Fatalf("delivery result = %+v", result)
		}
		request := <-received
		assertPushEnvelope(t, request)
		plain := openTestRecord(t, request.body, receiver, auth)
		if !bytes.Equal(plain[:len(payload)], payload) || plain[len(payload)] != delimiter ||
			!bytes.Equal(plain[len(payload)+1:], make([]byte, len(plain)-len(payload)-1)) {
			t.Fatal("incorrect padded cleartext")
		}
		authorization := strings.TrimPrefix(request.header.Get("Authorization"), "vapid t=")
		token, key, found := strings.Cut(authorization, ", k=")
		if !found || key != sender.signer.PublicKey() {
			t.Fatal("VAPID authorization lacks the expected public key")
		}
		claims := verifyTestToken(t, token, key)
		if claims.Audience != "https://fcm.googleapis.com" || claims.Subject != syntheticContact ||
			claims.Expires != now.Add(vapidTTL).Unix() {
			t.Fatal("incorrect VAPID claims")
		}
	}
}

func assertPushEnvelope(t *testing.T, request capturedPush) {
	t.Helper()
	if request.err != nil || !request.tls || request.method != http.MethodPost || len(request.body) != headerSize+paddedPlainSize+16 {
		t.Fatal("incorrect push request envelope")
	}
	if request.header.Get("TTL") != "3600" || request.header.Get("Urgency") != "normal" ||
		request.header.Get("Content-Encoding") != "aes128gcm" || request.header.Get("Content-Type") != "application/octet-stream" ||
		request.header.Get("Topic") != "" {
		t.Fatal("incorrect push request headers")
	}
}

func TestPushSenderClassifiesHTTPSResponses(t *testing.T) {
	t.Parallel()

	tests := []struct {
		path       string
		code       domain.PushDeliveryCode
		class      int
		retryAfter time.Duration
	}{
		{"/accepted", domain.PushDelivered, 2, 0},
		{"/missing", domain.PushSubscriptionGone, 4, 0},
		{"/gone", domain.PushSubscriptionGone, 4, 0},
		{"/forbidden", domain.PushVAPIDRejected, 4, 0},
		{"/throttled", domain.PushProviderRetry, 4, 5 * time.Minute},
		{"/overloaded", domain.PushProviderRetry, 5, time.Hour},
		{"/bad-request", domain.PushProviderPermanent, 4, 0},
		{"/redirect", domain.PushProviderRedirect, 3, 0},
		{"/large", domain.PushResponseTooLarge, 2, 0},
		{"/stall", domain.PushTransportFailed, 0, 0},
	}
	peer := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/accepted":
			w.WriteHeader(http.StatusAccepted)
		case "/missing":
			w.WriteHeader(http.StatusNotFound)
		case "/gone":
			w.WriteHeader(http.StatusGone)
		case "/forbidden":
			w.WriteHeader(http.StatusForbidden)
		case "/throttled":
			w.Header().Set("Retry-After", "300")
			w.WriteHeader(http.StatusTooManyRequests)
		case "/overloaded":
			w.Header().Set("Retry-After", "10800")
			w.WriteHeader(http.StatusInternalServerError)
		case "/bad-request":
			w.WriteHeader(http.StatusBadRequest)
		case "/redirect":
			w.Header().Set("Location", "/accepted")
			w.WriteHeader(http.StatusTemporaryRedirect)
		case "/large":
			w.WriteHeader(http.StatusAccepted)
			_, _ = io.WriteString(w, strings.Repeat("x", maximumResponseBytes+1))
		case "/stall":
			<-r.Context().Done()
		}
	}))
	defer peer.Close()
	sender, receiver, auth := pushTestSender(t, peer)
	now := time.Date(2026, time.December, 26, 12, 0, 0, 0, time.UTC)
	for _, test := range tests {
		t.Run(test.path, func(t *testing.T) {
			prepared, err := sender.Prepare("https://fcm.googleapis.com"+test.path, []byte("{}"), receiver.PublicKey().Bytes(), auth, now)
			if err != nil {
				t.Fatal(err)
			}
			ctx := t.Context()
			if test.path == "/stall" {
				short, cancel := context.WithTimeout(ctx, 150*time.Millisecond)
				defer cancel()
				ctx = short
			}
			if got := prepared(ctx, now); got != (domain.PushDeliveryResult{Code: test.code, StatusClass: test.class, RetryAfter: test.retryAfter}) {
				t.Fatalf("delivery result = %+v", got)
			}
		})
	}
}

func TestPushDialerRefusesAddresses(t *testing.T) {
	t.Parallel()
	for _, address := range []string{
		"127.0.0.1:443", "10.0.0.1:443", "172.16.0.1:443", "192.168.0.1:443",
		"100.64.0.1:443", "0.0.0.1:443", "240.0.0.1:443", "255.255.255.255:443",
		"169.254.169.254:443", "192.0.0.1:443", "192.0.2.1:443", "198.18.0.1:443",
		"198.51.100.1:443", "203.0.113.1:443", "224.0.0.1:443", "8.8.8.8:8443",
		"[::]:443", "[::1]:443", "[fe80::1]:443", "[fc00::1]:443", "[ff00::1]:443",
		"[2001:db8::1]:443", "[64:ff9b::808:808]:443", "[64:ff9b:1::808:808]:443",
		"[2002::1]:443", "[2001::1]:443", "[::8.8.8.8]:443", "[::ffff:8.8.8.8]:443",
	} {
		network := "tcp4"
		if strings.HasPrefix(address, "[") {
			network = "tcp6"
		}
		if err := controlPushConnection(t.Context(), network, address, nil); !errors.Is(err, errAddressRefused) {
			t.Errorf("address %s was accepted", address)
		}
	}
	for network, address := range map[string]string{"tcp4": "8.8.8.8:443", "tcp6": "[2606:4700::1111]:443"} {
		if err := controlPushConnection(t.Context(), network, address, nil); err != nil {
			t.Errorf("global unicast address %s was refused", address)
		}
	}
	sender := NewSender(nil)
	transport, ok := sender.client.Transport.(*http.Transport)
	if !ok || transport.Proxy != nil || sender.client.Timeout != requestTimeout {
		t.Fatal("unexpected production transport configuration")
	}
}
