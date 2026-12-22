package videohost

import (
	"context"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/repositories"
)

type Signals struct {
	ObservedAt         time.Time
	Complete           bool
	Power              Power
	Ready              bool
	Empty              bool
	Maintenance        bool
	ManualStart        bool
	PreventStop        bool
	RenewalProtected   bool
	MonitorHealthy     bool
	ExclusiveAdmission bool
}

type Controller struct {
	clock  core.NowFunc
	store  *repositories.Store
	policy Policy
	active bool
	fence  AdmissionFence
}

func NewController(store *repositories.Store, active bool, clock core.NowFunc) *Controller {
	return &Controller{store: store, active: active, clock: clock}
}

const TransitionDeadline = 10 * time.Minute

func (c *Controller) Sample(ctx context.Context, in Signals) (Decision, error) {
	now := c.clock()
	h, err := c.store.InspectHost(ctx, now, StartLead)
	if err != nil {
		c.policy = Policy{}
		return Decision{Alert: true}, err
	}
	if h.Revision <= 0 {
		return Decision{Alert: true}, repositories.ErrHostChanged
	}
	s := Snapshot{ObservedAt: in.ObservedAt, Complete: in.Complete, Revision: uint64(h.Revision), Power: in.Power, Ready: in.Ready,
		ManualStart: in.ManualStart || h.Needed, Maintenance: in.Maintenance, PreventStop: in.PreventStop || !in.RenewalProtected || !in.MonitorHealthy || !in.ExclusiveAdmission,
		RoomsEmpty: in.Empty, AdmissionsIdle: h.Idle}
	if !c.active {
		d := c.policy.Observe(now, s)
		if h.Phase != repositories.HostOpen {
			return Decision{Alert: true}, nil
		}
		return d, nil
	}
	if h.Phase != repositories.HostDraining && (!s.fresh(now) || (h.Phase != repositories.HostOpen && !in.ObservedAt.After(h.ChangedAt))) {
		c.policy = Policy{}
		return Decision{Alert: true}, nil
	}
	switch h.Phase {
	case repositories.HostDraining:
		expiry := c.policy.lastSample.Add(MaxAge)
		d := c.policy.ConfirmStop(now, c.fence, s)
		c.fence = AdmissionFence{}
		if d.Action == Stop {
			return c.move(ctx, h, repositories.HostStopping, now, d, expiry)
		}
		return c.move(ctx, h, repositories.HostOpen, now, d)
	case repositories.HostOpen:
		if in.Power != Running {
			c.policy = Policy{}
			return Decision{Alert: true}, nil
		}
		d := c.policy.Observe(now, s)
		if d.Action != Drain {
			return d, nil
		}
		return c.move(ctx, h, repositories.HostDraining, now, d)
	case repositories.HostStopping:
		if in.Power == Off {
			return c.move(ctx, h, repositories.HostOff, now, Decision{})
		}
	case repositories.HostOff:
		if in.Power != Off {
			return Decision{Alert: true}, nil
		}
		d := c.policy.Observe(now, s)
		if d.Action != Start {
			return d, nil
		}
		return c.move(ctx, h, repositories.HostStarting, now, d)
	case repositories.HostStarting:
		if in.Power == Running && in.Ready {
			return c.move(ctx, h, repositories.HostOpen, now, Decision{Available: true})
		}
	default:
		return Decision{Alert: true}, nil
	}
	return Decision{Alert: in.Power == Unknown || in.Power == Failed || now.Before(h.ChangedAt) || now.Sub(h.ChangedAt) >= TransitionDeadline}, nil
}

func (c *Controller) move(ctx context.Context, h repositories.HostObservation, target repositories.VideoHostPhase, now time.Time, d Decision, expiry ...time.Time) (Decision, error) {
	deadline := now.Add(3 * time.Second)
	if len(expiry) > 0 && expiry[0].Before(deadline) {
		deadline = expiry[0]
	}
	lockedAt := now
	readClock := func() time.Time {
		lockedAt = c.clock()
		if lockedAt.Before(now) {
			return deadline
		}
		return lockedAt
	}
	if err := c.store.MoveHost(ctx, h, target, readClock, deadline, StartLead); err != nil {
		c.policy = Policy{}
		return Decision{Alert: true}, err
	}
	finished := c.clock()
	if !finished.Before(deadline) || finished.Before(lockedAt) || ctx.Err() != nil {
		return Decision{Alert: true}, repositories.ErrHostChanged
	}
	if target == repositories.HostDraining {
		c.fence = AdmissionFence{Held: true, AcquiredAt: finished}
	}
	return d, nil
}
