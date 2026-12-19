package api_test

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/testdb"
)

const deleteMarkPath = "/api/v1/me/finance/marks/"

func createPaymentMark(tutor string) moneyCall {
	return moneyCall{"/api/v1/me/finance/tutors/" + tutor + "/marks", `{"amount":8673951,"paid_on":"2028-02-29","note":"Private payment details"}`}
}

func paymentMarkDecision(id, action string) moneyCall {
	body := "{}"
	if action == "reject" {
		body = `{"reason":"Private rejection reason"}`
	}
	return moneyCall{financeRoot + "marks/" + id + "/" + action, body}
}

func (h *authHarness) pendingPaymentMark(t *testing.T, p endingParties, key string) schemas.PaymentMark {
	t.Helper()
	return decodeInto[schemas.PaymentMark](t, createPaymentMark(p.tutor.String()).send(t, h, p.studentToken, key))
}

func foreignPaymentMark(action string) denialCase {
	return func(t *testing.T, h *authHarness) (response, response) {
		t.Helper()
		p := h.activeStudentInAGroup(t)
		switch action {
		case "create":
			_, token := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 3, "another@example.org")
			return createPaymentMark(p.tutor.String()).send(t, h, token, moneyKey), createPaymentMark(randomCardID).send(t, h, token, moneyKey)
		case "delete":
			mark := h.pendingPaymentMark(t, p, moneyKey)
			student, token := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 3, "another@example.org")
			h.seedCard(t, p.tutor, sharedStudentCard, domain.RelationshipActive, &student)
			return h.send(t, http.MethodDelete, deleteMarkPath+mark.ID, "", jsonCall(token)), h.send(t, http.MethodDelete, deleteMarkPath+randomCardID, "", jsonCall(token))
		default:
			mark := h.pendingPaymentMark(t, p, moneyKey)
			tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 3, "another@example.org")
			h.shareStudentWith(t, tutor, p.student)
			return paymentMarkDecision(mark.ID, action).send(t, h, token, moneyKey), paymentMarkDecision(randomCardID, action).send(t, h, token, moneyKey)
		}
	}
}

func TestMarkCreateReplayUsesCurrentStateAndScope(t *testing.T) {
	for _, scenario := range []string{"changed", "different tutor", "rejected", "deleted", "ended", "delete ended", "delete decided", "own confirmation", "missing key"} {
		t.Run(scenario, func(t *testing.T) {
			t.Parallel()
			h := newAuthHarness(t)
			p := h.activeStudentInAGroup(t)
			mark := h.pendingPaymentMark(t, p, moneyKey)
			call := createPaymentMark(p.tutor.String())
			method, token, key := http.MethodPost, p.studentToken, moneyKey
			status, refusal := http.StatusNotFound, "not_found"
			switch scenario {
			case "changed", "different tutor":
				if scenario == "changed" {
					call.body = strings.Replace(call.body, "8673951", "100", 1)
				} else {
					other, otherToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 3, "another@example.org")
					h.linkedSignedIn(t, otherToken, p.studentToken, cardName, studentEmail)
					call = createPaymentMark(other.String())
				}
				status, refusal = http.StatusConflict, "idempotency_key_reused"
			case "rejected", "delete decided":
				h.mustAnswer(t, paymentMarkDecision(mark.ID, "reject").send(t, h, p.tutorToken, moneyKey), http.StatusOK)
				if scenario == "delete decided" {
					method, call = http.MethodDelete, moneyCall{deleteMarkPath + mark.ID, ""}
					status, refusal = http.StatusConflict, "not_editable"
				}
			case "deleted":
				h.mustAnswer(t, h.send(t, http.MethodDelete, deleteMarkPath+mark.ID, "", jsonCall(token)), http.StatusNoContent)
			case "ended", "delete ended":
				h.ended(t, p.tutorToken, p.card.ID)
				if scenario == "delete ended" {
					method, call = http.MethodDelete, moneyCall{deleteMarkPath + mark.ID, ""}
				}
			case "own confirmation":
				call = paymentMarkDecision(mark.ID, "confirm")
			case "missing key":
				key, status, refusal = "", http.StatusUnprocessableEntity, "validation_failed"
			}

			result := h.send(t, method, call.path, call.body, attendanceHeaders(token, key))

			if scenario == "rejected" {
				row := decodeInto[schemas.PaymentMark](t, result)
				if row.ID != mark.ID || row.State != domain.PaymentRejected || row.RejectReason == nil || *row.RejectReason != "Private rejection reason" || row.DecidedAt == nil || row.PaymentEntryID != nil || row.Receipt != nil {
					t.Fatal("create replay did not read the current rejection")
				}
			} else {
				assertRefused(t, scenario, result, status, refusal)
			}
		})
	}
}

