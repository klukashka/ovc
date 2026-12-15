package export

import (
	"context"
	"strings"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/exportformat"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
)

func (b *contentBuild) programLessons(ctx context.Context, visit func(repositories.ProgramExportLesson) error) error {
	var cursor repositories.ProgramExportCursor
	limit := b.service.deps.Timing.ReadPage
	for {
		var page []repositories.ProgramExportLesson
		err := b.reader.page(ctx, func(repos repositories.Repositories, _ time.Time) ([]domain.UserID, error) {
			var err error
			page, err = b.service.deps.Content.Tutors.ProgramExportPageIn(ctx, repos, b.claim.Export.UserID, b.role, cursor, limit)
			if err != nil {
				return nil, err
			}
			owners := make([]domain.UserID, 0, len(page))
			for _, item := range page {
				owners = append(owners, item.Tutor)
			}
			return owners, nil
		})
		if err != nil {
			return err
		}
		for _, item := range page {
			if err := visit(item); err != nil {
				return err
			}
			cursor = item.Cursor
		}
		if len(page) < int(limit) {
			return nil
		}
	}
}

func (b *contentBuild) inventoryProgram(ctx context.Context) error {
	return b.programLessons(ctx, func(item repositories.ProgramExportLesson) error {
		b.inventory.items++
		for _, m := range item.Materials {
			file := repositories.ServableFile{StorageKey: m.StorageKey, MediaType: m.MediaType, SizeBytes: m.SizeBytes, Filename: m.Filename, Context: domain.ContextLibrary}
			if err := b.inventory.include(m.AttachmentID, reference("program_lesson", item.Cursor.Lesson), "", file); err != nil {
				return err
			}
		}
		return nil
	})
}

func (b *contentBuild) programBody(item repositories.ProgramExportLesson) schemas.StudentExportProgramLesson {
	row := schemas.StudentExportProgramLesson{Program: item.Cursor.Program.String(), ID: item.Cursor.Lesson.String(), Title: item.Title, Body: item.Body, Position: item.Position, Materials: make([]schemas.ProgramExportFile, 0, len(item.Materials))}
	for _, m := range item.Materials {
		path := b.inventory.path(m.AttachmentID, reference("program_lesson", item.Cursor.Lesson))
		row.Materials = append(row.Materials, schemas.ProgramExportFile{ID: m.ID.String(), Title: m.Title, Filename: m.Filename, MediaType: m.MediaType, Size: m.SizeBytes, Path: path})
	}
	return row
}

func (b *contentBuild) dataProgram(ctx context.Context, stream *jsonStream) error {
	if err := stream.startArray("program_lessons"); err != nil {
		return err
	}
	if err := b.programLessons(ctx, func(item repositories.ProgramExportLesson) error {
		row := b.programBody(item)
		if b.role == domain.RoleTutor {
			return writeItem(stream, schemas.TutorExportProgramLesson{Program: row.Program, ID: row.ID, Title: row.Title, Body: row.Body, Position: row.Position, Materials: row.Materials, Version: item.Version, PublishedVersion: item.PublishedVersion})
		}
		return writeItem(stream, row)
	}); err != nil {
		return err
	}
	return stream.raw("]")
}

func (b *contentBuild) writeProgram(ctx context.Context, sheet *exportformat.Sheet) error {
	return b.programLessons(ctx, func(item repositories.ProgramExportLesson) error {
		row := b.programBody(item)
		var names []string
		for _, m := range row.Materials {
			names = append(names, b.fileCell(m.Filename, m.Path))
		}
		if err := b.row(sheet, core.ExportSheetProgram, exportformat.Text(row.Program), exportformat.Text(row.ID), exportformat.Integer(int64(row.Position)), exportformat.Text(row.Title), exportformat.Text(row.Body), exportformat.Text(strings.Join(names, "\n"))); err != nil {
			return err
		}
		return b.advance(1)
	})
}
