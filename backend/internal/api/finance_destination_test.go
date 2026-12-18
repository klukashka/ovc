package api_test

import (
	"net/http"
	"strings"
	"testing"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/testdb"
)

func TestConcurrentPaymentsAndCorrectionsBindTheKeyToTheWholeRequest(t *testing.T) {
	t.Parallel()
	h := newFlowHarnessForLockContention(t)
	p := h.activeStudentInAGroup(t)
	shared := h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared)
	private := manualMoney(p.card.ID, "payments", moneyDestination(shared, "", "")).post(t, h, p.tutorToken, "open").LedgerID
	for _, route := range []string{"payments", "corrections"} {
		call := manualMoney(p.card.ID, route, moneyDestination(shared, p.student.String(), "shared"))
		other := manualMoney(p.card.ID, route, moneyDestination(shared, "", private))
		changed := call
		changed.body = strings.Replace(call.body, "57283619", "57283620", 1)
		hold := h.database.HoldRow(t, "SELECT "+testdb.LockedRowPosition+" FROM relationships WHERE id=$1::uuid FOR UPDATE", p.card.ID)

		first := call.start(h, p.tutorToken, moneyKey)
		writer := h.database.AwaitDirectWaitersOn(t, hold.Row, 1)[0]
		second := call.start(h, p.tutorToken, moneyKey)
		h.database.AwaitTransactionWaitersOf(t, writer, 1)
		hold.Release(t)
		a, b := awaitAnswer(t, first), awaitAnswer(t, second)
		amount := changed.send(t, h, p.tutorToken, moneyKey)
		ledger := other.send(t, h, p.tutorToken, moneyKey)

		if moneyEntries(t, a, 1)[0].ID != moneyEntries(t, b, 1)[0].ID {
			t.Fatal("concurrent requests did not replay the same entry")
		}
		assertRefused(t, "different amount", amount, http.StatusConflict, "idempotency_key_reused")
		assertRefused(t, "different ledger", ledger, http.StatusConflict, "idempotency_key_reused")
	}
	if h.countRows(t, "SELECT count(*) FROM ledger_entries WHERE ledger_id=$1::uuid", shared) != 2 {
		t.Fatal("unexpected number of shared entries")
	}
}

func (h *authHarness) startManualPair(card, token, destination string) (<-chan pendingAnswer, <-chan pendingAnswer) {
	payment := manualMoney(card, "payments", destination)
	correction := manualMoney(card, "corrections", destination)
	if strings.Contains(destination, `"kind":"shared"`) {
		correction.body = strings.Replace(correction.body, `"note_visible":false`, `"note_visible":true`, 1)
	}
	return payment.start(h, token, moneyKey), correction.start(h, token, moneyKey)
}

func (h *authHarness) checkStaleMoney(t *testing.T, tutor domain.UserID, a, b response) {
	t.Helper()
	assertRefused(t, "stale payment", a, http.StatusConflict, "ledger_changed")
	assertRefused(t, "stale correction", b, http.StatusConflict, "ledger_changed")
	if h.countRows(t, "SELECT count(*) FROM finance_requests WHERE key=$1", moneyKey) != 0 ||
		h.countRows(t, "SELECT count(*) FROM ledger_entries WHERE tutor_id=$1::uuid AND note_visible", tutor.String()) != 0 {
		t.Fatal("a stale destination reserved a key or disclosed a note")
	}
}

func TestPaymentAndCorrectionRecheckActivationUnderLock(t *testing.T) {
	t.Parallel()
	h := newFlowHarnessForLockContention(t)
	token, card, _ := h.invitedLesson(t)
	tutor := h.userID(t, tutorEmail)
	_, student := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 2, studentEmail)
	destination := moneyDestination("", "", h.ledgerOfOrigin(t, card.ID, domain.LedgerTutorOnly))
	hold := h.database.HoldRow(t, "SELECT "+testdb.LockedRowPosition+" FROM relationships WHERE id=$1::uuid FOR UPDATE", card.ID)

	activation := h.trySignedInAcceptance(student, linkToken(t, card.Invitation))
	writer := h.database.AwaitDirectWaitersOn(t, hold.Row, 1)[0]
	payment, correction := h.startManualPair(card.ID, token, destination)
	h.database.AwaitTransactionWaitersOf(t, writer, 1)
	hold.Release(t)
	result := awaitAnswer(t, activation)
	a, b := awaitAnswer(t, payment), awaitAnswer(t, correction)

	acceptedTutor(t, result)
	h.checkStaleMoney(t, tutor, a, b)
	if h.countRows(t, "SELECT count(*) FROM ledger_entries WHERE tutor_id=$1::uuid", tutor.String()) != 0 {
		t.Fatal("activation retargeted an open form")
	}
}

