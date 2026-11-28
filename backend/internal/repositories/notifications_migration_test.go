package repositories_test

import (
	"testing"

	"ovc/backend/internal/testdb"
)

func TestTheMigrationKeepsOnlyRecentInformationalRows(t *testing.T) {
	t.Parallel()
	database := testdb.NewMigratedTo(t, 49)
	ctx := t.Context()
	if _, err := database.Pool.Exec(ctx, `INSERT INTO notifications
    (id, user_id, tutor_id, event, subject_id, idempotency_key, created_at)
SELECT gen_random_uuid(), '00000000-0000-4000-8000-000000000001'::uuid,
    CASE WHEN event IN ('export.ready', 'export.failed') THEN NULL ELSE '00000000-0000-4000-8000-000000000002'::uuid END,
    event, gen_random_uuid(), event || ':' || age, now() - age::interval
FROM unnest(ARRAY[
    'invitation.accepted', 'join_request.created', 'join_request.accepted', 'join_request.declined', 'relationship.ended',
    'lesson.reminder_1h', 'lesson.moved', 'lesson.cancelled', 'lesson.series_changed', 'group.archived',
    'issue.created', 'issue.withdrawn', 'submission.submitted', 'submission.checked', 'submission.returned',
    'submission.review_updated', 'export.ready', 'export.failed'
]) AS event CROSS JOIN unnest(ARRAY['1 day', '15 days']) AS age`); err != nil {
		t.Fatal(err)
	}

	err := database.MigrateUpTo(ctx, 50)

	if err != nil {
		t.Fatal(err)
	}
	var remaining, unexpected int64
	if err := database.Pool.QueryRow(ctx, `SELECT count(*), count(*) FILTER (WHERE event NOT IN (
    'invitation.accepted', 'join_request.accepted', 'join_request.declined', 'relationship.ended',
    'group.archived', 'issue.withdrawn', 'export.ready', 'export.failed'
) OR created_at < now() - interval '14 days') FROM notifications`).Scan(&remaining, &unexpected); err != nil {
		t.Fatal(err)
	}
	if remaining != 8 || unexpected != 0 {
		t.Fatalf("migration retained %d rows, including %d old or action rows", remaining, unexpected)
	}
}
