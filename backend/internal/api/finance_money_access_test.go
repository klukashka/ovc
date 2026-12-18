package api_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/testdb"
)

func (h *authHarness) writtenMoney(t *testing.T, p endingParties) []moneyCall {
	t.Helper()
	token, card, recipient := p.tutorToken, p.card.ID, p.student.String()
	shared := h.ledgerOfOrigin(t, card, domain.LedgerShared)
	lesson := h.scheduled(t, token, oneOffFor(card, firstLessonDate, firstLessonLocal)).Lessons[0]
	h.cancelledThis(t, token, lesson)
	payment := manualMoney(card, "payments", moneyDestination(shared, "", ""))
	correction := manualMoney(card, "corrections", moneyDestination(shared, recipient, "shared"))
	correction.body = strings.Replace(correction.body, `"note_visible":false`, `"note_visible":true`, 1)
	fine := manualFine(lesson.ID, card)
	paid := payment.post(t, h, token, moneyKey)
	corrected := correction.post(t, h, token, moneyKey)
	if !corrected.NoteVisible || corrected.Note == nil || *corrected.Note != "Confidential ledger note" {
		t.Fatal("missing explicitly shared correction note")
	}
	fined := fine.post(t, h, token, moneyKey)
	reverse := reverseMoney(fined.ID)
	reverse.post(t, h, token, moneyKey)
	carry := carryMoney(card, paid.LedgerID, shared, recipient, moneyAmount)
	legs := moneyEntries(t, carry.send(t, h, token, moneyKey), 2)
	transfer := checkTransfer(t, legs, paid.LedgerID, shared, "", moneyAmount)
	undo := undoMoney(transfer, shared, recipient, 0)
	opposite := moneyEntries(t, undo.send(t, h, token, moneyKey), 2)
	checkTransfer(t, opposite, shared, paid.LedgerID, transfer, moneyAmount)
	return []moneyCall{payment, correction, fine, reverse, carry, undo}
}

func anotherTutorsMoney(suffix string) denialCase {
	return func(t *testing.T, h *authHarness) (response, response) {
		t.Helper()
		p := h.activeStudentInAGroup(t)
		other, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 3, "other-tutor@example.org")
		h.shareStudentWith(t, other, p.student)
		for _, call := range h.writtenMoney(t, p) {
			if !strings.HasSuffix(call.path, "/"+suffix) {
				continue
			}
			parts := strings.Split(call.path, "/")
			parts[len(parts)-2] = randomCardID
			random := moneyCall{strings.Join(parts, "/"), call.body}

			return call.send(t, h, token, moneyKey), random.send(t, h, token, moneyKey)
		}
		t.Fatal("missing money route")
		return response{}, response{}
	}
}

func TestMoneyReplayIsScopedAndDoesNotRepeatWritesOrLogFinancialData(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	start := len(h.logs.String())
	calls := h.writtenMoney(t, p)
	_, other := h.signedInAs(t, domain.RoleTutor, domain.AccountUnverified, 3, "unverified@example.org")
	for _, call := range calls {
		replay := call.send(t, h, p.tutorToken, moneyKey)
		student := call.send(t, h, p.studentToken, moneyKey)
		unverified := call.send(t, h, other, moneyKey)
		missingKey := call.send(t, h, p.tutorToken, "")

		h.mustAnswer(t, replay, http.StatusOK)
		assertRefused(t, call.path, student, http.StatusNotFound, "not_found")
		assertRefused(t, call.path, unverified, http.StatusForbidden, "email_not_verified")
		assertRefused(t, call.path, missingKey, http.StatusUnprocessableEntity, "validation_failed")
	}
	logs := h.logs.String()[start:]
	if strings.Count(logs, `"msg":"finance.entry_written"`) != 8 ||
		h.countRows(t, "SELECT count(*) FROM ledger_entries WHERE tutor_id=$1::uuid", p.tutor.String()) != 8 ||
		h.countRows(t, "SELECT count(*) FROM finance_requests WHERE caller_id=$1::uuid", p.tutor.String()) != 6 {
		t.Fatal("a replay wrote another entry, request or log record")
	}
	for _, sensitive := range []string{"57283619", "23186745", "Private fine note", "Confidential ledger note", "illness", endingStudentName, studentEmail, cardName, moneyKey} {
		if strings.Contains(logs, sensitive) {
			t.Fatal("money diagnostics exposed sensitive data")
		}
	}
}

func TestBlockedTutorCannotReplayMoneyWrites(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	calls := h.writtenMoney(t, p)
	if _, err := h.store.Repositories().Users.Block(t.Context(), p.tutor, h.now(t)); err != nil {
		t.Fatal(err)
	}

	for _, call := range calls {
		result := call.send(t, h, p.tutorToken, moneyKey)

		assertRefused(t, call.path, result, http.StatusForbidden, "account_blocked")
	}
}

func TestEveryMoneyReplayRechecksTheSessionUnderTheProfileLock(t *testing.T) {
	t.Parallel()
	h := newFlowHarnessForLockContention(t)
	p := h.activeStudentInAGroup(t)
	calls := h.writtenMoney(t, p)
	for batch := range slices.Chunk(calls, 3) {
		token := h.relogin(t, tutorEmail)
		hold := h.database.HoldRow(t, "SELECT "+testdb.LockedRowPosition+" FROM tutor_profiles WHERE user_id=$1::uuid FOR UPDATE", p.tutor.String())
		var pending []<-chan pendingAnswer

		for _, call := range batch {
			pending = append(pending, call.start(h, token, moneyKey))
		}
		h.database.AwaitDirectWaitersOn(t, hold.Row, len(pending))
		if err := revokeSession(h, p.tutor, token); err != nil {
			t.Fatal(err)
		}
		hold.Release(t)

		for i, answer := range pending {
			assertRefused(t, batch[i].path, awaitAnswer(t, answer), http.StatusUnauthorized, "unauthenticated")
		}
	}
}
