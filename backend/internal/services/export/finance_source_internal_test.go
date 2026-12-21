package export

import (
	"context"
	"testing"
	"time"

	"ovc/backend/internal/adapters/clock"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/testdb"
)

func financeSourceFixture(t *testing.T) (tutorSource, time.Time) {
	t.Helper()
	db := testdb.New(t)
	ctx := context.Background()
	now := time.Date(2026, 10, 10, 12, 0, 0, 0, time.UTC)
	tutor, student := domain.UserID{1}, domain.UserID{2}
	card, ledger, lesson, payment := domain.RelationshipID{3}, domain.LedgerID{4}, domain.LessonID{5}, domain.LedgerEntryID{6}
	for _, account := range []struct {
		id      domain.UserID
		role    domain.Role
		deleted time.Time
	}{
		{tutor, domain.RoleTutor, now.Add(-time.Hour)}, {student, domain.RoleStudent, now},
	} {
		if _, err := db.Pool.Exec(ctx, `INSERT INTO users(id,role,state,email,email_verified_at,password_hash,name,language,timezone,theme,consent_version,consent_at,unverified_since,created_at,updated_at,deleted_at)
 VALUES($1,$2,'deleted',$3,$4,'$argon2id$fixture','Example','en','UTC','system','1',$4,$4,$4,$4,$5)`, account.id, account.role, string(account.role)+"@example.org", now.Add(-24*time.Hour), account.deleted); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.Pool.Exec(ctx, `INSERT INTO tutor_profiles(user_id,code,file_quota_bytes,recording_quota_bytes,created_at,updated_at) VALUES($1,'ABCDEFGH',0,0,$2,$2)`, tutor, now); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Pool.Exec(ctx, `INSERT INTO relationships(id,tutor_id,student_id,state,display_name,colour,linked_at,created_at,updated_at,ended_at,ended_by)
 VALUES($1,$2,$3,'ended','Card','clay',$4,$4,$4,$4,'deletion')`, card, tutor, student, now); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Pool.Exec(ctx, `INSERT INTO ledgers(id,tutor_id,kind,origin_relationship_id,attached_relationship_id,opened_at) VALUES($1,$2,'shared',$3,$3,$4)`, ledger, tutor, card, now); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Pool.Exec(ctx, `INSERT INTO lessons(id,tutor_id,relationship_id,title,starts_at,duration_minutes,status,timezone,created_at,updated_at)
 VALUES($1,$2,$3,'Example',$4,60,'scheduled','UTC',$4,$4)`, lesson, tutor, card, now); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Pool.Exec(ctx, `INSERT INTO ledger_entries(id,ledger_id,tutor_id,kind,amount,lesson_id,participant_relationship_id,created_at)
 VALUES(gen_random_uuid(),$1,$2,'charge',500,$3,$4,$5)`, ledger, tutor, lesson, card, now); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Pool.Exec(ctx, `INSERT INTO ledger_entries(id,ledger_id,tutor_id,kind,amount,payment_date,created_at)
 VALUES($1,$2,$3,'payment',500,'2026-10-10',$4)`, payment, ledger, tutor, now); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Pool.Exec(ctx, `INSERT INTO payment_marks(id,tutor_id,relationship_id,student_id,paid_on,amount,state,created_at,decided_at,payment_entry_id)
 VALUES(gen_random_uuid(),$1,$2,$3,'2026-10-10',500,'confirmed',$4,$4,$5)`, tutor, card, student, now, payment); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Pool.Exec(ctx, `INSERT INTO ledger_entries(id,ledger_id,tutor_id,kind,amount,direction,note,author_id,created_at)
 VALUES(gen_random_uuid(),$1,$2,'correction',200,'up','Example',$2,$3)`, ledger, tutor, now); err != nil {
		t.Fatal(err)
	}
	service := &Service{deps: Dependencies{Wall: func() time.Time { return now }, Timing: Timing{Budget: time.Minute}}}
	reader := pageReader{store: repositories.NewStore(db.Pool), clock: clock.System{}, sink: &partSink{service: service, ctx: ctx, started: now, lastProgress: now}, recorder: &purgeDueRecorder{}}
	return tutorSource{reader: reader, tutor: tutor, pageSize: 10}, now.Add(domain.DeletedAccountRetention)
}

func TestFinanceSourceRecordsStudentsAndEntryAuthorsForExpiry(t *testing.T) {
	t.Parallel()
	source, due := financeSourceFixture(t)
	ctx := context.Background()
	marks, entries := source, source
	marks.reader.recorder = &purgeDueRecorder{}
	entries.reader.recorder = &purgeDueRecorder{}

	ledgerErr := source.financeLedgers(ctx, func(schemas.TutorExportFinanceLedger) error { return nil })
	markErr := marks.financeMarks(ctx, func(schemas.TutorExportPaymentMark) error { return nil })
	entryErr := entries.financeEntries(ctx, func(schemas.TutorExportFinanceEntry) error { return nil })

	for _, part := range []struct {
		name string
		err  error
		got  *time.Time
		want time.Time
	}{
		{"ledgers", ledgerErr, source.reader.recorder.earliest, due},
		{"marks", markErr, marks.reader.recorder.earliest, due},
		{"entries", entryErr, entries.reader.recorder.earliest, due.Add(-time.Hour)},
	} {
		if part.err != nil || part.got == nil || !part.got.Equal(part.want) {
			t.Errorf("%s expiry %v, want %v, error %v", part.name, part.got, part.want, part.err)
		}
	}
}
