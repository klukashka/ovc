package api_test

import (
	"net/http"
	"testing"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/testdb"
)

func TestDirectReversalAndUndoRefuseRepeatedOrUnsupportedOperations(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.at(t, firstLessonStart.Add(-time.Minute))
	p := h.activeStudentInAGroup(t)
	token, card, student := p.tutorToken, p.card.ID, p.student.String()
	shared := h.ledgerOfOrigin(t, card, domain.LedgerShared)
	h.setChargePrice(t, card)
	lesson := h.endedChargeLesson(t, token, card)
	h.tick(t)
	var charge string
	if err := h.database.Pool.QueryRow(t.Context(), "SELECT id::text FROM ledger_entries WHERE lesson_id=$1::uuid AND kind='charge'", lesson).Scan(&charge); err != nil {
		t.Fatal(err)
	}
	paid := manualMoney(card, "payments", moneyDestination(shared, "", "")).post(t, h, token, "payment")
	private := paid.LedgerID
	pair := moneyEntries(t, carryMoney(card, private, shared, student, moneyAmount).send(t, h, token, "carry"), 2)
	id := checkTransfer(t, pair, private, shared, "", moneyAmount)
	undo := moneyEntries(t, undoMoney(id, shared, student, moneyAmount-35000).send(t, h, token, "undo"), 2)
	undone := checkTransfer(t, undo, shared, private, id, moneyAmount)
	reversed := reverseMoney(paid.ID).post(t, h, token, "reverse")

	for _, call := range []moneyCall{
		reverseMoney(charge), reverseMoney(paid.ID), reverseMoney(reversed.ID), reverseMoney(pair[0].ID), reverseMoney(pair[1].ID),
		undoMoney(id, shared, student, -35000), undoMoney(undone, shared, student, -35000),
	} {
		result := call.send(t, h, token, moneyKey)

		assertRefused(t, call.path, result, http.StatusConflict, "not_editable")
	}
	checkMoneyBalances(t, h.moneyCard(t, token, card), -35000, 0)
	if h.countRows(t, "SELECT count(*) FROM ledger_entries WHERE tutor_id=$1::uuid", p.tutor.String()) != 7 {
		t.Fatal("unexpected reversal or transfer")
	}
}

func TestCarryOverAndUndoCheckTheDisplayedLedgerRecipientAndSignedBalance(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	token, card, student := p.tutorToken, p.card.ID, p.student.String()
	shared := h.ledgerOfOrigin(t, card, domain.LedgerShared)
	paid := manualMoney(card, "payments", moneyDestination(shared, "", "")).post(t, h, token, "payment")
	private := paid.LedgerID
	pair := moneyEntries(t, carryMoney(card, private, shared, student, moneyAmount).send(t, h, token, "carry"), 2)
	transfer := checkTransfer(t, pair, private, shared, "", moneyAmount)
	other := h.newCard(t, token, "Second card", "")
	foreign := manualMoney(other.ID, "payments", moneyDestination("", "", "")).post(t, h, token, "other")
	for _, tc := range []struct {
		call moneyCall
		code string
	}{
		{carryMoney(card, private, shared, student, 0), "not_editable"},
		{carryMoney(card, private, shared, student, moneyAmount), "balance_changed"},
		{carryMoney(card, shared, shared, student, moneyAmount), "source_not_private"},
		{carryMoney(card, private, shared, randomCardID, 0), "ledger_changed"},
		{carryMoney(card, private, randomCardID, student, 0), "ledger_changed"},
		{undoMoney(transfer, shared, student, -moneyAmount), "balance_changed"},
		{undoMoney(transfer, shared, randomCardID, moneyAmount), "ledger_changed"},
		{undoMoney(transfer, randomCardID, student, moneyAmount), "ledger_changed"},
	} {
		result := tc.call.send(t, h, token, moneyKey)

		assertRefused(t, tc.call.path, result, http.StatusConflict, tc.code)
	}
	for _, call := range []moneyCall{
		carryMoney(card, foreign.LedgerID, shared, student, moneyAmount),
		manualMoney(card, "payments", moneyDestination(shared, "", foreign.LedgerID)),
		manualMoney(card, "corrections", moneyDestination(shared, "", foreign.LedgerID)),
	} {
		result := call.send(t, h, token, moneyKey)

		assertRefused(t, "ledger of another card", result, http.StatusNotFound, "not_found")
	}
	checkMoneyBalances(t, h.moneyCard(t, token, card), moneyAmount, 0)
	if h.countRows(t, "SELECT count(*) FROM ledger_entries WHERE tutor_id=$1::uuid AND transfer_id IS NOT NULL", p.tutor.String()) != 2 {
		t.Fatal("a refused transfer posted a leg")
	}
}

