package api_test

import (
	"net/http"
	"testing"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/testdb"
)

func (h *authHarness) pastLessonWithNote(t *testing.T, card string) string {
	t.Helper()
	var id string
	err := h.database.Pool.QueryRow(t.Context(), `
INSERT INTO lessons (id, tutor_id, relationship_id, title, starts_at, duration_minutes, status, ended_at, timezone, private_note, created_at, updated_at)
SELECT gen_random_uuid(), tutor_id, id, 'Past lesson', $2::timestamptz - interval '1 hour', 60, 'ended', $2, 'UTC', 'Old note', $2, $2
FROM relationships WHERE id = $1::uuid RETURNING id::text`, card, h.now(t)).Scan(&id)
	if err != nil {
		t.Fatal(err)
	}
	return id
}

func (h *authHarness) checkCardLessonNote(t *testing.T, lesson, card, expected string) {
	t.Helper()
	var matches bool
	err := h.database.Pool.QueryRow(t.Context(), "SELECT relationship_id = $2::uuid AND private_note = $3 FROM lessons WHERE id = $1::uuid", lesson, card, expected).Scan(&matches)
	if err != nil {
		t.Fatal(err)
	}
	if !matches {
		t.Fatalf("unexpected card or private note for lesson %s", lesson)
	}
}

func TestWithdrawalErasesNotesAndKeepsBothPastAndFutureLessons(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	token, card, future := h.invitedLesson(t)
	past := h.pastLessonWithNote(t, card.ID)
	h.seedPrivateLessonNote(t, token, future, "Erase on withdrawal")

	result := h.cardCall(t, token, http.MethodDelete, card.ID, "", "")

	h.mustAnswer(t, result, http.StatusNoContent)
	h.checkCardLessonNote(t, past, card.ID, "")
	h.checkCardLessonNote(t, future, card.ID, "")
}

func TestStudentPurgeErasesNotesOnActiveEndedAndEarlierDiscardedCards(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.activeStudentInAGroup(t)
	second, _ := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 3, secondTutorEmail)
	ended := h.seedCard(t, second, 4, domain.RelationshipEnded, &p.student)
	discarded := h.seedCard(t, p.tutor, 5, domain.RelationshipDiscarded, &p.student)
	other := h.linkedCard(t, p.tutor, 6, domain.RelationshipActive)
	activeLesson := h.pastLessonWithNote(t, p.card.ID)
	endedLesson := h.pastLessonWithNote(t, ended)
	discardedLesson := h.pastLessonWithNote(t, discarded)
	otherLesson := h.pastLessonWithNote(t, other)
	group := h.scheduled(t, p.tutorToken, groupLessonFor(p.group.ID, effectSeriesDate, "18:00")).Lessons[0].ID
	h.seedPrivateLessonNote(t, p.tutorToken, group, "Group note")
	h.markDeleted(t, p.student, authStart.Add(-31*24*time.Hour))

	count, err := h.purger.PurgeDeleted(t.Context(), h.now(t))

	if err != nil || count != 1 {
		t.Fatalf("purged %d accounts: %v", count, err)
	}
	h.checkCardLessonNote(t, activeLesson, p.card.ID, "")
	h.checkCardLessonNote(t, endedLesson, ended, "")
	h.checkCardLessonNote(t, discardedLesson, discarded, "")
	h.checkCardLessonNote(t, otherLesson, other, "Old note")
	if h.countRows(t, "SELECT count(*) FROM lessons WHERE id = $1::uuid AND private_note = 'Group note'", group) != 1 {
		t.Fatal("student purge lost a group lesson or its note")
	}
}

func (h *authHarness) purgeForNoteErasure(t *testing.T) <-chan pendingAnswer {
	t.Helper()
	ctx, now := t.Context(), h.now(t)
	done := make(chan pendingAnswer, 1)
	go func() {
		count, err := h.purger.PurgeDeleted(ctx, now)
		status := http.StatusInternalServerError
		if count == 1 {
			status = http.StatusNoContent
		}
		done <- pendingAnswer{result: response{status: status}, err: err}
	}()
	return done
}

func TestLessonNoteWritesSerializeWithErasureOnTheTutorProfile(t *testing.T) {
	t.Parallel()
	for _, test := range []struct {
		name   string
		state  domain.RelationshipState
		status int
	}{
		{"withdrawal", domain.RelationshipInvited, http.StatusNoContent},
		{"removal", domain.RelationshipProvisional, http.StatusOK},
		{"student purge", domain.RelationshipEnded, http.StatusNoContent},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()
			h := newFlowHarnessForLockContention(t)
			tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
			var card string
			var erase func() <-chan pendingAnswer
			headers := jsonCall(token)
			switch test.state {
			case domain.RelationshipInvited:
				card = h.newCard(t, token, cardName, "").ID
				erase = func() <-chan pendingAnswer {
					return h.sendInBackground(http.MethodDelete, "/api/v1/students/"+card, "", headers)
				}
			case domain.RelationshipProvisional:
				card = h.linkedCard(t, tutor, provisionalStudent, test.state)
				erase = func() <-chan pendingAnswer {
					return h.sendInBackground(http.MethodPost, "/api/v1/students/"+card+"/remove", "", headers)
				}
			case domain.RelationshipEnded:
				card = h.linkedCard(t, tutor, 2, test.state)
				h.markDeleted(t, domain.UserID{2}, authStart.Add(-31*24*time.Hour))
				erase = func() <-chan pendingAnswer { return h.purgeForNoteErasure(t) }
			case domain.RelationshipReclaimPending, domain.RelationshipActive, domain.RelationshipDiscarded:
				t.Fatal("unsupported erasure path")
			}
			lesson := h.pastLessonWithNote(t, card)
			hold := h.database.HoldRow(t, "SELECT "+testdb.LockedRowPosition+" FROM tutor_profiles WHERE user_id=$1::uuid FOR UPDATE", tutor.String())

			write := h.sendInBackground(http.MethodPut, lessonsRoute+"/"+lesson+"/private-note", `{"note":"Concurrent note"}`, jsonCall(token))
			erasing := erase()
			h.database.AwaitDirectWaitersOn(t, hold.Row, 2)
			hold.Release(t)

			h.mustAnswer(t, awaitAnswer(t, erasing), test.status)
			result := awaitAnswer(t, write)
			if result.status != http.StatusNoContent {
				assertRefused(t, "write after erasure", result, http.StatusNotFound, "not_found")
			}
			h.checkCardLessonNote(t, lesson, card, "")
		})
	}
}
