package schemas

import (
	"time"

	"github.com/danielgtaylor/huma/v2"
)

type FinanceRecordKind string

type FinanceRecordCreate struct {
	Kind            FinanceRecordKind `json:"kind" enum:"income,expense"`
	Amount          int64             `json:"amount" minimum:"1" maximum:"100000000"`
	OccurredOn      string            `json:"occurred_on" format:"date"`
	Category        string            `json:"category" minLength:"1" maxLength:"500"`
	Note            *string           `json:"note,omitempty" nullable:"true" maxLength:"500"`
	ReceiptUploadID *string           `json:"receipt_upload_id,omitempty" nullable:"true" format:"uuid"`
}

type FinanceRecordChange struct {
	FinanceRecordCreate
	Version       int32 `json:"version" minimum:"1" maximum:"2147483647"`
	RemoveReceipt bool  `json:"remove_receipt,omitempty"`
}

type FinanceRecord struct {
	ID         string            `json:"id" format:"uuid"`
	Kind       FinanceRecordKind `json:"kind" enum:"income,expense"`
	Amount     int64             `json:"amount"`
	OccurredOn string            `json:"occurred_on" format:"date"`
	Category   string            `json:"category"`
	Note       *string           `json:"note" nullable:"true"`
	Version    int32             `json:"version"`
	Receipt    *FinanceReceipt   `json:"receipt"`
	CreatedAt  time.Time         `json:"created_at"`
	UpdatedAt  time.Time         `json:"updated_at"`
}

func (FinanceRecord) TransformSchema(_ huma.Registry, schema *huma.Schema) *huma.Schema {
	return nullableReferences(schema, "receipt")
}

type FinanceRecords struct {
	Items      []FinanceRecord `json:"items" nullable:"false"`
	NextCursor *string         `json:"next_cursor" nullable:"true"`
}

type FinanceRecordCategories struct {
	Categories []string `json:"categories" nullable:"false"`
}
