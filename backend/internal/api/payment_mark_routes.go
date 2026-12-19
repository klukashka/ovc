package api

import (
	"context"
	"errors"
	"math"
	"net/http"
	"strconv"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/services/finance"
)

type createPaymentMarkInput struct {
	TutorID        string `path:"tutor_id"`
	ContentType    string `header:"Content-Type"`
	IdempotencyKey string `header:"Idempotency-Key" required:"true" maxLength:"200" pattern:"^[!-~]+$"`
	Body           schemas.PaymentMarkCreate
}

type deletedPaymentMark struct {
	CacheControl string `header:"Cache-Control"`
}

func (r *router) registerPaymentMarks() {
	op := operation("student-payment-mark-create", http.MethodPost, "/api/v1/me/finance/tutors/{tutor_id}/marks")
	op.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusTooManyRequests)
	register(r, op, AudienceStudent, r.createPaymentMark)

	op = operation("student-payment-mark-delete", http.MethodDelete, "/api/v1/me/finance/marks/{id}")
	op.DefaultStatus = http.StatusNoContent
	op.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict)
	register(r, op, AudienceStudent, r.deletePaymentMark)

	registerMarkDecision(r, "confirm", r.finance.ConfirmPaymentMark)
	registerMarkDecision(r, "reject", r.finance.RejectPaymentMark)
}

func markStudent(ctx context.Context) domain.StudentActor {
	principal := principalFrom(ctx)
	return domain.StudentActor{UserID: principal.UserID, SessionID: principal.SessionID}
}

func (r *router) createPaymentMark(ctx context.Context, input *createPaymentMarkInput) (*financeOutput[schemas.PaymentMark], error) {
	if err := requireJSON(ctx, input.ContentType); err != nil {
		return nil, err
	}
	tutor, ok := domain.ParseUUID[domain.UserID](input.TutorID)
	if !ok {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	mark, err := r.finance.CreatePaymentMark(ctx, markStudent(ctx), tutor, input.IdempotencyKey, input.Body)
	var limit *finance.MarkLimitError
	switch {
	case errors.As(err, &limit):
		seconds := int64(math.Ceil(limit.RetryAfter.Seconds()))
		return nil, NewError(ctx, domain.ErrorRateLimited).withHeader("Retry-After", strconv.FormatInt(max(seconds, 1), 10))
	case errors.Is(err, finance.ErrTooManyPending):
		return nil, NewError(ctx, domain.ErrorTooManyPending)
	case err != nil:
		return nil, r.financeError(ctx, err)
	}
	return &financeOutput[schemas.PaymentMark]{CacheControl: noStore, Body: mark}, nil
}

func (r *router) deletePaymentMark(ctx context.Context, input *financeInput) (*deletedPaymentMark, error) {
	id, ok := domain.ParseUUID[domain.PaymentMarkID](input.ID)
	if !ok {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	if err := r.finance.DeletePaymentMark(ctx, markStudent(ctx), id); err != nil {
		return nil, r.financeError(ctx, err)
	}
	return &deletedPaymentMark{CacheControl: noStore}, nil
}

func registerMarkDecision[B any](r *router, action string, decide func(context.Context, domain.TutorActor, domain.PaymentMarkID, string, B) (schemas.PaymentMark, error)) {
	op := operation("finance-payment-mark-"+action, http.MethodPost, financePath+"/marks/{id}/"+action)
	op.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict)
	register(r, op, AudienceTutor, func(ctx context.Context, input *moneyInput[B]) (*financeOutput[schemas.PaymentMark], error) {
		if err := requireJSON(ctx, input.ContentType); err != nil {
			return nil, err
		}
		id, ok := domain.ParseUUID[domain.PaymentMarkID](input.ID)
		if !ok {
			return nil, NewError(ctx, domain.ErrorNotFound)
		}
		mark, err := decide(ctx, tutorActorFrom(ctx), id, input.IdempotencyKey, input.Body)
		if err != nil {
			return nil, r.financeError(ctx, err)
		}
		return &financeOutput[schemas.PaymentMark]{CacheControl: noStore, Body: mark}, nil
	})
}
