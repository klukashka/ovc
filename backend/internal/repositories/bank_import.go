package repositories

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type BankImport struct {
	queries *dbgen.Queries
}

var ErrBankSlugTaken = errors.New("a sibling bank node already has this slug")

const bankNodeSlugKey = "bank_nodes_slug_key"

type (
	BankImportNode       = dbgen.ListBankImportNodesRow
	BankImportTaskByKey  = dbgen.LockSharedTaskBySourceKeyRow
	BankImportKeyedTask  = dbgen.LockSharedTasksBySourceKeysRow
	BankImportTaskLock   = dbgen.LockSharedTaskForPictureRow
	BankTaskStateCount   = dbgen.CountSharedTasksByStateRow
	BankPictureCount     = dbgen.CountBankImportPicturesByStateRow
	BankBoundPictureHash = dbgen.ListSharedTaskBoundPicturesRow
)

type BankImportRunProgress struct {
	ID              domain.BankImportRunID
	LinesDone       int64
	Imported        int64
	Updated         int64
	Unchanged       int64
	Skipped         int64
	SkippedByReason []byte
	PicturesStaged  int64
	Finished        bool
	FileDigest      []byte
}

type BankImportContent struct {
	SourceName string
	Place      domain.BankPlace
	Blocks     []byte
	Digest     []byte
}

type NewImportedSharedTask struct {
	ID        domain.SharedTaskID
	SourceKey string
	Content   BankImportContent
	Now       time.Time
}

type BankImportUpdate struct {
	Task    domain.SharedTaskID
	Run     domain.BankImportRunID
	Content BankImportContent
}

type BankPictureHash struct {
	ID     domain.AttachmentID
	SHA256 []byte
}

type NewStagedBankPicture struct {
	ID        domain.AttachmentID
	Run       domain.BankImportRunID
	Task      domain.SharedTaskID
	Position  int32
	Bytes     []byte
	MediaType string
	SHA256    []byte
	Width     *int32
	Height    *int32
	Now       time.Time
}

type StagedBankPicture struct {
	ID        domain.AttachmentID
	Run       domain.BankImportRunID
	Task      domain.SharedTaskID
	Position  int32
	Bytes     []byte
	MediaType string
	SizeBytes int64
	SHA256    []byte
	Width     *int32
	Height    *int32
	ClaimedAt *time.Time
}

type BankPictureCandidate struct {
	ID   domain.AttachmentID
	Task domain.SharedTaskID
}

type LockedBankPicture struct {
	ID        domain.AttachmentID
	Task      domain.SharedTaskID
	State     domain.BankPictureState
	ClaimedAt *time.Time
}

type BoundBankPicture struct {
	ID         domain.AttachmentID
	StorageKey string
	MediaType  string
	SizeBytes  int64
	SHA256     []byte
	Width      *int32
	Height     *int32
	Now        time.Time
}

type BankStructureLine struct {
	Line   int32
	Part   int32
	Count  int32
	Topics []domain.BankNodeID
}

func uuidOf[ID ~[16]byte](id ID) pgtype.UUID {
	return pgtype.UUID{Bytes: id, Valid: true}
}

func uuidsOf[ID ~[16]byte](ids []ID) []pgtype.UUID {
	converted := make([]pgtype.UUID, 0, len(ids))
	for _, id := range ids {
		converted = append(converted, uuidOf(id))
	}
	return converted
}

func optionalNode(id pgtype.UUID) *domain.BankNodeID {
	if !id.Valid {
		return nil
	}
	node := domain.BankNodeID(id.Bytes)
	return &node
}

func (r BankImport) CreateRun(ctx context.Context, id domain.BankImportRunID, operator string, fileDigest []byte, now time.Time) error {
	return done(r.queries.CreateBankImportRun(ctx, dbgen.CreateBankImportRunParams{
		ID: uuidOf(id), Operator: operator, Now: now, FileDigest: fileDigest,
	}), "create a bank import run")
}

func (r BankImport) LockRun(ctx context.Context, id domain.BankImportRunID) (BankImportRunProgress, error) {
	row, err := r.queries.LockBankImportRun(ctx, uuidOf(id))
	return one(BankImportRunProgress{
		ID: id, LinesDone: row.LinesDone, Imported: row.Imported, Updated: row.Updated, Unchanged: row.Unchanged, Skipped: row.Skipped,
		SkippedByReason: row.SkippedByReason, PicturesStaged: row.PicturesStaged, Finished: row.FinishedAt != nil, FileDigest: row.FileDigest,
	}, err, "lock a bank import run")
}

