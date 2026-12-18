package schemas

import (
	"time"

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
