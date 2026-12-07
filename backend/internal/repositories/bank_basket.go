package repositories

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type (
	BankBasketEntry      = dbgen.ListBankBasketEntriesRow
	BankBasketCounts     = dbgen.CountBankBasketEntriesRow
	BankExportBasketRow  = dbgen.ListExportableBankBasketRow
	BankStructureDrawRow = dbgen.ListBankExamStructureDrawsRow
)

type NewBankBasketEntry struct {
	ID         domain.BankBasketEntryID
	Tutor      domain.UserID
	Position   int32
	SharedTask *domain.SharedTaskID
	BankTask   *domain.BankTaskID
	Now        time.Time
}

type BankDrawLine struct {
	Exam    domain.BankNodeID
	Subject domain.BankNodeID
	Line    int32
}

func (r Bank) BasketEntries(ctx context.Context, tutor domain.UserID) ([]BankBasketEntry, error) {
	rows, err := r.queries.ListBankBasketEntries(ctx, tutor)
	return one(rows, err, "the tutor's basket")
}

func (r Bank) DeleteDroppedBasketEntries(ctx context.Context, tutor domain.UserID) ([]domain.BankBasketEntryID, error) {
	dropped, err := r.queries.DeleteDroppedBankBasketEntries(ctx, tutor)
	return one(dropped, err, "drop the basket's unavailable entries")
}

func (r Bank) BasketEntryOfTask(ctx context.Context, tutor domain.UserID, shared *domain.SharedTaskID, own *domain.BankTaskID) (BankBasketEntry, error) {
	row, err := r.queries.GetBankBasketEntryOfTask(ctx, dbgen.GetBankBasketEntryOfTaskParams{
		TutorID: tutor, SharedTaskID: optionalUUID(shared), BankTaskID: optionalUUID(own),
	})
	return one(BankBasketEntry(row), err, "the basket entry of a task")
}

func (r Bank) CountBasketEntries(ctx context.Context, tutor domain.UserID) (BankBasketCounts, error) {
	row, err := r.queries.CountBankBasketEntries(ctx, tutor)
	return one(row, err, "count the basket's entries")
}

func (r Bank) CreateBasketEntry(ctx context.Context, entry NewBankBasketEntry) error {
	return done(r.queries.CreateBankBasketEntry(ctx, dbgen.CreateBankBasketEntryParams{
		ID: entry.ID, TutorID: entry.Tutor, Position: entry.Position, SharedTaskID: optionalUUID(entry.SharedTask),
		BankTaskID: optionalUUID(entry.BankTask), Now: entry.Now,
	}), "add a basket entry")
}

func (r Bank) DeleteBasketEntry(ctx context.Context, tutor domain.UserID, id domain.BankBasketEntryID) (int64, error) {
	rows, err := r.queries.DeleteBankBasketEntry(ctx, dbgen.DeleteBankBasketEntryParams{TutorID: tutor, ID: id})
	return counted(rows, err, "remove a basket entry")
}

func (r Bank) ClearBasket(ctx context.Context, tutor domain.UserID) (int64, error) {
	rows, err := r.queries.ClearBankBasket(ctx, tutor)
	return counted(rows, err, "clear the basket")
}

func (r Bank) ReorderBasket(ctx context.Context, tutor domain.UserID, order []domain.BankBasketEntryID) (int64, error) {
	positions := make([]int32, 0, len(order))
	for index := range order {
		positions = append(positions, int32(index+1))
	}
	rows, err := r.queries.ReorderBankBasket(ctx, dbgen.ReorderBankBasketParams{TutorID: tutor, Ids: uuids(order), Positions: positions})
	return counted(rows, err, "reorder the basket")
}

func (r Bank) LiveTasksByID(ctx context.Context, tutor domain.UserID, ids []domain.BankTaskID) ([]OwnSearchRow, error) {
	rows, err := r.queries.ListLiveBankTasksByID(ctx, dbgen.ListLiveBankTasksByIDParams{TutorID: tutor, Ids: uuids(ids)})
	return convertRows(rows, err, "the tutor's live bank tasks", func(row dbgen.ListLiveBankTasksByIDRow) OwnSearchRow {
		return OwnSearchRow(row)
	})
}

func (r Bank) ListedSharedTasksByID(ctx context.Context, ids []domain.SharedTaskID) ([]SharedTaskRow, error) {
	rows, err := r.queries.ListListedSharedTasksByID(ctx, uuids(ids))
	return convertRows(rows, err, "listed shared tasks", func(row dbgen.ListListedSharedTasksByIDRow) SharedTaskRow {
		return SharedTaskRow(row)
	})
}

func drawCandidate(bank string, id [16]byte) domain.BankDrawCandidate {
	return domain.BankDrawCandidate{Bank: domain.BankKind(bank), ID: id}
}

func (r Bank) DrawCandidatesOfTopic(ctx context.Context, tutor domain.UserID, topic domain.BankNodeID, limit int32) ([]domain.BankDrawCandidate, error) {
	rows, err := r.queries.ListBankDrawCandidatesOfTopic(ctx, dbgen.ListBankDrawCandidatesOfTopicParams{
		TopicID: pgtype.UUID{Bytes: topic, Valid: true}, RowLimit: limit, TutorID: pgtype.UUID{Bytes: tutor, Valid: true},
	})
	return convertRows(rows, err, "draw candidates of a topic", func(row dbgen.ListBankDrawCandidatesOfTopicRow) domain.BankDrawCandidate {
		return drawCandidate(row.Bank, row.ID)
	})
}

func (r Bank) DrawCandidatesOfLine(ctx context.Context, tutor domain.UserID, line BankDrawLine, limit int32) ([]domain.BankDrawCandidate, error) {
	rows, err := r.queries.ListBankDrawCandidatesOfLine(ctx, dbgen.ListBankDrawCandidatesOfLineParams{
		ExamID: pgtype.UUID{Bytes: line.Exam, Valid: true}, SubjectID: pgtype.UUID{Bytes: line.Subject, Valid: true}, Line: line.Line,
		RowLimit: limit, TutorID: pgtype.UUID{Bytes: tutor, Valid: true},
	})
	return convertRows(rows, err, "draw candidates of a line", func(row dbgen.ListBankDrawCandidatesOfLineRow) domain.BankDrawCandidate {
		return drawCandidate(row.Bank, row.ID)
	})
}

func (r Bank) ExamStructureDraws(ctx context.Context, exam domain.BankNodeID, subject domain.BankNodeID) ([]BankStructureDrawRow, error) {
	rows, err := r.queries.ListBankExamStructureDraws(ctx, dbgen.ListBankExamStructureDrawsParams{
		ExamID: pgtype.UUID{Bytes: exam, Valid: true}, SubjectID: pgtype.UUID{Bytes: subject, Valid: true},
	})
	return one(rows, err, "the exam structure's draws")
}

func (r Bank) DeleteBasketBatchOfTutor(ctx context.Context, tutor domain.UserID, batch int32) (int64, error) {
	rows, err := r.queries.DeleteTutorBankBasketBatch(ctx, dbgen.DeleteTutorBankBasketBatchParams{TutorID: tutor, BatchSize: batch})
	return counted(rows, err, "delete a batch of the tutor's basket")
}

func (r Bank) ExportableBasket(ctx context.Context, tutor domain.UserID) ([]BankExportBasketRow, error) {
	rows, err := r.queries.ListExportableBankBasket(ctx, tutor)
	return one(rows, err, "the tutor's exportable basket")
}
