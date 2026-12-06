package repositories_test

import (
	"testing"

	"ovc/backend/internal/testdb"
)

const (
	bankSharedReadMigration = 53
	insertSharedTask        = `INSERT INTO shared_tasks (id, source_key, source_name, subject_id, section_id, topic_id, blocks, schema_version, source_order,
    state, published_at, updated_at)
VALUES (md5('shared')::uuid, 'fixture:shared', 'Source', md5('subject')::uuid, md5('section')::uuid, md5('topic')::uuid,
    '[{"id":"0b6f4f2e-3c1a-4d5b-8e9f-0a1b2c3d4e5f","type":"instruction","text":"Решите уравнения"}]'::jsonb, 1, 1, 'listed', now(), now())`
	insertBankImportPicture = `INSERT INTO attachments (id, uploader_id, context, storage_key, filename, media_type, size_bytes, sha256, state, width, height,
    created_at, updated_at)
VALUES (md5('picture')::uuid, NULL, 'bank_import', 'bank/picture', 'image-1.png', 'image/png', 10, sha256('picture'::bytea), 'bound', 2, 2, now(),
    now())`
	insertSharedTaskReference = `INSERT INTO attachment_references (attachment_id, ref_kind, ref_id, created_at)
VALUES (md5('picture')::uuid, 'shared_task', md5('shared')::uuid, now())`
)

func sharedBankDatabase(t *testing.T, fixtures ...string) *testdb.Database {
	t.Helper()
	database := testdb.NewMigratedTo(t, bankSharedReadMigration)
	for _, fixture := range fixtures {
		if _, err := database.Pool.Exec(t.Context(), fixture); err != nil {
			t.Fatal(err)
		}
	}
	return database
}

func TestBankSharedReadRollbackStopsBeforeDroppingSharedTasks(t *testing.T) {
	t.Parallel()
	t.Run("a rollback with a shared task reference is refused before anything is dropped", func(t *testing.T) {
		t.Parallel()
		database := sharedBankDatabase(t, insertBankNodes, insertSharedTask, insertBankImportPicture, insertSharedTaskReference)

		err := database.MigrateDownTo(t.Context(), bankOwnTasksMigration)

		if err == nil {
			t.Fatal("a rollback with a shared task reference was not refused")
		}
		if !scalar(t, database, `SELECT (SELECT count(*) = 1 FROM shared_tasks) AND (SELECT count(*) = 1 FROM attachments WHERE context = 'bank_import')
    AND (SELECT count(*) = 1 FROM attachment_references WHERE ref_kind = 'shared_task')
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'bank_tasks' AND column_name = 'search')`) {
			t.Fatal("the refused rollback dropped shared bank rows or columns")
		}
	})
	t.Run("a rollback with a shared task is refused before anything is dropped", func(t *testing.T) {
		t.Parallel()
		database := sharedBankDatabase(t, insertBankNodes, insertSharedTask)

		err := database.MigrateDownTo(t.Context(), bankOwnTasksMigration)

		if err == nil {
			t.Fatal("a rollback with a shared task was not refused")
		}
		if !scalar(t, database, `SELECT (SELECT count(*) = 1 FROM shared_tasks)
    AND (SELECT search @@ to_tsquery('russian', 'уравнение') FROM shared_tasks)`) {
			t.Fatal("the refused rollback dropped the shared task or its search vector")
		}
	})
	t.Run("an empty shared bank rolls back to the previous migration", func(t *testing.T) {
		t.Parallel()
		database := sharedBankDatabase(t, insertBankNodes)

		err := database.MigrateDownTo(t.Context(), bankOwnTasksMigration)

		if err != nil {
			t.Fatalf("the empty shared bank did not roll back: %v", err)
		}
		if !scalar(t, database, `SELECT to_regclass('shared_tasks') IS NULL AND to_regclass('bank_tasks') IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'bank_tasks' AND column_name = 'search')`) {
			t.Fatal("the rollback kept the shared bank or the own bank's search column")
		}
	})
	t.Run("a rolled back shared bank migrates again", func(t *testing.T) {
		t.Parallel()
		database := sharedBankDatabase(t, insertBankNodes)
		if err := database.MigrateDownTo(t.Context(), bankOwnTasksMigration); err != nil {
			t.Fatal(err)
		}

		err := database.MigrateUpTo(t.Context(), bankSharedReadMigration)

		if err != nil {
			t.Fatalf("the rolled back shared bank did not migrate again: %v", err)
		}
		if !scalar(t, database, `SELECT to_regclass('shared_tasks') IS NOT NULL
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'bank_tasks' AND column_name = 'search')`) {
			t.Fatal("migrating again did not restore the shared bank and the own bank's search column")
		}
	})
}
