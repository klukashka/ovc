package repositories_test

import (
	"testing"

	"ovc/backend/internal/testdb"
)

const (
	bankImportMigration = 55
	insertBankImportRun = `INSERT INTO bank_import_runs (id, operator, started_at, lines_done, imported, updated, unchanged, skipped, skipped_by_reason,
    pictures_staged)
VALUES (md5('run')::uuid, 'operator', now(), 1, 1, 0, 0, 0, '{}'::jsonb, 0)`
	insertBankTombstone = `INSERT INTO bank_tombstones (source_key, created_at) VALUES ('fixture:tombstone', now())`
)

func bankImportDatabase(t *testing.T, fixtures ...string) *testdb.Database {
	t.Helper()
	database := testdb.NewMigratedTo(t, bankImportMigration)
	for _, fixture := range fixtures {
		if _, err := database.Pool.Exec(t.Context(), fixture); err != nil {
			t.Fatal(err)
		}
	}
	return database
}

func TestBankImportRollbackStopsBeforeDroppingImportState(t *testing.T) {
	t.Parallel()
	t.Run("a rollback with an import run is refused before anything is dropped", func(t *testing.T) {
		t.Parallel()
		database := bankImportDatabase(t, insertBankNodes, insertBankImportRun)

		err := database.MigrateDownTo(t.Context(), bankSourceLinksMigration)

		if err == nil {
			t.Fatal("a rollback with an import run was not refused")
		}
		if !scalar(t, database, `SELECT (SELECT count(*) = 1 FROM bank_import_runs) AND to_regclass('bank_tombstones') IS NOT NULL
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'shared_tasks' AND column_name = 'import_digest')`) {
			t.Fatal("the refused rollback dropped import rows or columns")
		}
	})
	t.Run("a rollback with a tombstone is refused before anything is dropped", func(t *testing.T) {
		t.Parallel()
		database := bankImportDatabase(t, insertBankTombstone)

		err := database.MigrateDownTo(t.Context(), bankSourceLinksMigration)

		if err == nil {
			t.Fatal("a rollback with a tombstone was not refused")
		}
		if !scalar(t, database, `SELECT (SELECT count(*) = 1 FROM bank_tombstones) AND to_regclass('bank_import_runs') IS NOT NULL`) {
			t.Fatal("the refused rollback dropped the tombstone or the import tables")
		}
	})
	t.Run("an empty import state rolls back to the previous migration and migrates again", func(t *testing.T) {
		t.Parallel()
		database := bankImportDatabase(t, insertBankNodes, insertSharedTask)

		downErr := database.MigrateDownTo(t.Context(), bankSourceLinksMigration)
		dropped := downErr == nil && scalar(t, database, `SELECT to_regclass('bank_import_runs') IS NULL AND to_regclass('bank_import_pictures') IS NULL
    AND to_regclass('bank_tombstones') IS NULL AND to_regclass('bank_import_updates') IS NULL AND to_regclass('bank_source_order_seq') IS NULL
    AND (SELECT count(*) = 1 FROM shared_tasks)
    AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'shared_tasks' AND column_name = 'import_digest')`)
		againErr := database.MigrateUpTo(t.Context(), bankImportMigration)

		if downErr != nil || !dropped || againErr != nil {
			t.Fatalf("the empty import state did not roll back and migrate again: %v %v", downErr, againErr)
		}
	})
}
