-- name: InsertOutbox :execrows
INSERT INTO outbox (id, lane, priority, kind, payload, idempotency_key, status, next_attempt_at, created_at)
VALUES (@id, @lane, @priority, @kind, @payload, @idempotency_key, 'pending', @next_attempt_at, @created_at)
ON CONFLICT (idempotency_key) DO NOTHING;

-- name: InsertOutboxRows :execrows
INSERT INTO outbox (id, lane, priority, kind, payload, idempotency_key, status, next_attempt_at, created_at)
SELECT queued.id, sqlc.arg(lane)::text, sqlc.arg(priority)::smallint, sqlc.arg(kind)::text, queued.payload::jsonb, queued.idempotency_key,
    'pending', sqlc.arg(next_attempt_at)::timestamptz, sqlc.arg(created_at)::timestamptz
FROM (
    SELECT unnest(sqlc.arg(ids)::uuid[]) AS id, unnest(sqlc.arg(payloads)::text[]) AS payload,
        unnest(sqlc.arg(idempotency_keys)::text[]) AS idempotency_key
) AS queued
ON CONFLICT (idempotency_key) DO NOTHING;

-- name: ClaimOutbox :many
WITH claimable AS MATERIALIZED (
    SELECT candidate.id
    FROM outbox AS candidate
    WHERE candidate.lane = @lane AND candidate.status = 'pending' AND candidate.next_attempt_at <= @now
    ORDER BY candidate.priority, candidate.next_attempt_at
    LIMIT sqlc.arg(batch_size)
    FOR UPDATE SKIP LOCKED
), claimed AS (
    UPDATE outbox
    SET status = 'in_progress', attempts = outbox.attempts + 1, lease_token = @lease_token, lease_expires_at = @lease_expires_at
    FROM claimable
    WHERE outbox.id = claimable.id
    RETURNING outbox.id, outbox.attempts, outbox.lease_token
)
SELECT claimed_row.id, claimed_row.priority, claimed_row.kind, claimed_row.payload, claimed_row.idempotency_key, claimed_row.created_at, claimed.attempts, claimed.lease_token
FROM claimed
JOIN outbox AS claimed_row ON claimed_row.id = claimed.id
ORDER BY claimed_row.priority, claimed_row.next_attempt_at;

-- name: GetOutboxRow :one
SELECT * FROM outbox WHERE id = @id;

-- name: CompleteOutbox :execrows
UPDATE outbox
SET status = 'done', done_reason = @done_reason, done_at = @now, lease_token = NULL, lease_expires_at = NULL
WHERE id = @id AND lease_token = @lease_token AND status = 'in_progress' AND kind <> 'meeting_cleanup';

-- name: RetryOutbox :execrows
UPDATE outbox
SET status = 'pending', next_attempt_at = @next_attempt_at, last_error_code = @last_error_code,
    lease_token = NULL, lease_expires_at = NULL
WHERE id = @id AND lease_token = @lease_token AND status = 'in_progress';

-- name: KillOutbox :execrows
UPDATE outbox
SET status = 'dead', done_at = @now, last_error_code = @last_error_code, lease_token = NULL, lease_expires_at = NULL
WHERE id = @id AND lease_token = @lease_token AND status = 'in_progress' AND kind <> 'meeting_cleanup';

-- name: ReclaimExpiredOutbox :many
UPDATE outbox
SET status = CASE WHEN attempts >= sqlc.arg(max_attempts)::integer THEN 'dead' ELSE 'pending' END,
    done_at = CASE WHEN attempts >= sqlc.arg(max_attempts)::integer THEN sqlc.arg(now)::timestamptz END,
    last_error_code = CASE WHEN attempts >= sqlc.arg(max_attempts)::integer THEN 'lease_expired' ELSE last_error_code END,
    lease_token = NULL,
    lease_expires_at = NULL
WHERE status = 'in_progress' AND kind <> 'meeting_cleanup' AND lease_expires_at <= sqlc.arg(now)::timestamptz
RETURNING id, kind, status;

-- name: DeleteDoneOutbox :execrows
DELETE FROM outbox
WHERE id IN (
    SELECT finished.id FROM outbox AS finished
    WHERE finished.status = 'done' AND finished.done_at < sqlc.arg(before)::timestamptz
      AND NOT EXISTS (SELECT 1 FROM meeting_recovery_cycles WHERE outbox_id = finished.id AND result = 'pending')
      AND NOT EXISTS (SELECT 1 FROM upload_intents WHERE cleanup_outbox_id = finished.id AND cleanup_result = 'queued')
      AND NOT EXISTS (SELECT 1 FROM upload_cleanup_receipts WHERE outbox_id = finished.id AND status IN ('pending', 'in_progress'))
    LIMIT sqlc.arg(batch_size)
);

-- name: DeleteDeadOutbox :execrows
DELETE FROM outbox
WHERE id IN (
    SELECT finished.id FROM outbox AS finished
    WHERE finished.status = 'dead' AND finished.done_at < sqlc.arg(before)::timestamptz
      AND NOT EXISTS (SELECT 1 FROM meeting_recovery_cycles WHERE outbox_id = finished.id AND result = 'pending')
      AND NOT EXISTS (SELECT 1 FROM upload_intents WHERE cleanup_outbox_id = finished.id AND cleanup_result = 'queued')
      AND NOT EXISTS (SELECT 1 FROM upload_cleanup_receipts WHERE outbox_id = finished.id AND status IN ('pending', 'in_progress'))
    LIMIT sqlc.arg(batch_size)
);

-- name: GetOutboxByKey :one
SELECT * FROM outbox WHERE idempotency_key = @idempotency_key;

-- name: LockPushAttempt :one
SELECT lease_expires_at FROM outbox
WHERE id = @id AND lane = 'push' AND kind = 'push.send'
  AND status = 'in_progress' AND lease_token = @lease_token
FOR SHARE;
