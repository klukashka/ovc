package schedule

import (
	"slices"
	"testing"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

func TestHandOverSplitDate(t *testing.T) {
	t.Parallel()
	at := time.Date(2030, time.March, 10, 22, 0, 0, 0, time.UTC)
	monday := domain.DateOf(at).AddDays(1)
	next := monday.AddDays(7)
	past := at.Add(-time.Hour)
	future := at.Add(time.Hour)
	occurrence := func(id byte, day domain.LocalDate, start time.Time, status domain.LessonStatus) repositories.HandOverOccurrence {
		return repositories.HandOverOccurrence{ID: domain.LessonID{id}, Date: day, StartsAt: start, Status: status, OnSource: true}
	}
	for _, test := range []struct {
		name    string
		lessons []repositories.HandOverOccurrence
		until   domain.LocalDate
		end     *domain.LocalDate
		want    *domain.LocalDate
		moved   []domain.LessonID
		covered int
	}{
		{name: "whole in local dates", lessons: []repositories.HandOverOccurrence{
			occurrence(1, next, future, domain.LessonScheduled),
			occurrence(2, monday, future.Add(time.Hour), domain.LessonScheduled),
		}, want: &monday, moved: []domain.LessonID{{1}, {2}}, covered: 2},
		{name: "later occurrence moved earlier", lessons: []repositories.HandOverOccurrence{
			occurrence(1, monday.AddDays(-7), past, domain.LessonEnded),
			occurrence(2, monday, future, domain.LessonScheduled),
			occurrence(3, next, past, domain.LessonScheduled),
			occurrence(4, next.AddDays(7), future, domain.LessonCancelled),
			occurrence(5, next.AddDays(14), future, domain.LessonLive),
			{ID: domain.LessonID{6}, Date: next.AddDays(21), StartsAt: future, Status: domain.LessonScheduled},
		}, want: &monday, moved: []domain.LessonID{{2}}, covered: 5},
		{name: "none at the boundary", until: monday, end: &monday, lessons: []repositories.HandOverOccurrence{
			occurrence(1, monday, at, domain.LessonScheduled),
		}},
		{name: "open continuation after the boundary", until: monday, want: new(monday.AddDays(1))},
		{name: "unmaterialised Monday in Moscow", until: monday.AddDays(-1), end: &monday, want: &monday},
		{name: "no weekday before the end", until: monday, end: new(monday.AddDays(6))},
		{name: "continuation starts the day after the horizon", until: next.AddDays(-1), end: &next, want: &next},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()
			series := repositories.HandOverSeries{Occurrences: test.lessons}
			series.First, series.EndDate, series.MaterialisedUntil = monday.AddDays(-7), test.end, test.until
			series.Weekdays, series.Timezone, series.Start = []domain.Weekday{1}, "Europe/Moscow", domain.LocalTime{Hour: 2}

			got, err := handOverSplitDate(series, at)

			if err != nil || (got.date == nil) != (test.want == nil) || (got.date != nil && *got.date != *test.want) || got.covered != test.covered || !slices.Equal(got.moved, test.moved) {
				t.Fatalf("split date %v, moved %v, covered %d, error %v", got.date, got.moved, got.covered, err)
			}
		})
	}
}
