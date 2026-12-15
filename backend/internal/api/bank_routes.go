package api

import (
	"context"
	"errors"
	"net/http"
	"strconv"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/services/bank"
)

const (
	bankPath            = "/api/v1/bank"
	bankOwnTasksPath    = bankPath + "/own/tasks"
	bankSharedTasksPath = bankPath + "/shared/tasks"
)

type createBankTaskInput struct {
	ContentType    string `header:"Content-Type"`
	IdempotencyKey string `header:"Idempotency-Key" maxLength:"64" pattern:"^[A-Za-z0-9._-]{1,64}$"`
	Body           schemas.NewBankTask
}

type saveBankTaskInput struct {
	ID          string `path:"id"`
	ContentType string `header:"Content-Type"`
	Body        schemas.BankTaskSave
}

type moveBankTaskInput struct {
	ID          string `path:"id"`
	ContentType string `header:"Content-Type"`
	Body        schemas.BankTaskMove
}

type duplicateBankTaskInput struct {
	ID          string `path:"id"`
	ContentType string `header:"Content-Type"`
	Body        schemas.BankTaskDuplicate
}

type bankTaskOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         schemas.BankTask
}

type bankSharedSearchInput struct {
	ContentType string `header:"Content-Type"`
	Body        schemas.BankSharedSearch
}

type bankOwnSearchInput struct {
	ContentType string `header:"Content-Type"`
	Body        schemas.BankOwnSearch
}

type bankCheckInput struct {
	ID          string `path:"id"`
	ContentType string `header:"Content-Type"`
	Body        schemas.BankCheck
}

type bankExamStructureInput struct {
	ExamID    string `query:"exam_id" required:"true" maxLength:"64"`
	SubjectID string `query:"subject_id" required:"true" maxLength:"64"`
}

type bankSharedSearchOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         schemas.BankSharedSearchPage
}

type bankOwnSearchOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         schemas.BankOwnSearchPage
}

type bankSharedTaskOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         schemas.BankSharedTask
}

type bankCheckOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         schemas.BankCheckResult
}

type bankSolutionOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         schemas.BankSolution
}

type bankExamStructureOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         schemas.BankExamStructure
}

type bankNodesOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         schemas.BankNodeList
}

func (r *router) registerBank() {
	nodes := operation("bank-nodes-list", http.MethodGet, bankPath+"/nodes")
	nodes.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound)
	register(r, nodes, AudienceTutor, r.bankNodes)

	create := operation("bank-own-tasks-create", http.MethodPost, bankOwnTasksPath)
	create.DefaultStatus = http.StatusCreated
	create.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusTooManyRequests, http.StatusInsufficientStorage)
	register(r, create, AudienceTutor, r.createBankTask)

	get := operation("bank-own-tasks-get", http.MethodGet, bankOwnTasksPath+"/{id}")
	get.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound)
	register(r, get, AudienceTutor, r.bankTask)

	save := operation("bank-own-tasks-save", http.MethodPut, bankOwnTasksPath+"/{id}")
	save.Errors = errorsOf(
		http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusTooManyRequests, http.StatusInsufficientStorage,
	)
	register(r, save, AudienceTutor, r.saveBankTask)

	move := operation("bank-own-tasks-move", http.MethodPatch, bankOwnTasksPath+"/{id}")
	move.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusTooManyRequests)
	register(r, move, AudienceTutor, r.moveBankTask)

	duplicate := operation("bank-own-tasks-duplicate", http.MethodPost, bankOwnTasksPath+"/{id}/duplicate")
	duplicate.DefaultStatus = http.StatusCreated
	duplicate.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusTooManyRequests, http.StatusInsufficientStorage)
	register(r, duplicate, AudienceTutor, r.duplicateBankTask)

	remove := operation("bank-own-tasks-delete", http.MethodDelete, bankOwnTasksPath+"/{id}")
	remove.DefaultStatus = http.StatusNoContent
	remove.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusTooManyRequests)
	register(r, remove, AudienceTutor, r.deleteBankTask)

	r.registerBankReads()
	r.registerBankCopies()
	r.registerBankBasket()
}

