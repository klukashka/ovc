package api

import (
	"context"
	"errors"
	"net/http"

	"ovc/backend/internal/domain"

	"ovc/backend/internal/services/tutoring"
)

type programTargetInput struct {
	Scope string `path:"scope" enum:"students,groups"`
	ID    string `path:"id"`
}

type programDraftBody struct {
	Title   string `json:"title" minLength:"1" maxLength:"200"`
	Body    string `json:"body" maxLength:"10000"`
	Version int64  `json:"version" minimum:"0"`
}

type programDraftItem struct {
	ProgramID        string `json:"program_id" format:"uuid"`
	ID               string `json:"id" format:"uuid"`
	Title            string `json:"title"`
	Body             string `json:"body"`
	PublishedVersion int64  `json:"published_version"`
	Version          int64  `json:"version"`
}

type programDraftList struct {
	Lessons []programDraftItem `json:"lessons" nullable:"false"`
}

type programDraftsOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         programDraftList
}

type saveProgramDraftInput struct {
	Scope       string `path:"scope" enum:"students,groups"`
	ID          string `path:"id"`
	LessonID    string `path:"lesson_id"`
	ContentType string `header:"Content-Type"`
	Body        programDraftBody
}

func (r *router) registerPrograms() {
	const path = "/api/v1/programs/{scope}/{id}/lessons"
	list := operation("program-drafts", http.MethodGet, path)
	list.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound)
	register(r, list, AudienceTutor, r.programDrafts)
	save := operation("program-draft-save", http.MethodPut, path+"/{lesson_id}")
	save.DefaultStatus = http.StatusNoContent
	save.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict)
	register(r, save, AudienceTutor, r.saveProgramDraft)
	publish := operation("program-publish", http.MethodPost, path+"/{lesson_id}/publication")
	publish.DefaultStatus = http.StatusNoContent
	publish.Errors = save.Errors
	register(r, publish, AudienceTutor, r.publishProgram)
	read := operation("my-program", http.MethodGet, "/api/v1/my/program")
	read.Errors = list.Errors
	register(r, read, AudienceStudent, r.myProgram)
	catalog := operation("my-programs", http.MethodGet, "/api/v1/my/programs")
	catalog.Errors = read.Errors
	register(r, catalog, AudienceStudent, r.myPrograms)
	r.registerProgramHomework(path)
	r.registerProgramMaterials(path)
}

func programTarget(scope, id string) (tutoring.ProgramTarget, bool) {
	switch scope {
	case "students":
		card, ok := domain.ParseUUID[domain.RelationshipID](id)
		return tutoring.ProgramTarget{Relationship: &card}, ok
	case "groups":
		group, ok := domain.ParseUUID[domain.GroupID](id)
		return tutoring.ProgramTarget{Group: &group}, ok
	default:
		return tutoring.ProgramTarget{}, false
	}
}