func (r BankImport) TaskBlocks(ctx context.Context, task domain.SharedTaskID) ([]byte, error) {
	blocks, err := r.queries.SharedTaskImportBlocks(ctx, task)
	return one(blocks, err, "read a shared task's blocks")
}

func (r BankImport) SaveRunProgress(ctx context.Context, progress BankImportRunProgress) error {
	return done(r.queries.SaveBankImportRunProgress(ctx, dbgen.SaveBankImportRunProgressParams{
		LinesDone: progress.LinesDone, Imported: progress.Imported, Updated: progress.Updated, Unchanged: progress.Unchanged,
		Skipped: progress.Skipped, SkippedByReason: progress.SkippedByReason, PicturesStaged: progress.PicturesStaged, ID: uuidOf(progress.ID),
	}), "save a bank import run's progress")
}

func (r BankImport) FinishRun(ctx context.Context, id domain.BankImportRunID, now time.Time) error {
	return done(r.queries.FinishBankImportRun(ctx, dbgen.FinishBankImportRunParams{Now: now, ID: uuidOf(id)}), "finish a bank import run")
}

func (r BankImport) Nodes(ctx context.Context) ([]BankImportNode, error) {
	rows, err := r.queries.ListBankImportNodes(ctx)
	return one(rows, err, "the bank taxonomy for an import")
}

func (r BankImport) LockNodes(ctx context.Context, ids []domain.BankNodeID) ([]BankImportNode, error) {
	rows, err := r.queries.LockBankImportNodes(ctx, uuidsOf(ids))
	return convertRows(rows, err, "lock bank nodes", func(row dbgen.LockBankImportNodesRow) BankImportNode { return BankImportNode(row) })
}

func (r BankImport) LockNode(ctx context.Context, id domain.BankNodeID) (BankImportNode, error) {
	row, err := r.queries.LockBankNodeForChange(ctx, id)
	return one(BankImportNode(row), err, "lock a bank node")
}

func (r BankImport) NextNodePosition(ctx context.Context, kind domain.BankNodeKind, parent *domain.BankNodeID) (int32, error) {
	position, err := r.queries.NextBankNodePosition(ctx, dbgen.NextBankNodePositionParams{Kind: string(kind), ParentID: optionalUUID(parent)})
	return one(position, err, "the next bank node position")
}

func (r BankImport) CreateNode(ctx context.Context, node NewBankNode) error {
	err := r.queries.CreateBankNode(ctx, dbgen.CreateBankNodeParams{
		ID: node.ID, Kind: node.Kind, ParentID: optionalUUID(node.Parent), ExamID: optionalUUID(node.Exam), Slug: node.Slug, NameRu: node.NameRu,
		NameEn: node.NameEn, Position: node.Position, RetiredAt: node.Retired, Now: node.Now,
	})
	var violation *pgconn.PgError
	if errors.As(err, &violation) && violation.Code == uniqueViolation && violation.ConstraintName == bankNodeSlugKey {
		return fmt.Errorf("create a bank node: %w", ErrBankSlugTaken)
	}
	return done(err, "create a bank node")
}

func (r BankImport) RenameNode(ctx context.Context, id domain.BankNodeID, nameRu string, nameEn string, now time.Time) (bool, error) {
	rows, err := r.queries.RenameBankNode(ctx, dbgen.RenameBankNodeParams{NameRu: nameRu, NameEn: nameEn, Now: now, ID: id})
	return applied(rows, err, "rename a bank node")
}

func (r BankImport) RetireNode(ctx context.Context, id domain.BankNodeID, now time.Time) (bool, error) {
	rows, err := r.queries.RetireBankNode(ctx, dbgen.RetireBankNodeParams{Now: now, ID: id})
	return applied(rows, err, "retire a bank node")
}

