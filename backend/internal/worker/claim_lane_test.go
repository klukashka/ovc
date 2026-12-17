package worker_test

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"strings"
	"sync"
	"testing"
	"time"

	"ovc/backend/internal/adapters/clock"
	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/outbox"
	"ovc/backend/internal/testdb"
	"ovc/backend/internal/worker"
)

var errClaimRefused = errors.New("the claim's database call failed")

type heldClaims struct {
	mutex    sync.Mutex
	calls    int
	started  chan struct{}
	release  chan struct{}
	finished chan struct{}
}

func (c *heldClaims) claim(_ context.Context, _ time.Time, _ int) (func(context.Context) error, error) {
	c.mutex.Lock()
	defer c.mutex.Unlock()
	c.calls++
	switch c.calls {
	case 1:
		return nil, errClaimRefused
	case 2:
		return func(context.Context) error {
			close(c.started)
			<-c.release
			close(c.finished)
			return nil
		}, nil
	}
	return nil, nil
}

func TestAClaimFailureDoesNotLetShutdownSkipARunningBuild(t *testing.T) {
	logs := &bytes.Buffer{}
	logger := slog.New(slog.NewJSONHandler(logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	store := repositories.NewStore(testdb.New(t).Pool)
	claims := &heldClaims{started: make(chan struct{}), release: make(chan struct{}), finished: make(chan struct{})}
	lane := worker.ClaimLane{Name: "export", Slots: 2, Poll: 10 * time.Millisecond, Claim: claims.claim}
	idle := []worker.Lane{{Name: domain.LaneEmail, Concurrency: 1, Perform: neverPerformed}}
	background := worker.New(logger, clock.System{}, outbox.New(store, &countingRandom{}, logger), idle, nil, worker.DefaultTiming(), lane)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	returned := make(chan bool, 1)
	go func() {
		runErr := background.Run(ctx)
		select {
		case <-claims.finished:
			returned <- runErr == nil
		default:
			returned <- false
		}
	}()
	awaitBuildStarted(t, claims.started)

	cancel()
	early := returnedWithin(returned, 500*time.Millisecond)
	close(claims.release)
	waitedForTheBuild := early == nil && awaitRunReturned(t, returned)

	if early != nil || !waitedForTheBuild {
		t.Fatal("the run returned before its running build finished, or with an error")
	}
	if !strings.Contains(logs.String(), `"msg":"worker.claim_lane.failed"`) {
		t.Fatal("the failed claim was not logged")
	}
}

type occupiedSlots struct {
	started [2]chan struct{}
	claimed [2]time.Time
	release chan struct{}
	calls   int
	reused  int
	logger  *slog.Logger
}

func (s *occupiedSlots) claim(ctx context.Context, now time.Time, slot int) (func(context.Context) error, error) {
	s.calls++
	if s.calls > len(s.started) {
		s.reused = slot
		s.logger.LogAttrs(ctx, slog.LevelInfo, "claim.reused")
		panic("claim after slot release")
	}
	s.claimed[slot] = now
	return func(ctx context.Context) error {
		close(s.started[slot])
		if slot == 0 {
			select {
			case <-s.release:
			case <-ctx.Done():
			}
		} else {
			<-ctx.Done()
		}
		return errClaimRefused
	}, nil
}

type claimLaneClock struct {
	instant time.Time
}

func (c claimLaneClock) Instant(context.Context) (time.Time, error) {
	return c.instant, nil
}

func (c claimLaneClock) InstantWithin(context.Context, clock.TestClockReader) (time.Time, error) {
	return c.instant, nil
}

type occupiedLane struct {
	slots  *occupiedSlots
	logs   *bytes.Buffer
	cancel context.CancelFunc
	result <-chan error
}

func startOccupiedLane(t *testing.T, continuous bool) occupiedLane {
	t.Helper()
	logs := &bytes.Buffer{}
	logger := slog.New(slog.NewJSONHandler(logs, nil))
	store := repositories.NewStore(testdb.New(t).Pool)
	source := claimLaneClock{instant: start}
	slots := &occupiedSlots{
		started: [2]chan struct{}{make(chan struct{}), make(chan struct{})},
		release: make(chan struct{}),
		logger:  logger,
	}
	lane := worker.ClaimLane{Name: "export", Slots: len(slots.started), Poll: domain.ExportLanePoll, Claim: slots.claim}
	idle := []worker.Lane{{Name: domain.LaneEmail, Concurrency: 1, Perform: neverPerformed}}
	timing := worker.DefaultTiming()
	timing.Wall = func() time.Time { return start }
	background := worker.New(logger, source, outbox.New(store, &countingRandom{}, logger), idle, nil, timing, lane)
	ctx, cancel := context.WithCancel(t.Context())
	t.Cleanup(cancel)
	result := core.Run(ctx, logger, "claim-lane-test", func() error {
		if continuous {
			return background.Run(ctx)
		}
		return background.Tick(ctx, start)
	})
	for _, started := range slots.started {
		awaitBuildStarted(t, started)
	}
	return occupiedLane{slots: slots, logs: logs, cancel: cancel, result: result}
}

func (lane occupiedLane) checkCompletion(t *testing.T, want error, calls int) {
	t.Helper()
	select {
	case err := <-lane.result:
		if !errors.Is(err, want) {
			t.Fatalf("worker returned %v, want %v", err, want)
		}
	case <-time.After(10 * time.Second):
		t.Fatal("worker did not drain both slots")
	}
	if lane.slots.calls != calls {
		t.Fatalf("got %d claims, want %d", lane.slots.calls, calls)
	}
	for slot, instant := range lane.slots.claimed {
		if !instant.Equal(start) {
			t.Fatalf("slot %d claimed at %v, want %v", slot, instant, start)
		}
	}
	if reported := strings.Count(lane.logs.String(), `"msg":"worker.claim_lane.failed"`); reported != 2 {
		t.Fatalf("reported %d build failures, want both results exactly once", reported)
	}
}

func TestClaimPanicDrainsBothSlots(t *testing.T) {
	for _, mode := range []struct {
		name       string
		continuous bool
	}{{"Run", true}, {"Tick", false}} {
		t.Run(mode.name, func(t *testing.T) {
			lane := startOccupiedLane(t, mode.continuous)

			close(lane.slots.release)

			lane.checkCompletion(t, core.ErrPanicked, 3)
			logs := lane.logs.String()
			first := strings.Index(logs, `"msg":"worker.claim_lane.failed"`)
			reused := strings.Index(logs, `"msg":"claim.reused"`)
			last := strings.LastIndex(logs, `"msg":"worker.claim_lane.failed"`)
			if lane.slots.reused != 0 || reused <= first || reused >= last {
				t.Fatal("only the reported slot should be reused before draining the cancelled build")
			}
		})
	}
}

func TestCancellationDrainsBothSlotsWithoutClaimingAgain(t *testing.T) {
	for _, mode := range []struct {
		name       string
		continuous bool
		want       error
	}{{"Run", true, nil}, {"Tick", false, context.Canceled}} {
		t.Run(mode.name, func(t *testing.T) {
			lane := startOccupiedLane(t, mode.continuous)

			lane.cancel()

			lane.checkCompletion(t, mode.want, 2)
		})
	}
}

func neverPerformed(context.Context, repositories.ClaimedOutboxRow, time.Time) (domain.OutboxDoneReason, error) {
	return "", errClaimRefused
}

func awaitBuildStarted(t *testing.T, signal <-chan struct{}) {
	t.Helper()
	select {
	case <-signal:
	case <-time.After(10 * time.Second):
		t.Fatal("the build never started")
	}
}

func returnedWithin(result <-chan bool, window time.Duration) *bool {
	select {
	case value := <-result:
		return &value
	case <-time.After(window):
		return nil
	}
}

func awaitRunReturned(t *testing.T, result <-chan bool) bool {
	t.Helper()
	select {
	case value := <-result:
		return value
	case <-time.After(10 * time.Second):
		t.Fatal("the run never returned")
		return false
	}
}
