package api

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/services/finance"
)

const financePath = "/api/v1/finance"

type financeInput struct {
	ID string `path:"id"`
}

type financePatch[Body any] struct {
	ID          string `path:"id"`
	ContentType string `header:"Content-Type"`
	Body        Body
}

type financeOutput[Body any] struct {
	CacheControl string `header:"Cache-Control"`
	Body         Body
}

type attendanceInput struct {
	ID             string `path:"id"`
	RelationshipID string `path:"relationship_id"`
	ContentType    string `header:"Content-Type"`
	IdempotencyKey string `header:"Idempotency-Key" required:"true" maxLength:"200" pattern:"^[!-~]+$"`
	Body           schemas.AttendanceChange
}

type moneyInput[Body any] struct {
	ID             string `path:"id"`
	ContentType    string `header:"Content-Type"`
	IdempotencyKey string `header:"Idempotency-Key" required:"true" maxLength:"200" pattern:"^[!-~]+$"`
	Body           Body
}

func (r *router) registerFinance() {
	r.registerStudentFinanceReads()
	r.registerPaymentMarks()
	r.registerFinanceRecords()
	r.registerFinanceReport()
	op := operation("finance-attendance", http.MethodPut, financePath+"/lessons/{id}/attendance/{relationship_id}")
	op.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict)
	register(r, op, AudienceTutor, r.changeAttendance)

	registerMoneyWrite(r, "finance-payment", "/students/{id}/payments", r.finance.Payment)
	registerMoneyWrite(r, "finance-correction", "/students/{id}/corrections", r.finance.Correction)
	registerMoneyWrite(r, "finance-fine", "/lessons/{id}/fines", r.finance.Fine)
	registerMoneyWrite(r, "finance-payment-receipt", "/entries/{id}/receipt", r.finance.BindPaymentReceipt)
	registerMoneyWrite(r, "finance-reverse", "/entries/{id}/reverse", r.finance.Reverse)
	registerMoneyWrite(r, "finance-carry-over", "/students/{id}/carry-overs", r.finance.CarryOver)
	registerMoneyWrite(r, "finance-undo", "/carry-overs/{id}/undo", r.finance.Undo)

	op = operation("finance-balances-search", http.MethodPost, financePath+"/balances/search")
	op.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound)
	register(r, op, AudienceTutor, r.financeBalances)

	op = operation("finance-card-entries", http.MethodGet, financePath+"/students/{id}/entries")
	op.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound)
	register(r, op, AudienceTutor, r.financeCardEntries)
	registerFinanceRead(r, "finance-fineable-lessons", "/students/{id}/fineable-lessons", r.finance.FineableLessons)
	registerFinanceRead(r, "finance-lesson", "/lessons/{id}", r.finance.Lesson)
	registerFinanceRead(r, "finance-read-group-price", "/groups/{id}/price", r.finance.GroupPrice)
	registerFinanceRead(r, "finance-card", "/students/{id}", r.finance.Card)
	registerFinanceRead(r, "finance-entries", "/ledgers/{id}/entries", r.finance.Entries)
	registerFinancePatch(r, "finance-settings", "/students/{id}/settings", r.finance.ChangeSettings)
	registerFinancePatch(r, "finance-group-price", "/groups/{id}/price", r.finance.ChangeGroupPrice)
	registerFinancePatch(r, "finance-lesson-price", "/lessons/{id}/price", r.finance.ChangeLessonPrice)
}

func registerMoneyWrite[ID ~[16]byte, In, Out any](r *router, name, path string, write func(context.Context, domain.TutorActor, ID, string, In) (Out, error)) {
	op := operation(name, http.MethodPost, financePath+path)
	op.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict)
	register(r, op, AudienceTutor, func(ctx context.Context, input *moneyInput[In]) (*financeOutput[Out], error) {
		if err := requireJSON(ctx, input.ContentType); err != nil {
			return nil, err
		}
		id, ok := domain.ParseUUID[ID](input.ID)
		if !ok {
			return nil, NewError(ctx, domain.ErrorNotFound)
		}
		body, err := write(ctx, tutorActorFrom(ctx), id, input.IdempotencyKey, input.Body)
		if err != nil {
			return nil, r.financeError(ctx, err)
		}
		return &financeOutput[Out]{CacheControl: noStore, Body: body}, nil
	})
}

func registerFinanceRead[ID ~[16]byte, Out any](r *router, name, path string, read func(context.Context, domain.UserID, ID) (Out, error)) {
	op := operation(name, http.MethodGet, financePath+path)
	op.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound)
	register(r, op, AudienceTutor, func(ctx context.Context, input *financeInput) (*financeOutput[Out], error) {
		id, ok := domain.ParseUUID[ID](input.ID)
		if !ok {
			return nil, NewError(ctx, domain.ErrorNotFound)
		}
		body, err := read(ctx, principalFrom(ctx).UserID, id)
		if err != nil {
			return nil, r.financeError(ctx, err)
		}
		return &financeOutput[Out]{CacheControl: noStore, Body: body}, nil
	})
}

