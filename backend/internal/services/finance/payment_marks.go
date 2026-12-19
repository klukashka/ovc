package finance

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"log/slog"
	"strings"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
)

var ErrTooManyPending = errors.New("pending payment mark limit reached")

type MarkLimitError struct {
	RetryAfter time.Duration
}

func (e *MarkLimitError) Error() string {
	return "daily payment mark limit reached"
}

func (s *Service) lockMarkStudent(ctx context.Context, repos repositories.Repositories, actor domain.StudentActor) error {
	state, err := repos.Finance.LockMarkStudent(ctx, actor.UserID)
	if errors.Is(err, repositories.ErrNotFound) {
		return ErrUnauthenticated
	}
	if err != nil {
		return err
	}
	now, err := s.clock.InstantWithin(ctx, repos.TestClock)
	if err != nil {
		return err
	}
	session, err := repos.Sessions.ByID(ctx, actor.SessionID)
	if errors.Is(err, repositories.ErrNotFound) {
		return ErrUnauthenticated
	}
	if err != nil {
		return err
	}
	if state != domain.AccountActive || session.UserID != actor.UserID || session.RevokedAt != nil || !now.Before(session.ExpiresAt) {
		return ErrUnauthenticated
	}
	return nil
}

func replayPaymentMark(ctx context.Context, repo repositories.Finance, request repositories.FinanceRequest, hash [sha256.Size]byte, tutor domain.UserID, card domain.RelationshipID) (repositories.PaymentMark, bool, error) {
	saved, err := repo.Request(ctx, request)
	if errors.Is(err, repositories.ErrNotFound) {
		return repositories.PaymentMark{}, false, nil
	}
	if err != nil {
		return repositories.PaymentMark{}, false, err
	}
	if !bytes.Equal(saved.RequestSha256, hash[:]) {
		return repositories.PaymentMark{}, false, ErrIdempotencyKeyReused
	}
	if len(saved.ResultIds) != 1 || !saved.ResultIds[0].Valid {
		return repositories.PaymentMark{}, false, errors.New("invalid payment mark request result")
	}
	row, err := repo.LockPaymentMark(ctx, tutor, card, domain.PaymentMarkID(saved.ResultIds[0].Bytes))
	return row, true, err
}

func savePaymentMark(ctx context.Context, repos repositories.Repositories, request repositories.FinanceRequest, hash [sha256.Size]byte, mark repositories.PaymentMark, now time.Time) error {
	if err := repos.Finance.SaveMarkRequest(ctx, request, hash[:], mark.ID, now); err != nil {
		return err
	}
	return signalPaymentMark(ctx, repos, mark)
}

func (s *Service) logPaymentMark(ctx context.Context, event string, mark repositories.PaymentMark) {
	s.logger.LogAttrs(ctx, slog.LevelInfo, event, slog.String("tutor_id", mark.TutorID.String()), slog.String("relationship_id", mark.RelationshipID.String()), slog.String("mark_id", mark.ID.String()), slog.String("kind", string(mark.State)))
}

func (s *Service) CreatePaymentMark(ctx context.Context, actor domain.StudentActor, tutor domain.UserID, key string, body schemas.PaymentMarkCreate) (schemas.PaymentMark, error) {
	date, ok := domain.ParseLocalDate(body.PaidOn)
	if !ok || date.Midnight().Year() < 1 || body.Note != nil && strings.ContainsRune(*body.Note, 0) {
		return schemas.PaymentMark{}, ErrInvalidMoney
	}
	request := repositories.FinanceRequest{CallerID: actor.UserID, Route: "POST /me/finance/tutors/{tutor_id}/marks", Key: key}
	hash, err := requestDigest(request.Route, []string{tutor.String()}, body)
	if err != nil {
		return schemas.PaymentMark{}, err
	}
	var mark repositories.PaymentMark
	var replay bool
	err = s.store.WithTx(ctx, func(repos repositories.Repositories) error {
		if err := s.lockMarkStudent(ctx, repos, actor); err != nil {
			return err
		}
		card, err := repos.Finance.LockMarkCreationCard(ctx, actor.UserID, tutor)
		if err != nil {
			return err
		}
		mark, replay, err = replayPaymentMark(ctx, repos.Finance, request, hash, tutor, card)
		if err != nil {
			return err
		}
		if replay {
			if mark.StudentID != actor.UserID {
				return ErrNotFound
			}
			return nil
		}
		now, err := s.clock.InstantWithin(ctx, repos.TestClock)
		if err != nil {
			return err
		}
		if err := s.reserveMark(ctx, repos, actor.UserID, tutor, card, now); err != nil {
			return err
		}
		id, err := core.NewID[domain.PaymentMarkID](s.random)
		if err != nil {
			return err
		}
		mark, err = repos.Finance.InsertMark(ctx, repositories.NewPaymentMark{
			ID: id, TutorID: tutor, StudentID: actor.UserID, RelationshipID: card, Amount: body.Amount, Note: body.Note, CreatedAt: now,
		}, date.Midnight())
		if err != nil {
			return err
		}
		return savePaymentMark(ctx, repos, request, hash, mark, now)
	})
	if err != nil {
		return schemas.PaymentMark{}, scoped(err)
	}
	if !replay {
		s.logPaymentMark(ctx, "finance.mark_created", mark)
	}
	return paymentMark(mark), nil
}

func (s *Service) reserveMark(ctx context.Context, repos repositories.Repositories, student, tutor domain.UserID, card domain.RelationshipID, now time.Time) error {
	day, retry := domain.FixedWindow(now, 24*time.Hour)
	allowed, err := repos.RateLimits.ReserveBelow(ctx, repositories.DailySlot{
		Purpose: domain.PurposePaymentMark, Subject: s.keys.ThrottleSubject(string(domain.PurposePaymentMark), student.String()), WindowStart: day, Below: 10,
	})
	if err != nil {
		return err
	}
	if !allowed {
		return &MarkLimitError{RetryAfter: retry}
	}
	settings, err := repos.Finance.LockSettings(ctx, tutor, []domain.RelationshipID{card})
	if err != nil {
		return err
	}
	if len(settings) != 1 {
		return ErrNotFound
	}
	count, err := repos.Finance.CountPendingMarks(ctx, tutor, card)
	if err != nil {
		return err
	}
	if count >= 5 {
		return ErrTooManyPending
	}
	return nil
}

func (s *Service) DeletePaymentMark(ctx context.Context, actor domain.StudentActor, id domain.PaymentMarkID) error {
	var mark repositories.PaymentMark
	err := s.store.WithTx(ctx, func(repos repositories.Repositories) error {
		if err := s.lockMarkStudent(ctx, repos, actor); err != nil {
			return err
		}
		card, err := repos.Finance.LockMarkDeletionCard(ctx, actor.UserID, id)
		if err != nil {
			return err
		}
		mark, err = repos.Finance.LockPaymentMark(ctx, card.TutorID, card.ID, id)
		if err != nil {
			return err
		}
		if mark.State != domain.PaymentPending {
			return ErrNotEditable
		}
		if err := repos.Finance.DeletePaymentMark(ctx, actor.UserID, id); err != nil {
			return err
		}
		return signalPaymentMark(ctx, repos, mark)
	})
	if err != nil {
		return scoped(err)
	}
	s.logPaymentMark(ctx, "finance.mark_deleted", mark)
	return nil
}
