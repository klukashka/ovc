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

func (r PushSubscriptions) LockLiveSession(ctx context.Context, user domain.UserID, session domain.SessionID) (time.Time, bool, error) {
	row, err := r.queries.LockLivePushSession(ctx, dbgen.LockLivePushSessionParams{ID: session, UserID: user})
	row, err = one(row, err, "lock live push session")
	return row.ExpiresAt, row.PushBrowserRetired, err
}

func (r PushSubscriptions) RetireBrowserSession(ctx context.Context, session domain.SessionID, generation int64, hash []byte, now time.Time) (domain.UserID, error) {
	user, err := r.queries.RetireBrowserPushSession(ctx, dbgen.RetireBrowserPushSessionParams{SessionID: session, Generation: generation, RefreshHash: hash, At: now})
	return one(user, err, "retire previous browser push session")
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

func (r PushSubscriptions) Has(ctx context.Context, user domain.UserID, session domain.SessionID, keyID, digest []byte) (bool, error) {
	found, err := r.queries.HasPushSubscription(ctx, dbgen.HasPushSubscriptionParams{
		UserID: user, SessionID: session, VapidKeyID: keyID, EndpointHash: digest,
	})
	return found, done(err, "check push subscription")
}

func (r PushSubscriptions) Create(ctx context.Context, subscription NewPushSubscription) error {
	return done(r.queries.CreatePushSubscription(ctx, subscription), "create push subscription")
}

func (r PushSubscriptions) BindingCredentials(ctx context.Context, user domain.UserID, session domain.SessionID, keyID, endpointHash []byte) (dbgen.PushBindingCredentialsRow, error) {
	row, err := r.queries.PushBindingCredentials(ctx, dbgen.PushBindingCredentialsParams{
		UserID: user, SessionID: session, VapidKeyID: keyID, EndpointHash: endpointHash,
	})
	return one(row, err, "read exact push binding credentials")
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

func (r PushSubscriptions) Clear(ctx context.Context) error {
	return done(r.queries.RemovePushSubscriptionsWhenOff(ctx), "clear push subscriptions")
}

func (r PushSubscriptions) DropOldKey(ctx context.Context, keyID []byte) error {
	return done(r.queries.RemovePushSubscriptionsForOldKey(ctx, keyID), "retire push subscriptions for the old key")
}

func (r PushSubscriptions) LiveIDs(ctx context.Context, user domain.UserID, keyID []byte, now time.Time) ([]domain.PushSubscriptionID, error) {
	rows, err := r.queries.LivePushSubscriptionIDs(ctx, dbgen.LivePushSubscriptionIDsParams{UserID: user, VapidKeyID: keyID, At: now})
	return rows, done(err, "list live push subscriptions")
}

func (r PushSubscriptions) ByID(ctx context.Context, id domain.PushSubscriptionID) (PushSubscription, error) {
	row, err := r.queries.PushSubscriptionByID(ctx, id)
	return one(row, err, "read push subscription")
}

func (r PushSubscriptions) LockByID(ctx context.Context, id domain.PushSubscriptionID) (PushSubscription, error) {
	row, err := r.queries.LockPushSubscriptionByID(ctx, id)
	return one(row, err, "lock push subscription")
}

func (r PushSubscriptions) LockActiveRecipient(ctx context.Context, id domain.UserID) error {
	selected, err := r.queries.LockActivePushRecipient(ctx, id)
	_, err = one(selected, err, "lock active push recipient")
	return err
}

func (r PushSubscriptions) StoreSeriesOperation(ctx context.Context, id domain.OperationID, lessons []byte) error {
	return done(r.queries.StorePushSeriesOperation(ctx, dbgen.StorePushSeriesOperationParams{
		ID: id, AffectedLessons: lessons,
	}), "store affected push series lessons")
}

func (r PushSubscriptions) SeriesLessons(ctx context.Context, id domain.OperationID) ([]byte, error) {
	lessons, err := r.queries.PushSeriesAffectedLessons(ctx, id)
	return one(lessons, err, "read affected push series lessons")
}

func (r PushSubscriptions) DeleteUnusedOperations(ctx context.Context) error {
	return done(r.queries.DeleteUnusedPushSeriesOperations(ctx), "delete unused push series operations")
}

func (r PushSubscriptions) RecordFanOut(ctx context.Context, id domain.OutboxID) (bool, error) {
	count, err := r.queries.RecordPushFanOut(ctx, id)
	return count != 0, done(err, "record push fan-out")
}

func (r PushSubscriptions) LockGroupMembership(ctx context.Context, group domain.GroupID, student domain.UserID) error {
	_, err := r.queries.LockPushGroupMembership(ctx, dbgen.LockPushGroupMembershipParams{GroupID: group, StudentID: &student})
	return done(err, "lock push group membership")
}
