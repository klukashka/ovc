package api_test

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/realtime"
)

const (
	stalledWriteTimeout = 750 * time.Millisecond
	stalledFlood        = 240
	stalledFloods       = 8
	stalledPolls        = 20
)

func stalledWriteTiming() realtime.Timing {
	timing := quietTiming()
	timing.WriteTimeout = stalledWriteTimeout
	return timing
}

func newStalledHarness(t *testing.T) (*liveHarness, *manualScheduler) {
	t.Helper()
	return scheduledHarness(t, stalledWriteTiming(), true)
}

func (h *liveHarness) stalledSocket(t *testing.T, token string) *socketClient {
	t.Helper()
	conn, _, err := h.dial(t, originHeader(), h.buffers.smallReceiveDial)
	if err != nil {
		t.Fatal(err)
	}
	stalled := newSocketClient(conn)
	stalled.auth(t, token)
	ctx, cancel := context.WithTimeout(context.Background(), socketDeadline)
	defer cancel()
	if _, ready, err := conn.Read(ctx); err != nil || !strings.Contains(string(ready), `"ready"`) {
		t.Fatalf("no ready frame: %s %v", ready, err)
	}
	return stalled
}

type stalledFlooding struct {
	h         *liveHarness
	scheduler *manualScheduler
	user      domain.UserID
	delivered int
	floods    int
}

func (h *liveHarness) startStalledFlood(t *testing.T, scheduler *manualScheduler, user domain.UserID) *stalledFlooding {
	t.Helper()
	flooding := &stalledFlooding{h: h, scheduler: scheduler, user: user}
	flooding.flood(t)
	h.awaitLogs(t, flooding.delivered, `"realtime.delivery"`, `"kind":"entity"`)
	return flooding
}

func (f *stalledFlooding) flood(t *testing.T) {
	t.Helper()
	f.h.floodEntities(t, f.user, stalledFlood)
	f.floods++
	f.delivered += stalledFlood
}

func (f *stalledFlooding) deliveryRecords() int {
	return f.h.countLogs(`"realtime.delivery"`, `"kind":"entity"`)
}

func (f *stalledFlooding) writesStarted() int {
	return f.scheduler.createdTimers(stalledWriteTimeout)
}

func (f *stalledFlooding) framesQueued() bool {
	return f.writesStarted() <= f.delivered
}

func (f *stalledFlooding) refloodWhenIdle(t *testing.T) bool {
	t.Helper()
	if f.floods >= stalledFloods || f.deliveryRecords() < f.delivered || f.scheduler.pendingTimers(stalledWriteTimeout) > 0 || f.framesQueued() {
		return false
	}
	f.flood(t)
	return true
}

func (f *stalledFlooding) state() string {
	return fmt.Sprintf("floods %d, frames flooded %d, delivery records %d, writes started %d, writes pending %d, %s",
		f.floods, f.delivered, f.deliveryRecords(), f.writesStarted(), f.scheduler.pendingTimers(stalledWriteTimeout), f.h.buffers.report())
}

func (s *manualScheduler) pendingTimer(after time.Duration) *manualTimer {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, timer := range s.timers {
		if !timer.done && timer.after == after {
			return timer
		}
	}
	return nil
}

func (h *liveHarness) awaitStalledWrite(t *testing.T, scheduler *manualScheduler, user domain.UserID) {
	t.Helper()
	flooding := h.startStalledFlood(t, scheduler, user)
	var previous *manualTimer
	samePolls := 0
	h.waitForReporting(t, "a write that stays pending across many polls while frames remain queued", func() bool {
		if flooding.refloodWhenIdle(t) {
			previous = nil
			samePolls = 0
			return false
		}
		pending := scheduler.pendingTimer(stalledWriteTimeout)
		if pending == nil || pending != previous || !flooding.framesQueued() {
			previous = pending
			samePolls = 0
			return false
		}
		samePolls++
		return samePolls >= stalledPolls
	}, flooding.state)
}

func (h *liveHarness) fireWriteTimersUntilClosed(t *testing.T, scheduler *manualScheduler, user domain.UserID) {
	t.Helper()
	flooding := h.startStalledFlood(t, scheduler, user)
	h.waitForReporting(t, "a socket closed by its write timer", func() bool {
		if h.countLogs(`"ws.connection.closed"`) > 0 {
			return true
		}
		if scheduler.pendingTimers(stalledWriteTimeout) > 0 {
			scheduler.advance(stalledWriteTimeout)
			return false
		}
		flooding.refloodWhenIdle(t)
		return false
	}, flooding.state)
}

func TestAStalledWriteClosesWith4429WhenItsTimerFires(t *testing.T) {
	t.Parallel()
	h, scheduler := newStalledHarness(t)
	user, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	h.stalledSocket(t, token)

	h.fireWriteTimersUntilClosed(t, scheduler, user)

	h.awaitLogs(t, 1, `"ws.backpressure.closed"`, `"reason":"write_timeout"`)
	closed := h.countLogs(`"ws.connection.closed"`)
	timedOut := h.countLogs(`"ws.connection.closed"`, `"code":4429`, `"reason":"write_timeout"`)
	if closed != 1 || timedOut != 1 {
		t.Fatalf("closed records %d, of them 4429 write_timeout %d", closed, timedOut)
	}
	if backpressure := h.countLogs(`"ws.backpressure.closed"`); backpressure != 1 {
		t.Fatalf("backpressure records %d", backpressure)
	}
}

func TestAListenerLossDuringAStalledWriteStillSends1012(t *testing.T) {
	t.Parallel()
	h, scheduler := newStalledHarness(t)
	user, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	stalled := h.stalledSocket(t, token)
	h.awaitStalledWrite(t, scheduler, user)

	h.terminateListener(t)

	stalled.expectClose(t, domain.CloseReconnect)
	h.awaitLogs(t, 1, `"ws.connection.closed"`, `"code":1012`)
}

func TestAStalledSocketClosedByAListenerLossIsDroppedWithoutReading(t *testing.T) {
	t.Parallel()
	h, scheduler := newStalledHarness(t)
	user, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	h.stalledSocket(t, token)
	h.awaitStalledWrite(t, scheduler, user)

	h.terminateListener(t)

	h.awaitLogs(t, 1, `"ws.connection.closed"`, `"code":1012`)
	if timers := scheduler.pendingTimers(stalledWriteTimeout); timers != 0 {
		t.Fatalf("the dropped socket's write still holds %d pending write timers", timers)
	}
}
