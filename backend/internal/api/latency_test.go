package api

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/adapters/apilatency"
	"ovc/backend/internal/adapters/clock"
)

func TestAPILatencyUsesCompletedRequests(t *testing.T) {
	var classes []bool
	at := time.Unix(2000, 0)
	handler, err := NewHandler(Options{
		Logger: slog.New(slog.DiscardHandler),
		Now: func() time.Time {
			at = at.Add(17 * time.Millisecond)
			return at
		},
		NewRequestID: func() string { return "test" },
		ObserveLatency: func(write bool, milliseconds int64, completedAt time.Time) {
			classes = append(classes, write)
			if milliseconds != 17 || !completedAt.Equal(at.Add(-17*time.Millisecond)) {
				t.Errorf("wrong elapsed time %d or completion time %v", milliseconds, completedAt)
			}
		},
		Mount: func(mux *http.ServeMux) {
			mux.HandleFunc("GET /api/v1/p95-synthetic", func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusOK)
			})
			mux.HandleFunc("POST /api/v1/p95-synthetic", func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(http.StatusNoContent)
			})
			mux.HandleFunc("GET /api/v1/p95-transfer", func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				w.Header().Set("Content-Disposition", "attachment")
				w.WriteHeader(http.StatusOK)
			})
			mux.HandleFunc("GET /api/v1/p95-stream", func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set("Content-Type", "text/event-stream")
				w.WriteHeader(http.StatusOK)
			})
			mux.HandleFunc("GET /api/v1/p95-error", func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(http.StatusInternalServerError)
			})
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, request := range []struct{ method, path string }{
		{"GET", "/api/v1/p95-synthetic"}, {"POST", "/api/v1/p95-synthetic"}, {"GET", "/api/v1/health/live"},
		{"GET", "/api/v1/legal/operator"},
		{"GET", "/api/v1/p95-transfer"}, {"GET", "/api/v1/p95-stream"}, {"GET", "/api/v1/p95-error"}, {"GET", "/unmatched"},
	} {
		handler.ServeHTTP(httptest.NewRecorder(), httptest.NewRequestWithContext(t.Context(), request.method, request.path, nil))
	}
	if !slices.Equal(classes, []bool{false, true, false}) {
		t.Fatalf("expected only successful ordinary read and write requests, got %v", classes)
	}
}

func TestAPIWriteEligibilityPreservesFirstHeaderValue(t *testing.T) {
	for _, test := range []struct {
		name    string
		status  int
		headers http.Header
		include bool
	}{
		{name: "no content", status: http.StatusNoContent, include: true},
		{name: "no content with attachment", status: http.StatusNoContent, headers: http.Header{"Content-Disposition": {"attachment"}}},
		{name: "first disposition empty", status: http.StatusNoContent, headers: http.Header{"Content-Disposition": {"", "attachment"}}, include: true},
		{name: "JSON with parameters", status: http.StatusCreated, headers: http.Header{"Content-Type": {"application/json; charset=utf-8"}}, include: true},
		{name: "first content type non-JSON", status: http.StatusCreated, headers: http.Header{"Content-Type": {"text/plain", "application/json"}}},
	} {
		t.Run(test.name, func(t *testing.T) {
			request := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/api/v1/p95-synthetic", nil)
			request.Pattern = "POST /api/v1/p95-synthetic"
			response := httptest.NewRecorder()
			for name, values := range test.headers {
				response.Header()[name] = values
			}
			recorder := &responseRecorder{ResponseWriter: response, status: test.status}

			write, include := apiLatencyClass(request, recorder)

			if include != test.include || write != test.include {
				t.Fatalf("classified %q as write=%t, include=%t", test.name, write, include)
			}
		})
	}
}

