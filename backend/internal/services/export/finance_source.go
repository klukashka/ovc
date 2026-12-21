package export

import (
	"context"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/services/finance"
)

func (s tutorSource) financeLedgers(ctx context.Context, visit func(schemas.TutorExportFinanceLedger) error) error {
	var ledgers []schemas.TutorExportFinanceLedger
	err := s.reader.page(ctx, func(repos repositories.Repositories, _ time.Time) ([]domain.UserID, error) {
		items, accounts, err := finance.ExportLedgersIn(ctx, repos, s.tutor)
		ledgers = items
		return accounts, err
	})
	if err != nil {
		return err
	}
	for _, ledger := range ledgers {
		if err := visit(ledger); err != nil {
			return err
		}
	}
	return nil
}

func financePages[T any](ctx context.Context, reader pageReader, owner domain.UserID, limit int32,
	read func(context.Context, repositories.Repositories, domain.UserID, *finance.ExportCursor, int32) ([]T, []domain.UserID, error),
	cursor func(T) finance.ExportCursor, visit func(T) error) error {
	var before *finance.ExportCursor
	for {
		var items []T
		err := reader.page(ctx, func(repos repositories.Repositories, _ time.Time) ([]domain.UserID, error) {
			page, accounts, err := read(ctx, repos, owner, before, limit)
			items = page
			return accounts, err
		})
		if err != nil {
			return err
		}
		for _, item := range items {
			if err := visit(item); err != nil {
				return err
			}
		}
		if len(items) < int(limit) {
			return nil
		}
		next := cursor(items[len(items)-1])
		before = &next
	}
}

func (s tutorSource) financeEntries(ctx context.Context, visit func(schemas.TutorExportFinanceEntry) error) error {
	return financePages(ctx, s.reader, s.tutor, s.pageSize, finance.ExportEntriesIn, func(row schemas.TutorExportFinanceEntry) finance.ExportCursor {
		return finance.ExportCursor{CreatedAt: row.CreatedAt, ID: row.ID}
	}, visit)
}

func (s tutorSource) financeMarks(ctx context.Context, visit func(schemas.TutorExportPaymentMark) error) error {
	return financePages(ctx, s.reader, s.tutor, s.pageSize, finance.ExportMarksIn, func(row schemas.TutorExportPaymentMark) finance.ExportCursor {
		return finance.ExportCursor{CreatedAt: row.CreatedAt, ID: row.ID}
	}, visit)
}

func (s tutorSource) financeRecords(ctx context.Context, visit func(schemas.TutorExportFinanceRecord) error) error {
	return financePages(ctx, s.reader, s.tutor, s.pageSize, finance.ExportRecordsIn, func(row schemas.TutorExportFinanceRecord) finance.ExportCursor {
		return finance.ExportCursor{CreatedAt: row.CreatedAt, ID: row.ID}
	}, visit)
}

func (s studentSource) financeMarks(ctx context.Context, t schemas.StudentFinanceTutor, visit func(schemas.StudentExportPaymentMark) error) error {
	read := func(ctx context.Context, repos repositories.Repositories, student domain.UserID, before *finance.ExportCursor, limit int32) ([]schemas.StudentExportPaymentMark, []domain.UserID, error) {
		return finance.ExportStudentMarksIn(ctx, repos, student, t, before, limit)
	}
	return financePages(ctx, s.reader, s.student, s.pageSize, read, func(row schemas.StudentExportPaymentMark) finance.ExportCursor {
		return finance.ExportCursor{CreatedAt: row.CreatedAt, ID: row.ID}
	}, visit)
}
