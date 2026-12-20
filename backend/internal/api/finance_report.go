package api

import (
	"context"
	"errors"
	"net/http"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/services/finance"
)

type financeReportInput struct {
	Month string `query:"month" required:"true" pattern:"^[0-9]{4}-(0[1-9]|1[0-2])$"`
}

func (r *router) registerFinanceReport() {
	op := operation("finance-report", http.MethodGet, financePath+"/report")
	op.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound)
	register(r, op, AudienceTutor, r.financeReport)
}

func (r *router) financeReport(ctx context.Context, input *financeReportInput) (*financeOutput[schemas.FinanceReport], error) {
	body, err := r.finance.Report(ctx, principalFrom(ctx).UserID, input.Month)
	switch {
	case errors.Is(err, finance.ErrReportMonth):
		return nil, validationRefusal(ctx, "query.month", domain.FieldInvalid)
	case errors.Is(err, finance.ErrReportTimezone):
		return nil, NewError(ctx, domain.ErrorInternal)
	case err != nil:
		return nil, r.financeError(ctx, err)
	}
	return &financeOutput[schemas.FinanceReport]{CacheControl: noStore, Body: body}, nil
}
