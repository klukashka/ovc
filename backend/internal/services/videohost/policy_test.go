package videohost

import (
	"testing"
	"time"

	"ovc/backend/internal/domain"
)

func sample(at time.Time) Snapshot {
	return Snapshot{ObservedAt: at, Complete: true, Revision: 1, Power: Running, RoomsEmpty: true, AdmissionsIdle: true, Ready: true}
}

func TestLessonWindow(t *testing.T) {
	start := time.Date(2030, 1, 1, 0, 10, 0, 0, time.UTC)
	tests := []struct {
		name   string
		status domain.LessonStatus
		offset time.Duration
		want   Decision
	}{
		{"early", domain.LessonScheduled, -20*time.Minute - time.Nanosecond, Decision{}},
		{"preheat", domain.LessonScheduled, -20 * time.Minute, Decision{Action: Start}},
		{"join", domain.LessonScheduled, -10 * time.Minute, Decision{Action: Start}},
		{"grace", domain.LessonScheduled, 90*time.Minute - time.Nanosecond, Decision{Action: Start}},
		{"expired", domain.LessonScheduled, 90 * time.Minute, Decision{}},
		{"cancelled", domain.LessonCancelled, 0, Decision{}},
		{"ended", domain.LessonEnded, 0, Decision{}},
		{"still live", domain.LessonLive, 2 * time.Hour, Decision{Action: Start}},
		{"unknown", domain.LessonStatus("unknown"), 0, Decision{Alert: true}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			var policy Policy
			now := start.Add(tc.offset)
			s := sample(now)
			s.Power = Off
			s.Ready = false
			s.Lessons = []Lesson{{Status: domain.LessonCancelled}, {Status: tc.status, StartsAt: start, DurationMinutes: 60}}

			got := policy.Observe(now, s)

			if got != tc.want {
				t.Fatalf("got %+v, want %+v", got, tc.want)
			}
		})
	}
}

func TestHostSignals(t *testing.T) {
	now := time.Date(2030, 1, 1, 0, 0, 0, 0, time.UTC)
	tests := []struct {
		name   string
		change func(*Snapshot)
		want   Decision
	}{
		{"manual", func(s *Snapshot) { s.Power = Off; s.ManualStart = true }, Decision{Action: Start}},
		{"maintenance", func(s *Snapshot) { s.Power = Off; s.Maintenance = true }, Decision{Action: Start}},
		{"hold does not start", func(s *Snapshot) { s.Power = Off; s.PreventStop = true }, Decision{}},
		{"starting", func(s *Snapshot) { s.Power = Starting; s.ManualStart = true }, Decision{}},
		{"stopping", func(s *Snapshot) { s.Power = Stopping }, Decision{}},
		{"failed", func(s *Snapshot) { s.Power = Failed }, Decision{Alert: true}},
		{"unexpected state", func(s *Snapshot) { s.Power = Power(99) }, Decision{Alert: true}},
		{"unknown", func(s *Snapshot) { s.Power = Unknown }, Decision{Alert: true}},
		{"not ready", func(s *Snapshot) { s.Ready = false }, Decision{Alert: true}},
		{"invalid duration", func(s *Snapshot) {
			s.Lessons = []Lesson{{Status: domain.LessonScheduled, StartsAt: now, DurationMinutes: 0}}
		}, Decision{Alert: true}},
		{"stale", func(s *Snapshot) { s.ObservedAt = now.Add(-MaxAge - time.Second) }, Decision{Alert: true}},
		{"future", func(s *Snapshot) { s.ObservedAt = now.Add(time.Second) }, Decision{Alert: true}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			var policy Policy
			s := sample(now)
			tc.change(&s)

			got := policy.Observe(now, s)

			if got != tc.want {
				t.Fatalf("got %+v, want %+v", got, tc.want)
			}
		})
	}
}

func idleUntil(end time.Time) Policy {
	var p Policy
	for at := end.Add(-IdleWindow); at.Before(end); at = at.Add(30 * time.Second) {
		p.Observe(at, sample(at))
	}
	return p
}

func TestDrainNeedsContinuousIdle(t *testing.T) {
	now := time.Date(2030, 1, 1, 1, 0, 0, 0, time.UTC)
	tests := []struct {
		name   string
		change func(*Snapshot)
	}{
		{"occupied", func(s *Snapshot) { s.RoomsEmpty = false }},
		{"joining", func(s *Snapshot) { s.AdmissionsIdle = false }},
		{"unobserved", func(s *Snapshot) { s.Complete = false }},
		{"hold", func(s *Snapshot) { s.PreventStop = true }},
		{"changed", func(s *Snapshot) { s.Revision++ }},
		{"replayed", func(s *Snapshot) { s.ObservedAt = now.Add(-30 * time.Second) }},
		{"lesson", func(s *Snapshot) {
			s.Lessons = []Lesson{{Status: domain.LessonScheduled, StartsAt: now.Add(StartLead), DurationMinutes: 45}}
		}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			p := idleUntil(now)
			s := sample(now)
			tc.change(&s)
			next := now.Add(30 * time.Second)

			interrupted := p.Observe(now, s)
			resumed := p.Observe(next, sample(next))

			if interrupted.Action != Wait || resumed.Action != Wait {
				t.Fatal("interrupted idle interval allowed a shutdown")
			}
		})
	}
}

