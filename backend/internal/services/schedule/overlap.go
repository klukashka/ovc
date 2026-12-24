package schedule

import (
	"context"
	"slices"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/domain/schedule"
	"ovc/backend/internal/repositories"
)

func minutes(count int) time.Duration {
	return time.Duration(count) * time.Minute
}

type overlapExclusions struct {
	lessons map[domain.LessonID]bool
	series  map[domain.SeriesID]bool
}

func checkOverlap(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, durationMinutes int, occurrences []schedule.Occurrence) error {
	candidates := make([]schedule.Interval, 0, len(occurrences))
	for _, occurrence := range occurrences {
		candidates = append(candidates, schedule.Interval{Start: occurrence.StartsAt, End: occurrence.StartsAt.Add(minutes(durationMinutes))})
	}
	return checkIntervals(ctx, repos, tutor, candidates, overlapExclusions{})
}

func checkIntervals(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, candidates []schedule.Interval, excluded overlapExclusions) error {
	if len(candidates) == 0 {
		return nil
	}
	from, to := candidates[0].Start, candidates[0].End
	for _, candidate := range candidates {
		from, to = minTime(from, candidate.Start), maxTime(to, candidate.End)
	}
	existing, err := existingIntervals(ctx, repos, tutor, from, to, candidates, excluded)
	if err != nil {
		return err
	}
	found := schedule.Overlapping(candidates, existing)
	if len(found) == 0 {
		return nil
	}
	refusal := &OverlapError{}
	for index, interval := range found {
		if index == domain.OverlapListLimit {
			refusal.More = len(found) - domain.OverlapListLimit
			break
		}
		refusal.Lessons = append(refusal.Lessons, Conflict{Title: interval.Title, StartsAt: interval.Start.UTC(), EndsAt: interval.End.UTC()})
	}
	return refusal
}

func minTime(a time.Time, b time.Time) time.Time {
	if b.Before(a) {
		return b
	}
	return a
}

func maxTime(a time.Time, b time.Time) time.Time {
	if b.After(a) {
		return b
	}
	return a
}

func existingIntervals(
	ctx context.Context, repos repositories.Repositories, tutor domain.UserID, from time.Time, to time.Time, candidates []schedule.Interval, excluded overlapExclusions,
) ([]schedule.Interval, error) {
	lessons, err := repos.Lessons.ForOverlap(ctx, tutor, from, to)
	if err != nil {
		return nil, err
	}
	intervals := make([]schedule.Interval, 0, len(lessons))
	for _, lesson := range lessons {
		if excluded.lessons[lesson.ID] {
			continue
		}
		start := lesson.StartsAt.UTC()
		intervals = append(intervals, schedule.Interval{Start: start, End: start.Add(minutes(int(lesson.DurationMinutes))), Title: lesson.Title})
	}
	firstDate := domain.DateOf(from.UTC()).AddDays(-1)
	lastDate := domain.DateOf(to.UTC()).AddDays(1)
	beyond, err := repos.Lessons.SeriesBeyondHorizon(ctx, tutor, firstDate, lastDate)
	if err != nil {
		return nil, err
	}
	windows := overlapWindows(candidates)
	for _, series := range beyond {
		if excluded.series[series.ID] {
			continue
		}
		zone, err := loadZone(series.Timezone)
		if err != nil {
			return nil, err
		}
		rule := schedule.Series{CycleOrigin: series.CycleOrigin, IntervalWeeks: series.IntervalWeeks, Weekdays: series.Weekdays, First: series.First, EndDate: series.EndDate, Start: series.Start, Zone: zone}
		for _, window := range windows {
			if err := ctx.Err(); err != nil {
				return nil, err
			}
			for _, occurrence := range schedule.DatesBetween(rule, maxDate(series.MaterialisedUntil, window.first.AddDays(-1)), window.last) {
				intervals = append(intervals, schedule.Interval{
					Start: occurrence.StartsAt, End: occurrence.StartsAt.Add(minutes(int(series.DurationMinutes))), Title: series.Title,
				})
			}
		}
	}
	return intervals, nil
}

func maxDate(a domain.LocalDate, b domain.LocalDate) domain.LocalDate {
	if b.After(a) {
		return b
	}
	return a
}

type overlapWindow struct{ first, last domain.LocalDate }

func overlapWindows(candidates []schedule.Interval) []overlapWindow {
	sorted := slices.Clone(candidates)
	slices.SortFunc(sorted, func(a, b schedule.Interval) int { return a.Start.Compare(b.Start) })
	var windows []overlapWindow
	for _, candidate := range sorted {
		first := domain.DateOf(candidate.Start.UTC()).AddDays(-1)
		last := domain.DateOf(candidate.End.UTC()).AddDays(1)
		if len(windows) == 0 || first.After(windows[len(windows)-1].last) {
			windows = append(windows, overlapWindow{first: first, last: last})
		} else {
			prev := &windows[len(windows)-1]
			prev.last = maxDate(prev.last, last)
		}
	}
	return windows
}
