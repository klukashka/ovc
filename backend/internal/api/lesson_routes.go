package api

import (
	"context"
	"errors"
	"math"
	"net/http"
	"strconv"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/services/schedule"
)

const (
	lessonsPath  = "/api/v1/lessons"
	calendarPath = "/api/v1/calendar"
)

type calendarInput struct {
	From  string `query:"from" required:"true" format:"date-time"`
	To    string `query:"to" required:"true" format:"date-time"`
	Tutor string `query:"tutor" format:"uuid"`
}

type calendarOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         schemas.Calendar
}

type createLessonsInput struct {
	ContentType    string `header:"Content-Type"`
	IdempotencyKey string `header:"Idempotency-Key" maxLength:"200" pattern:"^[!-~]+$"`
	Body           schemas.NewLesson
}

type createdLessonsOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         schemas.CreatedLessons
}

type lessonInput struct {
	ID string `path:"id"`
}

type editLessonInput struct {
	ID          string `path:"id"`
	ContentType string `header:"Content-Type"`
	Body        schemas.LessonPatch
}

type cancelLessonInput struct {
	ID          string `path:"id"`
	ContentType string `header:"Content-Type"`
	Body        schemas.LessonCancellation
}

type lessonMaterialsInput struct {
	ID          string `path:"id"`
	ContentType string `header:"Content-Type"`
	Body        schemas.LessonMaterialsUpdate
}

type lessonOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         schemas.LessonDetail
}

type lessonPageOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         schemas.LessonView
}

func (r *router) registerSchedule() {
	calendar := operation("calendar-get", http.MethodGet, calendarPath)
	calendar.Errors = errorsOf(http.StatusUnauthorized, http.StatusNotFound)
	register(r, calendar, AudienceUnverifiedOK, r.calendar)

	preview := operation("lessons-preview", http.MethodPost, lessonsPath+"/preview")
	preview.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound)
	register(r, preview, AudienceTutor, r.previewLessons)

	create := operation("lessons-create", http.MethodPost, lessonsPath)
	create.DefaultStatus = http.StatusCreated
	create.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusTooManyRequests)
	register(r, create, AudienceTutor, r.createLessons)

	get := operation("lessons-get", http.MethodGet, lessonsPath+"/{id}")
	get.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound)
	register(r, get, AudienceUnverifiedTutorOK, r.lesson)

	note := operation("lessons-private-note", http.MethodPut, lessonsPath+"/{id}/private-note")
	note.DefaultStatus = http.StatusNoContent
	note.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusTooManyRequests)
	register(r, note, AudienceTutor, r.saveLessonPrivateNote)

	edit := operation("lessons-update", http.MethodPatch, lessonsPath+"/{id}")
	edit.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusTooManyRequests)
	register(r, edit, AudienceTutor, r.editLesson)

	cancel := operation("lessons-cancel", http.MethodPost, lessonsPath+"/{id}/cancel")
	cancel.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusTooManyRequests)
	register(r, cancel, AudienceTutor, r.cancelLesson)

	materials := operation("lessons-materials-update", http.MethodPost, lessonsPath+"/{id}/materials")
	materials.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusTooManyRequests)
	register(r, materials, AudienceTutor, r.setLessonMaterials)

	r.registerMeetings()
}

var errQueryUnparsed = errors.New("a calendar bound passed the schema but is not an RFC 3339 instant")

func (r *router) calendar(ctx context.Context, input *calendarInput) (*calendarOutput, error) {
	from, fromErr := time.Parse(time.RFC3339, input.From)
	to, toErr := time.Parse(time.RFC3339, input.To)
	if fromErr != nil || toErr != nil {
		return nil, r.internal(ctx, "calendar.get.failed", errors.Join(errQueryUnparsed, fromErr, toErr))
	}
	query := schedule.CalendarQuery{From: from.UTC(), To: to.UTC()}
	if input.Tutor != "" {
		id, valid := domain.ParseUUID[domain.RelationshipID](input.Tutor)
		if !valid {
			return nil, NewError(ctx, domain.ErrorNotFound)
		}
		query.Tutor = &id
	}
	principal := principalFrom(ctx)
	calendar, err := r.schedule.Calendar(ctx, principal.UserID, principal.Role, query)
	if err != nil {
		return nil, r.scheduleError(ctx, "calendar.get.failed", err)
	}
	body := schemas.Calendar{Items: calendarItemsBody(calendar.Items), Truncated: calendar.Truncated}
	return &calendarOutput{CacheControl: noStore, Body: body}, nil
}

