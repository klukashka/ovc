package api_test

import (
	"net/http"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/testdb"
)

const attendanceKey = "attendance-private-key!~"
const absentBody = `{"mark":"absent_free","reason":"illness"}`

func attendancePath(lesson, card string) string {
	return financeRoot + "lessons/" + lesson + "/attendance/" + card
}

func attendanceHeaders(token, key string) map[string]string {
	headers := jsonCall(token)
	if key != "" {
		headers["Idempotency-Key"] = key
	}
	return headers
}

func (h *authHarness) putAttendance(t *testing.T, token, lesson, card, key, mark string) response {
	t.Helper()
	body := `{"mark":"` + mark + `","reason":"illness"}`
	if mark == domain.AttendancePresent {
		body = `{"mark":"present"}`
	}
	return h.send(t, http.MethodPut, attendancePath(lesson, card), body, attendanceHeaders(token, key))
}

func anotherTutorsAttendance(t *testing.T, h *authHarness) (response, response) {
	t.Helper()
	p := h.activeStudentInAGroup(t)
	other, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 3, "other-tutor@example.org")
	h.shareStudentWith(t, other, p.student)
	lesson := h.scheduled(t, p.tutorToken, oneOffFor(p.card.ID, firstLessonDate, firstLessonLocal)).Lessons[0]
	h.cancelledThis(t, p.tutorToken, lesson)

	foreign := h.putAttendance(t, token, lesson.ID, p.card.ID, attendanceKey, domain.AttendanceAbsentFree)
	random := h.putAttendance(t, token, randomCardID, randomCardID, attendanceKey, domain.AttendanceAbsentFree)
	return foreign, random
}

func TestAttendanceReplaysOriginalEntriesWithCurrentMarkAndKeepsOneCharge(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	token, card, lesson := h.invitedLesson(t)
	h.mustAnswer(t, h.send(t, http.MethodPatch, financeRoot+"lessons/"+lesson+"/price", financeLessonBody, jsonCall(token)), http.StatusOK)
	ledger := h.ledgerOfOrigin(t, card.ID, domain.LedgerTutorOnly)
	h.exec(t, `INSERT INTO ledger_entries (id,ledger_id,tutor_id,kind,amount,payment_date,note,created_at)
        SELECT '016862bd-fbbd-46f1-987e-66e8b8bdc23f',id,tutor_id,'payment',57283619,'2030-03-10','Private payment note','2030-03-10T15:00:00Z'
        FROM ledgers WHERE id=$1::uuid`, ledger)
	start := len(h.logs.String())
	h.tickAt(t, firstLessonEnd.Add(31*time.Minute))
	token = h.relogin(t, tutorEmail)
	initial := h.putAttendance(t, token, lesson, card.ID, attendanceKey, domain.AttendanceAbsentFree)
	replacement := h.putAttendance(t, token, lesson, card.ID, "present-again", domain.AttendancePresent)

	replay := h.send(t, http.MethodPut, attendancePath(lesson, card.ID), `{ "reason": "illness", "mark": "absent_free" }`, attendanceHeaders(token, attendanceKey))

	first := decodeInto[schemas.AttendanceResult](t, initial)
	second := decodeInto[schemas.AttendanceResult](t, replacement)
	result := decodeInto[schemas.AttendanceResult](t, replay)
	if first.Mark != domain.AttendanceAbsentFree || len(first.Entries) != 1 || first.Entries[0].Kind != "reversal" ||
		second.Mark != domain.AttendancePresent || len(second.Entries) != 1 || second.Entries[0].Kind != "charge" ||
		result.Mark != second.Mark || result.Reason != nil || len(result.Entries) != 1 || result.Entries[0].ID != first.Entries[0].ID {
		t.Fatalf("initial %s, replacement %s, replay %s", initial.body, replacement.body, replay.body)
	}
	if h.countRows(t, `SELECT count(*) FROM ledger_entries e WHERE e.lesson_id=$1::uuid AND e.kind='charge'
        AND NOT EXISTS (SELECT 1 FROM ledger_entries r WHERE r.reversed_entry_id=e.id)`, lesson) != 1 ||
		h.countRows(t, "SELECT count(*) FROM ledger_entries WHERE ledger_id=$1::uuid", ledger) != 4 {
		t.Fatal("replay changed the ledger")
	}
	logs := h.logs.String()[start:]
	if strings.Count(logs, `"msg":"finance.mark_changed"`) != 2 || h.countLogs(`"msg":"job.run"`, `"job":"finance.charge"`, `"batch_size":1`) != 1 {
		t.Fatal("unexpected number of mark writes or charge runs")
	}
	for _, private := range []string{"23186745", "57283619", "Private payment note", cardName, studentEmail, attendanceKey, "illness", "present-again"} {
		if strings.Contains(logs, private) {
			t.Fatal("private data in attendance or worker diagnostics")
		}
	}
}

