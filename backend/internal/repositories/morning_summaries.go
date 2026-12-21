package repositories

import (
	"context"
	"time"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type MorningPage = dbgen.MorningTutorsParams
type MorningClaim = dbgen.ClaimMorningParams

func (r Finance) MorningZones(ctx context.Context) ([]string, error) {
	zones, err := r.queries.MorningZones(ctx)
	return zones, done(err, "list morning summary zones")
}

func (r Finance) MorningTutors(ctx context.Context, page MorningPage) ([]domain.UserID, error) {
	tutors, err := r.queries.MorningTutors(ctx, page)
	return tutors, done(err, "list morning summary tutors")
}

func (r Finance) ClaimMorning(ctx context.Context, claim MorningClaim) (bool, error) {
	rows, err := r.queries.ClaimMorning(ctx, claim)
	return applied(rows, err, "claim morning summary")
}

func (r Finance) MorningContent(ctx context.Context, tutor domain.UserID, local time.Time) ([]string, int64, error) {
	date := local.Format(time.DateOnly)
	start := time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, time.UTC)
	times, err := r.queries.MorningLessonTimes(ctx, dbgen.MorningLessonTimesParams{TutorID: tutor, DayStart: start.Add(-24 * time.Hour), DayEnd: start.Add(48 * time.Hour)})
	if err != nil {
		return nil, 0, done(err, "list morning lesson times")
	}
	var starts []string
	for _, instant := range times {
		at := instant.In(local.Location())
		if at.Format(time.DateOnly) == date {
			starts = append(starts, at.Format("15:04"))
		}
	}
	count, err := r.queries.MorningBelowThreshold(ctx, tutor)
	return starts, count, done(err, "count balances below threshold")
}
