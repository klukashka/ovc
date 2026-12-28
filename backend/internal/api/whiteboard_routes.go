package api

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"sync"

	"github.com/danielgtaylor/huma/v2"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/services/accounts"
	"ovc/backend/internal/services/boards"
	"ovc/backend/internal/services/files"
)

type whiteboardListOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         whiteboardMetadataList
}

type libraryWhiteboardInput struct {
	ID string `path:"id" format:"uuid"`
}

type libraryWhiteboardUpdateInput struct {
	ID   string `path:"id" format:"uuid"`
	Body struct {
		Revision int64           `json:"revision" minimum:"1"`
		Title    string          `json:"title" minLength:"1" maxLength:"200"`
		Snapshot json.RawMessage `json:"snapshot"`
	}
}

type libraryWhiteboardRevision struct {
	Revision int64           `json:"revision"`
	Title    string          `json:"title"`
	Snapshot json.RawMessage `json:"snapshot"`
}

type libraryWhiteboardOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         libraryWhiteboardRevision
}

type libraryWhiteboardUpdated struct {
	CacheControl string `header:"Cache-Control"`
	Body         struct {
		Revision int64 `json:"revision"`
	}
}

func (r *router) registerWhiteboards() {
	list := operation("library-whiteboards-list", http.MethodGet, libraryPath+"/whiteboards")
	list.Errors = errorsOf(http.StatusUnauthorized, http.StatusNotFound)
	register(r, list, AudienceTutor, r.libraryWhiteboards)

	path := libraryPath + "/whiteboards/{id}"
	open := operation("library-whiteboards-open", http.MethodGet, path)
	open.Errors = errorsOf(http.StatusUnauthorized, http.StatusNotFound, http.StatusConflict, http.StatusServiceUnavailable)
	open.Middlewares = huma.Middlewares{r.limitWhiteboardEditor()}
	register(r, open, AudienceTutor, r.openLibraryWhiteboard)

	update := operation("library-whiteboards-edit", http.MethodPut, path)
	update.MaxBodyBytes = boards.MaxSnapshotBytes + 4096
	update.Errors = errorsOf(http.StatusUnauthorized, http.StatusNotFound, http.StatusConflict, http.StatusRequestEntityTooLarge,
		http.StatusTooManyRequests, http.StatusServiceUnavailable, http.StatusInsufficientStorage)
	update.Middlewares = huma.Middlewares{r.limitWhiteboardEditor()}
	register(r, update, AudienceTutor, r.editLibraryWhiteboard)

	remove := operation("library-whiteboards-delete-copy", http.MethodDelete, path)
	remove.DefaultStatus = http.StatusNoContent
	remove.Errors = errorsOf(http.StatusUnauthorized, http.StatusNotFound, http.StatusServiceUnavailable)
	remove.Middlewares = huma.Middlewares{r.limitWhiteboardEditor()}
	register(r, remove, AudienceTutor, r.deleteLibraryWhiteboardCopy)
}

func (r *router) limitWhiteboardEditor() func(huma.Context, func(huma.Context)) {
	const maxConcurrent = 4
	var mu sync.Mutex
	active := make(map[domain.UserID]struct{}, maxConcurrent)
	return func(ctx huma.Context, next func(huma.Context)) {
		ctx.SetHeader("Cache-Control", noStore)
		tutor := principalFrom(ctx.Context()).UserID
		mu.Lock()
		_, alreadyActive := active[tutor]
		if alreadyActive || len(active) == maxConcurrent {
			mu.Unlock()
			r.writeError(ctx, domain.ErrorServiceUnavailable)
			return
		}
		active[tutor] = struct{}{}
		mu.Unlock()
		defer func() {
			mu.Lock()
			delete(active, tutor)
			mu.Unlock()
		}()
		next(ctx)
	}
}

