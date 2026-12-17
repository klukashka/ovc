package api_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/domain"
)

func (h *authHarness) invitedLesson(t *testing.T) (string, studentCard, string) {
	t.Helper()
	_, tutor := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	card := h.newCard(t, tutor, cardName, studentEmail)
	return tutor, card, h.lessonAt(t, tutor, card.ID, firstLessonDate, firstLessonLocal)
}

func TestATutorSchedulesALessonForACardWithoutAnAccount(t *testing.T) {
	t.Parallel()
	for _, weekly := range []bool{false, true} {
		name := "one-off"
		if weekly {
			name = "weekly"
		}
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			h := newAuthHarness(t)
			tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
			card := h.newCard(t, token, cardName, "")
			request := oneOffFor(card.ID, firstLessonDate, firstLessonLocal)
			count := 1
			if weekly {
				count = 2
				request = request.weekly([]int{monday}, count)
			}
			frames := h.recordFrames(t)

			result := h.createLessons(t, token, request, "")

			created := decodeCreated(t, result)
			calendar := h.calendarOf(t, token, calendarFrom, calendarTo)
			sent := frames.settle(t, h)
			if (created.Series != nil) != weekly || len(created.Lessons) != count || len(calendar.Items) != count {
				t.Fatalf("created %+v, calendar %+v", created, calendar.Items)
			}
			for i, lesson := range calendar.Items {
				if lesson.ID != created.Lessons[i].ID || lesson.Audience.Label == nil || *lesson.Audience.Label != cardName ||
					lesson.Audience.Colour != nil || !hasFrame(sent, tutor, domain.EntityLesson, lesson.ID) {
					t.Fatalf("calendar entry %+v, frames %v", lesson, sent)
				}
			}
			for _, frame := range sent {
				if frame.to != tutor {
					t.Errorf("unexpected recipient of %+v", frame)
				}
			}
		})
	}
}

func TestAnInvitedCardsLessonEndsWithAnEmptyRoster(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	_, _, lesson := h.invitedLesson(t)

	h.tickAt(t, firstLessonEnd.Add(31*time.Minute))

	if h.lessonState(t, lesson) != "ended" || len(h.rosterOf(t, lesson)) != 0 {
		t.Fatalf("status %s, roster %v", h.lessonState(t, lesson), h.rosterOf(t, lesson))
	}
}

func TestAnInvitedCardsLessonRemindsOnlyTheTutor(t *testing.T) {
	t.Parallel()
	for _, kind := range domain.ReminderKinds() {
		t.Run(string(kind.Event), func(t *testing.T) {
			t.Parallel()
			h := newAuthHarness(t)
			h.invitedLesson(t)
			h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 2, studentEmail)

			h.tickAt(t, firstLessonStart.Add(-kind.Offset).Add(time.Minute))

			queued := h.countRows(t, "SELECT count(*) FROM outbox WHERE kind = $1", string(kind.Event))
			tutor := len(h.remindersFor(t, tutorEmail, kind.Event))
			student := len(h.remindersFor(t, studentEmail, kind.Event))
			if queued != 1 || tutor != 1 || student != 0 {
				t.Fatalf("queued %d reminders, tutor received %d, student received %d", queued, tutor, student)
			}
		})
	}
}

func TestTheTutorsJoinOfAnInvitedCardsLessonFreezesAnEmptyRoster(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	h.at(t, firstLessonStart.Add(-5*time.Minute))
	tutor, _, lesson := h.invitedLesson(t)

	result := h.joinCall(t, tutor, lesson)

	decodeJoin(t, result)
	if h.lessonState(t, lesson) != "live" || len(h.rosterOf(t, lesson)) != 0 {
		t.Fatalf("status %s, roster %v", h.lessonState(t, lesson), h.rosterOf(t, lesson))
	}
}

func TestAStudentsJoinOfAnInvitedCardsLessonIsNotFound(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	h.at(t, firstLessonStart.Add(-5*time.Minute))
	tutor, _, lesson := h.invitedLesson(t)
	student, token := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 2, studentEmail)
	h.linkedSignedIn(t, tutor, token, "Another card", "")
	h.joined(t, tutor, lesson)

	result := h.joinCall(t, token, lesson)

	expectRefusal(t, "joining an invited card's lesson", result, http.StatusNotFound, "not_found")
	if h.slots(t, domain.PurposeMeetingJoin, student, domain.MeetingJoinWindow) != 0 {
		t.Fatal("a join outside the student's scope used a slot")
	}
}

