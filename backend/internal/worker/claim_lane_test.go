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
	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/accounts"
	"ovc/backend/internal/services/export"
	"ovc/backend/internal/services/files"
	"ovc/backend/internal/services/outbox"
	"ovc/backend/internal/services/tutoring"
	"ovc/backend/internal/testdb"
	"ovc/backend/internal/testhasher"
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

func TestTickSkipsClaimLanesWithNoBudget(t *testing.T) {
	store := repositories.NewStore(testdb.New(t).Pool)
	logger := slog.New(slog.DiscardHandler)
	timing := worker.Timing{Wall: func() time.Time { return start }, ClaimBudget: 0}
	claims := &heldClaims{}
	lane := worker.ClaimLane{Name: "export", Slots: 1, Poll: time.Second, Claim: claims.claim}
	background := worker.New(logger, clock.System{}, outbox.New(store, zeroRandom{}, logger), nil, nil, timing, lane)

	err := background.Tick(t.Context(), start)

	if err != nil || claims.calls != 0 {
		t.Fatalf("zero budget: %d claims, error %v", claims.calls, err)
	}
}

func TestTickFinishesTheBuildWithoutRefillingItsSlotAtTheDeadline(t *testing.T) {
	store := repositories.NewStore(testdb.New(t).Pool)
	logger := slog.New(slog.DiscardHandler)
	var expired, finished atomic.Bool
	timing := worker.DefaultTiming()
	deadline := start.Add(timing.ClaimBudget)
	timing.Wall = func() time.Time {
		if expired.Load() {
			return deadline
		}
		return start
	}
	calls := 0
	claim := func(context.Context, time.Time, int) (func(context.Context) error, error) {
		calls++
		if calls > 1 {
			return nil, errClaimRefused
		}
		return func(ctx context.Context) error {
			expired.Store(true)
			finished.Store(ctx.Err() == nil)
			return ctx.Err()
		}, nil
	}
	lane := worker.ClaimLane{Name: "export", Slots: 1, Poll: time.Second, Claim: claim}
	background := worker.New(logger, clock.System{}, outbox.New(store, zeroRandom{}, logger), nil, nil, timing, lane)

	err := background.Tick(t.Context(), start)

	if err != nil || !finished.Load() || calls != 1 {
		t.Fatalf("finished: %t, claims: %d, error: %v", finished.Load(), calls, err)
	}
}

func queuedExport(t *testing.T, store *repositories.Store, id byte, verified bool) domain.ExportID {
	t.Helper()
	hash, err := testhasher.New(1).Hash(t.Context(), "fixture")
	if err != nil {
		t.Fatal(err)
	}
	user := repositories.NewUser{
		ID: domain.UserID{id}, Role: domain.RoleStudent, State: domain.AccountUnverified, Email: "pending@example.org",
		PasswordHash: hash, Name: "Student", Language: domain.LanguageEnglish, Timezone: "Europe/Moscow",
		Theme: domain.ThemeSystem, ConsentVersion: "2026-10", ConsentAt: start, CreatedAt: start,
	}
	if verified {
		user.State, user.EmailVerifiedAt, user.Email = domain.AccountActive, &start, "active@example.org"
	}
	repos := store.Repositories()
	if err := repos.Users.Create(t.Context(), user); err != nil {
		t.Fatal(err)
	}
	row, err := repos.Exports.Insert(t.Context(), repositories.NewExport{
		ID: domain.ExportID{id}, User: user.ID, Language: user.Language, Timezone: user.Timezone, RequestedAt: start,
	})
	if err != nil {
		t.Fatal(err)
	}
	return row.ID
}

func claimService(store *repositories.Store, logger *slog.Logger, wall func() time.Time) *export.Service {
	source := clock.System{}
	random := &countingRandom{}
	settings := core.StorageSettings{Endpoint: "http://127.0.0.1", Region: "us-east-1", Bucket: "test"}
	objects := storage.NewS3(settings)
	cleanup := files.New(files.Dependencies{Store: store, Objects: objects, Clock: source, Random: random, Logger: logger})
	deps := export.Dependencies{
		Store: store, Clock: source, Wall: wall, Random: random, Logger: logger, Objects: objects, Cleanup: cleanup,
		Signer: storage.NewPresigner(settings, settings.Endpoint),
	}
	effects := export.NewEffects(deps)
	tutors := tutoring.New(tutoring.Dependencies{Store: store, Clock: source, Random: random, Logger: logger, Exports: effects})
	deps.Passwords = accounts.New(accounts.Dependencies{
		Store: store, Clock: source, Random: random, Logger: logger, Avatars: cleanup, Uploads: cleanup, Tutoring: tutors, Exports: effects,
	})
	return export.New(deps)
}

func TestExportClaimWithoutTickBudgetRetriesAfterIneligibleExport(t *testing.T) {
	store := repositories.NewStore(testdb.New(t).Pool)
	logger := slog.New(slog.DiscardHandler)
	skipped := queuedExport(t, store, 1, false)
	next := queuedExport(t, store, 2, true)
	service := claimService(store, logger, worker.DefaultTiming().Wall)

	claim, err := service.Claim(t.Context(), start, 0)

	if err != nil {
		t.Fatal(err)
	}
	if claim.Export.ID != next {
		t.Fatalf("claimed export %v, want %v", claim.Export.ID, next)
	}
	if _, err := store.Repositories().Exports.ByID(t.Context(), skipped); !errors.Is(err, repositories.ErrNotFound) {
		t.Fatalf("expected the first export to be deleted, got %v", err)
	}
}

func TestTickStopsAfterDeletingAnIneligibleExportAtTheDeadline(t *testing.T) {
	store := repositories.NewStore(testdb.New(t).Pool)
	logger := slog.New(slog.DiscardHandler)
	skipped := queuedExport(t, store, 1, false)
	next := queuedExport(t, store, 2, true)
	timing := worker.DefaultTiming()
	deadline := start.Add(timing.ClaimBudget)
	timing.Wall = func() time.Time {
		_, err := store.Repositories().Exports.ByID(t.Context(), skipped)
		if errors.Is(err, repositories.ErrNotFound) {
			return deadline
		}
		if err != nil {
			t.Fatal(err)
		}
		return start
	}
	service := claimService(store, logger, timing.Wall)
	claim := func(ctx context.Context, now time.Time, slot int) (func(context.Context) error, error) {
		build, err := service.ClaimBuild(ctx, now, slot)
		if build != nil {
			return nil, errClaimRefused
		}
		return nil, err
	}
	lane := worker.ClaimLane{Name: "export", Slots: 1, Poll: time.Second, Claim: claim}
	background := worker.New(logger, clock.System{}, outbox.New(store, zeroRandom{}, logger), nil, nil, timing, lane)

	err := background.Tick(t.Context(), start)

	if err != nil {
		t.Fatal(err)
	}
	if _, err := store.Repositories().Exports.ByID(t.Context(), skipped); !errors.Is(err, repositories.ErrNotFound) {
		t.Fatalf("expected the first export to be deleted, got %v", err)
	}
	row, err := store.Repositories().Exports.ByID(t.Context(), next)
	if err != nil || row.State != domain.ExportQueued || row.BuildID != nil {
		t.Fatalf("next export: state %s, build %v, error %v", row.State, row.BuildID, err)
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
