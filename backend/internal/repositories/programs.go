package repositories

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type Programs struct{ queries *dbgen.Queries }

type ProgramTarget struct {
	Relationship *domain.RelationshipID
	Group        *domain.GroupID
}

type ProgramDraft = dbgen.TutorProgramLessonsRow
type Program = dbgen.Program

func (r Programs) Find(ctx context.Context, tutor domain.UserID, target ProgramTarget) (Program, error) {
	row, err := r.queries.FindTutorProgram(ctx, dbgen.FindTutorProgramParams{
		TutorID: tutor, RelationshipID: optionalUUID(target.Relationship), GroupID: optionalUUID(target.Group),
	})
	return one(row, err, "find program")
}

func (r Programs) Create(ctx context.Context, tutor domain.UserID, target ProgramTarget, id domain.ProgramID) (Program, error) {
	row, err := r.queries.CreateTutorProgram(ctx, dbgen.CreateTutorProgramParams{ID: id, TutorID: tutor, RelationshipID: target.Relationship, GroupID: target.Group})
	return one(row, err, "create program")
}

func (r Programs) Drafts(ctx context.Context, p Program) ([]ProgramDraft, error) {
	rows, err := r.queries.TutorProgramLessons(ctx, dbgen.TutorProgramLessonsParams{ProgramID: p.ID, TutorID: p.TutorID})
	return one(rows, err, "list program drafts")
}

func (r Programs) SaveDraft(ctx context.Context, p Program, draft ProgramDraft) (bool, error) {
	if draft.Version == 0 {
		_, err := r.queries.InsertProgramDraft(ctx, dbgen.InsertProgramDraftParams{ProgramID: p.ID, TutorID: p.TutorID, ID: draft.ID, Title: draft.Title, Body: draft.Body})
		if errors.Is(err, pgx.ErrNoRows) {
			return false, nil
		}
		return err == nil, done(err, "insert program draft")
	}
	rows, err := r.queries.UpdateProgramDraft(ctx, dbgen.UpdateProgramDraftParams{ProgramID: p.ID, TutorID: p.TutorID, ID: draft.ID, Title: draft.Title, Body: draft.Body, Version: draft.Version})
	return applied(rows, err, "update program draft")
}

func (r Programs) Matches(ctx context.Context, p Program, draft ProgramDraft) (bool, error) {
	same, err := r.queries.ProgramDraftMatches(ctx, dbgen.ProgramDraftMatchesParams{ProgramID: p.ID, TutorID: p.TutorID, ID: draft.ID, Version: draft.Version + 1, Title: draft.Title, Body: draft.Body})
	return one(same, err, "check saved program draft")
}

type StudentProgram = dbgen.StudentProgramsRow

func (r Programs) ListForStudent(ctx context.Context, student domain.UserID) ([]StudentProgram, error) {
	rows, err := r.queries.StudentPrograms(ctx, student)
	return one(rows, err, "list published programs")
}

type PublishedLesson = dbgen.ReadStudentProgramRow

func (r Programs) Published(ctx context.Context, student domain.UserID, relationship domain.RelationshipID) ([]PublishedLesson, error) {
	rows, err := r.queries.ReadStudentProgram(ctx, dbgen.ReadStudentProgramParams{StudentID: student, RelationshipID: relationship})
	return one(rows, err, "read published program")
}

func (r Programs) Publish(ctx context.Context, p Program, lesson domain.ProgramLessonID, version int64, now time.Time) (bool, error) {
	existing, err := r.queries.HasProgramPublication(ctx, dbgen.HasProgramPublicationParams{ProgramID: p.ID, LessonID: lesson})
	if err != nil {
		return false, done(err, "read publication state")
	}
	rows, err := r.queries.PublishProgramDraft(ctx, dbgen.PublishProgramDraftParams{ProgramID: p.ID, TutorID: p.TutorID, LessonID: lesson, Version: version, PublishedAt: now})
	if err != nil || rows == 0 {
		return applied(rows, err, "publish program revision")
	}
	if !existing {
		err = r.queries.AddCurrentProgramReaders(ctx, dbgen.AddCurrentProgramReadersParams{ProgramID: p.ID, TutorID: p.TutorID, LessonID: lesson})
		if err != nil {
			return false, done(err, "grant program access")
		}
	}
	readers, err := r.queries.CountCurrentProgramReaders(ctx, dbgen.CountCurrentProgramReadersParams{ProgramID: p.ID, LessonID: lesson})
	if err != nil || readers == 0 {
		return false, done(err, "count active program readers")
	}
	if err := r.releaseMaterials(ctx, p, lesson); err != nil {
		return false, err
	}
	return r.ReleaseHomework(ctx, p, lesson)
}