func registerFinancePatch[ID ~[16]byte, In, Out any](r *router, name, path string, change func(context.Context, domain.TutorActor, ID, In) (Out, error)) {
	op := operation(name, http.MethodPatch, financePath+path)
	op.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict)
	register(r, op, AudienceTutor, func(ctx context.Context, input *financePatch[In]) (*financeOutput[Out], error) {
		if err := requireJSON(ctx, input.ContentType); err != nil {
			return nil, err
		}
		id, ok := domain.ParseUUID[ID](input.ID)
		if !ok {
			return nil, NewError(ctx, domain.ErrorNotFound)
		}
		body, err := change(ctx, tutorActorFrom(ctx), id, input.Body)
		if err != nil {
			return nil, r.financeError(ctx, err)
		}
		return &financeOutput[Out]{CacheControl: noStore, Body: body}, nil
	})
}

func (r *router) financeError(ctx context.Context, err error) error {
	switch {
	case errors.Is(err, finance.ErrNotFound):
		return NewError(ctx, domain.ErrorNotFound)
	case errors.Is(err, finance.ErrUnauthenticated):
		return NewError(ctx, domain.ErrorUnauthenticated)
	case errors.Is(err, finance.ErrConflict):
		return NewError(ctx, domain.ErrorConflict)
	case errors.Is(err, finance.ErrNotEditable):
		return NewError(ctx, domain.ErrorNotEditable)
	case errors.Is(err, finance.ErrIdempotencyKeyReused):
		return NewError(ctx, domain.ErrorIdempotencyKeyReused)
	case errors.Is(err, finance.ErrLedgerChanged):
		return NewError(ctx, domain.ErrorLedgerChanged)
	case errors.Is(err, finance.ErrSharedLedgerMissing):
		return NewError(ctx, domain.ErrorSharedLedgerMissing)
	case errors.Is(err, finance.ErrAccountMissing):
		return NewError(ctx, domain.ErrorAccountMissing)
	case errors.Is(err, finance.ErrSourceNotPrivate):
		return NewError(ctx, domain.ErrorSourceNotPrivate)
	case errors.Is(err, finance.ErrBalanceChanged):
		return NewError(ctx, domain.ErrorBalanceChanged)
	case errors.Is(err, finance.ErrAttendanceReason):
		return validationRefusal(ctx, "body.reason", domain.FieldInvalid)
	case errors.Is(err, finance.ErrInvalidPrice), errors.Is(err, finance.ErrInvalidMoney):
		return validationRefusal(ctx, "body", domain.FieldInvalid)
	case errors.Is(err, context.Canceled), errors.Is(err, context.DeadlineExceeded):
		return NewError(ctx, domain.ErrorServiceUnavailable)
	default:
		return r.internal(ctx, "finance.request.failed", err)
	}
}

func (r *router) changeAttendance(ctx context.Context, input *attendanceInput) (*financeOutput[schemas.AttendanceResult], error) {
	if err := requireJSON(ctx, input.ContentType); err != nil {
		return nil, err
	}
	lesson, validLesson := domain.ParseUUID[domain.LessonID](input.ID)
	card, validCard := domain.ParseUUID[domain.RelationshipID](input.RelationshipID)
	if !validLesson || !validCard {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	body, err := r.finance.ChangeAttendance(ctx, tutorActorFrom(ctx), lesson, card, input.IdempotencyKey, input.Body)
	if err != nil {
		return nil, r.financeError(ctx, err)
	}
	return &financeOutput[schemas.AttendanceResult]{CacheControl: noStore, Body: body}, nil
}

type financeCardEntriesInput struct {
	ID     string `path:"id"`
	Cursor string `query:"cursor" maxLength:"128"`
}

func (r *router) financeCardEntries(ctx context.Context, input *financeCardEntriesInput) (*financeOutput[schemas.FinanceEntries], error) {
	id, ok := domain.ParseUUID[domain.RelationshipID](input.ID)
	if !ok {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	body, err := r.finance.CardEntries(ctx, principalFrom(ctx).UserID, id, input.Cursor)
	if errors.Is(err, finance.ErrInvalidCursor) {
		return nil, validationRefusal(ctx, "query.cursor", domain.FieldInvalid)
	}
	if err != nil {
		return nil, r.financeError(ctx, err)
	}
	return &financeOutput[schemas.FinanceEntries]{CacheControl: noStore, Body: body}, nil
}

type financeBalancesInput struct {
	ContentType string `header:"Content-Type"`
	Body        schemas.FinanceBalanceSearch
}

func (r *router) financeBalances(ctx context.Context, input *financeBalancesInput) (*financeOutput[schemas.FinanceBalances], error) {
	if err := requireJSON(ctx, input.ContentType); err != nil {
		return nil, err
	}
	if strings.ContainsRune(input.Body.Q, 0) {
		return nil, validationRefusal(ctx, "body.q", domain.FieldInvalid)
	}
	body, err := r.finance.Balances(ctx, principalFrom(ctx).UserID, input.Body)
	if errors.Is(err, finance.ErrInvalidCursor) {
		return nil, validationRefusal(ctx, "body.cursor", domain.FieldInvalid)
	}
	if err != nil {
		return nil, r.financeError(ctx, err)
	}
	return &financeOutput[schemas.FinanceBalances]{CacheControl: noStore, Body: body}, nil
}
