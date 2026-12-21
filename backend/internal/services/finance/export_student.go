package finance

import (
	"context"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
)

func ExportTutorsIn(ctx context.Context, repos repositories.Repositories, student domain.UserID) ([]schemas.StudentFinanceTutor, error) {
	rows, err := repos.Finance.StudentBalances(ctx, student, nil)
	if err != nil {
		return nil, err
	}
	tutors := make([]schemas.StudentFinanceTutor, 0, len(rows))
	for _, row := range rows {
		tutors = append(tutors, schemas.StudentFinanceTutor{TutorID: row.TutorID.String(), RelationshipID: row.RelationshipID.String(), Balance: row.Balance})
	}
	return tutors, nil
}

func activeExportBalance(ctx context.Context, repo repositories.Finance, student domain.UserID, subject schemas.StudentFinanceTutor) (repositories.StudentBalance, error) {
	tutor, ok := domain.ParseUUID[domain.UserID](subject.TutorID)
	if !ok {
		return repositories.StudentBalance{}, repositories.ErrNotFound
	}
	rows, err := repo.StudentBalances(ctx, student, &tutor)
	if err != nil {
		return repositories.StudentBalance{}, err
	}
	if len(rows) != 1 || rows[0].RelationshipID.String() != subject.RelationshipID {
		return repositories.StudentBalance{}, repositories.ErrNotFound
	}
	return rows[0], nil
}

func ExportStudentEntriesIn(ctx context.Context, repos repositories.Repositories, student domain.UserID, subject schemas.StudentFinanceTutor, before *domain.LedgerEntryID, limit int32) ([]schemas.StudentExportFinanceEntry, []domain.UserID, error) {
	balance, err := activeExportBalance(ctx, repos.Finance, student, subject)
	if err != nil {
		return nil, nil, err
	}
	scope := repositories.StudentEntryRange{StudentID: student, LedgerID: balance.LedgerID, Start: time.Time{}, End: time.Date(10000, 1, 1, 0, 0, 0, 0, time.UTC)}
	rows, err := repos.Finance.StudentEntries(ctx, scope, before, limit)
	if err != nil {
		return nil, nil, err
	}
	result := make([]schemas.StudentExportFinanceEntry, 0, len(rows))
	for _, row := range rows {
		e := studentEntry(row)
		result = append(result, schemas.StudentExportFinanceEntry{
			ID: e.ID, Kind: e.Kind, CreatedAt: e.CreatedAt, Amount: e.Amount, LessonTitle: e.LessonTitle, StartsAt: e.StartsAt, Group: e.Group,
			Price: e.Price, Attendance: e.Attendance, Reason: e.Reason, Note: e.Note, MarkID: e.MarkID, ReversedEntryID: e.ReversedEntryID,
		})
	}
	return result, []domain.UserID{balance.TutorID}, nil
}
