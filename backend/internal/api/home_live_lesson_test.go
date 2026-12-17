package api_test

import (
	"context"
	"encoding/json"
	"net/http"
	"slices"
	"testing"
	"time"

	"ovc/backend/internal/domain"
)

type homeLessonRef struct {
	ID     string `json:"id"`
	Status string `json:"status"`
}

type homeLessons struct {
	next       homeLessonRef
	week       []string
	weekLive   []string
	todayCount int64
}

func (h *authHarness) homeLessons(t *testing.T, token string, query string) homeLessons {
	t.Helper()
	parts := h.home(t, token, query)
	var lessons homeLessons
	if string(parts["next_lesson"]) != "null" {
		lessons.next = decodedAs[homeLessonRef](t, parts["next_lesson"])
	}
	for _, item := range decodedAs[[]homeLessonRef](t, parts["next_seven_days"]) {
		lessons.week = append(lessons.week, item.ID)
		if item.Status == string(domain.LessonLive) {
			lessons.weekLive = append(lessons.weekLive, item.ID)
		}
	}
	lessons.todayCount = decodedAs[int64](t, parts["today_lessons_count"])
	return lessons
}

func (h *authHarness) relationshipOf(t *testing.T, tutor domain.UserID, student domain.UserID) string {
	t.Helper()
	var card string
	if err := h.database.Pool.QueryRow(context.Background(), "SELECT id::text FROM relationships WHERE tutor_id = $1::uuid AND student_id = $2::uuid", tutor.String(), student.String()).Scan(&card); err != nil {
		t.Fatal(err)
	}
	return card
}

func (h *authHarness) liveCalendarLessons(t *testing.T, token string, from time.Time, to time.Time) []string {
	t.Helper()
	result := h.calendarCall(t, token, from, to, "")
	if result.status != http.StatusOK {
		t.Fatalf("the calendar answered %d %s", result.status, result.body)
	}
	body := decodedAs[map[string]json.RawMessage](t, json.RawMessage(result.body))
	var live []string
	for _, item := range decodedAs[[]homeLessonRef](t, body["items"]) {
		if item.Status == string(domain.LessonLive) {
			live = append(live, item.ID)
		}
	}
	return live
}

func TestHomeKeepsALiveLessonPastItsScheduledEnd(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	parties := h.visibilityParties(t)
	lesson := oneToOneLesson(t, h, parties)
	h.joined(t, parties.tutorToken, lesson)
	h.at(t, firstLessonEnd.Add(10*time.Minute))

	lessons := h.homeLessons(t, h.studentToken(t, 10), "")

	if lessons.next.ID != lesson || lessons.next.Status != string(domain.LessonLive) || !slices.Contains(lessons.week, lesson) {
		t.Fatalf("ten minutes past its end the live lesson is next %+v, this week %v", lessons.next, lessons.week)
	}
}

func TestHomeKeepsALiveLessonOnlyWithinTheEndGrace(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	parties := h.visibilityParties(t)
	lesson := oneToOneLesson(t, h, parties)
	h.joined(t, parties.tutorToken, lesson)
	h.at(t, firstLessonEnd.Add(domain.LessonEndGrace+time.Minute))
	stillLive := h.lessonState(t, lesson)

	lessons := h.homeLessons(t, h.studentToken(t, 10), "")

	if stillLive != string(domain.LessonLive) || lessons.next.ID != "" || slices.Contains(lessons.week, lesson) {
		t.Fatalf("a %s lesson past its end grace is next %+v, this week %v", stillLive, lessons.next, lessons.week)
	}
}

func TestHomeDropsALiveLessonOnceTheStatusJobEndsIt(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	parties := h.visibilityParties(t)
	lesson := oneToOneLesson(t, h, parties)
	h.joined(t, parties.tutorToken, lesson)

	h.tickAt(t, firstLessonEnd.Add(domain.LessonEndGrace))

	lessons := h.homeLessons(t, h.studentToken(t, 10), "")
	if h.lessonState(t, lesson) != string(domain.LessonEnded) || lessons.next.ID != "" || slices.Contains(lessons.week, lesson) {
		t.Fatalf("after the status job the lesson is %s, next %+v, this week %v", h.lessonState(t, lesson), lessons.next, lessons.week)
	}
}

