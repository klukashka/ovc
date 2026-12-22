package identity

import (
	"bytes"
	"encoding/base64"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"ovc/backend/internal/api"
	"ovc/backend/internal/testcontrol"
)

const (
	contractVerifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
	contractState    = "0123456789012345678901234567890123456789012"
	contractOrigin   = "https://127.0.0.1:9443"
)

type providerFixture struct {
	provider api.ExternalProvider
	server   *httptest.Server
	callback string
	subject  string
}

func localProvider(t *testing.T, name Provider, fake bool) providerFixture {
	t.Helper()
	mux := http.NewServeMux()
	server := httptest.NewTLSServer(mux)
	t.Cleanup(server.Close)
	callback := contractOrigin + "/api/v1/auth/external/" + string(name) + "/callback"
	id := bytes.Repeat([]byte{1}, 32)
	subject := base64.RawURLEncoding.EncodeToString(id)
	if fake {
		random := bytes.NewReader(append(make([]byte, 32), id...))
		f, err := testcontrol.LocalFakeIdentity(string(name), contractOrigin, server.Listener.Addr().String(), server.URL, random)
		if err != nil || f == nil {
			t.Fatal("cannot configure loopback identity")
		}
		mux.Handle("GET /__test__/identity/"+string(name), f)
		return providerFixture{f, server, callback, subject}
	}
	c, err := New(name, "test-client", callback)
	if err != nil {
		t.Fatal(err)
	}
	c.http = server.Client()
	c.http.CheckRedirect = stopIdentityRedirect
	c.authorize = server.URL + "/authorize"
	c.token = server.URL + "/token"
	c.profile = server.URL + "/profile"
	mux.HandleFunc("GET /authorize", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		if q.Get("client_id") != "test-client" || q.Get("redirect_uri") != callback || q.Get("response_type") != "code" ||
			q.Get("code_challenge_method") != "S256" || q.Get("code_challenge") != "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM" {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		params := url.Values{"state": {q.Get("state")}, "code": {"issued-code"}}
		if name == VK {
			params.Set("device_id", "device")
		}
		http.Redirect(w, r, callback+"?"+params.Encode(), http.StatusSeeOther)
	})
	mux.HandleFunc("POST /token", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.RawQuery != "" || r.PostFormValue("grant_type") != "authorization_code" || r.PostFormValue("client_id") != "test-client" ||
			r.PostFormValue("redirect_uri") != callback || r.PostFormValue("code") != "issued-code" || r.PostFormValue("code_verifier") != contractVerifier ||
			(name == VK && (r.PostFormValue("device_id") != "device" || r.PostFormValue("state") != contractState)) {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		if _, err := io.WriteString(w, `{"access_token":"test-token","state":"`+contractState+`"}`); err != nil {
			t.Error("cannot send token response")
		}
	})
	mux.HandleFunc("/profile", func(w http.ResponseWriter, r *http.Request) {
		valid := r.Method == http.MethodGet && r.Header.Get("Authorization") == "OAuth test-token"
		body := `{"client_id":"test-client","id":"` + subject + `"}`
		if name == VK {
			valid = r.Method == http.MethodPost && r.PostFormValue("access_token") == "test-token" && r.PostFormValue("client_id") == "test-client"
			body = `{"user":{"user_id":"` + subject + `"}}`
		}
		if !valid || r.URL.RawQuery != "" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		if _, err := io.WriteString(w, body); err != nil {
			t.Error("cannot send profile response")
		}
	})
	return providerFixture{c, server, callback, subject}
}

func stopIdentityRedirect(*http.Request, []*http.Request) error {
	return http.ErrUseLastResponse
}

func (f providerFixture) authorizationCode(t *testing.T) url.Values {
	t.Helper()
	raw, err := f.provider.AuthorizationURL(contractState, contractVerifier, "")
	if err != nil || !strings.HasPrefix(raw, f.server.URL+"/") {
		t.Fatal("missing loopback authorization URL")
	}
	req, err := http.NewRequestWithContext(t.Context(), http.MethodGet, raw, nil)
	if err != nil {
		t.Fatal("invalid authorization URL")
	}
	client := f.server.Client()
	client.CheckRedirect = stopIdentityRedirect
	resp, err := client.Do(req)
	if err != nil {
		t.Fatal("authorization failed")
	}
	if err := resp.Body.Close(); err != nil {
		t.Fatal("closing authorization response")
	}
	location, err := resp.Location()
	if err != nil || resp.StatusCode != http.StatusSeeOther || !strings.HasPrefix(location.String(), f.callback+"?") {
		t.Fatal("missing registered callback")
	}
	return location.Query()
}

func TestExternalProviderContract(t *testing.T) {
	for _, name := range []Provider{VK, Yandex} {
		for _, label := range []string{"client", "fake"} {
			fake := label == "fake"
			t.Run(string(name)+"/"+label, func(t *testing.T) {
				t.Parallel()
				for _, choice := range []string{"", "mail_ru", "ok_ru", "unknown"} {
					t.Run("choice="+choice, func(t *testing.T) {
						f := localProvider(t, name, fake)

						raw, err := f.provider.AuthorizationURL(contractState, contractVerifier, choice)

						if choice != "" && (name != VK || choice == "unknown") {
							if err == nil || raw != "" {
								t.Fatal("accepted unsupported provider choice")
							}
							return
						}
						u, parseErr := url.Parse(raw)
						if err != nil || parseErr != nil || !strings.HasPrefix(raw, f.server.URL+"/") || strings.Contains(raw, contractVerifier) {
							t.Fatal("invalid authorization address")
						}
						q := u.Query()
						if q.Get("state") != contractState || q.Has("code_verifier") || q.Get("provider") != choice || (choice != "" && q.Get("prompt") != "login") {
							t.Fatal("invalid authorization parameters")
						}
					})
				}
				for _, scenario := range []string{"success", "wrong code", "wrong verifier", "missing device"} {
					if scenario == "missing device" && name != VK {
						continue
					}
					t.Run(scenario, func(t *testing.T) {
						f := localProvider(t, name, fake)
						params := f.authorizationCode(t)
						code, device, verifier := params.Get("code"), params.Get("device_id"), contractVerifier
						switch scenario {
						case "wrong code":
							code += "x"
						case "wrong verifier":
							verifier = strings.Repeat("x", 43)
						case "missing device":
							device = ""
						}

						id, err := f.provider.Subject(t.Context(), params.Get("state"), verifier, code, device)

						if scenario == "success" {
							if err != nil || id != f.subject || params.Get("state") != contractState {
								t.Fatal("expected the provider subject and original state")
							}
						} else if err == nil || id != "" {
							t.Fatal("accepted invalid exchange")
						}
					})
				}
			})
		}
	}
}
