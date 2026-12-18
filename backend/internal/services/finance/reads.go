package finance

import (
	"context"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
)

func (s *Service) Card(ctx context.Context, tutor domain.UserID, id domain.RelationshipID) (schemas.FinanceCard, error) {
	var result schemas.FinanceCard
	err := s.store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		card, err := readCard(ctx, repos.Finance, tutor, id)
		result = card
		return err
	})
	return result, scoped(err)
}

func readCard(ctx context.Context, repo repositories.Finance, tutor domain.UserID, id domain.RelationshipID) (schemas.FinanceCard, error) {
	card, err := repo.Card(ctx, tutor, id)
	if err != nil {
		return schemas.FinanceCard{}, err
	}
	balances, err := repo.LedgerBalances(ctx, tutor, id)
	if err != nil {
		return schemas.FinanceCard{}, err
	}
	result := schemas.FinanceCard{
		RelationshipID: id.String(), Settings: schemas.FinanceSettings{DefaultPrice: card.DefaultPrice, LowBalanceThreshold: card.LowBalanceThreshold},
		Ledgers: make([]schemas.FinanceLedger, 0, len(balances)), OwnPrivate: true,
	}
	for _, ledger := range balances {
		row := schemas.FinanceLedger{ID: ledger.ID.String(), Kind: domain.LedgerKind(ledger.Kind), OriginRelationshipID: ledger.Origin.String(), OpenedAt: ledger.OpenedAt, Balance: ledger.Balance}
		row.Origin = "own"
		if ledger.Origin != id {
			row.Origin = "removed"
			if ledger.DiscardReason != nil && *ledger.DiscardReason == domain.DiscardMerged {
				row.Origin = "merged"
			}
		}
		result.Ledgers = append(result.Ledgers, row)
		result.Balance += ledger.Balance
		if row.Kind == domain.LedgerShared {
			result.SharedLedgerID = &row.ID
		}
		if row.Kind == domain.LedgerTutorOnly && ledger.Origin == id {
			result.OwnPrivate = false
		}
	}
	if result.SharedLedgerID != nil && card.RecipientName != nil && card.RecipientEmail != nil && card.RecipientID != nil {
		result.RecipientAccountID = optionalID(card.RecipientID)
		result.RecipientName = card.RecipientName
		result.RecipientEmail = card.RecipientEmail
		result.StudentAccess = card.State == domain.RelationshipActive
	}
	return result, nil
}

func (s *Service) Entries(ctx context.Context, tutor domain.UserID, id domain.LedgerID) (schemas.LedgerEntries, error) {
	var result schemas.LedgerEntries
	err := s.store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		cardID, err := repos.Finance.AttachedCard(ctx, tutor, id)
		if err != nil {
			return err
		}
		card, err := readCard(ctx, repos.Finance, tutor, cardID)
		if err != nil {
			return err
		}
		rows, err := repos.Finance.Entries(ctx, tutor, id)
		if err != nil {
			return err
		}
		result.Card = card
		result.Entries = make([]schemas.LedgerEntry, 0, len(rows))
		for _, row := range rows {
			result.Entries = append(result.Entries, entry(row))
		}
		return nil
	})
	return result, scoped(err)
}

func optionalID[ID interface{ String() string }](id *ID) *string {
	if id == nil {
		return nil
	}
	text := (*id).String()
	return &text
}

func entry(row repositories.LedgerEntry) schemas.LedgerEntry {
	result := schemas.LedgerEntry{
		ID: row.ID.String(), LedgerID: row.LedgerID.String(), Kind: row.Kind, Amount: row.Amount, Direction: row.Direction,
		LessonID: optionalID(row.LessonID), ParticipantRelationshipID: optionalID(row.ParticipantRelationshipID),
		ReversedEntryID: optionalID(row.ReversedEntryID), Reason: row.Reason, Note: row.Note, NoteVisible: row.NoteVisible,
		AuthorID: optionalID(row.AuthorID), CreatedAt: row.CreatedAt,
	}
	if row.TransferID.Valid {
		result.TransferID = optionalID(&row.TransferID)
	}
	if row.UndoesTransferID.Valid {
		result.UndoesTransferID = optionalID(&row.UndoesTransferID)
	}
	if row.PaymentDate.Valid {
		date := row.PaymentDate.Time.Format(time.DateOnly)
		result.PaymentDate = &date
	}
	return result
}
