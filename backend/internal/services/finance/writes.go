package finance

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
)

var (
	ErrLedgerChanged       = errors.New("ledger destination changed")
	ErrSharedLedgerMissing = errors.New("shared ledger missing")
	ErrAccountMissing      = errors.New("linked account missing")
	ErrSourceNotPrivate    = errors.New("source ledger is not private")
	ErrBalanceChanged      = errors.New("balance changed")
	ErrInvalidMoney        = errors.New("invalid money operation")
)

type moneyApply func(time.Time) ([]repositories.LedgerEntry, error)
type moneyScope func(repositories.Repositories) (moneyApply, error)

func writeMoney[B any](ctx context.Context, s *Service, actor domain.TutorActor, route, id, key string, body B, scope moneyScope) (schemas.MoneyResult, error) {
	request := repositories.FinanceRequest{CallerID: actor.UserID, Route: route, Key: key}
	hash, err := requestDigest(route, []string{id}, body)
	if err != nil {
		return schemas.MoneyResult{}, err
	}
	var rows []repositories.LedgerEntry
	var created bool
	write := func(repos repositories.Repositories) error {
		if err := s.lockTutor(ctx, repos, actor); err != nil {
			if errors.Is(err, repositories.ErrNotFound) {
				return ErrUnauthenticated
			}
			return err
		}
		apply, err := scope(repos)
		if err != nil {
			return err
		}
		rows, created, err = s.writeOnce(ctx, repos, request, hash, apply)
		if err != nil || !created {
			return err
		}
		return signalEntries(ctx, repos, actor.UserID, rows)
	}
	err = s.store.WithTx(ctx, write)
	if errors.Is(err, errLinkChanged) {
		err = s.store.WithTx(ctx, write)
	}
	if errors.Is(err, errLinkChanged) {
		return schemas.MoneyResult{}, ErrLedgerChanged
	}
	if err != nil {
		return schemas.MoneyResult{}, scoped(err)
	}
	result := schemas.MoneyResult{Entries: make([]schemas.LedgerEntry, 0, len(rows))}
	if created {
		s.logEntries(ctx, rows)
	}
	for _, row := range rows {
		result.Entries = append(result.Entries, entry(row))
	}
	return result, nil
}

func lockCard(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, card domain.RelationshipID, ledgers ...domain.LedgerID) error {
	link, err := repos.Relationships.LockForTutor(ctx, tutor, card)
	if err != nil {
		return err
	}
	if link.State == domain.RelationshipDiscarded {
		return ErrNotFound
	}
	for _, id := range ledgers {
		owner, err := repos.Finance.AttachedCard(ctx, tutor, id)
		if err != nil {
			return err
		}
		if owner != card {
			return ErrNotFound
		}
	}
	return nil
}

func lockCardBooks(ctx context.Context, repo repositories.Finance, tutor domain.UserID, card domain.RelationshipID) (lockedBooks, error) {
	return lockBooksForCards(ctx, repo, tutor, []domain.RelationshipID{card})
}

func (s *Service) post(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, now time.Time, ledger repositories.ChargeLedger, books lockedBooks, record repositories.MoneyEntry, debit bool, date *time.Time) ([]repositories.LedgerEntry, error) {
	settings := books.settings[ledger.AttachedRelationshipID]
	if debit && settings.LowBalanceThreshold != nil {
		if err := s.stampCharge(ctx, repos, ledger, settings, record.Amount, now); err != nil {
			return nil, err
		}
	}
	id, err := core.NewID[domain.LedgerEntryID](s.random)
	if err != nil {
		return nil, err
	}
	record.ID, record.AuthorID, record.TutorID, record.LedgerID, record.CreatedAt = id, &tutor, tutor, ledger.ID, now
	row, err := repos.Finance.PostMoney(ctx, record, nil, nil, date)
	if err != nil {
		return nil, err
	}
	return []repositories.LedgerEntry{row}, nil
}

func (s *Service) logEntries(ctx context.Context, rows []repositories.LedgerEntry) {
	for _, row := range rows {
		s.logger.LogAttrs(ctx, slog.LevelInfo, "finance.entry_written", slog.String("kind", row.Kind), slog.String("tutor_id", row.TutorID.String()), slog.String("ledger_id", row.LedgerID.String()), slog.String("entry_id", row.ID.String()))
	}
}
