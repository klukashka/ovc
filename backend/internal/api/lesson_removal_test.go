package api_test

import (
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"testing"

	"ovc/backend/internal/domain"
)

func (h *authHarness) checkReplacementLesson(t *testing.T, card, lesson string) {
	t.Helper()
	var audience string
	if err := h.database.Pool.QueryRow(t.Context(), "SELECT relationship_id::text FROM lessons WHERE id = $1::uuid", lesson).Scan(&audience); err != nil {
		t.Fatal(err)
	}
	stored := h.storedLesson(t, lesson)
	if audience != card || stored.Status != "scheduled" || stored.Cause != nil || stored.Cancelled != nil || stored.Version != 2 || len(h.rosterOf(t, lesson)) != 0 {
		t.Fatalf("lesson %s on card %s, want %s with empty roster, stored %+v", lesson, audience, card, stored)
	}
}

func (h *authHarness) checkReplacementLessons(t *testing.T, card string, series createdLessons, oneOff string) {
	t.Helper()
	h.checkReplacementLesson(t, card, oneOff)
	split := h.handOverSeriesID(t, series.Series.ID, card)
	if !h.storedSeries(t, series.Series.ID).Ended {
		t.Fatal("the original series is still open")
	}
	for _, lesson := range series.Lessons {
		h.checkReplacementLesson(t, card, lesson.ID)
		if id := h.storedLesson(t, lesson.ID).SeriesID; id == nil || *id != split {
			t.Fatalf("lesson %s is not on the split series %s", lesson.ID, split)
		}
	}
}

func TestEveryDiscardOfAProvisionalLinkHandsItsLessonsToTheNewCard(t *testing.T) {
	t.Parallel()
	for name, path := range discardPaths() {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			h := newAuthHarness(t)
			link := path.link(t, h)
			series := h.effectSeries(t, link.tutorToken, link.card)
			oneOff := h.lessonAt(t, link.tutorToken, link.card, effectSeriesDate, "14:00")
			past := h.pastLessonWithNote(t, link.card)
			h.seedPrivateLessonNote(t, link.tutorToken, oneOff, "Keep on replacement")
			token := path.ready(t, h, link)
			recipient := link.student
			if path.deleted {
				recipient = link.tutor
			}
			before := h.notificationRows(t, link.tutor) + h.notificationRows(t, link.student)
			frames := h.recordFrames(t)

			path.discard(t, h, link, token)

			const marker = 0xf2
			h.entityChanged(t, []domain.UserID{recipient}, marker)
			sent := frames.settle(t, h)
			if !hasFrame(sent, recipient, domain.EntityRelationship, (domain.EntityID{marker}).String()) {
				t.Fatalf("missing sentinel for %s", recipient)
			}
			fresh := h.onlyNewCard(t, link.tutor)
			h.checkReplacementLessons(t, fresh, series, oneOff)
			h.checkCardLessonNote(t, past, link.card, "")
			h.checkCardLessonNote(t, oneOff, fresh, "Keep on replacement")
			for _, lesson := range append(lessonIDs(series.Lessons), oneOff) {
				if hasFrame(sent, link.student, domain.EntityLesson, lesson) || !hasFrame(sent, link.tutor, domain.EntityLesson, lesson) {
					t.Fatalf("lesson %s, tutor frames %v, student frames %v", lesson, framesTo(sent, link.tutor), framesTo(sent, link.student))
				}
			}
			after := h.notificationRows(t, link.tutor) + h.notificationRows(t, link.student)
			if h.rosterRowsOf(t, link.student) != 0 || h.effectEmailsQueued(t) != 0 || after > before {
				t.Fatal("the discard kept roster rows or queued lesson mail or notifications")
			}
			if h.countLogs(`"msg":"lessons.handed_over"`, `"cause":"removal"`, `"count":4`, `"series_split":1`, fresh, link.card) != 1 ||
				h.countLogs(`"msg":"lessons.cancelled_by_effect"`, `"cause":"provisional_removed"`) != 0 {
				t.Fatal("expected a hand-over of four lessons and one series without cancellation")
			}
		})
	}
}

func TestTheNewCardsLessonsReachTheAccountThatAcceptsIt(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	link := seededProvisionalLink(t, h)
	series := h.effectSeries(t, link.tutorToken, link.card)
	fresh := decodeRemoval(t, h.removeStudent(t, link.tutorToken, link.card)).NewCard
	_, student := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 2, studentEmail)
	invitation := linkToken(t, fresh.Invitation)

	result := h.acceptSignedIn(t, student, invitation)

	accepted := acceptedTutor(t, result)
	ids := calendarIDs(h.calendarOf(t, student, calendarFrom, calendarTo))
	if accepted.RelationshipID != fresh.ID || accepted.State != "active" || !slices.Equal(ids, lessonIDs(series.Lessons)) {
		t.Fatalf("accepted %+v, calendar %v", accepted, ids)
	}
}

func TestStopStudyingWaitsForTheTutorsProfileBeforeHandingOver(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	link := squattedLink(t, h)
	series := h.effectSeries(t, link.tutorToken, link.card)
	oneOff := h.lessonAt(t, link.tutorToken, link.card, effectSeriesDate, "14:00")
	student := accessToken(t, h.login(t, memberEmail(provisionalStudent), newcomerPassword))
	release := h.holdTutorProfile(t, link.tutor)
	stop := h.sendInBackground(http.MethodPost, tutorsPath+link.card+"/end", "", jsonCall(student))
	h.waitForLockWaiters(t, 1)

	release()

	h.mustAnswer(t, awaitAnswer(t, stop), http.StatusNoContent)
	h.checkReplacementLessons(t, h.onlyNewCard(t, link.tutor), series, oneOff)
}

func TestTheHandOverLogsIdentifiersAndCountsOnly(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	link := squattedLink(t, h)
	h.effectSeries(t, link.tutorToken, link.card)

	result := h.removeStudent(t, link.tutorToken, link.card)

	h.mustAnswer(t, result, http.StatusOK)
	fresh := decodeRemoval(t, result).NewCard
	found := 0
	for line := range strings.SplitSeq(h.logs.String(), "\n") {
		if !strings.Contains(line, `"msg":"lessons.handed_over"`) {
			continue
		}
		found++
		assertNotLogged(t, line, lessonTitle, cardName, tutorEmail, memberEmail(provisionalStudent))
		var event struct {
			Time      string `json:"time"`
			Level     string `json:"level"`
			Message   string `json:"msg"`
			RequestID string `json:"request_id"`
			UserID    string `json:"user_id"`
			Role      string `json:"role"`
			Tutor     string `json:"tutor_id"`
			Source    string `json:"relationship_id"`
			Target    string `json:"to_relationship_id"`
			Cause     string `json:"cause"`
			Count     int    `json:"count"`
			Series    int    `json:"series_split"`
		}
		decoder := json.NewDecoder(strings.NewReader(line))
		decoder.DisallowUnknownFields()
		if err := decoder.Decode(&event); err != nil {
			t.Fatal(err)
		}
		if event.Level != "INFO" || event.Tutor != link.tutor.String() || event.Source != link.card ||
			event.Target != fresh.ID || event.Cause != "removal" || event.Count != 3 || event.Series != 1 {
			t.Fatal("the hand-over record has the wrong identifiers, cause, level or counts")
		}
	}
	if found != 1 {
		t.Fatalf("found %d hand-over records", found)
	}
}
