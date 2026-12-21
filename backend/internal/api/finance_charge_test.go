package api_test

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/services/meetings"
	"ovc/backend/internal/services/outbox"
	"ovc/backend/internal/testdb"
	"ovc/backend/internal/worker"
)

func (h *authHarness) setChargePrice(t *testing.T, card string) {
	t.Helper()
	h.exec(t, "UPDATE relationship_finance SET default_price=35000 WHERE relationship_id=$1::uuid", card)
}

func (h *authHarness) checkCharges(t *testing.T, lesson, origin, attachment string, kind domain.LedgerKind, charges, reversals int) {
	t.Helper()
	var total, correct, reversed int
	err := h.database.Pool.QueryRow(t.Context(), `
SELECT count(*), count(*) FILTER (WHERE l.kind=$3 AND l.origin_relationship_id=$2::uuid
    AND l.attached_relationship_id=$4::uuid AND e.amount=35000 AND a.handled_at IS NOT NULL
    AND a.handled_price=e.amount AND NOT a.handled_free),
    count(*) FILTER (WHERE r.kind='reversal' AND r.amount=e.amount AND r.ledger_id=e.ledger_id)
FROM ledger_entries e JOIN ledgers l ON l.id=e.ledger_id
LEFT JOIN lesson_attendance a ON a.lesson_id=e.lesson_id AND a.relationship_id=e.participant_relationship_id
LEFT JOIN ledger_entries r ON r.reversed_entry_id=e.id
WHERE e.lesson_id=$1::uuid AND e.participant_relationship_id=$2::uuid AND e.kind='charge'`,
		lesson, origin, kind, attachment).Scan(&total, &correct, &reversed)
	if err != nil || total != charges || correct != charges || reversed != reversals {
		t.Fatalf("lesson %s card %s: %d charges, %d correct, %d reversed, want %d on %s and %d reversals: %v",
			lesson, origin, total, correct, reversed, charges, kind, reversals, err)
	}
}

func (h *authHarness) noLessonCharge(t *testing.T, lesson string) {
	t.Helper()
	if h.countRows(t, "SELECT count(*) FROM ledger_entries WHERE lesson_id=$1::uuid", lesson) != 0 {
		t.Fatalf("unexpected charge on lesson %s", lesson)
	}
}

func TestChargeAfterStatusIncludesEachGroupMemberOnceAndSkipsCancellation(t *testing.T) {
	t.Parallel()
	for _, passes := range []int{1, 2} {
		t.Run(fmt.Sprintf("%d passes", passes), func(t *testing.T) {
			t.Parallel()
			h := newAuthHarness(t)
			p := h.activeStudentInAGroup(t)
			other := h.linkedForChat(t, p.tutorToken, 10)
			h.changeGroupMembers(t, p.tutorToken, p.group.ID, []string{other.card}, nil)
			h.exec(t, "UPDATE groups SET default_price=35000 WHERE id=$1::uuid", p.group.ID)
			lesson := h.scheduled(t, p.tutorToken, groupLessonFor(p.group.ID, firstLessonDate, firstLessonLocal)).Lessons[0].ID
			cancelled := h.lessonAt(t, p.tutorToken, p.card.ID, firstLessonDate, "16:00")
			h.setChargePrice(t, p.card.ID)
			h.mustAnswer(t, h.cancelCall(t, p.tutorToken, cancelled, "this", 1), http.StatusOK)

			for i := range passes {
				h.tickAt(t, firstLessonEnd.Add(domain.LessonEndGrace+time.Duration(i+1)*time.Minute))
			}

			for _, card := range []string{p.card.ID, other.card} {
				h.checkCharges(t, lesson, card, card, domain.LedgerShared, 1, 0)
			}
			h.noLessonCharge(t, cancelled)
		})
	}
}

func (h *authHarness) endedChargeLesson(t *testing.T, tutor, card string) string {
	t.Helper()
	lesson := h.lessonAt(t, tutor, card, firstLessonDate, firstLessonLocal)
	h.joined(t, tutor, lesson)
	h.mustAnswer(t, h.endCall(t, tutor, lesson), http.StatusOK)
	return lesson
}