func (r BankImport) ReplaceStructure(ctx context.Context, exam domain.BankNodeID, subject domain.BankNodeID, lines []BankStructureLine, now time.Time) error {
	if _, err := r.queries.DeleteBankExamStructure(ctx, dbgen.DeleteBankExamStructureParams{ExamID: uuidOf(exam), SubjectID: uuidOf(subject)}); err != nil {
		return done(err, "delete a bank exam structure")
	}
	for _, line := range lines {
		err := r.queries.CreateBankExamStructureLine(ctx, dbgen.CreateBankExamStructureLineParams{
			ExamID: uuidOf(exam), SubjectID: uuidOf(subject), Line: line.Line, Part: line.Part, Count: line.Count, TopicIds: uuidsOf(line.Topics),
			Now: now,
		})
		if err != nil {
			return done(err, "create a bank exam structure line")
		}
	}
	return nil
}

func (r BankImport) LockStorageBound(ctx context.Context) error {
	return done(r.queries.LockBankStorageBound(ctx, dbgen.LockBankStorageBoundParams{
		Namespace: domain.BankStorageLockNamespace, LockKey: domain.BankStorageLockKey,
	}), "lock the bank storage bound")
}

func (r BankImport) StoredBytes(ctx context.Context) (int64, error) {
	stored, err := r.queries.BankStoredBytes(ctx)
	return one(stored, err, "the bank's stored bytes")
}

func (r BankImport) Tombstoned(ctx context.Context, key string) (bool, error) {
	tombstoned, err := r.queries.IsBankSourceKeyTombstoned(ctx, key)
	return one(tombstoned, err, "a bank tombstone")
}

func (r BankImport) TombstonedKeys(ctx context.Context, keys []string) ([]string, error) {
	rows, err := r.queries.TombstonedBankSourceKeys(ctx, keys)
	return one(rows, err, "bank tombstones")
}

func (r BankImport) LockTaskByKey(ctx context.Context, key string) (BankImportTaskByKey, error) {
	row, err := r.queries.LockSharedTaskBySourceKey(ctx, key)
	return one(row, err, "lock a shared task by its source key")
}

func (r BankImport) CreateTask(ctx context.Context, task NewImportedSharedTask) error {
	return done(r.queries.CreateImportedSharedTask(ctx, dbgen.CreateImportedSharedTaskParams{
		ID: task.ID, SourceKey: task.SourceKey, SourceName: task.Content.SourceName, SubjectID: task.Content.Place.Subject,
		SectionID: task.Content.Place.Section, TopicID: task.Content.Place.Topic, ExamID: optionalUUID(task.Content.Place.Exam),
		Part: task.Content.Place.Part, Line: task.Content.Place.Line, Blocks: task.Content.Blocks, ImportDigest: task.Content.Digest, Now: task.Now,
	}), "create an imported shared task")
}

func (r BankImport) UpdateTask(ctx context.Context, id domain.SharedTaskID, content BankImportContent, now time.Time) error {
	return done(r.queries.UpdateImportedSharedTask(ctx, dbgen.UpdateImportedSharedTaskParams{
		SourceName: content.SourceName, SubjectID: content.Place.Subject, SectionID: content.Place.Section, TopicID: content.Place.Topic,
		ExamID: optionalUUID(content.Place.Exam), Part: content.Place.Part, Line: content.Place.Line, Blocks: content.Blocks,
		ImportDigest: content.Digest, Now: now, ID: id,
	}), "update an imported shared task")
}

func (r BankImport) LockUpdate(ctx context.Context, task domain.SharedTaskID) (BankImportUpdate, error) {
	row, err := r.queries.LockBankImportUpdate(ctx, uuidOf(task))
	update := BankImportUpdate{
		Task: task, Run: domain.BankImportRunID(row.RunID.Bytes),
		Content: BankImportContent{
			SourceName: row.SourceName, Blocks: row.Blocks, Digest: row.Digest,
			Place: domain.BankPlace{
				Subject: domain.BankNodeID(row.SubjectID.Bytes), Section: domain.BankNodeID(row.SectionID.Bytes),
				Topic: domain.BankNodeID(row.TopicID.Bytes), Exam: optionalNode(row.ExamID), Part: row.Part, Line: row.Line,
			},
		},
	}
	return one(update, err, "lock a pending bank import update")
}

