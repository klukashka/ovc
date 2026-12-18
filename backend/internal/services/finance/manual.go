package finance

import (
	"context"
	"strings"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
)

func (s *Service) Payment(ctx context.Context, actor domain.TutorActor, card domain.RelationshipID, key string, body schemas.PaymentChange) (schemas.MoneyResult, error) {
	if body.Note != nil && strings.ContainsRune(*body.Note, 0) {
		return schemas.MoneyResult{}, ErrInvalidMoney
	}
	date, ok := domain.ParseLocalDate(body.PaymentDate)
	if !ok || date.Midnight().Year() < 1 {
		return schemas.MoneyResult{}, ErrInvalidMoney
	}
	paid := date.Midnight()
	record := repositories.MoneyEntry{Kind: "payment", Amount: body.Amount, Note: body.Note}
	return writeMoney(ctx, s, actor, "POST /finance/students/{id}/payments", card.String(), key, body, s.manual(ctx, actor.UserID, card, body.Destination, record, &paid))
}

func (s *Service) Correction(ctx context.Context, actor domain.TutorActor, card domain.RelationshipID, key string, body schemas.CorrectionChange) (schemas.MoneyResult, error) {
	if strings.TrimSpace(body.Note) == "" || strings.ContainsRune(body.Note, 0) {
		return schemas.MoneyResult{}, ErrInvalidMoney
	}
	record := repositories.MoneyEntry{Kind: "correction", Amount: body.Amount, Note: &body.Note, NoteVisible: body.NoteVisible, Direction: &body.Direction}
	return writeMoney(ctx, s, actor, "POST /finance/students/{id}/corrections", card.String(), key, body, s.manual(ctx, actor.UserID, card, body.Destination, record, nil))
}

func (s *Service) manual(ctx context.Context, tutor domain.UserID, card domain.RelationshipID, d schemas.MoneyDestination, record repositories.MoneyEntry, date *time.Time) moneyScope {
	return func(repos repositories.Repositories) (moneyApply, error) {
		shared := d.Kind == domain.LedgerShared
		if d.OwnPrivate == (d.LedgerID != nil) || shared != (d.RecipientAccountID != nil) || shared && d.OwnPrivate || !shared && record.NoteVisible {
			return nil, ErrInvalidMoney
		}
		var ids []domain.LedgerID
		if d.LedgerID != nil {
			id, ok := domain.ParseUUID[domain.LedgerID](*d.LedgerID)
			if !ok {
				return nil, ErrInvalidMoney
			}
			ids = append(ids, id)
		}
		if err := lockCard(ctx, repos, tutor, card, ids...); err != nil {
			return nil, err
		}
		return func(now time.Time) ([]repositories.LedgerEntry, error) {
			books, err := lockCardBooks(ctx, repos.Finance, tutor, card)
			if err != nil {
				return nil, err
			}
			current, err := readCard(ctx, repos.Finance, tutor, card)
			if err != nil {
				return nil, err
			}
			if !sameValue(d.SharedLedgerID, current.SharedLedgerID) || d.StudentAccess != current.StudentAccess || shared && !sameValue(d.RecipientAccountID, current.RecipientAccountID) {
				return nil, ErrLedgerChanged
			}
			var target repositories.ChargeLedger
			if d.OwnPrivate {
				if !current.OwnPrivate {
					return nil, ErrLedgerChanged
				}
				id, err := core.NewID[domain.LedgerID](s.random)
				if err != nil {
					return nil, err
				}
				target = repositories.ChargeLedger{ID: id, Kind: string(domain.LedgerTutorOnly), TutorID: tutor, OriginRelationshipID: card, AttachedRelationshipID: card, OpenedAt: now}
				var origin repositories.Attendance
				origin.TutorID, origin.RelationshipID, origin.Destination = tutor, card, card
				if err := repos.Finance.OpenAttached(ctx, origin, id, now); err != nil {
					return nil, err
				}
			} else {
				target, err = books.lookup(ids[0])
				if err != nil {
					return nil, err
				}
				if target.Kind != string(d.Kind) {
					return nil, ErrLedgerChanged
				}
			}
			return s.post(ctx, repos.Finance, tutor, now, target, books, record, record.Direction != nil && *record.Direction == "down", date)
		}, nil
	}
}

func (books lockedBooks) lookup(id domain.LedgerID) (repositories.ChargeLedger, error) {
	for _, l := range books.ledgers {
		if l.ID == id {
			return l, nil
		}
	}
	return repositories.ChargeLedger{}, ErrNotFound
}