func TestHomeMovesOnFromALessonItsTutorEndedEarly(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	parties := h.visibilityParties(t)
	lesson := oneToOneLesson(t, h, parties)
	following := h.lessonAt(t, parties.tutorToken, parties.card, "2030-03-12", firstLessonLocal)
	h.joined(t, parties.tutorToken, lesson)
	h.at(t, firstLessonStart.Add(10*time.Minute))

	ended := h.endCall(t, parties.tutorToken, lesson)

	lessons := h.homeLessons(t, h.studentToken(t, 10), "")
	if ended.status != http.StatusOK || lessons.next.ID != following || slices.Contains(lessons.week, lesson) {
		t.Fatalf("after an early end (%d) next is %+v and this week %v", ended.status, lessons.next, lessons.week)
	}
}

func TestHomeDropsALessonNobodyJoinedAtItsScheduledEnd(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	parties := h.visibilityParties(t)
	lesson := oneToOneLesson(t, h, parties)
	h.at(t, firstLessonEnd.Add(time.Minute))

	lessons := h.homeLessons(t, h.studentToken(t, 10), "")

	if lessons.next.ID != "" || slices.Contains(lessons.week, lesson) {
		t.Fatalf("a lesson nobody joined is next %+v and this week %v after its end", lessons.next, lessons.week)
	}
}

func TestHomeKeepsALiveLessonThatEndedBeforeLocalMidnight(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	parties := h.visibilityParties(t)
	h.setTimezone(t, parties.student, "Europe/Moscow")
	lesson := h.lessonAt(t, parties.tutorToken, parties.card, firstLessonDate, "22:55")
	lateStart := time.Date(2030, time.March, 11, 19, 55, 0, 0, time.UTC)
	h.at(t, lateStart.Add(-5*time.Minute))
	h.joined(t, accessToken(t, h.login(t, tutorEmail, accountPassword)), lesson)
	h.at(t, lateStart.Add(75*time.Minute))

	lessons := h.homeLessons(t, h.studentToken(t, 10), "")

	if lessons.next.ID != lesson || lessons.todayCount != 0 {
		t.Fatalf("after local midnight the live lesson that ended before it is next %+v with %d lessons counted today", lessons.next, lessons.todayCount)
	}
}

type liveScopeParties struct {
	group, shared, reclaimLesson, controlLesson string
	firstCard                                   string
	member, removed, stranger                   string
	reclaimed, control                          string
}

func overrunningLessonsAcrossScopes(t *testing.T, h *authHarness) liveScopeParties {
	t.Helper()
	parties := h.visibilityParties(t)
	group := groupLesson(t, h, parties)
	h.joined(t, parties.tutorToken, group)
	second, secondToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 2, secondTutorEmail)
	h.shareStudentWith(t, second, parties.student)
	shared := h.lessonOfSecondTutor(t, second, secondToken, parties.student)
	h.joined(t, secondToken, shared)
	reclaimTutor, reclaimTutorToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 3, "reclaim-tutor@example.org")
	reclaimCard := h.linkedCard(t, reclaimTutor, 20, domain.RelationshipProvisional)
	reclaimLesson := h.lessonAt(t, reclaimTutorToken, reclaimCard, firstLessonDate, firstLessonLocal)
	h.joined(t, reclaimTutorToken, reclaimLesson)
	controlTutor, controlTutorToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 4, "control-tutor@example.org")
	controlCard := h.linkedCard(t, controlTutor, 21, domain.RelationshipProvisional)
	controlLesson := h.lessonAt(t, controlTutorToken, controlCard, firstLessonDate, firstLessonLocal)
	h.joined(t, controlTutorToken, controlLesson)
	h.seedStudentAccount(t, 40, domain.AccountActive)
	h.at(t, firstLessonStart.Add(5*time.Minute))
	h.changeGroupMembers(t, parties.tutorToken, parties.group, nil, []string{parties.other})
	if result := h.cardCall(t, secondToken, http.MethodPost, h.relationshipOf(t, second, parties.student), "/end", ""); result.status != http.StatusOK {
		t.Fatalf("ending the second relationship answered %d %s", result.status, result.body)
	}
	h.exec(t, "UPDATE relationships SET state = 'reclaim_pending' WHERE id = $1::uuid", reclaimCard)
	h.at(t, firstLessonEnd.Add(10*time.Minute))
	return liveScopeParties{
		group: group, shared: shared, reclaimLesson: reclaimLesson, controlLesson: controlLesson, firstCard: parties.card,
		member: h.studentToken(t, 10), removed: h.studentToken(t, 11), stranger: h.studentToken(t, 40),
		reclaimed: h.studentToken(t, 20), control: h.studentToken(t, 21),
	}
}

