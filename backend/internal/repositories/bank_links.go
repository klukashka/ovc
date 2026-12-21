package repositories

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type (
	SharedTaskLockState = dbgen.LockSharedTaskStatesRow
	SharedTaskCopyRow   = dbgen.LockSharedTasksForCopyRow
)

type BankLinkItem struct {
	Kind domain.BankLinkItemKind
	ID   domain.EntityID
}

type BankItemLink struct {
	Block      domain.EntityID
	SharedTask domain.SharedTaskID
	RemovedAt  *time.Time
}

type BankItemKey struct {
	Block       domain.EntityID
	SharedTask  domain.SharedTaskID
	Key         []byte
	Fingerprint []byte
}

type BankLinkSource struct {
	Block         domain.EntityID
	SourceName    string
	SourceTopicID *domain.BankNodeID
}

type NewBankLink struct {
	Block       domain.EntityID
	SharedTask  domain.SharedTaskID
	Key         []byte
	Fingerprint []byte
}

type BankLinkCopy struct {
	Block domain.EntityID
	From  domain.EntityID
}

type BankBlockKey struct {
	Block domain.EntityID
	Key   []byte
}

type NewBankCopyKey struct {
	Block       domain.EntityID
	Key         []byte
	Fingerprint []byte
}

func itemUUID(item BankLinkItem) pgtype.UUID {
	return pgtype.UUID{Bytes: item.ID, Valid: true}
}

func (r Bank) ItemLinks(ctx context.Context, item BankLinkItem) ([]BankItemLink, error) {
	rows, err := r.queries.ListBankItemLinks(ctx, dbgen.ListBankItemLinksParams{ItemKind: string(item.Kind), ItemID: itemUUID(item)})
	return convertRows(rows, err, "the item's bank links", func(row dbgen.ListBankItemLinksRow) BankItemLink {
		return BankItemLink{Block: row.BlockID.Bytes, SharedTask: row.SharedTaskID, RemovedAt: row.RemovedAt}
	})
}

func (r Bank) MarkLinksRemoved(ctx context.Context, item BankLinkItem, kept []domain.EntityID, now time.Time) (int64, error) {
	rows, err := r.queries.MarkBankLinksRemoved(ctx, dbgen.MarkBankLinksRemovedParams{
		Now: now, ItemKind: string(item.Kind), ItemID: itemUUID(item), KeptBlockIds: uuids(kept),
	})
	return counted(rows, err, "mark the item's bank links removed")
}

func (r Bank) RestoreLinks(ctx context.Context, item BankLinkItem, kept []domain.EntityID, windowStart time.Time) (int64, error) {
	rows, err := r.queries.RestoreBankLinks(ctx, dbgen.RestoreBankLinksParams{
		ItemKind: string(item.Kind), ItemID: itemUUID(item), WindowStart: windowStart, KeptBlockIds: uuids(kept),
	})
	return counted(rows, err, "restore the item's bank links")
}

func (r Bank) CreateLinks(ctx context.Context, item BankLinkItem, tutor domain.UserID, links []NewBankLink, now time.Time) error {
	if len(links) == 0 {
		return nil
	}
	blocks := make([]domain.EntityID, 0, len(links))
	tasks := make([]domain.SharedTaskID, 0, len(links))
	var keys []NewBankCopyKey
	for _, link := range links {
		blocks = append(blocks, link.Block)
		tasks = append(tasks, link.SharedTask)
		if link.Key != nil {
			keys = append(keys, NewBankCopyKey{Block: link.Block, Key: link.Key, Fingerprint: link.Fingerprint})
		}
	}
	if err := r.queries.CreateBankLinks(ctx, dbgen.CreateBankLinksParams{
		ItemKind: string(item.Kind), ItemID: itemUUID(item), TutorID: pgtype.UUID{Bytes: tutor, Valid: true}, Now: now, BlockIds: uuids(blocks),
		SharedTaskIds: uuids(tasks),
	}); err != nil {
		return done(err, "create bank links")
	}
	return r.CreateCopyKeys(ctx, item, keys)
}

func (r Bank) CreateCopyKeys(ctx context.Context, item BankLinkItem, created []NewBankCopyKey) error {
	if len(created) == 0 {
		return nil
	}
	blocks := make([]domain.EntityID, 0, len(created))
	keys := make([][]byte, 0, len(created))
	fingerprints := make([][]byte, 0, len(created))
	for _, key := range created {
		blocks = append(blocks, key.Block)
		keys = append(keys, key.Key)
		fingerprints = append(fingerprints, key.Fingerprint)
	}
	return done(r.queries.CreateBankCopyKeys(ctx, dbgen.CreateBankCopyKeysParams{
		ItemKind: string(item.Kind), ItemID: itemUUID(item), BlockIds: uuids(blocks), Keys: keys, Fingerprints: fingerprints,
	}), "create bank copy keys")
}

func (r Bank) BlockCopyKeys(ctx context.Context, item BankLinkItem, blocks []domain.EntityID) ([]BankBlockKey, error) {
	if len(blocks) == 0 {
		return nil, nil
	}
	rows, err := r.queries.ListBankCopyKeysOfBlocks(ctx, dbgen.ListBankCopyKeysOfBlocksParams{
		ItemKind: string(item.Kind), ItemID: itemUUID(item), BlockIds: uuids(blocks),
	})
	return convertRows(rows, err, "the bank copy keys of blocks", func(row dbgen.ListBankCopyKeysOfBlocksRow) BankBlockKey {
		return BankBlockKey{Block: row.BlockID.Bytes, Key: row.Key}
	})
}

