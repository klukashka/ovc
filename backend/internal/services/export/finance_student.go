package export

import (
	"context"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/services/finance"
)

func (s studentSource) financeTutors(ctx context.Context, visit func(schemas.StudentExportFinance) error) error {
	var tutors []schemas.StudentFinanceTutor
	names := map[string]string{}
	err := s.reader.page(ctx, func(repos repositories.Repositories, _ time.Time) ([]domain.UserID, error) {
		linked, accounts, err := s.content.Tutors.StudentTutorsIn(ctx, repos, s.student)
		if err != nil {
			return nil, err
		}
		for _, t := range linked {
			names[t.RelationshipID.String()] = t.Tutor.Name
		}
		tutors, err = finance.ExportTutorsIn(ctx, repos, s.student)
		return accounts, err
	})
	if err != nil {
		return err
	}
	for _, t := range tutors {
		name, found := names[t.RelationshipID]
		if !found {
			return repositories.ErrNotFound
		}
		if err := visit(schemas.StudentExportFinance{Tutor: t, TutorName: name}); err != nil {
			return err
		}
	}
	return nil
}

func (s studentSource) financeEntries(ctx context.Context, t schemas.StudentFinanceTutor, visit func(schemas.StudentExportFinanceEntry) error) error {
	var before *domain.LedgerEntryID
	for {
		var items []schemas.StudentExportFinanceEntry
		err := s.reader.page(ctx, func(repos repositories.Repositories, _ time.Time) ([]domain.UserID, error) {
			page, accounts, err := finance.ExportStudentEntriesIn(ctx, repos, s.student, t, before, s.pageSize)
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
		if len(items) < int(s.pageSize) {
			return nil
		}
		id, ok := domain.ParseUUID[domain.LedgerEntryID](items[len(items)-1].ID)
		if !ok {
			return finance.ErrInvalidCursor
		}
		before = &id
	}
}
