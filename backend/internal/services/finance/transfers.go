package finance

import (
	"context"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
)

func transferBalances(ctx context.Context, repo repositories.Finance, tutor domain.UserID, card domain.RelationshipID, shared, recipient string) (schemas.FinanceCard, error) {
	if _, err := lockCardBooks(ctx, repo, tutor, card); err != nil {
		return schemas.FinanceCard{}, err
	}
	current, err := readCard(ctx, repo, tutor, card)
	if err != nil {
		return current, err
	}
	if current.SharedLedgerID == nil {
		return current, ErrSharedLedgerMissing
	}
	if current.RecipientAccountID == nil {
		return current, ErrAccountMissing
	}
	if shared != *current.SharedLedgerID || recipient != *current.RecipientAccountID {
		return current, ErrLedgerChanged
	}
	return current, nil
}

func balanceOn(snapshot schemas.FinanceCard, id domain.LedgerID) (int64, error) {
	for _, l := range snapshot.Ledgers {
		if l.ID == id.String() {
			return l.Balance, nil
		}
	}
	return 0, ErrNotFound
}

func (s *Service) CarryOver(ctx context.Context, actor domain.TutorActor, card domain.RelationshipID, key string, body schemas.CarryOverChange) (schemas.MoneyResult, error) {
	tutor := actor.UserID
	source, ok := domain.ParseUUID[domain.LedgerID](body.SourceLedgerID)
	if !ok {
		return schemas.MoneyResult{}, ErrInvalidMoney
	}
	return writeMoney(ctx, s, actor, "POST /finance/students/{id}/carry-overs", card.String(), key, body, func(repos repositories.Repositories) (moneyApply, error) {
		if err := lockCard(ctx, repos, tutor, card, source); err != nil {
			return nil, err
		}
		return func(now time.Time) ([]repositories.LedgerEntry, error) {
			snapshot, err := transferBalances(ctx, repos.Finance, tutor, card, body.SharedLedgerID, body.RecipientAccountID)
			if err != nil {
				return nil, err
			}
			shared, ok := domain.ParseUUID[domain.LedgerID](*snapshot.SharedLedgerID)
			if !ok {
				return nil, ErrNotFound
			}
			if source == shared {
				return nil, ErrSourceNotPrivate
			}
			balance, err := balanceOn(snapshot, source)
			if err != nil {
				return nil, err
			}
			if balance != body.ExpectedBalance {
				return nil, ErrBalanceChanged
			}
			if balance == 0 || balance > 10000000000 || balance < -10000000000 {
				return nil, ErrNotEditable
			}
			from, to := source, shared
			if balance < 0 {
				from, to, balance = shared, source, -balance
			}
			return s.transfer(ctx, repos.Finance, tutor, now, from, to, balance, nil)
		}, nil
	})
}

func (s *Service) Undo(ctx context.Context, actor domain.TutorActor, id domain.TransferID, key string, body schemas.UndoChange) (schemas.MoneyResult, error) {
	tutor := actor.UserID
	return writeMoney(ctx, s, actor, "POST /finance/carry-overs/{id}/undo", id.String(), key, body, func(repos repositories.Repositories) (moneyApply, error) {
		repo := repos.Finance
		pair, err := repo.Transfer(ctx, tutor, id)
		if err != nil {
			return nil, err
		}
		if len(pair) != 2 {
			return nil, ErrNotFound
		}
		out, in := pair[0], pair[1]
		if out.Kind != "transfer_out" || in.Kind != "transfer_in" || out.Amount != in.Amount {
			return nil, ErrNotFound
		}
		card, err := repo.AttachedCard(ctx, tutor, out.LedgerID)
		if err != nil {
			return nil, err
		}
		if err := lockCard(ctx, repos, tutor, card, out.LedgerID, in.LedgerID); err != nil {
			return nil, err
		}
		return func(now time.Time) ([]repositories.LedgerEntry, error) {
			snapshot, err := transferBalances(ctx, repo, tutor, card, body.SharedLedgerID, body.RecipientAccountID)
			if err != nil {
				return nil, err
			}
			if out.UndoesTransferID.Valid {
				return nil, ErrNotEditable
			}
			undone, err := repo.Undone(ctx, tutor, id)
			if err != nil {
				return nil, err
			}
			if undone {
				return nil, ErrNotEditable
			}
			shared, ok := domain.ParseUUID[domain.LedgerID](*snapshot.SharedLedgerID)
			if !ok || shared != out.LedgerID && shared != in.LedgerID {
				return nil, ErrNotFound
			}
			balance, err := balanceOn(snapshot, shared)
			if err != nil {
				return nil, err
			}
			if balance != body.ExpectedBalance {
				return nil, ErrBalanceChanged
			}
			return s.transfer(ctx, repo, tutor, now, in.LedgerID, out.LedgerID, out.Amount, &id)
		}, nil
	})
}

func (s *Service) transfer(ctx context.Context, repo repositories.Finance, tutor domain.UserID, now time.Time, from, to domain.LedgerID, amount int64, undo *domain.TransferID) ([]repositories.LedgerEntry, error) {
	transfer, err := core.NewID[domain.TransferID](s.random)
	if err != nil {
		return nil, err
	}
	result := make([]repositories.LedgerEntry, 0, 2)
	for _, ledger := range []domain.LedgerID{from, to} {
		id, err := core.NewID[domain.LedgerEntryID](s.random)
		if err != nil {
			return nil, err
		}
		record := repositories.MoneyEntry{ID: id, TutorID: tutor, AuthorID: &tutor, CreatedAt: now, LedgerID: ledger, Amount: amount, Kind: "transfer_out"}
		if ledger == to {
			record.Kind = "transfer_in"
			undo = nil
		}
		row, err := repo.PostMoney(ctx, record, &transfer, undo, nil)
		if err != nil {
			return nil, err
		}
		result = append(result, row)
	}
	return result, nil
}
