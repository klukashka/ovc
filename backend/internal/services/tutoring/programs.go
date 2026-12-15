package tutoring

import (
	"context"
	"errors"
	"log/slog"
	"strings"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

var ErrProgramNotFound = errors.New("program not found")

type ProgramTarget = repositories.ProgramTarget
type ProgramDraft = repositories.ProgramDraft

func checkProgramTarget(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, target ProgramTarget) error {
	if target.Relationship != nil && target.Group == nil {
		card, err := repos.Relationships.ForTutor(ctx, tutor, *target.Relationship)
		if err != nil {
			return err
		}
		if card.State != domain.RelationshipActive {
			return repositories.ErrNotFound
		}
		return nil
	}
	if target.Group == nil || target.Relationship != nil {
		return repositories.ErrNotFound
	}
	group, err := repos.Groups.ForTutor(ctx, tutor, *target.Group)
	if err != nil {
		return err
	}
	if group.ArchivedAt != nil {
		return repositories.ErrNotFound
	}
	return nil
}

func (s *Service) ProgramDrafts(ctx context.Context, tutor domain.UserID, target ProgramTarget) ([]ProgramDraft, error) {
	var rows []ProgramDraft
	err := s.deps.Store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		if err := checkProgramTarget(ctx, repos, tutor, target); err != nil {
			return err
		}
		p, err := repos.Programs.Find(ctx, tutor, target)
		if errors.Is(err, repositories.ErrNotFound) {
			return nil
		}
		if err != nil {
			return err
		}
		rows, err = repos.Programs.Drafts(ctx, p)
		return err
	})
	if errors.Is(err, repositories.ErrNotFound) {
		return nil, ErrProgramNotFound
	}
	return rows, err
}

func (s *Service) SaveProgramDraft(ctx context.Context, actor domain.TutorActor, target ProgramTarget, draft ProgramDraft) error {
	draft.Title = strings.TrimSpace(draft.Title)
	if draft.Title == "" {
		return &ValidationError{Fields: []FieldProblem{{Path: "body.title", Code: domain.FieldRequired}}}
	}
	err := s.deps.Store.WithTx(ctx, func(repos repositories.Repositories) error {
		if err := s.lockActingTutor(ctx, repos, actor); err != nil {
			return err
		}
		if err := checkProgramTarget(ctx, repos, actor.UserID, target); err != nil {
			return err
		}
		p, err := repos.Programs.Find(ctx, actor.UserID, target)
		if errors.Is(err, repositories.ErrNotFound) && draft.Version == 0 {
			id, idErr := core.NewID[domain.ProgramID](s.deps.Random)
			if idErr != nil {
				return idErr
			}
			p, err = repos.Programs.Create(ctx, actor.UserID, target, id)
		}
		if err != nil {
			return err
		}
		saved, err := repos.Programs.SaveDraft(ctx, p, draft)
		if err != nil {
			return err
		}
		if !saved {
			same, err := repos.Programs.Matches(ctx, p, draft)
			if err != nil {
				return err
			}
			if same {
				return nil
			}
			return ErrConflict
		}
		return nil
	})
	if errors.Is(err, repositories.ErrNotFound) {
		return ErrProgramNotFound
	}
	if err == nil {
		s.deps.Logger.LogAttrs(ctx, slog.LevelInfo, "program.draft.saved", slog.String("tutor_id", actor.UserID.String()), slog.String("lesson_id", draft.ID.String()))
	}
	return err
}

func (s *Service) StudentPrograms(ctx context.Context, student domain.UserID) ([]repositories.StudentProgram, error) {
	return s.deps.Store.Repositories().Programs.ListForStudent(ctx, student)
}

type PublishedLesson = repositories.PublishedLesson

func (s *Service) PublishedLessons(ctx context.Context, student domain.UserID, relationship domain.RelationshipID) ([]PublishedLesson, error) {
	var lessons []PublishedLesson
	err := s.deps.Store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		var err error
		lessons, err = repos.Programs.Published(ctx, student, relationship)
		return err
	})
	return lessons, err
}

func (s *Service) PublishProgram(ctx context.Context, actor domain.TutorActor, target ProgramTarget, lesson domain.ProgramLessonID, version int64) error {
	err := s.deps.Store.WithTx(ctx, func(repos repositories.Repositories) error {
		if err := s.lockActingTutor(ctx, repos, actor); err != nil {
			return err
		}
		if err := checkProgramTarget(ctx, repos, actor.UserID, target); err != nil {
			return err
		}
		p, err := repos.Programs.Find(ctx, actor.UserID, target)
		if err != nil {
			return err
		}
		now, err := s.deps.Clock.InstantWithin(ctx, repos.TestClock)
		if err != nil {
			return err
		}
		ok, err := repos.Programs.Publish(ctx, p, lesson, version, now)
		if err != nil {
			return err
		}
		if !ok {
			return ErrConflict
		}
		return nil
	})
	if errors.Is(err, repositories.ErrNotFound) {
		return ErrProgramNotFound
	}
	return err
}

func (s *Service) ProgramExportPageIn(ctx context.Context, repos repositories.Repositories, viewer domain.UserID, role domain.Role, after repositories.ProgramExportCursor, limit int32) ([]repositories.ProgramExportLesson, error) {
	return repos.Programs.ExportLessons(ctx, viewer, role, after, limit)
}
