package files

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"image/png"
	"io"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	"ovc/backend/internal/adapters/clock"
	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

const previewDocumentLimit = 48 << 20
const previewCacheLimit = 96 << 20

func previewExtension(media string) string {
	switch media {
	case "application/pdf":
		return "pdf"
	case "application/vnd.openxmlformats-officedocument.presentationml.presentation":
		return "pptx"
	case "application/vnd.oasis.opendocument.presentation":
		return "odp"
	case "video/mp4":
		return ""
	}
	return ""
}

type previewTask struct {
	viewer     domain.UserID
	program    domain.ProgramID
	lesson     domain.ProgramLessonID
	material   domain.MaterialID
	attachment domain.AttachmentID
}

type previewResult struct {
	pages   [][]byte
	size    int
	expires time.Time
}

type previewWorker struct {
	service *Service
	mutex   sync.Mutex
	pending map[domain.AttachmentID]bool
	results map[domain.AttachmentID]previewResult
	queue   chan previewTask
	total   int
}

func (s *Service) RunPreviewWorker(ctx context.Context) (returnErr error) {
	dir := s.deps.ProgramPreviewDir
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	if err := privatePreviewDirectory(dir); err != nil {
		return err
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return err
	}
	defer func() { returnErr = errors.Join(returnErr, root.Close()) }()
	lock, err := root.OpenFile("worker.lock", os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return err
	}
	defer func() { returnErr = errors.Join(returnErr, lock.Close()) }()
	if err := syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		return err
	}
	path := filepath.Join(dir, "preview.sock")
	if err := os.Remove(path); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	listener, err := (&net.ListenConfig{}).Listen(ctx, "unix", path)
	if err != nil {
		return err
	}

	w := &previewWorker{service: s, queue: make(chan previewTask, 4), pending: make(map[domain.AttachmentID]bool), results: make(map[domain.AttachmentID]previewResult)}
	server := &http.Server{Handler: w, ReadHeaderTimeout: 2 * time.Second, ReadTimeout: 5 * time.Second, WriteTimeout: 5 * time.Second, IdleTimeout: 5 * time.Second, MaxHeaderBytes: 4096, BaseContext: func(net.Listener) context.Context { return ctx }}
	return servePreview(ctx, s.deps.Logger, server, listener, w.run)
}

func servePreview(ctx context.Context, logger *slog.Logger, server *http.Server, listener net.Listener, run func(context.Context) error) error {
	runCtx, stop := context.WithCancel(ctx)
	done := core.Run(runCtx, logger, "program-render", func() error {
		defer stop()
		return run(runCtx)
	})
	closed := make(chan struct{})
	context.AfterFunc(runCtx, func() {
		defer close(closed)
		if err := server.Close(); err != nil {
			logger.LogAttrs(ctx, slog.LevelWarn, "program.preview.failed", slog.String("kind", core.ErrorKind(err)))
		}
	})
	err := server.Serve(listener)
	stop()
	<-closed
	buildErr := <-done
	if errors.Is(err, http.ErrServerClosed) {
		err = nil
	}
	return errors.Join(err, buildErr)
}

func (w *previewWorker) ServeHTTP(writer http.ResponseWriter, req *http.Request) {
	parts := strings.Split(strings.TrimPrefix(req.URL.Path, "/"), "/")
	if req.Method != http.MethodGet || len(parts) != 5 {
		writer.WriteHeader(http.StatusNotFound)
		return
	}
	viewer, ok := domain.ParseUUID[domain.UserID](parts[0])
	program, pok := domain.ParseUUID[domain.ProgramID](parts[1])
	lesson, lok := domain.ParseUUID[domain.ProgramLessonID](parts[2])
	material, mok := domain.ParseUUID[domain.MaterialID](parts[3])
	page, err := strconv.Atoi(parts[4])
	if !ok || !pok || !lok || !mok || err != nil || page < 1 || page > 80 {
		writer.WriteHeader(http.StatusNotFound)
		return
	}
	file, err := w.service.ProgramMaterial(req.Context(), viewer, program, lesson, material)
	if errors.Is(err, ErrNotFound) {
		writer.WriteHeader(http.StatusNotFound)
		return
	}
	if err != nil {
		writer.WriteHeader(http.StatusServiceUnavailable)
		return
	}
	if previewExtension(file.MediaType) == "" {
		writer.WriteHeader(http.StatusNotFound)
		return
	}
	result, status := w.lookup(previewTask{viewer, program, lesson, material, file.AttachmentID}, page)
	if status != http.StatusOK {
		writer.WriteHeader(status)
		return
	}
	data := result.pages[page-1]
	writer.Header().Set("X-Page-Count", strconv.Itoa(len(result.pages)))
	writer.Header().Set("Content-Length", strconv.Itoa(len(data)))
	writer.Header().Set("Content-Type", "image/png")
	if _, err := writer.Write(data); err != nil {
		w.service.deps.Logger.LogAttrs(req.Context(), slog.LevelWarn, "program.preview.failed", slog.String("kind", "write"))
	}
}

