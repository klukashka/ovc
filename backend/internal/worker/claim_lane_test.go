package worker

import (
	"bytes"
	"context"
	"encoding/binary"
	"errors"
	"log/slog"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"ovc/backend/internal/adapters/clock"
	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/outbox"
	"ovc/backend/internal/testdb"
)

var errClaimRefused = errors.New("the claim's database call failed")

type claimRandom struct {
	counter atomic.Uint64
}

func (r *claimRandom) Read(buffer []byte) (int, error) {
	clear(buffer)
	copy(buffer, binary.LittleEndian.AppendUint64(nil, r.counter.Add(1)))
	return len(buffer), nil
}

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
	lane := ClaimLane{Name: "export", Slots: 2, Poll: 10 * time.Millisecond, Claim: claims.claim}
	idle := []Lane{{Name: domain.LaneEmail, Concurrency: 1, Perform: neverPerformed}}
	background := New(logger, clock.System{}, outbox.New(store, &claimRandom{}, logger), idle, nil, DefaultTiming(), lane)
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

func completedClaims(t *testing.T, ctx context.Context) (*claimLoop, []claimResult) {
	t.Helper()
	claim := func(context.Context, time.Time, int) (func(context.Context) error, error) {
		return func(context.Context) error { return nil }, nil
	}
	lane := ClaimLane{Name: "export", Slots: 2, Poll: time.Second, Claim: claim}
	loop := newClaimLoop(&Worker{logger: slog.New(slog.DiscardHandler)}, lane)
	now := time.Date(2030, time.March, 10, 9, 0, 0, 0, time.UTC)
	for range lane.Slots {
		started, err := loop.start(ctx, now)
		if err != nil || !started {
			t.Fatalf("could not fill both slots: started=%t err=%v", started, err)
		}
	}
	results := make([]claimResult, lane.Slots)
	for i := range results {
		select {
		case results[i] = <-loop.done:
		case <-ctx.Done():
			t.Fatal("timed out waiting for completed builds")
		}
	}
	return loop, results
}

func takeFreeSlots(loop *claimLoop) []int {
	slots := make([]int, len(loop.free))
	for i := range slots {
		slots[i] = <-loop.free
	}
	return slots
}

func TestClaimSlotsAreReleasedOnlyWhenTheirResultsAreReported(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	loop, results := completedClaims(t, ctx)
	before := takeFreeSlots(loop)
	running := loop.inFlight()
	released := make([][]int, len(results))

	for i, result := range results {
		loop.report(ctx, result)
		released[i] = takeFreeSlots(loop)
	}

	if len(before) != 0 || running != len(results) {
		t.Fatalf("before reporting, free slots were %v and %d builds counted", before, running)
	}
	if results[0].slot == results[1].slot || loop.inFlight() != 0 {
		t.Fatalf("expected two distinct completed slots, got %v with %d running", results, loop.inFlight())
	}
	for i, result := range results {
		if result.err != nil || !slices.Equal(released[i], []int{result.slot}) {
			t.Fatalf("reported slot %d with error %v, released %v", result.slot, result.err, released[i])
		}
	}
}

func TestClaimPanicCancelsAndWaitsForRunningBuild(t *testing.T) {
	for _, mode := range []string{"Run", "Tick"} {
		t.Run(mode, func(t *testing.T) {
			logs := &bytes.Buffer{}
			logger := slog.New(slog.NewJSONHandler(logs, nil))
			pool := testdb.New(t).Pool
			store := repositories.NewStore(pool)
			source := clock.NewShared(pool)
			start := time.Date(2030, time.March, 10, 9, 0, 0, 0, time.UTC)
			if _, err := source.Set(t.Context(), start); err != nil {
				t.Fatal(err)
			}
			timing := Timing{Wall: func() time.Time { return start }, ClaimBudget: DefaultTiming().ClaimBudget}
			ctx, cancel := context.WithTimeout(t.Context(), 15*time.Second)
			defer cancel()
			cancelled := make(chan struct{})
			release := make(chan struct{})
			finished := make(chan struct{})
			var slots []int
			claim := func(_ context.Context, _ time.Time, slot int) (func(context.Context) error, error) {
				slots = append(slots, slot)
				switch len(slots) {
				case 1:
					return func(build context.Context) error {
						<-build.Done()
						close(cancelled)
						select {
						case <-release:
						case <-ctx.Done():
						}
						close(finished)
						return build.Err()
					}, nil
				case 2:
					return func(context.Context) error { return nil }, nil
				default:
					panic("claim failed")
				}
			}
			lane := ClaimLane{Name: "export", Slots: 2, Poll: time.Second, Claim: claim}
			idle := []Lane{{Name: domain.LaneEmail, Concurrency: 1, Perform: neverPerformed}}
			background := New(logger, source, outbox.New(store, &claimRandom{}, logger), idle, nil, timing, lane)
			var runErr error
			early := false
			timedOut := false

			stopped := core.Run(ctx, logger, "worker-under-test", func() error {
				if mode == "Tick" {
					return background.Tick(ctx, start)
				}
				return background.Run(ctx)
			})
			awaitBuildStarted(t, cancelled)
			select {
			case runErr = <-stopped:
				early = true
			default:
			}
			close(release)
			if !early {
				select {
				case runErr = <-stopped:
				case <-ctx.Done():
					timedOut = true
				}
			}

			if early {
				t.Fatalf("returned before build cleanup: %v", runErr)
			}
			if timedOut || ctx.Err() != nil {
				t.Fatal("worker did not return after build cleanup")
			}
			if !errors.Is(runErr, core.ErrPanicked) {
				t.Fatalf("expected claim panic, got %v", runErr)
			}
			events := logs.String()
			reported := strings.Index(events, `"msg":"worker.claim_lane.failed"`)
			recovered := strings.Index(events, `"msg":"panic.recovered"`)
			if reported < 0 || recovered <= reported {
				t.Fatal("the cancelled build result must be reported before the claim panic is recovered")
			}
			select {
			case <-finished:
			default:
				t.Fatal("worker left a build running")
			}
			if !slices.Equal(slots, []int{0, 1, 1}) {
				t.Fatalf("expected reuse of only the completed slot, got %v", slots)
			}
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
