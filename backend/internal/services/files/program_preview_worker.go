package files

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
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
	runCtx, stop := context.WithCancel(ctx)
	done := core.Run(runCtx, s.deps.Logger, "program-render", func() error { return w.run(runCtx) })
	closeServer := context.AfterFunc(runCtx, func() {
		if err := server.Close(); err != nil {
			s.deps.Logger.LogAttrs(ctx, slog.LevelWarn, "program.preview.failed", slog.String("kind", core.ErrorKind(err)))
		}
	})
	err = server.Serve(listener)
	stop()
	_ = closeServer()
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
	image := w.service.deps.ProgramRendererImageID
	if !core.ValidRendererImageID(image) {
		return previewResult{}, ErrUnsupported
	}
	root, err := os.OpenRoot(w.service.deps.ProgramPreviewDir)
	if err != nil {
		return previewResult{}, err
	}
	defer func() { returnErr = errors.Join(returnErr, root.Close()) }()
	engine := previewEngine(endpoint)
	if err := recoverPreviewJob(ctx, root, engine, image); err != nil {
		return previewResult{}, err
	}
	raw, _, err := core.RandomToken(w.service.deps.Random, 32)
	if err != nil {
		return previewResult{}, err
	}
	job := previewJob{token: hex.EncodeToString(raw), image: image}
	if err := root.WriteFile("job.owner", []byte(job.token), 0600); err != nil {
		return previewResult{}, err
	}
	defer func() {
		cleanup, end := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer end()
		returnErr = errors.Join(returnErr, job.remove(cleanup, root, engine))
	}()
	create := exec.CommandContext(ctx, "docker", "create", "--rm", "--pull=never", "--name", job.name(), "--label", previewJobLabel+"="+job.token, "--network", "none", "--log-driver", "none", "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--memory", "512m", "--memory-swap", "512m", "--pids-limit", "96", "--cpus", "1", "--tmpfs", "/tmp:rw,nosuid,nodev,noexec,size=192m,mode=1777", "--user", "65534:65534", "--env", "OVC_PREVIEW_FORMAT", "-i", image)
	create.Dir = w.service.deps.ProgramPreviewDir
	create.Env = []string{"PATH=/usr/local/bin:/usr/bin:/bin", "DOCKER_CONFIG=/nonexistent", "DOCKER_HOST=" + endpoint, "OVC_PREVIEW_FORMAT=" + ext}
	data, err := create.Output()
	if err != nil {
		return previewResult{}, err
	}
	job.createdID = strings.TrimSpace(string(data))
	if !fullDockerID(job.createdID) {
		return previewResult{}, ErrUnsupported
	}
	inspected, err := job.inspect(ctx, engine)
	if err != nil {
		return previewResult{}, err
	}
	if inspected == "" {
		return previewResult{}, ErrUnsupported
	}
	source, err := w.service.deps.Objects.Open(ctx, file.StorageKey)
	if err != nil {
		return previewResult{}, err
	}
	defer func() { returnErr = errors.Join(returnErr, source.Close()) }()
	command := exec.CommandContext(ctx, "docker", "start", "-ai", inspected)
	command.Dir, command.Env = create.Dir, create.Env
	command.Stdin = io.LimitReader(source, file.SizeBytes)
	stdout, err := command.StdoutPipe()
	if err != nil {
		return previewResult{}, err
	}
	if err := command.Start(); err != nil {
		return previewResult{}, err
	}
	result, readErr := readPreviewPages(stdout)
	if readErr != nil {
		readErr = errors.Join(readErr, command.Process.Kill(), source.Close())
	}
	waitErr := command.Wait()
	return result, errors.Join(readErr, waitErr)
}

const previewJobLabel = "ovc.program-preview.job"

type previewJob struct {
	createdID string
	token     string
	image     string
}

func (job previewJob) name() string { return "ovc-program-preview-" + job.token }

func previewEngine(endpoint string) *http.Client {
	return &http.Client{Timeout: 5 * time.Second, Transport: &http.Transport{DisableKeepAlives: true, DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, "unix", strings.TrimPrefix(endpoint, "unix://"))
	}}, CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }}
}

func recoverPreviewJob(ctx context.Context, root *os.Root, engine *http.Client, image string) error {
	if err := root.Remove("job.cid"); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	info, err := root.Lstat("job.owner")
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() || info.Size() != 64 {
		return root.Remove("job.owner")
	}
	data, err := root.ReadFile("job.owner")
	if err != nil {
		return err
	}
	job := previewJob{token: string(data), image: image}
	if !fullDockerID(job.token) {
		return root.Remove("job.owner")
	}
	return job.remove(ctx, root, engine)
}

func fullDockerID(id string) bool {
	if len(id) != 64 {
		return false
	}
	raw, err := hex.DecodeString(id)
	return err == nil && hex.EncodeToString(raw) == id
}

type previewContainer struct {
	ID     string `json:"Id"`
	Name   string
	Image  string
	Config struct {
		Labels map[string]string
	}
}

func (job previewJob) owns(container previewContainer) bool {
	return fullDockerID(container.ID) && (job.createdID == "" || container.ID == job.createdID) &&
		container.Name == "/"+job.name() && container.Image == job.image &&
		container.Config.Labels[previewJobLabel] == job.token
}

func (job previewJob) inspect(ctx context.Context, client *http.Client) (id string, returnErr error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://engine/containers/"+job.name()+"/json", nil)
	if err != nil {
		return "", err
	}
	res, err := client.Do(req)
	if err != nil {
		return "", err
	}
	defer func() { returnErr = errors.Join(returnErr, res.Body.Close()) }()
	if res.StatusCode == http.StatusNotFound {
		return "", nil
	}
	if res.StatusCode != http.StatusOK {
		return "", ErrUnsupported
	}
	var container previewContainer
	data, err := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if err != nil {
		return "", err
	}
	if len(data) == 1<<20 {
		return "", ErrUnsupported
	}
	if err := json.Unmarshal(data, &container); err != nil {
		return "", err
	}
	if !job.owns(container) {
		return "", ErrUnsupported
	}
	return container.ID, nil
}

func (job previewJob) remove(ctx context.Context, root *os.Root, client *http.Client) (returnErr error) {
	id, err := job.inspect(ctx, client)
	if err != nil {
		return err
	}
	if id == "" {
		return root.Remove("job.owner")
	}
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
	return root.Remove("job.owner")
}
