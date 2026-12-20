package schemas

import (
	"time"

	"github.com/danielgtaylor/huma/v2"

	"ovc/backend/internal/domain"
)

type FinanceSettings struct {
	DefaultPrice        *int64 `json:"default_price" nullable:"true" minimum:"1" maximum:"100000000"`
	LowBalanceThreshold *int64 `json:"low_balance_threshold" nullable:"true" minimum:"0"`
}

type FinanceSettingsChange struct {
	FinanceSettings
	ExpectedDefaultPrice        *int64 `json:"expected_default_price" nullable:"true" minimum:"1" maximum:"100000000"`
	ExpectedLowBalanceThreshold *int64 `json:"expected_low_balance_threshold" nullable:"true" minimum:"0"`
}

type GroupPrice struct {
	DefaultPrice *int64 `json:"default_price" nullable:"true" minimum:"1" maximum:"100000000"`
}

type GroupPriceChange struct {
	GroupPrice
	ExpectedDefaultPrice *int64 `json:"expected_default_price" nullable:"true" minimum:"1" maximum:"100000000"`
}

type LessonPrice struct {
	PriceOverride *int64 `json:"price_override" nullable:"true" minimum:"1" maximum:"100000000"`
	Free          bool   `json:"free"`
}

type LessonPriceChange struct {
	LessonPrice
	ExpectedPriceOverride *int64 `json:"expected_price_override" nullable:"true" minimum:"1" maximum:"100000000"`
	ExpectedFree          bool   `json:"expected_free"`
}

type FinanceLedger struct {
	Origin               string            `json:"origin" enum:"own,merged,removed"`
	ID                   string            `json:"id" format:"uuid"`
	Kind                 domain.LedgerKind `json:"kind" enum:"tutor_only,shared"`
	OriginRelationshipID string            `json:"origin_relationship_id" format:"uuid"`
	OpenedAt             time.Time         `json:"opened_at"`
	Balance              int64             `json:"balance"`
}

type FinanceCard struct {
	RelationshipID     string          `json:"relationship_id" format:"uuid"`
	Settings           FinanceSettings `json:"settings"`
	Ledgers            []FinanceLedger `json:"ledgers" nullable:"false"`
	Balance            int64           `json:"balance"`
	SharedLedgerID     *string         `json:"shared_ledger_id" format:"uuid" nullable:"true"`
	RecipientAccountID *string         `json:"recipient_account_id" format:"uuid" nullable:"true"`
	RecipientName      *string         `json:"recipient_name" nullable:"true"`
	RecipientEmail     *string         `json:"recipient_email" nullable:"true"`
	StudentAccess      bool            `json:"student_access"`
	OwnPrivate         bool            `json:"own_private"`
}

type LedgerEntry struct {
	ID                        string    `json:"id" format:"uuid"`
	LedgerID                  string    `json:"ledger_id" format:"uuid"`
	Kind                      string    `json:"kind" enum:"charge,fine,payment,correction,transfer_out,transfer_in,reversal"`
	Amount                    int64     `json:"amount"`
	Direction                 *string   `json:"direction" nullable:"true" enum:"up,down"`
	LessonID                  *string   `json:"lesson_id" format:"uuid" nullable:"true"`
	ParticipantRelationshipID *string   `json:"participant_relationship_id" format:"uuid" nullable:"true"`
	ReversedEntryID           *string   `json:"reversed_entry_id" format:"uuid" nullable:"true"`
	TransferID                *string   `json:"transfer_id" format:"uuid" nullable:"true"`
	UndoesTransferID          *string   `json:"undoes_transfer_id" format:"uuid" nullable:"true"`
	Reason                    *string   `json:"reason" nullable:"true"`
	Note                      *string   `json:"note" nullable:"true"`
	NoteVisible               bool      `json:"note_visible"`
	AuthorID                  *string   `json:"author_id" format:"uuid" nullable:"true"`
	PaymentDate               *string   `json:"payment_date" format:"date" nullable:"true"`
	CreatedAt                 time.Time `json:"created_at"`
}

