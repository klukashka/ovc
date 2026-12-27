package notifications

import (
	"bytes"
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log/slog"
	"time"

	"ovc/backend/internal/adapters/clock"
	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

type PushSender interface {
	Prepare(endpoint string, payload, receiverKey, auth []byte, now time.Time) (domain.PushAttempt, error)
}

type PushDeliveryDependencies struct {
	Store  *repositories.Store
	Clock  clock.Source
	Random core.RandomSource
	Cipher core.FieldCipher
	Keys   core.Keys
	Logger *slog.Logger
	Sender PushSender
	KeyID  [32]byte
}

type PushDelivery struct {
	deps PushDeliveryDependencies
}

func NewPushDelivery(deps PushDeliveryDependencies) *PushDelivery {
	return &PushDelivery{deps: deps}
}

func (p *PushDelivery) Perform(ctx context.Context, row repositories.ClaimedOutboxRow, now time.Time) (domain.OutboxDoneReason, error) {
	if !now.Before(row.CreatedAt.Add(domain.PushEventTTL)) {
		return domain.DoneObsolete, nil
	}
	if row.Kind == domain.KindPushFanOut {
		var event domain.PushEvent
		if err := decodePayload(row.Payload, &event); err != nil {
			return "", err
		}
		return p.fanOut(ctx, row, event, now)
	}
	if row.Kind == domain.KindPushSend {
		var send domain.PushSend
		if err := decodePayload(row.Payload, &send); err != nil {
			return "", err
		}
		return p.send(ctx, row, send, now)
	}
	return "", domain.PermanentEffect(errUnknownKind)
}

func (p *PushDelivery) fanOut(ctx context.Context, row repositories.ClaimedOutboxRow, event domain.PushEvent, now time.Time) (domain.OutboxDoneReason, error) {
	recipient, err := decodeID[domain.UserID](event.Recipient)
	if err != nil {
		return "", err
	}
	result := domain.DoneObsolete
	capped := false
	err = p.deps.Store.WithTx(ctx, func(repos repositories.Repositories) error {
		if err := repos.Push.LockActiveRecipient(ctx, recipient); err != nil {
			return ignoreMissingPushRow(err)
		}
		_, visible, err := pushTarget(ctx, repos, event, recipient, now)
		if err != nil || !visible {
			return err
		}
		bindings, err := repos.Push.LiveIDs(ctx, recipient, p.deps.KeyID[:], now)
		if err != nil || len(bindings) == 0 {
			return err
		}
		recorded, err := repos.Push.RecordFanOut(ctx, row.ID)
		if err != nil {
			return err
		}
		if !recorded {
			result = domain.DoneSent
			return nil
		}
		allowed, err := repos.RateLimits.ReserveBelow(ctx, repositories.DailySlot{
			Purpose: domain.PushDailyRateLimit, Below: domain.PushDailyCap,
			Subject:     p.deps.Keys.ThrottleSubject(string(domain.PushDailyRateLimit), recipient.String()),
			WindowStart: now.UTC().Truncate(24 * time.Hour),
		})
		if err != nil || !allowed {
			capped = err == nil
			return err
		}
		if err := p.queueSends(ctx, repos, row, event, bindings, now); err != nil {
			return err
		}
		result = domain.DoneSent
		return nil
	})
	if err == nil && capped {
		p.deps.Logger.LogAttrs(ctx, slog.LevelInfo, "push.capped", pushCorrelation(row)...)
	}
	return result, err
}

func (p *PushDelivery) queueSends(ctx context.Context, repos repositories.Repositories, row repositories.ClaimedOutboxRow, event domain.PushEvent, ids []domain.PushSubscriptionID, now time.Time) error {
	for _, binding := range ids {
		id, err := core.NewID[domain.OutboxID](p.deps.Random)
		if err != nil {
			return err
		}
		encodedID := hex.EncodeToString(binding[:])
		payload, err := json.Marshal(domain.PushSend{PushEvent: event, Subscription: encodedID})
		if err != nil {
			return err
		}
		_, err = repos.Outbox.Insert(ctx, repositories.NewOutboxRow{
			ID: id, Lane: domain.LanePush, Priority: row.Priority, Kind: domain.KindPushSend,
			IdempotencyKey: row.IdempotencyKey + ":" + encodedID, Payload: payload,
			NextAttemptAt: now, CreatedAt: row.CreatedAt,
		})
		if err != nil {
			return err
		}
	}
	return nil
}

func (p *PushDelivery) send(ctx context.Context, row repositories.ClaimedOutboxRow, send domain.PushSend, now time.Time) (domain.OutboxDoneReason, error) {
	recipient, err := decodeID[domain.UserID](send.Recipient)
	if err != nil {
		return "", err
	}
	subscription, err := decodeID[domain.PushSubscriptionID](send.Subscription)
	if err != nil {
		return "", err
	}
	repos := p.deps.Store.Repositories()
	binding, err := repos.Push.ByID(ctx, subscription)
	if errors.Is(err, repositories.ErrNotFound) {
		return domain.DoneObsolete, nil
	}
	if err != nil {
		return "", err
	}
	if binding.UserID != recipient {
		return domain.DoneObsolete, nil
	}
	if !bytes.Equal(binding.VapidKeyID, p.deps.KeyID[:]) {
		return domain.DoneObsolete, repos.Push.Delete(ctx, binding.ID)
	}
	lesson, visible, err := pushTarget(ctx, repos, send.PushEvent, recipient, now)
	if err != nil || !visible {
		return domain.DoneObsolete, err
	}
	prepared, err := p.prepare(ctx, row, binding, lesson.ID, send.Kind, now)
	if err != nil {
		return "", err
	}
	allowed, err := p.authorize(ctx, row, send.PushEvent, binding, lesson)
	if err != nil || !allowed {
		return domain.DoneObsolete, err
	}
	delivery := prepared(ctx, now)
	return p.finishDelivery(ctx, row, binding, delivery)
}

func (p *PushDelivery) prepare(ctx context.Context, row repositories.ClaimedOutboxRow, binding repositories.PushSubscription, id domain.LessonID, kind domain.OutboxKind, now time.Time) (domain.PushAttempt, error) {
	cipher := p.deps.Cipher
	endpoint, err := cipher.OpenForPushSubscription(binding.ID, core.PushSubscriptionEndpoint, binding.Endpoint)
	if err != nil {
		return nil, domain.PushDeliveryError{Code: "request_invalid", Permanent: true}
	}
	if _, _, err := domain.CanonicalPushEndpoint(string(endpoint)); err != nil {
		if err := p.deps.Store.Repositories().Push.Delete(ctx, binding.ID); err != nil {
			return nil, err
		}
		p.deps.Logger.LogAttrs(ctx, slog.LevelWarn, "push.failed", append(pushCorrelation(row),
			slog.String("service", string(binding.PushService)), slog.String("error_code", "endpoint_refused"))...)
		return nil, domain.PushDeliveryError{Code: "endpoint_refused", Permanent: true}
	}
	receiver, err := cipher.OpenForPushSubscription(binding.ID, core.PushSubscriptionP256DH, binding.P256dh)
	if err != nil {
		return nil, domain.PushDeliveryError{Code: "request_invalid", Permanent: true}
	}
	auth, err := cipher.OpenForPushSubscription(binding.ID, core.PushSubscriptionAuth, binding.Auth)
	if err != nil {
		return nil, domain.PushDeliveryError{Code: "request_invalid", Permanent: true}
	}
	payload, err := json.Marshal(struct {
		Kind domain.OutboxKind `json:"k"`
		ID   string            `json:"id"`
	}{Kind: kind, ID: id.String()})
	if err != nil {
		return nil, domain.PushDeliveryError{Code: "request_invalid", Permanent: true}
	}
	prepared, err := p.deps.Sender.Prepare(string(endpoint), payload, receiver, auth, now)
	if err != nil {
		return nil, domain.PushDeliveryError{Code: "request_invalid", Permanent: true}
	}
	return prepared, nil
}

func (p *PushDelivery) authorize(ctx context.Context, row repositories.ClaimedOutboxRow, event domain.PushEvent, binding repositories.PushSubscription, lesson repositories.LessonForEmail) (bool, error) {
	allowed := false
	err := p.deps.Store.WithTx(ctx, func(repos repositories.Repositories) error {
		if err := repos.Push.LockActiveRecipient(ctx, binding.UserID); err != nil {
			return ignoreMissingPushRow(err)
		}
		expires, retired, err := repos.Push.LockLiveSession(ctx, binding.UserID, binding.SessionID)
		if err != nil {
			return ignoreMissingPushRow(err)
		}
		locked, err := repos.Push.LockByID(ctx, binding.ID)
		if err != nil {
			return ignoreMissingPushRow(err)
		}
		if locked.UserID != binding.UserID || locked.SessionID != binding.SessionID ||
			!bytes.Equal(locked.EndpointHash, binding.EndpointHash) || !bytes.Equal(locked.VapidKeyID, p.deps.KeyID[:]) {
			return nil
		}
		ok, err := lockPushScope(ctx, repos, lesson, binding.UserID)
		if err != nil {
			return err
		}
		instant, err := p.deps.Clock.InstantWithin(ctx, repos.TestClock)
		if err != nil || retired || !instant.Before(expires) || !instant.Before(row.CreatedAt.Add(domain.PushEventTTL)) {
			return err
		}
		if !ok {
			if event.Kind != domain.EventLessonSeriesChanged {
				return nil
			}
			_, visible, err := pushTarget(ctx, repos, event, binding.UserID, instant)
			if err != nil || !visible {
				return err
			}
			return domain.PushDeliveryError{Code: "scope_changed"}
		}
		current, visible, err := pushTarget(ctx, repos, event, binding.UserID, instant)
		if err != nil || !visible {
			return err
		}
		if lesson.ID != current.ID {
			return domain.PushDeliveryError{Code: "scope_changed"}
		}
		leaseExpiry, err := repos.Outbox.LockPushAttempt(ctx, row.ID, row.LeaseToken)
		if err != nil {
			return ignoreMissingPushRow(err)
		}
		final, err := p.deps.Clock.InstantWithin(ctx, repos.TestClock)
		if err != nil || !final.Before(expires) || !final.Before(leaseExpiry) || !final.Before(row.CreatedAt.Add(domain.PushEventTTL)) {
			return err
		}
		if reminder, found := domain.ReminderKindOf(event.Kind); found && reminder.Late(current.StartsAt, final) {
			return nil
		}
		allowed = true
		return nil
	})
	return allowed, err
}

func (p *PushDelivery) finishDelivery(ctx context.Context, row repositories.ClaimedOutboxRow, binding repositories.PushSubscription, delivery domain.PushDeliveryResult) (domain.OutboxDoneReason, error) {
	attributes := append(pushCorrelation(row), slog.String("service", string(binding.PushService)))
	if delivery.StatusClass != 0 {
		attributes = append(attributes, slog.Int("status_class", delivery.StatusClass))
	}
	if delivery.Code == domain.PushDelivered {
		p.deps.Logger.LogAttrs(ctx, slog.LevelDebug, "push.sent", attributes...)
		return domain.DoneSent, nil
	}
	if delivery.Code == domain.PushSubscriptionGone {
		if err := p.deps.Store.Repositories().Push.Delete(ctx, binding.ID); err != nil {
			return "", err
		}
		p.deps.Logger.LogAttrs(ctx, slog.LevelInfo, "push.gone", attributes...)
		return domain.DoneObsolete, nil
	}
	p.deps.Logger.LogAttrs(ctx, slog.LevelWarn, "push.failed",
		append(attributes, slog.String("error_code", string(delivery.Code)))...)
	return "", domain.PushDeliveryError{
		Code: string(delivery.Code), Delay: delivery.RetryAfter,
		Permanent: delivery.Code != domain.PushProviderRetry && delivery.Code != domain.PushTransportFailed,
	}
}

func pushCorrelation(row repositories.ClaimedOutboxRow) []slog.Attr {
	return []slog.Attr{
		slog.String("outbox_id", hex.EncodeToString(row.ID[:])),
		slog.String("lane", string(domain.LanePush)),
		slog.String("kind", string(row.Kind)),
		slog.Int("attempts", int(row.Attempts)),
	}
}
