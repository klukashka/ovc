package files

import (
	"bytes"
	"context"
	"encoding/hex"
	"errors"
	"image/png"
	"log/slog"
	"net"
	"net/http"
	"testing"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
)

func previewListener(t *testing.T) net.Listener {
	t.Helper()
	listener, err := (&net.ListenConfig{}).Listen(t.Context(), "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	return listener
}

func TestPreviewServerStopsOnRenderPanic(t *testing.T) {
	t.Parallel()
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	listener := previewListener(t)
	started := make(chan struct{})
	server := &http.Server{ReadHeaderTimeout: time.Second, BaseContext: func(net.Listener) context.Context {
		close(started)
		return ctx
	}}
	run := func(runCtx context.Context) error {
		select {
		case <-started:
			panic("preview render failure")
		case <-runCtx.Done():
			return runCtx.Err()
		}
	}

	err := servePreview(ctx, slog.New(slog.DiscardHandler), server, listener, run)

	if ctx.Err() != nil || !errors.Is(err, core.ErrPanicked) {
		t.Fatalf("preview server returned %v with parent context error %v", err, ctx.Err())
	}
}

func TestPreviewServerStopsOnParentCancellation(t *testing.T) {
	t.Parallel()
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	listener := previewListener(t)
	w := &previewWorker{queue: make(chan previewTask)}
	server := &http.Server{Handler: w, ReadHeaderTimeout: time.Second, BaseContext: func(net.Listener) context.Context {
		cancel()
		return ctx
	}}

	err := servePreview(ctx, slog.New(slog.DiscardHandler), server, listener, w.run)

	if err != nil || !errors.Is(ctx.Err(), context.Canceled) {
		t.Fatalf("preview server returned %v with parent context error %v", err, ctx.Err())
	}
}

func TestPreviewRefusesInvalidPageFrames(t *testing.T) {
	for _, tc := range []struct {
		name  string
		frame []byte
	}{
		{"page count", []byte{0, 0, 0, 81}},
		{"page size", []byte{0, 0, 0, 1, 0, 128, 0, 1}},
		{"invalid PNG", []byte{0, 0, 0, 1, 0, 0, 0, 4, 1, 2, 3, 4}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			source := bytes.NewReader(tc.frame)

			_, err := readPreviewPages(source)

			if !errors.Is(err, ErrUnsupported) {
				t.Fatalf("want unsupported preview, got %v", err)
			}
		})
	}
}

func TestPreviewQueueDeduplicatesWhileFull(t *testing.T) {
	w := previewWorker{queue: make(chan previewTask, 1), pending: make(map[domain.AttachmentID]bool)}
	job := previewTask{attachment: domain.AttachmentID{1}}
	w.lookup(job, 1)

	_, duplicate := w.lookup(job, 1)
	_, other := w.lookup(previewTask{attachment: domain.AttachmentID{2}}, 1)

	if duplicate != http.StatusAccepted || other != http.StatusServiceUnavailable || len(w.queue) != 1 {
		t.Fatalf("unexpected queue results %d, %d, depth %d", duplicate, other, len(w.queue))
	}
}

func TestPreviewDecodesAndReencodesPage(t *testing.T) {
	frame, err := hex.DecodeString("000000010000005c89504e470d0a1a0a0000000d49484452000000080000000308000000008ba311940000000b49444154789c6360c00900001b0001ca3c4a0d0000000049454e44ae42608264697363617264656420747261696c696e67206279746573")
	if err != nil {
		t.Fatal(err)
	}

	result, err := readPreviewPages(bytes.NewReader(frame))

	if err != nil || len(result.pages) != 1 {
		t.Fatalf("wrong normalized page: %v", err)
	}
	page := result.pages[0]
	dimensions, err := png.DecodeConfig(bytes.NewReader(page))
	if err != nil || dimensions.Width != 8 || dimensions.Height != 3 || bytes.Contains(page, []byte("discarded trailing bytes")) {
		t.Fatalf("normalized page carries unexpected data: %v", err)
	}
}
