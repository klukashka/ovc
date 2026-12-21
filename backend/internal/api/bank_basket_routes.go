package api

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/services/bank"
)

const bankBasketPath = bankPath + "/basket"

type bankBasketOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         schemas.BankBasket
}

type bankBasketAddInput struct {
	ContentType string `header:"Content-Type"`
	Body        schemas.BankBasketAddition
}

type bankBasketEntryOutput struct {
	Status       int
	CacheControl string `header:"Cache-Control"`
	Body         schemas.BankBasketEntry
}

type bankBasketOrderInput struct {
	ContentType string `header:"Content-Type"`
	Body        schemas.BankBasketOrder
}

type bankBasketEntryInput struct {
	EntryID string `path:"entry_id"`
}

type bankBuildInput struct {
	ContentType    string `header:"Content-Type"`
	IdempotencyKey string `header:"Idempotency-Key" maxLength:"64" pattern:"^[A-Za-z0-9._-]{1,64}$"`
	Body           schemas.BankBuild
}

type bankBuildOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         schemas.BankBuildResult
}

func (r *router) registerBankBasket() {
	read := operation("bank-basket-get", http.MethodGet, bankBasketPath)
	read.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound)
	register(r, read, AudienceTutor, r.bankBasket)

	add := operation("bank-basket-add", http.MethodPost, bankBasketPath)
	add.DefaultStatus = http.StatusCreated
	add.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusTooManyRequests)
	register(r, add, AudienceTutor, r.addToBankBasket)

	reorder := operation("bank-basket-reorder", http.MethodPatch, bankBasketPath)
	reorder.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusTooManyRequests)
	register(r, reorder, AudienceTutor, r.reorderBankBasket)

	remove := operation("bank-basket-entry-delete", http.MethodDelete, bankBasketPath+"/{entry_id}")
	remove.DefaultStatus = http.StatusNoContent
	remove.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusTooManyRequests)
	register(r, remove, AudienceTutor, r.removeFromBankBasket)

	clear := operation("bank-basket-clear", http.MethodDelete, bankBasketPath)
	clear.DefaultStatus = http.StatusNoContent
	clear.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusTooManyRequests)
	register(r, clear, AudienceTutor, r.clearBankBasket)

	build := operation("bank-basket-build", http.MethodPost, bankBasketPath+"/build")
	build.DefaultStatus = http.StatusCreated
	build.Errors = errorsOf(
		http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusTooManyRequests, http.StatusInsufficientStorage,
	)
	register(r, build, AudienceTutor, r.buildFromBankBasket)
}

func bankBasketTaskBody(task bank.BasketTask) schemas.BankBasketTask {
	if task.Shared != nil {
		shared := sharedBankTaskBody(*task.Shared)
		return schemas.BankBasketTask{Shared: &shared}
	}
	own := bankTaskBody(*task.Own)
	return schemas.BankBasketTask{Own: &own}
}

func bankBasketEntryBody(entry bank.BasketEntry) schemas.BankBasketEntry {
	return schemas.BankBasketEntry{ID: entry.ID.String(), Task: bankBasketTaskBody(entry.Task)}
}

func bankBasketBody(basket bank.Basket) schemas.BankBasket {
	body := schemas.BankBasket{Entries: make([]schemas.BankBasketEntry, 0, len(basket.Entries)), Dropped: basket.Dropped}
	for _, entry := range basket.Entries {
		body.Entries = append(body.Entries, bankBasketEntryBody(entry))
	}
	return body
}

func (r *router) bankBasket(ctx context.Context, _ *struct{}) (*bankBasketOutput, error) {
	basket, err := r.bank.Basket(ctx, tutorActorFrom(ctx))
	if err != nil {
		return nil, r.libraryError(ctx, "bank.basket.read.failed", err)
	}
	return &bankBasketOutput{CacheControl: noStore, Body: bankBasketBody(basket)}, nil
}

func (r *router) addToBankBasket(ctx context.Context, input *bankBasketAddInput) (*bankBasketEntryOutput, error) {
	if err := requireJSON(ctx, input.ContentType); err != nil {
		return nil, err
	}
	task, valid := domain.ParseUUID[domain.EntityID](input.Body.TaskID)
	if !valid {
		return nil, r.internal(ctx, "bank.basket.add.failed", errLibraryIDUnparsed)
	}
	entry, created, err := r.bank.AddToBasket(ctx, tutorActorFrom(ctx), bank.BasketAddition{Bank: domain.BankKind(input.Body.Bank), Task: task})
	if err != nil {
		return nil, r.libraryError(ctx, "bank.basket.add.failed", err)
	}
	status := http.StatusOK
	if created {
		status = http.StatusCreated
	}
	return &bankBasketEntryOutput{Status: status, CacheControl: noStore, Body: bankBasketEntryBody(entry)}, nil
}

func entryIDsOf(ctx context.Context, ids []string) ([]domain.BankBasketEntryID, error) {
	parsed := make([]domain.BankBasketEntryID, 0, len(ids))
	for _, id := range ids {
		entry, valid := domain.ParseUUID[domain.BankBasketEntryID](id)
		if !valid {
			return nil, fieldError(ctx, "body.entry_ids", domain.FieldInvalid)
		}
		parsed = append(parsed, entry)
	}
	return parsed, nil
}

