package repositories_test

import (
	"testing"

	"ovc/backend/internal/testdb"
)

const programMigration = 59

func TestProgramDraftIsSeparateFromPublishedLesson(t *testing.T) {
	t.Parallel()
	database := testdb.NewMigratedTo(t, programMigration)
	for _, stmt := range []string{
		insertLibraryOwner, insertLibraryTutor, insertLessonGroup,
		`INSERT INTO programs (id, tutor_id, group_id)
VALUES (md5('program')::uuid, md5('owner')::uuid, md5('group')::uuid)`,
		`INSERT INTO program_lessons (id, program_id, tutor_id, position, title, body)
SELECT md5('topic')::uuid, id, tutor_id, 1, 'First lesson', 'First body' FROM programs`,
	} {
		if _, err := database.Pool.Exec(t.Context(), stmt); err != nil {
			t.Fatal(err)
		}
	}
	if !scalar(t, database, "SELECT NOT EXISTS (SELECT 1 FROM program_publications)") {
		t.Fatal("creating the draft published it")
	}
	for _, stmt := range []string{
		`INSERT INTO program_publications (lesson_id, program_id, source_version, title, body, published_at)
SELECT id, program_id, version, title, body, now() FROM program_lessons`,
		`UPDATE program_lessons SET version = version + 1, title = 'New title', body = 'New body'`,
	} {
		if _, err := database.Pool.Exec(t.Context(), stmt); err != nil {
			t.Fatal(err)
		}
	}
	if !scalar(t, database, `SELECT title = 'First lesson' AND body = 'First body' AND source_version = 1 FROM program_publications`) {
		t.Fatal("editing a draft changed its publication")
	}
	if err := database.MigrateDownTo(t.Context(), programMigration-1); err == nil {
		t.Fatal("rollback dropped a populated program")
	}
	if !scalar(t, database, "SELECT count(*) = 1 FROM program_lessons") {
		t.Fatal("rollback lost the lesson")
	}
}

func TestEmptyProgramSchemaRollsBackAndMigratesAgain(t *testing.T) {
	t.Parallel()
	database := testdb.NewMigratedTo(t, programMigration)
	if err := database.MigrateDownTo(t.Context(), programMigration-1); err != nil {
		t.Fatal(err)
	}
	if err := database.MigrateUpTo(t.Context(), programMigration); err != nil {
		t.Fatal(err)
	}
	if !scalar(t, database, "SELECT to_regclass('program_publications') IS NOT NULL") {
		t.Fatal("migration did not restore program publications")
	}
}
