package api_test

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
)

const moneyKey = "sensitive-money-key!~"
const moneyAmount = 57283619

type moneyCall struct {
	path, body string
}

func (c moneyCall) send(t *testing.T, h *authHarness, token, key string) response {
	t.Helper()
	return h.send(t, http.MethodPost, c.path, c.body, attendanceHeaders(token, key))
}

func (c moneyCall) start(h *authHarness, token, key string) <-chan pendingAnswer {
	return h.sendInBackground(http.MethodPost, c.path, c.body, attendanceHeaders(token, key))
}

func moneyEntries(t *testing.T, r response, n int) []schemas.LedgerEntry {
	t.Helper()
	entries := decodeInto[schemas.MoneyResult](t, r).Entries
	if len(entries) != n {
		t.Fatalf("expected %d entries, got %s", n, r.body)
	}
	return entries
}

func (c moneyCall) post(t *testing.T, h *authHarness, token, key string) schemas.LedgerEntry {
	t.Helper()
	return moneyEntries(t, c.send(t, h, token, key), 1)[0]
}

func moneyDestination(shared, recipient, private string) string {
	if private == "shared" {
		return fmt.Sprintf(`{"kind":"shared","ledger_id":%q,"shared_ledger_id":%q,"recipient_account_id":%q,"student_access":true}`, shared, shared, recipient)
	}
	choice := `"own_private":true`
	if private != "" {
		choice = fmt.Sprintf(`"ledger_id":%q`, private)
	}
	expected := "null"
	if shared != "" {
		expected = fmt.Sprintf("%q", shared)
	}
	return fmt.Sprintf(`{"kind":"tutor_only",%s,"shared_ledger_id":%s,"recipient_account_id":null,"student_access":%t}`, choice, expected, shared != "")
}

func manualMoney(card, route, destination string) moneyCall {
	fields := `"payment_date":"2028-02-29"`
	if route == "corrections" {
		fields = `"direction":"down","note_visible":false`
	}
	return moneyCall{financeRoot + "students/" + card + "/" + route, fmt.Sprintf(`{"destination":%s,"amount":%d,"note":"Confidential ledger note",%s}`, destination, moneyAmount, fields)}
}

func manualFine(lesson, card string) moneyCall {
	return moneyCall{financeRoot + "lessons/" + lesson + "/fines", fmt.Sprintf(`{"participant_relationship_id":%q,"reason":"illness","amount":23186745,"note":"Private fine note"}`, card)}
}

func reverseMoney(id string) moneyCall {
	return moneyCall{financeRoot + "entries/" + id + "/reverse", "{}"}
}

func carryMoney(card, private, shared, recipient string, balance int64) moneyCall {
	return moneyCall{financeRoot + "students/" + card + "/carry-overs", fmt.Sprintf(`{"source_ledger_id":%q,"shared_ledger_id":%q,"recipient_account_id":%q,"expected_balance":%d}`, private, shared, recipient, balance)}
}

func undoMoney(id, shared, recipient string, balance int64) moneyCall {
	return moneyCall{financeRoot + "carry-overs/" + id + "/undo", fmt.Sprintf(`{"shared_ledger_id":%q,"recipient_account_id":%q,"expected_balance":%d}`, shared, recipient, balance)}
}

func (h *authHarness) moneyCard(t *testing.T, token, card string) schemas.FinanceCard {
	t.Helper()
	return decodeInto[schemas.FinanceCard](t, h.send(t, http.MethodGet, financeRoot+"students/"+card, "", jsonCall(token)))
}

func checkMoneyBalances(t *testing.T, card schemas.FinanceCard, shared, private int64) {
	t.Helper()
	if card.Balance != shared+private || len(card.Ledgers) != 2 {
		t.Fatalf("wrong card total or ledger count: %+v", card)
	}
	for _, l := range card.Ledgers {
		if l.Kind == domain.LedgerShared && l.Balance != shared || l.Kind == domain.LedgerTutorOnly && l.Balance != private {
			t.Fatalf("wrong ledger balance: %+v", l)
		}
	}
}

