package api

import (
	"context"
	"errors"
	"net/http"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/services/finance"
)

type studentFinanceInput struct {
	TutorID string `path:"tutor_id"`
	From    string `query:"from" maxLength:"10"`
	To      string `query:"to" maxLength:"10"`
	Cursor  string `query:"cursor" maxLength:"128"`
}

type tutorPaymentMarksInput struct {
	ID    string                  `path:"id"`
	State domain.PaymentMarkState `query:"state" enum:"pending,confirmed,rejected"`
}

func (r *router) registerStudentFinanceReads() {
	const tutors = "/api/v1/me/finance/tutors"
	op := operation("student-finance-tutors", http.MethodGet, tutors)
	op.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound)
	register(r, op, AudienceStudent, r.studentFinanceTutors)

	op = operation("student-finance", http.MethodGet, tutors+"/{tutor_id}")
	op.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound)
	register(r, op, AudienceStudent, r.studentFinance)

	op = operation("finance-payment-marks", http.MethodGet, financePath+"/students/{id}/marks")
	op.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound)
	register(r, op, AudienceTutor, r.tutorPaymentMarks)
}

func (r *router) studentFinanceTutors(ctx context.Context, _ *struct{}) (*financeOutput[schemas.StudentFinanceTutors], error) {
	body, err := r.finance.StudentTutors(ctx, principalFrom(ctx).UserID)
	if err != nil {
		return nil, r.financeError(ctx, err)
	}
	return &financeOutput[schemas.StudentFinanceTutors]{CacheControl: noStore, Body: body}, nil
}

func (r *router) studentFinance(ctx context.Context, input *studentFinanceInput) (*financeOutput[schemas.StudentFinance], error) {
	tutor, ok := domain.ParseUUID[domain.UserID](input.TutorID)
	if !ok {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	body, err := r.finance.StudentHistory(ctx, principalFrom(ctx).UserID, tutor, input.From, input.To, input.Cursor)
	switch {
	case errors.Is(err, finance.ErrInvalidCursor):
		return nil, validationRefusal(ctx, "query.cursor", domain.FieldInvalid)
	case errors.Is(err, finance.ErrInvalidFrom):
		return nil, validationRefusal(ctx, "query.from", domain.FieldInvalid)
	case errors.Is(err, finance.ErrInvalidTo):
		return nil, validationRefusal(ctx, "query.to", domain.FieldInvalid)
	case err != nil:
		return nil, r.financeError(ctx, err)
	}
	return &financeOutput[schemas.StudentFinance]{CacheControl: noStore, Body: body}, nil
}

func (r *router) tutorPaymentMarks(ctx context.Context, input *tutorPaymentMarksInput) (*financeOutput[schemas.PaymentMarks], error) {
	id, ok := domain.ParseUUID[domain.RelationshipID](input.ID)
	if !ok {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	body, err := r.finance.TutorPaymentMarks(ctx, principalFrom(ctx).UserID, id, input.State)
	if err != nil {
		return nil, r.financeError(ctx, err)
	}
	return &financeOutput[schemas.PaymentMarks]{CacheControl: noStore, Body: body}, nil
}
