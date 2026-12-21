package export

import (
	"context"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/services/finance"
)

func (b *tutorBuild) financeReports(ctx context.Context, visit func(schemas.TutorExportFinanceReport) error) error {
	current := domain.DateOf(b.claim.Started.In(b.location))
	current.Day = 1
	for offset := 0; offset >= -12; offset-- {
		var month schemas.TutorExportFinanceReport
		err := b.source.reader.page(ctx, func(repos repositories.Repositories, _ time.Time) ([]domain.UserID, error) {
			report, err := finance.ReportIn(ctx, repos, b.source.tutor, current.AddMonths(offset), current, b.location)
			month.FinanceReport = report
			return []domain.UserID{b.source.tutor}, err
		})
		if err != nil {
			return err
		}
		if err := visit(month); err != nil {
			return err
		}
	}
	return nil
}