func calendarItemBody(item schedule.CalendarItem) schemas.CalendarItem {
	return schemas.CalendarItem{
		ID: item.ID.String(), Title: item.Title, StartsAt: item.StartsAt, EndsAt: item.EndsAt(), Status: item.Status, TookPlace: item.TookPlace, Timezone: item.Timezone, Moved: item.Moved,
		Audience: schemas.CalendarAudience{Kind: item.Audience.Kind, Label: item.Audience.Label, LabelKind: item.Audience.LabelKind, Colour: item.Audience.Colour},
		Tutor:    tutorLabelBody(item.Tutor),
	}
}

func calendarItemsBody(items []schedule.CalendarItem) []schemas.CalendarItem {
	body := make([]schemas.CalendarItem, 0, len(items))
	for _, item := range items {
		body = append(body, calendarItemBody(item))
	}
	return body
}

var errAudienceUnparsed = errors.New("an audience identifier passed the schema but is not a UUID")

func (r *router) createLessons(ctx context.Context, input *createLessonsInput) (*createdLessonsOutput, error) {
	if err := requireJSON(ctx, input.ContentType); err != nil {
		return nil, err
	}
	request := schedule.NewLesson{
		Title: input.Body.Title, Description: input.Body.Description, Date: input.Body.Date, Start: input.Body.Start,
		DurationMinutes: input.Body.DurationMinutes, OpenEnded: input.Body.OpenEnded, IntervalWeeks: input.Body.IntervalWeeks, Weekdays: input.Body.Weekdays, EndDate: input.Body.EndDate, Count: input.Body.Count,
		AllowOverlap: input.Body.AllowOverlap,
	}
	materials, err := materialIDs(input.Body.MaterialIDs)
	if err != nil {
		return nil, r.internal(ctx, "lessons.create.failed", err)
	}
	request.MaterialIDs = materials
	if input.Body.RelationshipID != nil {
		id, valid := domain.ParseUUID[domain.RelationshipID](*input.Body.RelationshipID)
		if !valid {
			return nil, r.internal(ctx, "lessons.create.failed", errAudienceUnparsed)
		}
		request.RelationshipID = &id
	}
	if input.Body.GroupID != nil {
		id, valid := domain.ParseUUID[domain.GroupID](*input.Body.GroupID)
		if !valid {
			return nil, r.internal(ctx, "lessons.create.failed", errAudienceUnparsed)
		}
		request.GroupID = &id
	}
	if input.IdempotencyKey != "" {
		request.CreateKey = &input.IdempotencyKey
	}
	created, err := r.schedule.CreateLessons(ctx, tutorActorFrom(ctx), request)
	if err != nil {
		return nil, r.scheduleError(ctx, "lessons.create.failed", err)
	}
	return &createdLessonsOutput{CacheControl: noStore, Body: createdBody(created)}, nil
}

func (r *router) lesson(ctx context.Context, input *lessonInput) (*lessonPageOutput, error) {
	id, valid := domain.ParseUUID[domain.LessonID](input.ID)
	if !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	principal := principalFrom(ctx)
	page, err := r.schedule.LessonWithWork(ctx, principal.UserID, principal.Role, id)
	if err != nil {
		return nil, r.scheduleError(ctx, "lessons.get.failed", err)
	}
	return &lessonPageOutput{CacheControl: noStore, Body: schemas.LessonView{LessonDetail: lessonBody(page.Lesson), Issues: linkedIssuesBody(page.Issues)}}, nil
}

