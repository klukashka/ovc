package repositories

import (
	"context"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type Bank struct {
	queries *dbgen.Queries
}

type (
	BankNodeRow     = dbgen.ListBankNodesRow
	BankTaskRow     = dbgen.GetLiveBankTaskRow
	BankTaskState   = dbgen.LockBankTaskStateRow
	BankTaskCounts  = dbgen.CountBankTasksOfTutorRow
	BankTaskByKey   = dbgen.GetBankTaskByCreateKeyRow
	VisibleBankTask = dbgen.VisibleBankTaskReferencesRow
)

type NewBankNode struct {
	ID       domain.BankNodeID
	Kind     domain.BankNodeKind
	Parent   *domain.BankNodeID
	Exam     *domain.BankNodeID
	Slug     string
	NameRu   string
	NameEn   string
	Position int32
	Retired  *time.Time
	Now      time.Time
}

type BankTaskContent struct {
	Template TemplateContent
	Place    domain.BankPlace
}

type NewBankTask struct {
	ID        domain.BankTaskID
	Tutor     domain.UserID
	Folder    *domain.FolderID
	CreateKey *string
	Content   BankTaskContent
	Now       time.Time
}

type BankTaskSave struct {
	ID      domain.BankTaskID
	Tutor   domain.UserID
	Folder  *domain.FolderID
	SaveID  domain.TemplateSaveID
	Content BankTaskContent
	Now     time.Time
}

type SharedBankFilter = dbgen.ListSharedBankFiltersRow

func (r Bank) SharedFilters(ctx context.Context) ([]SharedBankFilter, error) {
	rows, err := r.queries.ListSharedBankFilters(ctx)
	return one(rows, err, "the listed shared bank filters")
}

func (r Bank) Nodes(ctx context.Context) ([]BankNodeRow, error) {
	rows, err := r.queries.ListBankNodes(ctx)
	return one(rows, err, "bank nodes")
}

func (r Bank) NodesByID(ctx context.Context, ids []domain.BankNodeID) ([]BankNodeRow, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	rows, err := r.queries.ListBankNodesByID(ctx, uuids(ids))
	return convertRows(rows, err, "bank nodes by identifier", func(row dbgen.ListBankNodesByIDRow) BankNodeRow { return BankNodeRow(row) })
}

func (r Bank) CreateNode(ctx context.Context, node NewBankNode) error {
	return done(r.queries.CreateBankNode(ctx, dbgen.CreateBankNodeParams{
		ID: node.ID, Kind: node.Kind, ParentID: optionalUUID(node.Parent), ExamID: optionalUUID(node.Exam), Slug: node.Slug, NameRu: node.NameRu,
		NameEn: node.NameEn, Position: node.Position, RetiredAt: node.Retired, Now: node.Now,
	}), "create a bank node")
}

func (r Bank) CountTasks(ctx context.Context, tutor domain.UserID) (BankTaskCounts, error) {
	counts, err := r.queries.CountBankTasksOfTutor(ctx, tutor)
	return one(counts, err, "count the tutor's bank tasks")
}

func (r Bank) TaskBlockBytes(ctx context.Context, tutor domain.UserID, excluded *domain.BankTaskID) (int64, error) {
	excludedID := pgtype.UUID{Valid: true}
	if excluded != nil {
		excludedID.Bytes = *excluded
	}
	used, err := r.queries.BankTaskBlockBytesOfTutor(ctx, dbgen.BankTaskBlockBytesOfTutorParams{TutorID: tutor, ExcludedID: excludedID})
	return one(used, err, "the tutor's bank task block bytes")
}

func (r Bank) TaskByCreateKey(ctx context.Context, tutor domain.UserID, key string) (BankTaskByKey, error) {
	row, err := r.queries.GetBankTaskByCreateKey(ctx, dbgen.GetBankTaskByCreateKeyParams{TutorID: tutor, CreateKey: key})
	return one(row, err, "bank task by its create key")
}

func (r Bank) CreateTask(ctx context.Context, task NewBankTask) error {
	content, place := task.Content.Template, task.Content.Place
	return done(r.queries.CreateBankTask(ctx, dbgen.CreateBankTaskParams{
		ID: task.ID, TutorID: task.Tutor, FolderID: optionalUUID(task.Folder), Title: content.Title, NormalisedTitle: string(content.NormalisedTitle),
		SubjectID: place.Subject, SectionID: place.Section, TopicID: place.Topic, ExamID: optionalUUID(place.Exam), Part: place.Part,
		Line: place.Line, Blocks: content.Blocks, SchemaVersion: domain.TemplateSchemaVersion, CreateKey: task.CreateKey,
		QuestionCount: content.Summary.QuestionCount, MaxPoints: content.Summary.MaxPoints, Ready: content.Summary.Ready,
		BlocksBytes: content.BlocksBytes, Now: task.Now,
	}), "create a bank task")
}

func (r Bank) LiveTask(ctx context.Context, tutor domain.UserID, id domain.BankTaskID) (BankTaskRow, error) {
	row, err := r.queries.GetLiveBankTask(ctx, dbgen.GetLiveBankTaskParams{ID: id, TutorID: tutor})
	return one(row, err, "live bank task")
}

func (r Bank) LockTask(ctx context.Context, tutor domain.UserID, id domain.BankTaskID) (BankTaskState, error) {
	row, err := r.queries.LockBankTaskState(ctx, dbgen.LockBankTaskStateParams{ID: id, TutorID: tutor})
	return one(row, err, "lock a bank task")
}

func (r Bank) TaskLastSave(ctx context.Context, tutor domain.UserID, id domain.BankTaskID) (*domain.TemplateSaveID, error) {
	last, err := r.queries.GetBankTaskLastSave(ctx, dbgen.GetBankTaskLastSaveParams{ID: id, TutorID: tutor})
	return one(last, err, "the bank task's last save")
}

func (r Bank) SaveTask(ctx context.Context, save BankTaskSave) (bool, error) {
	content, place := save.Content.Template, save.Content.Place
	rows, err := r.queries.SaveBankTask(ctx, dbgen.SaveBankTaskParams{
		FolderID: optionalUUID(save.Folder), Title: content.Title, NormalisedTitle: string(content.NormalisedTitle), SubjectID: place.Subject, SectionID: place.Section,
		TopicID: place.Topic, ExamID: optionalUUID(place.Exam), Part: place.Part, Line: place.Line, Blocks: content.Blocks,
		SaveID: pgtype.UUID{Bytes: save.SaveID, Valid: true}, QuestionCount: content.Summary.QuestionCount, MaxPoints: content.Summary.MaxPoints,
		Ready: content.Summary.Ready, BlocksBytes: content.BlocksBytes, Now: save.Now, ID: save.ID, TutorID: save.Tutor,
	})
	return applied(rows, err, "save a bank task")
}

func (r Bank) MoveTask(ctx context.Context, tutor domain.UserID, id domain.BankTaskID, folder *domain.FolderID, now time.Time) (bool, error) {
	rows, err := r.queries.MoveBankTask(ctx, dbgen.MoveBankTaskParams{FolderID: optionalUUID(folder), Now: now, ID: id, TutorID: tutor})
	return applied(rows, err, "move a bank task")
}

func (r Bank) SoftDeleteTask(ctx context.Context, tutor domain.UserID, id domain.BankTaskID, now time.Time) (bool, error) {
	rows, err := r.queries.SoftDeleteBankTask(ctx, dbgen.SoftDeleteBankTaskParams{ID: id, TutorID: tutor, Now: now})
	return applied(rows, err, "soft-delete a bank task")
}

func (r Bank) TaskReferences(ctx context.Context, id domain.BankTaskID) ([]domain.AttachmentID, error) {
	ids, err := r.queries.ListBankTaskReferences(ctx, pgtype.UUID{Bytes: id, Valid: true})
	return one(ids, err, "bank task references")
}

func (r Bank) AddTaskReferences(ctx context.Context, id domain.BankTaskID, attachments []domain.AttachmentID, now time.Time) error {
	if len(attachments) == 0 {
		return nil
	}
	return done(r.queries.AddBankTaskReferences(ctx, dbgen.AddBankTaskReferencesParams{
		BankTaskID: pgtype.UUID{Bytes: id, Valid: true}, Now: now, AttachmentIds: uuids(attachments),
	}), "add bank task references")
}

func (r Bank) RemoveTaskReferences(ctx context.Context, id domain.BankTaskID, attachments []domain.AttachmentID) ([]domain.AttachmentID, error) {
	if len(attachments) == 0 {
		return nil, nil
	}
	removed, err := r.queries.RemoveBankTaskReferences(ctx, dbgen.RemoveBankTaskReferencesParams{
		BankTaskID: pgtype.UUID{Bytes: id, Valid: true}, AttachmentIds: uuids(attachments),
	})
	return one(removed, err, "remove bank task references")
}

func (r Bank) RemoveAllTaskReferences(ctx context.Context, id domain.BankTaskID) ([]domain.AttachmentID, error) {
	removed, err := r.queries.RemoveAllBankTaskReferences(ctx, pgtype.UUID{Bytes: id, Valid: true})
	return one(removed, err, "remove every bank task reference")
}

func (r Bank) VisibleTasks(ctx context.Context, viewer domain.UserID, attachment domain.AttachmentID) ([]VisibleBankTask, error) {
	rows, err := r.queries.VisibleBankTaskReferences(ctx, dbgen.VisibleBankTaskReferencesParams{
		Viewer: pgtype.UUID{Bytes: viewer, Valid: true}, AttachmentID: attachment,
	})
	return one(rows, err, "visible bank task references")
}

func (r Bank) ServableTaskFile(ctx context.Context, attachment domain.AttachmentID, task domain.EntityID) (ServableFile, error) {
	row, err := r.queries.GetServableBankTaskFile(ctx, dbgen.GetServableBankTaskFileParams{
		BankTaskID: pgtype.UUID{Bytes: task, Valid: true}, ID: attachment,
	})
	return one(ServableFile(row), err, "servable bank task file")
}

func (r Bank) TaskReferencesBatchOfTutor(ctx context.Context, tutor domain.UserID, batch int32) ([]domain.AttachmentID, error) {
	ids, err := r.queries.ListTutorBankTaskReferencesBatch(ctx, dbgen.ListTutorBankTaskReferencesBatchParams{TutorID: tutor, BatchSize: batch})
	return one(ids, err, "a batch of the tutor's bank task references")
}

func (r Bank) RemoveTaskReferencesOfTutor(ctx context.Context, tutor domain.UserID, attachments []domain.AttachmentID) ([]domain.AttachmentID, error) {
	removed, err := r.queries.RemoveTutorBankTaskReferences(ctx, dbgen.RemoveTutorBankTaskReferencesParams{
		TutorID: tutor, AttachmentIds: uuids(attachments),
	})
	return one(removed, err, "remove the tutor's bank task references")
}

func (r Bank) DeleteTasksBatchOfTutor(ctx context.Context, tutor domain.UserID, batch int32) (int64, error) {
	deleted, err := r.queries.DeleteTutorBankTasksBatch(ctx, dbgen.DeleteTutorBankTasksBatchParams{TutorID: tutor, BatchSize: batch})
	return counted(deleted, err, "delete a batch of the tutor's bank tasks")
}

func (r Bank) ExportableTaskIDs(ctx context.Context, tutor domain.UserID, after domain.BankTaskID, batch int32) ([]domain.BankTaskID, error) {
	ids, err := r.queries.ListExportableBankTaskIDs(ctx, dbgen.ListExportableBankTaskIDsParams{
		TutorID: tutor, After: pgtype.UUID{Bytes: after, Valid: true}, BatchSize: batch,
	})
	return one(ids, err, "a page of the tutor's exportable bank tasks")
}

type (
	SharedTaskRow     = dbgen.GetListedSharedTaskRow
	SharedSearchRow   = dbgen.SearchSharedTasksRow
	OwnSearchRow      = dbgen.SearchOwnBankTasksRow
	VisibleSharedTask = dbgen.VisibleSharedTaskReferencesRow
)

type BankSearchFilters struct {
	Collection, First *string
	Subject           *domain.BankNodeID
	Exam              *domain.BankNodeID
	Section           *domain.BankNodeID
	Topic             *domain.BankNodeID
	Part              *int32
	Line              *int32
	BlockType         *domain.BlockType
	Query             *string
}

type SharedSearchAfter struct {
	Priority int32
	Order    int64
	ID       domain.SharedTaskID
}

type OwnSearchAfter struct {
	Title string
	ID    domain.BankTaskID
}

type NewSharedTask struct {
	ID          domain.SharedTaskID
	SourceKey   string
	SourceName  string
	Place       domain.BankPlace
	Blocks      []byte
	SourceOrder int64
	State       domain.SharedTaskState
	Takedown    *domain.SharedTaskTakedownKind
	PublishedAt *time.Time
	TakenDownAt *time.Time
	Now         time.Time
}

type SharedTaskStateChange struct {
	ID          domain.SharedTaskID
	State       domain.SharedTaskState
	Takedown    *domain.SharedTaskTakedownKind
	PublishedAt *time.Time
	TakenDownAt *time.Time
	Now         time.Time
}

type BankExamStructureLine struct {
	Line      int32
	Part      int32
	Count     int32
	Topics    []domain.BankNodeID
	Available int32
}

type NewBankImportPicture struct {
	ID         domain.AttachmentID
	StorageKey string
	Filename   string
	MediaType  string
	SizeBytes  int64
	SHA256     []byte
	Width      int32
	Height     int32
	Now        time.Time
}

func blockTypeText(blockType *domain.BlockType) *string {
	if blockType == nil {
		return nil
	}
	text := string(*blockType)
	return &text
}

func (r Bank) LimitStatements(ctx context.Context, timeout time.Duration) error {
	if err := r.queries.SetLocalStatementTimeout(ctx, strconv.FormatInt(timeout.Milliseconds(), 10)+"ms"); err != nil {
		return done(err, "limit bank statement time")
	}
	return done(r.queries.SetLocalCustomPlans(ctx), "plan bank statements for their own parameters")
}

func (r Bank) QueryNodes(ctx context.Context, query string) (int32, error) {
	nodes, err := r.queries.CountBankQueryNodes(ctx, query)
	return one(nodes, err, "count the nodes of a bank query")
}

func (r Bank) SearchShared(ctx context.Context, filters BankSearchFilters, after *SharedSearchAfter, limit int32) ([]SharedSearchRow, error) {
	params := dbgen.SearchSharedTasksParams{
		Collection: filters.Collection, FirstCollection: filters.First,
		SubjectID: optionalUUID(filters.Subject), ExamID: optionalUUID(filters.Exam), SectionID: optionalUUID(filters.Section),
		TopicID: optionalUUID(filters.Topic), Part: filters.Part, Line: filters.Line, BlockType: blockTypeText(filters.BlockType), Q: filters.Query,
		RowLimit: limit,
	}
	if after != nil {
		params.AfterPriority = &after.Priority
		params.AfterOrder = &after.Order
		params.AfterID = pgtype.UUID{Bytes: after.ID, Valid: true}
	}
	rows, err := r.queries.SearchSharedTasks(ctx, params)
	return one(rows, err, "search shared tasks")
}

func (r Bank) CountShared(ctx context.Context, filters BankSearchFilters) (int64, error) {
	total, err := r.queries.CountSharedTasks(ctx, dbgen.CountSharedTasksParams{
		Collection: filters.Collection,
		SubjectID:  optionalUUID(filters.Subject), ExamID: optionalUUID(filters.Exam), SectionID: optionalUUID(filters.Section),
		TopicID: optionalUUID(filters.Topic), Part: filters.Part, Line: filters.Line, BlockType: blockTypeText(filters.BlockType), Q: filters.Query,
	})
	return one(total, err, "count shared tasks")
}

func (r Bank) SearchOwn(
	ctx context.Context, tutor domain.UserID, folder *domain.FolderID, filters BankSearchFilters, after *OwnSearchAfter, limit int32,
) ([]OwnSearchRow, error) {
	params := dbgen.SearchOwnBankTasksParams{
		TutorID: tutor, FolderID: optionalUUID(folder), SubjectID: optionalUUID(filters.Subject), ExamID: optionalUUID(filters.Exam),
		SectionID: optionalUUID(filters.Section), TopicID: optionalUUID(filters.Topic), Part: filters.Part, Line: filters.Line,
		BlockType: blockTypeText(filters.BlockType), Q: filters.Query, RowLimit: limit,
	}
	if after != nil {
		params.AfterTitle = &after.Title
		params.AfterID = pgtype.UUID{Bytes: after.ID, Valid: true}
	}
	rows, err := r.queries.SearchOwnBankTasks(ctx, params)
	return one(rows, err, "search own bank tasks")
}

func (r Bank) CountOwn(ctx context.Context, tutor domain.UserID, folder *domain.FolderID, filters BankSearchFilters) (int64, error) {
	total, err := r.queries.CountOwnBankTasks(ctx, dbgen.CountOwnBankTasksParams{
		TutorID: tutor, FolderID: optionalUUID(folder), SubjectID: optionalUUID(filters.Subject), ExamID: optionalUUID(filters.Exam),
		SectionID: optionalUUID(filters.Section), TopicID: optionalUUID(filters.Topic), Part: filters.Part, Line: filters.Line,
		BlockType: blockTypeText(filters.BlockType), Q: filters.Query,
	})
	return one(total, err, "count own bank tasks")
}

func (r Bank) ListedSharedTask(ctx context.Context, id domain.SharedTaskID) (SharedTaskRow, error) {
	row, err := r.queries.GetListedSharedTask(ctx, id)
	return one(row, err, "listed shared task")
}

func (r Bank) ExamStructureLines(ctx context.Context, tutor domain.UserID, exam domain.BankNodeID, subject domain.BankNodeID) ([]BankExamStructureLine, error) {
	rows, err := r.queries.ListBankExamStructureLines(ctx, dbgen.ListBankExamStructureLinesParams{
		TutorID: pgtype.UUID{Bytes: tutor, Valid: true}, ExamID: pgtype.UUID{Bytes: exam, Valid: true},
		SubjectID: pgtype.UUID{Bytes: subject, Valid: true},
	})
	return convertRows(rows, err, "the lines of a bank exam structure", func(row dbgen.ListBankExamStructureLinesRow) BankExamStructureLine {
		topics := make([]domain.BankNodeID, 0, len(row.TopicIds))
		for _, topic := range row.TopicIds {
			topics = append(topics, domain.BankNodeID(topic.Bytes))
		}
		return BankExamStructureLine{Line: row.Line, Part: row.Part, Count: row.Count, Topics: topics, Available: row.Available}
	})
}

func (r Bank) VisibleSharedTasks(ctx context.Context, viewer domain.UserID, attachment domain.AttachmentID) ([]VisibleSharedTask, error) {
	rows, err := r.queries.VisibleSharedTaskReferences(ctx, dbgen.VisibleSharedTaskReferencesParams{
		Viewer: pgtype.UUID{Bytes: viewer, Valid: true}, AttachmentID: attachment,
	})
	return one(rows, err, "visible shared task references")
}

func (r Bank) ServableSharedTaskFile(ctx context.Context, attachment domain.AttachmentID, task domain.EntityID) (ServableFile, error) {
	row, err := r.queries.GetServableSharedTaskFile(ctx, dbgen.GetServableSharedTaskFileParams{
		SharedTaskID: pgtype.UUID{Bytes: task, Valid: true}, ID: attachment,
	})
	return one(ServableFile(row), err, "servable shared task file")
}

func (r Bank) CreateSharedTask(ctx context.Context, task NewSharedTask) error {
	return done(r.queries.CreateSharedTask(ctx, dbgen.CreateSharedTaskParams{
		ID: task.ID, SourceKey: task.SourceKey, SourceName: task.SourceName, SubjectID: task.Place.Subject, SectionID: task.Place.Section,
		TopicID: task.Place.Topic, ExamID: optionalUUID(task.Place.Exam), Part: task.Place.Part, Line: task.Place.Line, Blocks: task.Blocks,
		SourceOrder: task.SourceOrder, State: task.State, TakenDownKind: task.Takedown, PublishedAt: task.PublishedAt, TakenDownAt: task.TakenDownAt,
		Now: task.Now,
	}), "create a shared task")
}

func (r Bank) SetSharedTaskState(ctx context.Context, change SharedTaskStateChange) (bool, error) {
	rows, err := r.queries.SetSharedTaskState(ctx, dbgen.SetSharedTaskStateParams{
		State: change.State, TakenDownKind: change.Takedown, PublishedAt: change.PublishedAt, TakenDownAt: change.TakenDownAt, Now: change.Now,
		ID: change.ID,
	})
	return applied(rows, err, "set a shared task's state")
}

func (r Bank) CreateBankImportPicture(ctx context.Context, picture NewBankImportPicture) error {
	return done(r.queries.CreateBoundBankImportPicture(ctx, dbgen.CreateBoundBankImportPictureParams{
		ID: picture.ID, StorageKey: picture.StorageKey, Filename: picture.Filename, MediaType: picture.MediaType, SizeBytes: picture.SizeBytes,
		Sha256: picture.SHA256, Width: picture.Width, Height: picture.Height, Now: picture.Now,
	}), "create a bound bank import picture")
}

func (r Bank) AddSharedTaskReference(ctx context.Context, task domain.SharedTaskID, attachment domain.AttachmentID, now time.Time) error {
	return done(r.queries.AddSharedTaskReference(ctx, dbgen.AddSharedTaskReferenceParams{
		AttachmentID: attachment, SharedTaskID: pgtype.UUID{Bytes: task, Valid: true}, Now: now,
	}), "add a shared task reference")
}

func (r Bank) Bookmarks(ctx context.Context, tutor domain.UserID, ids []domain.SharedTaskID) ([]dbgen.ListBankBookmarksRow, error) {
	rows, err := r.queries.ListBankBookmarks(ctx, dbgen.ListBankBookmarksParams{TutorID: tutor, Ids: uuids(ids)})
	return one(rows, err, "list the tutor's bookmarks")
}

func (r Bank) MarkBookmark(ctx context.Context, tutor domain.UserID, id domain.BankTaskID, source domain.SharedTaskID) (bool, error) {
	rows, err := r.queries.MarkBankBookmark(ctx, dbgen.MarkBankBookmarkParams{TutorID: tutor, ID: id, BookmarkSource: optionalUUID(&source)})
	return applied(rows, err, "mark the tutor's bookmark")
}
