package api_test

import (
	"context"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/domain"
)

type lessonMerge struct {
	tutor, student           domain.UserID
	tutorToken, studentToken string
	source, kept, link       string
}

func (h *authHarness) prepareLessonMerge(t *testing.T, state domain.RelationshipState) lessonMerge {
	t.Helper()
	var m lessonMerge
	if state == domain.RelationshipReclaimPending {
		link := squattedLink(t, h)
		m.tutor, m.tutorToken, m.kept, m.student = link.tutor, link.tutorToken, link.card, link.student
		m.studentToken = h.reclaimed(t, memberEmail(provisionalStudent))
	} else {
		m.tutor, m.tutorToken = h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
		m.student, m.studentToken = h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 2, studentEmail)
		m.kept = h.linkedSignedIn(t, m.tutorToken, m.studentToken, cardName, "").ID
		if state == domain.RelationshipEnded {
			if ended := h.endAsTutor(t, m.tutorToken, m.kept); ended.status != http.StatusOK {
				t.Fatalf("ending answered %d %s", ended.status, ended.body)
			}
		}
	}
	card := h.newCard(t, m.tutorToken, "A second card", "")
	m.source, m.link = card.ID, linkToken(t, card.Invitation)
	return m
}

func (h *authHarness) checkMergedLessons(t *testing.T, m lessonMerge, result response, frames []sentFrame, expected ...string) {
	t.Helper()
	kept := acceptedTutor(t, result)
	if kept.RelationshipID != m.kept || kept.State != "active" || h.storedRelationship(t, m.source).State != "discarded" {
		t.Fatalf("merge kept %+v", kept)
	}
	for _, id := range expected {
		lesson := decodeLesson(t, h.lessonPage(t, m.tutorToken, id))
		if identifiersOf(lesson.Audience) != cardIdentifiers(m.kept) || lesson.Status != "scheduled" || lesson.Version != 2 {
			t.Fatalf("handed-over lesson %+v", lesson)
		}
	}
	slices.Sort(expected)
	for _, recipient := range []domain.UserID{m.tutor, m.student} {
		var received []string
		for _, frame := range framesTo(frames, recipient) {
			if frame.kind == string(domain.EntityLesson) {
				received = append(received, frame.id)
			}
		}
		slices.Sort(received)
		if !slices.Equal(received, expected) {
			t.Fatalf("%s received lesson frames %v, want %v", recipient, received, expected)
		}
	}
}

func (h *authHarness) handOverSeriesID(t *testing.T, original, card string) string {
	t.Helper()
	var id string
	err := h.database.Pool.QueryRow(context.Background(),
		"SELECT id::text FROM lesson_series WHERE split_from_series_id = $1::uuid AND relationship_id = $2::uuid", original, card).Scan(&id)
	if err != nil {
		t.Fatal(err)
	}
	return id
}

