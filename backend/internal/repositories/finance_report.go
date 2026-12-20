package repositories

import (
	"context"
	"time"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type ForecastLesson = dbgen.ReportForecastRow

func (r Finance) ReportEntries(ctx context.Context, tutor domain.UserID, since, until time.Time) (dbgen.ReportEntriesRow, error) {
	return r.queries.ReportEntries(ctx, dbgen.ReportEntriesParams{TutorID: tutor, Since: since, Until: until})
}

func (r Finance) ReportLessons(ctx context.Context, tutor domain.UserID, since, until time.Time) (dbgen.ReportLessonsRow, error) {
	return r.queries.ReportLessons(ctx, dbgen.ReportLessonsParams{TutorID: tutor, Since: since, Until: until})
}

func (r Finance) ReportForecast(ctx context.Context, tutor domain.UserID, since, until time.Time) ([]ForecastLesson, error) {
	return r.queries.ReportForecast(ctx, dbgen.ReportForecastParams{TutorID: tutor, Since: since, Until: until})
}

func (r Finance) ReportRecords(ctx context.Context, tutor domain.UserID, since, until domain.LocalDate) (dbgen.ReportRecordsRow, error) {
	return r.queries.ReportRecords(ctx, dbgen.ReportRecordsParams{TutorID: tutor, FirstDay: pgDate(since), NextMonth: pgDate(until)})
}
