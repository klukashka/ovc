package api

import (
	"context"
	"errors"
	"math"
	"net/http"
	"strconv"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/services/finance"
)

type financeRecordsInput struct {
	Month  string                    `query:"month" required:"true" pattern:"^[0-9]{4}-(0[1-9]|1[0-2])$"`
	Kind   schemas.FinanceRecordKind `query:"kind" enum:"income,expense"`
	Cursor string                    `query:"cursor" maxLength:"128"`
}

type createFinanceRecordInput struct {
	ContentType    string `header:"Content-Type"`
	IdempotencyKey string `header:"Idempotency-Key" required:"true" maxLength:"200" pattern:"^[!-~]+$"`
	Body           schemas.FinanceRecordCreate
}

type deleteFinanceRecordInput struct {
	ID      string `path:"id"`
	Version int32  `query:"version" required:"true" minimum:"1" maximum:"2147483647"`
}

type deletedFinanceRecord struct {
	CacheControl string `header:"Cache-Control"`
}

func (r *router) registerFinanceRecords() {
	op := operation("finance-records", http.MethodGet, financePath+"/records")
	op.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound)
	register(r, op, AudienceTutor, r.financeRecords)
	op = operation("finance-record-categories", http.MethodGet, financePath+"/record-categories")
	op.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound)
	register(r, op, AudienceTutor, r.financeRecordCategories)
	op = operation("finance-record-create", http.MethodPost, financePath+"/records")
	op.DefaultStatus = http.StatusCreated
	op.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusTooManyRequests)
	register(r, op, AudienceTutor, r.createFinanceRecord)
	registerFinancePatch(r, "finance-record-change", "/records/{id}", r.finance.ChangeRecord)
	op = operation("finance-record-delete", http.MethodDelete, financePath+"/records/{id}")
	op.DefaultStatus = http.StatusNoContent
	op.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict)
	register(r, op, AudienceTutor, r.deleteFinanceRecord)
}

func (r *router) financeRecords(ctx context.Context, in *financeRecordsInput) (*financeOutput[schemas.FinanceRecords], error) {
	month, err := time.Parse("2006-01", in.Month)
	if err != nil || month.Year() < 1 {
		return nil, validationRefusal(ctx, "query.month", domain.FieldInvalid)
	}
	body, err := r.finance.Records(ctx, principalFrom(ctx).UserID, month, in.Kind, in.Cursor)
	if errors.Is(err, finance.ErrInvalidCursor) {
		return nil, validationRefusal(ctx, "query.cursor", domain.FieldInvalid)
	}
	if err != nil {
		return nil, r.financeError(ctx, err)
	}
	return &financeOutput[schemas.FinanceRecords]{CacheControl: noStore, Body: body}, nil
}

func (r *router) financeRecordCategories(ctx context.Context, _ *struct{}) (*financeOutput[schemas.FinanceRecordCategories], error) {
	body, err := r.finance.RecordCategories(ctx, principalFrom(ctx).UserID)
	if err != nil {
		return nil, r.financeError(ctx, err)
	}
	return &financeOutput[schemas.FinanceRecordCategories]{CacheControl: noStore, Body: body}, nil
}

func (r *router) createFinanceRecord(ctx context.Context, in *createFinanceRecordInput) (*financeOutput[schemas.FinanceRecord], error) {
	if err := requireJSON(ctx, in.ContentType); err != nil {
		return nil, err
	}
	body, err := r.finance.CreateRecord(ctx, tutorActorFrom(ctx), in.IdempotencyKey, in.Body)
	var limit *finance.RecordLimitError
	if errors.As(err, &limit) {
		seconds := int64(math.Ceil(limit.RetryAfter.Seconds()))
		return nil, NewError(ctx, domain.ErrorRateLimited).withHeader("Retry-After", strconv.FormatInt(max(seconds, 1), 10))
	}
	if err != nil {
		return nil, r.financeError(ctx, err)
	}
	return &financeOutput[schemas.FinanceRecord]{CacheControl: noStore, Body: body}, nil
}

func (r *router) deleteFinanceRecord(ctx context.Context, in *deleteFinanceRecordInput) (*deletedFinanceRecord, error) {
	id, ok := domain.ParseUUID[domain.FinanceRecordID](in.ID)
	if !ok {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	if err := r.finance.DeleteRecord(ctx, tutorActorFrom(ctx), id, in.Version); err != nil {
		return nil, r.financeError(ctx, err)
	}
	return &deletedFinanceRecord{CacheControl: noStore}, nil
}