func TestAMergeMovesTheCardsFutureLessonsAndSeriesToTheKeptCard(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	m := h.prepareLessonMerge(t, domain.RelationshipActive)
	past := h.lessonAt(t, m.tutorToken, m.source, firstLessonDate, "14:00")
	future := h.lessonAt(t, m.tutorToken, m.source, "2030-03-14", "14:00")
	h.seedPrivateLessonNote(t, m.tutorToken, past, "Erase on merge")
	h.seedPrivateLessonNote(t, m.tutorToken, future, "Keep on merge")
	started := h.mondays(t, m.tutorToken, m.source, 3)
	whole := h.scheduled(t, m.tutorToken, oneOffFor(m.source, "2030-03-13", "14:00").weekly([]int{3}, 2))
	h.tickAt(t, firstLessonEnd.Add(31*time.Minute))
	m.tutorToken = h.tutorSignedInAgain(t, tutorEmail)
	m.studentToken = accessToken(t, h.login(t, studentEmail, accountPassword))
	emails := h.effectEmailsQueued(t)
	frames := h.recordFrames(t)

	result := h.acceptSignedIn(t, m.studentToken, m.link)

	h.checkMergedLessons(t, m, result, frames.settle(t, h), future, started.Lessons[1].ID, started.Lessons[2].ID, whole.Lessons[0].ID, whole.Lessons[1].ID)
	h.checkCardLessonNote(t, past, m.source, "")
	h.checkCardLessonNote(t, future, m.kept, "Keep on merge")
	for _, id := range []string{past, started.Lessons[0].ID} {
		view := decodeLesson(t, h.lessonPage(t, m.tutorToken, id))
		if view.Status != "ended" || presentOrAbsent(view.Audience.LabelKind) != "removed_student" || view.Audience.RelationshipID != nil {
			t.Fatalf("past lesson %+v", view)
		}
	}
	if h.countRows(t, "SELECT count(*) FROM lessons WHERE relationship_id = $1::uuid", m.source) != 2 ||
		h.countRows(t, "SELECT count(*) FROM lesson_series WHERE relationship_id = $1::uuid", m.source) != 2 {
		t.Fatal("the discarded card did not retain both past lessons and both original series")
	}
	for _, test := range []struct {
		series     createdLessons
		from       int
		first, end string
	}{
		{started, 1, "2030-03-18", "2030-03-17"},
		{whole, 0, "2030-03-13", "2030-03-12"},
	} {
		original := h.storedSeries(t, test.series.Series.ID)
		id := h.handOverSeriesID(t, test.series.Series.ID, m.kept)
		split := h.storedSeries(t, id)
		if original.Ended != (test.from == 0) || presentOrAbsent(original.EndDate) != test.end || original.Count != nil ||
			split.First != test.first || split.Count == nil || *split.Count != 2 || split.Until != original.Until || split.Ended {
			t.Fatalf("original %+v and split %+v", original, split)
		}
		for i, lesson := range test.series.Lessons {
			want := id
			if i < test.from {
				want = test.series.Series.ID
			}
			if got := presentOrAbsent(h.storedLesson(t, lesson.ID).SeriesID); got != want {
				t.Fatalf("lesson %s belongs to %s, want %s", lesson.ID, got, want)
			}
		}
	}
	if h.effectEmailsQueued(t) != emails || h.countLogs(`"msg":"lessons.handed_over"`) != 1 ||
		h.countLogs(`"msg":"lessons.handed_over"`, `"cause":"merge"`, `"count":5`, `"series_split":2`) != 1 {
		t.Fatal("the merge queued email or reported the wrong lesson or series count")
	}
}

func TestAMergeOntoAnEndedCardReactivatesItWithTheMovedLessons(t *testing.T) {
	t.Parallel()
	checkReactivatedLessons(t, domain.RelationshipEnded)
}

func TestAMergeOntoAReclaimPendingCardActivatesItWithTheMovedLessons(t *testing.T) {
	t.Parallel()
	checkReactivatedLessons(t, domain.RelationshipReclaimPending)
}

func checkReactivatedLessons(t *testing.T, state domain.RelationshipState) {
	t.Helper()
	h := newFlowHarness(t)
	m := h.prepareLessonMerge(t, state)
	series := h.mondays(t, m.tutorToken, m.source, 2)
	frames := h.recordFrames(t)

	result := h.acceptSignedIn(t, m.studentToken, m.link)

	h.checkMergedLessons(t, m, result, frames.settle(t, h), series.Lessons[0].ID, series.Lessons[1].ID)
}

func TestAMergeDoesNotRepeatTheTutorsDayBeforeReminder(t *testing.T) {
	t.Parallel()
	for _, state := range []domain.RelationshipState{domain.RelationshipActive, domain.RelationshipEnded, domain.RelationshipReclaimPending} {
		t.Run(string(state), func(t *testing.T) {
			t.Parallel()
			h := newFlowHarness(t)
			m := h.prepareLessonMerge(t, state)
			id := h.lessonAt(t, m.tutorToken, m.source, firstLessonDate, "12:00")
			h.tickAt(t, authStart.Add(time.Minute))
			acceptedTutor(t, h.acceptSignedIn(t, m.studentToken, m.link))

			h.tickAt(t, authStart.Add(2*time.Minute))

			lesson := decodeLesson(t, h.lessonPage(t, m.studentToken, id))
			if lesson.Status != "scheduled" || h.outboxKeysOf(t, domain.EventLessonReminder24h) != 1 ||
				len(h.remindersFor(t, tutorEmail, domain.EventLessonReminder24h)) != 1 || h.storedLesson(t, id).Revision != 1 {
				t.Fatal("the moved lesson lost or repeated its reminder")
			}
		})
	}
}

