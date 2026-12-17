package api_test

import (
	"net/http"
	"testing"
	"time"

	"ovc/backend/internal/domain"
)

func TestNoLessonFrameReachesAProvisionalLink(t *testing.T) {
	t.Parallel()
	for _, action := range []string{"schedule", "move", "cancel"} {
		t.Run(action, func(t *testing.T) { checkLessonFrame(t, action, false) })
	}
}

func TestLessonFramesReachAConfirmedLink(t *testing.T) {
	t.Parallel()
	for _, action := range []string{"schedule", "move", "cancel", "material"} {
		t.Run(action, func(t *testing.T) { checkLessonFrame(t, action, true) })
	}
}

func TestCreatingAndEditingAProvisionalLinksLessonSignalsOnlyTheTutor(t *testing.T) {
	t.Parallel()
	checkLessonFrame(t, "material", false)
}

func checkLessonFrame(t *testing.T, action string, confirmed bool) {
	t.Helper()
	h := newAuthHarness(t)
	link := squattedLink(t, h)
	var lesson, material string
	if action != "schedule" {
		lesson = h.lessonAt(t, link.tutorToken, link.card, firstLessonDate, firstLessonLocal)
	}
	if action == "material" {
		material = h.libraryMaterial(t, link.tutor, link.tutorToken, 1, lessonMaterialTitle).ID
	}
	if confirmed {
		h.confirmLessonStudent(t)
	}
	frames := h.recordFrames(t)

	switch action {
	case "schedule":
		lesson = h.lessonAt(t, link.tutorToken, link.card, firstLessonDate, firstLessonLocal)
	case "move":
		h.mustAnswer(t, h.editLesson(t, link.tutorToken, lesson, thisLesson(1).startingAt("19:00")), http.StatusOK)
	case "cancel":
		h.mustAnswer(t, h.cancelCall(t, link.tutorToken, lesson, "this", 1), http.StatusOK)
	case "material":
		h.attached(t, link.tutorToken, lesson, 1, material)
	}
	sent := frames.settle(t, h)

	if !hasFrame(sent, link.tutor, domain.EntityLesson, lesson) || hasFrame(sent, link.student, domain.EntityLesson, lesson) != confirmed || (!confirmed && len(framesTo(sent, link.student)) != 0) {
		t.Fatalf("%s sent tutor frames %v and student frames %v", action, framesTo(sent, link.tutor), framesTo(sent, link.student))
	}
	var moved, cancelled int64
	if confirmed && action == "move" {
		moved = 1
	}
	if confirmed && action == "cancel" {
		cancelled = 1
	}
	if h.outboxKeysOf(t, domain.EventLessonMoved) != moved || h.outboxKeysOf(t, domain.EventLessonCancelled) != cancelled {
		t.Fatalf("%s queued unexpected lesson changes", action)
	}
}

func TestAMaterialChangeOfARosteredLessonReachesNoProvisionalLink(t *testing.T) {
	t.Parallel()
	checkHistoricalLessonFrame(t, false)
}

func TestAMaterialChangeOfARosteredLessonReachesNoReclaimPendingLink(t *testing.T) {
	t.Parallel()
	checkHistoricalLessonFrame(t, true)
}

func checkHistoricalLessonFrame(t *testing.T, reclaim bool) {
	t.Helper()
	h := newAuthHarness(t)
	link := squattedLink(t, h)
	lesson := h.lessonAt(t, link.tutorToken, link.card, underWayDate, "13:00")
	h.tickAt(t, statusJobEndsLesson)
	h.historicalRoster(t, link.student, lesson)
	if reclaim {
		h.reclaimed(t, memberEmail(provisionalStudent))
	}
	token := h.tutorToken(t)
	material := h.libraryMaterial(t, link.tutor, token, 1, lessonMaterialTitle)
	version := decodeLesson(t, h.lessonPage(t, token, lesson)).Version
	frames := h.recordFrames(t)

	h.attached(t, token, lesson, version, material.ID)
	sent := frames.settle(t, h)

	if h.lessonState(t, lesson) != "ended" || len(h.rosterOf(t, lesson)) != 1 || !hasFrame(sent, link.tutor, domain.EntityLesson, lesson) || len(framesTo(sent, link.student)) != 0 {
		t.Fatalf("historical material change sent tutor frames %v and student frames %v", framesTo(sent, link.tutor), framesTo(sent, link.student))
	}
}

func TestEndingALessonOpenedBeforeConfirmationStillSignalsOnlyTheTutor(t *testing.T) {
	t.Parallel()
	for _, source := range []string{"tutor", "worker"} {
		t.Run(source, func(t *testing.T) {
			t.Parallel()
			h := newAuthHarness(t)
			h.at(t, firstLessonStart.Add(-5*time.Minute))
			link := squattedLink(t, h)
			lesson := h.lessonAt(t, link.tutorToken, link.card, firstLessonDate, firstLessonLocal)
			h.joined(t, link.tutorToken, lesson)
			h.confirmLessonStudent(t)
			frames := h.recordFrames(t)

			if source == "tutor" {
				h.mustAnswer(t, h.endCall(t, link.tutorToken, lesson), http.StatusOK)
			} else {
				h.tickAt(t, firstLessonEnd.Add(31*time.Minute))
			}
			sent := frames.settle(t, h)

			if h.lessonState(t, lesson) != "ended" || !hasFrame(sent, link.tutor, domain.EntityLesson, lesson) || hasFrame(sent, link.student, domain.EntityLesson, lesson) {
				t.Fatalf("lesson state %s, tutor frames %v, student frames %v", h.lessonState(t, lesson), framesTo(sent, link.tutor), framesTo(sent, link.student))
			}
		})
	}
}