func checkTransfer(t *testing.T, legs []schemas.LedgerEntry, from, to, original string, amount int64) string {
	t.Helper()
	a, b := legs[0], legs[1]
	if a.Kind == "transfer_in" {
		a, b = b, a
	}
	if a.Kind != "transfer_out" || b.Kind != "transfer_in" || a.Amount != amount || b.Amount != amount || a.LedgerID != from || b.LedgerID != to ||
		a.TransferID == nil || b.TransferID == nil || *a.TransferID != *b.TransferID || b.UndoesTransferID != nil ||
		(original == "" && a.UndoesTransferID != nil) || (original != "" && (a.UndoesTransferID == nil || *a.UndoesTransferID != original || *a.TransferID == original)) {
		t.Fatalf("invalid transfer legs: %+v", legs)
	}
	return *a.TransferID
}

func TestMoneyBalancesIncludeEveryKindAndUndoPreservesTheTotal(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.at(t, firstLessonStart.Add(-time.Minute))
	p := h.activeStudentInAGroup(t)
	token, card, student := p.tutorToken, p.card.ID, p.student.String()
	shared := h.ledgerOfOrigin(t, card, domain.LedgerShared)
	h.setChargePrice(t, card)
	lesson := h.endedChargeLesson(t, token, card)
	h.tick(t)
	cancelled := h.scheduled(t, token, oneOffFor(card, "2030-03-12", "18:00")).Lessons[0]
	h.cancelledThis(t, token, cancelled)
	destination := moneyDestination(shared, student, "shared")
	payment := manualMoney(card, "payments", destination).post(t, h, token, "payment")
	fine := manualFine(cancelled.ID, card).post(t, h, token, "fine")
	correction := manualMoney(card, "corrections", moneyDestination(shared, "", "")).post(t, h, token, "debt")
	reversal := reverseMoney(fine.ID).post(t, h, token, "reverse")
	before := h.moneyCard(t, token, card)
	carry := carryMoney(card, correction.LedgerID, shared, student, -moneyAmount)
	pair := moneyEntries(t, carry.send(t, h, token, "carry"), 2)
	moved := h.moneyCard(t, token, card)
	transfer := checkTransfer(t, pair, shared, correction.LedgerID, "", moneyAmount)
	current := moved.Balance

	undo := moneyEntries(t, undoMoney(transfer, shared, student, current).send(t, h, token, "undo"), 2)

	h.checkCharges(t, lesson, card, card, domain.LedgerShared, 1, 0)
	if payment.PaymentDate == nil || *payment.PaymentDate != "2028-02-29" || payment.AuthorID == nil || *payment.AuthorID != p.tutor.String() || payment.NoteVisible || payment.Kind != "payment" ||
		fine.Kind != "fine" || fine.LedgerID != shared || fine.NoteVisible || fine.Reason == nil || *fine.Reason != "illness" || fine.ParticipantRelationshipID == nil || *fine.ParticipantRelationshipID != card ||
		reversal.Kind != "reversal" || reversal.ReversedEntryID == nil || *reversal.ReversedEntryID != fine.ID || reversal.Amount != fine.Amount || correction.Kind != "correction" {
		t.Fatal("wrong payment, fine, correction or reversal")
	}
	checkTransfer(t, undo, correction.LedgerID, shared, transfer, moneyAmount)
	checkMoneyBalances(t, before, moneyAmount-35000, -moneyAmount)
	checkMoneyBalances(t, moved, -35000, 0)
	checkMoneyBalances(t, h.moneyCard(t, token, card), moneyAmount-35000, -moneyAmount)
}

func TestFineKeepsTheCancellationPrivateAfterActivation(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	token, card, lesson := h.invitedLesson(t)
	h.mustAnswer(t, h.cancelCall(t, token, lesson, "this", 1), http.StatusOK)
	_, student := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 2, studentEmail)
	acceptedTutor(t, h.acceptSignedIn(t, student, linkToken(t, card.Invitation)))
	call := manualFine(lesson, card.ID)
	first := call.post(t, h, token, moneyKey)

	replay := call.post(t, h, token, moneyKey)

	if replay.ID != first.ID || first.Kind != "fine" || first.LedgerID != h.ledgerOfOrigin(t, card.ID, domain.LedgerTutorOnly) ||
		h.countRows(t, "SELECT count(*) FROM ledger_entries WHERE lesson_id=$1::uuid AND kind='fine'", lesson) != 1 {
		t.Fatal("the replay duplicated or exposed a private fine")
	}
}

