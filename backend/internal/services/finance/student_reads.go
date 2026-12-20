package finance

import (
	"context"
	"errors"
	"fmt"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/domain/schedule"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
)

const studentPageSize = 50

var (
	ErrInvalidFrom = errors.New("invalid finance start date")
	ErrInvalidTo   = errors.New("invalid finance end date")
)

func (s *Service) StudentTutors(ctx context.Context, student domain.UserID) (schemas.StudentFinanceTutors, error) {
	rows, err := s.store.Repositories().Finance.StudentBalances(ctx, student, nil)
	if err != nil {
		return schemas.StudentFinanceTutors{}, err
	}
	result := schemas.StudentFinanceTutors{Tutors: make([]schemas.StudentFinanceTutor, 0, len(rows))}
	for _, row := range rows {
		result.Tutors = append(result.Tutors, schemas.StudentFinanceTutor{
			TutorID: row.TutorID.String(), RelationshipID: row.RelationshipID.String(), Balance: row.Balance,
		})
	}
	return result, nil
}

func studentDates(from, to string, today domain.LocalDate) (domain.LocalDate, domain.LocalDate, error) {
	if from == "" && to == "" {
		return today.AddDays(-29), today, nil
	}
	first, ok := domain.ParseLocalDate(from)
	if !ok || first.Year == 0 {
		return domain.LocalDate{}, domain.LocalDate{}, ErrInvalidFrom
	}
	last, ok := domain.ParseLocalDate(to)
	if !ok || last.Before(first) || last.After(first.AddDays(366)) {
		return domain.LocalDate{}, domain.LocalDate{}, ErrInvalidTo
	}
	return first, last, nil
}

func (s *Service) StudentHistory(ctx context.Context, student, tutor domain.UserID, from, to, cursor string) (schemas.StudentFinance, error) {
	var result schemas.StudentFinance
	err := s.store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		balances, err := repos.Finance.StudentBalances(ctx, student, &tutor)
		if err != nil {
			return err
		}
		if len(balances) != 1 {
			return ErrNotFound
		}
		scope := balances[0]
		zone, err := time.LoadLocation(scope.Timezone)
		if err != nil {
			return fmt.Errorf("load student timezone: %w", err)
		}
		now, err := s.clock.InstantWithin(ctx, repos.TestClock)
		if err != nil {
			return err
		}
		first, last, err := studentDates(from, to, domain.DateOf(now.In(zone)))
		if err != nil {
			return err
		}
		entries := repositories.StudentEntryRange{
			StudentID: student, LedgerID: scope.LedgerID,
			Start: schedule.StartInstant(first, domain.LocalTime{}, zone), End: schedule.StartInstant(last.AddDays(1), domain.LocalTime{}, zone),
		}
		result.RelationshipID = scope.RelationshipID.String()
		result.Balance = scope.Balance
		result.Entries, result.NextCursor, err = studentPage(ctx, repos.Finance, entries, cursor)
		if err != nil {
			return err
		}
		marks, err := repos.Finance.StudentPaymentMarks(ctx, student, scope, first, last)
		if err != nil {
			return err
		}
		result.Marks = paymentMarks(marks)
		if err := s.markReceipts(ctx, repos, domain.RoleStudent, student, result.Marks); err != nil {
			return err
		}
		targets := make(receiptTargets)
		for i := range result.Entries {
			item := &result.Entries[i]
			if item.Kind == "payment" {
				if err := targets.add(item.ID, &item.Receipt); err != nil {
					return err
				}
			}
		}
		return s.populateReceipts(ctx, repos, domain.RoleStudent, student, domain.ReferenceLedgerEntry, targets)
	})
	return result, scoped(err)
}

func studentPage(ctx context.Context, repo repositories.Finance, scope repositories.StudentEntryRange, cursor string) ([]schemas.StudentFinanceEntry, *string, error) {
	var before *domain.LedgerEntryID
	if cursor != "" {
		id, ok := domain.ParseUUID[domain.LedgerEntryID](cursor)
		if !ok {
			return nil, nil, ErrInvalidCursor
		}
		before = &id
	}
	rows, err := repo.StudentEntries(ctx, scope, before, studentPageSize+1)
	if err != nil {
		return nil, nil, err
	}
	var next *string
	if len(rows) > studentPageSize {
		rows = rows[:studentPageSize]
		next = optionalID(&rows[studentPageSize-1].ID)
	}
	entries := make([]schemas.StudentFinanceEntry, 0, len(rows))
	for _, row := range rows {
		entries = append(entries, studentEntry(row))
	}
	return entries, next, nil
}

func studentEntry(row repositories.StudentEntry) schemas.StudentFinanceEntry {
	item := schemas.StudentFinanceEntry{
		ID: row.ID.String(), Kind: row.Kind, CreatedAt: row.CreatedAt, Amount: row.SignedAmount,
	}
	switch row.Kind {
	case "charge":
		item.LessonTitle = row.Title
		item.StartsAt = row.StartsAt
		item.Group = &row.IsGroup
		item.Price = &row.Amount
		item.Attendance = (*domain.AttendanceMark)(row.Mark)
	case "correction":
		if row.SharedNote != "" {
			item.Note = &row.SharedNote
		}
	case "payment":
		if row.MarkID != "" {
			item.MarkID = &row.MarkID
		}
	case "transfer_in", "transfer_out":
		item.Kind = "carried_over"
	case "reversal":
		item.ReversedEntryID = optionalID(row.ReversedEntryID)
	}
	if row.Reason != "" {
		item.Reason = &row.Reason
	}
	return item
}

func paymentMark(m repositories.PaymentMark) schemas.PaymentMark {
	return schemas.PaymentMark{
		ID: m.ID.String(), PaidOn: m.PaidOn.Time.Format(time.DateOnly), Amount: m.Amount, Note: m.Note,
		State: m.State, RejectReason: m.RejectReason, DecidedAt: m.DecidedAt, CreatedAt: m.CreatedAt, PaymentEntryID: optionalID(m.PaymentEntryID),
	}
}

func paymentMarks(rows []repositories.PaymentMark) []schemas.PaymentMark {
	marks := make([]schemas.PaymentMark, 0, len(rows))
	for _, row := range rows {
		marks = append(marks, paymentMark(row))
	}
	return marks
}

func (s *Service) TutorPaymentMarks(ctx context.Context, tutor domain.UserID, id domain.RelationshipID, state domain.PaymentMarkState) (schemas.PaymentMarks, error) {
	var result schemas.PaymentMarks
	err := s.store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		if _, err := repos.Finance.Card(ctx, tutor, id); err != nil {
			return err
		}
		rows, err := repos.Finance.TutorPaymentMarks(ctx, tutor, id, state)
		if err != nil {
			return err
		}
		result.Marks = paymentMarks(rows)
		return s.markReceipts(ctx, repos, domain.RoleTutor, tutor, result.Marks)
	})
	return result, scoped(err)
}