func TestAttendanceBeforeHandlingSkipsTheChargeOnBothPasses(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	h.at(t, firstLessonStart.Add(-time.Minute))
	tutor, card, lesson := h.invitedLesson(t)
	h.setChargePrice(t, card.ID)
	h.joined(t, tutor, lesson)
	h.mustAnswer(t, h.putAttendance(t, tutor, lesson, card.ID, "before", "absent_free"), http.StatusOK)
	h.mustAnswer(t, h.endCall(t, tutor, lesson), http.StatusOK)

	h.tick(t)
	h.tickAt(t, firstLessonStart.Add(time.Minute))

	h.noLessonCharge(t, lesson)
	if h.countRows(t, `SELECT count(*) FROM lesson_attendance WHERE lesson_id=$1::uuid
AND handled_at IS NOT NULL AND handled_price=35000 AND mark='absent_free'`, lesson) != 1 {
		t.Fatal("the job did not retain the skipped price")
	}
}

func TestMissingAndFreePricesStayDistinctAndNeverBackfill(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	tutor, card, missing := h.invitedLesson(t)
	free := h.lessonAt(t, tutor, card.ID, firstLessonDate, "16:00")
	h.exec(t, "UPDATE lessons SET free=true WHERE id=$1::uuid", free)
	h.tickAt(t, firstLessonEnd.Add(domain.LessonEndGrace+time.Minute))
	h.setChargePrice(t, card.ID)
	tutor = h.relogin(t, tutorEmail)

	changed := h.putAttendance(t, tutor, missing, card.ID, "missing", "absent_charged")
	alsoChanged := h.putAttendance(t, tutor, free, card.ID, "free", "absent_charged")
	h.tickAt(t, h.now(t).Add(time.Minute))

	h.mustAnswer(t, changed, http.StatusOK)
	h.mustAnswer(t, alsoChanged, http.StatusOK)
	for _, lesson := range []string{missing, free} {
		h.noLessonCharge(t, lesson)
		var explicit bool
		err := h.database.Pool.QueryRow(t.Context(), `SELECT handled_free FROM lesson_attendance
WHERE lesson_id=$1::uuid AND handled_at IS NOT NULL AND handled_price IS NULL`, lesson).Scan(&explicit)
		if err != nil || explicit != (lesson == free) {
			t.Fatalf("lesson %s stored free=%t: %v", lesson, explicit, err)
		}
	}
}

func TestActivationAfterStartDoesNotExposeAnEarlierLesson(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	_, card, lesson := h.invitedLesson(t)
	h.setChargePrice(t, card.ID)
	h.at(t, firstLessonStart.Add(time.Minute))
	_, student := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 2, studentEmail)
	acceptedTutor(t, h.acceptSignedIn(t, student, linkToken(t, card.Invitation)))

	h.tickAt(t, firstLessonEnd.Add(domain.LessonEndGrace+time.Minute))

	if h.countRows(t, "SELECT count(*) FROM lesson_attendance WHERE lesson_id=$1::uuid AND NOT tutor_only_at_freeze", lesson) != 1 {
		t.Fatal("the late activation case requires a non-empty freeze")
	}
	h.checkCharges(t, lesson, card.ID, card.ID, domain.LedgerTutorOnly, 1, 0)
}

func TestWithdrawalBeforeTheLessonEndsKeepsTheChargePrivate(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	h.at(t, firstLessonStart.Add(-time.Minute))
	tutor, card, lesson := h.invitedLesson(t)
	h.setChargePrice(t, card.ID)
	h.joined(t, tutor, lesson)
	h.advance(t, 2*time.Minute)
	h.mustAnswer(t, h.cardCall(t, tutor, http.MethodDelete, card.ID, "", ""), http.StatusNoContent)

	h.tickAt(t, firstLessonEnd.Add(domain.LessonEndGrace+time.Minute))

	h.checkCharges(t, lesson, card.ID, card.ID, domain.LedgerTutorOnly, 1, 0)
	row, err := h.store.Repositories().Relationships.ByID(t.Context(), parsedSessionResource[domain.RelationshipID](t, card.ID))
	if err != nil || domain.ErasedLedgerLabel(row.DiscardReason) != domain.LabelWithdrawnStudent {
		t.Fatalf("wrong withdrawal label: %v", err)
	}
}

