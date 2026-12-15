package identity

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type Provider string

const (
	Yandex Provider = "yandex"
	VK     Provider = "vk"
)

var ErrProvider = errors.New("external identity provider rejected the request")

type Client struct {
	provider  Provider
	clientID  string
	callback  string
	authorize string
	token     string
	profile   string
	http      *http.Client
}

func New(provider Provider, clientID, callback string) (*Client, error) {
	addr, err := url.Parse(callback)
	if err != nil || addr.Scheme != "https" || addr.Hostname() == "" || addr.User != nil || addr.RawQuery != "" || addr.Fragment != "" || clientID == "" {
		return nil, ErrProvider
	}
	c := &Client{provider: provider, clientID: clientID, callback: callback, http: &http.Client{
		Timeout:       8 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		Transport:     &http.Transport{MaxIdleConnsPerHost: 4, IdleConnTimeout: time.Minute},
	}}
	switch provider {
	case Yandex:
		c.authorize = "https://oauth.yandex.ru/authorize"
		c.token = "https://oauth.yandex.ru/token"
		c.profile = "https://login.yandex.ru/info?format=json"
	case VK:
		c.authorize = "https://id.vk.ru/authorize"
		c.token = "https://id.vk.ru/oauth2/auth"
		c.profile = "https://id.vk.ru/oauth2/user_info"
	default:
		return nil, ErrProvider
	}
	return c, nil
}

func (c *Client) AuthorizationURL(state, verifier, choice string) (string, error) {
	digest := sha256.Sum256([]byte(verifier))
	params := url.Values{"response_type": {"code"}, "client_id": {c.clientID}, "redirect_uri": {c.callback}, "code_challenge_method": {"S256"}, "code_challenge": {base64.RawURLEncoding.EncodeToString(digest[:])}, "state": {state}}
	if choice != "" {
		if c.provider != VK || (choice != "mail_ru" && choice != "ok_ru") {
			return "", ErrProvider
		}
		params.Set("provider", choice)
		params.Set("prompt", "login")
	}
	return c.authorize + "?" + params.Encode(), nil
}

type exchangeResult struct {
	AccessToken string `json:"access_token"`
	State       string `json:"state"`
}

func (c *Client) Subject(ctx context.Context, state, verifier, code, device string) (string, error) {
	form := url.Values{"grant_type": {"authorization_code"}, "client_id": {c.clientID}, "redirect_uri": {c.callback}, "code": {code}, "code_verifier": {verifier}}
	if c.provider == VK {
		if device == "" {
			return "", ErrProvider
		}
		form.Set("state", state)
		form.Set("device_id", device)
	}
	req, err := post(ctx, c.token, form)
	if err != nil {
		return "", err
	}
	var tokens exchangeResult
	if err := readResponse(c.http, req, &tokens); err != nil {
		return "", err
	}
	if tokens.AccessToken == "" || (c.provider == VK && (tokens.State == "" || tokens.State != state)) {
		return "", ErrProvider
	}
	if c.provider == VK {
		req, err = post(ctx, c.profile, url.Values{"client_id": {c.clientID}, "access_token": {tokens.AccessToken}})
		if err != nil {
			return "", err
		}
		var profile struct {
			User struct {
				ID string `json:"user_id"`
			} `json:"user"`
		}
		if err := readResponse(c.http, req, &profile); err != nil {
			return "", err
		}
		return validateSubject(profile.User.ID)
	}
	req, err = http.NewRequestWithContext(ctx, http.MethodGet, c.profile, nil)
	if err != nil {
		return "", ErrProvider
	}
	req.Header.Set("Authorization", "OAuth "+tokens.AccessToken)
	var profile struct {
		ID       string `json:"id"`
		ClientID string `json:"client_id"`
	}
	if err := readResponse(c.http, req, &profile); err != nil {
		return "", err
	}
	if profile.ClientID != c.clientID {
		return "", ErrProvider
	}
	return validateSubject(profile.ID)
}

func validateSubject(subject string) (string, error) {
	if subject == "" || len(subject) > 255 || strings.TrimSpace(subject) != subject {
		return "", ErrProvider
	}
	return subject, nil
}

func post(ctx context.Context, address string, form url.Values) (*http.Request, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, address, strings.NewReader(form.Encode()))
	if err != nil {
		return nil, ErrProvider
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	return req, nil
}

func readResponse[T any](client *http.Client, req *http.Request, dest *T) (result error) {
	response, err := client.Do(req)
	if err != nil {
		return ErrProvider
	}
	defer func() {
		if err := response.Body.Close(); err != nil {
			result = ErrProvider
		}
	}()
	if response.StatusCode != http.StatusOK {
		return ErrProvider
	}
	const limit = 64 << 10
	data, err := io.ReadAll(io.LimitReader(response.Body, limit+1))
	if err != nil || len(data) > limit || json.Unmarshal(data, dest) != nil {
		return ErrProvider
	}
	return nil
}
