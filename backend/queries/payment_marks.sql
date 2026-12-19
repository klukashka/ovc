-- name: LockMarkStudent :one
SELECT state FROM users WHERE id = @id AND role = 'student' FOR NO KEY UPDATE;

-- name: LockMarkCreationCard :one
SELECT id FROM relationships
WHERE student_id = @student_id AND tutor_id = @tutor_id AND state = 'active'
FOR SHARE;

-- name: LockMarkDeletionCard :one
SELECT r.tutor_id, r.id FROM relationships r
JOIN payment_marks m ON m.relationship_id = r.id AND m.tutor_id = r.tutor_id AND m.student_id = r.student_id
WHERE m.id = @id AND m.student_id = @student_id AND r.state = 'active'
FOR SHARE OF r;

-- name: LockMarkDecisionCard :one
SELECT r.id FROM relationships r
JOIN payment_marks m ON m.relationship_id = r.id AND m.tutor_id = r.tutor_id
WHERE m.id = @id AND m.tutor_id = @tutor_id AND r.state <> 'discarded'
FOR SHARE OF r;

-- name: CountPendingPaymentMarks :one
SELECT count(*) FROM payment_marks
WHERE tutor_id = @tutor_id AND relationship_id = @relationship_id AND state = 'pending';

-- name: InsertPaymentMark :one
INSERT INTO payment_marks (id, tutor_id, relationship_id, student_id, paid_on, amount, note, created_at)
VALUES (@id, @tutor_id, @relationship_id, @student_id, @paid_on, @amount, @note, @created_at)
RETURNING *;

-- name: LockPaymentMark :one
SELECT * FROM payment_marks
WHERE tutor_id = @tutor_id AND relationship_id = @relationship_id AND id = @id
FOR UPDATE;

-- name: DeletePaymentMark :execrows
DELETE FROM payment_marks
WHERE id = @id AND student_id = @student_id AND state = 'pending';

-- name: DecidePaymentMark :one
UPDATE payment_marks SET state = @state, reject_reason = sqlc.narg(reject_reason),
    decided_at = @decided_at, payment_entry_id = sqlc.narg(payment_entry_id)
WHERE tutor_id = @tutor_id AND id = @id AND state = 'pending'
RETURNING *;