func (r *router) registerBankReads() {
	sharedSearch := operation("bank-shared-search", http.MethodPost, bankPath+"/shared/search")
	sharedSearch.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusTooManyRequests, http.StatusServiceUnavailable)
	register(r, sharedSearch, AudienceTutor, r.searchSharedBank)

	ownSearch := operation("bank-own-search", http.MethodPost, bankPath+"/own/search")
	ownSearch.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusTooManyRequests, http.StatusServiceUnavailable)
	register(r, ownSearch, AudienceTutor, r.searchOwnBank)

	shared := operation("bank-shared-tasks-get", http.MethodGet, bankSharedTasksPath+"/{id}")
	shared.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound)
	register(r, shared, AudienceTutor, r.sharedBankTask)

	check := operation("bank-shared-tasks-check", http.MethodPost, bankSharedTasksPath+"/{id}/check")
	check.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusTooManyRequests)
	register(r, check, AudienceTutor, r.checkSharedBankTask)

	solution := operation("bank-shared-tasks-solution", http.MethodGet, bankSharedTasksPath+"/{id}/solution")
	solution.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusTooManyRequests)
	register(r, solution, AudienceTutor, r.sharedBankSolution)

	structures := operation("bank-exam-structures", http.MethodGet, bankPath+"/exam-structures")
	structures.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound)
	register(r, structures, AudienceTutor, r.bankExamStructure)
}

func (r *router) bankNodes(ctx context.Context, _ *struct{}) (*bankNodesOutput, error) {
	nodes, err := r.bank.Nodes(ctx, principalFrom(ctx).UserID)
	if err != nil {
		return nil, r.libraryError(ctx, "bank.nodes.list.failed", err)
	}
	body := schemas.BankNodeList{Nodes: make([]schemas.BankNode, 0, len(nodes))}
	for _, node := range nodes {
		filters := make([]schemas.BankSharedFilter, 0, len(node.SharedFilters))
		for _, filter := range node.SharedFilters {
			filters = append(filters, schemas.BankSharedFilter{ExamID: filter.Exam.String(), Part: filter.Part, Line: filter.Line})
		}
		body.Nodes = append(body.Nodes, schemas.BankNode{SharedFilters: filters,
			ID: node.ID.String(), Kind: node.Kind, ParentID: optionalText(node.Parent), ExamID: optionalText(node.Exam), Name: node.Name,
			Retired: node.Retired,
		})
	}
	return &bankNodesOutput{CacheControl: noStore, Body: body}, nil
}

func (r *router) createBankTask(ctx context.Context, input *createBankTaskInput) (*bankTaskOutput, error) {
	if err := requireJSON(ctx, input.ContentType); err != nil {
		return nil, err
	}
	folder, err := optionalLibraryID[domain.FolderID](input.Body.FolderID)
	if err != nil {
		return nil, r.internal(ctx, "bank.own_tasks.create.failed", err)
	}
	place, err := placeOf(input.Body.SubjectID, input.Body.SectionID, input.Body.TopicID, input.Body.ExamID, input.Body.Part, input.Body.Line)
	if err != nil {
		return nil, r.internal(ctx, "bank.own_tasks.create.failed", err)
	}
	blocks, linkFrom := blocksOf(input.Body.Blocks)
	request := bank.NewTask{Title: input.Body.Title, Folder: folder, Place: place, Blocks: blocks, LinkFrom: linkFrom}
	if input.IdempotencyKey != "" {
		request.CreateKey = &input.IdempotencyKey
	}
	task, err := r.bank.CreateTask(ctx, tutorActorFrom(ctx), request)
	if err != nil {
		return nil, r.libraryError(ctx, "bank.own_tasks.create.failed", err)
	}
	return &bankTaskOutput{CacheControl: noStore, Body: bankTaskBody(task)}, nil
}

func (r *router) bankTask(ctx context.Context, input *libraryItemInput) (*bankTaskOutput, error) {
	id, valid := domain.ParseUUID[domain.BankTaskID](input.ID)
	if !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	task, err := r.bank.Task(ctx, principalFrom(ctx).UserID, id)
	if err != nil {
		return nil, r.libraryError(ctx, "bank.own_tasks.get.failed", err)
	}
	return &bankTaskOutput{CacheControl: noStore, Body: bankTaskBody(task)}, nil
}

