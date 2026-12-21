package finance

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/domain/schedule"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
)

var (
	ErrReportMonth    = errors.New("invalid report month")
	ErrReportTimezone = errors.New("invalid report timezone")
)

func (s *Service) Report(ctx context.Context, tutor domain.UserID, month string) (schemas.FinanceReport, error) {
	var report schemas.FinanceReport
	first, ok := domain.ParseLocalDate(month + "-01")
	if !ok {
		return report, ErrReportMonth
	}
	err := s.store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		account, err := repos.Users.ByID(ctx, tutor)
		if err != nil {
			return err
		}
		zone, err := time.LoadLocation(account.Timezone)
		if err != nil || account.Timezone == "" || account.Timezone == "Local" {
			return ErrReportTimezone
		}
		now, err := s.clock.InstantWithin(ctx, repos.TestClock)
		if err != nil {
			return err
		}
		current := domain.DateOf(now.In(zone))
		current.Day = 1
		if first.Before(current.AddMonths(-12)) || first.After(current.AddMonths(12)) {
			return ErrReportMonth
		}
		report, err = ReportIn(ctx, repos, tutor, first, current, zone)
		return err
	})
	if errors.Is(err, ErrReportTimezone) {
		s.logger.LogAttrs(ctx, slog.LevelError, "finance.report_failed", slog.String("tutor_id", tutor.String()), slog.String("kind", "invalid_timezone"))
	}
	if err != nil {
		return schemas.FinanceReport{}, scoped(err)
	}
	s.logger.LogAttrs(ctx, slog.LevelInfo, "finance.report_read", slog.String("tutor_id", tutor.String()))
	return report, nil
}

func ReportIn(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, first, current domain.LocalDate, zone *time.Location) (schemas.FinanceReport, error) {
	var report schemas.FinanceReport
	var err error
	previous := first.AddMonths(-1)
	since := schedule.StartInstant(first, domain.LocalTime{}, zone)
	until := schedule.StartInstant(first.AddMonths(1), domain.LocalTime{}, zone)
	report.Current, err = monthFigures(ctx, repos.Finance, tutor, first, since, until)
	if err != nil {
		return report, err
	}
	report.Previous, err = monthFigures(ctx, repos.Finance, tutor, previous, schedule.StartInstant(previous, domain.LocalTime{}, zone), since)
	if err != nil || first.Before(current) {
		return report, err
	}
	lessons, err := repos.Finance.ReportForecast(ctx, tutor, since, until)
	if err != nil {
		return report, err
	}
	report.Forecast = forecast(lessons)
	return report, nil
}

func monthFigures(ctx context.Context, repo repositories.Finance, tutor domain.UserID, first domain.LocalDate, since, until time.Time) (schemas.FinanceMonth, error) {
	entries, err := repo.ReportEntries(ctx, tutor, since, until)
	if err != nil {
		return schemas.FinanceMonth{}, err
	}
	records, err := repo.ReportRecords(ctx, tutor, first, first.AddMonths(1))
	if err != nil {
		return schemas.FinanceMonth{}, err
	}
	lessons, err := repo.ReportLessons(ctx, tutor, since, until)
	if err != nil {
		return schemas.FinanceMonth{}, err
	}
	return schemas.FinanceMonth{
		Month: first.Midnight().Format("2006-01"), Earned: entries.Earned, Received: entries.Received,
		CorrectionsUp: entries.CorrectionsUp, CorrectionsDown: entries.CorrectionsDown,
		OtherIncome: records.OtherIncome, Expenses: records.Expenses, Net: entries.Received + records.OtherIncome - records.Expenses,
		Held: lessons.Held, Cancelled: lessons.Cancelled, LoadMinutes: lessons.LoadMinutes,
	}, nil
}

func forecast(lessons []repositories.ForecastLesson) *schemas.FinanceForecast {
	result := &schemas.FinanceForecast{Lessons: int64(len(lessons))}
	for _, lesson := range lessons {
		if lesson.Status == domain.LessonEnded {
			result.AwaitingCharge++
		}
		price := lessonPrice(lesson.Free, lesson.PriceOverride, lesson.GroupID, lesson.GroupPrice, lesson.CardPrice)
		if price != nil {
			result.Amount += lesson.Billable * *price
		} else if !lesson.Free {
			result.Unpriced++
		}
	}
	return result
}
