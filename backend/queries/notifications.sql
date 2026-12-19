-- name: InsertStudentNotifications :many
INSERT INTO notifications (id, user_id, tutor_id, student_id, event, subject_id, relationship_id, idempotency_key, created_at)
SELECT students.id, students.user_id, sqlc.arg(tutor_id)::uuid, students.user_id, sqlc.arg(event)::text,
    students.subject_id, students.relationship_id, students.idempotency_key, sqlc.arg(created_at)::timestamptz
FROM (
    SELECT unnest(sqlc.arg(ids)::uuid[]) AS id, unnest(sqlc.arg(user_ids)::uuid[]) AS user_id,
        unnest(sqlc.arg(subject_ids)::uuid[]) AS subject_id, unnest(sqlc.arg(relationship_ids)::uuid[]) AS relationship_id,
        unnest(sqlc.arg(idempotency_keys)::text[]) AS idempotency_key
) AS students
ON CONFLICT (idempotency_key) DO NOTHING
RETURNING user_id, id;

-- name: InsertNotification :execrows
INSERT INTO notifications (id, user_id, tutor_id, student_id, event, subject_id, relationship_id, idempotency_key, created_at)
VALUES (@id, @user_id, @tutor_id, @student_id, @event, @subject_id, @relationship_id, @idempotency_key, @created_at)
ON CONFLICT (idempotency_key) DO NOTHING;

-- name: DeleteNotificationsNaming :execrows
DELETE FROM notifications WHERE user_id = @account_id OR tutor_id = @account_id OR student_id = @account_id;

-- name: DeleteNotificationsNamingBatch :execrows
DELETE FROM notifications
WHERE id IN (
    SELECT doomed.id FROM notifications AS doomed
    WHERE doomed.user_id = @account_id OR doomed.tutor_id = @account_id OR doomed.student_id = @account_id
    LIMIT sqlc.arg(batch_size)::int
);

-- name: DeleteNotificationsBefore :many
DELETE FROM notifications
WHERE id IN (
    SELECT doomed.id FROM notifications AS doomed
    WHERE doomed.created_at < sqlc.arg(before)::timestamptz
    ORDER BY doomed.created_at
    LIMIT sqlc.arg(batch_size)::int
)
RETURNING id;

-- name: ListNotificationRelationships :many
SELECT relationships.id, relationships.tutor_id, relationships.student_id, relationships.state, relationships.display_name,
    relationships.discard_reason, relationships.colour, tutors.name AS tutor_name, tutors.state AS tutor_state, tutors.deleted_at AS tutor_deleted_at
FROM relationships
JOIN users AS tutors ON tutors.id = relationships.tutor_id
WHERE relationships.id = ANY (sqlc.arg(ids)::uuid[]);

-- name: ListNotificationJoinRequests :many
SELECT join_requests.id, join_requests.tutor_id, join_requests.student_id, join_requests.state, join_requests.suppressed,
    join_requests.expires_at, students.name AS student_name, students.state AS student_state, cards.display_name AS card_name
FROM join_requests
JOIN users AS students ON students.id = join_requests.student_id
LEFT JOIN relationships AS cards
    ON cards.tutor_id = join_requests.tutor_id AND cards.student_id = join_requests.student_id AND cards.state <> 'discarded'
WHERE join_requests.id = ANY (sqlc.arg(ids)::uuid[]);

-- name: ListRecentNotifications :many
SELECT id, event, tutor_id, student_id, subject_id, relationship_id, created_at
FROM notifications
WHERE user_id = @user_id AND (
    notifications.user_id IS DISTINCT FROM notifications.student_id
    OR notifications.event NOT IN ('issue.created', 'issue.withdrawn', 'submission.submitted', 'submission.checked', 'submission.returned', 'submission.review_updated')
    OR EXISTS (
        SELECT 1 FROM submissions
        JOIN issues ON issues.id = submissions.issue_id
        JOIN relationships ON relationships.id = submissions.relationship_id
        WHERE submissions.id = notifications.subject_id AND submissions.student_id = notifications.user_id
            AND issues.erase_pending_since IS NULL AND relationships.state IN ('active', 'ended')
    )
)
    AND event = ANY (sqlc.arg(kinds)::text[])
    AND created_at > sqlc.arg(after)::timestamptz
ORDER BY created_at DESC, id DESC
LIMIT sqlc.arg(row_limit)::int;