func TestAttendanceChecksScopeBeforeKeyAndBindsLessonAndBody(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	token, card, lesson := h.invitedLesson(t)
	second := h.lessonAt(t, token, card.ID, "2030-03-11", "19:00")
	unrelated := h.newCard(t, token, "Another card", "")
	h.tickAt(t, firstLessonEnd.Add(2*time.Hour))
	token = h.relogin(t, tutorEmail)
	h.mustAnswer(t, h.putAttendance(t, token, lesson, card.ID, attendanceKey, domain.AttendanceAbsentFree), http.StatusOK)

	for _, tc := range []struct {
		lesson, card, body string
		status             int
		code               string
	}{
		{lesson, card.ID, `{"mark":"absent_free","reason":"holiday"}`, http.StatusConflict, "idempotency_key_reused"},
		{lesson, card.ID, `{"mark":"present"}`, http.StatusConflict, "idempotency_key_reused"},
		{second, card.ID, absentBody, http.StatusConflict, "idempotency_key_reused"},
		{lesson, unrelated.ID, absentBody, http.StatusNotFound, "not_found"},
		{lesson, randomCardID, absentBody, http.StatusNotFound, "not_found"},
	} {
		result := h.send(t, http.MethodPut, attendancePath(tc.lesson, tc.card), tc.body, attendanceHeaders(token, attendanceKey))

		assertRefused(t, "reused attendance key", result, tc.status, tc.code)
	}
}

func TestAttendanceRejectsLessonsWithoutAttendanceRows(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	token, card, lesson := h.invitedLesson(t)
	old := h.lessonAt(t, token, card.ID, "2030-03-12", firstLessonLocal)
	h.cancelLesson(t, old)

	for _, id := range []string{lesson, old} {
		result := h.putAttendance(t, token, id, card.ID, attendanceKey, domain.AttendanceAbsentFree)

		assertRefused(t, "missing attendance", result, http.StatusConflict, "not_editable")
	}
}

func TestAttendanceValidatesKeyMarkAndReasonBeforeRecordingARequest(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	token, card, lesson := h.invitedLesson(t)
	h.tickAt(t, firstLessonEnd.Add(31*time.Minute))
	token = h.relogin(t, tutorEmail)
	path := attendancePath(lesson, card.ID)

	for _, tc := range []struct{ key, body string }{
		{"", absentBody},
		{"contains spaces", absentBody},
		{strings.Repeat("a", 201), absentBody},
		{attendanceKey, `{"mark":"skipped"}`},
		{attendanceKey, `{"mark":"absent_charged"}`},
		{attendanceKey, `{"mark":"absent_free","reason":"other"}`},
		{attendanceKey, `{"mark":"present","reason":"illness"}`},
	} {
		result := h.send(t, http.MethodPut, path, tc.body, attendanceHeaders(token, tc.key))

		assertRefused(t, "invalid attendance request", result, http.StatusUnprocessableEntity, "validation_failed")
	}
	if h.countRows(t, "SELECT count(*) FROM finance_requests WHERE caller_id=$1::uuid", h.userID(t, tutorEmail).String()) != 0 {
		t.Fatal("a refused change consumed a request key")
	}
}