func TestCarryOverRefusesAnOversizedDebtWithoutPostingEitherLeg(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	shared := h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared)
	payment := manualMoney(p.card.ID, "corrections", moneyDestination(shared, "", "")).post(t, h, p.tutorToken, "debit")
	h.exec(t, `INSERT INTO ledger_entries(id,ledger_id,tutor_id,kind,amount,direction,note,created_at)
 SELECT gen_random_uuid(),id,tutor_id,'correction',100000000,'down','Previous adjustment',opened_at
 FROM ledgers CROSS JOIN generate_series(1,100) WHERE id=$1::uuid`, payment.LedgerID)
	call := carryMoney(p.card.ID, payment.LedgerID, shared, p.student.String(), -10000000000-moneyAmount)

	result := call.send(t, h, p.tutorToken, moneyKey)

	assertRefused(t, "oversized debt", result, http.StatusConflict, "not_editable")
	checkMoneyBalances(t, h.moneyCard(t, p.tutorToken, p.card.ID), 0, -10000000000-moneyAmount)
	if h.countRows(t, "SELECT count(*) FROM ledger_entries WHERE tutor_id=$1::uuid AND transfer_id IS NOT NULL", p.tutor.String()) != 0 {
		t.Fatal("partial transfer")
	}
}

func TestCarryOverRequiresASharedLedger(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := squattedLink(t, h)
	if h.storedRelationship(t, p.card).State != string(domain.RelationshipProvisional) {
		t.Fatal("expected a provisional relationship")
	}
	private := manualMoney(p.card, "payments", moneyDestination("", "", "")).post(t, h, p.tutorToken, "payment")
	call := carryMoney(p.card, private.LedgerID, randomCardID, p.student.String(), moneyAmount)

	result := call.send(t, h, p.tutorToken, moneyKey)

	assertRefused(t, "provisional", result, http.StatusConflict, "shared_ledger_missing")
}

func TestCarryOverRequiresADisplayedAccount(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.activeStudentInAGroup(t)
	shared := h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared)
	private := manualMoney(p.card.ID, "payments", moneyDestination(shared, "", "")).post(t, h, p.tutorToken, "payment")
	call := carryMoney(p.card.ID, private.LedgerID, shared, p.student.String(), moneyAmount)
	h.mustAnswer(t, h.deleteMe(t, p.studentToken, accountPassword), http.StatusNoContent)

	result := call.send(t, h, p.tutorToken, moneyKey)

	assertRefused(t, "deleted account", result, http.StatusConflict, "account_missing")
}

func TestCarryOverWaitsForThePaymentAndRejectsTheStaleBalance(t *testing.T) {
	t.Parallel()
	h := newFlowHarnessForLockContention(t)
	p := h.activeStudentInAGroup(t)
	token, card := p.tutorToken, p.card.ID
	shared := h.ledgerOfOrigin(t, card, domain.LedgerShared)
	private := manualMoney(card, "payments", moneyDestination(shared, "", "")).post(t, h, token, "initial").LedgerID
	payment := manualMoney(card, "payments", moneyDestination(shared, "", private))
	carry := carryMoney(card, private, shared, p.student.String(), moneyAmount)
	hold := h.database.HoldRow(t, "SELECT "+testdb.LockedRowPosition+" FROM ledgers WHERE id=$1::uuid FOR UPDATE", private)

	first := payment.start(h, token, "second")
	writer := h.database.AwaitDirectWaitersOn(t, hold.Row, 1)[0]
	pending := carry.start(h, token, moneyKey)
	h.database.AwaitTransactionWaitersOf(t, writer, 1)
	hold.Release(t)
	committed, stale := awaitAnswer(t, first), awaitAnswer(t, pending)

	h.mustAnswer(t, committed, http.StatusOK)
	assertRefused(t, "carry after payment", stale, http.StatusConflict, "balance_changed")
	checkMoneyBalances(t, h.moneyCard(t, token, card), 0, 2*moneyAmount)
}
