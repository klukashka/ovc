package files

import (
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"syscall"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

func (s *Service) ProgramMaterials(ctx context.Context, viewer domain.UserID, p domain.ProgramID, lesson domain.ProgramLessonID) ([]repositories.ProgramMaterial, error) {
	var rows []repositories.ProgramMaterial
	err := s.deps.Store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		var err error
		rows, err = repos.Programs.Materials(ctx, viewer, p, lesson)
		if err != nil || len(rows) > 0 {
			return err
		}
		return repos.Programs.CheckMaterialLesson(ctx, viewer, p, lesson)
	})
	if errors.Is(err, repositories.ErrNotFound) {
		return nil, ErrNotFound
	}
	return rows, err
}

func (s *Service) ProgramMaterial(ctx context.Context, viewer domain.UserID, p domain.ProgramID, lesson domain.ProgramLessonID, id domain.MaterialID) (repositories.ProgramMaterial, error) {
	rows, err := s.deps.Store.Repositories().Programs.Materials(ctx, viewer, p, lesson)
	if err == nil {
		for _, row := range rows {
			if row.ID == id {
				return row, nil
			}
		}
		err = ErrNotFound
	}
	return repositories.ProgramMaterial{}, err
}

func (s *Service) AdmitProgramRead(preview bool) (func(), bool) {
	select {
	case s.downloads <- struct{}{}:
	default:
		return nil, false
	}
	if preview {
		select {
		case s.programPages <- struct{}{}:
		default:
			<-s.downloads
			return nil, false
		}
	}
	return func() {
		if preview {
			<-s.programPages
		}
		<-s.downloads
	}, true
}

func (s *Service) MaterialChunk(ctx context.Context, file repositories.ProgramMaterial, start, end int64) ([]byte, error) {
	if start < 0 || end < start || end >= file.SizeBytes || end-start >= 1<<20 {
		return nil, ErrTooLarge
	}
	data := make([]byte, end-start+1)
	n, err := s.deps.Objects.ReadRange(ctx, file.StorageKey, start, data)
	if n != len(data) {
		return nil, io.ErrUnexpectedEOF
	}
	if err != nil && !errors.Is(err, io.EOF) {
		return nil, err
	}
	return data, nil
}

var ErrPreviewPending = errors.New("the preview is being prepared")

func privatePreviewDirectory(directory string) error {
	info, err := os.Lstat(directory)
	if err != nil {
		return err
	}
	stat, ok := info.Sys().(*syscall.Stat_t)
	if !ok || !info.IsDir() || info.Mode().Perm()&0077 != 0 || int(stat.Uid) != os.Getuid() {
		return os.ErrPermission
	}
	return nil
}

func (s *Service) MaterialPage(ctx context.Context, viewer domain.UserID, program domain.ProgramID, lesson domain.ProgramLessonID, file repositories.ProgramMaterial, page int) (content []byte, pages int, returnErr error) {
	dir := s.deps.ProgramPreviewDir
	if err := privatePreviewDirectory(dir); err != nil {
		return nil, 0, err
	}
	if previewExtension(file.MediaType) == "" || page < 1 || page > 80 {
		return nil, 0, ErrNotFound
	}
	client := http.Client{Timeout: 5 * time.Second, Transport: &http.Transport{DisableKeepAlives: true, DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, "unix", filepath.Join(dir, "preview.sock"))
	}}, CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }}
	address := "http://worker/" + viewer.String() + "/" + program.String() + "/" + lesson.String() + "/" + file.ID.String() + "/" + strconv.Itoa(page)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
	if err != nil {
		return nil, 0, err
	}
	res, err := client.Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer func() { returnErr = errors.Join(returnErr, res.Body.Close()) }()
	switch res.StatusCode {
	case http.StatusAccepted:
		return nil, 0, ErrPreviewPending
	case http.StatusNotFound:
		return nil, 0, ErrNotFound
	case http.StatusOK:
	default:
		return nil, 0, ErrUnsupported
	}
	count, err := strconv.Atoi(res.Header.Get("X-Page-Count"))
	if err != nil || count < page || count > 80 || res.ContentLength <= 0 || res.ContentLength > 8<<20 {
		return nil, 0, ErrUnsupported
	}
	data, err := io.ReadAll(io.LimitReader(res.Body, res.ContentLength))
	if int64(len(data)) != res.ContentLength {
		return nil, 0, io.ErrUnexpectedEOF
	}
	return data, count, err
}
