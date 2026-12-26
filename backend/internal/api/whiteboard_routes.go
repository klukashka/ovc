package api

import (
	"context"
	"errors"
	"net/http"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/services/accounts"
	"ovc/backend/internal/services/files"
)

type whiteboardListOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         whiteboardMetadataList
}

func (r *router) registerWhiteboards() {
	list := operation("library-whiteboards-list", http.MethodGet, libraryPath+"/whiteboards")
	list.Errors = errorsOf(http.StatusUnauthorized, http.StatusNotFound)
	register(r, list, AudienceTutor, r.libraryWhiteboards)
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