func TestFineCreatesTheMissingPrivateLedgerOnTheSuccessor(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	m := h.prepareLessonMerge(t, domain.RelationshipActive)
	lesson := h.lessonAt(t, m.tutorToken, m.source, firstLessonDate, firstLessonLocal)
	h.cancelLesson(t, lesson)
	h.exec(t, "DELETE FROM ledgers WHERE origin_relationship_id=$1::uuid", m.source)
	acceptedTutor(t, h.acceptSignedIn(t, m.studentToken, m.link))

	fine := manualFine(lesson, m.source).post(t, h, m.tutorToken, moneyKey)

	var origin, attached, kind string
	err := h.database.Pool.QueryRow(t.Context(), "SELECT origin_relationship_id::text,attached_relationship_id::text,kind FROM ledgers WHERE id=$1::uuid", fine.LedgerID).Scan(&origin, &attached, &kind)
	if err != nil || origin != m.source || attached != m.kept || kind != "tutor_only" {
		t.Fatalf("wrong fine destination %s %s %s: %v", origin, attached, kind, err)
	}
}

func TestFineAfterWithdrawalAndAfterStudentPurge(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.activeStudentInAGroup(t)
	card := h.newCard(t, p.tutorToken, cardName, "")
	withdrawn := h.lessonAt(t, p.tutorToken, card.ID, firstLessonDate, firstLessonLocal)
	h.mustAnswer(t, h.cardCall(t, p.tutorToken, http.MethodDelete, card.ID, "", ""), http.StatusNoContent)
	lesson := h.scheduled(t, p.tutorToken, groupLessonFor(p.group.ID, "2030-03-12", "17:00")).Lessons[0]
	h.cancelledThis(t, p.tutorToken, lesson)
	h.mustAnswer(t, h.deleteMe(t, p.studentToken, accountPassword), http.StatusNoContent)
	h.tickAt(t, h.now(t).Add(domain.DeletedAccountRetention))
	token := h.relogin(t, tutorEmail)

	private := manualFine(withdrawn, card.ID).post(t, h, token, "withdrawn")
	shared := manualFine(lesson.ID, p.card.ID).post(t, h, token, "purged")
	reversed := reverseMoney(shared.ID).post(t, h, token, "after-purge")

	if reversed.LedgerID != shared.LedgerID || reversed.ReversedEntryID == nil || *reversed.ReversedEntryID != shared.ID || h.userExists(t, studentEmail) || private.LedgerID != h.ledgerOfOrigin(t, card.ID, domain.LedgerTutorOnly) || shared.LedgerID != h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared) {
		t.Fatal("lost cancellation routing after withdrawal or purge")
	}
}

func TestFineRequiresCancellationAndAFrozenGroupParticipant(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	other := h.newCard(t, p.tutorToken, cardName, "")
	lesson := h.scheduled(t, p.tutorToken, groupLessonFor(p.group.ID, firstLessonDate, firstLessonLocal)).Lessons[0]
	scheduled := h.lessonAt(t, p.tutorToken, p.card.ID, "2030-03-12", "18:00")
	h.cancelledThis(t, p.tutorToken, lesson)
	deleted := h.lessonAt(t, p.tutorToken, p.card.ID, "2030-03-13", "18:00")
	h.exec(t, "UPDATE lessons SET status='cancelled',cancel_cause='tutor_deleted',cancelled_at=now() WHERE id=$1::uuid", deleted)

	missing := manualFine(lesson.ID, other.ID).send(t, h, p.tutorToken, moneyKey)
	held := manualFine(scheduled, p.card.ID).send(t, h, p.tutorToken, moneyKey)
	refused := manualFine(deleted, p.card.ID).send(t, h, p.tutorToken, moneyKey)

	assertRefused(t, "nonparticipant", missing, http.StatusNotFound, "not_found")
	assertRefused(t, "scheduled", held, http.StatusConflict, "not_editable")
	assertRefused(t, "tutor deletion", refused, http.StatusConflict, "not_editable")
}