type LedgerEntries struct {
	Card    FinanceCard   `json:"card"`
	Entries []LedgerEntry `json:"entries" nullable:"false"`
}

type AttendanceChange struct {
	Mark   domain.AttendanceMark `json:"mark" enum:"present,absent_free,absent_charged,not_held"`
	Reason *string               `json:"reason,omitempty" nullable:"true" enum:"tutor,illness,student_skip,holiday"`
}

type AttendanceResult struct {
	Mark    domain.AttendanceMark `json:"mark" enum:"present,absent_free,absent_charged,not_held"`
	Reason  *string               `json:"reason" nullable:"true" enum:"tutor,illness,student_skip,holiday"`
	Entries []LedgerEntry         `json:"entries" nullable:"false"`
}

type MoneyDestination struct {
	Kind               domain.LedgerKind `json:"kind" enum:"tutor_only,shared"`
	LedgerID           *string           `json:"ledger_id,omitempty" format:"uuid"`
	OwnPrivate         bool              `json:"own_private,omitempty"`
	SharedLedgerID     *string           `json:"shared_ledger_id" format:"uuid" nullable:"true"`
	RecipientAccountID *string           `json:"recipient_account_id" format:"uuid" nullable:"true"`
	StudentAccess      bool              `json:"student_access"`
}

type PaymentChange struct {
	Amount      int64            `json:"amount" minimum:"1" maximum:"100000000"`
	PaymentDate string           `json:"payment_date" format:"date"`
	Note        *string          `json:"note,omitempty" nullable:"true" maxLength:"500"`
	Destination MoneyDestination `json:"destination"`
}

type CorrectionChange struct {
	Amount      int64            `json:"amount" minimum:"1" maximum:"100000000"`
	Direction   string           `json:"direction" enum:"up,down"`
	Note        string           `json:"note" minLength:"1" maxLength:"500"`
	NoteVisible bool             `json:"note_visible,omitempty"`
	Destination MoneyDestination `json:"destination"`
}

type FineChange struct {
	ParticipantRelationshipID string  `json:"participant_relationship_id" format:"uuid"`
	Amount                    int64   `json:"amount" minimum:"1" maximum:"100000000"`
	Reason                    string  `json:"reason" enum:"tutor,illness,student_skip,holiday"`
	Note                      *string `json:"note,omitempty" nullable:"true" maxLength:"500"`
}

type ReverseChange struct{}

type CarryOverChange struct {
	SourceLedgerID     string `json:"source_ledger_id" format:"uuid"`
	ExpectedBalance    int64  `json:"expected_balance"`
	SharedLedgerID     string `json:"shared_ledger_id" format:"uuid"`
	RecipientAccountID string `json:"recipient_account_id" format:"uuid"`
}

type UndoChange struct {
	ExpectedBalance    int64  `json:"expected_balance"`
	SharedLedgerID     string `json:"shared_ledger_id" format:"uuid"`
	RecipientAccountID string `json:"recipient_account_id" format:"uuid"`
}

type MoneyResult struct {
	Entries []LedgerEntry `json:"entries" nullable:"false"`
}

type FinanceLesson struct {
	LessonPrice
	PriceEditable   bool                `json:"price_editable"`
	Attendance      []FinanceAttendance `json:"attendance" nullable:"false"`
	FineableLessons []FineableLesson    `json:"fineable_lessons" nullable:"false"`
}

