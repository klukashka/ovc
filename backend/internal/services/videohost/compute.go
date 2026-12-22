package videohost

import (
	"context"
	"log/slog"

	"ovc/backend/internal/adapters/videovm"
	"ovc/backend/internal/core"
)

type Compute interface {
	Inspect(context.Context, core.Secret) (videovm.Status, error)
	Start(context.Context, core.Secret) error
	Stop(context.Context, core.Secret) error
}

var _ Compute = (*videovm.Client)(nil)

type Monitor struct {
	Controller *Controller
	Compute    Compute
	Logger     *slog.Logger
	incident   bool
}

func (m *Monitor) Poll(ctx context.Context, token core.Secret, signals Signals) (Decision, error) {
	status, inspectErr := m.Compute.Inspect(ctx, token)
	switch status {
	case videovm.Active:
		signals.Power = Running
	case videovm.Shutoff:
		signals.Power = Off
	case videovm.Unknown:
		signals.Power = Unknown
	default:
		signals.Power = Unknown
	}
	if inspectErr != nil {
		signals.Complete = false
	}
	decision, err := m.Controller.Sample(ctx, signals)
	if err == nil {
		err = inspectErr
	}
	if err == nil && m.Controller.active {
		switch decision.Action {
		case Start:
			err = m.Compute.Start(ctx, token)
		case Stop:
			err = m.Compute.Stop(ctx, token)
		case Wait, Drain:
		}
	}
	if decision.Action != Wait {
		m.Logger.LogAttrs(ctx, slog.LevelInfo, "video_host.decision", slog.Int("action", int(decision.Action)), slog.Bool("active", m.Controller.active), slog.Bool("success", err == nil))
	}
	if err != nil || decision.Alert {
		if !m.incident {
			m.Logger.LogAttrs(ctx, slog.LevelError, "video_host.incident", slog.String("kind", "host_unavailable"))
		}
		m.incident = true
	} else if m.incident && decision.Available {
		m.Logger.LogAttrs(ctx, slog.LevelInfo, "video_host.recovered")
		m.incident = false
	}
	if err != nil {
		return Decision{Alert: true}, err
	}
	return decision, nil
}
