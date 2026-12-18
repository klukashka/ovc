package tutoring_test

import (
	"context"
	"crypto/rand"
	"errors"
	"log/slog"
	"testing"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/tutoring"
)

func TestTutorPurgeClearsFinanceInWholeLedgers(t *testing.T) {
	t.Parallel()
	f := newCardFixture(t, subMicrosecond)
	ctx := context.Background()
	service := tutoring.New(tutoring.Dependencies{Store: f.store, Random: rand.Reader, Logger: slog.New(slog.DiscardHandler), PurgeBatchRows: 1})
	cards := [3]domain.RelationshipID{{1}, {2}, {3}}
	finance := f.store.Repositories().Finance
	for _, card := range cards {
		_, err := f.database.Pool.Exec(ctx, `INSERT INTO relationships(id,tutor_id,state,display_name,created_at,updated_at)
 VALUES ($1,$2,'invited','Card',$3,$3)`, card, f.tutor, subMicrosecond)
		if err != nil {
			t.Fatal(err)
		}
		if err := finance.EnsureSettings(ctx, f.tutor, card); err != nil {
			t.Fatal(err)
		}
		if err := finance.OpenPrivate(ctx, f.tutor, card, subMicrosecond, rand.Reader); err != nil {
			t.Fatal(err)
		}
	}
	for i, card := range cards[:2] {
		if _, err := f.database.Pool.Exec(ctx, `UPDATE relationships SET state='discarded',discard_reason='removed',discarded_at=$2 WHERE id=$1`, card, subMicrosecond); err != nil {
			t.Fatal(err)
		}
		if err := f.store.WithTx(ctx, func(repos repositories.Repositories) error {
			_, err := repos.Finance.HandOver(ctx, f.tutor, card, cards[i+1], nil, false)
			return err
		}); err != nil {
			t.Fatal(err)
		}
	}
	current := cards[2]
	if _, err := f.database.Pool.Exec(ctx, `WITH created AS (
 INSERT INTO lessons(id,tutor_id,relationship_id,title,starts_at,duration_minutes,status,timezone,created_at,updated_at)
 VALUES (gen_random_uuid(),$1,$2,'Lesson',$3,60,'scheduled','UTC',$3,$3) RETURNING id,tutor_id,relationship_id
 ) INSERT INTO lesson_attendance(lesson_id,tutor_id,relationship_id,tutor_only_at_freeze)
 SELECT id,tutor_id,relationship_id,true FROM created`, f.tutor, current, subMicrosecond); err != nil {
		t.Fatal(err)
	}
	empty, err := finance.LedgerBalances(ctx, f.tutor, current)
	if err != nil || len(empty) != 3 {
		t.Fatalf("ledgers %v: %v", empty, err)
	}
	if _, err := f.database.Pool.Exec(ctx, `INSERT INTO ledger_entries(id,tutor_id,ledger_id,kind,amount,payment_date,reversed_entry_id,transfer_id,direction,note,created_at)
 VALUES ($1,$2,$3,'payment',500,CURRENT_DATE,NULL,NULL,NULL,NULL,$4),
 (gen_random_uuid(),$2,$3,'reversal',500,NULL,$1,NULL,NULL,NULL,$4),
 (gen_random_uuid(),$2,$3,'transfer_out',120,NULL,NULL,$5,NULL,NULL,$4),
 (gen_random_uuid(),$2,$6,'transfer_in',120,NULL,NULL,$5,NULL,NULL,$4),
 (gen_random_uuid(),$2,$6,'correction',10,NULL,NULL,NULL,'down','Correction',$4)`,
		domain.LedgerEntryID{1}, f.tutor, empty[0].ID, subMicrosecond, domain.LedgerEntryID{2}, empty[1].ID); err != nil {
		t.Fatal(err)
	}

	balances, err := finance.LedgerBalances(ctx, f.tutor, current)
	if err != nil {
		t.Fatal(err)
	}
	foreign, err := finance.LedgerBalances(ctx, domain.UserID{9}, current)
	if err != nil {
		t.Fatal(err)
	}
	var batches []int64
	for range 30 {
		var n int64
		err := f.store.WithTx(ctx, func(repos repositories.Repositories) error {
			var err error
			n, err = service.PurgeTutorBatch(ctx, repos, f.tutor, subMicrosecond)
			return err
		})
		if err != nil {
			t.Fatal(err)
		}
		batches = append(batches, n)
		if n == 0 {
			break
		}
	}
	var remaining int
	err = f.database.Pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM ledger_entries WHERE tutor_id=$1)
 + (SELECT count(*) FROM lesson_attendance WHERE tutor_id=$1)
 + (SELECT count(*) FROM ledgers WHERE tutor_id=$1)
 + (SELECT count(*) FROM relationship_finance WHERE tutor_id=$1)
 + (SELECT count(*) FROM relationships WHERE tutor_id=$1)`, f.tutor).Scan(&remaining)

	if err != nil {
		t.Fatal(err)
	}
	if len(balances) != 3 || balances[0].Balance != -120 || balances[1].Balance != 110 || balances[2].Balance != 0 || len(foreign) != 0 {
		t.Fatalf("balances %v, foreign %v", balances, foreign)
	}
	if remaining != 0 || len(batches) < 3 || batches[0] != 2 || batches[1]+batches[2] != 5 || batches[len(batches)-1] != 0 {
		t.Fatalf("remaining %d after %v", remaining, batches)
	}
}

func TestFinanceHandOverRejectsALiveSource(t *testing.T) {
	t.Parallel()
	f := newCardFixture(t, subMicrosecond)
	ctx := t.Context()
	from, to := domain.RelationshipID{1}, domain.RelationshipID{2}
	for _, id := range []domain.RelationshipID{from, to} {
		if _, err := f.database.Pool.Exec(ctx, `INSERT INTO relationships(id,tutor_id,state,display_name,created_at,updated_at)
 VALUES ($1,$2,'invited','Card',$3,$3)`, id, f.tutor, subMicrosecond); err != nil {
			t.Fatal(err)
		}
		if err := f.store.Repositories().Finance.EnsureSettings(ctx, f.tutor, id); err != nil {
			t.Fatal(err)
		}
	}

	err := f.store.WithTx(ctx, func(repos repositories.Repositories) error {
		_, err := repos.Finance.HandOver(ctx, f.tutor, from, to, nil, false)
		return err
	})

	if !errors.Is(err, repositories.ErrNotFound) {
		t.Fatalf("live source hand-over: %v", err)
	}
}
