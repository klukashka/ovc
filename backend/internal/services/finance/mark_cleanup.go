package finance

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

func (s *Service) CleanupRejectedMarks(ctx context.Context, now time.Time) (int64, error) {
	bounded, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	before := now.Add(-30 * 24 * time.Hour)
	var total int64
	var skipped []domain.UserID
	var failures []error
	for {
		tutors, err := s.store.Repositories().Finance.RejectedMarkTutors(bounded, before, skipped)
		if err != nil || len(tutors) == 0 {
			return total, errors.Join(append(failures, err)...)
		}
		for _, tutor := range tutors {
			if err := bounded.Err(); err != nil {
				return total, errors.Join(append(failures, err)...)
			}
			count, err := s.cleanTutorMarks(bounded, tutor, before, now)
			if err != nil || count == 0 {
				skipped = append(skipped, tutor)
				if err != nil {
					failures = append(failures, err)
				}
				continue
			}
			total += count
			s.logger.LogAttrs(ctx, slog.LevelInfo, "finance.marks_cleaned", slog.Int64("count", count))
		}
	}
}

func (s *Service) cleanTutorMarks(ctx context.Context, tutor domain.UserID, before, now time.Time) (int64, error) {
	var count int64
	err := s.store.WithTx(ctx, func(repos repositories.Repositories) error {
		if err := repos.TutorProfiles.Lock(ctx, tutor); err != nil {
			if errors.Is(err, repositories.ErrNotFound) {
				return nil
			}
			return err
		}
		marks, err := repos.Finance.LockRejectedMarks(ctx, tutor, before)
		if err != nil {
			return err
		}
		ids := make([]domain.PaymentMarkID, 0, len(marks))
		for _, mark := range marks {
			ids = append(ids, mark.ID)
		}
		if err := s.removeMarkReceipts(ctx, repos, ids, now); err != nil {
			return err
		}
		if err := repos.Finance.DeleteRejectedMarks(ctx, tutor, ids); err != nil {
			return err
		}
		signals := make([]domain.EntitySignal, 0, len(marks))
		for _, mark := range marks {
			users := []domain.UserID{tutor}
			if mark.Student != nil {
				users = append(users, *mark.Student)
			}
			signals = append(signals, domain.EntitySignal{Users: users, Entity: domain.EntityPaymentMark, ID: domain.EntityID(mark.ID)})
		}
		count = int64(len(marks))
		return repos.Signals.Entities(ctx, signals)
	})
	if err != nil {
		return 0, err
	}
	return count, nil
}
