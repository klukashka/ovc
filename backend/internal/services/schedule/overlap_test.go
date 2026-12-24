package schedule

import (
	"testing"
	"time"

	"ovc/backend/internal/domain/schedule"
)

func TestOverlapWindowsSkipEmptyYearsAndCombineNeighbouringDates(t *testing.T) {
	t.Parallel()
	day := func(year, day int) schedule.Interval {
		start := time.Date(year, time.March, day, 10, 0, 0, 0, time.UTC)
		return schedule.Interval{Start: start, End: start.Add(time.Hour)}
	}

	windows := overlapWindows([]schedule.Interval{day(9000, 1), day(2030, 3), day(2030, 1)})

	if len(windows) != 2 || windows[0].last != windows[0].first.AddDays(4) || windows[1].last != windows[1].first.AddDays(2) {
		t.Fatalf("windows %v", windows)
	}
}
