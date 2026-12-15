package api

import (
	"context"
	"net/http"
	"ovc/backend/internal/domain"
)

func (r *router) registerProgramHomework(path string) {
	const readersPath = "/api/v1/program-group-readers"
	optionsRead := operation("program-new-readers", http.MethodGet, readersPath)
	optionsRead.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound)
	register(r, optionsRead, AudienceTutor, r.newProgramReaders)
	grant := operation("program-add-reader", http.MethodPost, readersPath)
	grant.DefaultStatus = http.StatusNoContent
	grant.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict)
	register(r, grant, AudienceTutor, r.addProgramReader)
	path += "/{lesson_id}/homework"
	options := operation("program-homework-choices", http.MethodGet, path)
	options.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound)
	register(r, options, AudienceTutor, r.programHomeworkChoices)
	save := operation("program-homework-set", http.MethodPut, path)
	save.DefaultStatus = http.StatusNoContent
	save.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict)
	register(r, save, AudienceTutor, r.setProgramHomework)
	read := operation("my-program-homework", http.MethodGet, "/api/v1/my/program-homework")
	read.Errors = options.Errors
	register(r, read, AudienceStudent, r.myProgramHomework)
}

type programChoicesInput struct {
	AttachedOnly bool   `query:"attached_only"`
	Scope        string `path:"scope" enum:"students,groups"`
	ID           string `path:"id"`
	LessonID     string `path:"lesson_id"`
	After        string `query:"after" format:"uuid"`
}
type programChoice struct {
	ID       string `json:"id" format:"uuid"`
	Title    string `json:"title"`
	Attached bool   `json:"attached"`
}
type programChoicesOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         struct {
		Items []programChoice `json:"items" nullable:"false"`
		Next  string          `json:"next,omitempty"`
	}
}

