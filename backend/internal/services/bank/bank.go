package bank

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"ovc/backend/internal/adapters/clock"
	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/library"
)

const limitWrites = "bank_writes"

type Addresses interface {
	BankTaskAddress(id domain.AttachmentID, task domain.BankTaskID, disposition domain.Disposition, now time.Time) (string, time.Time)
}

type Dependencies struct {
	Store     *repositories.Store
	Clock     clock.Source
	Random    core.RandomSource
	Logger    *slog.Logger
	Library   *library.Service
	Addresses Addresses
}

type Service struct {
	deps Dependencies
}

func New(dependencies Dependencies) *Service {
	return &Service{deps: dependencies}
}

func (s *Service) write(ctx context.Context, actor domain.TutorActor, work func(repos repositories.Repositories, now time.Time) error) error {
	err := s.deps.Store.WithTx(ctx, func(repos repositories.Repositories) error {
		now, err := s.deps.Library.LockConfirmedTutor(ctx, repos, actor)
		if err != nil {
			return err
		}
		return s.limited(ctx, actor.UserID, s.deps.Library.ReserveWriteSlot(ctx, repos, actor.UserID, now))
	})
	if err != nil {
		return err
	}
	return s.deps.Store.WithTx(ctx, func(repos repositories.Repositories) error {
		now, err := s.deps.Library.LockConfirmedTutor(ctx, repos, actor)
		if err != nil {
			return err
		}
		return work(repos, now)
	})
}

func (s *Service) limited(ctx context.Context, tutor domain.UserID, err error) error {
	var throttled *library.ThrottledError
	if errors.As(err, &throttled) {
		s.deps.Logger.LogAttrs(ctx, slog.LevelWarn, "bank.rate_limited", tutorAttribute(tutor), slog.String("limit", limitWrites))
	}
	return err
}

func (s *Service) logQuota(ctx context.Context, tutor domain.UserID, err error) {
	if errors.Is(err, library.ErrQuotaExceeded) {
		s.deps.Logger.LogAttrs(ctx, slog.LevelInfo, "quota.exceeded", tutorAttribute(tutor), slog.String("context", string(domain.ContextPromptImage)))
	}
}

func tutorAttribute(tutor domain.UserID) slog.Attr {
	return slog.String("tutor_id", tutor.String())
}

func taskAttribute(task domain.BankTaskID) slog.Attr {
	return slog.String("bank_task_id", task.String())
}

func attachmentAttribute(attachment domain.AttachmentID) slog.Attr {
	return slog.String("attachment_id", attachment.String())
}