func (r BankImport) SaveUpdate(ctx context.Context, update BankImportUpdate, now time.Time) error {
	return done(r.queries.SaveBankImportUpdate(ctx, dbgen.SaveBankImportUpdateParams{
		SharedTaskID: uuidOf(update.Task), RunID: uuidOf(update.Run), SourceName: update.Content.SourceName,
		SubjectID: uuidOf(update.Content.Place.Subject), SectionID: uuidOf(update.Content.Place.Section), TopicID: uuidOf(update.Content.Place.Topic),
		ExamID: optionalUUID(update.Content.Place.Exam), Part: update.Content.Place.Part, Line: update.Content.Place.Line,
		Blocks: update.Content.Blocks, Digest: update.Content.Digest, Now: now,
	}), "save a pending bank import update")
}

func (r BankImport) DeleteUpdate(ctx context.Context, task domain.SharedTaskID) (bool, error) {
	rows, err := r.queries.DeleteBankImportUpdate(ctx, uuidOf(task))
	return applied(rows, err, "delete a pending bank import update")
}

func (r BankImport) BoundPictures(ctx context.Context, task domain.SharedTaskID) ([]BankPictureHash, error) {
	rows, err := r.queries.ListSharedTaskBoundPictures(ctx, uuidOf(task))
	return convertRows(rows, err, "a shared task's bound pictures", func(row dbgen.ListSharedTaskBoundPicturesRow) BankPictureHash {
		return BankPictureHash{ID: row.ID, SHA256: row.Sha256}
	})
}

func (r BankImport) StagedPictures(ctx context.Context, task domain.SharedTaskID) ([]BankPictureHash, error) {
	rows, err := r.queries.ListSharedTaskStagedPictures(ctx, uuidOf(task))
	return convertRows(rows, err, "a shared task's staged pictures", func(row dbgen.ListSharedTaskStagedPicturesRow) BankPictureHash {
		return BankPictureHash{ID: domain.AttachmentID(row.ID.Bytes), SHA256: row.Sha256}
	})
}

func (r BankImport) PictureStates(ctx context.Context, ids []domain.AttachmentID) (map[domain.AttachmentID]domain.BankPictureState, error) {
	rows, err := r.queries.ListBankImportPictureStates(ctx, uuidsOf(ids))
	if err != nil {
		return nil, done(err, "the states of bank import pictures")
	}
	states := make(map[domain.AttachmentID]domain.BankPictureState, len(rows))
	for _, row := range rows {
		states[domain.AttachmentID(row.ID.Bytes)] = domain.BankPictureState(row.State)
	}
	return states, nil
}

func (r BankImport) StagePicture(ctx context.Context, picture NewStagedBankPicture) error {
	return done(r.queries.CreateBankImportPicture(ctx, dbgen.CreateBankImportPictureParams{
		ID: uuidOf(picture.ID), RunID: uuidOf(picture.Run), SharedTaskID: uuidOf(picture.Task), Position: picture.Position, Bytes: picture.Bytes,
		MediaType: picture.MediaType, SizeBytes: int64(len(picture.Bytes)), Sha256: picture.SHA256, Width: picture.Width, Height: picture.Height,
		Now: picture.Now,
	}), "stage a bank import picture")
}

func (r BankImport) FailStagedPicturesOutside(ctx context.Context, task domain.SharedTaskID, kept []domain.AttachmentID, now time.Time) (int64, error) {
	rows, err := r.queries.FailStagedPicturesOutside(ctx, dbgen.FailStagedPicturesOutsideParams{Now: now, SharedTaskID: uuidOf(task), Kept: uuidsOf(kept)})
	return counted(rows, err, "fail a shared task's superseded staged pictures")
}

func (r BankImport) TaskReferences(ctx context.Context, task domain.SharedTaskID) ([]domain.AttachmentID, error) {
	rows, err := r.queries.ListSharedTaskReferences(ctx, uuidOf(task))
	return one(rows, err, "a shared task's references")
}

func (r BankImport) RemoveTaskReferences(ctx context.Context, task domain.SharedTaskID, attachments []domain.AttachmentID) ([]domain.AttachmentID, error) {
	if len(attachments) == 0 {
		return nil, nil
	}
	rows, err := r.queries.RemoveSharedTaskReferences(ctx, dbgen.RemoveSharedTaskReferencesParams{SharedTaskID: uuidOf(task), AttachmentIds: uuidsOf(attachments)})
	return one(rows, err, "remove a shared task's references")
}

