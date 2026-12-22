package videohost

import (
	"bytes"
	"context"
	"log/slog"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/adapters/videovm"
	"ovc/backend/internal/core"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/testdb"
)

type simulatedCompute struct {
	state         videovm.Status
	starts, stops int
}

func (v *simulatedCompute) Inspect(context.Context, core.Secret) (videovm.Status, error) {
	if v.state == videovm.Unknown {
		return v.state, videovm.ErrUnavailable
	}
	return v.state, nil
}
func (v *simulatedCompute) Stop(context.Context, core.Secret) error {
	v.stops++
	v.state = videovm.Unknown
	return videovm.ErrUnavailable
}
func (v *simulatedCompute) Start(context.Context, core.Secret) error {
	v.starts++
	v.state = videovm.Active
	return nil
}

func TestVideoHostMonitor(t *testing.T) {
	for _, mode := range []string{"active", "observe"} {
		t.Run(mode, func(t *testing.T) {
			t.Parallel()
			at := time.Date(2030, 1, 1, 0, 0, 0, 0, time.UTC)
			store := repositories.NewStore(testdb.New(t).Pool)
			cloud := &simulatedCompute{state: videovm.Active}
			var log bytes.Buffer
			m := Monitor{Controller: NewController(store, mode == "active", func() time.Time { at = at.Add(time.Microsecond); return at }), Compute: cloud, Logger: slog.New(slog.NewJSONHandler(&log, nil))}
			s := Signals{Complete: true, Ready: true, Empty: true, ExclusiveAdmission: true, MonitorHealthy: true, RenewalProtected: true}
			failures := 0
			step := func() {
				at = at.Add(30 * time.Second)
				s.ObservedAt = at
				if _, err := m.Poll(t.Context(), core.NewSecret("synthetic-value"), s); err != nil {
					failures++
				}
			}

			for i := 0; i < 34; i++ {
				step()
			}
			cloud.state = videovm.Shutoff
			s.ManualStart = true
			step()
			step()
			step()
			step()

			if strings.Contains(log.String(), "synthetic-value") {
				t.Fatal("secret in log")
			}
			if mode == "observe" {
				if failures != 0 || cloud.starts != 0 || cloud.stops != 0 {
					t.Fatal("unexpected observation side effects")
				}
			} else if failures != 3 || cloud.starts != 1 || cloud.stops != 1 || strings.Count(log.String(), "video_host.incident") != 1 || strings.Count(log.String(), "video_host.recovered") != 1 || !strings.Contains(log.String(), "host_unavailable") {
				t.Fatalf("failed reconciliation: %d %d %d", failures, cloud.starts, cloud.stops)
			}
		})
	}
}
