package api_test

import (
	"testing"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

func TestHomeworkNotificationVisibilityQueriesAgree(t *testing.T) {
	t.Parallel()
	for _, state := range []domain.RelationshipState{domain.RelationshipActive, domain.RelationshipProvisional, domain.RelationshipEnded, domain.RelationshipReclaimPending, domain.RelationshipDiscarded} {
		t.Run(string(state), func(t *testing.T) {
			t.Parallel()
			h := newAuthHarness(t)
			parties := h.activeStudentInAGroup(t)
			for _, marked := range []bool{false, true} {
				issue, submissions := h.issueWork(t, parties.tutorToken, toCard(parties.card.ID), "Visibility", string(domain.AnswerPolicyNever), nil, readyBlocks(40)...)
				submission := submissions[0].id
				if marked {
					h.markIssueForErasure(t, issue)
				}
				h.seedRecentUpdate(t, repositories.NewNotification{
					UserID: parties.student, TutorID: &parties.tutor, StudentID: &parties.student,
					Event: domain.NotificationIssueWithdrawn, SubjectID: parsedSessionResource[domain.EntityID](t, submission), CreatedAt: h.now(t),
				})
			}
			h.setRelationshipState(t, parties.card.ID, state)
			positive := h.seedRecentUpdate(t, repositories.NewNotification{UserID: parties.student, Event: domain.NotificationExportReady, CreatedAt: h.now(t)})

			listed, err := h.store.Repositories().Notifications.Recent(t.Context(), parties.student, domain.RoleStudent, h.now(t))

			if err != nil {
				t.Fatal(err)
			}
			withdrawals, controls := 0, 0
			for _, row := range listed {
				if row.Event == domain.NotificationIssueWithdrawn {
					withdrawals++
				}
				if row.ID.String() == positive {
					controls++
				}
			}
			want := 1
			if state == domain.RelationshipProvisional || state == domain.RelationshipReclaimPending || state == domain.RelationshipDiscarded {
				want = 0
			}
			if withdrawals != want || controls != 1 {
				t.Fatalf("recent homework visibility: withdrawals=%d want=%d controls=%d", withdrawals, want, controls)
			}
		})
	}
}
