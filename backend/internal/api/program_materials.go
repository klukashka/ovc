package api

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/services/files"
)

const programFilesPath = "/api/v1/program-materials/{program}/{lesson}"

func (r *router) registerProgramMaterials(path string) {
	set := operation("program-material-set", http.MethodPut, path+"/{lesson_id}/materials")
	set.DefaultStatus = http.StatusNoContent
	set.Errors = errorsOf(401, 403, 404, 409)
	register(r, set, AudienceTutor, r.setProgramMaterial)
	list := operation("program-materials", http.MethodGet, programFilesPath)
	list.Errors = errorsOf(401, 404)
	register(r, list, AudienceUser, r.programMaterials)
	read := operation("program-material-content", http.MethodGet, programFilesPath+"/{material}")
	binary := &huma.Response{Description: "Material content", Content: map[string]*huma.MediaType{"application/octet-stream": {Schema: &huma.Schema{Type: huma.TypeString, Format: "binary"}}}}
	read.Responses = map[string]*huma.Response{"200": binary, "202": {Description: "The worker is preparing the preview"}, "206": binary}
	read.Middlewares = append(read.Middlewares, r.recordClientAddress)
	read.Errors = errorsOf(401, 404, 416, 503)
	register(r, read, AudienceUser, r.programMaterialContent)
}

type programMaterialInput struct {
	Program string `path:"program" format:"uuid"`
	Lesson  string `path:"lesson" format:"uuid"`
}

type programMaterialItem struct {
	ID        string `json:"id" format:"uuid"`
	Title     string `json:"title"`
	Filename  string `json:"filename"`
	MediaType string `json:"media_type"`
	SizeBytes int64  `json:"size_bytes"`
}

type programMaterialList struct {
	CacheControl string `header:"Cache-Control"`
	Body         struct {
		Items []programMaterialItem `json:"items" nullable:"false"`
	}
}

