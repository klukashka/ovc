package videohost

import (
	"time"

	"ovc/backend/internal/domain"
)

const (
	StartLead  = domain.MeetingJoinWindowLead + 10*time.Minute
	IdleWindow = 15 * time.Minute
	MaxAge     = time.Minute
)

type Lesson struct {
	Status          domain.LessonStatus
	StartsAt        time.Time
	DurationMinutes int
}

type Power uint8

const (
	Unknown Power = iota
	Off
	Starting
	Running
	Stopping
	Failed
)

type Action uint8

const (
	Wait Action = iota
	Start
	Drain
	Stop
)

type Snapshot struct {
	ObservedAt     time.Time
	Complete       bool
	Revision       uint64
	Power          Power
	Lessons        []Lesson
	ManualStart    bool
	PreventStop    bool
	Maintenance    bool
	RoomsEmpty     bool
	AdmissionsIdle bool
	Ready          bool
}

type AdmissionFence struct {
	AcquiredAt time.Time
	Held       bool
}

type Decision struct {
	Action    Action
	Alert     bool
	Available bool
}

type Policy struct {
	idleSince  time.Time
	lastSample time.Time
	lastCheck  time.Time
	revision   uint64
	drainAt    time.Time
}

func demand(now time.Time, lessons []Lesson) (needed, valid bool) {
	for _, lesson := range lessons {
		switch lesson.Status {
		case domain.LessonCancelled, domain.LessonEnded:
			continue
		case domain.LessonLive:
			needed = true
		case domain.LessonScheduled:
			if lesson.StartsAt.IsZero() || lesson.DurationMinutes < domain.LessonMinDuration || lesson.DurationMinutes > domain.LessonMaxDuration || lesson.DurationMinutes%domain.LessonDurationStep != 0 {
				return false, false
			}
			end := lesson.StartsAt.Add(time.Duration(lesson.DurationMinutes)*time.Minute + domain.LessonEndGrace)
			if !now.Before(lesson.StartsAt.Add(-StartLead)) && now.Before(end) {
				needed = true
			}
		default:
			return false, false
		}
	}
	return needed, true
}

func (s Snapshot) fresh(now time.Time) bool {
	return s.Complete && s.Revision != 0 && !s.ObservedAt.IsZero() && !s.ObservedAt.After(now) && now.Sub(s.ObservedAt) <= MaxAge
}

func (s Snapshot) idle(needed bool) bool {
	return !needed && !s.ManualStart && !s.Maintenance && !s.PreventStop && s.Power == Running && s.Ready && s.RoomsEmpty && s.AdmissionsIdle
}

func (p *Policy) Observe(now time.Time, s Snapshot) Decision {
	previous := *p
	*p = Policy{}
	needed, valid := demand(now, s.Lessons)
	if !s.fresh(now) || !valid {
		return Decision{Alert: true}
	}
	switch s.Power {
	case Off:
		if needed || s.ManualStart || s.Maintenance {
			return Decision{Action: Start}
		}
		return Decision{}
	case Starting, Stopping:
		return Decision{}
	case Running:
		if !s.Ready {
			return Decision{Alert: true}
		}
	case Unknown, Failed:
		return Decision{Alert: true}
	default:
		return Decision{Alert: true}
	}
	if !s.idle(needed) {
		return Decision{Available: true}
	}
	p.idleSince = now
	p.lastSample = s.ObservedAt
	p.lastCheck = now
	p.revision = s.Revision
	continuous := !now.Before(previous.lastCheck) && now.Sub(previous.lastCheck) <= MaxAge &&
		s.ObservedAt.After(previous.lastSample) && s.ObservedAt.Sub(previous.lastSample) <= MaxAge
	if previous.drainAt.IsZero() && previous.revision == s.Revision && continuous {
		p.idleSince = previous.idleSince
	}
	if s.ObservedAt.Sub(p.idleSince) < IdleWindow {
		return Decision{Available: true}
	}
	p.drainAt = now
	return Decision{Action: Drain}
}

func (p *Policy) ConfirmStop(now time.Time, fence AdmissionFence, s Snapshot) Decision {
	previous := *p
	*p = Policy{}
	if previous.drainAt.IsZero() || !fence.Held || !fence.AcquiredAt.After(previous.drainAt) || now.Sub(previous.lastSample) > MaxAge || !s.ObservedAt.After(fence.AcquiredAt) || !s.fresh(now) {
		return Decision{Alert: true}
	}
	needed, valid := demand(now, s.Lessons)
	if !valid || s.Power != Running || !s.Ready {
		return Decision{Alert: true}
	}
	if previous.revision != s.Revision || !s.idle(needed) {
		return Decision{}
	}
	return Decision{Action: Stop}
}
