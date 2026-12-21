package api

import (
	"context"
	"net/http"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/services/bank"
)

const bankTemplatesPath = bankPath + "/templates"

type bankSharedCopyInput struct {
	ID          string `path:"id"`
	ContentType string `header:"Content-Type"`
	Body        schemas.BankSharedCopy
}

type bankPicksInput struct {
	ID          string `path:"id"`
	ContentType string `header:"Content-Type"`
	Body        schemas.BankPicks
}

type bankBlockToBankInput struct {
	ID          string `path:"id"`
	BlockID     string `path:"block_id"`
	ContentType string `header:"Content-Type"`
	Body        schemas.BankBlockToBank
}

type bankWarningOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         schemas.BankWarning
}

func (r *router) registerBankCopies() {
	sharedCopy := operation("bank-shared-tasks-copy", http.MethodPost, bankSharedTasksPath+"/{id}/copy")
	sharedCopy.DefaultStatus = http.StatusCreated
	sharedCopy.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusTooManyRequests)
	register(r, sharedCopy, AudienceTutor, r.copySharedBankTask)

	remove := operation("bank-bookmark-remove", http.MethodDelete, bankSharedTasksPath+"/{id}/bookmark/{copy_id}/{version}")
	remove.DefaultStatus = http.StatusNoContent
	remove.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusTooManyRequests)
	register(r, remove, AudienceTutor, r.removeBankBookmark)

	picks := operation("bank-templates-picks", http.MethodPost, bankTemplatesPath+"/{id}/bank-picks")
	picks.Errors = errorsOf(
		http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusTooManyRequests, http.StatusInsufficientStorage,
	)
	register(r, picks, AudienceTutor, r.pickIntoTemplate)

	toBank := operation("bank-templates-block-save-to-bank", http.MethodPost, bankTemplatesPath+"/{id}/blocks/{block_id}/save-to-bank")
	toBank.DefaultStatus = http.StatusCreated
	toBank.Errors = errorsOf(
		http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusTooManyRequests, http.StatusInsufficientStorage,
	)
	register(r, toBank, AudienceTutor, r.saveBlockToBank)

	warning := operation("bank-templates-warning", http.MethodGet, bankTemplatesPath+"/{id}/bank-warning")
	warning.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound)
	register(r, warning, AudienceTutor, r.bankWarning)
}

func (r *router) copySharedBankTask(ctx context.Context, input *bankSharedCopyInput) (*bankTaskOutput, error) {
	if err := requireJSON(ctx, input.ContentType); err != nil {
		return nil, err
	}
	id, valid := domain.ParseUUID[domain.SharedTaskID](input.ID)
	if !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	folder, err := optionalLibraryID[domain.FolderID](input.Body.FolderID)
	if err != nil {
		return nil, r.internal(ctx, "bank.shared_tasks.copy.failed", err)
	}
	task, err := r.bank.CopySharedTask(ctx, tutorActorFrom(ctx), id, bank.SharedCopy{Folder: folder, Bookmark: input.Body.Bookmark})
	if err != nil {
		return nil, r.libraryError(ctx, "bank.shared_tasks.copy.failed", err)
	}
	return &bankTaskOutput{CacheControl: noStore, Body: bankTaskBody(task)}, nil
}

func (r *router) pickIntoTemplate(ctx context.Context, input *bankPicksInput) (*templateOutput, error) {
	if err := requireJSON(ctx, input.ContentType); err != nil {
		return nil, err
	}
	id, valid := domain.ParseUUID[domain.TemplateID](input.ID)
	if !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	request := bank.TemplatePicks{Version: input.Body.Version, Picks: make([]bank.Pick, 0, len(input.Body.Picks))}
	for _, pick := range input.Body.Picks {
		task, valid := domain.ParseUUID[domain.EntityID](pick.TaskID)
		if !valid {
			return nil, r.internal(ctx, "bank.templates.picks.failed", errLibraryIDUnparsed)
		}
		request.Picks = append(request.Picks, bank.Pick{Bank: domain.BankKind(pick.Bank), Task: task})
	}
	template, err := r.bank.PickIntoTemplate(ctx, tutorActorFrom(ctx), id, request)
	if err != nil {
		return nil, r.libraryError(ctx, "bank.templates.picks.failed", err)
	}
	return &templateOutput{CacheControl: noStore, Body: templateBody(ctx, template)}, nil
}

func (r *router) saveBlockToBank(ctx context.Context, input *bankBlockToBankInput) (*bankTaskOutput, error) {
	if err := requireJSON(ctx, input.ContentType); err != nil {
		return nil, err
	}
	id, valid := domain.ParseUUID[domain.TemplateID](input.ID)
	if !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	if _, valid := domain.ParseUUID[domain.EntityID](input.BlockID); !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	folder, err := optionalLibraryID[domain.FolderID](input.Body.FolderID)
	if err != nil {
		return nil, r.internal(ctx, "bank.templates.save_to_bank.failed", err)
	}
	body := input.Body
	place, err := placeOf(body.SubjectID, body.SectionID, body.TopicID, body.ExamID, body.Part, body.Line)
	if err != nil {
		return nil, r.internal(ctx, "bank.templates.save_to_bank.failed", err)
	}
	task, err := r.bank.SaveBlockToBank(ctx, tutorActorFrom(ctx), id, input.BlockID, bank.BlockToBank{Title: body.Title, Folder: folder, Place: place})
	if err != nil {
		return nil, r.libraryError(ctx, "bank.templates.save_to_bank.failed", err)
	}
	return &bankTaskOutput{CacheControl: noStore, Body: bankTaskBody(task)}, nil
}

func (r *router) bankWarning(ctx context.Context, input *libraryItemInput) (*bankWarningOutput, error) {
	id, valid := domain.ParseUUID[domain.TemplateID](input.ID)
	if !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	blocks, err := r.bank.BankWarning(ctx, principalFrom(ctx).UserID, id)
	if err != nil {
		return nil, r.libraryError(ctx, "bank.templates.warning.failed", err)
	}
	return &bankWarningOutput{CacheControl: noStore, Body: schemas.BankWarning{BlockIDs: blocks}}, nil
}

type bookmarkRemovalInput struct {
	ID      string `path:"id"`
	CopyID  string `path:"copy_id"`
	Version int64  `path:"version" minimum:"1"`
}

func (r *router) removeBankBookmark(ctx context.Context, input *bookmarkRemovalInput) (*libraryDeletedOutput, error) {
	source, valid := domain.ParseUUID[domain.SharedTaskID](input.ID)
	id, ok := domain.ParseUUID[domain.BankTaskID](input.CopyID)
	if !valid || !ok {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	guard := bank.BookmarkRemoval{Source: source, Version: input.Version}
	if err := r.bank.DeleteTask(ctx, tutorActorFrom(ctx), id, &guard); err != nil {
		return nil, r.libraryError(ctx, "bank.own_tasks.delete.failed", err)
	}
	return &libraryDeletedOutput{CacheControl: noStore}, nil
}
