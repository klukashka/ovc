package api_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
)

func TestRejectedMarkCleanupDrainsBatchesAndKeepsTheThirtyDayBoundary(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.activeStudentInAGroup(t)
	_, err := h.database.Pool.Exec(t.Context(), `
		INSERT INTO payment_marks (id,tutor_id,relationship_id,student_id,paid_on,amount,note,state,reject_reason,created_at,decided_at)
		SELECT ('f1000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid, $1::uuid, $2::uuid, $3::uuid,
		       DATE '2026-01-01', 9281754, 'Sensitive mark text', 'rejected', 'Sensitive rejection',
		       $4::timestamptz - interval '32 days',
		       $4::timestamptz - CASE WHEN n <= 501 THEN interval '31 days' WHEN n = 502 THEN interval '30 days' ELSE interval '29 days' END
		FROM generate_series(1,503) AS n`, p.tutor, p.card.ID, p.student, h.now(t))
	if err != nil {
		t.Fatal(err)
	}
	start := len(h.logs.String())

	h.tick(t)

	if h.countRows(t, "SELECT count(*) FROM payment_marks WHERE tutor_id=$1::uuid", p.tutor.String()) != 2 ||
		h.countRows(t, `SELECT count(*) FROM payment_marks WHERE tutor_id=$1::uuid
			AND id IN ('f1000000-0000-4000-8000-000000000502', 'f1000000-0000-4000-8000-000000000503')`, p.tutor.String()) != 2 ||
		h.countLogs(`"msg":"job.run"`, `"job":"finance.rejected_marks_cleanup"`, `"batch_size":501`, `"result":"ok"`) != 1 ||
		h.countLogs(`"msg":"finance.marks_cleaned"`, `"count":500`) != 1 {
		t.Fatal("expected exactly the 501 older marks removed in one tick")
	}
	for _, secret := range []string{"9281754", "Sensitive mark text", "Sensitive rejection"} {
		if strings.Contains(h.logs.String()[start:], secret) {
			t.Fatal("cleanup logged private payment mark data")
		}
	}
}

func TestRejectedMarkCleanupSignalsOnlyCurrentReaders(t *testing.T) {
	t.Parallel()
	for _, state := range []domain.RelationshipState{domain.RelationshipActive, domain.RelationshipEnded} {
		t.Run(string(state), func(t *testing.T) {
			h := newFlowHarness(t)
			p := h.activeStudentInAGroup(t)
			mark := h.pendingPaymentMark(t, p, "mark")
			h.mustAnswer(t, paymentMarkDecision(mark.ID, "reject").send(t, h, p.tutorToken, "reject"), http.StatusOK)
			readers := []domain.UserID{p.tutor}
			if state == domain.RelationshipEnded {
				h.mustAnswer(t, h.endAsTutor(t, p.tutorToken, p.card.ID), http.StatusOK)
			} else {
				readers = append(readers, p.student)
			}
			frames := h.recordFrames(t)

			h.tickAt(t, h.now(t).Add(31*24*time.Hour))

			checkPaymentMarkFrames(t, frames.settle(t, h), mark.ID, readers...)
		})
	}
}

func TestStudentDeletionTutorsIncludesAMarkWithoutALinkedAccount(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	student, _ := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 2, studentEmail)
	card := h.newCard(t, token, cardName, "")
	_, err := h.database.Pool.Exec(t.Context(), `
		INSERT INTO payment_marks (id,tutor_id,relationship_id,student_id,paid_on,amount,created_at)
		VALUES ('f1000000-0000-4000-8000-000000000001', $1::uuid, $2::uuid, $3::uuid, DATE '2026-01-01', 100, $4)`,
		tutor, card.ID, student, h.now(t))
	if err != nil {
		t.Fatal(err)
	}

	tutors, err := h.store.Repositories().Channels.StudentDeletionTutors(t.Context(), student)

	if err != nil || !slices.Equal(tutors, []domain.UserID{tutor}) {
		t.Fatalf("missing tutor of student's mark: %v, %v", tutors, err)
	}
}

func (h *authHarness) marksForPurge(t *testing.T, p endingParties) schemas.PaymentMark {
	t.Helper()
	h.pendingPaymentMark(t, p, "pending")
	rejected := h.pendingPaymentMark(t, p, "rejected")
	h.mustAnswer(t, paymentMarkDecision(rejected.ID, "reject").send(t, h, p.tutorToken, "reject"), http.StatusOK)
	paid := h.pendingPaymentMark(t, p, "paid")
	h.mustAnswer(t, paymentMarkDecision(paid.ID, "confirm").send(t, h, p.tutorToken, "confirm"), http.StatusOK)
	return paid
}

func TestStudentPurgeDeletesMarksButKeepsTheConfirmedPayment(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.activeStudentInAGroup(t)
	paid := h.marksForPurge(t, p)
	h.mustAnswer(t, h.deleteMe(t, p.studentToken, accountPassword), http.StatusNoContent)

	h.tickAt(t, h.now(t).Add(domain.DeletedAccountRetention))

	if h.countRows(t, "SELECT count(*) FROM payment_marks WHERE student_id=$1::uuid", p.student.String()) != 0 ||
		h.countRows(t, "SELECT count(*) FROM ledger_entries WHERE tutor_id=$1::uuid AND kind='payment' AND author_id IS NULL AND note IS NULL", p.tutor.String()) != 1 {
		t.Fatal("student purge must erase the marks and anonymise the confirmed payment")
	}
	page := decodeInto[schemas.FinanceBalances](t, h.searchBalances(t, h.relogin(t, tutorEmail), "{}"))
	if len(page.Rows) != 1 || page.Rows[0].Label == nil || *page.Rows[0].Label != domain.LabelFormerStudent || page.Rows[0].Balance != paid.Amount {
		t.Fatal("student purge changed the amount or failed to relabel the ledger")
	}
}

func TestTutorPurgeDeletesAllMarkStatesBeforeEntries(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.activeStudentInAGroup(t)
	h.marksForPurge(t, p)
	h.mustAnswer(t, h.deleteMe(t, p.tutorToken, accountPassword), http.StatusNoContent)

	h.tickAt(t, h.now(t).Add(domain.DeletedAccountRetention))

	for _, query := range []string{
		"SELECT count(*) FROM users WHERE id=$1::uuid",
		"SELECT count(*) FROM payment_marks WHERE tutor_id=$1::uuid",
		"SELECT count(*) FROM ledger_entries WHERE tutor_id=$1::uuid",
	} {
		if h.countRows(t, query, p.tutor.String()) != 0 {
			t.Fatalf("tutor purge left rows for %s", query)
		}
	}
}