func TestStopRequiresLockedRecheck(t *testing.T) {
	now := time.Date(2030, 1, 1, 1, 0, 0, 0, time.UTC)
	tests := []struct {
		name   string
		change func(*Snapshot, *AdmissionFence)
		want   Action
	}{
		{"confirmed", func(*Snapshot, *AdmissionFence) {}, Stop},
		{"lost lock", func(_ *Snapshot, f *AdmissionFence) { f.Held = false }, Wait},
		{"before lock", func(s *Snapshot, f *AdmissionFence) { s.ObservedAt = f.AcquiredAt }, Wait},
		{"joining", func(s *Snapshot, _ *AdmissionFence) { s.AdmissionsIdle = false }, Wait},
		{"new room", func(s *Snapshot, _ *AdmissionFence) { s.RoomsEmpty = false }, Wait},
		{"new revision", func(s *Snapshot, _ *AdmissionFence) { s.Revision++ }, Wait},
		{"override", func(s *Snapshot, _ *AdmissionFence) { s.PreventStop = true }, Wait},
		{"maintenance", func(s *Snapshot, _ *AdmissionFence) { s.Maintenance = true }, Wait},
		{"manual", func(s *Snapshot, _ *AdmissionFence) { s.ManualStart = true }, Wait},
		{"missing data", func(s *Snapshot, _ *AdmissionFence) { s.Complete = false }, Wait},
		{"unavailable", func(s *Snapshot, _ *AdmissionFence) { s.Ready = false }, Wait},
		{"new lesson", func(s *Snapshot, _ *AdmissionFence) { s.Lessons = []Lesson{{Status: domain.LessonLive}} }, Wait},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			p := idleUntil(now)
			check := now.Add(2 * time.Second)
			s := sample(check)
			fence := AdmissionFence{AcquiredAt: now.Add(time.Second), Held: true}
			tc.change(&s, &fence)

			before := p.Observe(now.Add(-time.Nanosecond), sample(now.Add(-time.Nanosecond)))
			first := p.Observe(now, sample(now))
			final := p.ConfirmStop(check, fence, s)
			replay := p.ConfirmStop(check, fence, s)

			if before.Action != Wait || first.Action != Drain || final.Action != tc.want || replay.Action != Wait {
				t.Fatalf("actions %v %v %v %v", before, first, final, replay)
			}
		})
	}
}

func TestLateDrainCannotUseAnEarlierLock(t *testing.T) {
	at := time.Date(2030, 1, 1, 1, 0, 0, 0, time.UTC)
	p := idleUntil(at)
	fence := AdmissionFence{AcquiredAt: at.Add(time.Second), Held: true}
	check := at.Add(3 * time.Second)

	request := p.Observe(at.Add(2*time.Second), sample(at))
	result := p.ConfirmStop(check, fence, sample(check))

	if request.Action != Drain || result.Action != Wait || !result.Alert {
		t.Fatal("accepted a lock acquired before drain")
	}
}

func TestIdleGapAndExpiredDrain(t *testing.T) {
	at := time.Date(2030, 1, 1, 1, 0, 0, 0, time.UTC)
	gap := idleUntil(at)
	expired := idleUntil(at)
	late := at.Add(MaxAge + time.Second)
	fence := AdmissionFence{AcquiredAt: at.Add(time.Second), Held: true}

	afterGap := gap.Observe(late, sample(late))
	drain := expired.Observe(at, sample(at))
	result := expired.ConfirmStop(late, fence, sample(late))

	if afterGap.Action != Wait || drain.Action != Drain || result.Action != Wait || !result.Alert {
		t.Fatal("missed observation did not invalidate shutdown")
	}
}

func TestClockRegressionInvalidatesIdle(t *testing.T) {
	at := time.Date(2030, 1, 1, 1, 0, 0, 0, time.UTC)
	p := idleUntil(at)
	delayed := sample(at.Add(-20 * time.Second))
	check := at.Add(2 * time.Second)
	fence := AdmissionFence{Held: true, AcquiredAt: at.Add(time.Second)}

	p.Observe(at.Add(10*time.Second), delayed)
	drain := p.Observe(at, sample(at))
	result := p.ConfirmStop(check, fence, sample(check))

	if drain.Action != Wait || result.Action != Wait {
		t.Fatalf("clock regression allowed actions %v and %v", drain.Action, result.Action)
	}
}
