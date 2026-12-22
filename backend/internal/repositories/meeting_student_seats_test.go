package repositories_test

import (
	"testing"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/testdb"
)

func TestMeetingStudentSeatsMigration(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	f := newMeetingFixture(t, testdb.NewMigratedTo(t, 75))
	change := func(id byte, migrate func() error) (error, domain.MeetingMutation, error) {
		identity := f.create(t, id)
		blocked := migrate()
		closed := f.mutate(t, func(repo repositories.Meetings) (domain.MeetingMutation, error) {
			return repo.CloseUnderLessonLock(ctx, domain.MeetingExpectation{Identity: identity, State: domain.MeetingCreating}, domain.MeetingCloseProviderError, instant)
		})
		return blocked, closed, migrate()
	}

	upBlocked, first, up := change(10, func() error { return f.database.MigrateUpTo(ctx, 76) })
	downBlocked, second, down := change(11, func() error { return f.database.MigrateDownTo(ctx, 75) })
	again := f.database.MigrateUpTo(ctx, 76)

	meetingRequire(t, up, down, again)
	if first != domain.MeetingMutationApplied || second != domain.MeetingMutationApplied {
		t.Fatal("meeting was not closed")
	}
	for _, blocked := range []error{upBlocked, downBlocked} {
		if code, constraint := violation(blocked); code != "23514" || constraint != "meetings_closed_before_seat_change" {
			t.Fatalf("active room migration returned %s %s", code, constraint)
		}
	}
}
