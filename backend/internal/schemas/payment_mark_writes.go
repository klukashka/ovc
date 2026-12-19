package schemas

type PaymentReceiptCreate struct {
	ReceiptUploadID string `json:"receipt_upload_id" format:"uuid"`
}

type PaymentMarkCreate struct {
	ReceiptUploadID *string `json:"receipt_upload_id,omitempty" nullable:"true" format:"uuid"`
	Amount          int64   `json:"amount" minimum:"100" maximum:"10000000"`
	PaidOn          string  `json:"paid_on" format:"date"`
	Note            *string `json:"note,omitempty" nullable:"true" maxLength:"500"`
}

type PaymentMarkConfirm struct{}

type PaymentMarkReject struct {
	Reason *string `json:"reason,omitempty" nullable:"true" maxLength:"500"`
}
