package identity

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"
)

func TestVKExchangeKeepsCredentialsInRequestBodies(t *testing.T) {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /token", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.RawQuery != "" || r.PostFormValue("code") != "issued-code" || r.PostFormValue("code_verifier") != "verifier" || r.PostFormValue("device_id") != "device" {
			t.Error("invalid exchange request")
		}
		if _, err := w.Write([]byte(`{"access_token":"test-token","state":"state"}`)); err != nil {
			t.Error(err)
		}
	})
	mux.HandleFunc("POST /user", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.RawQuery != "" || r.PostFormValue("access_token") != "test-token" {
			t.Error("invalid profile request")
		}
		if _, err := w.Write([]byte(`{"user":{"user_id":"12345"}}`)); err != nil {
			t.Error(err)
		}
	})
	server := httptest.NewServer(mux)
	defer server.Close()
	c, err := New(VK, "test-client", "https://ovc.example.test/auth/callback/vk")
	if err != nil {
		t.Fatal(err)
	}
	c.token = server.URL + "/token"
	c.profile = server.URL + "/user"
	id, err := c.Subject(context.Background(), "state", "verifier", "issued-code", "device")
	if err != nil || id != "12345" {
		t.Fatal("external subject was not returned", err)
	}
}

func TestAuthorizeUsesS256AndRegisteredCallback(t *testing.T) {
	const callback = "https://ovc.example.test/auth/callback/yandex"
	c, err := New(Yandex, "test-client", callback)
	if err != nil {
		t.Fatal(err)
	}
	raw, err := c.AuthorizationURL("opaque-state", "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk", "")
	if err != nil {
		t.Fatal(err)
	}
	u, err := url.Parse(raw)
	if err != nil {
		t.Fatal(err)
	}
	q := u.Query()
	if u.Host != "oauth.yandex.ru" || q.Get("redirect_uri") != callback || q.Get("code_challenge_method") != "S256" || q.Get("code_challenge") != "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM" || q.Has("code_verifier") {
		t.Fatal("incorrect authorization parameters")
	}
}
