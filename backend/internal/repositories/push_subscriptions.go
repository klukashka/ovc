package repositories

import (
	"context"
	"time"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type PushSubscription = dbgen.PushSubscription

type NewPushSubscription = dbgen.CreatePushSubscriptionParams

type PushSubscriptions struct {
	queries *dbgen.Queries
}

func (r PushSubscriptions) LockRegistration(ctx context.Context) error {
	return done(r.queries.LockPushRegistration(ctx), "lock push registration")
}

func (r PushSubscriptions) LockLiveSession(ctx context.Context, user domain.UserID, session domain.SessionID) (time.Time, error) {
	expires, err := r.queries.LockLivePushSession(ctx, dbgen.LockLivePushSessionParams{ID: session, UserID: user})
	return one(expires, err, "lock live push session")
}

func (r PushSubscriptions) LockByEndpoint(ctx context.Context, hash []byte) (PushSubscription, error) {
	subscription, err := r.queries.LockPushSubscriptionByEndpoint(ctx, hash)
	return one(subscription, err, "lock push subscription by endpoint")
}

func (r PushSubscriptions) LockBySession(ctx context.Context, session domain.SessionID) (PushSubscription, error) {
	subscription, err := r.queries.LockPushSubscriptionBySession(ctx, session)
	return one(subscription, err, "lock push subscription by session")
}

func (r PushSubscriptions) Count(ctx context.Context, user domain.UserID) (int64, error) {
	count, err := r.queries.CountPushSubscriptions(ctx, user)
	return counted(count, err, "count push subscriptions")
}

func (r PushSubscriptions) Has(ctx context.Context, user domain.UserID, session domain.SessionID, keyID []byte) (bool, error) {
	found, err := r.queries.HasPushSubscription(ctx, dbgen.HasPushSubscriptionParams{
		UserID: user, SessionID: session, VapidKeyID: keyID,
	})
	return found, done(err, "check push subscription")
}

func (r PushSubscriptions) Create(ctx context.Context, subscription NewPushSubscription) error {
	return done(r.queries.CreatePushSubscription(ctx, subscription), "create push subscription")
}

func (r PushSubscriptions) Delete(ctx context.Context, id domain.PushSubscriptionID) error {
	return done(r.queries.DeletePushSubscription(ctx, id), "delete push subscription")
}

func (r PushSubscriptions) DeleteOfSession(ctx context.Context, user domain.UserID, session domain.SessionID) (domain.PushService, error) {
	service, err := r.queries.DeletePushSubscriptionOfSession(ctx, dbgen.DeletePushSubscriptionOfSessionParams{
		UserID: user, SessionID: session,
	})
	return one(service, err, "delete push subscription of session")
}
