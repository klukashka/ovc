package api_test

import (
	"encoding/json"
	"net/http"
	"testing"

	"ovc/backend/internal/domain"
)

type cardSummaryBody struct {
	ID              string         `json:"id"`
	State           string         `json:"state"`
	CurrentLesson   *summaryLesson `json:"current_lesson"`
	OpenAssignments int64          `json:"open_assignments"`
	AwaitingReview  int64          `json:"awaiting_review"`
}

func (h *authHarness) cardSummary(t *testing.T, token string, card string) cardSummaryBody {
	t.Helper()
	result := h.send(t, http.MethodGet, studentsPath+"/"+card, "", jsonCall(token))
	if result.status != http.StatusOK {
		t.Fatalf("the card answered %s", describe(result))
	}
	var body cardSummaryBody
	if err := json.Unmarshal([]byte(result.body), &body); err != nil {
		t.Fatalf("not a card: %s", result.body)
	}
	return body
}

func TestStudentCardCurrentLessonIsTheLiveLessonWhileItIsLive(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	parties := h.sharedStudent(t)
	lesson := h.liveLessonOf(t, parties.ownerToken, parties.ownerCard)

	card := h.cardSummary(t, parties.ownerToken, parties.ownerCard)

	if card.CurrentLesson == nil || card.CurrentLesson.ID != lesson || card.CurrentLesson.Status != "live" {
		t.Fatalf("the card's current lesson is %+v", card.CurrentLesson)
	}
}

func TestStudentCardCurrentLessonNeverShowsTheOtherTutorsLiveLessonWithASharedStudent(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	parties := h.sharedStudent(t)
	h.liveLessonOf(t, parties.otherToken, parties.otherCard)

	card := h.cardSummary(t, parties.ownerToken, parties.ownerCard)

	if card.CurrentLesson != nil {
		t.Fatalf("the owner's card shows the other tutor's lesson %+v", card.CurrentLesson)
	}
}

func TestStudentCardWorkCountsOnlyTheTutorsOwnIssuesForASharedStudent(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	parties := h.sharedStudent(t)
	otherTemplate := h.readyTemplate(t, parties.otherToken, "Trip to Rome", 41).ID
	h.issuedWithStatus(t, parties.otherToken, otherTemplate, toCard(parties.otherCard), domain.SubmissionSubmitted)
	ownerTemplate := h.readyTemplate(t, parties.ownerToken, "Trip to Paris", 40).ID
	h.issuedWithStatus(t, parties.ownerToken, ownerTemplate, toCard(parties.ownerCard), domain.SubmissionNotStarted)

	card := h.cardSummary(t, parties.ownerToken, parties.ownerCard)

	if card.OpenAssignments != 1 || card.AwaitingReview != 0 {
		t.Fatalf("the owner's card counts %d open and %d needing checking", card.OpenAssignments, card.AwaitingReview)
	}
}

func TestStudentCardASubmittedSubmissionCountsAsOpenAndAsNeedingChecking(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	parties := h.sharedStudent(t)
	template := h.readyTemplate(t, parties.ownerToken, "Trip to Paris", 40).ID
	h.issuedWithStatus(t, parties.ownerToken, template, toCard(parties.ownerCard), domain.SubmissionSubmitted)

	card := h.cardSummary(t, parties.ownerToken, parties.ownerCard)

	if card.OpenAssignments != 1 || card.AwaitingReview != 1 {
		t.Fatalf("the card counts %d open and %d needing checking", card.OpenAssignments, card.AwaitingReview)
	}
}

func TestStudentCardWithdrawnAndErasePendingIssuesCountInNeitherNumber(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	parties := h.sharedStudent(t)
	template := h.readyTemplate(t, parties.ownerToken, "Trip to Paris", 40).ID
	withdrawn := h.issuedWithStatus(t, parties.ownerToken, template, toCard(parties.ownerCard), domain.SubmissionSubmitted)
	h.mustAnswer(t, h.withdrawIssue(t, parties.ownerToken, withdrawn.ID), http.StatusOK)
	erased := h.issuedWithStatus(t, parties.ownerToken, template, toCard(parties.ownerCard), domain.SubmissionSubmitted)
	h.markIssueForErasure(t, erased.ID)

	card := h.cardSummary(t, parties.ownerToken, parties.ownerCard)

	if card.OpenAssignments != 0 || card.AwaitingReview != 0 {
		t.Fatalf("the card counts %d open and %d needing checking", card.OpenAssignments, card.AwaitingReview)
	}
}

func TestStudentCardAutomaticallyCheckedWorkCountsInNeitherNumber(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	parties := h.sharedStudent(t)
	template := h.readyTemplate(t, parties.ownerToken, "Trip to Paris", 40).ID
	h.issuedWithStatus(t, parties.ownerToken, template, toCard(parties.ownerCard), domain.SubmissionChecked)

	card := h.cardSummary(t, parties.ownerToken, parties.ownerCard)

	if card.OpenAssignments != 0 || card.AwaitingReview != 0 {
		t.Fatalf("the card counts %d open and %d needing checking", card.OpenAssignments, card.AwaitingReview)
	}
}

func TestStudentCardAnEndedCardKeepsItsSubmittedWorkInBothCounts(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	parties := h.linkedForChat(t, token, 10)
	template := h.readyTemplate(t, token, "Trip to Paris", 40).ID
	h.issuedWithStatus(t, token, template, toCard(parties.card), domain.SubmissionSubmitted)
	h.ended(t, token, parties.card)

	card := h.cardSummary(t, token, parties.card)

	if card.State != "ended" || card.OpenAssignments != 1 || card.AwaitingReview != 1 {
		t.Fatalf("the ended card is %+v", card)
	}
}

func TestStudentCardAnEndedCardShowsAOneToOneLessonUnderWayAtItsEndingAsTheCurrentLesson(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	parties := h.linkedForChat(t, token, 10)
	lesson := h.liveLessonOf(t, token, parties.card)
	h.ended(t, token, parties.card)

	card := h.cardSummary(t, token, parties.card)

	if card.State != "ended" || card.CurrentLesson == nil || card.CurrentLesson.ID != lesson {
		t.Fatalf("the ended card is %+v", card)
	}
}

func TestStudentCardAReclaimPendingCardCountsOnlyTheTutorsOwnWork(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	parties := h.sharedStudent(t)
	otherTemplate := h.readyTemplate(t, parties.otherToken, "Trip to Rome", 41).ID
	h.issuedWithStatus(t, parties.otherToken, otherTemplate, toCard(parties.otherCard), domain.SubmissionSubmitted)
	ownerTemplate := h.readyTemplate(t, parties.ownerToken, "Trip to Paris", 40).ID
	h.issuedWithStatus(t, parties.ownerToken, ownerTemplate, toCard(parties.ownerCard), domain.SubmissionNotStarted)
	h.setRelationshipState(t, parties.ownerCard, domain.RelationshipReclaimPending)

	card := h.cardSummary(t, parties.ownerToken, parties.ownerCard)

	if card.State != "reclaim_pending" || card.OpenAssignments != 1 || card.AwaitingReview != 0 {
		t.Fatalf("the reclaim-pending card is %+v", card)
	}
}
