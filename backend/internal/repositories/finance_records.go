package repositories

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type FinanceRecord = dbgen.FinanceRecord

func (r Finance) InsertRecord(ctx context.Context, row FinanceRecord, date domain.LocalDate) (FinanceRecord, error) {
	record, err := r.queries.InsertFinanceRecord(ctx, dbgen.InsertFinanceRecordParams{
		ID: row.ID, TutorID: row.TutorID, Kind: row.Kind, Amount: row.Amount, OccurredOn: pgDate(date), Category: row.Category, Note: row.Note, CreatedAt: row.CreatedAt,
	})
	return one(record, err, "insert finance record")
}

func (r Finance) LockRecord(ctx context.Context, tutor domain.UserID, id domain.FinanceRecordID) (FinanceRecord, error) {
	record, err := r.queries.LockFinanceRecord(ctx, dbgen.LockFinanceRecordParams{TutorID: tutor, ID: id})
	return one(record, err, "lock finance record")
}

func (r Finance) UpdateRecord(ctx context.Context, row FinanceRecord, date domain.LocalDate) (FinanceRecord, error) {
	record, err := r.queries.UpdateFinanceRecord(ctx, dbgen.UpdateFinanceRecordParams{
		ID: row.ID, TutorID: row.TutorID, Kind: row.Kind, Amount: row.Amount, OccurredOn: pgDate(date), Category: row.Category, Note: row.Note, UpdatedAt: row.UpdatedAt,
	})
	return one(record, err, "update finance record")
}

func (r Finance) DeleteRecord(ctx context.Context, tutor domain.UserID, id domain.FinanceRecordID) error {
	return done(r.queries.DeleteFinanceRecord(ctx, dbgen.DeleteFinanceRecordParams{TutorID: tutor, ID: id}), "delete finance record")
}

func (r Finance) RemoveRecordReceipt(ctx context.Context, id domain.FinanceRecordID) ([]domain.AttachmentID, error) {
	removed, err := r.queries.RemoveFinanceRecordReceipt(ctx, domain.EntityID(id))
	return one(removed, err, "remove finance record receipt")
}

func (r Finance) SaveRecordRequest(ctx context.Context, request FinanceRequest, hash []byte, id domain.FinanceRecordID, now time.Time) error {
	return done(r.queries.SaveFinanceRequest(ctx, dbgen.SaveFinanceRequestParams{
		CallerID: request.CallerID, Route: request.Route, Key: request.Key,
		RequestSha256: hash, ResultIds: uuids([]domain.FinanceRecordID{id}), CreatedAt: now,
	}), "save finance record request")
}

func (r Finance) RecordPage(ctx context.Context, tutor domain.UserID, month time.Time, kind string, before time.Time, id domain.FinanceRecordID, limit int32) ([]FinanceRecord, error) {
	rows, err := r.queries.FinanceRecordPage(ctx, dbgen.FinanceRecordPageParams{
		TutorID: tutor, MonthStart: pgtype.Date{Time: month, Valid: true}, MonthEnd: pgtype.Date{Time: month.AddDate(0, 1, 0), Valid: true}, Kind: kind,
		BeforeDate: pgtype.Date{Time: before, Valid: true}, BeforeID: uuidOf(id), PageSize: limit,
	})
	return one(rows, err, "read finance records")
}

func (r Finance) RecordCategories(ctx context.Context, tutor domain.UserID) ([]string, error) {
	rows, err := r.queries.FinanceRecordCategories(ctx, tutor)
	return one(rows, err, "read finance record categories")
}

func (r Finance) RecordCursor(ctx context.Context, tutor domain.UserID, id domain.FinanceRecordID) (FinanceRecord, error) {
	record, err := r.queries.FinanceRecordCursor(ctx, dbgen.FinanceRecordCursorParams{TutorID: tutor, ID: id})
	return one(record, err, "find finance record cursor")
}
