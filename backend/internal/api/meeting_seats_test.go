package api_test

import (
	"net/http"
	"testing"

	"ovc/backend/internal/domain"
)

func nineStudentSeats(t *testing.T) (*authHarness, visibilityParties, string) {
	t.Helper()
	h := newMeetingHarness(t)
	parties := h.visibilityParties(t)
	lesson := groupLesson(t, h, parties)
	h.joined(t, parties.tutorToken, lesson)
	h.changeGroupMembers(t, parties.tutorToken, parties.group, h.activeCards(t, parties.tutor, 12, 9), nil)
	h.joined(t, parties.studentToken, lesson)
	for id := byte(11); id <= 18; id++ {
		h.joined(t, h.studentToken(t, id), lesson)
	}
	return h, parties, lesson
}

func TestMeetingStudentSeatsLastPlace(t *testing.T) {
	t.Parallel()
	h, _, lesson := nineStudentSeats(t)
	a, b := h.studentToken(t, 19), h.studentToken(t, 20)
	gated, gate := h.gatedInstance(t)
	reached, release := gate.arm(t)
	pending := make(chan pendingAnswer, 1)

	go func() {
		result, err := h.trySendTo(gated, http.MethodPost, lessonRoute(lesson, "join"), a)
		pending <- pendingAnswer{result: result, err: err}
	}()
	awaitClosed(t, reached)
	last := h.joinCall(t, b, lesson)
	release()
	refused := awaitAnswer(t, pending)

	decodeJoin(t, last)
	expectRefusal(t, "a second request for the last seat", refused, http.StatusConflict, "meeting_full")
	if h.studentSeats(t, lesson) != 10 {
		t.Fatal("expected ten student seats")
	}
	for _, id := range h.rosterOf(t, lesson) {
		if id == (domain.UserID{19}) {
			t.Fatal("refused student added to roster")
		}
	}
}

func TestMeetingStudentSeatsReentry(t *testing.T) {
	t.Parallel()
	h, parties, lesson := nineStudentSeats(t)
	last := h.studentToken(t, 19)
	h.joined(t, last, lesson)

	tutor := h.joinCall(t, parties.tutorToken, lesson)
	first := h.joinCall(t, parties.studentToken, lesson)
	returning := h.joinCall(t, last, lesson)

	decodeJoin(t, tutor)
	decodeJoin(t, first)
	decodeJoin(t, returning)
	if h.studentSeats(t, lesson) != 10 {
		t.Fatal("re-entry changed the seat count")
	}
}

func TestMeetingStudentSeatsRemoval(t *testing.T) {
	t.Parallel()
	h, parties, lesson := nineStudentSeats(t)
	h.joined(t, h.studentToken(t, 19), lesson)
	waiting := h.studentToken(t, 20)
	h.changeGroupMembers(t, parties.tutorToken, parties.group, nil, []string{parties.card})

	removed := h.joinCall(t, parties.studentToken, lesson)
	beforePurge := h.joinCall(t, waiting, lesson)
	h.exec(t, "DELETE FROM lesson_participants WHERE account_id = $1::uuid", parties.student.String())
	afterPurge := h.joinCall(t, waiting, lesson)

	expectRefusal(t, "a removed member with a seat", removed, http.StatusNotFound, "not_found")
	expectRefusal(t, "a seat retained after removal", beforePurge, http.StatusConflict, "meeting_full")
	expectRefusal(t, "a seat retained after purge", afterPurge, http.StatusConflict, "meeting_full")
	if h.countRows(t, "SELECT count(seat_number) FROM meeting_student_seats JOIN meetings ON meetings.id = meeting_id WHERE meetings.lesson_id = $1::uuid AND participant_id IS NULL", lesson) != 1 {
		t.Fatal("purge did not anonymize exactly one seat")
	}
}

func TestMeetingStudentSeatsRestart(t *testing.T) {
	t.Parallel()
	h, parties, lesson := nineStudentSeats(t)
	h.joined(t, h.studentToken(t, 19), lesson)
	waiting := h.studentToken(t, 20)

	restarted := h.restartCall(t, parties.tutorToken, lesson)
	empty := h.studentSeats(t, lesson)
	admitted := h.joinCall(t, waiting, lesson)

	decodeJoin(t, restarted)
	decodeJoin(t, admitted)
	if empty != 0 || h.studentSeats(t, lesson) != 1 {
		t.Fatal("replacement meeting did not start with fresh seats")
	}
}

func (h *authHarness) studentSeats(t *testing.T, lesson string) int64 {
	t.Helper()
	return h.countRows(t, "SELECT count(seat_number) FROM meeting_student_seats JOIN meetings ON meetings.id = meeting_id WHERE meetings.lesson_id = $1::uuid", lesson)
}
