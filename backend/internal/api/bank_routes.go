package api

import (
	"context"
	"net/http"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/services/bank"
)

const (
	bankPath         = "/api/v1/bank"
	bankOwnTasksPath = bankPath + "/own/tasks"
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
}

func (r *router) bankNodes(ctx context.Context, _ *struct{}) (*bankNodesOutput, error) {
	nodes, err := r.bank.Nodes(ctx, principalFrom(ctx).UserID)
	if err != nil {
		return nil, r.libraryError(ctx, "bank.nodes.list.failed", err)
	}
	body := schemas.BankNodeList{Nodes: make([]schemas.BankNode, 0, len(nodes))}
	for _, node := range nodes {
		body.Nodes = append(body.Nodes, schemas.BankNode{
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
	request := bank.NewTask{Title: input.Body.Title, Folder: folder, Place: place, Blocks: blocksOf(input.Body.Blocks)}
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
	save := bank.TaskSave{
		Title: input.Body.Title, Folder: folder, Place: place, Blocks: blocksOf(input.Body.Blocks), Version: input.Body.Version, SaveID: saveID,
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
	if err := r.bank.DeleteTask(ctx, tutorActorFrom(ctx), id); err != nil {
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
		Blocks: make([]schemas.TemplateBlock, 0, len(task.Blocks)), SourceNames: []string{}, Ready: task.Ready,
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
