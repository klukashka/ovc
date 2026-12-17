package api_test

import (
	"errors"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/meetings"
)

func (h *authHarness) historicalRoster(t *testing.T, student domain.UserID, lessons ...string) {
	t.Helper()
	for _, lesson := range lessons {
		if err := h.store.Repositories().Lessons.FreezeRoster(t.Context(), identifierBytes(t, lesson), []domain.UserID{student}, h.now(t)); err != nil {
			t.Fatal(err)
		}
	}
}

func (h *authHarness) confirmLessonStudent(t *testing.T) string {
	t.Helper()
	email := memberEmail(provisionalStudent)
	token := accessToken(t, h.login(t, email, newcomerPassword))
	h.mustAnswer(t, h.confirmInOwnBrowser(t, email, token), http.StatusOK)
	return accessToken(t, h.login(t, email, newcomerPassword))
}

func TestTheJoinRuleRefusesAProvisionalLink(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	link := squattedLink(t, h)
	lesson := h.lessonAt(t, link.tutorToken, link.card, firstLessonDate, firstLessonLocal)
	h.joined(t, link.tutorToken, lesson)
	h.historicalRoster(t, link.student, lesson)
	token := accessToken(t, h.login(t, memberEmail(provisionalStudent), newcomerPassword))
	principal, err := h.accounts.Authenticate(t.Context(), token)
	if err != nil {
		t.Fatal(err)
	}
	actor := meetings.Actor{UserID: principal.UserID, SessionID: principal.SessionID, Role: principal.Role}

	_, err = h.lifecycle.Join(t.Context(), actor, identifierBytes(t, lesson))

	if !errors.Is(err, meetings.ErrNotFound) || h.slots(t, domain.PurposeMeetingJoin, link.student, domain.MeetingJoinWindow) != 0 {
		t.Fatalf("join error %v, want not found without reserving a join", err)
	}
}

func TestALessonThatWentLiveWhileProvisionalStaysTutorOnlyAfterActivation(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	h.at(t, firstLessonStart.Add(-5*time.Minute))
	link := squattedLink(t, h)
	lesson := h.lessonAt(t, link.tutorToken, link.card, firstLessonDate, firstLessonLocal)
	h.joined(t, link.tutorToken, lesson)
	student := h.confirmLessonStudent(t)

	page := h.lessonPage(t, student, lesson)
	join := h.joinCall(t, student, lesson)
	calendar := h.calendarOf(t, student, calendarFrom, calendarTo)

	expectRefusal(t, "lesson page", page, http.StatusNotFound, "not_found")
	expectRefusal(t, "joining a lesson without a roster entry", join, http.StatusNotFound, "not_found")
	if h.lessonState(t, lesson) != "live" || len(h.rosterOf(t, lesson)) != 0 || len(calendar.Items) != 0 || h.slots(t, domain.PurposeMeetingJoin, link.student, domain.MeetingJoinWindow) != 0 {
		t.Fatal("a live lesson without a roster entry must remain tutor-only")
	}
}

func TestARosterFrozenWhileProvisionalHasNoRowForTheLink(t *testing.T) {
	t.Parallel()
	for _, state := range []string{"live", "ended", "cancelled"} {
		t.Run(state, func(t *testing.T) {
			t.Parallel()
			h := newAuthHarness(t)
			h.at(t, firstLessonStart.Add(-5*time.Minute))
			link := squattedLink(t, h)
			lesson := h.lessonAt(t, link.tutorToken, link.card, firstLessonDate, firstLessonLocal)
			frames := h.recordFrames(t)

			switch state {
			case "live":
				h.joined(t, link.tutorToken, lesson)
			case "ended":
				h.tickAt(t, firstLessonEnd.Add(31*time.Minute))
			case "cancelled":
				h.mustAnswer(t, h.cancelCall(t, link.tutorToken, lesson, "this", 1), http.StatusOK)
			}
			sent := frames.settle(t, h)

			if h.lessonState(t, lesson) != state || len(h.rosterOf(t, lesson)) != 0 || hasFrame(sent, link.student, domain.EntityLesson, lesson) {
				t.Fatalf("freezing %s produced status %s, roster %v and frames %v", state, h.lessonState(t, lesson), h.rosterOf(t, lesson), framesTo(sent, link.student))
			}
		})
	}
}

