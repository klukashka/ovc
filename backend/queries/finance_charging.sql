-- name: PendingCharges :many
WITH pending AS (
    SELECT a.lesson_id, a.tutor_id, a.relationship_id, l.starts_at
    FROM lesson_attendance a
    JOIN lessons l ON l.id = a.lesson_id
    JOIN users u ON u.id = a.tutor_id
    WHERE a.handled_at IS NULL AND l.status = 'ended' AND u.state <> 'deleted'
), batches AS (
    SELECT p.lesson_id, p.tutor_id, p.relationship_id, p.starts_at,
        count(*) OVER (ORDER BY p.starts_at, p.lesson_id RANGE UNBOUNDED PRECEDING) AS last_position,
        dense_rank() OVER (ORDER BY p.starts_at, p.lesson_id) AS lesson_position
    FROM pending p
)
SELECT a.lesson_id, a.tutor_id, a.relationship_id FROM batches b
JOIN lesson_attendance a ON a.lesson_id = b.lesson_id AND a.relationship_id = b.relationship_id
WHERE b.last_position <= 100 OR b.lesson_position = 1
ORDER BY b.starts_at, b.lesson_id, b.relationship_id;

-- name: ShareChargingProfile :one
SELECT user_id FROM tutor_profiles WHERE user_id = @tutor_id FOR SHARE;

-- name: ChargeLinks :many
WITH RECURSIVE chain AS (
    SELECT c.id, c.successor_id FROM relationships c
    WHERE c.tutor_id = @tutor_id AND c.id = ANY(@cards::uuid[])
    UNION
    SELECT c.id, c.successor_id FROM relationships c
    JOIN chain previous ON previous.successor_id = c.id
    WHERE c.tutor_id = @tutor_id
)
SELECT r.id, r.state, r.successor_id, COALESCE(private.attached_relationship_id::text, '')::text AS attachment
FROM relationships r
LEFT JOIN ledgers private ON private.origin_relationship_id=r.id AND private.kind='tutor_only'
WHERE r.tutor_id = @tutor_id AND r.id IN (SELECT id FROM chain);

-- name: LockChargeLinks :many
SELECT id FROM relationships WHERE tutor_id = @tutor_id AND id=ANY(@ids::uuid[])
ORDER BY id FOR UPDATE;

-- name: LockChargedLesson :one
SELECT l.status, l.starts_at, l.price_override, l.free, l.group_id, g.default_price AS group_price,
    EXISTS (SELECT FROM lesson_attendance a WHERE a.lesson_id=l.id) AS has_attendance
FROM lessons l LEFT JOIN groups g ON g.id=l.group_id AND g.tutor_id=l.tutor_id
WHERE l.id = @lesson_id AND l.tutor_id = @tutor_id FOR UPDATE OF l;

-- name: LockAttendanceRows :many
SELECT * FROM lesson_attendance
WHERE lesson_id = @lesson_id AND tutor_id = @tutor_id AND relationship_id=ANY(@cards::uuid[])
ORDER BY relationship_id FOR UPDATE;

-- name: LockChargeSettings :many
SELECT * FROM relationship_finance
WHERE tutor_id = @tutor_id AND relationship_id=ANY(@cards::uuid[])
ORDER BY relationship_id FOR UPDATE;

-- name: LockChargeLedgers :many
SELECT * FROM ledgers WHERE tutor_id = @tutor_id AND attached_relationship_id=ANY(@cards::uuid[])
ORDER BY id FOR UPDATE;

-- name: SetAttendanceMark :exec
UPDATE lesson_attendance SET mark = @mark, reason=sqlc.narg(reason)
WHERE tutor_id = @tutor_id AND lesson_id = @lesson_id AND relationship_id = @relationship_id;

-- name: HandleAttendance :execrows
UPDATE lesson_attendance SET handled_at = @handled_at, handled_free = @handled_free, handled_price=sqlc.narg(handled_price)
WHERE tutor_id = @tutor_id AND lesson_id = @lesson_id AND relationship_id = @relationship_id AND handled_at IS NULL;

-- name: CurrentCharge :one
SELECT e.* FROM ledger_entries e
WHERE e.tutor_id = @tutor_id AND e.lesson_id = @lesson_id AND e.participant_relationship_id = @participant AND e.kind='charge'
AND NOT EXISTS (SELECT FROM ledger_entries rev WHERE rev.reversed_entry_id=e.id);

-- name: WriteLessonEntry :one
INSERT INTO ledger_entries (id, tutor_id, ledger_id, kind, amount, lesson_id, participant_relationship_id, reversed_entry_id, author_id, created_at)
VALUES (@id,@tutor_id,@ledger_id,@kind,@amount,sqlc.narg(lesson_id),sqlc.narg(participant),sqlc.narg(reversed_entry_id),sqlc.narg(author_id),@created_at)
RETURNING *;

-- name: StampCrossing :exec
UPDATE relationship_finance
SET tutor_crossed_at=COALESCE(sqlc.narg(tutor_at)::timestamptz, tutor_crossed_at),
    student_crossed_at=COALESCE(sqlc.narg(student_at)::timestamptz, student_crossed_at)
WHERE tutor_id = @tutor_id AND relationship_id = @relationship_id;

-- name: OpenAttachedLedger :exec
INSERT INTO ledgers(id,tutor_id,kind,origin_relationship_id,attached_relationship_id,opened_at)
VALUES (@id,@tutor_id,'tutor_only',@origin_id,@target_id,@opened_at);