func TestPaymentMarkDailyLimitAcrossTutorsAndReplay(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	other, otherToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 3, "another@example.org")
	h.linkedSignedIn(t, otherToken, p.studentToken, cardName, studentEmail)
	first := h.pendingPaymentMark(t, p, moneyKey)
	for i := 1; i < 10; i++ {
		tutor := p.tutor
		if i >= 5 {
			tutor = other
		}
		h.mustAnswer(t, createPaymentMark(tutor.String()).send(t, h, p.studentToken, fmt.Sprintf("daily-%d", i)), http.StatusOK)
	}
	h.mustAnswer(t, h.send(t, http.MethodDelete, deleteMarkPath+first.ID, "", jsonCall(p.studentToken)), http.StatusNoContent)
	call := createPaymentMark(p.tutor.String())

	replay := call.send(t, h, p.studentToken, "daily-1")
	eleventh := call.send(t, h, p.studentToken, "daily-10")

	h.mustAnswer(t, replay, http.StatusOK)
	assertRefused(t, "eleventh", eleventh, http.StatusTooManyRequests, "rate_limited")
	if eleventh.headers.Get("Retry-After") == "" || h.slots(t, domain.PurposePaymentMark, p.student, 24*time.Hour) != 10 {
		t.Fatal("wrong payment mark retry window or slot count")
	}
}

func TestPaymentMarkBounds(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	for _, amount := range []int64{99, 100, 10000000, 10000001} {
		call := createPaymentMark(p.tutor.String())
		call.body = strings.Replace(call.body, "8673951", fmt.Sprint(amount), 1)

		result := call.send(t, h, p.studentToken, fmt.Sprintf("amount-%d", amount))

		if amount == 99 || amount == 10000001 {
			assertRefused(t, "bounds", result, http.StatusUnprocessableEntity, "validation_failed")
		} else {
			row := decodeInto[schemas.PaymentMark](t, result)
			if row.Amount != amount || row.State != domain.PaymentPending || row.PaidOn != "2028-02-29" || row.Note == nil || *row.Note != "Private payment details" || row.Receipt != nil {
				t.Fatal("wrong pending mark")
			}
		}
	}
}

func TestPaymentMarkPendingLimitSerializesFifthMark(t *testing.T) {
	t.Parallel()
	h := newFlowHarnessForLockContention(t)
	p := h.activeStudentInAGroup(t)
	for i := range 4 {
		h.pendingPaymentMark(t, p, fmt.Sprintf("pending-%d", i))
	}
	hold := h.database.HoldRow(t, "SELECT "+testdb.LockedRowPosition+" FROM relationship_finance WHERE relationship_id=$1::uuid FOR UPDATE", p.card.ID)
	call := createPaymentMark(p.tutor.String())

	first := call.start(h, p.studentToken, "fifth")
	writer := h.database.AwaitDirectWaitersOn(t, hold.Row, 1)[0]
	second := call.start(h, p.studentToken, "sixth")
	h.database.AwaitTransactionWaitersOf(t, writer, 1)
	hold.Release(t)
	a, b := awaitAnswer(t, first), awaitAnswer(t, second)

	h.mustAnswer(t, a, http.StatusOK)
	assertRefused(t, "sixth", b, http.StatusConflict, "too_many_pending")
	if h.countRows(t, "SELECT count(*) FROM payment_marks WHERE relationship_id=$1::uuid AND state='pending'", p.card.ID) != 5 || h.slots(t, domain.PurposePaymentMark, p.student, 24*time.Hour) != 5 {
		t.Fatal("wrong pending mark or slot count")
	}
}

func TestPaymentMarkConfirmationsSerialize(t *testing.T) {
	for _, key := range []string{moneyKey, "another-key"} {
		t.Run(key, func(t *testing.T) {
			t.Parallel()
			h := newFlowHarnessForLockContention(t)
			p := h.activeStudentInAGroup(t)
			mark := h.pendingPaymentMark(t, p, moneyKey)
			call := paymentMarkDecision(mark.ID, "confirm")
			hold := h.database.HoldRow(t, "SELECT "+testdb.LockedRowPosition+" FROM payment_marks WHERE id=$1::uuid FOR UPDATE", mark.ID)

			first := call.start(h, p.tutorToken, moneyKey)
			writer := h.database.AwaitDirectWaitersOn(t, hold.Row, 1)[0]
			second := call.start(h, p.tutorToken, key)
			h.database.AwaitTransactionWaitersOf(t, writer, 1)
			hold.Release(t)
			a, b := awaitAnswer(t, first), awaitAnswer(t, second)

			row := decodeInto[schemas.PaymentMark](t, a)
			if row.State != domain.PaymentConfirmed || row.PaymentEntryID == nil || row.DecidedAt == nil || row.Receipt != nil {
				t.Fatal("missing confirmed payment")
			}
			if key == moneyKey {
				h.mustAnswer(t, b, http.StatusOK)
				if a.body != b.body {
					t.Fatal("confirmation replay changed the result")
				}
			} else {
				assertRefused(t, "double confirmation", b, http.StatusConflict, "not_editable")
			}
			if h.countRows(t, "SELECT count(*) FROM ledger_entries WHERE tutor_id=$1::uuid", p.tutor.String()) != 1 || h.countRows(t, `SELECT count(*) FROM ledger_entries e
JOIN payment_marks m ON m.payment_entry_id=e.id JOIN ledgers l ON l.id=e.ledger_id
WHERE e.id=$1::uuid AND e.author_id=m.student_id AND e.kind='payment' AND e.payment_date=m.paid_on
AND e.amount=m.amount AND e.note IS NULL AND l.kind='shared' AND l.attached_relationship_id=m.relationship_id`, *row.PaymentEntryID) != 1 {
				t.Fatal("confirmation did not post exactly one matching shared payment")
			}
		})
	}
}