func (w *previewWorker) lookup(job previewTask, page int) (previewResult, int) {
	w.mutex.Lock()
	defer w.mutex.Unlock()
	if found, ok := w.results[job.attachment]; ok && (clock.System{}).Now().Before(found.expires) {
		if len(found.pages) == 0 {
			return previewResult{}, http.StatusUnprocessableEntity
		}
		if page > len(found.pages) {
			return previewResult{}, http.StatusNotFound
		}
		return found, http.StatusOK
	}
	if !w.pending[job.attachment] {
		select {
		case w.queue <- job:
			w.pending[job.attachment] = true
		default:
			return previewResult{}, http.StatusServiceUnavailable
		}
	}
	return previewResult{}, http.StatusAccepted
}

func (w *previewWorker) expire(now time.Time) {
	for id, result := range w.results {
		if !result.expires.After(now) {
			w.total -= result.size
			delete(w.results, id)
		}
	}
}

func (w *previewWorker) finish(id domain.AttachmentID, result previewResult) {
	w.mutex.Lock()
	defer w.mutex.Unlock()
	delete(w.pending, id)
	w.expire((clock.System{}).Now())
	if old, ok := w.results[id]; ok {
		w.total -= old.size
		delete(w.results, id)
	}
	for w.total+result.size > previewCacheLimit || len(w.results) >= 128 {
		var oldest domain.AttachmentID
		var expiry time.Time
		for key, entry := range w.results {
			if expiry.IsZero() || entry.expires.Before(expiry) {
				oldest, expiry = key, entry.expires
			}
		}
		w.total -= w.results[oldest].size
		delete(w.results, oldest)
	}
	w.results[id] = result
	w.total += result.size
}

func (w *previewWorker) run(ctx context.Context) error {
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return nil
		case now := <-ticker.C:
			w.mutex.Lock()
			w.expire(now)
			w.mutex.Unlock()
		case job := <-w.queue:
			result, err := w.build(ctx, job)
			if err != nil {
				result = previewResult{expires: (clock.System{}).Now().Add(time.Minute)}
				w.service.deps.Logger.LogAttrs(ctx, slog.LevelWarn, "program.preview.failed", slog.String("kind", core.ErrorKind(err)))
			}
			w.finish(job.attachment, result)
		}
	}
}

func readPreviewPages(source io.Reader) (previewResult, error) {
	var count uint32
	if err := binary.Read(source, binary.BigEndian, &count); err != nil {
		return previewResult{}, err
	}
	if count < 1 || count > 80 {
		return previewResult{}, ErrUnsupported
	}
	result := previewResult{expires: (clock.System{}).Now().Add(5 * time.Minute)}
	var rawTotal uint64
	for range count {
		var size uint32
		if err := binary.Read(source, binary.BigEndian, &size); err != nil {
			return previewResult{}, err
		}
		rawTotal += uint64(size)
		if size == 0 || size > 8<<20 || rawTotal > previewDocumentLimit {
			return previewResult{}, ErrUnsupported
		}
		raw := make([]byte, size)
		if _, err := io.ReadFull(source, raw); err != nil {
			return previewResult{}, err
		}
		config, err := png.DecodeConfig(bytes.NewReader(raw))
		if err != nil || config.Width < 1 || config.Height < 1 || config.Width > 1440 || config.Height > 1440 {
			return previewResult{}, ErrUnsupported
		}
		img, err := png.Decode(bytes.NewReader(raw))
		if err != nil {
			return previewResult{}, ErrUnsupported
		}
		var safe bytes.Buffer
		if err := png.Encode(&safe, img); err != nil {
			return previewResult{}, err
		}
		result.size += safe.Len()
		if safe.Len() > 8<<20 || result.size > previewDocumentLimit {
			return previewResult{}, ErrUnsupported
		}
		result.pages = append(result.pages, safe.Bytes())
	}
	var trailing [1]byte
	if n, err := io.ReadFull(source, trailing[:]); n != 0 || !errors.Is(err, io.EOF) {
		return previewResult{}, ErrUnsupported
	}
	return result, nil
}