func TestAMergeAtTheOpenSeriesCapStillMovesTheSeries(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	m := h.prepareLessonMerge(t, domain.RelationshipActive)
	series := h.mondaySeries(t, m.tutorToken, m.source)
	h.seedSeries(t, m.tutor, m.kept, domain.OpenSeriesCapPerTutor-1, mondaysUntilDecember)
	h.tickAt(t, firstLessonEnd.Add(31*time.Minute))
	m.studentToken = accessToken(t, h.login(t, studentEmail, accountPassword))

	result := h.acceptSignedIn(t, m.studentToken, m.link)

	acceptedTutor(t, result)
	split := h.handOverSeriesID(t, series, m.kept)
	if len(h.seriesLessons(t, series)) != 1 || len(h.seriesLessons(t, split)) == 0 {
		t.Fatal("the series did not split at the cap")
	}
}

func TestAHandedOverSeriesKeepsItsMaterials(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	m := h.prepareLessonMerge(t, domain.RelationshipActive)
	items := h.libraryMaterials(t, m.tutor, m.tutorToken, 2)
	request := oneOffFor(m.source, firstLessonDate, firstLessonLocal).until([]int{1}, mondaysUntilDecember)
	request.MaterialIDs = materialIDsOfItems(items)
	created := h.scheduled(t, m.tutorToken, request)
	usage := h.fileUsage(t, m.tutor)

	result := h.acceptSignedIn(t, m.studentToken, m.link)

	acceptedTutor(t, result)
	split := h.handOverSeriesID(t, created.Series.ID, m.kept)
	if !slices.Equal(h.seriesMaterialIDs(t, split), request.MaterialIDs) || len(h.seriesMaterialIDs(t, created.Series.ID)) != 0 ||
		h.fileUsage(t, m.tutor) != usage || h.countLogs(`"msg":"file.reference.removed"`) != 0 {
		t.Fatal("a hand-over changed materials, released references or changed quota usage")
	}
	for _, item := range items {
		if h.referencesOfKind(t, item.AttachmentID, domain.ReferenceSeries) != 1 {
			t.Fatal("a transferred material lost or duplicated its reference")
		}
	}
}

func TestAFollowingEditOfAHandedOverSeriesStaysOnTheKeptCard(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	m := h.prepareLessonMerge(t, domain.RelationshipActive)
	created := h.mondays(t, m.tutorToken, m.source, 3)
	acceptedTutor(t, h.acceptSignedIn(t, m.studentToken, m.link))
	moved := h.handOverSeriesID(t, created.Series.ID, m.kept)

	result := h.editLesson(t, m.tutorToken, created.Lessons[1].ID, following(2).titled(newLessonTitle))

	changed := decodeChanged(t, result)
	if changed.Series == nil || changed.Series.ID != h.handOverSeriesID(t, moved, m.kept) || len(changed.Lessons) != 2 {
		t.Fatalf("following edit returned %+v", changed)
	}
	for _, lesson := range changed.Lessons {
		if identifiersOf(lesson.Audience) != cardIdentifiers(m.kept) || lesson.Title != newLessonTitle {
			t.Fatalf("edited occurrence %+v", lesson)
		}
	}
}