func (r *router) saveBankTask(ctx context.Context, input *saveBankTaskInput) (*bankTaskOutput, error) {
	if err := requireJSON(ctx, input.ContentType); err != nil {
		return nil, err
	}
	id, valid := domain.ParseUUID[domain.BankTaskID](input.ID)
	if !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	saveID, valid := domain.ParseUUID[domain.TemplateSaveID](input.Body.SaveID)
	if !valid {
		return nil, r.internal(ctx, "bank.own_tasks.save.failed", errLibraryIDUnparsed)
	}
	folder, err := optionalLibraryID[domain.FolderID](input.Body.FolderID)
	if err != nil {
		return nil, r.internal(ctx, "bank.own_tasks.save.failed", err)
	}
	place, err := placeOf(input.Body.SubjectID, input.Body.SectionID, input.Body.TopicID, input.Body.ExamID, input.Body.Part, input.Body.Line)
	if err != nil {
		return nil, r.internal(ctx, "bank.own_tasks.save.failed", err)
	}
	blocks, linkFrom := blocksOf(input.Body.Blocks)
	save := bank.TaskSave{
		Title: input.Body.Title, Folder: folder, Place: place, Blocks: blocks, LinkFrom: linkFrom, Version: input.Body.Version, SaveID: saveID,
	}
	task, err := r.bank.SaveTask(ctx, tutorActorFrom(ctx), id, save)
	if err != nil {
		return nil, r.libraryError(ctx, "bank.own_tasks.save.failed", err)
	}
	return &bankTaskOutput{CacheControl: noStore, Body: bankTaskBody(task)}, nil
}

func (r *router) moveBankTask(ctx context.Context, input *moveBankTaskInput) (*bankTaskOutput, error) {
	if err := requireJSON(ctx, input.ContentType); err != nil {
		return nil, err
	}
	id, valid := domain.ParseUUID[domain.BankTaskID](input.ID)
	if !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	folder, err := optionalLibraryID[domain.FolderID](input.Body.FolderID)
	if err != nil {
		return nil, r.internal(ctx, "bank.own_tasks.move.failed", err)
	}
	task, err := r.bank.MoveTask(ctx, tutorActorFrom(ctx), id, bank.TaskMove{Folder: folder, Version: input.Body.Version})
	if err != nil {
		return nil, r.libraryError(ctx, "bank.own_tasks.move.failed", err)
	}
	return &bankTaskOutput{CacheControl: noStore, Body: bankTaskBody(task)}, nil
}

func (r *router) duplicateBankTask(ctx context.Context, input *duplicateBankTaskInput) (*bankTaskOutput, error) {
	if err := requireJSON(ctx, input.ContentType); err != nil {
		return nil, err
	}
	id, valid := domain.ParseUUID[domain.BankTaskID](input.ID)
	if !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	folder, err := optionalLibraryID[domain.FolderID](input.Body.FolderID)
	if err != nil {
		return nil, r.internal(ctx, "bank.own_tasks.duplicate.failed", err)
	}
	task, err := r.bank.DuplicateTask(ctx, tutorActorFrom(ctx), id, bank.TaskCopy{Title: input.Body.Title, Folder: folder})
	if err != nil {
		return nil, r.libraryError(ctx, "bank.own_tasks.duplicate.failed", err)
	}
	return &bankTaskOutput{CacheControl: noStore, Body: bankTaskBody(task)}, nil
}

func (r *router) deleteBankTask(ctx context.Context, input *libraryItemInput) (*libraryDeletedOutput, error) {
	id, valid := domain.ParseUUID[domain.BankTaskID](input.ID)
	if !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	if err := r.bank.DeleteTask(ctx, tutorActorFrom(ctx), id, nil); err != nil {
		return nil, r.libraryError(ctx, "bank.own_tasks.delete.failed", err)
	}
	return &libraryDeletedOutput{CacheControl: noStore}, nil
}

func placeOf(subject string, section string, topic string, exam *string, part *int32, line *int32) (domain.BankPlace, error) {
	place := domain.BankPlace{Part: part, Line: line}
	for _, field := range []struct {
		text   string
		target *domain.BankNodeID
	}{{subject, &place.Subject}, {section, &place.Section}, {topic, &place.Topic}} {
		id, valid := domain.ParseUUID[domain.BankNodeID](field.text)
		if !valid {
			return domain.BankPlace{}, errLibraryIDUnparsed
		}
		*field.target = id
	}
	examID, err := optionalLibraryID[domain.BankNodeID](exam)
	if err != nil {
		return domain.BankPlace{}, err
	}
	place.Exam = examID
	return place, nil
}

func optionalText[ID interface{ String() string }](id *ID) *string {
	if id == nil {
		return nil
	}
	text := (*id).String()
	return &text
}

func bankNodeName(node bank.Node) schemas.BankNodeName {
	return schemas.BankNodeName{ID: node.ID.String(), Name: node.Name}
}

