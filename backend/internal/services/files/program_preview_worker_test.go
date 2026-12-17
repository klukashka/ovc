package files

import (
	"bytes"
	"context"
	"encoding/hex"
	"errors"
	"image/png"
	"io"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/exec"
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

func servePreviewWithDeadline(t *testing.T, ctx context.Context, server *http.Server, listener net.Listener, run func(context.Context) error) error {
	t.Helper()
	logger := slog.New(slog.DiscardHandler)
	var serverErr error
	done := core.Run(t.Context(), logger, "preview-server-test", func() error {
		serverErr = servePreview(ctx, logger, server, listener, run)
		return nil
	})
	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("preview server itself panicked: %v", err)
		}
		return serverErr
	case <-time.After(5 * time.Second):
		t.Fatal("preview server did not finish shutdown")
		return context.DeadlineExceeded
	}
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

	err := servePreviewWithDeadline(t, ctx, server, listener, run)

	if ctx.Err() != nil || !errors.Is(err, core.ErrPanicked) {
		t.Fatalf("preview server returned %v with parent context error %v", err, ctx.Err())
	}
}

func TestPreviewPanicAfterCommandStartReapsProcessAndCleansUp(t *testing.T) {
	t.Parallel()
	checkPreviewPanicCleanup(t, false)
}

func TestPreviewDecoderPanicReportsContainerCleanupFailure(t *testing.T) {
	t.Parallel()
	checkPreviewPanicCleanup(t, true)
}

func checkPreviewPanicCleanup(t *testing.T, failCleanup bool) {
	t.Helper()
	var logs bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&logs, nil))
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	input, writer := io.Pipe()
	defer func() {
		if err := writer.Close(); err != nil {
			t.Error(err)
		}
	}()
	command := exec.CommandContext(ctx, "/bin/cat")
	command.Stdin = io.MultiReader(bytes.NewReader([]byte{1}), input)
	root, err := os.OpenRoot(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		if err := root.Close(); err != nil {
			t.Error(err)
		}
	}()
	if failCleanup {
		if err := root.Mkdir("job.cid", 0o700); err != nil {
			t.Fatal(err)
		}
	}
	decode := func(stdout io.Reader) (previewResult, error) {
		var first [1]byte
		if _, err := io.ReadFull(stdout, first[:]); err != nil {
			return previewResult{}, err
		}
		panic("preview decoder failed after reading output")
	}
	var waited, bounded, closed bool
	var cleanupErr error
	closeInput := func() error {
		err := input.Close()
		closed = err == nil
		return err
	}
	cleanup := func(cleanupCtx context.Context) error {
		deadline, ok := cleanupCtx.Deadline()
		parentDeadline, _ := ctx.Deadline()
		bounded = ok && deadline.Before(parentDeadline) && cleanupCtx.Err() == nil
		waited = command.ProcessState != nil
		cleanupErr = removePreviewContainer(cleanupCtx, root, "")
		return cleanupErr
	}

	done := core.Run(ctx, logger, "program-render", func() error {
		_, err := runPreviewCommand(ctx, logger, command, closeInput, decode, cleanup)
		return err
	})

	select {
	case err := <-done:
		if !errors.Is(err, core.ErrPanicked) || ctx.Err() != nil {
			t.Fatalf("decoder panic returned %v with parent context error %v", err, ctx.Err())
		}
	case <-ctx.Done():
		t.Fatal("preview command did not finish after the decoder panicked")
	}
	if !waited || !bounded || command.ProcessState == nil || command.ProcessState.Success() {
		t.Fatalf("preview command state %v, cleanup after wait=%t bounded=%t", command.ProcessState, waited, bounded)
	}
	if (cleanupErr != nil) != failCleanup {
		t.Fatalf("unexpected cleanup outcome, expected failure=%t", failCleanup)
	}
	if failCleanup {
		if !bytes.Contains(logs.Bytes(), []byte("level=WARN msg=program.preview.failed kind=error\n")) {
			t.Fatal("missing normalized cleanup warning")
		}
		if bytes.Contains(logs.Bytes(), []byte("job.cid")) || bytes.Contains(logs.Bytes(), []byte(cleanupErr.Error())) {
			t.Fatal("cleanup diagnostics exposed the container file or raw error")
		}
	}
	if !closed {
		t.Fatal("preview input was not closed")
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

	err := servePreviewWithDeadline(t, ctx, server, listener, w.run)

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
