package repositories_test

import (
	"errors"
	"testing"
	"time"

	"ovc/backend/internal/repositories"
	"ovc/backend/internal/testdb"
)

func TestVideoHostFence(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	f := newMeetingFixture(t, testdb.New(t))
	const lead = 20 * time.Minute
	read := func() repositories.HostObservation {
		o, err := f.store.InspectHost(ctx, instant, lead)
		meetingRequire(t, err)
		return o
	}
	initial := read()
	due, err := f.store.InspectHost(ctx, instant.Add(40*time.Minute), lead)
	meetingRequire(t, err)

	enterErr := f.store.MoveHost(ctx, initial, repositories.HostDraining, func() time.Time { return instant }, instant.Add(time.Second), lead)
	drain := read()
	refused := f.underLock(ctx, func(m repositories.Meetings) error { return m.CreateUnderLessonLock(ctx, meetingInput(21, f.lesson)) })
	stale := f.store.MoveHost(ctx, drain, repositories.HostStopping, func() time.Time { return instant }, instant.Add(time.Second), lead)
	exitErr := f.store.MoveHost(ctx, read(), repositories.HostOpen, func() time.Time { return instant }, instant.Add(time.Second), lead)
	before := read()
	f.create(t, 22)
	busy := read()
	changed := f.store.MoveHost(ctx, before, repositories.HostDraining, func() time.Time { return instant }, instant.Add(time.Second), lead)
	blocked := f.store.MoveHost(ctx, busy, repositories.HostDraining, func() time.Time { return instant }, instant.Add(time.Second), lead)

	meetingRequire(t, enterErr, exitErr)
	if initial.Needed || !initial.Idle || !due.Needed || busy.Idle || !errors.Is(stale, repositories.ErrHostChanged) || !errors.Is(changed, repositories.ErrHostChanged) || !errors.Is(blocked, repositories.ErrHostChanged) {
		t.Fatal("unsafe host observation")
	}
	if code, _ := violation(refused); code != "55000" {
		t.Fatalf("unexpected admission result %v", refused)
	}
}

func TestVideoHostConcurrentAdmission(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	f := newMeetingFixture(t, testdb.New(t))
	before, err := f.store.InspectHost(ctx, instant, 20*time.Minute)
	meetingRequire(t, err)
	var contested error

	err = f.underLock(ctx, func(m repositories.Meetings) error {
		if err := m.CreateUnderLessonLock(ctx, meetingInput(23, f.lesson)); err != nil {
			return err
		}
		contested = f.store.MoveHost(ctx, before, repositories.HostDraining, func() time.Time { return instant }, instant.Add(time.Second), 20*time.Minute)
		return nil
	})
	after, inspectErr := f.store.InspectHost(ctx, instant, 20*time.Minute)

	meetingRequire(t, err, inspectErr)
	if code, _ := violation(contested); code != "55P03" || after.Idle || after.Phase != repositories.HostOpen {
		t.Fatalf("concurrent admission was not protected: %v", contested)
	}
}
