package repositories

import (
	"context"
	"errors"
	"fmt"
	"time"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type VideoHostPhase string

const (
	HostOpen     VideoHostPhase = "open"
	HostDraining VideoHostPhase = "draining"
	HostStopping VideoHostPhase = "stopping"
	HostOff      VideoHostPhase = "off"
	HostStarting VideoHostPhase = "starting"
)

type HostObservation struct {
	Phase     VideoHostPhase
	ChangedAt time.Time
	Revision  int64
	Needed    bool
	Idle      bool
}

var ErrHostChanged = errors.New("video host observation invalidated")

func (s *Store) InspectHost(ctx context.Context, now time.Time, lead time.Duration) (HostObservation, error) {
	return inspectHost(ctx, dbgen.New(s.pool), now, lead)
}

func inspectHost(ctx context.Context, q *dbgen.Queries, now time.Time, lead time.Duration) (HostObservation, error) {
	row, err := q.VideoHostObservation(ctx, dbgen.VideoHostObservationParams{Horizon: now.Add(lead), Cutoff: now.Add(-domain.LessonEndGrace)})
	if err != nil {
		return HostObservation{}, fmt.Errorf("observe video host: %w", err)
	}
	if row.Revision <= 0 || row.Idle == nil {
		return HostObservation{}, ErrHostChanged
	}
	return HostObservation{Phase: VideoHostPhase(row.Phase), Revision: row.Revision, ChangedAt: row.ChangedAt, Needed: row.Needed, Idle: *row.Idle}, nil
}

func (s *Store) MoveHost(ctx context.Context, seen HostObservation, target VideoHostPhase, clock func() time.Time, deadline time.Time, lead time.Duration) error {
	return s.WithTx(ctx, func(r Repositories) error {
		q := r.queries
		if _, err := q.LockVideoHost(ctx); err != nil {
			return fmt.Errorf("lock video host: %w", err)
		}
		now := clock()
		if !now.Before(deadline) {
			return ErrHostChanged
		}
		if target == HostStopping {
			lead += deadline.Sub(now)
		}
		current, err := inspectHost(ctx, q, now, lead)
		if err != nil {
			return err
		}
		if !current.ChangedAt.Equal(seen.ChangedAt) || current.Revision != seen.Revision || current.Phase != seen.Phase || current.Needed != seen.Needed || current.Idle != seen.Idle || !current.permits(target) {
			return ErrHostChanged
		}
		count, err := q.TransitionVideoHost(ctx, dbgen.TransitionVideoHostParams{Expected: string(current.Phase), Target: string(target), Now: now})
		if err != nil {
			return fmt.Errorf("move video host: %w", err)
		}
		if count != 1 {
			return ErrHostChanged
		}
		return nil
	})
}

func (o HostObservation) permits(target VideoHostPhase) bool {
	switch o.Phase {
	case HostOpen:
		return target == HostDraining && o.Idle && !o.Needed
	case HostDraining:
		return target == HostOpen || (target == HostStopping && o.Idle && !o.Needed)
	case HostStopping:
		return target == HostOff
	case HostOff:
		return target == HostStarting
	case HostStarting:
		return target == HostOpen
	}
	return false
}