func TestTheHorizonExtendsASeriesOfACardWithoutAnAccount(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	_, tutor := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	card := h.newCard(t, tutor, cardName, "")
	series := h.mondaySeries(t, tutor, card.ID)
	before := h.seriesLessons(t, series)

	h.tickAt(t, authStart.Add(24*time.Hour))

	after := h.seriesLessons(t, series)
	if len(after) != 13 || !slices.Equal(before, after[:12]) || !strings.HasSuffix(after[12], "@2030-06-03") {
		t.Fatalf("series went from %v to %v", before, after)
	}
	id, _, _ := strings.Cut(after[12], "@")
	if lesson := decodeLesson(t, h.lessonPage(t, h.tutorToken(t), id)); identifiersOf(lesson.Audience) != cardIdentifiers(card.ID) {
		t.Fatalf("extended lesson audience %+v", lesson.Audience)
	}
}

func TestATutorsLessonOfACardWithoutAnAccountCarriesNoStudentFields(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	tutor, card, lesson := h.invitedLesson(t)

	result := h.lessonPage(t, tutor, lesson)

	page := decodeLesson(t, result)
	if identifiersOf(page.Audience) != cardIdentifiers(card.ID) || page.Audience.Colour != nil || page.OtherTimezone != nil ||
		!strings.Contains(result.body, `"colour":null`) || !strings.Contains(result.body, `"channel_id":null`) || !strings.Contains(result.body, `"other_timezone":null`) {
		t.Fatalf("unexpected lesson detail %s", result.body)
	}
}

func TestAConfirmedAcceptanceShowsTheCardsScheduledLessons(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	tutor, card, _ := h.invitedLesson(t)
	future := h.lessonAt(t, tutor, card.ID, "2030-03-12", firstLessonLocal)
	h.tickAt(t, firstLessonEnd.Add(31*time.Minute))
	_, student := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 2, studentEmail)
	link := linkToken(t, card.Invitation)

	result := h.acceptSignedIn(t, student, link)

	accepted := acceptedTutor(t, result)
	page := h.calendarOf(t, student, calendarFrom, calendarTo)
	if accepted.RelationshipID != card.ID || accepted.State != "active" || accepted.Colour == "" ||
		!slices.Equal(calendarIDs(page), []string{future}) || page.Items[0].Audience.Colour == nil || *page.Items[0].Audience.Colour != accepted.Colour {
		t.Fatalf("accepted %+v, calendar %+v", accepted, page.Items)
	}
}

func TestConfirmingAfterAProvisionalAcceptanceShowsTheCardsLessons(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	h.at(t, firstLessonStart.Add(-5*time.Minute))
	tutor, card, live := h.invitedLesson(t)
	lesson := h.lessonAt(t, tutor, card.ID, "2030-03-12", firstLessonLocal)
	h.joined(t, tutor, live)
	h.mustAnswer(t, h.acceptInvitation(t, linkToken(t, card.Invitation), studentEmail), http.StatusAccepted)
	token := accessToken(t, h.login(t, studentEmail, newcomerPassword))

	result := h.confirmInOwnBrowser(t, studentEmail, token)

	h.mustAnswer(t, result, http.StatusOK)
	student := accessToken(t, h.login(t, studentEmail, newcomerPassword))
	expectRefusal(t, "live lesson after confirmation", h.lessonPage(t, student, live), http.StatusNotFound, "not_found")
	expectRefusal(t, "joining after confirmation", h.joinCall(t, student, live), http.StatusNotFound, "not_found")
	if ids := calendarIDs(h.calendarOf(t, student, calendarFrom, calendarTo)); !slices.Equal(ids, []string{lesson}) {
		t.Fatalf("calendar after confirmation %v", ids)
	}
}

func TestAcceptingAJoinRequestLinksTheInvitedCardWithItsLessons(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	tutor, card, lesson := h.invitedLesson(t)
	_, student := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 2, studentEmail)
	request := h.enteredRequest(t, student, h.storedCode(t, h.userID(t, tutorEmail)).Display())

	result := h.acceptRequest(t, tutor, requestText(request))

	h.mustAnswer(t, result, http.StatusOK)
	linked := decodeCard(t, result)
	page := decodeLesson(t, h.lessonPage(t, tutor, lesson))
	ids := calendarIDs(h.calendarOf(t, student, calendarFrom, calendarTo))
	if linked.ID != card.ID || linked.State != "active" || identifiersOf(page.Audience) != cardIdentifiers(card.ID) || !slices.Equal(ids, []string{lesson}) {
		t.Fatalf("linked %+v, audience %+v, student calendar %v", linked, page.Audience, ids)
	}
}

