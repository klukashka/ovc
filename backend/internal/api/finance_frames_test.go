package api_test

import (
	"net/http"
	"slices"
	"testing"
	"time"

	"ovc/backend/internal/domain"
)

func checkLedgerFrames(t *testing.T, sent []sentFrame, tutor domain.UserID, want ...string) {
	t.Helper()
	var got []string
	for _, frame := range framesOfKind(sent, domain.EntityLedger) {
		if frame.to != tutor || frame.payload != `{"kind":"ledger","id":"`+frame.id+`"}` {
			t.Fatalf("unexpected ledger recipient or payload: %+v", frame)
		}
		got = append(got, frame.id)
	}
	slices.Sort(got)
	slices.Sort(want)
	if !slices.Equal(got, want) {
		t.Fatalf("ledger frames %v, want %v", got, want)
	}
}

func TestPaymentAndCarryOverSignalEachLedgerOnlyToTheTutorOnce(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	shared := h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared)
	payment := manualMoney(p.card.ID, "payments", moneyDestination(shared, "", ""))
	frames := h.recordFrames(t)

	paid := payment.post(t, h, p.tutorToken, moneyKey)
	paymentFrames := frames.settle(t, h)
	replay := payment.send(t, h, p.tutorToken, moneyKey)
	refusal := payment.send(t, h, p.tutorToken, "stale-destination")
	refusedFrames := frames.settle(t, h)
	carry := carryMoney(p.card.ID, paid.LedgerID, shared, p.student.String(), moneyAmount)
	legs := moneyEntries(t, carry.send(t, h, p.tutorToken, "carry"), 2)
	var transfer string
	if legs[0].TransferID != nil {
		transfer = *legs[0].TransferID
	}
	carryFrames := frames.settle(t, h)
	undo := undoMoney(transfer, shared, p.student.String(), moneyAmount)
	undone := undo.send(t, h, p.tutorToken, "undo")

	h.mustAnswer(t, replay, http.StatusOK)
	checkTransfer(t, legs, paid.LedgerID, shared, "", moneyAmount)
	h.mustAnswer(t, undone, http.StatusOK)
	assertRefused(t, "already opened private ledger", refusal, http.StatusConflict, "ledger_changed")
	checkLedgerFrames(t, paymentFrames, p.tutor, paid.LedgerID)
	checkLedgerFrames(t, refusedFrames, p.tutor)
	checkLedgerFrames(t, carryFrames, p.tutor, paid.LedgerID, shared)
	checkLedgerFrames(t, frames.settle(t, h), p.tutor, paid.LedgerID, shared)
}

func TestHandOverSignalsOnlyTheMovedLedgerToItsTutor(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	m := h.prepareLessonMerge(t, domain.RelationshipActive)
	h.lessonAt(t, m.tutorToken, m.source, firstLessonDate, firstLessonLocal)
	ledger := h.ledgerOfOrigin(t, m.source, domain.LedgerTutorOnly)
	frames := h.recordFrames(t)

	acceptedTutor(t, h.acceptSignedIn(t, m.studentToken, m.link))

	checkLedgerFrames(t, frames.settle(t, h), m.tutor, ledger)
}

func TestChargeAndReplacementEachSignalOneLedgerFrame(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	ledger := h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared)
	lesson := h.lessonAt(t, p.tutorToken, p.card.ID, firstLessonDate, firstLessonLocal)
	h.setChargePrice(t, p.card.ID)
	frames := h.recordFrames(t)

	h.tickAt(t, firstLessonEnd.Add(domain.LessonEndGrace+time.Minute))
	chargeFrames := frames.settle(t, h)
	token := h.relogin(t, tutorEmail)
	changed := h.putAttendance(t, token, lesson, p.card.ID, attendanceKey, domain.AttendanceAbsentCharged)
	replacementFrames := frames.settle(t, h)
	unchanged := h.putAttendance(t, token, lesson, p.card.ID, "unchanged", domain.AttendanceAbsentCharged)
	again := h.putAttendance(t, token, lesson, p.card.ID, attendanceKey, domain.AttendanceAbsentCharged)

	h.mustAnswer(t, unchanged, http.StatusOK)
	h.mustAnswer(t, again, http.StatusOK)
	moneyEntries(t, changed, 2)
	checkLedgerFrames(t, chargeFrames, p.tutor, ledger)
	checkLedgerFrames(t, replacementFrames, p.tutor, ledger)
	checkLedgerFrames(t, frames.settle(t, h), p.tutor)
}

func TestMarksWithoutEntriesSignalTheTutorWithoutOpeningALedger(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	ledger := h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared)
	early := h.lessonAt(t, p.tutorToken, p.card.ID, firstLessonDate, "16:00")
	later := h.lessonAt(t, p.tutorToken, p.card.ID, firstLessonDate, firstLessonLocal)
	h.exec2(t, "UPDATE ledgers SET opened_at=$2::timestamptz WHERE id=$1::uuid", ledger, rfc3339(firstLessonStart.Add(-time.Hour)))
	h.tickAt(t, firstLessonEnd.Add(domain.LessonEndGrace+time.Minute))
	token := h.relogin(t, tutorEmail)
	frames := h.recordFrames(t)

	earlyResult := h.putAttendance(t, token, early, p.card.ID, "early", domain.AttendanceAbsentFree)
	sent := frames.settle(t, h)
	laterResult := h.putAttendance(t, token, later, p.card.ID, "later", domain.AttendanceAbsentFree)

	h.mustAnswer(t, earlyResult, http.StatusOK)
	h.mustAnswer(t, laterResult, http.StatusOK)
	checkLedgerFrames(t, sent, p.tutor)
	frame := onlyFrame(t, framesOfKind(sent, domain.EntityLesson), "mark without ledger")
	if frame.to != p.tutor || frame.id != early || h.ledgerOfOrigin(t, p.card.ID, domain.LedgerTutorOnly) != "" {
		t.Fatalf("mark without a charge destination: %+v", frame)
	}
	checkLedgerFrames(t, frames.settle(t, h), p.tutor, ledger)
}
