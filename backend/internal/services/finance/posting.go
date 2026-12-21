package finance

import (
	"context"
	"errors"
	"maps"
	"slices"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

type lockedBooks struct {
	settings map[domain.RelationshipID]repositories.ChargeSettings
	ledgers  []repositories.ChargeLedger
}

func lockBooks(ctx context.Context, repo repositories.Finance, rows []repositories.Attendance) (lockedBooks, error) {
	tutor := rows[0].TutorID
	cards := make(map[domain.RelationshipID]bool)
	for _, row := range rows {
		cards[row.RelationshipID] = true
		cards[row.Destination] = true
	}
	return lockBooksForCards(ctx, repo, tutor, slices.Collect(maps.Keys(cards)))
}

func lockBooksForCards(ctx context.Context, repo repositories.Finance, tutor domain.UserID, ids []domain.RelationshipID) (lockedBooks, error) {
	settings, err := repo.LockSettings(ctx, tutor, ids)
	if err != nil {
		return lockedBooks{}, err
	}
	books := lockedBooks{settings: make(map[domain.RelationshipID]repositories.ChargeSettings)}
	for _, item := range settings {
		books.settings[item.RelationshipID] = item
	}
	books.ledgers, err = repo.LockLedgers(ctx, tutor, ids)
	return books, err
}

func billable(row repositories.Attendance) bool {
	return row.HandledPrice != nil && !row.HandledFree && (row.Mark == domain.AttendancePresent || row.Mark == domain.AttendanceAbsentCharged)
}

func (s *Service) applyMark(ctx context.Context, repos repositories.Repositories, row repositories.Attendance, mark string, reason *string, now time.Time) ([]repositories.LedgerEntry, error) {
	if row.Mark == mark && sameValue(row.Reason, reason) {
		return nil, nil
	}
	markChanged := row.Mark != mark
	row.Mark, row.Reason = mark, reason
	repo := repos.Finance
	if err := repo.Mark(ctx, row); err != nil {
		return nil, err
	}
	books, err := lockBooks(ctx, repo, []repositories.Attendance{row})
	if err != nil {
		return nil, err
	}
	if row.HandledAt == nil || row.HandledPrice == nil {
		return nil, signalMark(ctx, repos, books, row, markChanged)
	}
	current, err := repo.CurrentCharge(ctx, row)
	if err != nil {
		return nil, err
	}
	var entries []repositories.LedgerEntry
	if current != nil {
		id, err := core.NewID[domain.LedgerEntryID](s.random)
		if err != nil {
			return nil, err
		}
		reversal, err := repo.Post(ctx, repositories.LessonEntry{ID: id, TutorID: row.TutorID, LedgerID: current.LedgerID, Kind: "reversal", Amount: current.Amount, ReversedEntryID: &current.ID, AuthorID: &row.TutorID, CreatedAt: now})
		if err != nil {
			return nil, err
		}
		entries = append(entries, reversal)
	}
	if billable(row) {
		charge, err := s.chargeParticipant(ctx, repos, books, row, &row.TutorID, now)
		if err != nil {
			return nil, err
		}
		entries = append(entries, charge)
	}
	if len(entries) == 0 {
		return nil, signalMark(ctx, repos, books, row, markChanged)
	}
	return entries, signalEntries(ctx, repos, row.TutorID, entries)
}

func (s *Service) chargeParticipant(ctx context.Context, repos repositories.Repositories, books lockedBooks, row repositories.Attendance, author *domain.UserID, now time.Time) (repositories.LedgerEntry, error) {
	repo := repos.Finance
	ledger, err := s.destination(ctx, repo, books, row, now)
	if err != nil {
		return repositories.LedgerEntry{}, err
	}
	settings := books.settings[ledger.AttachedRelationshipID]
	if settings.LowBalanceThreshold != nil {
		if err := s.stampCharge(ctx, repos, ledger, settings, *row.HandledPrice, now); err != nil {
			return repositories.LedgerEntry{}, err
		}
	}
	id, err := core.NewID[domain.LedgerEntryID](s.random)
	if err != nil {
		return repositories.LedgerEntry{}, err
	}
	return repo.Post(ctx, repositories.LessonEntry{ID: id, TutorID: row.TutorID, LedgerID: ledger.ID, Kind: "charge", Amount: *row.HandledPrice, LessonID: &row.LessonID, Participant: &row.RelationshipID, AuthorID: author, CreatedAt: now})
}

func existingDestination(books lockedBooks, row repositories.Attendance) *repositories.ChargeLedger {
	var private *repositories.ChargeLedger
	for _, l := range books.ledgers {
		if l.OriginRelationshipID != row.RelationshipID {
			continue
		}
		if l.Kind == string(domain.LedgerShared) && !row.TutorOnlyAtFreeze && !l.OpenedAt.After(row.Lesson.StartsAt) {
			return &l
		}
		if l.Kind == string(domain.LedgerTutorOnly) {
			private = &l
		}
	}
	return private
}

func (s *Service) destination(ctx context.Context, repo repositories.Finance, books lockedBooks, row repositories.Attendance, now time.Time) (repositories.ChargeLedger, error) {
	ledger := existingDestination(books, row)
	if ledger != nil {
		if ledger.Kind == string(domain.LedgerTutorOnly) && ledger.AttachedRelationshipID != row.Destination {
			return repositories.ChargeLedger{}, errors.New("inconsistent private ledger attachment")
		}
		return *ledger, nil
	}
	id, err := core.NewID[domain.LedgerID](s.random)
	if err != nil {
		return repositories.ChargeLedger{}, err
	}
	if err := repo.OpenAttached(ctx, row, id, now); err != nil {
		return repositories.ChargeLedger{}, err
	}
	return repositories.ChargeLedger{ID: id, Kind: string(domain.LedgerTutorOnly), TutorID: row.TutorID, OriginRelationshipID: row.RelationshipID, AttachedRelationshipID: row.Destination, OpenedAt: now}, nil
}

func (s *Service) stampCharge(ctx context.Context, repos repositories.Repositories, ledger repositories.ChargeLedger, settings repositories.ChargeSettings, amount int64, now time.Time) error {
	repo := repos.Finance
	balances, err := repo.LedgerBalances(ctx, settings.TutorID, settings.RelationshipID)
	if err != nil {
		return err
	}
	crosses := func(before int64) bool {
		return before >= *settings.LowBalanceThreshold && before-amount < *settings.LowBalanceThreshold
	}
	var total int64
	var tutor, student *time.Time
	for _, balance := range balances {
		total += balance.Balance
		if balance.ID == ledger.ID && ledger.Kind == string(domain.LedgerShared) && crosses(balance.Balance) {
			student = &now
		}
	}
	if crosses(total) {
		tutor = &now
	}
	if tutor == nil && student == nil {
		return nil
	}
	if err := repo.Stamp(ctx, settings, tutor, student); err != nil {
		return err
	}
	return s.notifyCrossings(ctx, repos, settings, tutor != nil, student != nil, now)
}
