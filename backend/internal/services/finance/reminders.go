package finance

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log/slog"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

func (s *Service) notifyCrossings(ctx context.Context, repos repositories.Repositories, settings repositories.ChargeSettings, tutor, student bool, now time.Time) error {
	if !tutor && !s.studentEmails {
		return nil
	}
	card, err := repos.Finance.Card(ctx, settings.TutorID, settings.RelationshipID)
	if errors.Is(err, repositories.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	if tutor {
		if err := s.lowBalance(ctx, repos, settings.TutorID, settings, now); err != nil {
			return err
		}
	}
	if student && s.studentEmails && card.State == domain.RelationshipActive && card.RecipientID != nil {
		return s.lowBalance(ctx, repos, *card.RecipientID, settings, now)
	}
	return nil
}

func (s *Service) lowBalance(ctx context.Context, repos repositories.Repositories, user domain.UserID, settings repositories.ChargeSettings, now time.Time) error {
	card := settings.RelationshipID
	key := string(domain.EventLowBalance) + ":" + user.String() + ":" + card.String() + ":" + now.UTC().Format(time.DateOnly)
	if user == settings.TutorID {
		if err := s.notifyTutor(ctx, repos, user, card, domain.NotificationLowBalance, domain.EntityID(card), key, now); err != nil {
			return err
		}
	}
	payload, err := json.Marshal(domain.LowBalanceNotice{Recipient: hex.EncodeToString(user[:]), RelationshipID: hex.EncodeToString(card[:])})
	if err != nil {
		return err
	}
	return s.queueReminder(ctx, repos, domain.EventLowBalance, key, payload, now)
}

func (s *Service) notifyPaymentMark(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, card domain.RelationshipID, mark domain.PaymentMarkID, now time.Time) error {
	key := string(domain.EventPaymentMarked) + ":" + mark.String()
	if err := s.notifyTutor(ctx, repos, tutor, card, domain.NotificationPaymentMarked, domain.EntityID(mark), key, now); err != nil {
		return err
	}
	payload, err := json.Marshal(domain.PaymentMarkedNotice{MarkID: hex.EncodeToString(mark[:])})
	if err != nil {
		return err
	}
	return s.queueReminder(ctx, repos, domain.EventPaymentMarked, key, payload, now)
}

func (s *Service) notifyTutor(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, card domain.RelationshipID, event domain.NotificationEvent, subject domain.EntityID, key string, now time.Time) error {
	id, err := core.NewID[domain.NotificationID](s.random)
	if err != nil {
		return err
	}
	created, err := repos.Notifications.Insert(ctx, repositories.NewNotification{
		ID: id, UserID: tutor, TutorID: &tutor, RelationshipID: &card, SubjectID: subject, Event: event, IdempotencyKey: key, CreatedAt: now,
	})
	if err != nil {
		return err
	}
	if !created {
		return nil
	}
	repos.AfterCommit(ctx, func(ctx context.Context) {
		s.logger.LogAttrs(ctx, slog.LevelInfo, "notification.created", slog.String("event", string(event)), slog.String("target_user_id", tutor.String()), slog.String("notification_id", id.String()))
	})
	return repos.Signals.Notification(ctx, tutor, id)
}

func (s *Service) queueReminder(ctx context.Context, repos repositories.Repositories, kind domain.OutboxKind, key string, payload []byte, now time.Time) error {
	id, err := core.NewID[domain.OutboxID](s.random)
	if err != nil {
		return err
	}
	_, err = repos.Outbox.Insert(ctx, repositories.NewOutboxRow{ID: id, Lane: domain.LaneEmail, Priority: domain.PriorityNormal, Kind: kind, Payload: payload, IdempotencyKey: key, NextAttemptAt: now, CreatedAt: now})
	return err
}
