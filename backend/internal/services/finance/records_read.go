package finance

import (
	"context"
	"errors"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
)

const recordPageSize = 50

func recordView(row repositories.FinanceRecord) schemas.FinanceRecord {
	return schemas.FinanceRecord{
		ID: row.ID.String(), Kind: schemas.FinanceRecordKind(row.Kind), Amount: row.Amount, OccurredOn: row.OccurredOn.Time.Format(time.DateOnly),
		Category: row.Category, Note: row.Note, Version: row.Version, CreatedAt: row.CreatedAt, UpdatedAt: row.UpdatedAt,
	}
}

func (s *Service) Records(ctx context.Context, tutor domain.UserID, month time.Time, kind schemas.FinanceRecordKind, cursor string) (schemas.FinanceRecords, error) {
	var result schemas.FinanceRecords
	err := s.store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		before := month.AddDate(0, 1, 0)
		var id domain.FinanceRecordID
		if cursor != "" {
			parsed, ok := domain.ParseUUID[domain.FinanceRecordID](cursor)
			if !ok {
				return ErrInvalidCursor
			}
			row, err := repos.Finance.RecordCursor(ctx, tutor, parsed)
			if errors.Is(err, repositories.ErrNotFound) {
				return ErrInvalidCursor
			}
			if err != nil {
				return err
			}
			if row.OccurredOn.Time.Before(month) || !row.OccurredOn.Time.Before(before) || kind != "" && row.Kind != string(kind) {
				return ErrInvalidCursor
			}
			before, id = row.OccurredOn.Time, parsed
		}
		rows, err := repos.Finance.RecordPage(ctx, tutor, month, string(kind), before, id, recordPageSize+1)
		if err != nil {
			return err
		}
		if len(rows) > recordPageSize {
			rows = rows[:recordPageSize]
			result.NextCursor = optionalID(&rows[recordPageSize-1].ID)
		}
		targets := make(receiptTargets)
		result.Items = make([]schemas.FinanceRecord, len(rows))
		for i, row := range rows {
			result.Items[i] = recordView(row)
			targets[domain.EntityID(row.ID)] = &result.Items[i].Receipt
		}
		return s.populateReceipts(ctx, repos, domain.RoleTutor, tutor, domain.ReferenceFinanceRecord, targets)
	})
	return result, scoped(err)
}

func (s *Service) RecordCategories(ctx context.Context, tutor domain.UserID) (schemas.FinanceRecordCategories, error) {
	rows, err := s.store.Repositories().Finance.RecordCategories(ctx, tutor)
	return schemas.FinanceRecordCategories{Categories: append([]string{}, rows...)}, scoped(err)
}
