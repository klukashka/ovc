package repositories

import (
	"context"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type ProgramExportCursor struct {
	Program domain.ProgramID
	Lesson  domain.ProgramLessonID
}

type ProgramExportLesson struct {
	Cursor           ProgramExportCursor
	Tutor            domain.UserID
	Title            string
	Body             string
	Position         int32
	Version          int64
	PublishedVersion int64
	Materials        []ProgramMaterial
}

func (r Programs) ExportLessons(ctx context.Context, viewer domain.UserID, role domain.Role, after ProgramExportCursor, limit int32) ([]ProgramExportLesson, error) {
	var page []ProgramExportLesson
	switch role {
	case domain.RoleStudent:
		rows, err := r.queries.StudentExportProgramLessons(ctx, dbgen.StudentExportProgramLessonsParams{StudentID: viewer, AfterProgram: optionalUUID(&after.Program), AfterLesson: optionalUUID(&after.Lesson), PageSize: limit})
		if err != nil {
			return nil, done(err, "read student program export page")
		}
		for _, row := range rows {
			page = append(page, ProgramExportLesson{Cursor: ProgramExportCursor{row.ProgramID, row.LessonID}, Tutor: row.TutorID, Title: row.Title, Body: row.Body, Position: row.Position})
		}
	case domain.RoleTutor:
		rows, err := r.queries.TutorExportProgramLessons(ctx, dbgen.TutorExportProgramLessonsParams{TutorID: viewer, AfterProgram: optionalUUID(&after.Program), AfterLesson: optionalUUID(&after.Lesson), PageSize: limit})
		if err != nil {
			return nil, done(err, "read tutor program export page")
		}
		for _, row := range rows {
			page = append(page, ProgramExportLesson{Cursor: ProgramExportCursor{row.ProgramID, row.LessonID}, Tutor: viewer, Title: row.Title, Body: row.Body, Position: row.Position, Version: row.Version, PublishedVersion: row.PublishedVersion})
		}
	default:
		return nil, ErrNotFound
	}
	for i := range page {
		item := &page[i]
		materials, err := r.Materials(ctx, viewer, item.Cursor.Program, item.Cursor.Lesson)
		if err != nil {
			return nil, err
		}
		item.Materials = materials
	}
	return page, nil
}