func (r *router) programDrafts(ctx context.Context, input *programTargetInput) (*programDraftsOutput, error) {
	target, ok := programTarget(input.Scope, input.ID)
	if !ok {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	rows, err := r.tutoring.ProgramDrafts(ctx, principalFrom(ctx).UserID, target)
	if err != nil {
		return nil, r.programError(ctx, err)
	}
	lessons := make([]programDraftItem, 0, len(rows))
	for _, row := range rows {
		lessons = append(lessons, programDraftItem{ProgramID: row.ProgramID.String(), ID: row.ID.String(), Title: row.Title, Body: row.Body, Version: row.Version, PublishedVersion: row.PublishedVersion})
	}
	return &programDraftsOutput{CacheControl: noStore, Body: programDraftList{Lessons: lessons}}, nil
}

func (r *router) saveProgramDraft(ctx context.Context, input *saveProgramDraftInput) (*struct{}, error) {
	if err := requireJSON(ctx, input.ContentType); err != nil {
		return nil, err
	}
	target, ok := programTarget(input.Scope, input.ID)
	id, valid := domain.ParseUUID[domain.ProgramLessonID](input.LessonID)
	if !ok || !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	err := r.tutoring.SaveProgramDraft(ctx, tutorActorFrom(ctx), target, tutoring.ProgramDraft{ID: id, Title: input.Body.Title, Body: input.Body.Body, Version: input.Body.Version})
	if err != nil {
		return nil, r.programError(ctx, err)
	}
	return &struct{}{}, nil
}

func (r *router) programError(ctx context.Context, err error) error {
	if errors.Is(err, tutoring.ErrProgramNotFound) {
		return NewError(ctx, domain.ErrorNotFound)
	}
	if errors.Is(err, tutoring.ErrConflict) {
		return NewError(ctx, domain.ErrorConflict)
	}
	return r.tutoringError(ctx, "program.failed", err)
}

type publishProgramInput struct {
	Scope       string `path:"scope" enum:"students,groups"`
	ID          string `path:"id"`
	LessonID    string `path:"lesson_id"`
	ContentType string `header:"Content-Type"`
	Body        struct {
		Version int64 `json:"version" minimum:"1"`
	}
}

func (r *router) publishProgram(ctx context.Context, input *publishProgramInput) (*struct{}, error) {
	if err := requireJSON(ctx, input.ContentType); err != nil {
		return nil, err
	}
	target, ok := programTarget(input.Scope, input.ID)
	lesson, valid := domain.ParseUUID[domain.ProgramLessonID](input.LessonID)
	if !ok || !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	if err := r.tutoring.PublishProgram(ctx, tutorActorFrom(ctx), target, lesson, input.Body.Version); err != nil {
		return nil, r.programError(ctx, err)
	}
	return &struct{}{}, nil
}

type studentProgramInput struct {
	RelationshipID string `query:"relationship_id" required:"true" format:"uuid"`
}
type publishedLessonItem struct {
	ID        string `json:"id" format:"uuid"`
	ProgramID string `json:"program_id" format:"uuid"`
	GroupName string `json:"group_name"`
	Title     string `json:"title"`
	Body      string `json:"body"`
}
type studentProgramOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         struct {
		Lessons []publishedLessonItem `json:"lessons" nullable:"false"`
	}
}

func (r *router) myProgram(ctx context.Context, input *studentProgramInput) (*studentProgramOutput, error) {
	id, ok := domain.ParseUUID[domain.RelationshipID](input.RelationshipID)
	if !ok {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	rows, err := r.tutoring.PublishedLessons(ctx, principalFrom(ctx).UserID, id)
	if err != nil {
		return nil, r.programError(ctx, err)
	}
	out := &studentProgramOutput{CacheControl: noStore}
	out.Body.Lessons = make([]publishedLessonItem, 0, len(rows))
	for _, row := range rows {
		out.Body.Lessons = append(out.Body.Lessons, publishedLessonItem{ID: row.LessonID.String(), ProgramID: row.ProgramID.String(), GroupName: row.GroupName, Title: row.Title, Body: row.Body})
	}
	return out, nil
}

type studentProgramSummary struct {
	ProgramID      string `json:"program_id" format:"uuid"`
	RelationshipID string `json:"relationship_id" format:"uuid"`
	TutorName      string `json:"tutor_name"`
	GroupName      string `json:"group_name"`
}
type studentProgramsOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         struct {
		Programs []studentProgramSummary `json:"programs" nullable:"false"`
	}
}

func (r *router) myPrograms(ctx context.Context, _ *struct{}) (*studentProgramsOutput, error) {
	rows, err := r.tutoring.StudentPrograms(ctx, principalFrom(ctx).UserID)
	if err != nil {
		return nil, r.programError(ctx, err)
	}
	out := &studentProgramsOutput{CacheControl: noStore}
	out.Body.Programs = make([]studentProgramSummary, 0, len(rows))
	for _, row := range rows {
		out.Body.Programs = append(out.Body.Programs, studentProgramSummary{ProgramID: row.ProgramID.String(), RelationshipID: row.RelationshipID.String(), TutorName: row.TutorName, GroupName: row.GroupName})
	}
	return out, nil
}
