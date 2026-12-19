package finance

import (
	"context"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

func signalEntries(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, entries []repositories.LedgerEntry) error {
	seen := make(map[domain.LedgerID]bool, len(entries))
	ids := make([]domain.LedgerID, 0, len(entries))
	for _, entry := range entries {
		if seen[entry.LedgerID] {
			continue
		}
		seen[entry.LedgerID] = true
		ids = append(ids, entry.LedgerID)
	}
	return signalLedgers(ctx, repos, tutor, ids)
}

func signalLedgers(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, ids []domain.LedgerID) error {
	if len(ids) == 0 {
		return nil
	}
	readers, err := repos.Finance.LedgerReaders(ctx, tutor, ids)
	if err != nil {
		return err
	}
	signals := make([]domain.EntitySignal, 0, len(ids))
	for _, id := range ids {
		users := []domain.UserID{tutor}
		if student, ok := readers[id]; ok {
			users = append(users, student)
		}
		signals = append(signals, domain.EntitySignal{Users: users, Entity: domain.EntityLedger, ID: domain.EntityID(id)})
	}
	return repos.Signals.Entities(ctx, signals)
}

func signalPaymentMark(ctx context.Context, repos repositories.Repositories, mark repositories.PaymentMark) error {
	student, err := repos.Finance.MarkReader(ctx, mark.TutorID, mark.RelationshipID)
	if err != nil {
		return err
	}
	users := []domain.UserID{mark.TutorID}
	if student != nil && *student == mark.StudentID {
		users = append(users, *student)
	}
	return repos.Signals.Entity(ctx, users, domain.EntityPaymentMark, domain.EntityID(mark.ID))
}

func signalMark(ctx context.Context, repos repositories.Repositories, books lockedBooks, row repositories.Attendance, markChanged bool) error {
	if ledger := existingDestination(books, row); ledger != nil {
		if ledger.Kind == string(domain.LedgerShared) && row.HandledAt != nil && row.HandledPrice != nil {
			visible, err := repos.Finance.HasVisibleAttendance(ctx, ledger.ID, row, markChanged)
			if err != nil {
				return err
			}
			if visible {
				return signalLedgers(ctx, repos, row.TutorID, []domain.LedgerID{ledger.ID})
			}
		}
		return repos.Signals.Entity(ctx, []domain.UserID{row.TutorID}, domain.EntityLedger, domain.EntityID(ledger.ID))
	}
	return repos.Signals.Entity(ctx, []domain.UserID{row.TutorID}, domain.EntityLesson, domain.EntityID(row.LessonID))
}