func TestTheHorizonExtendsAHandedOverSeriesOnItsNewCard(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	m := h.prepareLessonMerge(t, domain.RelationshipActive)
	series := h.mondaySeries(t, m.tutorToken, m.source)
	acceptedTutor(t, h.acceptSignedIn(t, m.studentToken, m.link))
	split := h.handOverSeriesID(t, series, m.kept)
	before := h.seriesLessons(t, split)

	h.tickAt(t, authStart.Add(7*24*time.Hour))

	after := h.seriesLessons(t, split)
	if len(after) != len(before)+1 || !slices.Equal(before, after[:len(before)]) || len(h.seriesLessons(t, series)) != 0 {
		t.Fatalf("the split went from %v to %v", before, after)
	}
	id, date, _ := strings.Cut(after[len(before)], "@")
	view := decodeLesson(t, h.lessonPage(t, h.tutorSignedInAgain(t, tutorEmail), id))
	if date != "2030-06-03" || identifiersOf(view.Audience) != cardIdentifiers(m.kept) {
		t.Fatalf("new occurrence %+v on %s", view, date)
	}
}

func TestAMergeKeepsTheFirstDateOfASeriesBeyondTheHorizon(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	m := h.prepareLessonMerge(t, domain.RelationshipActive)
	request := oneOffFor(m.source, "2030-06-17", firstLessonLocal).until([]int{1}, mondaysUntilDecember)
	original := h.scheduled(t, m.tutorToken, request).Series.ID
	acceptedTutor(t, h.acceptSignedIn(t, m.studentToken, m.link))
	split := h.handOverSeriesID(t, original, m.kept)

	h.tickAt(t, authStart.Add(21*24*time.Hour))

	lessons := h.seriesLessons(t, split)
	if len(lessons) != 1 || !strings.HasSuffix(lessons[0], "@2030-06-17") || h.storedSeries(t, split).First != request.Date {
		t.Fatalf("a series beyond the original horizon gained %v", lessons)
	}
}

func TestEditingFollowingAfterMergeSignalsTheOldCardsStartedLessonOnlyToTheTutor(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	m := h.prepareLessonMerge(t, domain.RelationshipActive)
	series := h.mondays(t, m.tutorToken, m.source, 2)
	future, started := series.Lessons[0].ID, series.Lessons[1].ID
	move := thisLesson(1).on("2030-03-10").startingAt("13:00")
	h.mustAnswer(t, h.editLesson(t, m.tutorToken, started, move), http.StatusOK)
	h.at(t, authStart.Add(61*time.Minute))
	m.tutorToken = h.relogin(t, tutorEmail)
	m.studentToken = h.relogin(t, studentEmail)
	acceptedTutor(t, h.acceptSignedIn(t, m.studentToken, m.link))
	frames := h.recordFrames(t)

	result := h.editLesson(t, m.tutorToken, future, following(2).titled(newLessonTitle))
	sent := frames.settle(t, h)

	h.mustAnswer(t, result, http.StatusOK)
	if !hasFrame(sent, m.tutor, domain.EntityLesson, future) || !hasFrame(sent, m.tutor, domain.EntityLesson, started) {
		t.Fatalf("missing tutor frames for the split series: %+v", framesTo(sent, m.tutor))
	}
	if !hasFrame(sent, m.student, domain.EntityLesson, future) || hasFrame(sent, m.student, domain.EntityLesson, started) {
		t.Fatalf("unexpected student frames for the split series: %+v", framesTo(sent, m.student))
	}
	expectRefusal(t, "started lesson on the old card", h.lessonPage(t, m.studentToken, started), http.StatusNotFound, "not_found")
}

func TestAMergePreservesTheIntervalOfASeriesWithoutAnUpcomingMaterialisedLesson(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	m := h.prepareLessonMerge(t, domain.RelationshipActive)
	request := oneOffFor(m.source, firstLessonDate, firstLessonLocal).until([]int{1}, mondaysUntilDecember)
	request.IntervalWeeks = 14
	original := h.scheduled(t, m.tutorToken, request).Series.ID
	h.tickAt(t, firstLessonEnd.Add(31*time.Minute))
	m.studentToken = accessToken(t, h.login(t, studentEmail, accountPassword))

	acceptedTutor(t, h.acceptSignedIn(t, m.studentToken, m.link))
	split := h.handOverSeriesID(t, original, m.kept)
	h.tickAt(t, authStart.Add(21*24*time.Hour))
	dates := lessonDates(h.seriesLessons(t, split))

	if !slices.Equal(dates, []string{"2030-06-17"}) {
		t.Fatalf("the handed over series gained %v", dates)
	}
}
