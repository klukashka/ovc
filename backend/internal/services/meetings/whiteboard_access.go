package meetings

import (
	"context"
	"errors"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

type VerifiedBoardRoom struct {
	Lesson       domain.LessonID
	ProviderRoom domain.ProviderMeetingID
	CreateTime   domain.ProviderCreateTime
	Participant  domain.ParticipantID
}

type TutorBoardRoom struct {
	Tutor   domain.UserID
	Lesson  domain.LessonID
	Meeting domain.MeetingID
	Now     time.Time
}

type TutorBoardTransaction func(context.Context, repositories.Repositories, TutorBoardRoom) error

func (l *Lifecycle) WithTutorBoardRoom(
	ctx context.Context,
	actor Actor,
	proof VerifiedBoardRoom,
	operation TutorBoardTransaction,
) error {
	if actor.Role != domain.RoleTutor {
		return ErrNotFound
	}
	return l.deps.Store.WithTx(ctx, func(repos repositories.Repositories) error {
		account, err := repos.Users.LockCredentials(ctx, actor.UserID)
		if errors.Is(err, repositories.ErrNotFound) {
			return ErrUnauthenticated
		}
		if err != nil {
			return err
		}
		if account.State != domain.AccountActive {
			return ErrUnauthenticated
		}
		scope, err := l.lockTutorScope(ctx, repos, actor, proof.Lesson)
		if err != nil {
			return err
		}
		if scope.account.Role != domain.RoleTutor {
			return ErrNotFound
		}
		session, err := repos.Sessions.ForBoardShare(ctx, actor.SessionID)
		if errors.Is(err, repositories.ErrNotFound) {
			return ErrUnauthenticated
		}
		if err != nil {
			return err
		}
		now, err := l.deps.Clock.InstantWithin(ctx, repos.TestClock)
		if err != nil {
			return err
		}
		if session.UserID != actor.UserID || session.RevokedAt != nil || !now.Before(session.ExpiresAt) {
			return ErrUnauthenticated
		}
		if restartAllows(scope.lesson, now) != nil {
			return ErrNotFound
		}
		current, err := repos.Meetings.Current(ctx, proof.Lesson)
		if errors.Is(err, repositories.ErrNotFound) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if current.State != domain.MeetingOpen || current.FirstJoinAt == nil || current.CreateTime == nil ||
			current.ProviderMeetingID != proof.ProviderRoom || *current.CreateTime != proof.CreateTime {
			return ErrNotFound
		}
		participant, err := repos.Meetings.ExistingParticipant(ctx, proof.Lesson, actor.UserID)
		if errors.Is(err, repositories.ErrNotFound) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if participant != proof.Participant {
			return ErrNotFound
		}
		return operation(ctx, repos, TutorBoardRoom{Tutor: actor.UserID, Lesson: proof.Lesson, Meeting: current.ID, Now: now})
	})
}