func (r *router) deleteLibraryWhiteboardCopy(ctx context.Context, input *libraryWhiteboardInput) (*struct{}, error) {
	id, valid := domain.ParseUUID[domain.WhiteboardID](input.ID)
	if !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	if err := r.files.DeleteLibraryWhiteboardCopy(ctx, principalFrom(ctx), id); err != nil {
		return nil, r.whiteboardEditorError(ctx, "library.whiteboards.delete_copy.failed", err)
	}
	return nil, nil
}

func (r *router) libraryWhiteboards(ctx context.Context, _ *struct{}) (*whiteboardListOutput, error) {
	principal := principalFrom(ctx)
	entries, err := r.files.ListLibraryWhiteboards(ctx, principal)
	switch {
	case errors.Is(err, accounts.ErrUnauthenticated):
		return nil, NewError(ctx, domain.ErrorUnauthenticated)
	case errors.Is(err, files.ErrNotFound):
		return nil, NewError(ctx, domain.ErrorNotFound)
	case err != nil:
		return nil, r.internal(ctx, "library.whiteboards.failed", err)
	}
	return &whiteboardListOutput{CacheControl: "no-store", Body: whiteboardListOf(entries)}, nil
}

func (r *router) openLibraryWhiteboard(ctx context.Context, input *libraryWhiteboardInput) (*libraryWhiteboardOutput, error) {
	id, valid := domain.ParseUUID[domain.WhiteboardID](input.ID)
	if !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	revision, err := r.files.OpenLibraryWhiteboard(ctx, principalFrom(ctx), id)
	if err != nil {
		return nil, r.whiteboardEditorError(ctx, "library.whiteboards.open.failed", err)
	}
	return &libraryWhiteboardOutput{
		CacheControl: noStore,
		Body:         libraryWhiteboardRevision{Revision: revision.Number, Title: revision.Title, Snapshot: revision.Snapshot},
	}, nil
}

func (r *router) editLibraryWhiteboard(ctx context.Context, input *libraryWhiteboardUpdateInput) (*libraryWhiteboardUpdated, error) {
	id, valid := domain.ParseUUID[domain.WhiteboardID](input.ID)
	if !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	revision, err := r.files.EditLibraryWhiteboard(ctx, principalFrom(ctx), id, files.WhiteboardEdit{
		Revision: input.Body.Revision, Title: input.Body.Title, Snapshot: input.Body.Snapshot,
	})
	if err != nil {
		return nil, r.whiteboardEditorError(ctx, "library.whiteboards.edit.failed", err)
	}
	output := &libraryWhiteboardUpdated{CacheControl: noStore}
	output.Body.Revision = revision
	return output, nil
}

func (r *router) whiteboardEditorError(ctx context.Context, event string, err error) error {
	var throttled *files.ThrottledError
	switch {
	case errors.Is(err, accounts.ErrUnauthenticated), errors.Is(err, files.ErrPurgedDuringUpload):
		return NewError(ctx, domain.ErrorUnauthenticated)
	case errors.Is(err, files.ErrNotFound), errors.Is(err, files.ErrOutOfScope):
		return NewError(ctx, domain.ErrorNotFound)
	case errors.Is(err, files.ErrWhiteboardRevision):
		return NewError(ctx, domain.ErrorConflict)
	case errors.Is(err, files.ErrWhiteboardTitle):
		return validationRefusal(ctx, "body.title", domain.FieldInvalid)
	case errors.Is(err, boards.ErrInvalidSnapshot):
		return validationRefusal(ctx, "body.snapshot", domain.FieldInvalid)
	case errors.Is(err, files.ErrQuotaExceeded):
		return NewError(ctx, domain.ErrorQuotaExceeded)
	case errors.Is(err, files.ErrTooLarge):
		return NewError(ctx, domain.ErrorPayloadTooLarge)
	case errors.Is(err, files.ErrBusy), errors.Is(err, files.ErrUploadCapacity):
		return NewError(ctx, domain.ErrorRateLimited).withHeader("Retry-After", "60")
	case errors.As(err, &throttled):
		return r.flowError(ctx, event, &accounts.ThrottledError{RetryAfter: throttled.RetryAfter})
	default:
		return r.internal(ctx, event, err)
	}
}