func TestPaymentMarkDeleteRacesConfirmation(t *testing.T) {
	t.Parallel()
	h := newFlowHarnessForLockContention(t)
	p := h.activeStudentInAGroup(t)
	mark := h.pendingPaymentMark(t, p, moneyKey)
	hold := h.database.HoldRow(t, "SELECT "+testdb.LockedRowPosition+" FROM payment_marks WHERE id=$1::uuid FOR UPDATE", mark.ID)

	remove := h.sendInBackground(http.MethodDelete, deleteMarkPath+mark.ID, "", jsonCall(p.studentToken))
	confirm := paymentMarkDecision(mark.ID, "confirm").start(h, p.tutorToken, moneyKey)
	h.database.AwaitDirectWaitersOn(t, hold.Row, 2)
	hold.Release(t)
	a, b := awaitAnswer(t, remove), awaitAnswer(t, confirm)

	var payments int64
	if a.status == http.StatusNoContent {
		assertRefused(t, "deleted", b, http.StatusNotFound, "not_found")
	} else {
		assertRefused(t, "confirmed", a, http.StatusConflict, "not_editable")
		h.mustAnswer(t, b, http.StatusOK)
		payments = 1
	}
	if h.countRows(t, "SELECT count(*) FROM payment_marks WHERE id=$1::uuid", mark.ID) != payments || h.countRows(t, "SELECT count(*) FROM ledger_entries WHERE tutor_id=$1::uuid", p.tutor.String()) != payments {
		t.Fatal("delete and confirmation did not have a single winner")
	}
}

func TestPaymentMarkStudentSessionRecheckedUnderLock(t *testing.T) {
	for _, method := range []string{http.MethodPost, http.MethodDelete} {
		t.Run(method, func(t *testing.T) {
			t.Parallel()
			h := newFlowHarnessForLockContention(t)
			p := h.activeStudentInAGroup(t)
			call := createPaymentMark(p.tutor.String())
			var expected int64
			if method == http.MethodDelete {
				mark := h.pendingPaymentMark(t, p, moneyKey)
				call = moneyCall{deleteMarkPath + mark.ID, ""}
				expected = 1
			}
			hold := h.database.HoldRow(t, "SELECT "+testdb.LockedRowPosition+" FROM users WHERE id=$1::uuid FOR NO KEY UPDATE", p.student.String())

			pending := h.sendInBackground(method, call.path, call.body, attendanceHeaders(p.studentToken, moneyKey))
			h.database.AwaitDirectWaitersOn(t, hold.Row, 1)
			if err := revokeSession(h, p.student, p.studentToken); err != nil {
				t.Fatal(err)
			}
			hold.Release(t)
			result := awaitAnswer(t, pending)

			assertRefused(t, "revoked session", result, http.StatusUnauthorized, "unauthenticated")
			if h.countRows(t, "SELECT count(*) FROM payment_marks WHERE student_id=$1::uuid", p.student.String()) != expected || h.slots(t, domain.PurposePaymentMark, p.student, 24*time.Hour) != expected {
				t.Fatal("revoked session changed marks or slots")
			}
		})
	}
}

func TestPaymentMarkDiagnostics(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	start := len(h.logs.String())

	rejected := h.pendingPaymentMark(t, p, moneyKey)
	result := paymentMarkDecision(rejected.ID, "reject").send(t, h, p.tutorToken, moneyKey)
	removed := h.pendingPaymentMark(t, p, "to-delete")
	deleted := h.send(t, http.MethodDelete, deleteMarkPath+removed.ID, "", jsonCall(p.studentToken))

	h.mustAnswer(t, result, http.StatusOK)
	h.mustAnswer(t, deleted, http.StatusNoContent)
	logs := h.logs.String()[start:]
	for _, event := range []string{"finance.mark_created", "finance.mark_decided", "finance.mark_deleted"} {
		if !strings.Contains(logs, event) {
			t.Fatalf("missing %s", event)
		}
	}
	for _, value := range []string{moneyKey, "Private payment details", "Private rejection reason", "8673951", "2028-02-29"} {
		if strings.Contains(logs, value) {
			t.Fatal("payment mark diagnostics exposed request data")
		}
	}
}