func TestTheHorizonStillExtendsAProvisionalLinksSeries(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	link := squattedLink(t, h)
	series := h.mondaySeries(t, link.tutorToken, link.card)
	before := h.seriesLessons(t, series)
	frames := h.recordFrames(t)

	h.tickAt(t, authStart.Add(24*time.Hour))
	sent := frames.settle(t, h)

	after := h.seriesLessons(t, series)
	if len(after) != 13 || !slices.Equal(before, after[:12]) {
		t.Fatalf("series went from %v to %v", before, after)
	}
	id, date, _ := strings.Cut(after[12], "@")
	if date != "2030-06-03" || !hasFrame(sent, link.tutor, domain.EntityLesson, id) || hasFrame(sent, link.student, domain.EntityLesson, id) {
		t.Fatalf("extension %s, tutor frames %v, student frames %v", after[12], framesTo(sent, link.tutor), framesTo(sent, link.student))
	}
}

func TestConfirmedStudentsSeeTheWorkOfPreviouslyProvisionalLessons(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	fixture := h.linkedIssueFixture(t)
	email := memberEmail(30)
	h.mustAnswer(t, h.confirmInOwnBrowser(t, email, fixture.squatterToken), http.StatusOK)
	student := h.studentToken(t, 30)

	work := h.linkedWorkAs(t, student, fixture.provisional)

	want := []string{submissionOf(t, h, fixture.provisionalWrk, domain.UserID{30})}
	if !slices.Equal(work.submissionIDs(), want) || !work.keyedAs(studentLinkedIssueKeys) {
		t.Fatalf("after confirming, linked work is %+v", work.items)
	}
}

func (h *authHarness) provisionalVisibilityWorld(t *testing.T, confirmed bool) visibilityWorld {
	t.Helper()
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	account, card := h.squattedProvisional(t, token, provisionalStudent)
	scheduled := h.firstOfSeries(t, token, oneOffFor(card, firstLessonDate, firstLessonLocal), monday)
	historical := h.firstOfSeries(t, token, oneOffFor(card, underWayDate, "13:00"), sunday)
	cancelled := h.firstOfSeries(t, token, oneOffFor(card, firstLessonDate, "20:00"), monday)
	h.cancelledThis(t, token, cancelled)
	h.tickAt(t, statusJobEndsLesson)
	h.historicalRoster(t, account.id, historical.ID)
	expected := hiddenCase
	if confirmed {
		h.confirmLessonStudent(t)
		account.confirmed = true
		expected = audienceCase
	}
	return visibilityWorld{cases: []visibilityCase{
		expected("scheduled before confirmation", account, card, visibleLesson{id: scheduled.ID, tutor: tutor, status: domain.LessonScheduled}),
		expected("ended with a historical roster", account, card, visibleLesson{id: historical.ID, tutor: tutor, status: domain.LessonEnded}),
		hiddenCase("cancelled before confirmation without a roster", account, card, visibleLesson{id: cancelled.ID, tutor: tutor, status: domain.LessonCancelled}),
	}}
}

func TestTheGatePredicatesDropAProvisionalLink(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	world := h.provisionalVisibilityWorld(t, false)
	student := world.cases[0].account.id
	email := h.queueLessonEmail(t, world.cases[0])
	lessons := h.store.Repositories().Lessons

	rows, err := lessons.StudentCalendarAfter(t.Context(), student, calendarFrom, domain.LessonID{}, 100)
	reasons := h.deliverAll(t, []domain.OutboxID{email})

	if err != nil || len(rows) != 0 || reasons[email] != domain.DoneObsolete {
		t.Fatalf("calendar returned %d lessons with error %v, moved email ended as %s", len(rows), err, reasons[email])
	}
	for _, c := range world.cases {
		if _, err := lessons.StudentView(t.Context(), student, identifierBytes(t, c.lesson.id)); !errors.Is(err, repositories.ErrNotFound) || h.labelledInNotifications(t, student, c.lesson.id) {
			t.Fatalf("%s returned %v or was labelled in notifications", c.name, err)
		}
	}
}
