package api_test

import (
	"net/http"
	"slices"
	"testing"
	"time"

	"ovc/backend/internal/domain"
)

func (h *authHarness) checkFrozenAttendance(t *testing.T, lesson string, private bool, cards ...string) {
	t.Helper()
	var written bool
	var participants []string
	var correctPrivacy bool
	err := h.database.Pool.QueryRow(t.Context(), `SELECT l.attendance_written,
        ARRAY(SELECT a.relationship_id::text FROM lesson_attendance a WHERE a.lesson_id=l.id ORDER BY a.relationship_id),
        NOT EXISTS (SELECT 1 FROM lesson_attendance a WHERE a.lesson_id=l.id AND a.tutor_only_at_freeze <> $2)
        FROM lessons l WHERE l.id=$1::uuid`, lesson, private).Scan(&written, &participants, &correctPrivacy)
	if err != nil {
		t.Fatal(err)
	}
	slices.Sort(cards)
	if !written || !correctPrivacy || !slices.Equal(participants, cards) {
		t.Fatalf("attendance written %t, privacy matches %t, participants %v, want %v", written, correctPrivacy, participants, cards)
	}
}

func (h *authHarness) checkUnfrozenAttendance(t *testing.T, lesson string) {
	t.Helper()
	if h.countRows(t, `SELECT count(*) FROM lessons WHERE id=$1::uuid AND NOT attendance_written
        AND NOT EXISTS (SELECT 1 FROM lesson_attendance WHERE lesson_id=lessons.id)`, lesson) != 1 {
		t.Fatal("unexpected attendance or freeze flag")
	}
}

func TestAnInvitedLessonFreezesPrivateAttendanceEvenWithoutARoster(t *testing.T) {
	t.Parallel()
	for _, path := range []string{"tutor join", "status job", "tutor cancellation", "withdrawal"} {
		t.Run(path, func(t *testing.T) {
			t.Parallel()
			h := newAuthHarness(t)
			h.at(t, firstLessonStart.Add(-10*time.Minute))
			tutor, card, lesson := h.invitedLesson(t)

			switch path {
			case "tutor join":
				h.joined(t, tutor, lesson)
			case "status job":
				h.tickAt(t, firstLessonEnd.Add(31*time.Minute))
			case "tutor cancellation":
				h.mustAnswer(t, h.cancelCall(t, tutor, lesson, "this", 1), http.StatusOK)
			case "withdrawal":
				h.mustAnswer(t, h.cardCall(t, tutor, http.MethodDelete, card.ID, "", ""), http.StatusNoContent)
			}

			h.checkFrozenAttendance(t, lesson, true, card.ID)
			if len(h.rosterOf(t, lesson)) != 0 {
				t.Fatal("a card without an account acquired a roster entry")
			}
		})
	}
}

func TestAnUnderWayFreezeAddsOnlyTheDepartingMemberUntilTheStatusJobRuns(t *testing.T) {
	t.Parallel()
	for _, phase := range []string{"link ended", "lesson ended"} {
		t.Run(phase, func(t *testing.T) {
			t.Parallel()
			h := newAuthHarness(t)
			h.at(t, firstLessonStart.Add(-5*time.Minute))
			p := h.activeStudentInAGroup(t)
			other := h.linkedForChat(t, p.tutorToken, 10)
			h.changeGroupMembers(t, p.tutorToken, p.group.ID, []string{other.card}, nil)
			group := h.scheduled(t, p.tutorToken, groupLessonFor(p.group.ID, firstLessonDate, firstLessonLocal)).Lessons[0].ID
			individual := h.lessonAt(t, p.tutorToken, p.card.ID, firstLessonDate, firstLessonLocal)
			unaffected := h.lessonAt(t, p.tutorToken, other.card, firstLessonDate, firstLessonLocal)
			h.at(t, firstLessonStart)

			h.mustAnswer(t, h.endAsTutor(t, p.tutorToken, p.card.ID), http.StatusOK)
			if phase == "lesson ended" {
				h.tickAt(t, firstLessonEnd.Add(domain.LessonEndGrace+time.Minute))
			}

			h.checkFrozenAttendance(t, individual, false, p.card.ID)
			if phase == "lesson ended" {
				h.checkFrozenAttendance(t, group, false, p.card.ID, other.card)
				h.checkFrozenAttendance(t, unaffected, false, other.card)
			} else {
				h.checkFrozenAttendance(t, group, false, p.card.ID)
				h.checkUnfrozenAttendance(t, unaffected)
			}
		})
	}
}