func optionalProgramParam[T ~[16]byte](raw string) (*T, bool) {
	if raw == "" {
		return nil, true
	}
	id, ok := domain.ParseUUID[T](raw)
	return &id, ok
}
func (r *router) programHomeworkChoices(ctx context.Context, in *programChoicesInput) (*programChoicesOutput, error) {
	target, ok := programTarget(in.Scope, in.ID)
	lesson, valid := domain.ParseUUID[domain.ProgramLessonID](in.LessonID)
	after, validAfter := optionalProgramParam[domain.IssueID](in.After)
	if !ok || !valid || !validAfter {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	rows, err := r.tutoring.HomeworkChoices(ctx, principalFrom(ctx).UserID, target, lesson, after, in.AttachedOnly)
	if err != nil {
		return nil, r.programError(ctx, err)
	}
	out := &programChoicesOutput{CacheControl: noStore}
	if len(rows) > 50 {
		rows = rows[:50]
		out.Body.Next = rows[49].ID.String()
	}
	out.Body.Items = make([]programChoice, 0, len(rows))
	for _, row := range rows {
		out.Body.Items = append(out.Body.Items, programChoice{ID: row.ID.String(), Title: row.Title, Attached: row.Attached})
	}
	return out, nil
}

type setProgramHomeworkInput struct {
	Scope       string `path:"scope" enum:"students,groups"`
	ID          string `path:"id"`
	LessonID    string `path:"lesson_id"`
	ContentType string `header:"Content-Type"`
	Body        struct {
		IssueID  string `json:"issue_id" format:"uuid"`
		Version  int64  `json:"version" minimum:"1"`
		Attached bool   `json:"attached"`
	}
}

func (r *router) setProgramHomework(ctx context.Context, in *setProgramHomeworkInput) (*struct{}, error) {
	if err := requireJSON(ctx, in.ContentType); err != nil {
		return nil, err
	}
	target, ok := programTarget(in.Scope, in.ID)
	lesson, valid := domain.ParseUUID[domain.ProgramLessonID](in.LessonID)
	issue, validIssue := domain.ParseUUID[domain.IssueID](in.Body.IssueID)
	if !ok || !valid || !validIssue {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	if err := r.tutoring.SetProgramHomework(ctx, tutorActorFrom(ctx), target, lesson, issue, in.Body.Version, in.Body.Attached); err != nil {
		return nil, r.programError(ctx, err)
	}
	return &struct{}{}, nil
}

type myProgramHomeworkInput struct {
	Program    string `query:"program" format:"uuid"`
	Submission string `query:"submission" format:"uuid"`
}
type studentProgramHomeworkItem struct {
	ProgramID    string `json:"program_id" format:"uuid"`
	LessonID     string `json:"lesson_id" format:"uuid"`
	LessonTitle  string `json:"lesson_title"`
	SubmissionID string `json:"submission_id" format:"uuid"`
	Title        string `json:"title"`
}
type myProgramHomeworkOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         struct {
		Items []studentProgramHomeworkItem `json:"items" nullable:"false"`
	}
}

func (r *router) myProgramHomework(ctx context.Context, in *myProgramHomeworkInput) (*myProgramHomeworkOutput, error) {
	program, ok := optionalProgramParam[domain.ProgramID](in.Program)
	submission, valid := optionalProgramParam[domain.SubmissionID](in.Submission)
	if !ok || !valid || (program == nil) == (submission == nil) {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	rows, err := r.tutoring.StudentProgramHomework(ctx, principalFrom(ctx).UserID, program, submission)
	if err != nil {
		return nil, r.programError(ctx, err)
	}
	out := &myProgramHomeworkOutput{CacheControl: noStore}
	out.Body.Items = make([]studentProgramHomeworkItem, 0, len(rows))
	for _, row := range rows {
		out.Body.Items = append(out.Body.Items, studentProgramHomeworkItem{ProgramID: row.ProgramID.String(), LessonID: row.LessonID.String(), LessonTitle: row.LessonTitle, SubmissionID: row.SubmissionID.String(), Title: row.Title})
	}
	return out, nil
}

type groupProgramReadersInput struct {
	GroupID  string `query:"group" required:"true" format:"uuid"`
	LessonID string `query:"lesson" required:"true" format:"uuid"`
}
type groupReaderChoice struct {
	ID   string `json:"id" format:"uuid"`
	Name string `json:"name"`
}
type groupReadersOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         struct {
		Items []groupReaderChoice `json:"items" nullable:"false"`
	}
}

func (r *router) newProgramReaders(ctx context.Context, in *groupProgramReadersInput) (*groupReadersOutput, error) {
	group, ok := domain.ParseUUID[domain.GroupID](in.GroupID)
	lesson, valid := domain.ParseUUID[domain.ProgramLessonID](in.LessonID)
	if !ok || !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	rows, err := r.tutoring.NewProgramReaders(ctx, principalFrom(ctx).UserID, group, lesson)
	if err != nil {
		return nil, r.programError(ctx, err)
	}
	out := &groupReadersOutput{CacheControl: noStore}
	out.Body.Items = make([]groupReaderChoice, 0, len(rows))
	for _, row := range rows {
		out.Body.Items = append(out.Body.Items, groupReaderChoice{ID: row.ID.String(), Name: row.DisplayName})
	}
	return out, nil
}

type grantGroupReaderInput struct {
	ContentType string `header:"Content-Type"`
	Body        struct {
		GroupID          string `json:"group_id" format:"uuid"`
		LessonID         string `json:"lesson_id" format:"uuid"`
		RelationshipID   string `json:"relationship_id" format:"uuid"`
		PublishedVersion int64  `json:"published_version" minimum:"1"`
	}
}

func (r *router) addProgramReader(ctx context.Context, in *grantGroupReaderInput) (*struct{}, error) {
	if err := requireJSON(ctx, in.ContentType); err != nil {
		return nil, err
	}
	group, ok := domain.ParseUUID[domain.GroupID](in.Body.GroupID)
	lesson, valid := domain.ParseUUID[domain.ProgramLessonID](in.Body.LessonID)
	card, validCard := domain.ParseUUID[domain.RelationshipID](in.Body.RelationshipID)
	if !ok || !valid || !validCard {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	err := r.tutoring.AddProgramReader(ctx, tutorActorFrom(ctx), group, lesson, card, in.Body.PublishedVersion)
	if err != nil {
		return nil, r.programError(ctx, err)
	}
	return &struct{}{}, nil
}
