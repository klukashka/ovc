package testdb

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const acquireDeadline = 10 * time.Second

type claimObserver struct {
	waiting chan<- struct{}
	started func()
}

func (o *claimObserver) TraceAcquireStart(ctx context.Context, pool *pgxpool.Pool, _ pgxpool.TraceAcquireStartData) context.Context {
	if _, bounded := ctx.Deadline(); bounded && o.waiting != nil {
		stats := pool.Stat()
		if stats.AcquiredConns() == stats.MaxConns() {
			select {
			case o.waiting <- struct{}{}:
			default:
			}
		}
	}
	return ctx
}

func (*claimObserver) TraceAcquireEnd(context.Context, *pgxpool.Pool, pgxpool.TraceAcquireEndData) {}

func (o *claimObserver) TraceQueryStart(ctx context.Context, _ *pgx.Conn, data pgx.TraceQueryStartData) context.Context {
	if o.started != nil && strings.HasPrefix(data.SQL, "-- name: ClaimOutbox :many") {
		o.started()
	}
	return ctx
}

func (*claimObserver) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

func NewObservedOutbox(t *testing.T, waiting chan<- struct{}, started func()) *Database {
	t.Helper()
	database := New(t)
	config := database.Pool.Config()
	config.ConnConfig.Tracer = &claimObserver{waiting: waiting, started: started}
	pool, err := pgxpool.NewWithConfig(t.Context(), config)
	if err != nil {
		t.Fatal("could not open observed outbox pool")
	}
	t.Cleanup(pool.Close)
	database.Pool = pool
	return database
}

func (d *Database) HoldAllConnectionsBut(tb testing.TB, left int32) func() {
	tb.Helper()
	count := d.Pool.Config().MaxConns - left
	held := make([]*pgxpool.Conn, 0, count)
	released := false
	release := func() {
		if released {
			return
		}
		released = true
		for _, connection := range held {
			connection.Release()
		}
	}
	tb.Cleanup(release)
	acquiring, cancel := context.WithTimeout(context.Background(), acquireDeadline)
	defer cancel()
	for range count {
		connection, err := d.Pool.Acquire(acquiring)
		if err != nil {
			tb.Fatalf("hold %d of the pool's connections: %v", count, err)
		}
		held = append(held, connection)
	}
	return release
}
