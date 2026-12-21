package schedule

import (
	"context"
	"errors"
	"log/slog"
	"strings"
	"unicode"
	"unicode/utf8"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

func (s *Service) SavePrivateNote(ctx context.Context, actor domain.TutorActor, id domain.LessonID, note string) error {
	tutor := actor.UserID
	err := s.deps.Store.WithTx(ctx, func(repos repositories.Repositories) error {
		if _, err := s.lockActingTutor(ctx, repos, actor); err != nil {
			return err
		}
		now, err := s.deps.Clock.InstantWithin(ctx, repos.TestClock)
		if err != nil {
			return err
		}
		window, retryAfter := domain.FixedWindow(now, domain.LessonWriteWindow)
		purpose := domain.PurposeLessonPrivateNoteWrites
		count, err := repos.RateLimits.Reserve(ctx, repositories.RateLimitSlot{
			Purpose: purpose, Subject: s.deps.Keys.ThrottleSubject(string(purpose), tutor.String()), WindowStart: window,
		})
		if err != nil {
			return err
		}
		if count > domain.LessonPrivateNoteWritesPerHour {
			return &ThrottledError{RetryAfter: retryAfter}
		}
		err = repos.Lessons.LockForPrivateNote(ctx, tutor, id)
		if errors.Is(err, repositories.ErrNotFound) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if utf8.RuneCountInString(note) > 2000 || strings.ContainsFunc(note, func(r rune) bool {
			return unicode.IsControl(r) && r != '\n' && r != '\t'
		}) {
			return invalid("body.note", domain.FieldInvalid)
		}
		return repos.Lessons.SavePrivateNote(ctx, tutor, id, note)
	})
	if err != nil {
		s.deps.Logger.LogAttrs(ctx, slog.LevelWarn, "lesson.private_note_failed", tutorAttribute(tutor), lessonAttributes(id), slog.String("kind", core.ErrorKind(err)))
		return err
	}
	s.deps.Logger.LogAttrs(ctx, slog.LevelInfo, "lesson.private_note_saved", tutorAttribute(tutor), lessonAttributes(id))
	return nil
}
