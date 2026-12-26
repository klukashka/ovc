package api_test

import (
	"context"
	"errors"
	"net/http"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgconn"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/meetings"
)

type boardRoomFixture struct {
	harness *authHarness
	meeting domain.MeetingID
	owner   meetings.Actor
	viewer  meetings.Actor
	proof   meetings.VerifiedBoardRoom
	token   string
	lesson  string
}

func newBoardRoomFixture(t *testing.T) boardRoomFixture {
	t.Helper()
	h := newMeetingHarness(t)
	parties := h.visibilityParties(t)
	lesson := groupLesson(t, h, parties)
	h.joined(t, parties.tutorToken, lesson)
	h.joined(t, parties.studentToken, lesson)
	room := h.currentRoom(t, lesson)
	current, err := h.store.Repositories().Meetings.Current(context.Background(), lessonUUID(t, lesson))
	if err != nil {
		t.Fatal(err)
	}
	owner := boardRoomActor(t, h, parties.tutorToken)
	return boardRoomFixture{
		harness: h, meeting: current.ID, owner: owner, viewer: boardRoomActor(t, h, parties.studentToken),
		token: parties.tutorToken, lesson: lesson, proof: meetings.VerifiedBoardRoom{
			Lesson: lessonUUID(t, lesson), ProviderRoom: room.ID,
			CreateTime: room.CreateTime, Participant: h.participantOf(t, lesson, owner.UserID),
		},
	}
}

func boardRoomActor(t *testing.T, h *authHarness, token string) meetings.Actor {
	t.Helper()
	principal, err := h.accounts.Authenticate(context.Background(), token)
	if err != nil {
		t.Fatal(err)
	}
	return meetings.Actor{UserID: principal.UserID, SessionID: principal.SessionID, Role: principal.Role}
}

func TestWhiteboardRoomAllowsCurrentTutorOnly(t *testing.T) {
	t.Parallel()
	f := newBoardRoomFixture(t)
	_, otherToken := f.harness.signedInAs(t, domain.RoleTutor, domain.AccountActive, 81, "other-tutor@example.test")
	other := boardRoomActor(t, f.harness, otherToken)
	wrongParticipant := f.proof
	wrongParticipant.Participant = f.harness.participantOf(t, f.lesson, f.viewer.UserID)
	wrongGeneration := f.proof
	wrongGeneration.CreateTime++
	for _, tc := range []struct {
		name  string
		actor meetings.Actor
		proof meetings.VerifiedBoardRoom
		want  error
	}{
		{"own current room", f.owner, f.proof, nil},
		{"another tutor", other, f.proof, meetings.ErrNotFound},
		{"student already admitted", f.viewer, f.proof, meetings.ErrNotFound},
		{"different participant in current room", f.owner, wrongParticipant, meetings.ErrNotFound},
		{"different generation of current room", f.owner, wrongGeneration, meetings.ErrNotFound},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var reached bool
			operation := func(_ context.Context, _ repositories.Repositories, room meetings.TutorBoardRoom) error {
				reached = true
				if room.Tutor != f.owner.UserID || room.Lesson != f.proof.Lesson || room.Meeting != f.meeting {
					t.Error("the operation received a different tutor or lesson")
				}
				return nil
			}

			err := f.harness.lifecycle.WithTutorBoardRoom(context.Background(), tc.actor, tc.proof, operation)

			if !errors.Is(err, tc.want) || reached != (tc.want == nil) {
				t.Fatalf("room authorization returned %v, operation reached %v", err, reached)
			}
		})
	}
}

func TestWhiteboardRoomRefusesRevokedTutorSession(t *testing.T) {
	t.Parallel()
	f := newBoardRoomFixture(t)
	principal, err := f.harness.accounts.Authenticate(context.Background(), f.token)
	if err != nil {
		t.Fatal(err)
	}
	if err := f.harness.accounts.Logout(context.Background(), principal); err != nil {
		t.Fatal(err)
	}
	called := false
	operation := func(context.Context, repositories.Repositories, meetings.TutorBoardRoom) error {
		called = true
		return nil
	}

	err = f.harness.lifecycle.WithTutorBoardRoom(context.Background(), f.owner, f.proof, operation)

	if !errors.Is(err, meetings.ErrUnauthenticated) || called {
		t.Fatalf("revoked session returned %v, operation reached %v", err, called)
	}
}

