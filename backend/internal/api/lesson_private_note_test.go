package api_test

import (
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/domain"
)

func (h *authHarness) putLessonNote(t *testing.T, token, id, note string) response {
	t.Helper()
	return h.send(t, http.MethodPut, lessonsRoute+"/"+id+"/private-note", `{"note":`+jsonText(note)+"}", jsonCall(token))
}

func (h *authHarness) requireNoteValue(t *testing.T, token, id, value string) {
	t.Helper()
	result := h.lessonPage(t, token, id)
	h.mustAnswer(t, result, http.StatusOK)
	var body map[string]json.RawMessage
	if err := json.Unmarshal([]byte(result.body), &body); err != nil {
		t.Fatal(err)
	}
	if string(body["private_note"]) != value {
		t.Fatal("wrong private_note in lesson detail")
	}
}

func TestLessonPrivateNoteAtEveryStatus(t *testing.T) {
	t.Parallel()
	for _, status := range []string{"scheduled", "ended", "cancelled"} {
		t.Run(status, func(t *testing.T) {
			h := newAuthHarness(t)
			p := h.visibilityParties(t)
			lesson := h.scheduled(t, p.tutorToken, oneOffFor(p.card, mondaySeriesStart, "18:00")).Lessons[0]
			switch status {
			case "ended":
				h.exec2(t, "UPDATE lessons SET status = 'ended', ended_at = $2::timestamptz WHERE id = $1::uuid", lesson.ID, rfc3339(authStart))
			case "cancelled":
				h.cancelWithRoster(t, lesson.ID, p.student)
			}
			note := strings.Repeat("я", 1998) + "\n\t"

			result := h.putLessonNote(t, p.tutorToken, lesson.ID, note)

			h.mustAnswer(t, result, http.StatusNoContent)
			h.requireNoteValue(t, p.tutorToken, lesson.ID, jsonText(note))
			if decodeLesson(t, h.lessonPage(t, p.tutorToken, lesson.ID)).Version != lesson.Version {
				t.Fatal("note changed the lesson version")
			}
		})
	}
}

func TestLessonPrivateNoteIsLocalToTutorDetail(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.visibilityParties(t)
	lesson := h.scheduled(t, p.tutorToken, oneOffFor(p.card, mondaySeriesStart, "18:00")).Lessons[0]
	log := h.recordFrames(t)
	const marker = "private-lesson-sentinel"

	result := h.putLessonNote(t, p.tutorToken, lesson.ID, marker)

	h.mustAnswer(t, result, http.StatusNoContent)
	if frames := log.settle(t, h); len(frames) != 0 {
		t.Fatalf("note emitted %d frames", len(frames))
	}
	h.requireNoteValue(t, p.studentToken, lesson.ID, "null")
	for _, token := range []string{p.studentToken, p.tutorToken} {
		calendar := h.calendarCall(t, token, calendarFrom, calendarTo, "")
		h.mustAnswer(t, calendar, http.StatusOK)
		if !strings.Contains(calendar.body, lesson.ID) || strings.Contains(calendar.body, "private_note") || strings.Contains(calendar.body, marker) {
			t.Fatal("unexpected calendar projection")
		}
	}
}

func TestLessonPrivateNoteRefusals(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.visibilityParties(t)
	_, other := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 3, "another@example.test")
	lesson := h.scheduled(t, p.tutorToken, oneOffFor(p.card, mondaySeriesStart, "18:00")).Lessons[0]
	const marker = "private-note-log-marker"
	long := strings.Repeat("я", 2001)
	for name, c := range map[string]struct {
		token, note string
		status      int
	}{
		"student":               {p.studentToken, marker, http.StatusNotFound},
		"other":                 {other, marker, http.StatusNotFound},
		"length":                {p.tutorToken, long, http.StatusUnprocessableEntity},
		"length before scope":   {other, long, http.StatusUnprocessableEntity},
		"scope before controls": {other, marker + "\x00", http.StatusNotFound},
		"control":               {p.tutorToken, marker + "\x00", http.StatusUnprocessableEntity},
	} {
		t.Run(name, func(t *testing.T) {
			result := h.putLessonNote(t, c.token, lesson.ID, c.note)
			h.mustAnswer(t, result, c.status)
			if name == "control" && !slices.Equal(fieldsOf(t, result), []string{"body.note:invalid"}) {
				t.Fatalf("unexpected refusal %s", result.body)
			}
		})
	}
	h.requireNoteValue(t, p.tutorToken, lesson.ID, jsonText(""))
	if strings.Contains(h.logs.String(), marker) {
		t.Fatal("rejected note in logs")
	}
}

