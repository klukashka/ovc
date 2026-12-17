package startup_test

import (
	"testing"

	"ovc/backend/internal/testdb"
)

func TestTheCardWithdrawnCauseMigration(t *testing.T) {
	t.Parallel()
	holdProcessSlotAfterParallel(t)
	database := testdb.NewMigratedTo(t, lastMigrationBeforeChannels)
	seed := seedChatEra(t, database)
	ctx := t.Context()
	provider := dailyMigrationProvider(t, database)
	if _, err := provider.UpTo(ctx, 64); err != nil {
		t.Fatal(err)
	}
	const insert = `INSERT INTO lessons (id,tutor_id,relationship_id,title,starts_at,duration_minutes,status,timezone,cancelled_at,cancel_cause,created_at,updated_at)
VALUES (gen_random_uuid(),$1,$2,'Lesson',now()+interval '1 day',60,'cancelled','UTC',now(),'card_withdrawn',now(),now()) RETURNING id::text`

	if _, err := provider.UpTo(ctx, 65); err != nil {
		t.Fatal(err)
	}
	var id string
	if err := database.Pool.QueryRow(ctx, insert, seed.tutor, seed.invited).Scan(&id); err != nil {
		t.Fatal(err)
	}
	_, downErr := provider.Down(ctx)

	if downErr != nil {
		t.Fatal(downErr)
	}
	var cause string
	if err := database.Pool.QueryRow(ctx, "SELECT cancel_cause FROM lessons WHERE id=$1::uuid", id).Scan(&cause); err != nil || cause != "tutor" {
		t.Fatalf("cause after rollback %q, error %v", cause, err)
	}
	if _, err := database.Pool.Exec(ctx, insert, seed.tutor, seed.invited); err == nil {
		t.Fatal("rollback accepted card_withdrawn")
	}
}
