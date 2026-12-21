package schemas

import (
	"ovc/backend/internal/domain"
	"time"
)

type TutorExportFinanceLedger struct {
	FinanceLedger
	AttachedRelationshipID string            `json:"attached_relationship_id"`
	Name                   *string           `json:"name"`
	Label                  *domain.LabelKind `json:"label"`
}

type TutorExportFinanceReport struct{ FinanceReport }

type StudentExportFinance struct {
	Tutor     StudentFinanceTutor         `json:"tutor"`
	TutorName string                      `json:"tutor_name"`
	Entries   []StudentExportFinanceEntry `json:"entries"`
	Marks     []StudentExportPaymentMark  `json:"marks"`
}

type StudentExportFinanceEntry struct {
	ID              string                 `json:"id"`
	Kind            string                 `json:"kind"`
	CreatedAt       time.Time              `json:"created_at"`
	Amount          int64                  `json:"amount"`
	LessonTitle     *string                `json:"lesson_title"`
	StartsAt        *time.Time             `json:"starts_at"`
	Group           *bool                  `json:"group"`
	Price           *int64                 `json:"price"`
	Attendance      *domain.AttendanceMark `json:"attendance"`
	Reason          *string                `json:"reason"`
	Note            *string                `json:"note"`
	MarkID          *string                `json:"mark_id"`
	ReversedEntryID *string                `json:"reversed_entry_id"`
}

type StudentExportPaymentMark struct {
	ID             string                  `json:"id"`
	PaidOn         string                  `json:"paid_on"`
	Amount         int64                   `json:"amount"`
	Note           *string                 `json:"note"`
	State          domain.PaymentMarkState `json:"state"`
	RejectReason   *string                 `json:"reject_reason"`
	DecidedAt      *time.Time              `json:"decided_at"`
	CreatedAt      time.Time               `json:"created_at"`
	PaymentEntryID *string                 `json:"payment_entry_id"`
}

type TutorExportFinanceRecord struct {
	ID         string            `json:"id"`
	Kind       FinanceRecordKind `json:"kind"`
	Amount     int64             `json:"amount"`
	OccurredOn string            `json:"occurred_on"`
	Category   string            `json:"category"`
	Note       *string           `json:"note"`
	Version    int32             `json:"version"`
	CreatedAt  time.Time         `json:"created_at"`
	UpdatedAt  time.Time         `json:"updated_at"`
}

type TutorExportFinanceEntry struct {
	ID                        string            `json:"id"`
	LedgerID                  string            `json:"ledger_id"`
	Kind                      string            `json:"kind"`
	Amount                    int64             `json:"amount"`
	Direction                 *string           `json:"direction"`
	LessonID                  *string           `json:"lesson_id"`
	ParticipantRelationshipID *string           `json:"participant_relationship_id"`
	ReversedEntryID           *string           `json:"reversed_entry_id"`
	TransferID                *string           `json:"transfer_id"`
	UndoesTransferID          *string           `json:"undoes_transfer_id"`
	Reason                    *string           `json:"reason"`
	Note                      *string           `json:"note"`
	NoteVisible               bool              `json:"note_visible"`
	AuthorID                  *string           `json:"author_id"`
	PaymentDate               *string           `json:"payment_date"`
	CreatedAt                 time.Time         `json:"created_at"`
	LedgerKind                domain.LedgerKind `json:"ledger_kind"`
	SignedAmount              int64             `json:"signed_amount"`
	LessonTitle               *string           `json:"lesson_title"`
	ReversedAt                *time.Time        `json:"reversed_at"`
	CanUndo                   bool              `json:"can_undo"`
	Student                   string            `json:"student"`
	StartsAt                  *time.Time        `json:"starts_at"`
	MarkID                    *string           `json:"mark_id"`
}

type TutorExportPaymentMark struct {
	ID             string                  `json:"id"`
	PaidOn         string                  `json:"paid_on"`
	Amount         int64                   `json:"amount"`
	Note           *string                 `json:"note"`
	State          domain.PaymentMarkState `json:"state"`
	RejectReason   *string                 `json:"reject_reason"`
	DecidedAt      *time.Time              `json:"decided_at"`
	CreatedAt      time.Time               `json:"created_at"`
	PaymentEntryID *string                 `json:"payment_entry_id"`
	RelationshipID string                  `json:"relationship_id"`
	Student        string                  `json:"student"`
}

type TutorExportPaymentRow struct {
	Source             string  `json:"source"`
	EntryStudent       *string `json:"entry_student"`
	EntryID            *string `json:"entry_id"`
	EntryMarkID        *string `json:"entry_mark_id"`
	EntryPaymentDate   *string `json:"entry_payment_date"`
	EntryAmount        *int64  `json:"entry_amount"`
	EntryNote          *string `json:"entry_note"`
	MarkStudent        *string `json:"mark_student"`
	MarkID             *string `json:"mark_id"`
	MarkPaidOn         *string `json:"mark_paid_on"`
	MarkAmount         *int64  `json:"mark_amount"`
	MarkNote           *string `json:"mark_note"`
	MarkState          *string `json:"mark_state"`
	MarkRejectReason   *string `json:"mark_reject_reason"`
	MarkPaymentEntryID *string `json:"mark_payment_entry_id"`
}
