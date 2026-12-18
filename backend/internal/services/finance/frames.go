package finance

import (
	"context"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

func signalEntries(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, entries []repositories.LedgerEntry) error {
	seen := make(map[domain.LedgerID]bool, len(entries))
	signals := make([]domain.EntitySignal, 0, len(entries))
	for _, entry := range entries {
		if seen[entry.LedgerID] {
			continue
		}
		seen[entry.LedgerID] = true
		signals = append(signals, domain.EntitySignal{Users: []domain.UserID{tutor}, Entity: domain.EntityLedger, ID: domain.EntityID(entry.LedgerID)})
	}
	return repos.Signals.Entities(ctx, signals)
}

func signalMark(ctx context.Context, repos repositories.Repositories, books lockedBooks, row repositories.Attendance) error {
	if ledger := existingDestination(books, row); ledger != nil {
		return repos.Signals.Entity(ctx, []domain.UserID{row.TutorID}, domain.EntityLedger, domain.EntityID(ledger.ID))
	}
	return repos.Signals.Entity(ctx, []domain.UserID{row.TutorID}, domain.EntityLesson, domain.EntityID(row.LessonID))
}
