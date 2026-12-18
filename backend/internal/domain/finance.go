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
