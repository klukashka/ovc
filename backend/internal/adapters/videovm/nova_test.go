package videovm

import (
	"crypto/x509"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"ovc/backend/internal/core"
)

const testProject = "0123456789abcdef0123456789abcdef"
const testVM = "01234567-89ab-cdef-0123-456789abcdef"

func TestCompute(t *testing.T) {
	t.Parallel()
	token := core.NewSecret("synthetic")
	path := "/" + testProject + "/servers/" + testVM
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Auth-Token") != token.Reveal() {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		if r.Method == http.MethodGet && r.RequestURI == path {
			if _, err := io.WriteString(w, `{"server":{"id":"`+testVM+`","tenant_id":"`+testProject+`","status":"ACTIVE","OS-EXT-STS:task_state":null}}`); err != nil {
				t.Error(err)
			}
			return
		}
		body, err := io.ReadAll(r.Body)
		if err != nil || r.Method != http.MethodPost || r.RequestURI != path+"/action" {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		switch string(body) {
		case `{"os-stop":null}`:
			w.WriteHeader(http.StatusAccepted)
		case `{"os-start":null}`:
			w.WriteHeader(http.StatusConflict)
		default:
			w.WriteHeader(http.StatusForbidden)
		}
	}))
	defer server.Close()
	roots := x509.NewCertPool()
	roots.AddCert(server.Certificate())
	client, err := newClient(server.URL, testProject, testVM, roots)
	if err != nil {
		t.Fatal(err)
	}

	status, inspect := client.Inspect(t.Context(), token)
	stop := client.Stop(t.Context(), token)
	start := client.Start(t.Context(), token)

	if status != Active || inspect != nil || stop != nil || start == nil {
		t.Fatal("incorrect compute status or action")
	}
}

func TestComputeRefusesUntrustedResponses(t *testing.T) {
	t.Parallel()
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		token := r.Header.Get("X-Auth-Token")
		if r.URL.Path == "/other" {
			t.Error("followed redirect")
		}
		if token == "redirect" {
			http.Redirect(w, r, "/other", http.StatusTemporaryRedirect)
			return
		}
		body := `{"server":{"id":"` + testVM + `","tenant_id":"` + testProject + `","status":"ACTIVE","OS-EXT-STS:task_state":null}}`
		switch token {
		case "duplicate":
			body = strings.Replace(body, `"status":`, `"status":"ERROR","status":`, 1)
		case "alias":
			body = strings.Replace(body, `"status":`, `"Status":`, 1)
		case "merged":
			body = strings.Replace(body, `"server":`, `"server":{},"server":`, 1)
		case "identity":
			body = strings.Replace(body, testVM, "other", 1)
		case "pending":
			body = strings.Replace(body, "null", `"powering-off"`, 1)
		case "oversize":
			body += strings.Repeat(" ", 129<<10)
		}
		if _, err := io.WriteString(w, body); err != nil {
			t.Error(err)
		}
	}))
	defer server.Close()
	roots := x509.NewCertPool()
	roots.AddCert(server.Certificate())
	client, err := newClient(server.URL, testProject, testVM, roots)
	if err != nil {
		t.Fatal(err)
	}

	_, endpointErr := New(server.URL, testProject, testVM)
	_, idErr := newClient(server.URL, testProject, "../other", roots)
	var accepted bool
	for _, name := range []string{"duplicate", "alias", "merged", "identity", "pending", "oversize", "redirect", ""} {
		state, err := client.Inspect(t.Context(), core.NewSecret(name))
		accepted = accepted || state != Unknown || err == nil
	}

	if accepted || endpointErr == nil || idErr == nil {
		t.Fatal("accepted invalid compute evidence")
	}
}