func TestALateJoinAddsAttendanceOnlyForGroupsFrozenAfterDeployment(t *testing.T) {
	t.Parallel()
	for _, mode := range []string{"new freeze", "legacy freeze"} {
		t.Run(mode, func(t *testing.T) {
			t.Parallel()
			h := newAuthHarness(t)
			h.at(t, firstLessonStart.Add(-5*time.Minute))
			p := h.activeStudentInAGroup(t)
			h.changeGroupMembers(t, p.tutorToken, p.group.ID, nil, []string{p.card.ID})
			lesson := h.scheduled(t, p.tutorToken, groupLessonFor(p.group.ID, firstLessonDate, firstLessonLocal)).Lessons[0].ID
			h.joined(t, p.tutorToken, lesson)
			if mode == "legacy freeze" {
				h.exec(t, "UPDATE lessons SET attendance_written=false WHERE id=$1::uuid", lesson)
			}
			h.changeGroupMembers(t, p.tutorToken, p.group.ID, []string{p.card.ID}, nil)

			h.joined(t, p.studentToken, lesson)

			if !slices.Equal(h.rosterOf(t, lesson), []domain.UserID{p.student}) {
				t.Fatal("missing late roster entry")
			}
			if mode == "legacy freeze" {
				h.checkUnfrozenAttendance(t, lesson)
			} else {
				h.checkFrozenAttendance(t, lesson, false, p.card.ID)
			}
		})
	}
}

func TestStatusCompletesAnExemptPartialRosterWithoutChargingEvenAfterPurge(t *testing.T) {
	t.Parallel()
	for _, phase := range []string{"before purge", "after purge"} {
		t.Run(phase, func(t *testing.T) {
			t.Parallel()
			h := newFlowHarness(t)
			h.at(t, firstLessonStart.Add(-5*time.Minute))
			p := h.activeStudentInAGroup(t)
			other := h.linkedForChat(t, p.tutorToken, 10)
			h.changeGroupMembers(t, p.tutorToken, p.group.ID, []string{other.card}, nil)
			lesson := h.scheduled(t, p.tutorToken, groupLessonFor(p.group.ID, firstLessonDate, firstLessonLocal)).Lessons[0].ID
			h.at(t, firstLessonStart)
			h.mustAnswer(t, h.deleteMe(t, p.studentToken, accountPassword), http.StatusNoContent)
			h.exec(t, "DELETE FROM lesson_attendance WHERE lesson_id=$1::uuid", lesson)
			h.exec(t, `UPDATE lessons SET attendance_exempt=true, attendance_written=false, price_override=35000
                WHERE id=$1::uuid AND status='scheduled' AND EXISTS (SELECT FROM lesson_roster WHERE lesson_id=lessons.id)`, lesson)
			end := firstLessonEnd.Add(domain.LessonEndGrace + time.Minute)
			want := []domain.UserID{p.student, {10}}
			if phase == "after purge" {
				end = firstLessonStart.Add(domain.DeletedAccountRetention)
				want = want[1:]
			}

			h.tickAt(t, end)

			if h.lessonState(t, lesson) != "ended" || !slices.Equal(h.rosterOf(t, lesson), want) {
				t.Fatalf("status %s and roster %v, want ended with %v", h.lessonState(t, lesson), h.rosterOf(t, lesson), want)
			}
			if phase == "after purge" && h.userExists(t, studentEmail) {
				t.Fatal("the departing account was not purged")
			}
			h.checkUnfrozenAttendance(t, lesson)
			h.noLessonCharge(t, lesson)
		})
	}
}