func (r BankImport) LockTasksByKeys(ctx context.Context, keys []string) ([]BankImportKeyedTask, error) {
	rows, err := r.queries.LockSharedTasksBySourceKeys(ctx, keys)
	return one(rows, err, "lock shared tasks by their source keys")
}

func (r BankImport) LockTaskForPicture(ctx context.Context, task domain.SharedTaskID) (BankImportTaskLock, error) {
	row, err := r.queries.LockSharedTaskForPicture(ctx, task)
	return one(row, err, "lock a shared task for its picture")
}

func (r BankImport) NextStagedPicture(ctx context.Context, staleBefore time.Time) (BankPictureCandidate, error) {
	row, err := r.queries.NextStagedBankImportPicture(ctx, staleBefore)
	return one(BankPictureCandidate{ID: domain.AttachmentID(row.ID.Bytes), Task: domain.SharedTaskID(row.SharedTaskID.Bytes)}, err, "the next staged bank picture")
}

func (r BankImport) LockStagedPicture(ctx context.Context, id domain.AttachmentID) (StagedBankPicture, error) {
	row, err := r.queries.LockStagedBankImportPicture(ctx, uuidOf(id))
	return one(StagedBankPicture{
		ID: id, Run: domain.BankImportRunID(row.RunID.Bytes), Task: domain.SharedTaskID(row.SharedTaskID.Bytes), Position: row.Position,
		Bytes: row.Bytes, MediaType: row.MediaType, SizeBytes: row.SizeBytes, SHA256: row.Sha256, Width: row.Width, Height: row.Height,
		ClaimedAt: row.ClaimedAt,
	}, err, "lock a staged bank picture")
}

func (r BankImport) LockPicture(ctx context.Context, id domain.AttachmentID) (LockedBankPicture, error) {
	row, err := r.queries.LockBankImportPicture(ctx, uuidOf(id))
	return one(LockedBankPicture{
		ID: id, Task: domain.SharedTaskID(row.SharedTaskID.Bytes), State: domain.BankPictureState(row.State), ClaimedAt: row.ClaimedAt,
	}, err, "lock a bank picture")
}

func (r BankImport) ClaimPicture(ctx context.Context, id domain.AttachmentID, now time.Time) error {
	return done(r.queries.ClaimBankImportPicture(ctx, dbgen.ClaimBankImportPictureParams{Now: now, ID: uuidOf(id)}), "claim a bank picture")
}

func (r BankImport) SettlePicture(ctx context.Context, id domain.AttachmentID, state domain.BankPictureState, now time.Time) (bool, error) {
	rows, err := r.queries.SettleBankImportPicture(ctx, dbgen.SettleBankImportPictureParams{State: string(state), Now: now, ID: uuidOf(id)})
	return applied(rows, err, "settle a bank picture")
}

func (r BankImport) CreateUploadingPicture(ctx context.Context, id domain.AttachmentID, key string, filename string, size int64, now time.Time) error {
	return done(r.queries.CreateUploadingBankImportPicture(ctx, dbgen.CreateUploadingBankImportPictureParams{
		ID: id, StorageKey: key, Filename: filename, ReservedBytes: size, Now: now,
	}), "create an uploading bank picture")
}

func (r BankImport) BindPicture(ctx context.Context, picture BoundBankPicture) (bool, error) {
	rows, err := r.queries.BindBankImportPicture(ctx, dbgen.BindBankImportPictureParams{
		MediaType: picture.MediaType, SizeBytes: picture.SizeBytes, Sha256: picture.SHA256, Width: picture.Width, Height: picture.Height,
		Now: picture.Now, ID: picture.ID, StorageKey: picture.StorageKey,
	})
	return applied(rows, err, "bind a bank picture")
}

func (r BankImport) TaskStateCounts(ctx context.Context) ([]BankTaskStateCount, error) {
	rows, err := r.queries.CountSharedTasksByState(ctx)
	return one(rows, err, "count shared tasks by state")
}

func (r BankImport) PictureStateCounts(ctx context.Context) ([]BankPictureCount, error) {
	rows, err := r.queries.CountBankImportPicturesByState(ctx)
	return one(rows, err, "count bank pictures by state")
}

func (r BankImport) ActiveTombstones(ctx context.Context) (int64, error) {
	count, err := r.queries.CountActiveBankTombstones(ctx)
	return one(count, err, "count bank tombstones")
}
