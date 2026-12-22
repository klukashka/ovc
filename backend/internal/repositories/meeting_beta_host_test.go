package repositories_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/testdb"
)

func betaLesson(t *testing.T, f meetingFixture, id byte, grouped bool) repositories.NewMeeting {
	t.Helper()
	lesson := domain.LessonID{id}
	input := repositories.NewLessons{
		TutorID: f.tutor, Title: "Admission", DurationMinutes: 60, Timezone: "UTC", Now: instant,
		Items: []repositories.NewLessonItem{{ID: lesson, StartsAt: instant.Add(time.Duration(id) * time.Hour)}},
	}
	if grouped {
		group := domain.GroupID{id}
		_, err := f.pool.Exec(t.Context(), seedChannelGroup, group, f.tutor, instant)
		meetingRequire(t, err)
		input.GroupID = &group
	} else {
		input.RelationshipID = &domain.RelationshipID{3}
	}
	meetingRequire(t, f.repos.Lessons.Create(t.Context(), input))
	room := meetingInput(id, lesson)
	room.Provider = domain.MeetingProviderBBB
	return room
}

func admitBeta(ctx context.Context, room repositories.NewMeeting) func(repositories.Repositories) error {
	return func(repos repositories.Repositories) error {
		if err := repos.Meetings.CheckBetaHostUnderLessonLock(ctx, room.LessonID); err != nil {
			return err
		}
		return repos.Meetings.CreateUnderLessonLock(ctx, room)
	}
}

func TestMeetingBetaHostLastPlace(t *testing.T) {
	t.Parallel()
	f := newMeetingFixture(t, testdb.New(t))
	other := independentMeetingFixture(t, f)
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	for id := byte(10); id < 13; id++ {
		meetingRequire(t, f.store.WithTx(ctx, admitBeta(ctx, betaLesson(t, f, id, false))))
	}
	fourth, fifth := betaLesson(t, f, 13, false), betaLesson(t, f, 14, false)
	release, first := holdRecoveryTransaction(t, ctx, f, admitBeta(ctx, fourth))
	defer release()

	second := recoveryRun(t, ctx, "beta-contender", func() error { return other.store.WithTx(ctx, admitBeta(ctx, fifth)) })
	waitMeetingLock(t, ctx, f)
	release()
	winner, refused := meetingAwait(t, ctx, first), meetingAwait(t, ctx, second)
	count, err := f.repos.MeetingRecovery.Capacity(ctx)
	_, missing := f.repos.Meetings.ByID(ctx, fifth.LessonID, fifth.ID)

	meetingRequire(t, winner, err)
	if !errors.Is(refused, repositories.ErrMeetingRecoveryCapacity) || count != 4 || !errors.Is(missing, repositories.ErrNotFound) {
		t.Fatal("a fifth individual room consumed capacity")
	}
}

func TestMeetingBetaHostGroupExclusion(t *testing.T) {
	t.Parallel()
	for _, scenario := range []struct {
		name                  string
		firstGroup, nextGroup bool
	}{
		{"group excludes individual", true, false},
		{"group excludes group", true, true},
		{"individual excludes group", false, true},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			f := newMeetingFixture(t, testdb.New(t))
			first := betaLesson(t, f, 20, scenario.firstGroup)
			next := betaLesson(t, f, 21, scenario.nextGroup)
			ctx := t.Context()
			meetingRequire(t, f.store.WithTx(ctx, admitBeta(ctx, first)))
			recoveryClose(t, f, meetingIdentity(first))
			row := f.recovery(t, first.ProviderMeetingID)

			refused := f.store.WithTx(ctx, admitBeta(ctx, next))
			result, err := f.repos.MeetingRecovery.Settle(ctx, repositories.MeetingRecoverySettlement{
				ProviderMeetingID: first.ProviderMeetingID, Revision: row.Revision, Now: instant,
			})
			after := f.store.WithTx(ctx, admitBeta(ctx, next))

			meetingRequire(t, err, after)
			if !errors.Is(refused, repositories.ErrMeetingRecoveryCapacity) || result != domain.MeetingMutationApplied {
				t.Fatal("host must remain reserved until settlement")
			}
		})
	}
}

func TestMeetingBetaHostGroupRestart(t *testing.T) {
	t.Parallel()
	f := newMeetingFixture(t, testdb.New(t))
	ctx := t.Context()
	group := betaLesson(t, f, 30, true)
	f.lesson = group.LessonID
	replacement := meetingInput(31, f.lesson)
	replacement.Provider = domain.MeetingProviderBBB
	meetingRequire(t, f.store.WithTx(ctx, admitBeta(ctx, group)))
	identity := meetingIdentity(group)
	created := domain.ProviderCreateTime(101)
	f.acknowledge(t, identity, created)
	opened := f.mutate(t, func(repo repositories.Meetings) (domain.MeetingMutation, error) {
		return repo.OpenUnderLessonLock(ctx, identity, created, instant)
	})
	expected := domain.MeetingExpectation{Identity: identity, State: domain.MeetingOpen, CreateTime: &created}
	closed := f.mutate(t, func(repo repositories.Meetings) (domain.MeetingMutation, error) {
		return repo.CloseUnderLessonLock(ctx, expected, domain.MeetingCloseTutorRestart, instant)
	})

	before := f.store.WithTx(ctx, admitBeta(ctx, replacement))
	confirmed := f.repos.Meetings.ConfirmRevocation(ctx, f.lesson, group.ID, instant)
	after := f.store.WithTx(ctx, admitBeta(ctx, replacement))
	original := f.recovery(t, group.ProviderMeetingID)
	count, err := f.repos.MeetingRecovery.Capacity(ctx)

	meetingRequire(t, confirmed, after, err)
	if opened != domain.MeetingMutationApplied || closed != domain.MeetingMutationApplied ||
		!errors.Is(before, repositories.ErrMeetingRecoveryCapacity) || original.SettledAt != nil || count != 2 {
		t.Fatal("only confirmed revocation may release the exclusive slot before settlement")
	}
}
