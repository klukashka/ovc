package api_test

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"ovc/backend/internal/adapters/clock"
	"ovc/backend/internal/api"
	"ovc/backend/internal/core"
)

func TestPublicOperatorIsEmptyByDefault(t *testing.T) {
	h := newHarness(t, nil, nil, false)
	request := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/v1/legal/operator", nil)
	response := httptest.NewRecorder()

	h.handler.ServeHTTP(response, request)

	if response.Code != http.StatusOK || response.Header().Get("Cache-Control") != "no-store" {
		t.Fatal(response.Code, response.Header())
	}
	var body map[string]string
	if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if len(body) != 5 {
		t.Fatal("unexpected public fields")
	}
	for _, key := range []string{"name", "email", "address", "cloud", "mail"} {
		if value, ok := body[key]; !ok || value != "" {
			t.Fatal(key)
		}
	}
}

func TestPublicOperatorPublishesOnlyContactFields(t *testing.T) {
	profile, err := core.NewPublicOperator("Example", "contact@example.test", "Test Street", "Test Cloud Street", "Test Mail Street")
	if err != nil {
		t.Fatal(err)
	}
	logs := &safeBuffer{}
	logging := core.NewLogging(logs, slog.LevelDebug, core.LogFormatJSON)
	handler, err := api.NewHandler(api.Options{Logger: logging.Logger, Now: clock.System{}.Now, NewRequestID: core.NewRandomID, PublicOperator: profile})
	if err != nil {
		t.Fatal(err)
	}
	request := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/v1/legal/operator", nil)
	response := httptest.NewRecorder()

	handler.ServeHTTP(response, request)

	if err := logging.Close(); err != nil {
		t.Fatal(err)
	}
	for _, field := range []string{"Example", "contact@example.test", "Test Street"} {
		if strings.Contains(logs.String(), field) {
			t.Fatal("contact field in log")
		}
	}
	if response.Code != http.StatusOK || response.Header().Get("Cache-Control") != "no-store" {
		t.Fatal(response.Code)
	}
	var body map[string]string
	if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if len(body) != 5 || body["name"] != "Example" || body["email"] != "contact@example.test" || body["address"] != "Test Street" || body["cloud"] != "Test Cloud Street" || body["mail"] != "Test Mail Street" {
		t.Fatal("unexpected contact details")
	}
}
