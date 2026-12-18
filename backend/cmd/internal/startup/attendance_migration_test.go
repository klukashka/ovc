package startup_test

import (
	"testing"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/testdb"
)

func TestAttendanceMigrationExemptsOnlyScheduledLessonsWithExistingRosterRows(t *testing.T) {
	t.Parallel()
	holdProcessSlotAfterParallel(t)
	db := testdb.NewMigratedTo(t, lastMigrationBeforeChannels)
	seed := seedChatEra(t, db)
	ctx := t.Context()
	provider := dailyMigrationProvider(t, db)
	if _, err := provider.UpTo(ctx, 66); err != nil {
		t.Fatal(err)
	}
	const fixtures = `WITH inserted AS (
        INSERT INTO lessons (id,tutor_id,group_id,relationship_id,title,starts_at,duration_minutes,status,timezone,created_at,updated_at)
        SELECT gen_random_uuid(),$1,
            CASE WHEN title <> 'individual' THEN $2::uuid END,
            CASE WHEN title = 'individual' THEN $3::uuid END,
            title,$4,60,status,'UTC',$4,$4
        FROM (VALUES ('partial','scheduled'),('individual','scheduled'),('untouched','scheduled'),('live','live')) AS cases(title,status)
        RETURNING id,title,starts_at
    )
    INSERT INTO lesson_roster (lesson_id,student_id,lesson_starts_at,added_at)
    SELECT id,$5,starts_at,starts_at FROM inserted WHERE title <> 'untouched'`
	if _, err := db.Pool.Exec(ctx, fixtures, seed.tutor, seed.group, seed.links[domain.RelationshipEnded], seed.endedAt, seed.students[domain.RelationshipEnded]); err != nil {
		t.Fatal(err)
	}

	_, err := provider.UpTo(ctx, 67)

	if err != nil {
		t.Fatal(err)
	}
	const migrated = `SELECT count(*),count(*) FILTER (WHERE attendance_exempt IS DISTINCT FROM (title IN ('partial','individual')) OR attendance_written),
        (SELECT count(*) FROM lesson_roster),(SELECT count(*) FROM lesson_attendance) FROM lessons`
	var total, wrong, roster, attendance int
	if err := db.Pool.QueryRow(ctx, migrated).Scan(&total, &wrong, &roster, &attendance); err != nil || total != 4 || wrong != 0 || roster != 3 || attendance != 0 {
		t.Fatalf("migrated %d lessons, %d incorrect flags, %d roster and %d attendance rows: %v", total, wrong, roster, attendance, err)
	}
}
