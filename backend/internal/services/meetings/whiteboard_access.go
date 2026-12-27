package meetings

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"errors"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

type VerifiedBoardRoom struct {
	Lesson       domain.LessonID
	ProviderRoom domain.ProviderMeetingID
	CreateTime   domain.ProviderCreateTime
	Participant  domain.ParticipantID
	BrowserProof core.Secret
}

type TutorBoardRoom struct {
	Tutor   domain.UserID
	Session domain.SessionID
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
		participant, err := l.boardParticipant(ctx, repos, current.ID, actor, proof)
		if errors.Is(err, repositories.ErrNotFound) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if participant != proof.Participant {
			return ErrNotFound
		}
		return operation(ctx, repos, TutorBoardRoom{Tutor: actor.UserID, Session: actor.SessionID, Lesson: proof.Lesson, Meeting: current.ID, Now: now})
	})
}

type ProviderBoardSession struct {
	Meeting      domain.ProviderMeetingID
	CreateTime   domain.ProviderCreateTime
	Participant  domain.ParticipantID
	BrowserProof core.Secret
}

func (l *Lifecycle) WithProviderBoardSession(ctx context.Context, session ProviderBoardSession, operation TutorBoardTransaction) error {
	if !l.deps.BoardSessions {
		return ErrNotFound
	}
	binding, err := l.deps.Store.Repositories().Whiteboards.ResolveSession(ctx, session.Meeting, session.CreateTime, session.Participant)
	if errors.Is(err, repositories.ErrNotFound) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	actor := Actor{UserID: binding.UserID, SessionID: binding.SessionID, Role: domain.RoleTutor}
	proof := VerifiedBoardRoom{
		Lesson: binding.LessonID, ProviderRoom: session.Meeting, CreateTime: session.CreateTime, Participant: session.Participant, BrowserProof: session.BrowserProof,
	}
	return l.WithTutorBoardRoom(ctx, actor, proof, operation)
}

func (l *Lifecycle) boardParticipant(ctx context.Context, repos repositories.Repositories, meeting domain.MeetingID, actor Actor, proof VerifiedBoardRoom) (domain.ParticipantID, error) {
	if !l.deps.BoardSessions {
		return repos.Meetings.ExistingParticipant(ctx, proof.Lesson, actor.UserID)
	}
	binding, err := repos.Whiteboards.Participant(ctx, meeting, actor.SessionID)
	if err != nil {
		return domain.ParticipantID{}, err
	}
	digest := sha256.Sum256([]byte(proof.BrowserProof.Reveal()))
	if proof.BrowserProof.IsZero() || subtle.ConstantTimeCompare(digest[:], binding.BrowserProofDigest) != 1 {
		return domain.ParticipantID{}, ErrNotFound
	}
	return binding.ParticipantID, nil
}

func (l *Lifecycle) tutorParticipant(ctx context.Context, room Room, actor Actor, guard RoomGuard) (domain.ParticipantID, core.Secret, error) {
	if !l.deps.BoardSessions {
		participant, err := l.participant(ctx, room, actor, guard)
		return participant, core.Secret{}, err
	}
	candidate, err := core.NewID[domain.ParticipantID](l.deps.Random)
	if err != nil {
		return domain.ParticipantID{}, core.Secret{}, err
	}
	_, token, err := core.RandomToken(l.deps.Random, 32)
	if err != nil {
		return domain.ParticipantID{}, core.Secret{}, err
	}
	digest := sha256.Sum256([]byte(token))
	var participant domain.ParticipantID
	err = l.deps.Store.WithTx(ctx, func(repos repositories.Repositories) error {
		if _, err := guard(ctx, repos); err != nil {
			return err
		}
		current, err := repos.Meetings.Current(ctx, room.Identity.LessonID)
		if err != nil {
			return err
		}
		if current.ProviderMeetingID != room.Meeting.ID || current.CreateTime == nil ||
			*current.CreateTime != room.Meeting.CreateTime || current.State != domain.MeetingOpen {
			return errRoomSuperseded
		}
		if err := repos.Whiteboards.BindSession(ctx, current.ID, actor.SessionID, candidate, digest[:]); err != nil {
			return err
		}
		binding, err := repos.Whiteboards.Participant(ctx, current.ID, actor.SessionID)
		participant = binding.ParticipantID
		return err
	})
	if err != nil {
		return domain.ParticipantID{}, core.Secret{}, err
	}
	return participant, core.NewSecret(token), nil
}
