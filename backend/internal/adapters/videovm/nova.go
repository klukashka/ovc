package videovm

import (
	"bytes"
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"

	"ovc/backend/internal/core"
)

type Status string

const (
	Active  Status = "ACTIVE"
	Shutoff Status = "SHUTOFF"
	Unknown Status = ""
)

var ErrUnavailable = errors.New("video compute operation unavailable")
var serverID = regexp.MustCompile("^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$")
var projectID = regexp.MustCompile("^[a-f0-9]{32}$")

type Client struct {
	endpoint string
	id       string
	project  string
	http     *http.Client
}

func New(base, project, id string) (*Client, error) {
	if base != "https://msk.cloud.vk.ru/infra/compute/v2.1" && base != "https://infra.mail.ru/infra/compute/v2.1" {
		return nil, ErrUnavailable
	}
	return newClient(base, project, id, nil)
}

func newClient(base, project, id string, roots *x509.CertPool) (*Client, error) {
	if !serverID.MatchString(id) || !projectID.MatchString(project) {
		return nil, ErrUnavailable
	}
	client := &http.Client{Timeout: 5 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		Transport: &http.Transport{TLSClientConfig: &tls.Config{MinVersion: tls.VersionTLS12, RootCAs: roots}, DisableCompression: true, MaxResponseHeaderBytes: 32768, IdleConnTimeout: time.Minute}}
	return &Client{endpoint: base + "/" + project + "/servers/" + id, id: id, project: project, http: client}, nil
}

func (c *Client) request(ctx context.Context, token core.Secret, body string) ([]byte, error) {
	if token.IsZero() {
		return nil, ErrUnavailable
	}
	method, address, expected := http.MethodGet, c.endpoint, http.StatusOK
	if body != "" {
		method, address, expected = http.MethodPost, address+"/action", http.StatusAccepted
	}
	req, err := http.NewRequestWithContext(ctx, method, address, strings.NewReader(body))
	if err != nil {
		return nil, ErrUnavailable
	}
	req.Header.Set("X-Auth-Token", token.Reveal())
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, ErrUnavailable
	}
	const limit = 128 << 10
	data, readErr := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	closeErr := resp.Body.Close()
	if readErr != nil || closeErr != nil || len(data) > limit || resp.StatusCode != expected {
		return nil, ErrUnavailable
	}
	return data, nil
}

func (c *Client) Inspect(ctx context.Context, token core.Secret) (Status, error) {
	data, err := c.request(ctx, token, "")
	if err != nil {
		return Unknown, err
	}
	if !unambiguous(data, "server") {
		return Unknown, ErrUnavailable
	}
	var outer struct {
		Server json.RawMessage `json:"server"`
	}
	if json.Unmarshal(data, &outer) != nil || !unambiguous(outer.Server, "id", "tenant_id", "status", "OS-EXT-STS:task_state") {
		return Unknown, ErrUnavailable
	}
	var response struct {
		Server struct {
			ID      string          `json:"id"`
			Project string          `json:"tenant_id"`
			Status  Status          `json:"status"`
			Task    json.RawMessage `json:"OS-EXT-STS:task_state"`
		} `json:"server"`
	}
	if json.Unmarshal(data, &response) != nil {
		return Unknown, ErrUnavailable
	}
	s := response.Server
	if s.ID != c.id || s.Project != c.project || string(s.Task) != "null" || (s.Status != Active && s.Status != Shutoff) {
		return Unknown, ErrUnavailable
	}
	return s.Status, nil
}

func (c *Client) Start(ctx context.Context, token core.Secret) error {
	_, err := c.request(ctx, token, `{"os-start":null}`)
	return err
}

func (c *Client) Stop(ctx context.Context, token core.Secret) error {
	_, err := c.request(ctx, token, `{"os-stop":null}`)
	return err
}

func unambiguous(data []byte, required ...string) bool {
	d := json.NewDecoder(bytes.NewReader(data))
	if t, err := d.Token(); err != nil || t != json.Delim('{') {
		return false
	}
	seen := make(map[string]bool, len(required))
	for d.More() {
		key, err := d.Token()
		name, ok := key.(string)
		if err != nil || !ok {
			return false
		}
		for _, field := range required {
			if strings.EqualFold(name, field) {
				if name != field || seen[field] {
					return false
				}
				seen[field] = true
			}
		}
		var value json.RawMessage
		if d.Decode(&value) != nil {
			return false
		}
	}
	end, err := d.Token()
	return err == nil && end == json.Delim('}') && len(seen) == len(required)
}
