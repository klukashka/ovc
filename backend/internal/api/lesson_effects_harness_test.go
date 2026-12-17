package api_test

import (
	"context"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/adapters/mail"
	"ovc/backend/internal/domain"
)

const (
	effectSeriesDate   = "2030-04-01"
	archivedGroupName  = "Evening club"
	provisionalStudent = 30
)

func (h *authHarness) instantOf(t *testing.T, query string, key string) time.Time {
	t.Helper()
	var instant *time.Time
	if err := h.database.Pool.QueryRow(context.Background(), query, key).Scan(&instant); err != nil {
		t.Fatal(err)
	}
	if instant == nil {
		t.Fatalf("%s holds no instant for %s", query, key)
	}
	return *instant
}

func (h *authHarness) endedAtOf(t *testing.T, card string) time.Time {
	t.Helper()
	return h.instantOf(t, "SELECT ended_at FROM relationships WHERE id = $1::uuid", card)
}

func (h *authHarness) archivedAtOf(t *testing.T, group string) time.Time {
	t.Helper()
	return h.instantOf(t, "SELECT archived_at FROM groups WHERE id = $1::uuid", group)
}

func (h *authHarness) deletedAtOf(t *testing.T, user domain.UserID) time.Time {
	t.Helper()
	return h.instantOf(t, "SELECT deleted_at FROM users WHERE id = $1::uuid", user.String())
}

func (h *authHarness) rosterRowsOf(t *testing.T, student domain.UserID) int64 {
	t.Helper()
	return h.countRows(t, "SELECT count(lesson_id) FROM lesson_roster WHERE student_id = $1::uuid", student.String())
}

func (h *authHarness) effectEmailsQueued(t *testing.T) int64 {
	t.Helper()
	var queued int64
	err := h.database.Pool.QueryRow(context.Background(),
		"SELECT count(id) FROM outbox WHERE kind LIKE 'lesson.%' OR kind IN ('relationship.ended', 'group.archived', 'tutor.deleted')").Scan(&queued)
	if err != nil {
		t.Fatal(err)
	}
	return queued
}

func (h *authHarness) cancelledBy(t *testing.T, lessons []string, cause string, at time.Time, roster ...domain.UserID) {
	t.Helper()
	for _, lesson := range lessons {
		stored := h.storedLesson(t, lesson)
		if stored.Status != "cancelled" || stored.Cause == nil || *stored.Cause != cause || stored.Cancelled == nil || !stored.Cancelled.Equal(at) {
			t.Fatalf("lesson %s is stored as %+v, want cancelled by %s at %s", lesson, stored, cause, at)
		}
		if frozen := h.rosterOf(t, lesson); !slices.Equal(frozen, roster) {
			t.Fatalf("lesson %s has the roster %v, want %v", lesson, frozen, roster)
		}
	}
}

func listedLessons(message mail.SinkMessage) []string {
	var listed []string
	for _, line := range strings.Split(message.Text, "\n") {
		if strings.HasPrefix(line, "- ") {
			listed = append(listed, strings.TrimPrefix(line, "- "))
		}
	}
	return listed
}

func (h *authHarness) emailsWithSubject(t *testing.T, recipient string, subject string) []mail.SinkMessage {
	t.Helper()
	var found []mail.SinkMessage
	for _, message := range h.mailTo(t, recipient) {
		if message.Subject == subject {
			found = append(found, message)
		}
	}
	return found
}

type discardableLink struct {
	tutor      domain.UserID
	tutorToken string
	card       string
	student    domain.UserID
}

type discardPath struct {
	confirmed bool
	deleted   bool
	prepare   func(t *testing.T, h *authHarness, link discardableLink) string
	link      func(t *testing.T, h *authHarness) discardableLink
	discard   func(t *testing.T, h *authHarness, link discardableLink, student string)
}

func seededProvisionalLink(t *testing.T, h *authHarness) discardableLink {
	t.Helper()
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	card := h.linkedCard(t, tutor, provisionalStudent, domain.RelationshipProvisional)
	return discardableLink{tutor: tutor, tutorToken: token, card: card, student: domain.UserID{provisionalStudent}}
}

func squattedLink(t *testing.T, h *authHarness) discardableLink {
	t.Helper()
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	card, student := h.squat(t, token, memberEmail(provisionalStudent), memberEmail(provisionalStudent))
	return discardableLink{tutor: tutor, tutorToken: token, card: card.ID, student: student}
}

func (p discardPath) ready(t *testing.T, h *authHarness, link discardableLink) string {
	t.Helper()
	if p.prepare != nil {
		return p.prepare(t, h, link)
	}
	return h.studentToken(t, provisionalStudent)
}

