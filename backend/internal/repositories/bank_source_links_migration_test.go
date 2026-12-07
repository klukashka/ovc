package repositories_test

import (
	"testing"

	"ovc/backend/internal/testdb"
)

const (
	bankSourceLinksMigration = 54
	insertSourceLink         = `INSERT INTO bank_source_links (item_kind, item_id, block_id, tutor_id, shared_task_id, created_at)
VALUES ('template', md5('template')::uuid, md5('block')::uuid, md5('owner')::uuid, md5('shared')::uuid, now())`
	insertCopyKey = `INSERT INTO bank_copy_keys (item_kind, item_id, block_id, key, fingerprint)
VALUES ('template', md5('template')::uuid, md5('block')::uuid, '{"accepted_answers":["кошка"]}'::jsonb, sha256('key'::bytea))`
)

func sourceLinksDatabase(t *testing.T, fixtures ...string) *testdb.Database {
	t.Helper()
	database := testdb.NewMigratedTo(t, bankSourceLinksMigration)
	for _, fixture := range append([]string{insertLibraryOwner, insertLibraryTutor, insertBankNodes, insertSharedTask}, fixtures...) {
		if _, err := database.Pool.Exec(t.Context(), fixture); err != nil {
			t.Fatal(err)
		}
	}
	return database
}

func TestBankSourceLinksRollbackStopsWhileLinksExist(t *testing.T) {
	t.Parallel()
	t.Run("a rollback with a source link is refused before any table is dropped", func(t *testing.T) {
		t.Parallel()
		database := sourceLinksDatabase(t, insertSourceLink, insertCopyKey)

		err := database.MigrateDownTo(t.Context(), bankSharedReadMigration)

		if err == nil {
			t.Fatal("a rollback with a source link was not refused")
		}
		if !scalar(t, database, `SELECT (SELECT count(*) = 1 FROM bank_source_links) AND (SELECT count(*) = 1 FROM bank_copy_keys)`) {
			t.Fatal("the refused rollback dropped a link or a key")
		}
	})
	t.Run("deleting a link deletes its copy key", func(t *testing.T) {
		t.Parallel()
		database := sourceLinksDatabase(t, insertSourceLink, insertCopyKey)

		_, err := database.Pool.Exec(t.Context(), "DELETE FROM bank_source_links")

		if err != nil {
			t.Fatal(err)
		}
		if !scalar(t, database, `SELECT NOT EXISTS (SELECT 1 FROM bank_copy_keys)`) {
			t.Fatal("a copy key outlived its link")
		}
	})
	t.Run("an empty link table rolls back to the previous migration", func(t *testing.T) {
		t.Parallel()
		database := sourceLinksDatabase(t)

		err := database.MigrateDownTo(t.Context(), bankSharedReadMigration)

		if err != nil {
			t.Fatalf("the empty link table did not roll back: %v", err)
		}
		if !scalar(t, database, `SELECT to_regclass('bank_source_links') IS NULL AND to_regclass('bank_copy_keys') IS NULL
    AND to_regclass('shared_tasks') IS NOT NULL`) {
			t.Fatal("the rollback kept the link tables or dropped the shared bank")
		}
	})
	t.Run("a rolled back link table migrates again", func(t *testing.T) {
		t.Parallel()
		database := sourceLinksDatabase(t)
		if err := database.MigrateDownTo(t.Context(), bankSharedReadMigration); err != nil {
			t.Fatal(err)
		}

		err := database.MigrateUpTo(t.Context(), bankSourceLinksMigration)

		if err != nil {
			t.Fatalf("the rolled back link table did not migrate again: %v", err)
		}
		if !scalar(t, database, `SELECT to_regclass('bank_source_links') IS NOT NULL AND to_regclass('bank_copy_keys') IS NOT NULL`) {
			t.Fatal("migrating again did not restore the link tables")
		}
	})
}
