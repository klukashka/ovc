package api_test

import (
	"net/http"
	"slices"
	"strings"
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

func checkSharedFrames(t *testing.T, sent []sentFrame, p endingParties, shared string, private ...string) {
	t.Helper()
	var other []sentFrame
	for _, f := range sent {
		if f.to != p.student {
			other = append(other, f)
		}
	}
	checkLedgerFrames(t, other, p.tutor, append(private, shared)...)
	checkLedgerFrames(t, slices.DeleteFunc(slices.Clone(sent), func(f sentFrame) bool { return f.to != p.student }), p.student, shared)
}

func TestPaymentAndCarryOverSignalEachLedgerOnlyToItsReadersOnce(t *testing.T) {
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
	checkSharedFrames(t, carryFrames, p, shared, paid.LedgerID)
	checkSharedFrames(t, frames.settle(t, h), p, shared, paid.LedgerID)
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
	checkSharedFrames(t, chargeFrames, p, ledger)
	checkSharedFrames(t, replacementFrames, p, ledger)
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

func checkPaymentMarkFrames(t *testing.T, sent []sentFrame, id string, users ...domain.UserID) {
	t.Helper()
	remaining := slices.Clone(users)
	for _, f := range framesOfKind(sent, domain.EntityPaymentMark) {
		index := slices.Index(remaining, f.to)
		if index < 0 || f.payload != `{"kind":"payment_mark","id":"`+id+`"}` {
			t.Fatalf("unexpected payment mark frame: %+v", f)
		}
		remaining = slices.Delete(remaining, index, index+1)
	}
	if len(remaining) != 0 {
		t.Fatalf("missing mark frames for %v", remaining)
	}
}

func TestPaymentMarkCreationSignalsOnlyItsReaders(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	frames := h.recordFrames(t)

	mark := h.pendingPaymentMark(t, p, "new-mark")

	sent := frames.settle(t, h)
	checkPaymentMarkFrames(t, sent, mark.ID, p.tutor, p.student)
	checkLedgerFrames(t, sent, p.tutor)
}

func TestPaymentMarkDecisionFrames(t *testing.T) {
	for _, action := range []string{"confirm", "reject"} {
		for _, state := range []string{"active", "ended"} {
			t.Run(action+"/"+state, func(t *testing.T) {
				t.Parallel()
				h := newAuthHarness(t)
				p := h.activeStudentInAGroup(t)
				ledger := h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared)
				mark := h.pendingPaymentMark(t, p, "new-mark")
				readers := []domain.UserID{p.tutor}
				if state == "ended" {
					h.ended(t, p.tutorToken, p.card.ID)
				} else {
					readers = append(readers, p.student)
				}
				frames := h.recordFrames(t)

				result := paymentMarkDecision(mark.ID, action).send(t, h, p.tutorToken, "decision")

				h.mustAnswer(t, result, http.StatusOK)
				sent := frames.settle(t, h)
				checkPaymentMarkFrames(t, sent, mark.ID, readers...)
				switch {
				case action == "reject":
					checkLedgerFrames(t, sent, p.tutor)
				case state == "ended":
					checkLedgerFrames(t, sent, p.tutor, ledger)
				default:
					checkSharedFrames(t, sent, p, ledger)
				}
			})
		}
	}
}

func TestPaymentMarkDeletionSignalsOnlyItsReaders(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	mark := h.pendingPaymentMark(t, p, "new-mark")
	frames := h.recordFrames(t)

	deleted := h.send(t, http.MethodDelete, "/api/v1/me/finance/marks/"+mark.ID, "", jsonCall(p.studentToken))

	h.mustAnswer(t, deleted, http.StatusNoContent)
	checkPaymentMarkFrames(t, frames.settle(t, h), mark.ID, p.tutor, p.student)
}

func TestSharedPaymentSignalsOnlyCurrentReaders(t *testing.T) {
	for _, state := range []string{"active", "ended"} {
		t.Run(state, func(t *testing.T) {
			t.Parallel()
			h := newAuthHarness(t)
			p := h.activeStudentInAGroup(t)
			ledger := h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared)
			destination := moneyDestination(ledger, p.student.String(), "shared")
			if state == "ended" {
				h.ended(t, p.tutorToken, p.card.ID)
				destination = strings.Replace(destination, `"student_access":true`, `"student_access":false`, 1)
			}
			frames := h.recordFrames(t)

			manualMoney(p.card.ID, "payments", destination).post(t, h, p.tutorToken, "payment")

			sent := frames.settle(t, h)
			if state == "ended" {
				checkLedgerFrames(t, sent, p.tutor, ledger)
			} else {
				checkSharedFrames(t, sent, p, ledger)
			}
		})
	}
}

func TestReversingAPrivateChargeAfterActivationSignalsOnlyTheTutor(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.at(t, firstLessonStart.Add(-10*time.Minute))
	tutor, card, lesson := h.invitedLesson(t)
	h.setChargePrice(t, card.ID)
	h.joined(t, tutor, lesson)
	h.advance(t, 5*time.Minute)
	_, student := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 2, studentEmail)
	acceptedTutor(t, h.acceptSignedIn(t, student, linkToken(t, card.Invitation)))
	h.at(t, firstLessonStart)
	h.mustAnswer(t, h.endCall(t, tutor, lesson), http.StatusOK)
	h.tickAt(t, firstLessonEnd.Add(domain.LessonEndGrace+time.Minute))
	tutor = h.relogin(t, tutorEmail)
	ledger := h.ledgerOfOrigin(t, card.ID, domain.LedgerTutorOnly)
	frames := h.recordFrames(t)

	result := h.putAttendance(t, tutor, lesson, card.ID, "reverse-private", domain.AttendanceAbsentFree)

	moneyEntries(t, result, 1)
	checkLedgerFrames(t, frames.settle(t, h), h.userID(t, tutorEmail), ledger)
}

func TestVisibleAttendanceAfterReversalStillSignalsStudent(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	ledger := h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared)
	lesson := h.lessonAt(t, p.tutorToken, p.card.ID, firstLessonDate, firstLessonLocal)
	h.setChargePrice(t, p.card.ID)
	h.tickAt(t, firstLessonEnd.Add(domain.LessonEndGrace+time.Minute))
	token := h.relogin(t, tutorEmail)
	moneyEntries(t, h.putAttendance(t, token, lesson, p.card.ID, "reverse", domain.AttendanceAbsentFree), 1)
	frames := h.recordFrames(t)

	changed := h.putAttendance(t, token, lesson, p.card.ID, "after-reversal", domain.AttendanceNotHeld)

	moneyEntries(t, changed, 0)
	checkSharedFrames(t, frames.settle(t, h), p, ledger)
}
