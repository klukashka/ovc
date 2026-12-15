package tutoring

import (
	"context"
	"errors"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

func programOf(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, target ProgramTarget) (repositories.Program, error) {
	if err := checkProgramTarget(ctx, repos, tutor, target); err != nil {
		return repositories.Program{}, err
	}
	return repos.Programs.Find(ctx, tutor, target)
}
func programAccessError(err error) error {
	if errors.Is(err, repositories.ErrNotFound) {
		return ErrProgramNotFound
	}
	return err
}
func (s *Service) HomeworkChoices(ctx context.Context, tutor domain.UserID, target ProgramTarget, lesson domain.ProgramLessonID, after *domain.IssueID, attachedOnly bool) ([]repositories.ProgramIssueChoice, error) {
	var rows []repositories.ProgramIssueChoice
	err := s.deps.Store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		p, err := programOf(ctx, repos, tutor, target)
		if err != nil {
			return err
		}
		rows, err = repos.Programs.HomeworkChoices(ctx, p, lesson, after, attachedOnly)
		return err
	})
	return rows, programAccessError(err)
}
func (s *Service) SetProgramHomework(ctx context.Context, actor domain.TutorActor, target ProgramTarget, lesson domain.ProgramLessonID, issue domain.IssueID, version int64, attach bool) error {
	err := s.deps.Store.WithTx(ctx, func(repos repositories.Repositories) error {
		if err := s.lockActingTutor(ctx, repos, actor); err != nil {
			return err
		}
		p, err := programOf(ctx, repos, actor.UserID, target)
		if err != nil {
			return err
		}
		ok, err := repos.Programs.SetHomework(ctx, p, lesson, issue, version, attach)
		if err != nil {
			return err
		}
		if !ok {
			return ErrConflict
		}
		return nil
	})
	return programAccessError(err)
}
func (s *Service) StudentProgramHomework(ctx context.Context, student domain.UserID, program *domain.ProgramID, submission *domain.SubmissionID) ([]repositories.StudentProgramAssignment, error) {
	return s.deps.Store.Repositories().Programs.StudentHomework(ctx, student, program, submission)
}

func (s *Service) NewProgramReaders(ctx context.Context, tutor domain.UserID, group domain.GroupID, lesson domain.ProgramLessonID) ([]repositories.GroupProgramReader, error) {
	var rows []repositories.GroupProgramReader
	err := s.deps.Store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		p, err := programOf(ctx, repos, tutor, ProgramTarget{Group: &group})
		if err != nil {
			return err
		}
		rows, err = repos.Programs.NewReaders(ctx, p, lesson)
		return err
	})
	return rows, programAccessError(err)
}
func (s *Service) AddProgramReader(ctx context.Context, actor domain.TutorActor, group domain.GroupID, lesson domain.ProgramLessonID, card domain.RelationshipID, version int64) error {
	err := s.deps.Store.WithTx(ctx, func(repos repositories.Repositories) error {
		if err := s.lockActingTutor(ctx, repos, actor); err != nil {
			return err
		}
		p, err := programOf(ctx, repos, actor.UserID, ProgramTarget{Group: &group})
		if err != nil {
			return err
		}
		ok, err := repos.Programs.AddReader(ctx, p, lesson, card, version)
		if err != nil {
			return err
		}
		if !ok {
			return ErrConflict
		}
		return nil
	})
	return programAccessError(err)
}