func TestLessonPrivateNoteLimit(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.visibilityParties(t)
	lesson := h.scheduled(t, p.tutorToken, oneOffFor(p.card, mondaySeriesStart, "18:00")).Lessons[0]
	const marker = "private-note-limit-marker"
	h.seedPrivateLessonNote(t, p.tutorToken, lesson.ID, marker)
	h.exec(t, "UPDATE rate_limit_counters SET count = 599 WHERE purpose = $1", string(domain.PurposeLessonPrivateNoteWrites))
	h.seedPrivateLessonNote(t, p.tutorToken, lesson.ID, "")

	result := h.putLessonNote(t, p.tutorToken, lesson.ID, marker)

	h.mustAnswer(t, result, http.StatusTooManyRequests)
	if result.headers.Get("Retry-After") == "" || strings.Contains(h.logs.String(), marker) {
		t.Fatal("missing retry delay or private content in logs")
	}
	h.requireNoteValue(t, p.tutorToken, lesson.ID, jsonText(""))
}

func TestLessonPrivateNoteRejectsDiscardedCards(t *testing.T) {
	t.Parallel()
	for _, reason := range []string{"withdrawn", "removed", "merged", "student_purged"} {
		t.Run(reason, func(t *testing.T) {
			h := newAuthHarness(t)
			p := h.visibilityParties(t)
			lesson := h.scheduled(t, p.tutorToken, oneOffFor(p.card, mondaySeriesStart, "18:00")).Lessons[0]
			h.exec2(t, "UPDATE relationships SET state = 'discarded', discard_reason = $2, discarded_at = updated_at WHERE id = $1::uuid", p.card, reason)

			result := h.putLessonNote(t, p.tutorToken, lesson.ID, "unused")

			h.mustAnswer(t, result, http.StatusNotFound)
		})
	}
}

func TestLessonPrivateNoteSurvivesOccurrenceAndSeriesEdits(t *testing.T) {
	t.Parallel()
	for _, scope := range []string{"this", "following"} {
		t.Run(scope, func(t *testing.T) {
			h := newAuthHarness(t)
			p := h.visibilityParties(t)
			lessons := h.mondays(t, p.tutorToken, p.card, 3).Lessons
			h.seedPrivateLessonNote(t, p.tutorToken, lessons[1].ID, "keep")
			patch := thisLesson(1)
			if scope == "following" {
				patch = following(1)
			}

			result := h.editLesson(t, p.tutorToken, lessons[1].ID, patch.titled(newLessonTitle))

			decodeChanged(t, result)
			h.requireNoteValue(t, p.tutorToken, lessons[1].ID, jsonText("keep"))
			h.requireNoteValue(t, p.tutorToken, lessons[2].ID, jsonText(""))
		})
	}
}

func TestHorizonStartsNewLessonsWithoutPrivateNotes(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.visibilityParties(t)
	series := h.mondaySeries(t, p.tutorToken, p.card)
	h.exec(t, "UPDATE lessons SET private_note = 'keep' WHERE series_id = $1::uuid", series)

	h.tickAt(t, authStart.Add(7*24*time.Hour))

	lessons := h.seriesLessons(t, series)
	if len(lessons) != 13 {
		t.Fatalf("got %d lessons", len(lessons))
	}
	id, _, _ := strings.Cut(lessons[12], "@")
	h.requireNoteValue(t, p.tutorToken, id, jsonText(""))
}