func TestAHandedOverLessonRefusesAnEditPreparedBeforeTheHandOver(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	link := squattedLink(t, h)
	lesson := h.lessonAt(t, link.tutorToken, link.card, firstLessonDate, firstLessonLocal)
	version := decodeLesson(t, h.lessonPage(t, link.tutorToken, lesson)).Version
	edit := thisLesson(version).titled("A stale edit")
	h.mustAnswer(t, h.removeStudent(t, link.tutorToken, link.card), http.StatusOK)

	result := h.editLesson(t, link.tutorToken, lesson, edit)

	expectRefusal(t, "stale lesson edit", result, http.StatusConflict, "conflict")
}

type reminderMerge struct {
	tutor   string
	student string
	kept    string
	source  string
	link    string
	lesson  string
}

func (h *authHarness) mergeInReminderWindow(t *testing.T) reminderMerge {
	t.Helper()
	h.at(t, hourBeforeFirst)
	_, tutor := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	_, student := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 2, studentEmail)
	kept := h.linkedSignedIn(t, tutor, student, cardName, "")
	source := h.newCard(t, tutor, "Second card", studentEmail)
	lesson := h.lessonAt(t, tutor, source.ID, firstLessonDate, firstLessonLocal)
	return reminderMerge{tutor: tutor, student: student, kept: kept.ID, source: source.ID, link: linkToken(t, source.Invitation), lesson: lesson}
}

func (h *authHarness) checkMergedReminder(t *testing.T, merge reminderMerge) {
	t.Helper()
	view := decodeLesson(t, h.lessonPage(t, merge.tutor, merge.lesson))
	if identifiersOf(view.Audience) != cardIdentifiers(merge.kept) {
		t.Fatalf("lesson after merge %+v", view.Audience)
	}
	kind := domain.EventLessonReminder1h
	queued := h.countRows(t, "SELECT count(*) FROM outbox WHERE kind = $1", string(kind))
	tutor := len(h.remindersFor(t, tutorEmail, kind))
	student := len(h.remindersFor(t, studentEmail, kind))
	if queued != 2 || tutor != 1 || student != 1 {
		t.Fatalf("queued %d reminders, tutor received %d, student received %d", queued, tutor, student)
	}
	if h.countLogs(`"msg":"lesson.job_deferred"`, merge.lesson) != 0 {
		t.Fatalf("the reminder was deferred for %s", merge.lesson)
	}
}

func TestAReminderAfterAMergeReachesTheKeptCardsStudent(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	merge := h.mergeInReminderWindow(t)
	h.mustAnswer(t, h.acceptSignedIn(t, merge.student, merge.link), http.StatusOK)

	h.tick(t)

	h.checkMergedReminder(t, merge)
}

func TestAReminderWaitingBehindAMergeRetriesWithTheMovedLesson(t *testing.T) {
	t.Parallel()
	h := newFlowHarnessForLockContention(t)
	merge := h.mergeInReminderWindow(t)
	release := h.holdRow(t, "SELECT "+lockedRowPosition+" FROM relationships WHERE id = $1::uuid FOR UPDATE", merge.source)
	acceptance := h.trySignedInAcceptance(merge.student, merge.link)
	h.waitForLockWaiters(t, 1)
	tick := h.tickInBackground(t)
	h.waitForLockWaiters(t, 2)
	h.waitFor(t, "the reminder's card lock queued behind acceptance", func() bool {
		return h.countRows(t, `SELECT count(*) FROM pg_stat_activity AS reminder
JOIN pg_stat_activity AS acceptance ON acceptance.pid = ANY(pg_blocking_pids(reminder.pid))
WHERE reminder.datname = current_database() AND reminder.wait_event_type = 'Lock'
    AND reminder.query LIKE $1 AND acceptance.query LIKE '%LockRelationshipsForLink%'`, "%LockTutorRelationshipForLesson%") == 1
	})

	release()

	h.mustAnswer(t, awaitAnswer(t, acceptance), http.StatusOK)
	awaitTick(t, tick)
	h.checkMergedReminder(t, merge)
}
