package schedule

import (
	"context"
	"errors"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/domain/schedule"
	"ovc/backend/internal/repositories"
)

type HandOver struct {
	Lessons []domain.LessonID
	Series  int
}

func HandOverFutureLessons(
	ctx context.Context, repos repositories.Repositories, tutor domain.UserID, from, to domain.RelationshipID, at time.Time, random core.RandomSource,
) (HandOver, error) {
	series, singles, err := repos.Lessons.LockForHandOver(ctx, tutor, from, at)
	if err != nil {
		return HandOver{}, err
	}
	result := HandOver{Lessons: singles}
	for _, original := range series {
		split, err := handOverSplitDate(original, at)
		if err != nil {
			return HandOver{}, err
		}
		if split.date == nil {
			continue
		}
		if err := repos.Lessons.EndSeriesBefore(ctx, original.ID, *split.date, at); err != nil {
			return HandOver{}, err
		}
		rule := splitValues(original.LockedSeriesForEdit, editChanges{})
		created, err := createSplit(ctx, repos, random, original.LockedSeriesForEdit, rule, *split.date, split.covered, &to, at)
		if err != nil {
			return HandOver{}, err
		}
		if err := handOverMaterials(ctx, repos, tutor, original.ID, created.ID, at); err != nil {
			return HandOver{}, err
		}
		result.Lessons = append(result.Lessons, split.moved...)
		result.Series++
	}
	if err := repos.Lessons.HandOver(ctx, tutor, from, to, at, result.Lessons); err != nil {
		return HandOver{}, err
	}
	return result, nil
}

type handOverSplit struct {
	date    *domain.LocalDate
	covered int
	moved   []domain.LessonID
}

func handOverSplitDate(series repositories.HandOverSeries, at time.Time) (handOverSplit, error) {
	var split handOverSplit
	for _, lesson := range series.Occurrences {
		if !lesson.OnSource || lesson.Status != domain.LessonScheduled || !lesson.StartsAt.After(at) {
			continue
		}
		split.moved = append(split.moved, lesson.ID)
		if split.date == nil || lesson.Date.Before(*split.date) {
			split.date = &lesson.Date
		}
	}
	if split.date != nil {
		for _, lesson := range series.Occurrences {
			if !lesson.Date.Before(*split.date) {
				split.covered++
			}
		}
		return split, nil
	}
	if series.Ended || series.Count != nil || (series.EndDate != nil && !series.EndDate.After(series.MaterialisedUntil)) {
		return split, nil
	}
	zone, err := loadZone(series.Timezone)
	if err != nil {
		return split, err
	}
	first := series.MaterialisedUntil.AddDays(1)
	if series.EndDate == nil {
		split.date = &first
		return split, nil
	}
	continuation := schedule.Series{First: series.First, CycleOrigin: series.CycleOrigin, IntervalWeeks: series.IntervalWeeks, Weekdays: series.Weekdays, EndDate: series.EndDate, Start: series.Start, Zone: zone}
	for _, occurrence := range schedule.DatesBetween(continuation, series.MaterialisedUntil, *series.EndDate) {
		if occurrence.StartsAt.After(at) {
			split.date = &first
			break
		}
	}
	return split, nil
}

func handOverMaterials(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, from, to domain.SeriesID, at time.Time) error {
	added, err := repos.LessonMaterials.CopySeries(ctx, from, to, at)
	if err != nil {
		return err
	}
	retired, err := repos.LessonMaterials.ReplaceForSeries(ctx, tutor, from, nil, at)
	if err != nil {
		return err
	}
	if len(difference(retired.Removed, added)) != 0 || len(difference(added, retired.Removed)) != 0 {
		return errors.New("series references changed during a hand-over")
	}
	return nil
}
