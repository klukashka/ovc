package testcontrol

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"net"
	"net/http"
	"net/url"
	"strings"

	"ovc/backend/internal/core"
)

var errFakeIdentity = errors.New("invalid local identity request")

type FakeIdentity struct {
	callback string
	address  string
	provider string
	key      func() []byte
	random   core.RandomSource
}

func LocalFakeIdentity(provider, origin, listen, fixtureOrigin string, random core.RandomSource) (*FakeIdentity, error) {
	u, err := url.Parse(origin)
	if err != nil {
		return nil, errFakeIdentity
	}
	if (u.Scheme != "https" && u.Scheme != "http") || u.Path != "" || u.RawQuery != "" || u.Fragment != "" || u.User != nil || (provider != "yandex" && provider != "vk") {
		return nil, errFakeIdentity
	}
	host, _, err := net.SplitHostPort(listen)
	if err != nil {
		return nil, errFakeIdentity
	}
	if !loopbackHosts[u.Hostname()] || !loopbackHosts[host] || !core.IsFakeRoomOrigin(fixtureOrigin) || !strings.HasPrefix(fixtureOrigin, "https://") {
		return nil, nil
	}
	key, _, err := core.RandomToken(random, 32)
	if err != nil {
		return nil, err
	}
	return &FakeIdentity{address: fixtureOrigin + "/__test__/identity/" + provider, callback: origin + "/api/v1/auth/external/" + provider + "/callback", provider: provider, key: func() []byte { return key }, random: random}, nil
}

func (f *FakeIdentity) mac(values ...string) string {
	mac := hmac.New(sha256.New, f.key())
	for _, v := range values {
		mac.Write([]byte(v))
		mac.Write([]byte{0})
	}
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func (f *FakeIdentity) AuthorizationURL(state, verifier, choice string) (string, error) {
	if choice != "" && (f.provider != "vk" || (choice != "mail_ru" && choice != "ok_ru")) {
		return "", errFakeIdentity
	}
	challenge := sha256.Sum256([]byte(verifier))
	sig := f.mac("authorize", state, base64.RawURLEncoding.EncodeToString(challenge[:]))
	params := url.Values{"state": {state}, "proof": {sig}}
	if choice != "" {
		params.Set("provider", choice)
		params.Set("prompt", "login")
	}
	return f.address + "?" + params.Encode(), nil
}

func (f *FakeIdentity) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	if !isLoopbackHost(r.Host) {
		w.WriteHeader(http.StatusNotFound)
		return
	}
	state, proof := r.URL.Query().Get("state"), r.URL.Query().Get("proof")
	if len(state) != 43 || len(proof) != 43 {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	const cookieName = "ovc_synthetic_identity"
	var subject string
	if cookie, err := r.Cookie(cookieName); err == nil {
		id, sig, ok := strings.Cut(cookie.Value, ".")
		if ok && len(id) == 43 && hmac.Equal([]byte(sig), []byte(f.mac("browser", id))) {
			subject = id
		}
	}
	if subject == "" {
		_, id, err := core.RandomToken(f.random, 32)
		if err != nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		subject = id
		http.SetCookie(w, &http.Cookie{Name: cookieName, Path: "/__test__/identity/" + f.provider, Value: id + "." + f.mac("browser", id), HttpOnly: true, Secure: true, SameSite: http.SameSiteLaxMode})
	}
	code := subject + "." + f.mac("code", subject, proof, state)
	q := url.Values{"state": {state}, "code": {code}}
	if f.provider == "vk" {
		q.Set("device_id", "synthetic")
	}
	http.Redirect(w, r, f.callback+"?"+q.Encode(), http.StatusSeeOther)
}

func (f *FakeIdentity) Subject(_ context.Context, state, verifier, code, device string) (string, error) {
	subject, sig, ok := strings.Cut(code, ".")
	if !ok || len(subject) != 43 || (f.provider == "vk" && device != "synthetic") {
		return "", errFakeIdentity
	}
	digest := sha256.Sum256([]byte(verifier))
	proof := f.mac("authorize", state, base64.RawURLEncoding.EncodeToString(digest[:]))
	if !hmac.Equal([]byte(sig), []byte(f.mac("code", subject, proof, state))) {
		return "", errFakeIdentity
	}
	return subject, nil
}
