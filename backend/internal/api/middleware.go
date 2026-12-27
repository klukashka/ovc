package api

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"path"
	"regexp"
	"strings"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
)

const (
	requestIDHeader      = "X-Request-ID"
	requestReadDeadline  = 30 * time.Second
	requestWriteDeadline = 35 * time.Second
	pushWriteBudget      = 5 * time.Second
	unmatchedRoute       = "unmatched"
	healthPrefix         = "GET /api/v1/health/"
)

var validRequestID = regexp.MustCompile(`^[A-Za-z0-9._-]{1,64}$`)

var knownMethods = map[string]bool{
	http.MethodGet: true, http.MethodHead: true, http.MethodPost: true, http.MethodPut: true, http.MethodPatch: true,
	http.MethodDelete: true, http.MethodOptions: true, http.MethodConnect: true, http.MethodTrace: true,
}

type outermost struct {
	next          http.Handler
	logger        *slog.Logger
	now           func() time.Time
	newRequestID  func() string
	readDeadline  time.Duration
	writeDeadline time.Duration
}

func (m *outermost) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	start := m.now()
	requestID := m.requestID(r)
	ctx := core.WithRequestReadState(withAccessCounts(core.WithRequestActor(core.WithRequestID(r.Context(), requestID))))
	if r.URL.Path == pushSubscriptionPath && (r.Method == http.MethodPut || r.Method == http.MethodDelete) {
		budget := min(pushWriteBudget, m.writeDeadline-m.writeDeadline/4)
		var cancel context.CancelFunc
		ctx, cancel = context.WithDeadline(ctx, start.Add(budget))
		defer cancel()
	}
	r = r.WithContext(ctx)
	setBaseHeaders(w.Header(), requestID)
	recorder := &responseRecorder{ResponseWriter: w, status: http.StatusOK, ctx: ctx, logger: m.logger}

	defer func() {
		recovered := recover()
		if recovered == nil {
			m.logAccess(ctx, r, recorder, start)
			return
		}
		if recoveredErr, ok := recovered.(error); ok && errors.Is(recoveredErr, http.ErrAbortHandler) {
			m.logAccess(ctx, r, recorder, start)
			panic(http.ErrAbortHandler)
		}
		core.LogPanic(ctx, m.logger, "http", fmt.Sprintf("%T", recovered))
		if recorder.wroteHeader {
			m.logAccess(ctx, r, recorder, start)
			panic(http.ErrAbortHandler)
		}
		headers := w.Header()
		for name := range headers {
			headers.Del(name)
		}
		setBaseHeaders(headers, requestID)
		writeError(ctx, m.logger, recorder, domain.ErrorInternal)
		m.logAccess(ctx, r, recorder, start)
	}()

	controller := http.NewResponseController(recorder)
	if err := controller.SetReadDeadline(start.Add(m.readDeadline)); err != nil && !errors.Is(err, http.ErrNotSupported) {
		m.logger.LogAttrs(ctx, slog.LevelWarn, "http.deadline.failed", slog.String("kind", "read"))
	}
	if err := controller.SetWriteDeadline(start.Add(m.writeDeadline)); err != nil && !errors.Is(err, http.ErrNotSupported) {
		m.logger.LogAttrs(ctx, slog.LevelWarn, "http.deadline.failed", slog.String("kind", "write"))
	}
	if path.Clean(r.URL.Path) != r.URL.Path {
		writeError(ctx, m.logger, recorder, domain.ErrorNotFound)
		return
	}
	m.next.ServeHTTP(recorder, r)
}

func setBaseHeaders(headers http.Header, requestID string) {
	headers.Set(requestIDHeader, requestID)
	headers.Set("Referrer-Policy", "no-referrer")
	headers.Set("X-Content-Type-Options", "nosniff")
}

func (m *outermost) requestID(r *http.Request) string {
	values := r.Header.Values(requestIDHeader)
	if len(values) == 1 && validRequestID.MatchString(values[0]) {
		return values[0]
	}
	return m.newRequestID()
}

func (m *outermost) logAccess(ctx context.Context, r *http.Request, recorder *responseRecorder, start time.Time) {
	route := r.Pattern
	if route == "" {
		route = unmatchedRoute
	}
	level := slog.LevelInfo
	if strings.HasPrefix(route, healthPrefix) {
		level = slog.LevelDebug
	}
	attributes := append([]slog.Attr{
		slog.String("method", loggedMethod(r.Method)),
		slog.String("route", route),
		slog.Int("status", recorder.status),
		slog.Int64("duration_ms", m.now().Sub(start).Milliseconds()),
	}, accessCountAttributes(ctx)...)
	if core.ClientWentAway(r.Context(), m.now()) {
		attributes = append(attributes, slog.Bool("aborted", true))
	}
	m.logger.LogAttrs(ctx, level, "http.request.completed", attributes...)
}

func loggedMethod(method string) string {
	if knownMethods[method] {
		return method
	}
	return "other"
}

type responseRecorder struct {
	http.ResponseWriter
	ctx         context.Context
	status      int
	wroteHeader bool
	intercepted bool
	logger      *slog.Logger
}

func (r *responseRecorder) WriteHeader(status int) {
	if r.wroteHeader {
		return
	}
	if (status == http.StatusNotFound || status == http.StatusMethodNotAllowed) && strings.HasPrefix(r.Header().Get("Content-Type"), "text/plain") {
		r.intercepted = true
		r.wroteHeader = true
		r.status = status
		writeError(r.ctx, r.logger, r.ResponseWriter, domain.ErrorCodeForStatus(status))
		return
	}
	r.wroteHeader = true
	r.status = status
	if status >= http.StatusBadRequest {
		r.Header().Set("Cache-Control", noStore)
	}
	r.ResponseWriter.WriteHeader(status)
}

func (r *responseRecorder) Write(body []byte) (int, error) {
	if !r.wroteHeader {
		r.WriteHeader(http.StatusOK)
	}
	if r.intercepted {
		return len(body), nil
	}
	return r.ResponseWriter.Write(body)
}

func (r *responseRecorder) Unwrap() http.ResponseWriter {
	return r.ResponseWriter
}

func (r *responseRecorder) SetReadDeadline(deadline time.Time) error {
	return core.SetRequestReadDeadline(r.ctx, deadline, http.NewResponseController(r.ResponseWriter).SetReadDeadline)
}
