package tutoring

import (
	"context"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

func (s *Service) SetProgramMaterial(ctx context.Context, actor domain.TutorActor, target ProgramTarget, lesson domain.ProgramLessonID, material domain.MaterialID, version int64, attach bool) error {
	err := s.deps.Store.WithTx(ctx, func(repos repositories.Repositories) error {
		if err := s.lockActingTutor(ctx, repos, actor); err != nil {
			return err
		}
		p, err := programOf(ctx, repos, actor.UserID, target)
		if err != nil {
			return err
		}
		ok, err := repos.Programs.SetMaterial(ctx, p, lesson, material, version, attach)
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
