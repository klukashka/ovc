package startup_test

import (
	"errors"
	"testing"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/testdb"
)

func TestFinanceLedgerMigration(t *testing.T) {
	t.Parallel()
	holdProcessSlotAfterParallel(t)
	db := testdb.NewMigratedTo(t, lastMigrationBeforeChannels)
	seed := seedChatEra(t, db)
	ctx := t.Context()
	other := domain.UserID{0x71}
	author := domain.UserID{0x72}
	if _, err := db.Pool.Exec(ctx, insertInterimUser, other, "tutor", "active", "other@example.org", seed.linkedAt, seed.linkedAt); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Pool.Exec(ctx, insertInterimUser, author, "student", "active", "author@example.org", seed.linkedAt, seed.linkedAt); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Pool.Exec(ctx, `INSERT INTO tutor_profiles (user_id,code,file_quota_bytes,recording_quota_bytes,created_at,updated_at)
VALUES ($1,'BCDEFGHJ',1,1,$2,$2)`, other, seed.linkedAt); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Pool.Exec(ctx, insertChatEraLink, domain.RelationshipID{0x73}, other, nil, "invited", nil, nil, nil, nil, nil, nil, seed.linkedAt); err != nil {
		t.Fatal(err)
	}
	provider := dailyMigrationProvider(t, db)
	if _, err := provider.UpTo(ctx, 65); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Pool.Exec(ctx, `INSERT INTO lessons (id,tutor_id,relationship_id,title,starts_at,duration_minutes,status,timezone,created_at,updated_at)
SELECT gen_random_uuid(),$1,$2,'Lesson',now()+n*interval '1 day',60,'scheduled','UTC',now(),now() FROM generate_series(1,2) n`, seed.tutor, seed.invited); err != nil {
		t.Fatal(err)
	}

	_, err := provider.UpTo(ctx, 66)

	if err != nil {
		t.Fatal(err)
	}
	t.Run("backfill", func(t *testing.T) {
		const counts = `SELECT
 (SELECT count(*) FROM relationships r LEFT JOIN relationship_finance f ON (f.relationship_id,f.tutor_id)=(r.id,r.tutor_id)
  WHERE f.relationship_id IS NULL OR f.default_price IS NOT NULL OR f.low_balance_threshold IS NOT NULL),
 count(*), count(*) FILTER (WHERE l.kind='shared' AND r.state IN ('active','ended')),
 count(*) FILTER (WHERE l.kind='tutor_only' AND r.id=$1 AND l.attached_relationship_id=r.id)
 FROM ledgers l JOIN relationships r ON r.id=l.origin_relationship_id`
		var invalid, total, shared, private int

		err := db.Pool.QueryRow(t.Context(), counts, seed.invited).Scan(&invalid, &total, &shared, &private)

		if err != nil || invalid != 0 || total != 3 || shared != 2 || private != 1 {
			t.Fatalf("invalid settings %d, ledgers %d, shared %d, private %d: %v", invalid, total, shared, private, err)
		}
	})
	t.Run("no cascading keys", func(t *testing.T) {
		const cascades = `SELECT count(*) FROM pg_constraint WHERE contype='f'
 AND 'ledger_entries'::regclass IN (conrelid,confrelid) AND (confdeltype='c' OR confupdtype='c')`
		var count int

		err := db.Pool.QueryRow(t.Context(), cascades).Scan(&count)

		if err != nil || count != 0 {
			t.Fatalf("cascading entry keys %d: %v", count, err)
		}
	})
	t.Run("isolation", func(t *testing.T) {
		checkFinanceIsolation(t, db)
	})
	t.Run("frozen attendance privacy", func(t *testing.T) {
		const freeze = `INSERT INTO lesson_attendance (lesson_id,relationship_id,tutor_id,tutor_only_at_freeze)
SELECT id,relationship_id,tutor_id,true FROM lessons WHERE relationship_id=$1`
		if _, err := db.Pool.Exec(t.Context(), freeze, seed.invited); err != nil {
			t.Fatal(err)
		}
		var violation interface{ SQLState() string }

		_, err := db.Pool.Exec(t.Context(), "UPDATE lesson_attendance SET tutor_only_at_freeze=false")

		if !errors.As(err, &violation) || violation.SQLState() != "23514" {
			t.Fatalf("expected immutable privacy flag, got %v", err)
		}
	})
	t.Run("entry protection", func(t *testing.T) {
		checkEntryProtection(t, db, seed.invited, author)
	})
	t.Run("rollback", func(t *testing.T) {
		const gone = `SELECT to_regclass('ledgers') IS NULL AND to_regclass('ledger_entries') IS NULL
 AND to_regclass('lesson_attendance') IS NULL AND to_regclass('relationship_finance') IS NULL
 AND to_regprocedure('protect_ledger_entries()') IS NULL AND to_regprocedure('protect_attendance_origin()') IS NULL
 AND NOT EXISTS (SELECT FROM information_schema.columns WHERE table_schema='public' AND
 ((table_name='relationships' AND column_name='successor_id') OR (table_name='groups' AND column_name='default_price')
 OR (table_name='lessons' AND column_name IN ('price_override','free','attendance_written'))))`
		var removed bool

		_, downErr := provider.Down(t.Context())

		if downErr != nil {
			t.Fatal(downErr)
		}
		if err := db.Pool.QueryRow(t.Context(), gone).Scan(&removed); err != nil || !removed {
			t.Fatalf("schema removed %t: %v", removed, err)
		}
	})
}

