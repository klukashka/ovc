-- name: LockPushRegistration :exec
SELECT pg_advisory_xact_lock(709435502148639462::bigint);

-- name: LockLivePushSession :one
SELECT expires_at FROM sessions
WHERE id = @id AND user_id = @user_id AND revoked_at IS NULL
FOR SHARE;

-- name: LockPushSubscriptionByEndpoint :one
SELECT * FROM push_subscriptions WHERE endpoint_hash = @endpoint_hash FOR UPDATE;

-- name: LockPushSubscriptionBySession :one
SELECT * FROM push_subscriptions WHERE session_id = @session_id FOR UPDATE;

-- name: CountPushSubscriptions :one
SELECT count(*) FROM push_subscriptions WHERE user_id = @user_id;

-- name: HasPushSubscription :one
SELECT EXISTS (
    SELECT 1 FROM push_subscriptions
    WHERE session_id = @session_id AND user_id = @user_id AND vapid_key_id = @vapid_key_id
);

-- name: CreatePushSubscription :exec
INSERT INTO push_subscriptions (id, session_id, user_id, endpoint_hash, endpoint, p256dh, auth, push_service, vapid_key_id, created_at)
VALUES (@id, @session_id, @user_id, @endpoint_hash, @endpoint, @p256dh, @auth, @push_service, @vapid_key_id, @created_at);

-- name: DeletePushSubscription :exec
DELETE FROM push_subscriptions WHERE id = @id;

-- name: DeletePushSubscriptionOfSession :one
DELETE FROM push_subscriptions WHERE session_id = @session_id AND user_id = @user_id RETURNING push_service;