func sortedCopy(ids []string) []string {
	sorted := slices.Clone(ids)
	slices.Sort(sorted)
	return sorted
}

func TestHomeLiveLessonPastItsEndFollowsTheCalendarScope(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	scope := overrunningLessonsAcrossScopes(t, h)
	rangeFrom, rangeTo := firstLessonStart.Add(-time.Hour), firstLessonEnd.Add(7*24*time.Hour)

	filtered := h.homeLessons(t, scope.member, homeQuery(scope.firstCard))
	memberHome := h.homeLessons(t, scope.member, "")
	removedHome := h.homeLessons(t, scope.removed, "")
	strangerHome := h.homeLessons(t, scope.stranger, "")
	reclaimedHome := h.homeLessons(t, scope.reclaimed, "")
	controlHome := h.homeLessons(t, scope.control, "")
	memberCalendar := h.liveCalendarLessons(t, scope.member, rangeFrom, rangeTo)
	removedCalendar := h.liveCalendarLessons(t, scope.removed, rangeFrom, rangeTo)

	if slices.Contains(filtered.week, scope.shared) || filtered.next.ID == scope.shared || !slices.Contains(filtered.week, scope.group) {
		t.Fatalf("filtered by the first tutor, next is %+v and this week holds %v", filtered.next, filtered.week)
	}
	if strangerHome.next.ID != "" || len(strangerHome.week) != 0 {
		t.Fatalf("a stranger sees %+v %v", strangerHome.next, strangerHome.week)
	}
	if controlHome.next.ID != "" || slices.Contains(controlHome.week, scope.controlLesson) || reclaimedHome.next.ID != "" || slices.Contains(reclaimedHome.week, scope.reclaimLesson) {
		t.Fatalf("a provisional student sees %+v, the same student once reclaim-pending sees %+v %v", controlHome.next, reclaimedHome.next, reclaimedHome.week)
	}
	if removedHome.next.ID != scope.group || !slices.Contains(removedHome.week, scope.group) {
		t.Fatalf("the member removed during the live lesson no longer sees it as the calendar shows it: %+v %v", removedHome.next, removedHome.week)
	}
	if !slices.Contains(memberHome.week, scope.shared) {
		t.Fatalf("the student whose relationship ended during the live lesson no longer sees it as the calendar shows it: %v", memberHome.week)
	}
	if !slices.Equal(sortedCopy(memberCalendar), sortedCopy(memberHome.weekLive)) || !slices.Equal(sortedCopy(removedCalendar), sortedCopy(removedHome.weekLive)) {
		t.Fatalf("live lessons on the calendar %v %v and on Home %v %v differ", memberCalendar, removedCalendar, memberHome.weekLive, removedHome.weekLive)
	}
}

func TestALiveLessonOnHomePastItsEndStillRefusesJoinOutsideItsRoster(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	scope := overrunningLessonsAcrossScopes(t, h)

	removedJoin := h.joinCall(t, scope.removed, scope.group)
	endedJoin := h.joinCall(t, scope.member, scope.shared)

	expectRefusal(t, "the removed member's join", removedJoin, http.StatusNotFound, "not_found")
	expectRefusal(t, "the join after the relationship ended", endedJoin, http.StatusNotFound, "not_found")
}
