package worker

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"ovc/backend/internal/core"
)

type ClaimLane struct {
	Name  string
	Slots int
	Poll  time.Duration
	Claim func(ctx context.Context, now time.Time, slot int) (func(context.Context) error, error)
}

type claimResult struct {
	slot int
	err  error
}

type claimLoop struct {
	worker  *Worker
	lane    ClaimLane
	free    chan int
	done    chan claimResult
	running int
}

func newClaimLoop(w *Worker, lane ClaimLane) *claimLoop {
	loop := &claimLoop{worker: w, lane: lane, free: make(chan int, lane.Slots), done: make(chan claimResult, lane.Slots)}
	for slot := range lane.Slots {
		loop.free <- slot
	}
	return loop
}

func (l *claimLoop) start(ctx context.Context, now time.Time) (started bool, err error) {
	var slot int
	select {
	case slot = <-l.free:
	default:
		return false, nil
	}
	defer func() {
		if !started {
			l.free <- slot
		}
	}()
	if err := ctx.Err(); err != nil {
		return false, err
	}
	build, err := l.lane.Claim(ctx, now, slot)
	if err != nil || build == nil {
		return false, err
	}
	result := core.Run(ctx, l.worker.logger, "worker-claim-"+l.lane.Name, func() error { return build(ctx) })
	l.running++
	core.Go(ctx, l.worker.logger, "worker-claim-result-"+l.lane.Name, func(context.Context) {
		l.done <- claimResult{slot: slot, err: <-result}
	})
	return true, nil
}

func (l *claimLoop) report(ctx context.Context, result claimResult) {
	l.running--
	l.free <- result.slot
	l.logFailure(ctx, result.err)
}

func (l *claimLoop) finish(ctx context.Context, cancel context.CancelFunc) {
	cancel()
	for l.inFlight() > 0 {
		l.report(ctx, <-l.done)
	}
}

func (l *claimLoop) logFailure(ctx context.Context, err error) {
	if err != nil {
		l.worker.logger.LogAttrs(context.WithoutCancel(ctx), slog.LevelError, "worker.claim_lane.failed", slog.String("lane", l.lane.Name), slog.String("kind", core.ErrorKind(err)))
	}
}

func (l *claimLoop) inFlight() int {
	return l.running
}

func (w *Worker) drainClaimLanes(ctx context.Context, now time.Time) error {
	var failures error
	for _, lane := range w.claimLanes {
		if err := w.drainClaimLane(ctx, now, lane); err != nil {
			failures = errors.Join(failures, err)
		}
		if ctx.Err() != nil {
			break
		}
	}
	return failures
}

func (w *Worker) drainClaimLane(ctx context.Context, now time.Time, lane ClaimLane) error {
	loop := newClaimLoop(w, lane)
	builds, cancel := context.WithCancel(ctx)
	defer loop.finish(ctx, cancel)
	for {
		if err := ctx.Err(); err != nil {
			return err
		}
		started, err := loop.start(builds, now)
		if err != nil {
			return err
		}
		if started {
			continue
		}
		if loop.inFlight() == 0 {
			return nil
		}
		loop.report(ctx, <-loop.done)
	}
}

func (w *Worker) runClaimLane(stop context.Context, lane ClaimLane) error {
	loop := newClaimLoop(w, lane)
	builds, cancelBuilds := context.WithCancel(stop)
	defer loop.finish(stop, cancelBuilds)
	timer := time.NewTimer(0)
	defer timer.Stop()
	for {
		select {
		case <-stop.Done():
			return nil
		case result := <-loop.done:
			loop.report(stop, result)
			timer.Reset(0)
		case <-timer.C:
			now, err := w.clock.Instant(stop)
			if err != nil {
				if stop.Err() != nil {
					return nil
				}
				return err
			}
			started, err := loop.start(builds, now)
			if err != nil && stop.Err() == nil {
				loop.logFailure(stop, err)
			}
			delay := lane.Poll
			if started {
				delay = 0
			}
			timer.Reset(delay)
		}
	}
}
