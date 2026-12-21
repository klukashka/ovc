package finance

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"ovc/backend/internal/adapters/clock"
	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/services/files"
)

var (
	ErrNotFound        = errors.New("finance object outside the tutor's scope")
	ErrUnauthenticated = errors.New("the acting tutor's session is no longer active")
	ErrConflict        = errors.New("finance settings changed")
	ErrNotEditable     = errors.New("lesson price is frozen")
	ErrInvalidPrice    = errors.New("a free lesson cannot have an override")
)

type ReceiptSigner interface {
	ReceiptAddress(domain.AttachmentID, files.DownloadReference, domain.Role, domain.UserID, domain.Disposition, time.Time) (files.DownloadAddress, error)
}

type Service struct {
	studentEmails bool
	files         ReceiptSigner
	keys          core.Keys
	random        core.RandomSource
	store         *repositories.Store
	clock         clock.Source
	logger        *slog.Logger
}

func New(store *repositories.Store, source clock.Source, logger *slog.Logger, random core.RandomSource, keys core.Keys, filesService ReceiptSigner, studentEmails bool) *Service {
	return &Service{studentEmails: studentEmails, files: filesService, store: store, clock: source, logger: logger, random: random, keys: keys}
}

func scoped(err error) error {
	if errors.Is(err, repositories.ErrNotFound) {
		return ErrNotFound
	}
	return err
}

func (s *Service) lockTutor(ctx context.Context, repos repositories.Repositories, actor domain.TutorActor) error {
	if err := repos.TutorProfiles.Lock(ctx, actor.UserID); err != nil {
		return err
	}
	now, err := s.clock.InstantWithin(ctx, repos.TestClock)
	if err != nil {
		return err
	}
	session, err := repos.Sessions.ByID(ctx, actor.SessionID)
	if err != nil {
		return err
	}
	if session.UserID != actor.UserID || session.RevokedAt != nil || !now.Before(session.ExpiresAt) {
		return ErrUnauthenticated
	}
	account, err := repos.Users.ByID(ctx, actor.UserID)
	if err != nil {
		return err
	}
	if account.State != domain.AccountActive || account.Role != domain.RoleTutor {
		return ErrUnauthenticated
	}
	return nil
}

func (s *Service) change(ctx context.Context, actor domain.TutorActor, target slog.Attr, apply func(repositories.Repositories) (bool, error)) error {
	err := s.store.WithTx(ctx, func(repos repositories.Repositories) error {
		if err := s.lockTutor(ctx, repos, actor); err != nil {
			if errors.Is(err, repositories.ErrNotFound) {
				return ErrUnauthenticated
			}
			return err
		}
		changed, err := apply(repos)
		if err != nil {
			return err
		}
		if !changed {
			return ErrConflict
		}
		return nil
	})
	if err != nil {
		return scoped(err)
	}
	s.logger.LogAttrs(ctx, slog.LevelInfo, "finance.settings_changed", slog.String("tutor_id", actor.UserID.String()), target)
	return nil
}

func (s *Service) ChangeSettings(ctx context.Context, actor domain.TutorActor, id domain.RelationshipID, change schemas.FinanceSettingsChange) (schemas.FinanceSettings, error) {
	err := s.change(ctx, actor, slog.String("relationship_id", id.String()), func(repos repositories.Repositories) (bool, error) {
		card, err := repos.Relationships.LockForTutor(ctx, actor.UserID, id)
		if err != nil {
			return false, err
		}
		if card.State == domain.RelationshipDiscarded {
			return false, ErrNotFound
		}
		return repos.Finance.ChangeSettings(ctx, repositories.FinanceSettingsChange{
			TutorID: actor.UserID, RelationshipID: id, DefaultPrice: change.DefaultPrice, LowBalanceThreshold: change.LowBalanceThreshold,
			ExpectedDefaultPrice: change.ExpectedDefaultPrice, ExpectedLowBalanceThreshold: change.ExpectedLowBalanceThreshold,
		})
	})
	return change.FinanceSettings, err
}

func (s *Service) ChangeGroupPrice(ctx context.Context, actor domain.TutorActor, id domain.GroupID, change schemas.GroupPriceChange) (schemas.GroupPrice, error) {
	err := s.change(ctx, actor, slog.String("group_id", id.String()), func(repos repositories.Repositories) (bool, error) {
		if _, err := repos.Groups.LockForTutor(ctx, actor.UserID, id); err != nil {
			return false, err
		}
		return repos.Finance.ChangeGroupPrice(ctx, repositories.GroupPriceChange{
			TutorID: actor.UserID, ID: id, DefaultPrice: change.DefaultPrice, ExpectedDefaultPrice: change.ExpectedDefaultPrice,
		})
	})
	return change.GroupPrice, err
}

func (s *Service) ChangeLessonPrice(ctx context.Context, actor domain.TutorActor, id domain.LessonID, change schemas.LessonPriceChange) (schemas.LessonPrice, error) {
	err := s.change(ctx, actor, slog.String("lesson_id", id.String()), func(repos repositories.Repositories) (bool, error) {
		audience, err := repos.Finance.LessonAudience(ctx, actor.UserID, id)
		if err != nil {
			return false, err
		}
		if audience.RelationshipID != nil {
			if _, err := repos.Relationships.LockForTutor(ctx, actor.UserID, *audience.RelationshipID); err != nil {
				return false, err
			}
		}
		if audience.GroupID != nil {
			if _, err := repos.Groups.LockForTutor(ctx, actor.UserID, *audience.GroupID); err != nil {
				return false, err
			}
		}
		lesson, err := repos.Finance.LockLessonPrice(ctx, actor.UserID, id)
		if err != nil {
			return false, err
		}
		if !sameValue(lesson.GroupID, audience.GroupID) || !sameValue(lesson.RelationshipID, audience.RelationshipID) {
			return false, ErrConflict
		}
		if lesson.Status == domain.LessonCancelled {
			return false, ErrNotEditable
		}
		if change.Free && change.PriceOverride != nil || change.ExpectedFree && change.ExpectedPriceOverride != nil {
			return false, ErrInvalidPrice
		}
		return repos.Finance.ChangeLessonPrice(ctx, repositories.LessonPriceChange{
			TutorID: actor.UserID, ID: id, PriceOverride: change.PriceOverride, Free: change.Free,
			ExpectedPriceOverride: change.ExpectedPriceOverride, ExpectedFree: change.ExpectedFree,
		})
	})
	return change.LessonPrice, err
}

func sameValue[ID comparable](a, b *ID) bool {
	return a == b || a != nil && b != nil && *a == *b
}