func reclaimBeforeDiscard(t *testing.T, h *authHarness, _ discardableLink) string {
	t.Helper()
	return h.reclaimed(t, memberEmail(provisionalStudent))
}

func tutorDeletionPath() discardPath {
	return discardPath{link: seededProvisionalLink, discard: func(t *testing.T, h *authHarness, link discardableLink, _ string) {
		t.Helper()
		h.mustAnswer(t, h.deleteMe(t, link.tutorToken, accountPassword), http.StatusNoContent)
	}}
}

func discardPaths() map[string]discardPath {
	return map[string]discardPath{
		"a removal": {link: seededProvisionalLink, discard: func(t *testing.T, h *authHarness, link discardableLink, _ string) {
			t.Helper()
			h.mustAnswer(t, h.removeStudent(t, link.tutorToken, link.card), http.StatusOK)
		}},
		"stop studying": {link: seededProvisionalLink, discard: func(t *testing.T, h *authHarness, link discardableLink, student string) {
			t.Helper()
			h.mustAnswer(t, h.stopStudying(t, student, link.card), http.StatusNoContent)
		}},
		"a dropped reclaim link": {confirmed: true, link: squattedLink, prepare: reclaimBeforeDiscard, discard: func(t *testing.T, h *authHarness, link discardableLink, owner string) {
			t.Helper()
			h.mustAnswer(t, h.decideReclaim(t, owner, reclaimChoice{DropLinks: []string{link.card}}), http.StatusOK)
		}},
		"reclaim expiry": {confirmed: true, link: squattedLink, prepare: reclaimBeforeDiscard, discard: func(t *testing.T, h *authHarness, link discardableLink, _ string) {
			t.Helper()
			h.tickAt(t, *h.reclaimDeadline(t, link.student))
		}},
		"keeping a blocked tutor's link": {confirmed: true, link: squattedLink, prepare: func(t *testing.T, h *authHarness, link discardableLink) string {
			t.Helper()
			owner := reclaimBeforeDiscard(t, h, link)
			if _, err := h.store.Repositories().Users.Block(t.Context(), link.tutor, h.now(t)); err != nil {
				t.Fatal(err)
			}
			return owner
		}, discard: func(t *testing.T, h *authHarness, link discardableLink, owner string) {
			t.Helper()
			h.mustAnswer(t, h.decideReclaim(t, owner, reclaimChoice{KeepLinks: []string{link.card}}), http.StatusOK)
		}},
		"the cleanup": {deleted: true, link: seededProvisionalLink, discard: func(t *testing.T, h *authHarness, _ discardableLink, _ string) {
			t.Helper()
			h.tickAt(t, authStart.Add(8*24*time.Hour))
			if h.userExists(t, memberEmail(provisionalStudent)) {
				t.Fatal("the cleanup kept the unconfirmed account")
			}
		}},
		"immediate purge": {deleted: true, link: seededProvisionalLink, discard: func(t *testing.T, h *authHarness, _ discardableLink, student string) {
			t.Helper()
			h.mustAnswer(t, h.deleteMe(t, student, accountPassword), http.StatusNoContent)
			if h.userExists(t, memberEmail(provisionalStudent)) {
				t.Fatal("the immediate purge kept the unconfirmed account")
			}
		}},
		"student deletion during reclaim": {deleted: true, link: squattedLink, prepare: reclaimBeforeDiscard, discard: func(t *testing.T, h *authHarness, _ discardableLink, owner string) {
			t.Helper()
			h.mustAnswer(t, h.deleteMe(t, owner, ownerPassword), http.StatusNoContent)
		}},
		"student deletion with a provisional link": {deleted: true, link: func(t *testing.T, h *authHarness) discardableLink {
			t.Helper()
			tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
			card := h.linkedCard(t, tutor, provisionalStudent, domain.RelationshipActive)
			h.setRelationshipState(t, card, domain.RelationshipProvisional)
			return discardableLink{tutor: tutor, tutorToken: token, card: card, student: domain.UserID{provisionalStudent}}
		}, discard: func(t *testing.T, h *authHarness, _ discardableLink, student string) {
			t.Helper()
			h.mustAnswer(t, h.deleteMe(t, student, accountPassword), http.StatusNoContent)
		}},
	}
}

func (h *authHarness) effectSeries(t *testing.T, token string, card string) createdLessons {
	t.Helper()
	request := oneOffFor(card, effectSeriesDate, "18:00").weekly([]int{1}, 3)
	request.AllowOverlap = true
	return h.scheduled(t, token, request)
}

func (h *authHarness) archive(t *testing.T, token string, group string) response {
	t.Helper()
	return h.groupCall(t, token, http.MethodPost, group, "/archive", "")
}
