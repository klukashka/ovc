package videohost

import (
	"testing"
	"time"

	"ovc/backend/internal/repositories"
	"ovc/backend/internal/testdb"
)

func TestVideoHostController(t *testing.T) {
	for _, mode := range []string{"observe", "restart", "emergency", "normal", "early", "monitor", "renewal", "outside"} {
		t.Run(mode, func(t *testing.T) {
			t.Parallel()
			ctx := t.Context()
			store := repositories.NewStore(testdb.New(t).Pool)
			at := time.Date(2030, 1, 1, 0, 0, 0, 0, time.UTC)
			clock := func() time.Time { at = at.Add(time.Microsecond); return at }
			c := NewController(store, mode != "observe", clock)
			signals := Signals{Complete: true, Ready: true, Empty: true, Power: Running, ExclusiveAdmission: true, RenewalProtected: true, MonitorHealthy: true}
			var firstErr error
			step := func() Decision {
				at = at.Add(30 * time.Second)
				signals.ObservedAt = at
				d, err := c.Sample(ctx, signals)
				if err != nil && firstErr == nil {
					firstErr = err
				}
				return d
			}
			var last Decision
			for i := 0; i <= 30; i++ {
				last = step()
			}
			committed := signals.ObservedAt.Add(3 * time.Microsecond)
			if mode == "restart" {
				c = NewController(store, true, clock)
			}
			signals.PreventStop = mode == "emergency"
			signals.MonitorHealthy = mode != "monitor"
			signals.RenewalProtected = mode != "renewal"
			signals.ExclusiveAdmission = mode != "outside"

			captured := c.fence.AcquiredAt
			var confirm Decision
			if mode == "early" {
				signals.ObservedAt = committed.Add(-time.Microsecond)
				at = at.Add(30 * time.Second)
				var sampleErr error
				confirm, sampleErr = c.Sample(ctx, signals)
				if sampleErr != nil {
					firstErr = sampleErr
				}
			} else {
				confirm = step()
			}
			state, err := store.InspectHost(ctx, at, StartLead)

			var retry, off, start, repeated, boot, ready Decision
			if mode == "normal" {
				c = NewController(store, true, clock)
				retry = step()
				signals.Power = Off
				signals.Ready = false
				signals.ManualStart = true
				off, start, repeated = step(), step(), step()
				signals.Power = Running
				boot = step()
				signals.Ready = true
				ready = step()
			}

			if mode == "early" && !captured.Equal(committed) {
				t.Fatal("fence timestamp differs from checked commit time")
			}
			if firstErr != nil {
				t.Fatal(firstErr)
			}
			if err != nil || last.Action != Drain {
				t.Fatalf("drain %v: %v", last, err)
			}
			if mode != "normal" {
				if confirm.Action == Stop || state.Phase != repositories.HostOpen {
					t.Fatal("unexpected stop")
				}
				return
			}
			if confirm.Action != Stop || state.Phase != repositories.HostStopping {
				t.Fatal("missing stop intent")
			}
			if retry.Action != Wait || off.Action != Wait || start.Action != Start || repeated.Action != Wait || boot.Available || !ready.Available {
				t.Fatal("incorrect command reconciliation")
			}
		})
	}
}

func TestVideoHostExpiredStop(t *testing.T) {
	for _, delay := range []int{2, 3, -2, -3} {
		t.Run(time.Duration(delay).String(), func(t *testing.T) {
			t.Parallel()
			ctx := t.Context()
			store := repositories.NewStore(testdb.New(t).Pool)
			at := time.Date(2030, 1, 1, 0, 0, 0, 0, time.UTC)
			calls := 0
			clock := func() time.Time {
				calls++
				if calls == -delay {
					at = at.Add(-time.Second)
				}
				if calls == delay {
					at = at.Add(time.Minute)
				}
				at = at.Add(time.Microsecond)
				return at
			}
			c := NewController(store, true, clock)
			calls = 10
			s := Signals{Complete: true, Ready: true, Empty: true, Power: Running, ExclusiveAdmission: true, RenewalProtected: true, MonitorHealthy: true}
			for i := 0; i <= 30; i++ {
				at = at.Add(30 * time.Second)
				s.ObservedAt = at
				if _, err := c.Sample(ctx, s); err != nil {
					t.Fatal(err)
				}
			}
			at = at.Add(30 * time.Second)
			s.ObservedAt = at
			calls = 0

			decision, err := c.Sample(ctx, s)

			if err == nil || !decision.Alert || decision.Action != Wait {
				t.Fatal("expired stop escaped")
			}
		})
	}
}