func (w *previewWorker) build(parent context.Context, job previewTask) (previewResult, error) {
	ctx, cancel := context.WithTimeout(parent, 75*time.Second)
	defer cancel()
	file, err := w.service.ProgramMaterial(ctx, job.viewer, job.program, job.lesson, job.material)
	if err != nil {
		return previewResult{}, err
	}
	if file.AttachmentID != job.attachment {
		return previewResult{}, ErrNotFound
	}
	socket := w.service.deps.ProgramRendererSocket
	info, err := os.Stat(socket)
	if err != nil {
		return previewResult{}, err
	}
	if !filepath.IsAbs(socket) || info.Mode()&os.ModeSocket == 0 {
		return previewResult{}, ErrUnsupported
	}
	return w.convert(ctx, file, "unix://"+socket)
}

func (w *previewWorker) convert(ctx context.Context, file repositories.ProgramMaterial, endpoint string) (output previewResult, returnErr error) {
	ext := previewExtension(file.MediaType)
	if ext == "" || file.SizeBytes <= 0 || file.SizeBytes > 100_000_000 {
		return previewResult{}, ErrUnsupported
	}
	source, err := w.service.deps.Objects.Open(ctx, file.StorageKey)
	if err != nil {
		return previewResult{}, err
	}
	closed := false
	closeSource := func() error {
		if closed {
			return nil
		}
		closed = true
		return source.Close()
	}
	defer func() { returnErr = errors.Join(returnErr, closeSource()) }()
	root, err := os.OpenRoot(w.service.deps.ProgramPreviewDir)
	if err != nil {
		return previewResult{}, err
	}
	defer func() { returnErr = errors.Join(returnErr, root.Close()) }()
	if err := removePreviewContainer(ctx, root, endpoint); err != nil {
		return previewResult{}, err
	}
	command := exec.CommandContext(ctx, "docker", "run", "--rm", "--pull=never", "--cidfile", "job.cid", "--network", "none", "--log-driver", "none", "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--memory", "512m", "--memory-swap", "512m", "--pids-limit", "96", "--cpus", "1", "--tmpfs", "/tmp:rw,nosuid,nodev,noexec,size=192m,mode=1777", "--user", "65534:65534", "--env", "OVC_PREVIEW_FORMAT", "-i", "ovc-program-renderer:2")
	command.Dir = w.service.deps.ProgramPreviewDir
	command.Env = []string{"PATH=/usr/local/bin:/usr/bin:/bin", "DOCKER_CONFIG=/nonexistent", "DOCKER_HOST=" + endpoint, "OVC_PREVIEW_FORMAT=" + ext}
	command.Stdin = io.LimitReader(source, file.SizeBytes)
	return runPreviewCommand(ctx, w.service.deps.Logger, command, closeSource, readPreviewPages, func(cleanup context.Context) error {
		return removePreviewContainer(cleanup, root, endpoint)
	})
}

func runPreviewCommand(ctx context.Context, logger *slog.Logger, command *exec.Cmd, closeInput func() error, decode func(io.Reader) (previewResult, error), cleanup func(context.Context) error) (result previewResult, returnErr error) {
	stdout, err := command.StdoutPipe()
	if err != nil {
		return previewResult{}, err
	}
	if err := command.Start(); err != nil {
		return previewResult{}, err
	}
	decodeReturned := false
	defer func() {
		cleanupCtx, end := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer end()
		cleanupErr := cleanup(cleanupCtx)
		if !decodeReturned && cleanupErr != nil {
			logger.LogAttrs(cleanupCtx, slog.LevelWarn, "program.preview.failed", slog.String("kind", core.ErrorKind(cleanupErr)))
		}
		returnErr = errors.Join(returnErr, cleanupErr)
	}()
	defer func() { returnErr = errors.Join(returnErr, command.Wait()) }()
	defer func() {
		if !decodeReturned || returnErr != nil {
			returnErr = errors.Join(returnErr, command.Process.Kill(), closeInput())
		}
	}()
	result, returnErr = decode(stdout)
	decodeReturned = true
	return result, returnErr
}

func removePreviewContainer(ctx context.Context, root *os.Root, endpoint string) (returnErr error) {
	data, err := root.ReadFile("job.cid")
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	id := strings.TrimSpace(string(data))
	if len(id) != 64 {
		return ErrUnsupported
	}
	if _, err := hex.DecodeString(id); err != nil {
		return ErrUnsupported
	}
	client := http.Client{Timeout: 5 * time.Second, Transport: &http.Transport{DisableKeepAlives: true, DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, "unix", strings.TrimPrefix(endpoint, "unix://"))
	}}, CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }}
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, "http://engine/containers/"+id+"?force=true", nil)
	if err != nil {
		return err
	}
	res, err := client.Do(req)
	if err != nil {
		return err
	}
	defer func() { returnErr = errors.Join(returnErr, res.Body.Close()) }()
	if res.StatusCode != http.StatusNoContent && res.StatusCode != http.StatusNotFound {
		return ErrUnsupported
	}
	return root.Remove("job.cid")
}
