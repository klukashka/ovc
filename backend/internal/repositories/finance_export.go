package repositories

import (
	"context"
	"time"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type (
	ExportLedger = dbgen.ExportFinanceLedgersRow
	ExportEntry  = dbgen.ExportFinanceEntriesRow
	ExportMark   = dbgen.ExportTutorMarksRow
)

type FinanceExportPage[ID ~[16]byte] struct {
	BeforeID   *ID
	BeforeTime time.Time
	Size       int32
}

func (r Finance) ExportLedgers(ctx context.Context, tutor domain.UserID) ([]ExportLedger, error) {
	rows, err := r.queries.ExportFinanceLedgers(ctx, tutor)
	return rows, done(err, "read ledgers for export")
}

func (r Finance) ExportEntries(ctx context.Context, tutor domain.UserID, page FinanceExportPage[domain.LedgerEntryID]) ([]ExportEntry, error) {
	rows, err := r.queries.ExportFinanceEntries(ctx, dbgen.ExportFinanceEntriesParams{
		TutorID:   tutor,
		FirstPage: page.BeforeID == nil, BeforeID: optionalUUID(page.BeforeID), BeforeTime: page.BeforeTime, PageSize: page.Size,
	})
	return rows, done(err, "read entries for export")
}

func (r Finance) ExportRecords(ctx context.Context, tutor domain.UserID, page FinanceExportPage[domain.FinanceRecordID]) ([]FinanceRecord, error) {
	rows, err := r.queries.ExportFinanceRecords(ctx, dbgen.ExportFinanceRecordsParams{
		TutorID:   tutor,
		FirstPage: page.BeforeID == nil, BeforeID: optionalUUID(page.BeforeID), BeforeTime: page.BeforeTime, PageSize: page.Size,
	})
	return rows, done(err, "read records for export")
}

func (r Finance) ExportMarks(ctx context.Context, tutor domain.UserID, page FinanceExportPage[domain.PaymentMarkID]) ([]ExportMark, error) {
	rows, err := r.queries.ExportTutorMarks(ctx, dbgen.ExportTutorMarksParams{
		TutorID:   tutor,
		FirstPage: page.BeforeID == nil, BeforeID: optionalUUID(page.BeforeID), BeforeTime: page.BeforeTime, PageSize: page.Size,
	})
	return rows, done(err, "read marks for export")
}

func (r Finance) ExportStudentMarks(ctx context.Context, student domain.UserID, scope StudentBalance, page FinanceExportPage[domain.PaymentMarkID]) ([]PaymentMark, error) {
	rows, err := r.queries.ExportStudentMarks(ctx, dbgen.ExportStudentMarksParams{
		StudentID: student, TutorID: scope.TutorID, RelationshipID: scope.RelationshipID,
		FirstPage: page.BeforeID == nil, BeforeID: optionalUUID(page.BeforeID), BeforeTime: page.BeforeTime, PageSize: page.Size,
	})
	return rows, done(err, "read student marks for export")
}
