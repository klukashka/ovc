package api_test

import (
	"net/http"
	"testing"
	"time"
)

func TestWithdrawingACardCancelsItsFutureLessonsAsCardWithdrawn(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	_, card, past := h.invitedLesson(t)
	h.tickAt(t, firstLessonEnd.Add(31*time.Minute))
	token := h.relogin(t, tutorEmail)
	series := h.effectSeries(t, token, card.ID)
	single := h.lessonAt(t, token, card.ID, "2030-03-21", "14:00")
	at := h.now(t)
	queued := h.effectEmailsQueued(t)
	tutor := h.userID(t, tutorEmail)
	notifications := h.notificationRows(t, tutor)

	withdrawn := h.cardCall(t, token, http.MethodDelete, card.ID, "", "")

	h.mustAnswer(t, withdrawn, http.StatusNoContent)
	h.cancelledBy(t, append(lessonIDs(series.Lessons), single), "card_withdrawn", at)
	if !h.storedSeries(t, series.Series.ID).Ended {
		t.Fatal("withdrawal left the series open")
	}
	audience := lessonAudienceOf(t, h.lessonPage(t, token, past)).Audience
	if audience.Label != nil || audience.LabelKind == nil || *audience.LabelKind != removedStudent || h.lessonState(t, past) != "ended" {
		t.Fatalf("past lesson audience %+v", audience)
	}
	if h.effectEmailsQueued(t) != queued || h.notificationRows(t, tutor) != notifications {
		t.Fatal("withdrawal notified an account")
	}
	if h.countLogs(`"msg":"lessons.cancelled_by_effect"`, `"cause":"card_withdrawn"`, `"count":4`) != 1 {
		t.Fatal("missing withdrawal effect")
	}
}