func checkFinanceIsolation(t *testing.T, db *testdb.Database) {
	t.Helper()
	for name, statement := range map[string]string{
		"foreign attachment": `INSERT INTO ledgers (id,tutor_id,kind,origin_relationship_id,attached_relationship_id,opened_at)
SELECT gen_random_uuid(),a.tutor_id,'tutor_only',a.id,b.id,now()
FROM relationships a JOIN relationships b ON a.tutor_id<>b.tutor_id WHERE a.state='active'`,
		"foreign lesson": `INSERT INTO lesson_attendance (lesson_id,relationship_id,tutor_id,tutor_only_at_freeze)
SELECT l.id,r.id,r.tutor_id,true FROM lessons l JOIN relationships r ON r.tutor_id<>l.tutor_id`,
		"foreign participant": `INSERT INTO ledger_entries (id,ledger_id,tutor_id,kind,amount,lesson_id,participant_relationship_id,created_at)
SELECT gen_random_uuid(),a.id,a.tutor_id,'charge',1,l.id,r.id,now()
FROM ledgers a JOIN lessons l ON l.tutor_id=a.tutor_id JOIN relationships r ON r.tutor_id<>a.tutor_id`,
		"foreign ledger": `INSERT INTO ledger_entries (id,ledger_id,tutor_id,kind,amount,payment_date,created_at)
SELECT gen_random_uuid(),a.id,r.tutor_id,'payment',1,current_date,now()
FROM ledgers a JOIN relationships r ON a.tutor_id<>r.tutor_id`,
	} {
		t.Run(name, func(t *testing.T) {
			var violation interface{ SQLState() string }

			_, err := db.Pool.Exec(t.Context(), statement)

			if !errors.As(err, &violation) || violation.SQLState() != "23503" {
				t.Fatalf("expected foreign key rejection, got %v", err)
			}
		})
	}
}

func checkEntryProtection(t *testing.T, db *testdb.Database, origin domain.RelationshipID, author domain.UserID) {
	t.Helper()
	ctx := t.Context()
	if _, err := db.Pool.Exec(ctx, `INSERT INTO ledger_entries (id,ledger_id,tutor_id,kind,amount,payment_date,author_id,created_at)
SELECT gen_random_uuid(),id,tutor_id,'payment',100,current_date,$1,now() FROM ledgers WHERE origin_relationship_id=$2`, author, origin); err != nil {
		t.Fatal(err)
	}
	t.Run("reversal on another ledger", func(t *testing.T) {
		const reversal = `INSERT INTO ledger_entries (id,ledger_id,tutor_id,kind,amount,reversed_entry_id,created_at)
SELECT gen_random_uuid(),l.id,e.tutor_id,'reversal',e.amount,e.id,now()
FROM ledger_entries e JOIN ledgers l ON l.tutor_id=e.tutor_id AND l.id<>e.ledger_id LIMIT 1`
		var violation interface{ SQLState() string }

		_, err := db.Pool.Exec(t.Context(), reversal)

		if !errors.As(err, &violation) || violation.SQLState() != "23503" {
			t.Fatalf("expected same-ledger rejection, got %v", err)
		}
	})
	for name, statement := range map[string]string{
		"amount":             "UPDATE ledger_entries SET amount=200",
		"author replacement": "UPDATE ledger_entries SET author_id=tutor_id",
		"author and amount":  "UPDATE ledger_entries SET author_id=NULL, amount=200",
		"deletion":           "DELETE FROM ledger_entries",
		"truncate":           "TRUNCATE ledger_entries CASCADE",
	} {
		t.Run(name, func(t *testing.T) {
			var violation interface{ SQLState() string }

			_, err := db.Pool.Exec(t.Context(), statement)

			if !errors.As(err, &violation) || violation.SQLState() != "23514" {
				t.Fatalf("expected append-only rejection, got %v", err)
			}
		})
	}
	t.Run("author deletion", func(t *testing.T) {
		var retained bool

		_, err := db.Pool.Exec(t.Context(), "DELETE FROM users WHERE id=$1", author)

		if err != nil {
			t.Fatal(err)
		}
		if err := db.Pool.QueryRow(t.Context(), "SELECT amount=100 AND author_id IS NULL FROM ledger_entries").Scan(&retained); err != nil || !retained {
			t.Fatalf("entry retained without author %t: %v", retained, err)
		}
	})
	t.Run("purge is local to transaction", func(t *testing.T) {
		conn, err := db.Pool.Acquire(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		defer conn.Release()
		const purge = "BEGIN; SET LOCAL ovc.finance_purge='tutor'; DELETE FROM ledger_entries; ROLLBACK;"
		var violation interface{ SQLState() string }
		if _, err := conn.Exec(t.Context(), purge); err != nil {
			t.Fatal(err)
		}

		_, err = conn.Exec(t.Context(), "DELETE FROM ledger_entries")

		if !errors.As(err, &violation) || violation.SQLState() != "23514" {
			t.Fatalf("purge permission survived rollback: %v", err)
		}
	})
}
