package finance

import (
	"context"
	"errors"
	"strings"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
)

func (s *Service) ConfirmPaymentMark(ctx context.Context, actor domain.TutorActor, id domain.PaymentMarkID, key string, body schemas.PaymentMarkConfirm) (schemas.PaymentMark, error) {
	request := repositories.FinanceRequest{CallerID: actor.UserID, Route: "POST /finance/marks/{id}/confirm", Key: key}
	return decidePaymentMark(ctx, s, actor, request, body, repositories.PaymentMarkDecision{ID: id, TutorID: actor.UserID, State: domain.PaymentConfirmed})
}

func (s *Service) RejectPaymentMark(ctx context.Context, actor domain.TutorActor, id domain.PaymentMarkID, key string, body schemas.PaymentMarkReject) (schemas.PaymentMark, error) {
	if body.Reason != nil && strings.ContainsRune(*body.Reason, 0) {
		return schemas.PaymentMark{}, ErrInvalidMoney
	}
	request := repositories.FinanceRequest{CallerID: actor.UserID, Route: "POST /finance/marks/{id}/reject", Key: key}
	return decidePaymentMark(ctx, s, actor, request, body, repositories.PaymentMarkDecision{ID: id, TutorID: actor.UserID, State: domain.PaymentRejected, RejectReason: body.Reason})
}

func decidePaymentMark[B any](ctx context.Context, s *Service, actor domain.TutorActor, request repositories.FinanceRequest, body B, decision repositories.PaymentMarkDecision) (schemas.PaymentMark, error) {
	hash, err := requestDigest(request.Route, []string{decision.ID.String()}, body)
	if err != nil {
		return schemas.PaymentMark{}, err
	}
	var mark repositories.PaymentMark
	var entries []repositories.LedgerEntry
	var replay bool
	err = s.store.WithTx(ctx, func(repos repositories.Repositories) error {
		if err := s.lockTutor(ctx, repos, actor); err != nil {
			if errors.Is(err, repositories.ErrNotFound) {
				return ErrUnauthenticated
			}
			return err
		}
		tutor := actor.UserID
		card, err := repos.Finance.LockMarkDecisionCard(ctx, tutor, decision.ID)
		if err != nil {
			return err
		}
		mark, replay, err = replayPaymentMark(ctx, repos.Finance, request, hash, tutor, card)
		if err != nil || replay {
			return err
		}
		books, err := lockCardBooks(ctx, repos.Finance, tutor, card)
		if err != nil {
			return err
		}
		mark, err = repos.Finance.LockPaymentMark(ctx, tutor, card, decision.ID)
		if err != nil {
			return err
		}
		if mark.State != domain.PaymentPending {
			return ErrNotEditable
		}
		now, err := s.clock.InstantWithin(ctx, repos.TestClock)
		if err != nil {
			return err
		}
		decision.DecidedAt = &now
		if decision.State == domain.PaymentConfirmed {
			entry, err := s.postMarkedPayment(ctx, repos.Finance, books, mark, now)
			if err != nil {
				return err
			}
			entries = []repositories.LedgerEntry{entry}
			decision.PaymentEntryID = &entry.ID
			if err := s.carryReceipt(ctx, repos, mark.ID, entry.ID, now); err != nil {
				return err
			}
			if err := signalEntries(ctx, repos, tutor, entries); err != nil {
				return err
			}
		}
		mark, err = repos.Finance.DecidePaymentMark(ctx, decision)
		if err != nil {
			return err
		}
		return savePaymentMark(ctx, repos, request, hash, mark, now)
	})
	if err != nil {
		return schemas.PaymentMark{}, scoped(err)
	}
	if !replay {
		s.logEntries(ctx, entries)
		s.logPaymentMark(ctx, "finance.mark_decided", mark)
	}
	return paymentMark(mark), nil
}

func (s *Service) postMarkedPayment(ctx context.Context, repo repositories.Finance, books lockedBooks, mark repositories.PaymentMark, now time.Time) (repositories.LedgerEntry, error) {
	for _, ledger := range books.ledgers {
		if ledger.Kind != string(domain.LedgerShared) || ledger.AttachedRelationshipID != mark.RelationshipID {
			continue
		}
		id, err := core.NewID[domain.LedgerEntryID](s.random)
		if err != nil {
			return repositories.LedgerEntry{}, err
		}
		return repo.PostMoney(ctx, repositories.MoneyEntry{
			ID: id, Kind: "payment", Amount: mark.Amount, AuthorID: &mark.StudentID, TutorID: mark.TutorID, LedgerID: ledger.ID, CreatedAt: now,
		}, nil, nil, &mark.PaidOn.Time)
	}
	return repositories.LedgerEntry{}, ErrSharedLedgerMissing
}