func (r *router) reorderBankBasket(ctx context.Context, input *bankBasketOrderInput) (*bankBasketOutput, error) {
	if err := requireJSON(ctx, input.ContentType); err != nil {
		return nil, err
	}
	order, err := entryIDsOf(ctx, input.Body.EntryIDs)
	if err != nil {
		return nil, err
	}
	basket, err := r.bank.ReorderBasket(ctx, tutorActorFrom(ctx), order)
	if err != nil {
		return nil, r.libraryError(ctx, "bank.basket.reorder.failed", err)
	}
	return &bankBasketOutput{CacheControl: noStore, Body: bankBasketBody(basket)}, nil
}

func (r *router) removeFromBankBasket(ctx context.Context, input *bankBasketEntryInput) (*libraryDeletedOutput, error) {
	id, valid := domain.ParseUUID[domain.BankBasketEntryID](input.EntryID)
	if !valid {
		return &libraryDeletedOutput{CacheControl: noStore}, nil
	}
	if err := r.bank.RemoveFromBasket(ctx, tutorActorFrom(ctx), id); err != nil {
		return nil, r.libraryError(ctx, "bank.basket.remove.failed", err)
	}
	return &libraryDeletedOutput{CacheControl: noStore}, nil
}

func (r *router) clearBankBasket(ctx context.Context, _ *struct{}) (*libraryDeletedOutput, error) {
	if err := r.bank.ClearBasket(ctx, tutorActorFrom(ctx)); err != nil {
		return nil, r.libraryError(ctx, "bank.basket.clear.failed", err)
	}
	return &libraryDeletedOutput{CacheControl: noStore}, nil
}

func buildRequestOf(ctx context.Context, body schemas.BankBuild) (bank.BuildRequest, error) {
	request := bank.BuildRequest{Mode: domain.BankBuildMode(body.Mode)}
	entries, err := entryIDsOf(ctx, body.EntryIDs)
	if err != nil {
		return bank.BuildRequest{}, err
	}
	request.EntryIDs = entries
	for index, row := range body.Rows {
		if looseDrawRow(row) {
			return bank.BuildRequest{}, fieldError(ctx, fmt.Sprintf("body.rows[%d]", index), domain.FieldInvalid)
		}
		draw := bank.DrawRow{Count: row.Count}
		if row.TopicID != nil {
			topic, valid := domain.ParseUUID[domain.BankNodeID](*row.TopicID)
			if !valid {
				return bank.BuildRequest{}, errLibraryIDUnparsed
			}
			draw.Topic = &topic
		}
		if row.ExamID != nil && row.SubjectID != nil && row.Line != nil {
			exam, examValid := domain.ParseUUID[domain.BankNodeID](*row.ExamID)
			subject, subjectValid := domain.ParseUUID[domain.BankNodeID](*row.SubjectID)
			if !examValid || !subjectValid {
				return bank.BuildRequest{}, errLibraryIDUnparsed
			}
			draw.Line = &bank.DrawLine{Exam: exam, Subject: subject, Line: *row.Line}
		}
		request.Rows = append(request.Rows, draw)
	}
	if request.Mode == domain.BankBuildFull {
		if body.ExamID == nil || body.SubjectID == nil {
			return bank.BuildRequest{}, fieldError(ctx, "body.exam_id", domain.FieldRequired)
		}
		exam, examValid := domain.ParseUUID[domain.BankNodeID](*body.ExamID)
		subject, subjectValid := domain.ParseUUID[domain.BankNodeID](*body.SubjectID)
		if !examValid || !subjectValid {
			return bank.BuildRequest{}, errLibraryIDUnparsed
		}
		request.Exam, request.Subject = exam, subject
	}
	return request, nil
}

func (r *router) buildFromBankBasket(ctx context.Context, input *bankBuildInput) (*bankBuildOutput, error) {
	if err := requireJSON(ctx, input.ContentType); err != nil {
		return nil, err
	}
	request, err := buildRequestOf(ctx, input.Body)
	if errors.Is(err, errLibraryIDUnparsed) {
		return nil, r.internal(ctx, "bank.basket.build.failed", err)
	}
	if err != nil {
		return nil, err
	}
	if input.IdempotencyKey != "" {
		request.Key = &input.IdempotencyKey
	}
	build, err := r.bank.BuildVariant(ctx, tutorActorFrom(ctx), request)
	if err != nil {
		return nil, r.libraryError(ctx, "bank.basket.build.failed", err)
	}
	return &bankBuildOutput{CacheControl: noStore, Body: schemas.BankBuildResult{Template: templateBody(ctx, build.Template), Dropped: build.Dropped}}, nil
}

func looseDrawRow(row schemas.BankDrawRow) bool {
	named := row.ExamID != nil || row.SubjectID != nil || row.Line != nil
	whole := row.ExamID != nil && row.SubjectID != nil && row.Line != nil
	return named && (!whole || row.TopicID != nil)
}