func (r *router) programMaterials(ctx context.Context, in *programMaterialInput) (*programMaterialList, error) {
	p, ok := domain.ParseUUID[domain.ProgramID](in.Program)
	l, valid := domain.ParseUUID[domain.ProgramLessonID](in.Lesson)
	if !ok || !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	rows, err := r.files.ProgramMaterials(ctx, principalFrom(ctx).UserID, p, l)
	if errors.Is(err, files.ErrNotFound) {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	if err != nil {
		return nil, r.programError(ctx, err)
	}
	out := &programMaterialList{CacheControl: noStore}
	out.Body.Items = make([]programMaterialItem, 0, len(rows))
	for _, row := range rows {
		out.Body.Items = append(out.Body.Items, programMaterialItem{row.ID.String(), row.Title, row.Filename, row.MediaType, row.SizeBytes})
	}
	return out, nil
}

type programContentInput struct {
	Program  string `path:"program" format:"uuid"`
	Lesson   string `path:"lesson" format:"uuid"`
	Material string `path:"material" format:"uuid"`
	Range    string `header:"Range"`
	Page     int    `query:"page" minimum:"1" maximum:"80"`
}

type programContentOutput struct {
	Status       int
	CacheControl string `header:"Cache-Control"`
	Range        string `header:"Content-Range"`
	Pages        string `header:"X-Page-Count"`
	ContentType  string `header:"Content-Type"`
	Disposition  string `header:"Content-Disposition"`
	Body         func(huma.Context)
}

func (r *router) programMaterialContent(ctx context.Context, in *programContentInput) (output *programContentOutput, returnErr error) {
	p, ok := domain.ParseUUID[domain.ProgramID](in.Program)
	l, valid := domain.ParseUUID[domain.ProgramLessonID](in.Lesson)
	m, found := domain.ParseUUID[domain.MaterialID](in.Material)
	if !ok || !valid || !found {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	viewer := principalFrom(ctx).UserID
	file, err := r.files.ProgramMaterial(ctx, viewer, p, l, m)
	if errors.Is(err, files.ErrNotFound) {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	if err != nil {
		return nil, r.programError(ctx, err)
	}
	out := &programContentOutput{Status: 200, CacheControl: noStore, ContentType: "application/octet-stream", Disposition: "attachment"}
	leave, admitted := r.addresses.admit(clientAddress(ctx))
	if !admitted {
		r.logger.LogAttrs(ctx, slog.LevelWarn, "files.get.address_busy")
		return nil, NewError(ctx, domain.ErrorServiceUnavailable).withHeader("Retry-After", "1")
	}
	free, admitted := r.files.AdmitProgramRead(in.Page > 0)
	if !admitted {
		leave()
		return nil, NewError(ctx, domain.ErrorServiceUnavailable).withHeader("Retry-After", "1")
	}
	release := func() { free(); leave() }
	defer func() {
		if returnErr != nil {
			release()
		}
	}()
	var data []byte
	if in.Page > 0 {
		var pages int
		data, pages, err = r.files.MaterialPage(ctx, viewer, p, l, file, in.Page)
		if errors.Is(err, files.ErrPreviewPending) {
			out.Status = http.StatusAccepted
			out.Body = func(h huma.Context) {
				defer release()
				h.SetHeader("Retry-After", "1")
				h.SetStatus(http.StatusAccepted)
			}
			return out, nil
		}
		if err == nil {
			_, err = r.files.ProgramMaterial(ctx, viewer, p, l, m)
		}
		if errors.Is(err, files.ErrNotFound) {
			return nil, NewError(ctx, domain.ErrorNotFound)
		}
		out.Pages = strconv.Itoa(pages)
	} else {
		raw, ok := strings.CutPrefix(in.Range, "bytes=")
		start, end, hasEnd := strings.Cut(raw, "-")
		first, e1 := strconv.ParseInt(start, 10, 64)
		last, e2 := strconv.ParseInt(end, 10, 64)
		if !ok || !hasEnd || e1 != nil || e2 != nil || first < 0 || last < first || last >= file.SizeBytes || last-first >= 1<<20 {
			return nil, NewError(ctx, domain.ErrorInvalidRange)
		}
		data, err = r.files.MaterialChunk(ctx, file, first, last)
		out.Status = http.StatusPartialContent
		out.Range = "bytes " + start + "-" + end + "/" + strconv.FormatInt(file.SizeBytes, 10)
	}
	if err != nil {
		return nil, NewError(ctx, domain.ErrorServiceUnavailable)
	}
	out.Body = func(h huma.Context) {
		defer release()
		h.SetStatus(out.Status)
		if _, err := h.BodyWriter().Write(data); err != nil {
			r.logger.LogAttrs(ctx, slog.LevelWarn, "files.get.failed", slog.String("kind", "write"))
		}
	}
	return out, nil
}

type setProgramMaterialInput struct {
	Scope       string `path:"scope" enum:"students,groups"`
	ID          string `path:"id"`
	LessonID    string `path:"lesson_id"`
	ContentType string `header:"Content-Type"`
	Body        struct {
		MaterialID string `json:"material_id" format:"uuid"`
		Version    int64  `json:"version" minimum:"1"`
		Attached   bool   `json:"attached"`
	}
}

func (r *router) setProgramMaterial(ctx context.Context, in *setProgramMaterialInput) (*struct{}, error) {
	if err := requireJSON(ctx, in.ContentType); err != nil {
		return nil, err
	}
	target, ok := programTarget(in.Scope, in.ID)
	lesson, valid := domain.ParseUUID[domain.ProgramLessonID](in.LessonID)
	material, validMaterial := domain.ParseUUID[domain.MaterialID](in.Body.MaterialID)
	if !ok || !valid || !validMaterial {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	if err := r.tutoring.SetProgramMaterial(ctx, tutorActorFrom(ctx), target, lesson, material, in.Body.Version, in.Body.Attached); err != nil {
		return nil, r.programError(ctx, err)
	}
	return &struct{}{}, nil
}
