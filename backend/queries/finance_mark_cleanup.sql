-- name: RejectedMarkTutors :many
SELECT DISTINCT tutor_id FROM payment_marks
WHERE state = 'rejected' AND decided_at < @before_at AND NOT (tutor_id = ANY(sqlc.arg(skipped)::uuid[]))
ORDER BY tutor_id LIMIT 100;

-- name: LockRejectedMarkCards :many
SELECT r.id, r.student_id, r.state FROM relationships r
WHERE r.tutor_id = @tutor_id AND r.id IN (
    SELECT m.relationship_id FROM payment_marks m
    WHERE m.tutor_id = @tutor_id AND m.state = 'rejected' AND m.decided_at < @before_at
    ORDER BY m.id LIMIT 500
)
ORDER BY r.id FOR SHARE;

-- name: DeleteRejectedMarks :many
DELETE FROM payment_marks p WHERE p.id IN (
    SELECT m.id FROM payment_marks m
    WHERE m.tutor_id = @tutor_id AND m.state = 'rejected' AND m.decided_at < @before_at
        AND m.relationship_id = ANY(sqlc.arg(cards)::uuid[])
    ORDER BY m.id LIMIT 500 FOR UPDATE
)
RETURNING p.id, p.relationship_id, p.student_id;

-- name: PurgeStudentMarks :exec
DELETE FROM payment_marks WHERE id IN (
    SELECT m.id FROM payment_marks m WHERE m.student_id = @student_id ORDER BY m.id FOR UPDATE
);

-- name: PurgeTutorMarks :execrows
DELETE FROM payment_marks WHERE id IN (
    SELECT m.id FROM payment_marks m WHERE m.tutor_id = @tutor_id ORDER BY m.id LIMIT @batch_size FOR UPDATE
);
