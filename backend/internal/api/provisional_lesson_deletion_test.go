package api_test

import (
	"encoding/json"
	"net/http"
	"slices"
	"testing"
	"time"

	"ovc/backend/internal/domain"
)

func TestTutorDeletionKeepsALiveLessonHiddenFromAStudentWhoConfirmedAfterItStarted(t *testing.T) {
	t.Parallel()
	checkTutorDeletionLessonFrame(t, false)
}

func TestTutorDeletionSignalsALiveLessonToAStudentWhoConfirmedBeforeItStarted(t *testing.T) {
	t.Parallel()
	checkTutorDeletionLessonFrame(t, true)
}

func checkTutorDeletionLessonFrame(t *testing.T, confirmedBeforeStart bool) {
	t.Helper()
	h := newLiveHarness(t, liveTuning{})
	h.at(t, firstLessonStart.Add(-5*time.Minute))
	link := squattedLink(t, h.authHarness)
	lesson := h.lessonAt(t, link.tutorToken, link.card, firstLessonDate, firstLessonLocal)
	var student string
	if confirmedBeforeStart {
		student = h.confirmLessonStudent(t)
	}
	h.joined(t, link.tutorToken, lesson)
	if !confirmedBeforeStart {
		student = h.confirmLessonStudent(t)
	}
	roster := h.rosterOf(t, lesson)
	socket := h.connect(t, student)
	h.lessonFramesUntilSentinel(t, socket, link.student, 0x94)

	deleted := h.deleteMe(t, link.tutorToken, accountPassword)
	lessons := h.lessonFramesUntilSentinel(t, socket, link.student, 0x95)

	h.mustAnswer(t, deleted, http.StatusNoContent)
	if h.lessonState(t, lesson) != "ended" || h.closeReason(t, lesson) != string(domain.MeetingCloseTutorEnd) {
		t.Fatal("deleting the tutor did not end the live lesson and close its room")
	}
	if slices.Contains(roster, link.student) != confirmedBeforeStart {
		t.Fatalf("unexpected roster before tutor deletion: %v", roster)
	}
	var expected []string
	if confirmedBeforeStart {
		expected = []string{lesson}
	}
	if !slices.Equal(lessons, expected) {
		t.Fatalf("received lesson changes %v, want %v", lessons, expected)
	}
}

func (h *liveHarness) lessonFramesUntilSentinel(t *testing.T, socket *socketClient, student domain.UserID, marker byte) []string {
	t.Helper()
	h.entityChanged(t, []domain.UserID{student}, marker)
	var lessons []string
	for {
		frame, closed := socket.next(t)
		if closed != 0 {
			t.Fatalf("student socket closed before the sentinel with %d", closed)
		}
		if frame.Type != domain.FrameEntityChanged {
			continue
		}
		if sentinelPayload(t, frame, domain.EntityID{marker}) {
			return lessons
		}
		var payload struct {
			Kind domain.EntityKind `json:"kind"`
			ID   string            `json:"id"`
		}
		if err := json.Unmarshal(frame.Payload, &payload); err != nil {
			t.Fatal(err)
		}
		if payload.Kind == domain.EntityLesson {
			lessons = append(lessons, payload.ID)
		}
	}
}