func TestAPILatencyOmitsTransportWriteFailure(t *testing.T) {
	at := clock.System{}
	observed := make(chan bool, 1)
	written := make(chan error, 1)
	handler, err := NewHandler(Options{
		Logger: slog.New(slog.DiscardHandler), Now: at.Now, NewRequestID: func() string { return "test" },
		ObserveLatency: func(bool, int64, time.Time) { observed <- true },
		Mount: func(mux *http.ServeMux) {
			mux.HandleFunc("GET /api/v1/p95-broken", func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				if err := http.NewResponseController(w).SetWriteDeadline(at.Now().Add(-time.Second)); err != nil {
					written <- err
					return
				}
				w.WriteHeader(http.StatusOK)
				_, err := w.Write(make([]byte, 64<<10))
				written <- err
			})
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(handler)
	defer server.Close()
	client := server.Client()
	client.Timeout = 5 * time.Second
	request, err := http.NewRequestWithContext(t.Context(), http.MethodGet, server.URL+"/api/v1/p95-broken", nil)
	if err != nil {
		t.Fatal(err)
	}

	response, requestErr := client.Do(request)
	if response != nil {
		if err := response.Body.Close(); err != nil {
			t.Fatal(err)
		}
	}
	server.Close()

	if requestErr == nil {
		t.Fatal("the client did not observe the expired write deadline")
	}
	select {
	case err := <-written:
		if err == nil {
			t.Fatal("the handler did not observe a write failure")
		}
	default:
		t.Fatal("the request did not reach the handler")
	}
	if len(observed) != 0 {
		t.Fatal("the request with a failed response write was counted")
	}
}

func BenchmarkAPILatencyOverhead(b *testing.B) {
	for _, method := range []string{http.MethodGet, http.MethodPost} {
		b.Run(method, func(b *testing.B) {
			benchmarkAPILatency(b, method)
		})
	}
}

func benchmarkAPILatency(b *testing.B, method string) {
	const path = "/api/v1/p95-synthetic"
	type item struct {
		Name string `json:"name"`
		Rank int    `json:"rank"`
	}
	page := make([]item, 32)
	for i := range page {
		page[i] = item{Name: "synthetic", Rank: i}
	}
	raw, err := json.Marshal(page)
	if err != nil {
		b.Fatal(err)
	}
	payload := string(raw)
	options := Options{
		Logger: slog.New(slog.DiscardHandler), Now: (clock.System{}).Now, NewRequestID: func() string { return "p95-test" },
		Mount: func(mux *http.ServeMux) {
			mux.HandleFunc("GET "+path, func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				if err := json.NewEncoder(w).Encode(page); err != nil {
					panic(err)
				}
			})
			mux.HandleFunc("POST "+path, func(w http.ResponseWriter, r *http.Request) {
				var items []item
				if err := json.NewDecoder(r.Body).Decode(&items); err != nil {
					panic(err)
				}
				w.WriteHeader(http.StatusNoContent)
			})
		},
	}
	disabled, err := NewHandler(options)
	if err != nil {
		b.Fatal(err)
	}
	options.ObserveLatency = new(apilatency.Meter).Observe
	enabled, err := NewHandler(options)
	if err != nil {
		b.Fatal(err)
	}
	handlers := [2]http.Handler{disabled, enabled}
	readings := [2][]int64{make([]int64, 0, 20000), make([]int64, 0, 20000)}
	source := clock.System{}
	mode := 0
	for b.Loop() {
		var body io.Reader
		if method == http.MethodPost {
			body = strings.NewReader(payload)
		}
		request, response := httptest.NewRequestWithContext(b.Context(), method, path, body), httptest.NewRecorder()
		start := source.Now()
		handlers[mode].ServeHTTP(response, request)
		elapsed := source.Now().Sub(start).Nanoseconds()
		if response.Code < 200 || response.Code >= 300 {
			b.Fatalf("synthetic request failed: %d", response.Code)
		}
		if len(readings[mode]) < cap(readings[mode]) {
			readings[mode] = append(readings[mode], elapsed)
		}
		mode = 1 - mode
	}
	if len(readings[0]) < 100 || len(readings[1]) < 100 {
		return
	}
	p95 := func(samples []int64) float64 {
		slices.Sort(samples)
		return float64(samples[len(samples)-len(samples)/20-1])
	}
	before, after := p95(readings[0]), p95(readings[1])
	b.ReportMetric(before, "disabled-p95-ns")
	b.ReportMetric(after, "enabled-p95-ns")
	b.ReportMetric(100*(after/before-1), "p95-delta-%")
}