func TestLateLiveGroupJoinAddsAPayingParticipant(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	h.at(t, firstLessonStart.Add(-time.Minute))
	p := h.activeStudentInAGroup(t)
	late := h.linkedForChat(t, p.tutorToken, 10)
	lesson := h.scheduled(t, p.tutorToken, groupLessonFor(p.group.ID, firstLessonDate, firstLessonLocal)).Lessons[0].ID
	h.exec(t, "UPDATE lessons SET price_override=35000 WHERE id=$1::uuid", lesson)
	h.joined(t, p.tutorToken, lesson)
	h.changeGroupMembers(t, p.tutorToken, p.group.ID, []string{late.card}, nil)
	h.joined(t, late.studentToken, lesson)
	h.mustAnswer(t, h.endCall(t, p.tutorToken, lesson), http.StatusOK)

	h.tick(t)

	h.checkCharges(t, lesson, late.card, late.card, domain.LedgerShared, 1, 0)
	h.checkCharges(t, lesson, p.card.ID, p.card.ID, domain.LedgerShared, 1, 0)
}

func TestAGroupChargeAfterStudentPurgeKeepsTheSharedLedger(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.at(t, firstLessonStart.Add(-time.Minute))
	p := h.activeStudentInAGroup(t)
	lesson := h.scheduled(t, p.tutorToken, groupLessonFor(p.group.ID, firstLessonDate, firstLessonLocal)).Lessons[0].ID
	h.exec(t, "UPDATE groups SET default_price=35000 WHERE id=$1::uuid", p.group.ID)
	h.joined(t, p.tutorToken, lesson)
	h.mustAnswer(t, h.endCall(t, p.tutorToken, lesson), http.StatusOK)
	h.mustAnswer(t, h.deleteMe(t, p.studentToken, accountPassword), http.StatusNoContent)

	h.tickAt(t, h.now(t).Add(domain.DeletedAccountRetention))

	if h.userExists(t, studentEmail) || len(h.rosterOf(t, lesson)) != 0 ||
		h.countRows(t, "SELECT count(*) FROM lesson_attendance WHERE lesson_id=$1::uuid AND NOT tutor_only_at_freeze", lesson) != 1 {
		t.Fatal("student purge did not leave an empty roster and the original group attendance")
	}
	h.checkCharges(t, lesson, p.card.ID, p.card.ID, domain.LedgerShared, 1, 0)
}

func TestEmptyIndividualFreezeStaysPrivateThroughActivationPurgeAndReplacement(t *testing.T) {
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
	h.mustAnswer(t, h.deleteMe(t, student, accountPassword), http.StatusNoContent)
	h.tickAt(t, h.now(t).Add(domain.DeletedAccountRetention))
	tutor = h.relogin(t, tutorEmail)

	changed := h.putAttendance(t, tutor, lesson, card.ID, "after-purge", "absent_charged")

	h.mustAnswer(t, changed, http.StatusOK)
	if h.userExists(t, studentEmail) || h.ledgerOfOrigin(t, card.ID, domain.LedgerShared) == "" {
		t.Fatal("the purged student must have an existing shared ledger")
	}
	h.checkCharges(t, lesson, card.ID, card.ID, domain.LedgerTutorOnly, 2, 1)
}

func (h *authHarness) holdChargeAttendance(t *testing.T, lesson string) *testdb.RowHold {
	t.Helper()
	return h.database.HoldRow(t, "SELECT "+testdb.LockedRowPosition+" FROM lesson_attendance WHERE lesson_id=$1::uuid FOR UPDATE", lesson)
}

