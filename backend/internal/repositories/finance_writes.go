package repositories

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type MoneyEntry = dbgen.PostMoneyParams
type FineLesson struct {
	dbgen.LockFineLessonRow
	PrivateAtFreeze *bool
}

func (r Finance) PostMoney(ctx context.Context, entry MoneyEntry, transfer, undo *domain.TransferID, date *time.Time) (LedgerEntry, error) {
	entry.TransferID = optionalUUID(transfer)
	entry.UndoesTransferID = optionalUUID(undo)
	if date != nil {
		entry.PaymentDate = pgtype.Date{Time: *date, Valid: true}
	}
	row, err := r.queries.PostMoney(ctx, entry)
	return one(row, err, "post ledger entry")
}

func (r Finance) MoneyEntry(ctx context.Context, tutor domain.UserID, id domain.LedgerEntryID) (LedgerEntry, error) {
	row, err := r.queries.MoneyEntry(ctx, dbgen.MoneyEntryParams{TutorID: tutor, ID: id})
	return one(row, err, "read money entry")
}

func (r Finance) Reversed(ctx context.Context, tutor domain.UserID, id domain.LedgerEntryID) (bool, error) {
	return r.queries.EntryReversed(ctx, dbgen.EntryReversedParams{TutorID: tutor, EntryID: &id})
}

func (r Finance) Transfer(ctx context.Context, tutor domain.UserID, id domain.TransferID) ([]LedgerEntry, error) {
	return r.queries.TransferPair(ctx, dbgen.TransferPairParams{TutorID: tutor, TransferID: uuidOf(id)})
}

func (r Finance) Undone(ctx context.Context, tutor domain.UserID, id domain.TransferID) (bool, error) {
	return r.queries.TransferUndone(ctx, dbgen.TransferUndoneParams{TutorID: tutor, TransferID: uuidOf(id)})
}

func (r Finance) LockFine(ctx context.Context, tutor domain.UserID, lesson domain.LessonID, card domain.RelationshipID) (FineLesson, error) {
	locked, err := r.queries.LockFineLesson(ctx, dbgen.LockFineLessonParams{TutorID: tutor, ID: lesson})
	row := FineLesson{LockFineLessonRow: locked}
	if err != nil {
		return one(row, err, "lock fine lesson")
	}
	if locked.RelationshipID != nil && *locked.RelationshipID != card {
		return row, ErrNotFound
	}
	rows, err := r.queries.LockAttendanceRows(ctx, dbgen.LockAttendanceRowsParams{TutorID: tutor, LessonID: lesson, Cards: uuids([]domain.RelationshipID{card})})
	if err != nil {
		return row, err
	}
	if len(rows) == 1 {
		row.PrivateAtFreeze = &rows[0].TutorOnlyAtFreeze
	} else if locked.RelationshipID == nil {
		return row, ErrNotFound
	}
	return row, nil
}

func (r Finance) FineLedgerInScope(ctx context.Context, tutor domain.UserID, id domain.LedgerID, origin, attachment domain.RelationshipID) (bool, error) {
	return r.queries.FineLedgerInScope(ctx, dbgen.FineLedgerInScopeParams{ID: id, TutorID: tutor, Origin: origin, Attachment: attachment})
}