func TestWhiteboardRoomRefusesEndedRoom(t *testing.T) {
	t.Parallel()
	f := newBoardRoomFixture(t)
	ended := f.harness.endCall(t, f.token, f.lesson)
	if ended.status != http.StatusOK {
		t.Fatalf("end returned HTTP %d", ended.status)
	}
	called := false
	operation := func(context.Context, repositories.Repositories, meetings.TutorBoardRoom) error {
		called = true
		return nil
	}

	err := f.harness.lifecycle.WithTutorBoardRoom(context.Background(), f.owner, f.proof, operation)

	if !errors.Is(err, meetings.ErrNotFound) || called {
		t.Fatalf("ended room returned %v, operation reached %v", err, called)
	}
}

func TestWhiteboardRoomRefusesReplacedRoom(t *testing.T) {
	t.Parallel()
	f := newBoardRoomFixture(t)
	decodeJoin(t, f.harness.restartCall(t, f.token, f.lesson))
	newRoom := f.harness.currentRoom(t, f.lesson)
	replacement := f.proof
	replacement.ProviderRoom, replacement.CreateTime = newRoom.ID, newRoom.CreateTime
	called := 0
	operation := func(context.Context, repositories.Repositories, meetings.TutorBoardRoom) error {
		called++
		return nil
	}

	stale := f.harness.lifecycle.WithTutorBoardRoom(context.Background(), f.owner, f.proof, operation)
	current := f.harness.lifecycle.WithTutorBoardRoom(context.Background(), f.owner, replacement, operation)

	if !errors.Is(stale, meetings.ErrNotFound) || current != nil || called != 1 {
		t.Fatalf("authorization after restart returned stale %v and current %v, operation reached %d times", stale, current, called)
	}
}

func TestWhiteboardRoomSerializesWithSessionRevocation(t *testing.T) {
	t.Parallel()
	f := newBoardRoomFixture(t)
	ctx := context.Background()
	principal, err := f.harness.accounts.Authenticate(ctx, f.token)
	if err != nil {
		t.Fatal(err)
	}
	var concurrent error
	check := func(ctx context.Context, _ repositories.Repositories, _ meetings.TutorBoardRoom) error {
		tx, err := f.harness.database.Pool.Begin(ctx)
		if err != nil {
			return err
		}
		_, concurrent = tx.Exec(ctx, "SELECT id FROM sessions WHERE id = $1 FOR NO KEY UPDATE NOWAIT", principal.SessionID)
		return tx.Rollback(ctx)
	}

	guarded := f.harness.lifecycle.WithTutorBoardRoom(ctx, f.owner, f.proof, check)
	logout := f.harness.accounts.Logout(ctx, principal)
	refused := f.harness.lifecycle.WithTutorBoardRoom(ctx, f.owner, f.proof, check)

	var conflict *pgconn.PgError
	if guarded != nil || !errors.As(concurrent, &conflict) || conflict.Code != "55P03" || logout != nil ||
		!errors.Is(refused, meetings.ErrUnauthenticated) {
		t.Fatalf("guard %v, concurrent logout %v, subsequent logout %v, final guard %v", guarded, concurrent, logout, refused)
	}
}

func TestWhiteboardRoomRefusesExpiredWindowWithRoomStillOpen(t *testing.T) {
	t.Parallel()
	f := newBoardRoomFixture(t)
	f.harness.at(t, firstLessonStart.Add(5*time.Hour))
	if _, err := f.harness.store.Repositories().Meetings.Current(context.Background(), f.proof.Lesson); err != nil {
		t.Fatal(err)
	}
	called := false
	operation := func(context.Context, repositories.Repositories, meetings.TutorBoardRoom) error {
		called = true
		return nil
	}

	err := f.harness.lifecycle.WithTutorBoardRoom(context.Background(), f.owner, f.proof, operation)

	if !errors.Is(err, meetings.ErrNotFound) || called {
		t.Fatalf("expired room returned %v, operation reached %v", err, called)
	}
}