func (h *authHarness) changeAbsence(tutor, lesson, card, mark string) <-chan pendingAnswer {
	headers := attendanceHeaders(tutor, lesson+"-"+mark)
	return h.sendInBackground(http.MethodPut, attendancePath(lesson, card), fmt.Sprintf(`{"mark":%q,"reason":"illness"}`, mark), headers)
}

func TestChargeAndHandOverKeepReplacementEntriesOnTheMovedLedger(t *testing.T) {
	t.Parallel()
	for _, action := range []string{"merge", "removal"} {
		t.Run(action, func(t *testing.T) {
			t.Parallel()
			h := newFlowHarnessForLockContention(t)
			h.at(t, firstLessonStart.Add(-time.Minute))
			var tutor, card, successor string
			var handOver func() <-chan pendingAnswer
			if action == "merge" {
				m := h.prepareLessonMerge(t, domain.RelationshipActive)
				tutor, card, successor = m.tutorToken, m.source, m.kept
				handOver = func() <-chan pendingAnswer { return h.trySignedInAcceptance(m.studentToken, m.link) }
			} else {
				p := squattedLink(t, h)
				tutor, card = p.tutorToken, p.card
				handOver = func() <-chan pendingAnswer {
					return h.sendInBackground(http.MethodPost, studentsPath+"/"+card+"/remove", "", jsonCall(tutor))
				}
			}
			h.setChargePrice(t, card)
			lesson := h.endedChargeLesson(t, tutor, card)
			hold := h.holdChargeAttendance(t, lesson)

			tick := h.tickInBackground(t)
			worker := h.database.AwaitDirectWaitersOn(t, hold.Row, 1)[0]
			pending := handOver()
			h.database.AwaitTransactionWaitersOf(t, worker, 1)
			hold.Release(t)
			awaitTick(t, tick)
			result := awaitAnswer(t, pending)
			changed := h.putAttendance(t, tutor, lesson, card, "moved", "absent_charged")

			h.mustAnswer(t, result, http.StatusOK)
			h.mustAnswer(t, changed, http.StatusOK)
			if action == "removal" {
				successor = decodeRemoval(t, result).NewCard.ID
			}
			h.checkCharges(t, lesson, card, successor, domain.LedgerTutorOnly, 2, 1)
		})
	}
}

func TestChargeRacingAnAbsenceIsReversedOnce(t *testing.T) {
	t.Parallel()
	h := newFlowHarnessForLockContention(t)
	h.at(t, firstLessonStart.Add(-time.Minute))
	p := h.activeStudentInAGroup(t)
	h.setChargePrice(t, p.card.ID)
	lesson := h.endedChargeLesson(t, p.tutorToken, p.card.ID)
	hold := h.holdChargeAttendance(t, lesson)

	tick := h.tickInBackground(t)
	worker := h.database.AwaitDirectWaitersOn(t, hold.Row, 1)[0]
	pending := h.changeAbsence(p.tutorToken, lesson, p.card.ID, "absent_free")
	h.database.AwaitTransactionWaitersOf(t, worker, 1)
	hold.Release(t)
	awaitTick(t, tick)
	result := awaitAnswer(t, pending)

	h.mustAnswer(t, result, http.StatusOK)
	h.checkCharges(t, lesson, p.card.ID, p.card.ID, domain.LedgerShared, 1, 1)
}

func TestConcurrentMarksSerializeTheReversalAndReplacement(t *testing.T) {
	t.Parallel()
	h := newFlowHarnessForLockContention(t)
	h.at(t, firstLessonStart.Add(-time.Minute))
	p := h.activeStudentInAGroup(t)
	h.setChargePrice(t, p.card.ID)
	lesson := h.endedChargeLesson(t, p.tutorToken, p.card.ID)
	h.tick(t)
	hold := h.holdChargeAttendance(t, lesson)

	first := h.changeAbsence(p.tutorToken, lesson, p.card.ID, "absent_free")
	writer := h.database.AwaitDirectWaitersOn(t, hold.Row, 1)[0]
	second := h.changeAbsence(p.tutorToken, lesson, p.card.ID, "absent_charged")
	h.database.AwaitTransactionWaitersOf(t, writer, 1)
	hold.Release(t)
	a, b := awaitAnswer(t, first), awaitAnswer(t, second)

	h.mustAnswer(t, a, http.StatusOK)
	h.mustAnswer(t, b, http.StatusOK)
	h.checkCharges(t, lesson, p.card.ID, p.card.ID, domain.LedgerShared, 2, 1)
	if h.countRows(t, "SELECT count(*) FROM lesson_attendance WHERE lesson_id=$1::uuid AND mark='absent_charged'", lesson) != 1 {
		t.Fatal("the later attendance change was lost")
	}
}

