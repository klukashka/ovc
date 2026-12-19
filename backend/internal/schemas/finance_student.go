package schemas

import (
	"time"

	"github.com/danielgtaylor/huma/v2"

	"ovc/backend/internal/domain"
)

type PaymentMark struct {
	ID             string                  `json:"id" format:"uuid"`
	PaidOn         string                  `json:"paid_on" format:"date"`
	Amount         int64                   `json:"amount"`
	Note           *string                 `json:"note" nullable:"true"`
	State          domain.PaymentMarkState `json:"state" enum:"pending,confirmed,rejected"`
	RejectReason   *string                 `json:"reject_reason" nullable:"true"`
	DecidedAt      *time.Time              `json:"decided_at" nullable:"true"`
	CreatedAt      time.Time               `json:"created_at"`
	PaymentEntryID *string                 `json:"payment_entry_id" format:"uuid" nullable:"true"`
	Receipt        *FinanceReceipt         `json:"receipt"`
}

func (PaymentMark) TransformSchema(_ huma.Registry, schema *huma.Schema) *huma.Schema {
	return nullableReferences(schema, "receipt")
}

type PaymentMarks struct {
	Marks []PaymentMark `json:"marks" nullable:"false"`
}

type StudentFinanceTutor struct {
	TutorID        string `json:"tutor_id" format:"uuid"`
	RelationshipID string `json:"relationship_id" format:"uuid"`
	Balance        int64  `json:"balance"`
}

type StudentFinanceTutors struct {
	Tutors []StudentFinanceTutor `json:"tutors" nullable:"false"`
}

type StudentFinance struct {
	RelationshipID string                `json:"relationship_id" format:"uuid"`
	Balance        int64                 `json:"balance"`
	Entries        []StudentFinanceEntry `json:"entries" nullable:"false"`
	NextCursor     *string               `json:"next_cursor" nullable:"true"`
	Marks          []PaymentMark         `json:"marks" nullable:"false"`
}

type StudentFinanceEntry struct {
	ID              string                 `json:"id" format:"uuid"`
	Kind            string                 `json:"kind" enum:"charge,fine,payment,correction,carried_over,reversal"`
	CreatedAt       time.Time              `json:"created_at"`
	Amount          int64                  `json:"amount"`
	LessonTitle     *string                `json:"lesson_title" nullable:"true"`
	StartsAt        *time.Time             `json:"starts_at" nullable:"true"`
	Group           *bool                  `json:"group" nullable:"true"`
	Price           *int64                 `json:"price" nullable:"true"`
	Attendance      *domain.AttendanceMark `json:"attendance" nullable:"true" enum:"present,absent_free,absent_charged,not_held"`
	Reason          *string                `json:"reason" nullable:"true" enum:"tutor,illness,student_skip,holiday"`
	Note            *string                `json:"note" nullable:"true"`
	MarkID          *string                `json:"mark_id" format:"uuid" nullable:"true"`
	ReversedEntryID *string                `json:"reversed_entry_id" format:"uuid" nullable:"true"`
	Receipt         *FinanceReceipt        `json:"receipt"`
}

func (StudentFinanceEntry) TransformSchema(_ huma.Registry, schema *huma.Schema) *huma.Schema {
	return nullableReferences(schema, "receipt")
}