func linkedIssuesBody(issues []schedule.LinkedIssue) []schemas.LessonIssue {
	body := make([]schemas.LessonIssue, 0, len(issues))
	for _, issue := range issues {
		item := schemas.LessonIssue{Title: issue.Title, DeadlineAt: utc(issue.DeadlineAt)}
		if issue.Tutor != nil {
			id := issue.Tutor.IssueID.String()
			students, submitted := issue.Tutor.Students, issue.Tutor.Submitted
			item.IssueID, item.Students, item.Submitted = &id, &students, &submitted
		}
		if issue.Student != nil {
			id := issue.Student.SubmissionID.String()
			status, late := issue.Student.Status, issue.Student.Late
			item.SubmissionID, item.Status, item.Late = &id, &status, &late
		}
		body = append(body, item)
	}
	return body
}

type lessonPrivateNoteInput struct {
	ID          string `path:"id"`
	ContentType string `header:"Content-Type"`
	Body        schemas.LessonPrivateNote
}

type lessonPrivateNoteOutput struct {
	CacheControl string `header:"Cache-Control"`
}

func (r *router) saveLessonPrivateNote(ctx context.Context, input *lessonPrivateNoteInput) (*lessonPrivateNoteOutput, error) {
	if err := requireJSON(ctx, input.ContentType); err != nil {
		return nil, err
	}
	id, valid := domain.ParseUUID[domain.LessonID](input.ID)
	if !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	if err := r.schedule.SavePrivateNote(ctx, tutorActorFrom(ctx), id, input.Body.Note); err != nil {
		return nil, r.scheduleError(ctx, "lessons.private_note.failed", err)
	}
	return &lessonPrivateNoteOutput{CacheControl: noStore}, nil
}

func (r *router) editLesson(ctx context.Context, input *editLessonInput) (*createdLessonsOutput, error) {
	if err := requireJSON(ctx, input.ContentType); err != nil {
		return nil, err
	}
	id, valid := domain.ParseUUID[domain.LessonID](input.ID)
	if !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	edit := schedule.LessonEdit{
		AllUpcoming: input.Body.AllUpcoming,
		Scope:       input.Body.Scope, Version: input.Body.Version, Date: input.Body.Date, Start: input.Body.Start,
		DurationMinutes: input.Body.DurationMinutes, Title: input.Body.Title, DescriptionSet: input.Body.Description.Set,
		Description:  input.Body.Description.Value,
		AllowOverlap: input.Body.AllowOverlap,
	}
	materials, err := materialIDs(input.Body.MaterialIDs)
	if err != nil {
		return nil, r.internal(ctx, "lessons.update.failed", err)
	}
	edit.MaterialIDs = materials
	changed, err := r.schedule.EditLesson(ctx, tutorActorFrom(ctx), id, edit)
	if err != nil {
		return nil, r.scheduleError(ctx, "lessons.update.failed", err)
	}
	return &createdLessonsOutput{CacheControl: noStore, Body: createdBody(changed)}, nil
}

func (r *router) cancelLesson(ctx context.Context, input *cancelLessonInput) (*createdLessonsOutput, error) {
	if err := requireJSON(ctx, input.ContentType); err != nil {
		return nil, err
	}
	id, valid := domain.ParseUUID[domain.LessonID](input.ID)
	if !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	cancellation := schedule.LessonCancellation{Scope: input.Body.Scope, Version: input.Body.Version}
	cancelled, err := r.schedule.CancelLesson(ctx, tutorActorFrom(ctx), id, cancellation)
	if err != nil {
		return nil, r.scheduleError(ctx, "lessons.cancel.failed", err)
	}
	return &createdLessonsOutput{CacheControl: noStore, Body: createdBody(cancelled)}, nil
}

var errMaterialUnparsed = errors.New("a material identifier passed the schema but is not a UUID")

func materialIDs(texts []string) ([]domain.MaterialID, error) {
	if texts == nil {
		return nil, nil
	}
	ids := make([]domain.MaterialID, 0, len(texts))
	for _, text := range texts {
		id, valid := domain.ParseUUID[domain.MaterialID](text)
		if !valid {
			return nil, errMaterialUnparsed
		}
		ids = append(ids, id)
	}
	return ids, nil
}

