package domain

const (
	JobFinanceMorningSummary JobName    = "finance.morning_summary"
	EventMorningSummary      OutboxKind = "finance.morning_summary"
	MorningStartHour                    = 8
	MorningEndHour                      = 11
)

type MorningNotice struct {
	Recipient string `json:"recipient"`
	Zone      string `json:"zone"`
	Date      string `json:"date"`
}

type MorningCounts struct {
	Marked       int64
	Missed       int64
	InvalidZones int64
}