func (r Bank) CopyLinksWithinItem(ctx context.Context, item BankLinkItem, copies []BankLinkCopy, now time.Time) (int64, error) {
	if len(copies) == 0 {
		return 0, nil
	}
	blocks := make([]domain.EntityID, 0, len(copies))
	from := make([]domain.EntityID, 0, len(copies))
	for _, copied := range copies {
		blocks = append(blocks, copied.Block)
		from = append(from, copied.From)
	}
	rows, err := r.queries.CopyBankLinksWithinItem(ctx, dbgen.CopyBankLinksWithinItemParams{
		Now: now, BlockIds: uuids(blocks), FromBlockIds: uuids(from), ItemKind: string(item.Kind), ItemID: itemUUID(item),
	})
	return counted(rows, err, "copy bank links within the item")
}

func (r Bank) DuplicateLinks(ctx context.Context, source BankLinkItem, target BankLinkItem, now time.Time) error {
	if err := r.queries.DuplicateBankLinks(ctx, dbgen.DuplicateBankLinksParams{
		TargetKind: string(target.Kind), TargetID: itemUUID(target), Now: now, SourceKind: string(source.Kind), SourceID: itemUUID(source),
	}); err != nil {
		return done(err, "duplicate bank links")
	}
	return done(r.queries.DuplicateBankCopyKeys(ctx, dbgen.DuplicateBankCopyKeysParams{
		TargetKind: string(target.Kind), TargetID: itemUUID(target), SourceKind: string(source.Kind), SourceID: itemUUID(source),
	}), "duplicate bank copy keys")
}

func (r Bank) ItemCopyKeys(ctx context.Context, item BankLinkItem) ([]BankItemKey, error) {
	rows, err := r.queries.ListBankItemCopyKeys(ctx, dbgen.ListBankItemCopyKeysParams{ItemKind: string(item.Kind), ItemID: itemUUID(item)})
	return convertRows(rows, err, "the item's bank copy keys", func(row dbgen.ListBankItemCopyKeysRow) BankItemKey {
		return BankItemKey{Block: row.BlockID.Bytes, SharedTask: row.SharedTaskID, Key: row.Key, Fingerprint: row.Fingerprint}
	})
}

func (r Bank) LinkSources(ctx context.Context, item BankLinkItem) ([]BankLinkSource, error) {
	rows, err := r.queries.ListBankLinkSources(ctx, dbgen.ListBankLinkSourcesParams{ItemKind: string(item.Kind), ItemID: itemUUID(item)})
	return convertRows(rows, err, "the item's bank link sources", func(row dbgen.ListBankLinkSourcesRow) BankLinkSource {
		source := BankLinkSource{Block: row.BlockID.Bytes, SourceName: row.SourceName}
		if item.Kind == domain.BankLinkTemplate && row.State == domain.SharedTaskListed {
			source.SourceTopicID = &row.TopicID
		}
		return source
	})
}

func (r Bank) LinkSourcesOfItems(ctx context.Context, kind domain.BankLinkItemKind, items []domain.EntityID) (map[domain.EntityID]map[string]BankLinkSource, error) {
	sources := map[domain.EntityID]map[string]BankLinkSource{}
	if len(items) == 0 {
		return sources, nil
	}
	rows, err := r.queries.ListBankLinkSourcesOfItems(ctx, dbgen.ListBankLinkSourcesOfItemsParams{ItemKind: string(kind), ItemIds: uuids(items)})
	if err != nil {
		return nil, done(err, "the bank link sources of items")
	}
	for _, row := range rows {
		item := domain.EntityID(row.ItemID.Bytes)
		if sources[item] == nil {
			sources[item] = map[string]BankLinkSource{}
		}
		source := BankLinkSource{Block: row.BlockID.Bytes, SourceName: row.SourceName}
		sources[item][source.Block.String()] = source
	}
	return sources, nil
}

func (r Bank) LockSharedTaskStates(ctx context.Context, ids []domain.SharedTaskID) ([]SharedTaskLockState, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	rows, err := r.queries.LockSharedTaskStates(ctx, uuids(ids))
	return one(rows, err, "lock shared task states")
}

func (r Bank) LockSharedTasksForCopy(ctx context.Context, ids []domain.SharedTaskID) ([]SharedTaskCopyRow, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	rows, err := r.queries.LockSharedTasksForCopy(ctx, uuids(ids))
	return one(rows, err, "lock shared tasks for a copy")
}

func (r Bank) DeleteExpiredLinks(ctx context.Context, removedBefore time.Time, batch int32) (int64, error) {
	rows, err := r.queries.DeleteExpiredBankLinks(ctx, dbgen.DeleteExpiredBankLinksParams{RemovedBefore: removedBefore, BatchSize: batch})
	return counted(rows, err, "delete expired bank links")
}

func (r Bank) DeleteLinksBatchOfTutor(ctx context.Context, tutor domain.UserID, batch int32) (int64, error) {
	rows, err := r.queries.DeleteTutorBankLinksBatch(ctx, dbgen.DeleteTutorBankLinksBatchParams{
		TutorID: pgtype.UUID{Bytes: tutor, Valid: true}, BatchSize: batch,
	})
	return counted(rows, err, "delete a batch of the tutor's bank links")
}
