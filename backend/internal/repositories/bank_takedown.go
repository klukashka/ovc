package repositories

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type BankTakedownTask = dbgen.LockSharedTaskForTakedownRow

type BankTakedownLink struct {
	Item  BankLinkItem
	Block domain.EntityID
}

func (r BankImport) LockTaskForTakedown(ctx context.Context, key string) (BankTakedownTask, error) {
	row, err := r.queries.LockSharedTaskForTakedown(ctx, key)
	return one(row, err, "lock a shared task for its takedown")
}

func (r BankImport) TakeDownTask(ctx context.Context, id domain.SharedTaskID, kind domain.SharedTaskTakedownKind, now time.Time) error {
	return done(r.queries.TakeDownSharedTask(ctx, dbgen.TakeDownSharedTaskParams{TakenDownKind: string(kind), Now: now, ID: id}),
		"take a shared task down")
}

func (r BankImport) RestoreTask(ctx context.Context, id domain.SharedTaskID, now time.Time) error {
	return done(r.queries.RestoreTakenDownSharedTask(ctx, dbgen.RestoreTakenDownSharedTaskParams{Now: now, ID: id}), "restore a shared task")
}

func (r BankImport) Tombstone(ctx context.Context, key string, now time.Time) error {
	return done(r.queries.TombstoneBankSourceKey(ctx, dbgen.TombstoneBankSourceKeyParams{SourceKey: key, Now: now}), "tombstone a bank source key")
}

func (r BankImport) LiftTombstone(ctx context.Context, key string, now time.Time) (bool, error) {
	rows, err := r.queries.RestoreBankTombstone(ctx, dbgen.RestoreBankTombstoneParams{Now: &now, SourceKey: key})
	return applied(rows, err, "lift a bank tombstone")
}

func (r BankImport) TakedownTutors(ctx context.Context, task domain.SharedTaskID, after domain.UserID, page int32) ([]domain.UserID, error) {
	rows, err := r.queries.ListBankTakedownTutors(ctx, dbgen.ListBankTakedownTutorsParams{
		PageSize: page, SharedTaskID: uuidOf(task), After: uuidOf(after),
	})
	return convertRows(rows, err, "the tutors a takedown reaches", func(row pgtype.UUID) domain.UserID { return row.Bytes })
}

func (r BankImport) LockTakedownTutor(ctx context.Context, tutor domain.UserID) (domain.Language, error) {
	language, err := r.queries.LockBankTakedownTutor(ctx, tutor)
	return one(language, err, "lock a tutor for a takedown")
}

func (r BankImport) TakedownLinks(ctx context.Context, task domain.SharedTaskID, tutor domain.UserID, batch int32) ([]BankTakedownLink, error) {
	rows, err := r.queries.ListBankTakedownLinks(ctx, dbgen.ListBankTakedownLinksParams{
		SharedTaskID: uuidOf(task), TutorID: uuidOf(tutor), BatchSize: batch,
	})
	return convertRows(rows, err, "a tutor's links to a taken-down task", func(row dbgen.ListBankTakedownLinksRow) BankTakedownLink {
		return BankTakedownLink{Item: BankLinkItem{Kind: domain.BankLinkItemKind(row.ItemKind), ID: row.ItemID.Bytes}, Block: row.BlockID.Bytes}
	})
}

func (r BankImport) DeleteTakedownLinks(ctx context.Context, task domain.SharedTaskID, tutor domain.UserID, links []BankTakedownLink) (int64, error) {
	if len(links) == 0 {
		return 0, nil
	}
	kinds := make([]string, 0, len(links))
	items := make([]domain.EntityID, 0, len(links))
	blocks := make([]domain.EntityID, 0, len(links))
	for _, link := range links {
		kinds = append(kinds, string(link.Item.Kind))
		items = append(items, link.Item.ID)
		blocks = append(blocks, link.Block)
	}
	rows, err := r.queries.DeleteBankTakedownLinks(ctx, dbgen.DeleteBankTakedownLinksParams{
		ItemKinds: kinds, ItemIds: uuids(items), BlockIds: uuids(blocks), SharedTaskID: uuidOf(task), TutorID: uuidOf(tutor),
	})
	return counted(rows, err, "delete a tutor's links to a taken-down task")
}

func (r BankImport) DeleteTakedownBasketEntries(ctx context.Context, task domain.SharedTaskID, tutor domain.UserID) (int64, error) {
	rows, err := r.queries.DeleteBankTakedownBasketEntries(ctx, dbgen.DeleteBankTakedownBasketEntriesParams{
		TutorID: uuidOf(tutor), SharedTaskID: uuidOf(task),
	})
	return counted(rows, err, "delete a tutor's basket entries of a taken-down task")
}

func (r BankImport) TakeDownTemplateBlocks(ctx context.Context, tutor domain.UserID, id domain.TemplateID, content TemplateContent, now time.Time) (bool, error) {
	rows, err := r.queries.TakeDownTemplateBlocks(ctx, dbgen.TakeDownTemplateBlocksParams{
		Blocks: content.Blocks, QuestionCount: content.Summary.QuestionCount, MaxPoints: content.Summary.MaxPoints, Ready: content.Summary.Ready,
		BlocksBytes: content.BlocksBytes, Now: now, ID: id, TutorID: tutor,
	})
	return applied(rows, err, "replace a template's taken-down blocks")
}

func (r BankImport) TakeDownBankTaskBlocks(ctx context.Context, tutor domain.UserID, id domain.BankTaskID, content TemplateContent, now time.Time) (bool, error) {
	rows, err := r.queries.TakeDownBankTaskBlocks(ctx, dbgen.TakeDownBankTaskBlocksParams{
		Blocks: content.Blocks, QuestionCount: content.Summary.QuestionCount, MaxPoints: content.Summary.MaxPoints, Ready: content.Summary.Ready,
		BlocksBytes: content.BlocksBytes, Now: now, ID: id, TutorID: tutor,
	})
	return applied(rows, err, "replace an own bank task's taken-down blocks")
}