func (r *router) setLessonMaterials(ctx context.Context, input *lessonMaterialsInput) (*lessonOutput, error) {
	if err := requireJSON(ctx, input.ContentType); err != nil {
		return nil, err
	}
	id, valid := domain.ParseUUID[domain.LessonID](input.ID)
	if !valid {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	materials, err := materialIDs(input.Body.MaterialIDs)
	if err != nil {
		return nil, r.internal(ctx, "lessons.materials.failed", err)
	}
	lesson, err := r.schedule.SetLessonMaterials(ctx, tutorActorFrom(ctx), id, schedule.MaterialsChange{MaterialIDs: materials, Version: input.Body.Version})
	if err != nil {
		return nil, r.scheduleError(ctx, "lessons.materials.failed", err)
	}
	return &lessonOutput{CacheControl: noStore, Body: lessonBody(lesson)}, nil
}

func lessonMaterialsBody(materials []schedule.LessonMaterial) []schemas.LessonMaterial {
	body := make([]schemas.LessonMaterial, 0, len(materials))
	for _, material := range materials {
		item := schemas.LessonMaterial{
			AttachmentID: material.AttachmentID.String(), Title: material.Title, Filename: material.Filename, MediaType: material.MediaType,
			SizeBytes: material.SizeBytes, Width: material.Width, Height: material.Height, URL: material.URL, ExpiresAt: material.ExpiresAt.UTC(),
		}
		if material.MaterialID != nil {
			id := material.MaterialID.String()
			item.MaterialID = &id
		}
		body = append(body, item)
	}
	return body
}

func createdBody(created schedule.Created) schemas.CreatedLessons {
	body := schemas.CreatedLessons{Lessons: make([]schemas.LessonDetail, 0, len(created.Lessons))}
	if created.Series != nil {
		body.Series = seriesBody(*created.Series)
	}
	for _, lesson := range created.Lessons {
		body.Lessons = append(body.Lessons, lessonBody(lesson))
	}
	return body
}

func seriesBody(series schedule.SeriesView) *schemas.LessonSeries {
	body := &schemas.LessonSeries{
		ID: series.ID.String(), IntervalWeeks: series.IntervalWeeks, Weekdays: make([]int, 0, len(series.Weekdays)), Start: series.Start.String(), DurationMinutes: series.DurationMinutes,
		Timezone: series.Timezone, FirstDate: series.First.String(), Count: series.Count,
	}
	for _, day := range series.Weekdays {
		body.Weekdays = append(body.Weekdays, int(day))
	}
	if series.EndDate != nil {
		end := series.EndDate.String()
		body.EndDate = &end
	}
	return body
}

func tutorLabelBody(label *schedule.TutorLabel) *schemas.LessonTutor {
	if label == nil {
		return nil
	}
	return &schemas.LessonTutor{Name: label.Name, Colour: label.Colour}
}

func lessonBody(lesson schedule.Lesson) schemas.LessonDetail {
	audience := schemas.LessonAudience{
		Kind: lesson.Audience.Kind, Label: lesson.Audience.Label, LabelKind: lesson.Audience.LabelKind, Colour: lesson.Audience.Colour,
	}
	if lesson.Audience.RelationshipID != nil {
		relationship := lesson.Audience.RelationshipID.String()
		audience.RelationshipID = &relationship
	}
	if lesson.Audience.GroupID != nil {
		group := lesson.Audience.GroupID.String()
		audience.GroupID = &group
	}
	if lesson.Audience.Members != nil {
		audience.Members = make([]schemas.LessonMember, 0, len(lesson.Audience.Members))
		for _, member := range lesson.Audience.Members {
			audience.Members = append(audience.Members, schemas.LessonMember{Label: member.Label, LabelKind: member.LabelKind})
		}
	}
	body := schemas.LessonDetail{
		PrivateNote: lesson.PrivateNote,
		ID:          lesson.ID.String(), Title: lesson.Title, Description: lesson.Description, StartsAt: lesson.StartsAt, EndsAt: lesson.EndsAt(),
		DurationMinutes: lesson.DurationMinutes, Status: lesson.Status, TookPlace: lesson.TookPlace, Timezone: lesson.Timezone, Version: lesson.Version,
		CancelledAt: utc(lesson.CancelledAt), OtherTimezone: lesson.OtherTimezone, Audience: audience, Tutor: tutorLabelBody(lesson.Tutor),
		ChannelID: optionalChannel(lesson.ChannelID), RoomOpen: lesson.RoomOpen, EmbedAllowed: lesson.EmbedAllowed,
		Materials: lessonMaterialsBody(lesson.Materials),
	}
	if lesson.SeriesID != nil {
		series := lesson.SeriesID.String()
		body.SeriesID = &series
	}
	if lesson.OccurrenceDate != nil {
		occurrence := lesson.OccurrenceDate.String()
		body.OccurrenceDate = &occurrence
	}
	if lesson.Series != nil {
		body.Series = seriesBody(*lesson.Series)
	}
	return body
}

func (r *router) scheduleError(ctx context.Context, event string, err error) error {
	var invalid *schedule.ValidationError
	var throttled *schedule.ThrottledError
	var overlap *schedule.OverlapError
	switch {
	case errors.Is(err, schedule.ErrNotFound):
		return NewError(ctx, domain.ErrorNotFound)
	case errors.Is(err, schedule.ErrUnauthenticated):
		return NewError(ctx, domain.ErrorUnauthenticated)
	case errors.Is(err, schedule.ErrAudienceNotActive):
		return NewError(ctx, domain.ErrorAudienceNotActive)
	case errors.Is(err, schedule.ErrConflict), errors.Is(err, schedule.ErrStale):
		return NewError(ctx, domain.ErrorConflict)
	case errors.Is(err, schedule.ErrNotEditable):
		return NewError(ctx, domain.ErrorNotEditable)
	case errors.Is(err, schedule.ErrLessonInPast):
		return NewError(ctx, domain.ErrorLessonInPast)
	case errors.As(err, &overlap):
		refusal := NewError(ctx, domain.ErrorLessonOverlap)
		lessons := make([]schemas.OverlappingLesson, 0, len(overlap.Lessons))
		for _, conflict := range overlap.Lessons {
			lessons = append(lessons, schemas.OverlappingLesson{Title: conflict.Title, StartsAt: conflict.StartsAt, EndsAt: conflict.EndsAt})
		}
		more := overlap.More
		refusal.Body.Details = &schemas.ErrorDetails{Lessons: lessons, More: &more}
		return refusal
	case errors.As(err, &invalid):
		fields := make([]schemas.FieldError, 0, len(invalid.Fields))
		for _, field := range invalid.Fields {
			fields = append(fields, schemas.FieldError{Path: field.Path, Code: string(field.Code)})
		}
		return &Error{status: http.StatusUnprocessableEntity, ErrorEnvelope: schemas.NewErrorEnvelope(domain.ErrorValidationFailed, core.RequestID(ctx), fields)}
	case errors.As(err, &throttled):
		seconds := int64(math.Ceil(throttled.RetryAfter.Seconds()))
		return NewError(ctx, domain.ErrorRateLimited).withHeader("Retry-After", strconv.FormatInt(max(seconds, 1), 10))
	case errors.Is(err, context.Canceled), errors.Is(err, context.DeadlineExceeded):
		return NewError(ctx, domain.ErrorServiceUnavailable)
	}
	return r.internal(ctx, event, err)
}

type previewLessonsInput struct {
	ContentType string `header:"Content-Type"`
	Body        schemas.LessonPreview
}
type previewLessonsOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         schemas.LessonPreviewDates
}

func (r *router) previewLessons(ctx context.Context, input *previewLessonsInput) (*previewLessonsOutput, error) {
	if err := requireJSON(ctx, input.ContentType); err != nil {
		return nil, err
	}
	body := input.Body
	dates, err := r.schedule.PreviewLessons(ctx, tutorActorFrom(ctx), schedule.NewLesson{Date: body.Date, Start: body.Start, Weekdays: body.Weekdays, IntervalWeeks: body.IntervalWeeks, EndDate: body.EndDate, OpenEnded: body.OpenEnded})
	if err != nil {
		return nil, r.scheduleError(ctx, "lessons.preview.failed", err)
	}
	result := make([]string, 0, len(dates))
	for _, date := range dates {
		result = append(result, date.String())
	}
	return &previewLessonsOutput{CacheControl: noStore, Body: schemas.LessonPreviewDates{Dates: result}}, nil
}