func (s *Service) Reverse(ctx context.Context, actor domain.TutorActor, id domain.LedgerEntryID, key string, body schemas.ReverseChange) (schemas.MoneyResult, error) {
	tutor := actor.UserID
	return writeMoney(ctx, s, actor, "POST /finance/entries/{id}/reverse", id.String(), key, body, func(repos repositories.Repositories) (moneyApply, error) {
		repo := repos.Finance
		original, err := repo.MoneyEntry(ctx, tutor, id)
		if err != nil {
			return nil, err
		}
		card, err := reversalCard(ctx, repos, tutor, original)
		if err != nil {
			return nil, err
		}
		return func(now time.Time) ([]repositories.LedgerEntry, error) {
			if original.Kind != "payment" && original.Kind != "fine" && original.Kind != "correction" {
				return nil, ErrNotEditable
			}
			books, err := lockCardBooks(ctx, repo, tutor, card)
			if err != nil {
				return nil, err
			}
			target, err := books.lookup(original.LedgerID)
			if err != nil {
				return nil, err
			}
			reversed, err := repo.Reversed(ctx, tutor, id)
			if err != nil {
				return nil, err
			}
			if reversed {
				return nil, ErrNotEditable
			}
			debit := original.Kind == "payment" || original.Direction != nil && *original.Direction == "up"
			return s.post(ctx, repo, tutor, now, target, books, repositories.MoneyEntry{Kind: "reversal", Amount: original.Amount, ReversedEntryID: &id}, debit, nil)
		}, nil
	})
}

func (s *Service) Fine(ctx context.Context, actor domain.TutorActor, lesson domain.LessonID, key string, body schemas.FineChange) (schemas.MoneyResult, error) {
	if body.Note != nil && strings.ContainsRune(*body.Note, 0) {
		return schemas.MoneyResult{}, ErrInvalidMoney
	}
	tutor := actor.UserID
	card, ok := domain.ParseUUID[domain.RelationshipID](body.ParticipantRelationshipID)
	if !ok {
		return schemas.MoneyResult{}, ErrInvalidMoney
	}
	return writeMoney(ctx, s, actor, "POST /finance/lessons/{id}/fines", lesson.String(), key, body, func(repos repositories.Repositories) (moneyApply, error) {
		targets, err := lockLinks(ctx, repos, tutor, []domain.RelationshipID{card})
		if err != nil {
			return nil, err
		}
		locked, err := repos.Finance.LockFine(ctx, tutor, lesson, card)
		if err != nil {
			return nil, err
		}
		return func(now time.Time) ([]repositories.LedgerEntry, error) {
			if locked.CancelledAt == nil || locked.CancelCause == nil || *locked.CancelCause == domain.CancelTutorDeleted {
				return nil, ErrNotEditable
			}
			var row repositories.Attendance
			row.RelationshipID, row.Destination, row.TutorID, row.Lesson.StartsAt = card, targets[card], tutor, *locked.CancelledAt
			books, err := lockBooks(ctx, repos.Finance, []repositories.Attendance{row})
			if err != nil {
				return nil, err
			}
			if locked.PrivateAtFreeze != nil {
				row.TutorOnlyAtFreeze = *locked.PrivateAtFreeze
			} else {
				for _, ledger := range books.ledgers {
					if ledger.OriginRelationshipID == card && ledger.Kind == string(domain.LedgerShared) && ledger.OpenedAt.Equal(*locked.CancelledAt) {
						row.TutorOnlyAtFreeze = true
					}
				}
			}
			target, err := s.destination(ctx, repos.Finance, books, row, now)
			if err != nil {
				return nil, err
			}
			record := repositories.MoneyEntry{Kind: "fine", Amount: body.Amount, LessonID: &lesson, ParticipantRelationshipID: &card, Reason: &body.Reason, Note: body.Note}
			return s.post(ctx, repos.Finance, tutor, now, target, books, record, true, nil)
		}, nil
	})
}

func reversalCard(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, original repositories.LedgerEntry) (domain.RelationshipID, error) {
	if original.Kind != "fine" {
		card, err := repos.Finance.AttachedCard(ctx, tutor, original.LedgerID)
		if err != nil {
			return card, err
		}
		return card, lockCard(ctx, repos, tutor, card, original.LedgerID)
	}
	if original.ParticipantRelationshipID == nil || original.LessonID == nil {
		return domain.RelationshipID{}, ErrNotFound
	}
	origin := *original.ParticipantRelationshipID
	targets, err := lockLinks(ctx, repos, tutor, []domain.RelationshipID{origin})
	if err != nil {
		return origin, err
	}
	lesson, err := repos.Finance.LockFine(ctx, tutor, *original.LessonID, origin)
	if err != nil {
		return origin, err
	}
	if lesson.CancelledAt == nil || lesson.CancelCause == nil || *lesson.CancelCause == domain.CancelTutorDeleted {
		return origin, ErrNotFound
	}
	ok, err := repos.Finance.FineLedgerInScope(ctx, tutor, original.LedgerID, origin, targets[origin])
	if err != nil {
		return origin, err
	}
	if !ok {
		return origin, ErrNotFound
	}
	return targets[origin], nil
}
