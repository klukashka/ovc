package schemas_test

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"
)

type sampleMark struct {
	ID             string    `json:"id"`
	PaidOn         string    `json:"paid_on"`
	Amount         int64     `json:"amount"`
	Note           string    `json:"note"`
	State          string    `json:"state"`
	CreatedAt      time.Time `json:"created_at"`
	DecidedAt      time.Time `json:"decided_at"`
	RejectReason   *string   `json:"reject_reason"`
	PaymentEntryID string    `json:"payment_entry_id"`
	Receipt        *string   `json:"receipt"`
}

type samplePayment struct {
	ID            string    `json:"id"`
	Kind          string    `json:"kind"`
	Amount        int64     `json:"amount"`
	CreatedAt     time.Time `json:"created_at"`
	PaymentMarkID string    `json:"payment_mark_id"`
}

type sampleStatement struct {
	RelationshipID string          `json:"relationship_id"`
	Balance        int64           `json:"balance"`
	Entries        []samplePayment `json:"entries"`
	Marks          []sampleMark    `json:"marks"`
	NextCursor     *string         `json:"next_cursor"`
}

func sampleID(index int) string {
	return fmt.Sprintf("00000000-0000-4000-8000-%012d", index)
}

func sampleHistory(days int, note string) sampleStatement {
	start := time.Date(2025, time.January, 1, 0, 0, 0, 0, time.UTC)
	result := sampleStatement{RelationshipID: sampleID(0)}
	for i := days*10 - 1; i >= 0; i-- {
		at := start.AddDate(0, 0, i/10).Add(time.Duration(i%10) * time.Minute)
		mark := sampleMark{ID: sampleID(i + 1), PaidOn: start.Format(time.DateOnly), Amount: 10000000, Note: note, State: "confirmed", CreatedAt: at, DecidedAt: at, PaymentEntryID: sampleID(i + 10001)}
		result.Marks = append(result.Marks, mark)
		result.Balance += mark.Amount
		if i < 10 {
			result.Entries = append(result.Entries, samplePayment{ID: mark.PaymentEntryID, Kind: "payment", Amount: mark.Amount, CreatedAt: at, PaymentMarkID: mark.ID})
		}
	}
	return result
}

func TestUnpagedPaymentMarkJSONSize(t *testing.T) {
	for _, tc := range []struct {
		name  string
		days  int
		note  string
		bytes int
	}{
		{"month short", 30, "Оплата", 90360},
		{"month Cyrillic", 30, strings.Repeat("я", 500), 386760},
		{"month escaped", 30, strings.Repeat("&", 500), 986760},
		{"year short", 366, "Оплата", 1081561},
		{"year Cyrillic", 366, strings.Repeat("я", 500), 4697641},
		{"year escaped", 366, strings.Repeat("&", 500), 12017641},
	} {
		t.Run(tc.name, func(t *testing.T) {
			statement := sampleHistory(tc.days, tc.note)

			encoded, err := json.Marshal(statement)

			if err != nil {
				t.Fatal(err)
			}
			if len(encoded) != tc.bytes {
				t.Fatalf("encoded %d marks in %d bytes, expected %d", len(statement.Marks), len(encoded), tc.bytes)
			}
		})
	}
}
