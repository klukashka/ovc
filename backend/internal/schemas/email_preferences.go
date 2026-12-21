package schemas

import "ovc/backend/internal/domain"

type EmailPreference struct {
	Group   domain.EmailGroup `json:"group" enum:"lesson_reminders,lesson_changes,homework,results,submissions,message_digest,low_balance,payment_marks"`
	Enabled bool              `json:"enabled"`
}

type EmailPreferences struct {
	Groups []EmailPreference `json:"groups" maxItems:"8" nullable:"false"`
}

type EmailPreferencesView struct {
	Groups                     []EmailPreference `json:"groups" maxItems:"8" nullable:"false"`
	StudentLowBalanceAvailable bool              `json:"student_low_balance_available"`
}

type UnsubscribePreview struct {
	Group domain.EmailGroup `json:"group" enum:"lesson_reminders,lesson_changes,homework,results,submissions,message_digest,low_balance,payment_marks"`
}
