package repositories_test

import (
	"testing"

	"ovc/backend/internal/testdb"
)

const (
	bankBasketMigration = 56
	bankBasketPrevious  = 55
	insertBasketEntry   = `INSERT INTO bank_basket_entries (id, tutor_id, position, shared_task_id, created_at)
VALUES (md5('entry')::uuid, md5('owner')::uuid, 1, md5('shared')::uuid, now())`
)

func basketDatabase(t *testing.T, fixtures ...string) *testdb.Database {
	t.Helper()
	database := testdb.NewMigratedTo(t, bankBasketMigration)
	for _, fixture := range append([]string{insertLibraryOwner, insertLibraryTutor, insertBankNodes, insertSharedTask}, fixtures...) {
		if _, err := database.Pool.Exec(t.Context(), fixture); err != nil {
			t.Fatal(err)
		}
	}
	return database
}

func TestBankBasketRollbackStopsWhileEntriesExist(t *testing.T) {
	t.Parallel()
	t.Run("a rollback with a basket entry is refused before any table is dropped", func(t *testing.T) {
		t.Parallel()
		database := basketDatabase(t, insertBasketEntry)

		err := database.MigrateDownTo(t.Context(), bankBasketPrevious)

		if err == nil {
			t.Fatal("a rollback with a basket entry was not refused")
		}
		if !scalar(t, database, `SELECT count(*) = 1 FROM bank_basket_entries`) {
			t.Fatal("the refused rollback dropped the basket entry")
		}
	})
	t.Run("an entry naming no task is refused", func(t *testing.T) {
		t.Parallel()
		database := basketDatabase(t)

		_, err := database.Pool.Exec(t.Context(), `INSERT INTO bank_basket_entries (id, tutor_id, position, created_at)
VALUES (md5('entry')::uuid, md5('owner')::uuid, 1, now())`)

		if err == nil {
			t.Fatal("an entry naming no task was stored")
		}
	})
	t.Run("deleting a shared task deletes its entries", func(t *testing.T) {
		t.Parallel()
		database := basketDatabase(t, insertBasketEntry)

		_, err := database.Pool.Exec(t.Context(), "DELETE FROM shared_tasks")

		if err != nil {
			t.Fatal(err)
		}
		if !scalar(t, database, `SELECT NOT EXISTS (SELECT 1 FROM bank_basket_entries)`) {
			t.Fatal("a basket entry outlived its shared task")
		}
	})
	t.Run("an empty basket rolls back and migrates again", func(t *testing.T) {
		t.Parallel()
		database := basketDatabase(t)
		if err := database.MigrateDownTo(t.Context(), bankBasketPrevious); err != nil {
			t.Fatal(err)
		}

		err := database.MigrateUpTo(t.Context(), bankBasketMigration)

		if err != nil {
			t.Fatalf("the rolled back basket did not migrate again: %v", err)
		}
		if !scalar(t, database, `SELECT to_regclass('bank_basket_entries') IS NOT NULL AND to_regclass('shared_tasks_draw_topic_idx') IS NOT NULL`) {
			t.Fatal("migrating again did not restore the basket")
		}
	})
}