func bankTaskBody(task bank.Task) schemas.BankTask {
	body := schemas.BankTask{
		Bank: schemas.BankOwn, ID: task.ID.String(), Title: task.Title, FolderID: optionalText(task.Folder), Version: task.Version,
		Subject: bankNodeName(task.Subject), Section: bankNodeName(task.Section), Topic: bankNodeName(task.Topic), Part: task.Part, Line: task.Line,
		Blocks: make([]schemas.TemplateBlock, 0, len(task.Blocks)), SourceNames: task.SourceNames, Ready: task.Ready,
		Problems: make([]schemas.TemplateProblem, 0, len(task.Problems)), QuestionCount: task.QuestionCount, MaxPoints: task.MaxPoints,
		CreatedAt: task.CreatedAt.UTC(), UpdatedAt: task.UpdatedAt.UTC(),
	}
	if task.Exam != nil {
		exam := bankNodeName(*task.Exam)
		body.Exam = &exam
	}
	for _, block := range task.Blocks {
		body.Blocks = append(body.Blocks, templateBlockBody(block))
	}
	for _, problem := range task.Problems {
		body.Problems = append(body.Problems, schemas.TemplateProblem{BlockID: problem.Block, Code: problem.Code})
	}
	return body
}

func (r *router) bankError(ctx context.Context, event string, err error) error {
	if errors.Is(err, bank.ErrSearchBusy) || errors.Is(err, bank.ErrSearchTimedOut) {
		retryAfter := strconv.FormatInt(int64(domain.BankSearchRetryAfter.Seconds()), 10)
		return NewError(ctx, domain.ErrorServiceUnavailable).withHeader("Retry-After", retryAfter)
	}
	return r.libraryError(ctx, event, err)
}

func searchFiltersOf(body schemas.BankSearch) (bank.SearchRequest, error) {
	request := bank.SearchRequest{
		Filters: bank.SearchFilters{Part: body.Part, Line: body.Line, BlockType: body.BlockType}, Query: body.Q, Cursor: body.Cursor,
	}
	for _, field := range []struct {
		text   *string
		target **domain.BankNodeID
	}{
		{body.SubjectID, &request.Filters.Subject}, {body.ExamID, &request.Filters.Exam}, {body.SectionID, &request.Filters.Section},
		{body.TopicID, &request.Filters.Topic},
	} {
		id, err := optionalLibraryID[domain.BankNodeID](field.text)
		if err != nil {
			return bank.SearchRequest{}, err
		}
		*field.target = id
	}
	return request, nil
}

func (r *router) searchSharedBank(ctx context.Context, input *bankSharedSearchInput) (*bankSharedSearchOutput, error) {
	if err := requireJSON(ctx, input.ContentType); err != nil {
		return nil, err
	}
	request, err := searchFiltersOf(input.Body.BankSearch)
	request.Filters.Collection = input.Body.Collection
	request.Filters.First = input.Body.First
	if err != nil {
		return nil, r.internal(ctx, "bank.shared.search.failed", err)
	}
	page, err := r.bank.SearchShared(ctx, principalFrom(ctx).UserID, request)
	if err != nil {
		return nil, r.bankError(ctx, "bank.shared.search.failed", err)
	}
	body := schemas.BankSharedSearchPage{Items: make([]schemas.BankSharedTask, 0, len(page.Items)), NextCursor: page.NextCursor, Total: page.Total}
	for _, task := range page.Items {
		body.Items = append(body.Items, sharedBankTaskBody(task))
	}
	return &bankSharedSearchOutput{CacheControl: noStore, Body: body}, nil
}

func (r *router) searchOwnBank(ctx context.Context, input *bankOwnSearchInput) (*bankOwnSearchOutput, error) {
	if err := requireJSON(ctx, input.ContentType); err != nil {
		return nil, err
	}
	request, err := searchFiltersOf(input.Body.BankSearch)
	if err != nil {
		return nil, r.internal(ctx, "bank.own.search.failed", err)
	}
	request.Filters.Folder, err = optionalLibraryID[domain.FolderID](input.Body.FolderID)
	if err != nil {
		return nil, r.internal(ctx, "bank.own.search.failed", err)
	}
	page, err := r.bank.SearchOwn(ctx, principalFrom(ctx).UserID, request)
	if err != nil {
		return nil, r.bankError(ctx, "bank.own.search.failed", err)
	}
	body := schemas.BankOwnSearchPage{Items: make([]schemas.BankTask, 0, len(page.Items)), NextCursor: page.NextCursor, Total: page.Total}
	for _, task := range page.Items {
		body.Items = append(body.Items, bankTaskBody(task))
	}
	return &bankOwnSearchOutput{CacheControl: noStore, Body: body}, nil
}

