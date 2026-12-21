package domain_test

import (
	"testing"

	"ovc/backend/internal/domain"
)

func TestDailyEmailCapForEachCappedGroup(t *testing.T) {
	for _, tt := range []struct {
		group   domain.EmailGroup
		purpose domain.RateLimitPurpose
		limit   int32
	}{
		{domain.EmailGroupHomework, domain.PurposeHomeworkEmails, 20},
		{domain.EmailGroupResults, domain.PurposeHomeworkEmails, 20},
		{domain.EmailGroupSubmissions, domain.PurposeSubmissionEmails, 50},
		{domain.EmailGroupLessonReminders, domain.PurposeLessonEmails, 20},
		{domain.EmailGroupLessonChanges, domain.PurposeLessonEmails, 20},
		{domain.EmailGroupLowBalance, domain.PurposeLowBalanceEmails, 10},
		{domain.EmailGroupPaymentMarks, domain.PurposePaymentMarkEmails, 10},
	} {
		t.Run(string(tt.group), func(t *testing.T) {
			purpose, limit := domain.DailyEmailCap(tt.group)

			if purpose != tt.purpose || limit != tt.limit {
				t.Fatalf("got %s/%d, want %s/%d", purpose, limit, tt.purpose, tt.limit)
			}
		})
	}
}

func TestOnlyMorningSummaryRequiresOptIn(t *testing.T) {
	for _, role := range []domain.Role{domain.RoleTutor, domain.RoleStudent} {
		for _, group := range domain.EmailGroupsOf(role) {
			enabled := domain.DefaultEnabled(group)

			if enabled != (group != domain.EmailGroupMorningSummary) {
				t.Errorf("unexpected default for %s", group)
			}
		}
	}
}