func (h *authHarness) drainMeetingCleanup(t *testing.T) {
	t.Helper()
	cleanup := meetings.New(h.store, h.provider, domain.MeetingProviderFake, h.logger)
	lanes := []worker.Lane{{Name: domain.LaneProviderCall, Concurrency: 1, PerformMeetingRecovery: cleanup.Cleanup, Perform: h.lifecycle.CheckEndedHint}}
	w := worker.New(h.logger, h.clock, outbox.New(h.store, h.random, h.logger), lanes, nil, worker.DefaultTiming())
	if err := w.Tick(t.Context(), h.now(t)); err != nil {
		t.Fatal(err)
	}
}

func TestTwoConcurrentChargesStampOnlyTheFirstDownwardCrossing(t *testing.T) {
	t.Parallel()
	h := newFlowHarnessForLockContention(t)
	h.at(t, firstLessonStart.Add(-time.Minute))
	p := h.activeStudentInAGroup(t)
	h.exec(t, "UPDATE relationship_finance SET default_price=35000, low_balance_threshold=100 WHERE relationship_id=$1::uuid", p.card.ID)
	h.exec(t, `INSERT INTO ledger_entries (id,ledger_id,tutor_id,kind,amount,payment_date,created_at)
 SELECT id,id,tutor_id,'payment',1000,'2030-03-11',opened_at FROM ledgers WHERE origin_relationship_id=$1::uuid AND kind='shared'`, p.card.ID)
	first := h.endedChargeLesson(t, p.tutorToken, p.card.ID)
	h.drainMeetingCleanup(t)
	second := h.lessonAt(t, p.tutorToken, p.card.ID, firstLessonDate, "18:05")
	h.joined(t, p.tutorToken, second)
	h.mustAnswer(t, h.endCall(t, p.tutorToken, second), http.StatusOK)
	for _, lesson := range []string{first, second} {
		h.mustAnswer(t, h.putAttendance(t, p.tutorToken, lesson, p.card.ID, lesson, "absent_free"), http.StatusOK)
	}
	h.tick(t)
	hold := h.holdChargeAttendance(t, first)

	left := h.changeAbsence(p.tutorToken, first, p.card.ID, "absent_charged")
	writer := h.database.AwaitDirectWaitersOn(t, hold.Row, 1)[0]
	right := h.changeAbsence(p.tutorToken, second, p.card.ID, "absent_charged")
	h.database.AwaitTransactionWaitersOf(t, writer, 1)
	hold.Release(t)
	a, b := awaitAnswer(t, left), awaitAnswer(t, right)

	h.mustAnswer(t, a, http.StatusOK)
	h.mustAnswer(t, b, http.StatusOK)
	for _, lesson := range []string{first, second} {
		h.checkCharges(t, lesson, p.card.ID, p.card.ID, domain.LedgerShared, 1, 0)
	}
	if h.countRows(t, `SELECT count(*) FROM relationship_finance f JOIN ledger_entries e
 ON f.relationship_id=e.participant_relationship_id WHERE e.lesson_id=$1::uuid AND e.kind='charge'
 AND f.xmin=e.xmin AND f.tutor_crossed_at=e.created_at AND f.student_crossed_at=e.created_at`, first) != 1 {
		t.Fatal("both stamps must come from the first charge transaction, even at identical clock times")
	}
}

func (h *authHarness) checkChargeJobRan(t *testing.T) {
	t.Helper()
	if h.countRows(t, "SELECT count(*) FROM job_runs WHERE job=$1 AND last_result='ok'", string(domain.JobFinanceCharge)) != 1 {
		t.Fatal("charge job did not run successfully")
	}
}

