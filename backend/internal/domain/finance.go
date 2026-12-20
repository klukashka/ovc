package domain

type LedgerID [16]byte

type LedgerEntryID [16]byte

func (id LedgerID) String() string {
	return formatUUID(id)
}

func (id LedgerEntryID) String() string {
	return formatUUID(id)
}

type LedgerKind string

const (
	LedgerShared    LedgerKind = "shared"
	LedgerTutorOnly LedgerKind = "tutor_only"
)

const LabelWithdrawnStudent LabelKind = "withdrawn_student"

func ErasedLedgerLabel(reason *DiscardReason) LabelKind {
	if reason != nil && *reason == DiscardWithdrawn {
		return LabelWithdrawnStudent
	}
	return ErasedCardLabel(reason)
}

type AttendanceMark string

const (
	AttendancePresent       = "present"
	AttendanceAbsentFree    = "absent_free"
	AttendanceAbsentCharged = "absent_charged"
	AttendanceNotHeld       = "not_held"
)

type TransferID [16]byte

func (id TransferID) String() string {
	return formatUUID(id)
}

type FinanceRecordID [16]byte

func (id FinanceRecordID) String() string {
	return formatUUID(id)
}

const PurposeFinanceRecord RateLimitPurpose = "finance_record"

type PaymentMarkID [16]byte

func (id PaymentMarkID) String() string {
	return formatUUID(id)
}

type PaymentMarkState string

const (
	PaymentPending     PaymentMarkState = "pending"
	PaymentConfirmed   PaymentMarkState = "confirmed"
	PaymentRejected    PaymentMarkState = "rejected"
	PurposePaymentMark RateLimitPurpose = "payment_mark"
)

type StudentActor struct {
	UserID    UserID
	SessionID SessionID
}