func (r *router) sharedBankTask(ctx context.Context, input *libraryItemInput) (*bankSharedTaskOutput, error) {
	id, valid := domain.ParseUUID[domain.SharedTaskID](input.ID)
	if !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	task, err := r.bank.SharedTask(ctx, principalFrom(ctx).UserID, id)
	if err != nil {
		return nil, r.bankError(ctx, "bank.shared_tasks.get.failed", err)
	}
	return &bankSharedTaskOutput{CacheControl: noStore, Body: sharedBankTaskBody(task)}, nil
}

func (r *router) checkSharedBankTask(ctx context.Context, input *bankCheckInput) (*bankCheckOutput, error) {
	if err := requireJSON(ctx, input.ContentType); err != nil {
		return nil, err
	}
	id, valid := domain.ParseUUID[domain.SharedTaskID](input.ID)
	if !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	request := bank.CheckRequest{Block: input.Body.BlockID, Parts: input.Body.Parts, OptionIDs: input.Body.OptionIDs, Text: input.Body.Text}
	result, err := r.bank.Check(ctx, principalFrom(ctx).UserID, id, request)
	if err != nil {
		return nil, r.bankError(ctx, "bank.shared_tasks.check.failed", err)
	}
	return &bankCheckOutput{CacheControl: noStore, Body: schemas.BankCheckResult{BlockID: result.Block, Result: result.Outcome}}, nil
}

func (r *router) sharedBankSolution(ctx context.Context, input *libraryItemInput) (*bankSolutionOutput, error) {
	id, valid := domain.ParseUUID[domain.SharedTaskID](input.ID)
	if !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	solution, err := r.bank.Solution(ctx, principalFrom(ctx).UserID, id)
	if err != nil {
		return nil, r.bankError(ctx, "bank.shared_tasks.solution.failed", err)
	}
	body := schemas.BankSolution{Blocks: make([]schemas.BankSolutionBlock, 0, len(solution.Blocks))}
	for _, block := range solution.Blocks {
		entry := schemas.BankSolutionBlock{
			BlockID: block.ID, Structure: block.Structure, AcceptedAnswers: block.AcceptedAnswers, Value: block.Value, Tolerance: block.Tolerance, Scoring: block.Scoring,
			Explanation: block.Explanation,
		}
		if block.Options != nil {
			options := make([]schemas.BankSolutionOption, 0, len(block.Options))
			for _, option := range block.Options {
				options = append(options, schemas.BankSolutionOption{ID: option.ID, Correct: option.Correct})
			}
			entry.Options = &options
		}
		body.Blocks = append(body.Blocks, entry)
	}
	return &bankSolutionOutput{CacheControl: noStore, Body: body}, nil
}

func (r *router) bankExamStructure(ctx context.Context, input *bankExamStructureInput) (*bankExamStructureOutput, error) {
	exam, examValid := domain.ParseUUID[domain.BankNodeID](input.ExamID)
	subject, subjectValid := domain.ParseUUID[domain.BankNodeID](input.SubjectID)
	if !examValid || !subjectValid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	structure, err := r.bank.ExamStructure(ctx, principalFrom(ctx).UserID, exam, subject)
	if err != nil {
		return nil, r.bankError(ctx, "bank.exam_structures.get.failed", err)
	}
	body := schemas.BankExamStructure{Lines: make([]schemas.BankStructureLine, 0, len(structure.Lines))}
	for _, line := range structure.Lines {
		topics := make([]schemas.BankNodeName, 0, len(line.Topics))
		for _, topic := range line.Topics {
			topics = append(topics, bankNodeName(topic))
		}
		body.Lines = append(body.Lines, schemas.BankStructureLine{Part: line.Part, Line: line.Line, Topics: topics, Count: line.Count, Available: line.Available})
	}
	return &bankExamStructureOutput{CacheControl: noStore, Body: body}, nil
}

func sharedBankTaskBody(task bank.SharedTask) schemas.BankSharedTask {
	body := schemas.BankSharedTask{
		Bank: schemas.BankShared, ID: task.ID.String(), SourceName: task.SourceName, Subject: bankNodeName(task.Subject), Section: bankNodeName(task.Section),
		Topic: bankNodeName(task.Topic), Part: task.Part, Line: task.Line, Blocks: make([]schemas.StudentTemplateBlock, 0, len(task.Blocks)),
	}
	if task.Exam != nil {
		exam := bankNodeName(*task.Exam)
		body.Exam = &exam
	}
	if task.Bookmark != nil {
		body.Bookmark = &schemas.BankBookmark{ID: task.Bookmark.ID.String(), Version: task.Bookmark.Version}
	}
	for _, block := range task.Blocks {
		body.Blocks = append(body.Blocks, studentBlockBody(block))
	}
	return body
}