func TestChargeSkipsADeletedTutorAwaitingPurge(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.at(t, firstLessonStart.Add(-time.Minute))
	tutor, card, lesson := h.invitedLesson(t)
	h.setChargePrice(t, card.ID)
	h.joined(t, tutor, lesson)
	h.mustAnswer(t, h.endCall(t, tutor, lesson), http.StatusOK)
	h.mustAnswer(t, h.deleteMe(t, tutor, accountPassword), http.StatusNoContent)

	h.tick(t)

	h.checkChargeJobRan(t)
	h.noLessonCharge(t, lesson)
	if h.countRows(t, "SELECT count(*) FROM lesson_attendance WHERE lesson_id=$1::uuid AND handled_at IS NULL", lesson) != 1 {
		t.Fatal("a deleted tutor's lesson must stay unhandled")
	}
}

func TestChargeRechecksDeletionAndMissingProfileAfterSelection(t *testing.T) {
	t.Parallel()
	for _, state := range []string{"purge started", "profile gone"} {
		t.Run(state, func(t *testing.T) {
			t.Parallel()
			h := newFlowHarnessForLockContention(t)
			_, card, lesson := h.invitedLesson(t)
			h.setChargePrice(t, card.ID)
			h.exec(t, `UPDATE lessons SET status='ended',ended_at=starts_at+interval '1 hour',attendance_written=true WHERE id=$1::uuid`, lesson)
			h.exec(t, `INSERT INTO lesson_attendance (lesson_id,tutor_id,relationship_id,tutor_only_at_freeze)
 SELECT id,tutor_id,relationship_id,true FROM lessons WHERE id=$1::uuid`, lesson)
			h.at(t, firstLessonEnd.Add(time.Hour))
			tutor := h.userID(t, tutorEmail).String()
			cleanup := []string{`UPDATE users SET state='deleted',deleted_at='2030-01-01' WHERE id=$1::uuid`}
			if state == "profile gone" {
				cleanup = append(cleanup,
					"DELETE FROM lesson_attendance WHERE tutor_id=$1::uuid",
					"DELETE FROM ledgers WHERE tutor_id=$1::uuid",
					"DELETE FROM relationship_finance WHERE tutor_id=$1::uuid",
					"DELETE FROM lessons WHERE tutor_id=$1::uuid",
					"DELETE FROM tutor_profiles WHERE user_id=$1::uuid",
				)
			}
			release := h.holdRowThenEach(t, "SELECT "+testdb.LockedRowPosition+" FROM tutor_profiles WHERE user_id=$1::uuid FOR UPDATE", tutor, cleanup)
			row := h.contested

			tick := h.tickInBackground(t)
			h.database.AwaitDirectWaitersOn(t, testdb.HeldRow{Holder: row.holder, Relation: row.relation, Page: row.page, Tuple: row.tuple}, 1)
			release()
			awaitTick(t, tick)

			h.checkChargeJobRan(t)
			h.noLessonCharge(t, lesson)
			if state == "purge started" {
				if h.countRows(t, "SELECT count(*) FROM lesson_attendance WHERE lesson_id=$1::uuid AND handled_at IS NULL", lesson) != 1 {
					t.Fatal("the worker handled a participant after tutor deletion")
				}
			} else if h.countRows(t, "SELECT count(*) FROM tutor_profiles WHERE user_id=$1::uuid", tutor) != 0 {
				t.Fatal("the selected tutor profile still exists")
			}
		})
	}
}

