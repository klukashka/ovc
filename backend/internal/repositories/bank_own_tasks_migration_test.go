package repositories_test

import (
	"testing"

	"ovc/backend/internal/testdb"
)

const (
	lessonsOpenByCardMigration = 51
	bankOwnTasksMigration      = 52
	insertBankNodes            = `INSERT INTO bank_nodes (id, kind, parent_id, exam_id, slug, name_ru, name_en, position, updated_at)
VALUES (md5('subject')::uuid, 'subject', NULL, NULL, 'maths', 'Математика', 'Maths', 0, now()),
    (md5('section')::uuid, 'section', md5('subject')::uuid, NULL, 'algebra', 'Алгебра', 'Algebra', 0, now()),
    (md5('topic')::uuid, 'topic', md5('section')::uuid, NULL, 'equations', 'Уравнения', 'Equations', 0, now())`
	insertOwnBankTask = `INSERT INTO bank_tasks (id, tutor_id, title, normalised_title, subject_id, section_id, topic_id, blocks, schema_version,
    version, question_count, max_points, ready, blocks_bytes, created_at, updated_at)
VALUES (md5('task')::uuid, md5('owner')::uuid, 'Task', 'task', md5('subject')::uuid, md5('section')::uuid, md5('topic')::uuid,
    '[{"id":"0b6f4f2e-3c1a-4d5b-8e9f-0a1b2c3d4e5f","type":"instruction","text":"Read"}]'::jsonb, 1, 1, 0, 0, true, 80, now(), now())`
	insertBankTaskReference = `INSERT INTO attachment_references (attachment_id, ref_kind, ref_id, created_at)
VALUES (md5('file')::uuid, 'bank_task', md5('task')::uuid, now())`
)

func bankDatabase(t *testing.T, fixtures ...string) *testdb.Database {
	t.Helper()
	database := testdb.NewMigratedTo(t, bankOwnTasksMigration)
	for _, fixture := range fixtures {
		if _, err := database.Pool.Exec(t.Context(), fixture); err != nil {
			t.Fatal(err)
		}
	}
	return database
}

func TestBankOwnTasksRollbackStopsBeforeDroppingTasks(t *testing.T) {
	t.Parallel()
	t.Run("a rollback with a bank task reference is refused before any table is dropped", func(t *testing.T) {
		t.Parallel()
		database := bankDatabase(t, insertLibraryOwner, insertLibraryTutor, insertLibraryFile, insertBankNodes, insertOwnBankTask,
			insertBankTaskReference)

		err := database.MigrateDownTo(t.Context(), lessonsOpenByCardMigration)

		if err == nil {
			t.Fatal("a rollback with a bank task reference was not refused")
		}
		if !scalar(t, database, `SELECT (SELECT count(*) = 1 FROM bank_tasks) AND (SELECT count(*) = 3 FROM bank_nodes)
    AND (SELECT count(*) = 1 FROM attachment_references WHERE ref_kind = 'bank_task')`) {
			t.Fatal("the refused rollback dropped bank rows")
		}
	})
	t.Run("a rollback with a bank task is refused before any table is dropped", func(t *testing.T) {
		t.Parallel()
		database := bankDatabase(t, insertLibraryOwner, insertLibraryTutor, insertBankNodes, insertOwnBankTask)

		err := database.MigrateDownTo(t.Context(), lessonsOpenByCardMigration)

		if err == nil {
			t.Fatal("a rollback with a bank task was not refused")
		}
		if !scalar(t, database, `SELECT (SELECT count(*) = 1 FROM bank_tasks) AND (SELECT count(*) = 3 FROM bank_nodes)`) {
			t.Fatal("the refused rollback dropped bank rows")
		}
	})
	t.Run("an empty bank rolls back to the previous migration and migrates again", func(t *testing.T) {
		t.Parallel()
		database := bankDatabase(t, insertBankNodes)

		downErr := database.MigrateDownTo(t.Context(), lessonsOpenByCardMigration)
		dropped := downErr == nil && scalar(t, database,
			`SELECT to_regclass('bank_tasks') IS NULL AND to_regclass('bank_nodes') IS NULL AND to_regclass('bank_exam_structures') IS NULL`)
		againErr := database.MigrateUpTo(t.Context(), bankOwnTasksMigration)

		if downErr != nil || !dropped || againErr != nil {
			t.Fatalf("the empty bank did not roll back and migrate again: %v %v", downErr, againErr)
		}
	})
}