type FinanceAttendance struct {
	RelationshipID string                `json:"relationship_id" format:"uuid"`
	DisplayName    *string               `json:"display_name" nullable:"true"`
	Mark           domain.AttendanceMark `json:"mark" enum:"present,absent_free,absent_charged,not_held"`
	Reason         *string               `json:"reason" nullable:"true" enum:"tutor,illness,student_skip,holiday"`
	Handled        bool                  `json:"handled"`
	HandledPrice   *int64                `json:"handled_price" nullable:"true"`
	HandledFree    bool                  `json:"handled_free"`
	ChargeEntryID  *string               `json:"charge_entry_id" format:"uuid" nullable:"true"`
	JoinedVideo    bool                  `json:"joined_video"`
}

type FineableLessons struct {
	Lessons []FineableLesson `json:"lessons" nullable:"false"`
}

type FineableLesson struct {
	LessonID       string    `json:"lesson_id" format:"uuid"`
	Title          string    `json:"title"`
	StartsAt       time.Time `json:"starts_at"`
	RelationshipID string    `json:"relationship_id" format:"uuid"`
	DisplayName    *string   `json:"display_name" nullable:"true"`
	Group          bool      `json:"group"`
	Price          *int64    `json:"price" nullable:"true"`
	FineAmount     *int64    `json:"fine_amount" nullable:"true"`
}

type FinanceEntries struct {
	Entries    []FinanceEntry `json:"entries" nullable:"false"`
	NextCursor *string        `json:"next_cursor" nullable:"true"`
}

type FinanceEntry struct {
	LedgerEntry
	LedgerKind   domain.LedgerKind `json:"ledger_kind" enum:"tutor_only,shared"`
	SignedAmount int64             `json:"signed_amount"`
	LessonTitle  *string           `json:"lesson_title" nullable:"true"`
	ReversedAt   *time.Time        `json:"reversed_at" nullable:"true"`
	CanUndo      bool              `json:"can_undo"`
	Receipt      *FinanceReceipt   `json:"receipt"`
}

func (FinanceEntry) TransformSchema(_ huma.Registry, schema *huma.Schema) *huma.Schema {
	return nullableReferences(schema, "receipt")
}

type FinanceReceipt struct {
	AttachmentID string    `json:"attachment_id" format:"uuid"`
	Address      string    `json:"address"`
	ExpiresAt    time.Time `json:"expires_at"`
}

type FinanceBalanceSearch struct {
	Q      string `json:"q,omitempty" maxLength:"200"`
	Debt   int32  `json:"debt,omitempty" minimum:"0" maximum:"1"`
	Cursor string `json:"cursor,omitempty" minLength:"1" maxLength:"128"`
	Limit  int32  `json:"limit,omitempty" minimum:"1" maximum:"100"`
}

type FinanceBalanceSummary struct {
	DebtTotal       int64 `json:"debt_total"`
	DebtorCount     int64 `json:"debtor_count"`
	PrepaidTotal    int64 `json:"prepaid_total"`
	FormerDebtTotal int64 `json:"former_debt_total"`
}

type FinanceBalance struct {
	Kind            string                    `json:"kind" enum:"student,former"`
	RelationshipID  string                    `json:"relationship_id" format:"uuid"`
	Name            *string                   `json:"name" nullable:"true"`
	State           *domain.RelationshipState `json:"state" nullable:"true" enum:"invited,provisional,reclaim_pending,active,ended"`
	Label           *domain.LabelKind         `json:"label" nullable:"true" enum:"withdrawn_student,former_student"`
	Balance         int64                     `json:"balance"`
	PendingMarks    int64                     `json:"pending_marks"`
	LastPaymentDate *string                   `json:"last_payment_date" format:"date" nullable:"true"`
	DefaultPrice    *int64                    `json:"default_price" nullable:"true"`
}

type FinanceBalances struct {
	Rows       []FinanceBalance       `json:"rows" nullable:"false"`
	NextCursor *string                `json:"next_cursor" nullable:"true"`
	Summary    *FinanceBalanceSummary `json:"summary"`
}

func (FinanceBalances) TransformSchema(_ huma.Registry, schema *huma.Schema) *huma.Schema {
	return nullableReferences(schema, "summary")
}