func TestAttendanceReplayRefusesABlockedTutor(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	h.at(t, firstLessonStart.Add(-time.Minute))
	token, card, lesson := h.invitedLesson(t)
	h.joined(t, token, lesson)
	h.mustAnswer(t, h.putAttendance(t, token, lesson, card.ID, attendanceKey, domain.AttendanceAbsentFree), http.StatusOK)
	if _, err := h.store.Repositories().Users.Block(t.Context(), h.userID(t, tutorEmail), h.now(t)); err != nil {
		t.Fatal(err)
	}

	result := h.putAttendance(t, token, lesson, card.ID, attendanceKey, domain.AttendanceAbsentFree)

	assertRefused(t, "attendance replay after block", result, http.StatusForbidden, "account_blocked")
}

func TestAttendanceReplayRechecksTheSessionUnderTheProfileLock(t *testing.T) {
	t.Parallel()
	h := newFlowHarnessForLockContention(t)
	h.at(t, firstLessonStart.Add(-time.Minute))
	token, card, lesson := h.invitedLesson(t)
	h.joined(t, token, lesson)
	h.mustAnswer(t, h.putAttendance(t, token, lesson, card.ID, attendanceKey, domain.AttendanceAbsentFree), http.StatusOK)
	tutor := h.userID(t, tutorEmail)
	hold := h.database.HoldRow(t, "SELECT "+testdb.LockedRowPosition+" FROM tutor_profiles WHERE user_id=$1::uuid FOR UPDATE", tutor.String())

	pending := h.sendInBackground(http.MethodPut, attendancePath(lesson, card.ID), absentBody, attendanceHeaders(token, attendanceKey))
	h.database.AwaitDirectWaitersOn(t, hold.Row, 1)
	if err := revokeSession(h, tutor, token); err != nil {
		t.Fatal(err)
	}
	hold.Release(t)

	assertRefused(t, "attendance replay after logout", awaitAnswer(t, pending), http.StatusUnauthorized, "unauthenticated")
}

func TestFinanceRequestCleanupKeepsTheThirtyDayBoundary(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	tutor, _ := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	_, err := h.database.Pool.Exec(t.Context(), `
        INSERT INTO finance_requests (caller_id,route,key,request_sha256,result_ids,created_at)
        SELECT $1::uuid, 'attendance', label, decode(repeat('01',32),'hex'), '{}'::uuid[], $2::timestamptz + delta
        FROM (VALUES ('old',interval '-1 second'),('boundary',interval '0 seconds'),('recent',interval '1 second')) AS times(label,delta)`,
		tutor, authStart.Add(-30*24*time.Hour))
	if err != nil {
		t.Fatal(err)
	}

	h.tick(t)

	if h.countRows(t, `SELECT count(*) FROM finance_requests WHERE caller_id=$1::uuid AND key IN ('boundary','recent')`, tutor.String()) != 2 ||
		h.countRows(t, `SELECT count(*) FROM finance_requests WHERE caller_id=$1::uuid AND key='old'`, tutor.String()) != 0 ||
		h.countLogs(`"msg":"job.run"`, `"job":"finance.requests_cleanup"`, `"batch_size":1`) != 1 {
		t.Fatal("cleanup must remove only requests older than thirty days")
	}
}

func TestAttendanceRechecksAnEndedRelationshipAndLogsOnlyChanges(t *testing.T) {
	h := newFlowHarnessForLockContention(t)
	h.at(t, firstLessonStart.Add(-time.Minute))
	p := h.activeStudentInAGroup(t)
	lesson := h.endedChargeLesson(t, p.tutorToken, p.card.ID)
	release := h.holdRowThen(t, "SELECT "+lockedRowPosition+" FROM relationships WHERE id=$1::uuid FOR UPDATE", p.card.ID, endRelationship)

	pending := h.changeAbsence(p.tutorToken, lesson, p.card.ID, "absent_free")
	h.waitForLockWaiters(t, 1)
	release()
	a := awaitAnswer(t, pending)
	b := h.putAttendance(t, p.tutorToken, lesson, p.card.ID, "another-key", "absent_free")

	h.mustAnswer(t, a, http.StatusOK)
	h.mustAnswer(t, b, http.StatusOK)
	if h.countLogs(`"msg":"finance.mark_changed"`) != 1 {
		t.Fatal("expected one mark change across the retry and identical write")
	}
}