func TestChargeBatchDefersTheWholeGroupWhenOnlyOnePlaceRemains(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	other := h.linkedForChat(t, p.tutorToken, 10)
	h.changeGroupMembers(t, p.tutorToken, p.group.ID, []string{other.card}, nil)
	h.exec(t, "UPDATE groups SET default_price=20000 WHERE id=$1::uuid", p.group.ID)
	lesson := h.scheduled(t, p.tutorToken, groupLessonFor(p.group.ID, firstLessonDate, firstLessonLocal)).Lessons[0].ID
	h.exec2(t, `WITH earlier AS (
    INSERT INTO lessons (id,tutor_id,relationship_id,title,starts_at,duration_minutes,status,timezone,
                         created_at,updated_at,ended_at,attendance_written,free)
    SELECT gen_random_uuid(),tutor_id,$2::uuid,title,starts_at-n*interval '15 minutes',15,'ended',timezone,
           created_at,updated_at,starts_at-(n-1)*interval '15 minutes',true,true
    FROM lessons CROSS JOIN generate_series(1,99) AS series(n) WHERE id=$1::uuid
    RETURNING id,tutor_id,relationship_id
)
INSERT INTO lesson_attendance (lesson_id,tutor_id,relationship_id,tutor_only_at_freeze)
SELECT id,tutor_id,relationship_id,false FROM earlier`, lesson, p.card.ID)

	h.tickAt(t, firstLessonEnd.Add(domain.LessonEndGrace+time.Minute))
	handled := h.countRows(t, `SELECT count(*) FROM lesson_attendance WHERE relationship_id=$1::uuid
    AND handled_at IS NOT NULL AND handled_price IS NULL AND handled_free`, p.card.ID)
	deferred := h.countRows(t, `SELECT count(*) FROM lesson_attendance WHERE lesson_id=$1::uuid
    AND handled_at IS NULL AND handled_price IS NULL`, lesson)
	h.exec(t, "UPDATE groups SET default_price=35000 WHERE id=$1::uuid", p.group.ID)
	h.tickAt(t, h.now(t).Add(time.Minute))

	if handled != 99 || deferred != 2 {
		t.Fatalf("first pass handled %d free lessons and deferred %d group members", handled, deferred)
	}
	for _, card := range []string{p.card.ID, other.card} {
		h.checkCharges(t, lesson, card, card, domain.LedgerShared, 1, 0)
	}
}

func TestChargeBatchProcessesAnOversizedLessonAlone(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	next := h.scheduled(t, p.tutorToken, groupLessonFor(p.group.ID, firstLessonDate, firstLessonLocal)).Lessons[0].ID
	h.exec(t, `WITH earlier AS (
    INSERT INTO lessons (id,tutor_id,group_id,title,starts_at,duration_minutes,status,timezone,
                         created_at,updated_at,ended_at,attendance_written,free)
    SELECT gen_random_uuid(),tutor_id,group_id,title,starts_at-interval '1 hour',60,'ended',timezone,
           created_at,updated_at,starts_at,true,true FROM lessons WHERE id=$1::uuid
    RETURNING id,tutor_id,starts_at
 ), cards AS (
    INSERT INTO relationships (id,tutor_id,state,discard_reason,display_name,discarded_at,created_at,updated_at)
    SELECT gen_random_uuid(),tutor_id,'discarded','removed','Former member',starts_at,starts_at,starts_at
    FROM earlier CROSS JOIN generate_series(1,101)
    RETURNING id,tutor_id
 )
 INSERT INTO lesson_attendance (lesson_id,tutor_id,relationship_id,tutor_only_at_freeze)
 SELECT earlier.id,cards.tutor_id,cards.id,false FROM earlier CROSS JOIN cards`, next)

	h.tickAt(t, firstLessonEnd.Add(domain.LessonEndGrace+time.Minute))
	handled := h.countRows(t, "SELECT count(*) FROM lesson_attendance WHERE lesson_id<>$1::uuid AND handled_at IS NOT NULL AND handled_free", next)
	deferred := h.countRows(t, "SELECT count(*) FROM lesson_attendance WHERE lesson_id=$1::uuid AND handled_at IS NULL", next)
	h.tickAt(t, h.now(t).Add(time.Minute))

	if handled != 101 || deferred != 1 || h.countRows(t, "SELECT count(*) FROM lesson_attendance WHERE lesson_id=$1::uuid AND handled_at IS NOT NULL", next) != 1 {
		t.Fatalf("first pass handled %d earlier rows and deferred %d later rows", handled, deferred)
	}
}
