package worker_test

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"ovc/backend/internal/adapters/clock"
	"ovc/backend/internal/adapters/storage"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/accounts"
	"ovc/backend/internal/services/export"
	"ovc/backend/internal/services/files"
	"ovc/backend/internal/services/outbox"
	"ovc/backend/internal/services/tutoring"
	"ovc/backend/internal/testdb"
	"ovc/backend/internal/testhasher"
	"ovc/backend/internal/teststorage"
	"ovc/backend/internal/worker"
)

var errClaimRefused = errors.New("the claim's database call failed")

func TestTickStopsClaimingExportsAtTheSharedDeadline(t *testing.T) {
	for _, scenario := range []struct {
		name   string
		budget time.Duration
		want   int
	}{
		{name: "zero budget"},
		{name: "budget expires during the first build", budget: worker.DefaultTiming().ClaimBudget, want: 1},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			var elapsed atomic.Int64
			timing := worker.Timing{
				Wall:        func() time.Time { return start.Add(time.Duration(elapsed.Load())) },
				ClaimBudget: scenario.budget,
			}
			scheduling := scenario.budget / 2
			jobs := []worker.Job{{Name: testJob, Every: time.Hour, Run: func(context.Context, time.Time) (int64, error) {
				elapsed.Add(int64(scheduling))
				return 0, nil
			}}}
			queued, calls := 2, 0
			var finished atomic.Int32
			claim := func(context.Context, time.Time, int) (func(context.Context) error, error) {
				calls++
				if queued == 0 {
					return nil, nil
				}
				queued--
				return func(ctx context.Context) error {
					elapsed.Add(int64(scenario.budget - scheduling))
					if err := ctx.Err(); err != nil {
						return err
					}
					finished.Add(1)
					return nil
				}, nil
			}
			lane := worker.ClaimLane{Name: "export", Slots: 1, Poll: domain.ExportLanePoll, Claim: claim}
			logger := slog.New(slog.DiscardHandler)
			store := repositories.NewStore(testdb.New(t).Pool)
			background := worker.New(logger, clock.System{}, outbox.New(store, zeroRandom{}, logger), nil, jobs, timing, lane)

			err := background.Tick(context.Background(), start)

			if err != nil {
				t.Fatal(err)
			}
			if calls != scenario.want || queued != 2-scenario.want || int(finished.Load()) != scenario.want {
				t.Fatalf("claims %d, queued %d, finished %d, want %d completed claims", calls, queued, finished.Load(), scenario.want)
			}
		})
	}
}

func queuedExport(t *testing.T, store *repositories.Store, id byte, email string, verified *time.Time) domain.ExportID {
	t.Helper()
	ctx := context.Background()
	repos := store.Repositories()
	hash, err := testhasher.New(1).Hash(ctx, "fixture")
	if err != nil {
		t.Fatal(err)
	}
	user := domain.UserID{id}
	if err := repos.Users.Create(ctx, repositories.NewUser{
		ID: user, Role: domain.RoleStudent, State: domain.AccountActive, Email: email,
		EmailVerifiedAt: verified, PasswordHash: hash, Name: "A student", Language: domain.LanguageEnglish,
		Timezone: "Europe/Moscow", Theme: domain.ThemeSystem, ConsentVersion: "2026-10", ConsentAt: start, CreatedAt: start,
	}); err != nil {
		t.Fatal(err)
	}
	row, err := repos.Exports.Insert(ctx, repositories.NewExport{
		ID: domain.ExportID{id}, User: user, Language: domain.LanguageEnglish, Timezone: "Europe/Moscow",
		RequestedAt: start.Add(time.Duration(id) * time.Second),
	})
	if err != nil {
		t.Fatal(err)
	}
	return row.ID
}

func exportClaimService(t *testing.T, store *repositories.Store, logger *slog.Logger) *export.Service {
	t.Helper()
	local := teststorage.New(t)
	source := clock.System{}
	random := zeroRandom{}
	cleanup := files.New(files.Dependencies{Store: store, Objects: local.Store, Clock: source, Random: random, Logger: logger})
	deps := export.Dependencies{
		Store: store, Clock: source, Wall: source.Now, Random: random, Logger: logger, Objects: local.Store,
		Signer: storage.NewPresigner(local.Settings, local.Settings.Endpoint), Cleanup: cleanup,
	}
	effects := export.NewEffects(deps)
	deps.Passwords = accounts.New(accounts.Dependencies{
		Store: store, Clock: source, Random: random, Logger: logger, Avatars: cleanup, Uploads: cleanup, Exports: effects,
		Tutoring: tutoring.New(tutoring.Dependencies{Store: store, Clock: source, Random: random, Logger: logger, Exports: effects}),
	})
	return export.New(deps)
}

func TestTickStopsClaimingWhenDeletingAnUnverifiedExportUsesTheBudget(t *testing.T) {
	ctx := context.Background()
	store := repositories.NewStore(testdb.New(t).Pool)
	logger := slog.New(slog.DiscardHandler)
	service := exportClaimService(t, store, logger)
	first := queuedExport(t, store, 1, "first@example.org", nil)
	second := queuedExport(t, store, 2, "second@example.org", &start)
	now := start.Add(time.Minute)
	exports := store.Repositories().Exports
	budget := worker.DefaultTiming().ClaimBudget
	timing := worker.Timing{ClaimBudget: budget, Wall: func() time.Time {
		_, err := exports.ByID(ctx, first)
		if errors.Is(err, repositories.ErrNotFound) {
			return now.Add(budget)
		}
		if err != nil {
			t.Fatal(err)
		}
		return now
	}}
	claim := func(ctx context.Context, at time.Time, slot int) (func(context.Context) error, error) {
		build, err := service.ClaimBuild(ctx, at, slot)
		if build != nil {
			t.Fatal("claimed another export after the deadline")
		}
		return nil, err
	}
	lane := worker.ClaimLane{Name: "export", Slots: 1, Poll: domain.ExportLanePoll, Claim: claim}
	background := worker.New(logger, clock.System{}, outbox.New(store, zeroRandom{}, logger), nil, nil, timing, lane)

	err := background.Tick(ctx, now)

	if err != nil {
		t.Fatal(err)
	}
	if _, err := exports.ByID(ctx, first); !errors.Is(err, repositories.ErrNotFound) {
		t.Fatalf("unverified owner's export: got %v, want not found", err)
	}
	row, err := exports.ByID(ctx, second)
	if err != nil {
		t.Fatal(err)
	}
	if row.State != domain.ExportQueued || row.BuildID != nil {
		t.Fatalf("second export: got %s, want queued without a build", row.State)
	}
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
