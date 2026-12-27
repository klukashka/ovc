-- name: LockPushRegistration :exec
SELECT pg_advisory_xact_lock(709435502148639462::bigint);

-- name: LockLivePushSession :one
SELECT expires_at, push_browser_retired FROM sessions
WHERE id = @id AND user_id = @user_id AND revoked_at IS NULL
FOR SHARE;

-- name: RetireBrowserPushSession :one
UPDATE sessions AS session
SET push_browser_retired = true
FROM users AS account
WHERE session.id = @session_id AND session.user_id = account.id
  AND session.revoked_at IS NULL AND session.expires_at > sqlc.arg(at)::timestamptz
  AND account.state = 'active' AND NOT session.push_browser_retired
  AND (
    (session.generation = sqlc.arg(generation)::bigint AND session.refresh_hash = sqlc.arg(refresh_hash)::bytea)
    OR (session.generation - 1 = sqlc.arg(generation)::bigint AND session.previous_push_refresh_hash = sqlc.arg(refresh_hash)::bytea)
  )
RETURNING session.user_id;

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
      AND (sqlc.narg(endpoint_hash)::bytea IS NULL OR endpoint_hash = sqlc.narg(endpoint_hash)::bytea)
);

-- name: PushBindingCredentials :one
SELECT id, p256dh, auth FROM push_subscriptions
WHERE session_id = @session_id AND user_id = @user_id AND vapid_key_id = @vapid_key_id
  AND endpoint_hash = @endpoint_hash;

-- name: CreatePushSubscription :exec
INSERT INTO push_subscriptions (id, session_id, user_id, endpoint_hash, endpoint, p256dh, auth, push_service, vapid_key_id, created_at)
VALUES (@id, @session_id, @user_id, @endpoint_hash, @endpoint, @p256dh, @auth, @push_service, @vapid_key_id, @created_at);

-- name: DeletePushSubscription :exec
DELETE FROM push_subscriptions WHERE id = @id;

-- name: DeletePushSubscriptionOfSession :one
DELETE FROM push_subscriptions WHERE session_id = @session_id AND user_id = @user_id RETURNING push_service;

-- name: RemovePushSubscriptionsWhenOff :exec
DELETE FROM push_subscriptions;

-- name: RemovePushSubscriptionsForOldKey :exec
DELETE FROM push_subscriptions WHERE vapid_key_id <> @vapid_key_id;

-- name: LivePushSubscriptionIDs :many
SELECT ps.id
FROM push_subscriptions ps
JOIN sessions s ON s.id = ps.session_id AND s.user_id = ps.user_id
WHERE ps.user_id = @user_id AND ps.vapid_key_id = @vapid_key_id
  AND s.revoked_at IS NULL AND NOT s.push_browser_retired AND s.expires_at > sqlc.arg(at)::timestamptz
ORDER BY ps.id;

-- name: PushSubscriptionByID :one
SELECT * FROM push_subscriptions WHERE id = @id;

-- name: LockPushSubscriptionByID :one
SELECT * FROM push_subscriptions WHERE id = @id FOR UPDATE;

-- name: LockActivePushRecipient :one
SELECT id FROM users WHERE id = @id AND state = 'active' FOR SHARE;

-- name: StorePushSeriesOperation :exec
INSERT INTO push_series_operations (id, affected_lessons)
VALUES (@id, @affected_lessons)
ON CONFLICT (id) DO NOTHING;

-- name: PushSeriesAffectedLessons :one
SELECT affected_lessons FROM push_series_operations WHERE id = @id;

-- name: DeleteUnusedPushSeriesOperations :exec
DELETE FROM push_series_operations AS operation
WHERE NOT EXISTS (
    SELECT 1 FROM outbox
    WHERE lane = 'push' AND status IN ('pending', 'in_progress')
      AND payload ? 'operation' AND payload->>'operation' = replace(operation.id::text, '-', '')
);

-- name: RecordPushFanOut :execrows
INSERT INTO push_fan_out_receipts (outbox_id) VALUES (@outbox_id)
ON CONFLICT (outbox_id) DO NOTHING;

-- name: LockPushGroupMembership :many
SELECT memberships.relationship_id
FROM group_members memberships
JOIN relationships card ON card.id = memberships.relationship_id
WHERE memberships.group_id = @group_id AND card.student_id = @student_id
ORDER BY memberships.relationship_id
FOR SHARE OF card, memberships;