func TestOpeningAPrivateLedgerInvalidatesOtherFormsButNotAnAuthorizedReplay(t *testing.T) {
	t.Parallel()
	h := newFlowHarnessForLockContention(t)
	p := h.activeStudentInAGroup(t)
	destination := moneyDestination(h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared), "", "")
	opener := manualMoney(p.card.ID, "payments", destination)
	hold := h.database.HoldRow(t, "SELECT "+testdb.LockedRowPosition+" FROM relationship_finance WHERE relationship_id=$1::uuid FOR UPDATE", p.card.ID)

	pending := opener.start(h, p.tutorToken, "opener")
	writer := h.database.AwaitDirectWaitersOn(t, hold.Row, 1)[0]
	payment, correction := h.startManualPair(p.card.ID, p.tutorToken, destination)
	h.database.AwaitTransactionWaitersOf(t, writer, 1)
	hold.Release(t)
	initial := awaitAnswer(t, pending)
	a, b := awaitAnswer(t, payment), awaitAnswer(t, correction)
	replay := opener.send(t, h, p.tutorToken, "opener")

	h.checkStaleMoney(t, p.tutor, a, b)
	if moneyEntries(t, initial, 1)[0].ID != moneyEntries(t, replay, 1)[0].ID ||
		h.countRows(t, "SELECT count(*) FROM ledger_entries WHERE tutor_id=$1::uuid", p.tutor.String()) != 1 {
		t.Fatal("the private ledger was opened or credited twice")
	}
}

func TestSharedPaymentAndCorrectionRecheckRecipientAndStudentAccess(t *testing.T) {
	t.Parallel()
	for _, change := range []string{"recipient", "access"} {
		t.Run(change, func(t *testing.T) {
			t.Parallel()
			h := newFlowHarnessForLockContention(t)
			p := h.activeStudentInAGroup(t)
			destination := moneyDestination(h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared), p.student.String(), "shared")
			statement := endRelationship
			if change == "recipient" {
				h.seedStudent(t, 3)
				statement = "UPDATE relationships SET student_id=(SELECT id FROM users WHERE email='student-3@example.org') WHERE id=$1::uuid"
			}
			release := h.holdRowThen(t, "SELECT "+lockedRowPosition+" FROM relationships WHERE id=$1::uuid FOR UPDATE", p.card.ID, statement)

			payment, correction := h.startManualPair(p.card.ID, p.tutorToken, destination)
			h.waitForLockWaiters(t, 2)
			release()
			a, b := awaitAnswer(t, payment), awaitAnswer(t, correction)

			h.checkStaleMoney(t, p.tutor, a, b)
			if h.countRows(t, "SELECT count(*) FROM ledger_entries WHERE tutor_id=$1::uuid", p.tutor.String()) != 0 {
				t.Fatal("posted despite a changed recipient or access")
			}
		})
	}
}

func TestMoneyReplayAfterMergeChecksTheCurrentAttachmentFirst(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	m := h.prepareLessonMerge(t, domain.RelationshipActive)
	h.lessonAt(t, m.tutorToken, m.source, firstLessonDate, firstLessonLocal)
	private := h.ledgerOfOrigin(t, m.source, domain.LedgerTutorOnly)
	destination := moneyDestination("", "", private)
	payment := manualMoney(m.source, "payments", destination)
	correction := manualMoney(m.source, "corrections", destination)
	payment.post(t, h, m.tutorToken, moneyKey)
	correction.post(t, h, m.tutorToken, moneyKey)
	acceptedTutor(t, h.acceptSignedIn(t, m.studentToken, m.link))

	a := payment.send(t, h, m.tutorToken, moneyKey)
	b := correction.send(t, h, m.tutorToken, moneyKey)

	assertRefused(t, "detached payment", a, http.StatusNotFound, "not_found")
	assertRefused(t, "detached correction", b, http.StatusNotFound, "not_found")
	if h.countRows(t, "SELECT count(*) FROM ledger_entries WHERE ledger_id=$1::uuid", private) != 2 {
		t.Fatal("a replay wrote on a detached ledger")
	}
}
