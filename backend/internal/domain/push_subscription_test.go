package domain_test

import (
	"crypto/ecdh"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"strings"
	"testing"

	"ovc/backend/internal/domain"
)

func TestPushEndpointCanonicalization(t *testing.T) {
	for _, test := range []struct {
		raw, canonical string
		service        domain.PushService
	}{
		{"https://FCM.GoogleAPIs.com:443/a%2Fb?b=%2F&a=A", "https://fcm.googleapis.com/a%2Fb?b=%2F&a=A", domain.PushServiceGoogle},
		{"https://updates.push.services.mozilla.com/path", "https://updates.push.services.mozilla.com/path", domain.PushServiceMozilla},
		{"https://web.push.apple.com/path?", "https://web.push.apple.com/path?", domain.PushServiceApple},
		{"https://A.B.Notify.Windows.COM:443/path", "https://a.b.notify.windows.com/path", domain.PushServiceMicrosoft},
	} {
		got, service, err := domain.CanonicalPushEndpoint(test.raw)
		if err != nil || got != test.canonical || service != test.service {
			t.Errorf("unexpected result for %s: %q %q %v", test.raw, got, service, err)
		}
	}
}

func TestPushEndpointRejectsOutsideAllowlist(t *testing.T) {
	for _, raw := range []string{
		"http://fcm.googleapis.com",
		"https://fcm.googleapis.com:8443",
		"https://fcm.googleapis.com:",
		"https://fcm.googleapis.com/path#",
		"https://fcm.googleapis.com/path#fragment",
		"https://fcm.googleapis.com/path with spaces",
		"https://fcm.googleapis.com./path",
		"https://user:@fcm.googleapis.com",
		"https://notfcm.googleapis.com",
		"https://fcm.googleapis.com.example.test",
		"https://foo.push.apple.com",
		"https://notify.windows.com",
		"https://badnotify.windows.com",
		"https://channel.notify.windows.com.example.test",
		"https://-bad.notify.windows.com",
		"https://bad..notify.windows.com",
		"https://foo_bar.notify.windows.com",
		"https://127.0.0.1",
		"https://fcm.googleapis.com/" + strings.Repeat("x", 2048),
	} {
		if endpoint, service, err := domain.CanonicalPushEndpoint(raw); endpoint != "" || service != "" || !errors.Is(err, domain.ErrPushEndpoint) {
			t.Fatalf("accepted endpoint outside the published allowlist or returned its data")
		}
	}
}

func TestPushBrowserKeyValidation(t *testing.T) {
	key, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	public := base64.RawURLEncoding.EncodeToString(key.PublicKey().Bytes())
	auth := base64.RawURLEncoding.EncodeToString(make([]byte, 16))
	if decoded, err := domain.ParsePushPublicKey(public); len(decoded) != 65 || err != nil {
		t.Fatal("valid P-256 key refused")
	}
	if decoded, err := domain.ParsePushAuth(auth); len(decoded) != 16 || err != nil {
		t.Fatal("valid auth secret refused")
	}
	for _, invalid := range []string{public + "=", public[:6] + "\n" + public[7:], strings.Repeat("A", 87)} {
		if decoded, err := domain.ParsePushPublicKey(invalid); decoded != nil || !errors.Is(err, domain.ErrPushP256DH) {
			t.Fatal("invalid P-256 key accepted")
		}
	}
	for _, invalid := range []string{auth + "==", auth[:6] + "\r" + auth[7:], auth[:21] + "B", "short"} {
		if decoded, err := domain.ParsePushAuth(invalid); decoded != nil || !errors.Is(err, domain.ErrPushAuth) {
			t.Fatal("invalid auth secret accepted")
		}
	}
}