func TestInvalidMoneyFieldsLeaveNoEntriesOrKeys(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	private := moneyDestination(h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared), "", "")
	payment := manualMoney(p.card.ID, "payments", private)
	correction := manualMoney(p.card.ID, "corrections", private)
	for _, tc := range []struct {
		call             moneyCall
		old, replacement string
	}{
		{payment, "Confidential ledger note", `a\u0000b`},
		{correction, "Confidential ledger note", `a\u0000b`},
		{manualFine(randomCardID, p.card.ID), "Private fine note", `a\u0000b`},
		{payment, "2028-02-29", "2029-02-29"}, {payment, "57283619", "0"}, {payment, "57283619", "100000001"},
		{payment, `"own_private":true`, `"own_private":false`},
		{payment, "Confidential ledger note", strings.Repeat("x", 501)},
		{correction, `"note_visible":false`, `"note_visible":true`}, {correction, "Confidential ledger note", ""},
	} {
		call := tc.call
		call.body = strings.Replace(call.body, tc.old, tc.replacement, 1)

		result := call.send(t, h, p.tutorToken, moneyKey)

		assertRefused(t, "invalid money field", result, http.StatusUnprocessableEntity, "validation_failed")
	}
	if h.countRows(t, "SELECT count(*) FROM finance_requests WHERE caller_id=$1::uuid", p.tutor.String()) != 0 || h.countRows(t, "SELECT count(*) FROM ledger_entries WHERE tutor_id=$1::uuid", p.tutor.String()) != 0 {
		t.Fatal("invalid writes consumed a key or posted an entry")
	}
}

func TestFineOnEqualTimestampsUsesTheFrozenParticipant(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	token, card, lesson := h.invitedLesson(t)
	_, student := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 2, studentEmail)
	acceptedTutor(t, h.acceptSignedIn(t, student, linkToken(t, card.Invitation)))
	h.mustAnswer(t, h.cancelCall(t, token, lesson, "this", decodeLesson(t, h.lessonPage(t, token, lesson)).Version), http.StatusOK)

	fine := manualFine(lesson, card.ID).post(t, h, token, moneyKey)

	if fine.LedgerID != h.ledgerOfOrigin(t, card.ID, domain.LedgerShared) || h.countRows(t, `SELECT count(*) FROM lessons l JOIN ledgers b ON b.origin_relationship_id=l.relationship_id
 WHERE l.id=$1::uuid AND b.kind='shared' AND b.opened_at=l.cancelled_at`, lesson) != 1 {
		t.Fatal("lost the active participant at equal timestamps")
	}
}

func TestReversingADuplicateFineDoesNotReopenAWithdrawnCard(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	token, card, lesson := h.invitedLesson(t)
	h.mustAnswer(t, h.cardCall(t, token, http.MethodDelete, card.ID, "", ""), http.StatusNoContent)
	first := manualFine(lesson, card.ID).post(t, h, token, "first")
	duplicate := manualFine(lesson, card.ID).post(t, h, token, "duplicate")
	_, other := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 3, "another-tutor@example.org")
	call := reverseMoney(duplicate.ID)
	frames := h.recordFrames(t)

	foreign := call.send(t, h, other, moneyKey)
	reversed := call.post(t, h, token, moneyKey)
	replay := call.post(t, h, token, moneyKey)
	second := call.send(t, h, token, "again")
	denied := h.send(t, http.MethodGet, financeRoot+"students/"+card.ID, "", jsonCall(token))
	sent := frames.settle(t, h)

	assertRefused(t, "other tutor", foreign, http.StatusNotFound, "not_found")
	assertRefused(t, "second reversal", second, http.StatusConflict, "not_editable")
	assertRefused(t, "discarded card", denied, http.StatusNotFound, "not_found")
	if reversed.ID != replay.ID || reversed.ReversedEntryID == nil || *reversed.ReversedEntryID != duplicate.ID || first.ID == duplicate.ID || reversed.LedgerID != first.LedgerID {
		t.Fatal("wrong duplicate fine reversal")
	}
	checkLedgerFrames(t, sent, h.userID(t, tutorEmail), first.LedgerID)
}

func TestLegacyCancellationWithoutAttendanceAtEqualTimeRemainsPrivate(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	lesson := h.lessonAt(t, p.tutorToken, p.card.ID, firstLessonDate, firstLessonLocal)
	h.exec(t, `UPDATE lessons l SET status='cancelled',cancel_cause='tutor',cancelled_at=b.opened_at
 FROM ledgers b WHERE l.id=$1::uuid AND b.origin_relationship_id=l.relationship_id AND b.kind='shared'`, lesson)

	fine := manualFine(lesson, p.card.ID).post(t, h, p.tutorToken, moneyKey)

	if fine.LedgerID != h.ledgerOfOrigin(t, p.card.ID, domain.LedgerTutorOnly) {
		t.Fatal("legacy cancellation disclosed at equal timestamps")
	}
}
