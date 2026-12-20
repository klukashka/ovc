package finance

import (
	"context"
	"errors"
	"log/slog"
	"maps"
	"slices"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

var errLinkChanged = errors.New("charge destination changed")

func (s *Service) CleanupRequests(ctx context.Context, now time.Time) (int64, error) {
	return s.store.Repositories().Finance.CleanupRequests(ctx, now.Add(-30*24*time.Hour))
}

func (s *Service) Charge(ctx context.Context, now time.Time) (int64, error) {
	pending, err := s.store.Repositories().Finance.PendingCharges(ctx)
	if err != nil {
		return 0, err
	}
	var count int64
	for len(pending) > 0 {
		first := pending[0]
		var cards []domain.RelationshipID
		for len(pending) > 0 && pending[0].LessonID == first.LessonID {
			cards = append(cards, pending[0].RelationshipID)
			pending = pending[1:]
		}
		for attempt := range 2 {
			var processed int64
			var posted []repositories.LedgerEntry
			err = s.store.WithTx(ctx, func(repos repositories.Repositories) error {
				n, entries, err := s.chargeLesson(ctx, repos, first.TutorID, first.LessonID, cards, now)
				processed, posted = n, entries
				return err
			})
			if errors.Is(err, errLinkChanged) {
				if attempt == 1 {
					s.logger.LogAttrs(ctx, slog.LevelDebug, "finance.charge_deferred", slog.String("lesson_id", first.LessonID.String()))
				}
				continue
			}
			if err != nil {
				return count, err
			}
			s.logEntries(ctx, posted)
			count += processed
			break
		}
	}
	return count, nil
}

func (s *Service) chargeLesson(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, lesson domain.LessonID, cards []domain.RelationshipID, now time.Time) (int64, []repositories.LedgerEntry, error) {
	if err := repos.Finance.ShareProfile(ctx, tutor); err != nil {
		if errors.Is(err, repositories.ErrNotFound) {
			return 0, nil, nil
		}
		return 0, nil, err
	}
	account, err := repos.Users.ByID(ctx, tutor)
	if errors.Is(err, repositories.ErrNotFound) || err == nil && account.State == domain.AccountDeleted {
		return 0, nil, nil
	}
	if err != nil {
		return 0, nil, err
	}
	rows, err := s.lockAttendance(ctx, repos, tutor, lesson, cards)
	if err != nil {
		return 0, nil, err
	}
	rows = slices.DeleteFunc(rows, func(row repositories.Attendance) bool {
		return row.HandledAt != nil || row.Lesson.Status != domain.LessonEnded
	})
	if len(rows) == 0 {
		return 0, nil, nil
	}
	books, err := lockBooks(ctx, repos.Finance, rows)
	if err != nil {
		return 0, nil, err
	}
	var entries []repositories.LedgerEntry
	for _, row := range rows {
		row.HandledAt = &now
		row.HandledFree = row.Lesson.Free
		row.HandledPrice = lessonPrice(row.Lesson.Free, row.Lesson.PriceOverride, row.Lesson.GroupID, row.Lesson.GroupPrice, books.settings[row.RelationshipID].DefaultPrice)
		if err := repos.Finance.Handle(ctx, row); err != nil {
			return 0, nil, err
		}
		if billable(row) {
			charge, err := s.chargeParticipant(ctx, repos.Finance, books, row, nil, now)
			if err != nil {
				return 0, nil, err
			}
			entries = append(entries, charge)
		}
	}
	return int64(len(rows)), entries, signalEntries(ctx, repos, tutor, entries)
}

func (s *Service) lockAttendance(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, lesson domain.LessonID, cards []domain.RelationshipID) ([]repositories.Attendance, error) {
	destinations, err := lockLinks(ctx, repos, tutor, cards)
	if err != nil {
		return nil, err
	}
	rows, err := repos.Finance.LockAttendance(ctx, tutor, lesson, cards)
	if err != nil {
		return nil, err
	}
	if len(rows) == 0 {
		return nil, ErrNotEditable
	}
	for i := range rows {
		rows[i].Destination = destinations[rows[i].RelationshipID]
	}
	return rows, nil
}

func lockLinks(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, cards []domain.RelationshipID) (map[domain.RelationshipID]domain.RelationshipID, error) {
	links, err := repos.Finance.ChargeLinks(ctx, tutor, cards)
	if err != nil {
		return nil, err
	}
	for _, card := range cards {
		if _, ok := links[card]; !ok {
			return nil, repositories.ErrNotFound
		}
	}
	if err := repos.Finance.LockChargeLinks(ctx, tutor, slices.Collect(maps.Keys(links))); err != nil {
		return nil, err
	}
	current, err := repos.Finance.ChargeLinks(ctx, tutor, cards)
	if err != nil {
		return nil, err
	}
	for id, previous := range links {
		link, ok := current[id]
		if !ok || link.State != previous.State || link.Attachment != previous.Attachment || !sameValue(link.SuccessorID, previous.SuccessorID) {
			return nil, errLinkChanged
		}
	}
	destinations := make(map[domain.RelationshipID]domain.RelationshipID)
	for _, card := range cards {
		id := card
		for hops := 0; ; hops++ {
			link, ok := links[id]
			if !ok {
				return nil, repositories.ErrNotFound
			}
			if link.SuccessorID == nil {
				destinations[card] = id
				break
			}
			if hops >= len(links) {
				return nil, errors.New("cycle in finance successors")
			}
			id = *link.SuccessorID
		}
	}
	return destinations, nil
}

func lessonPrice(free bool, override *int64, group *domain.GroupID, groupPrice, cardPrice *int64) *int64 {
	switch {
	case free:
		return nil
	case override != nil:
		return override
	case group != nil:
		return groupPrice
	default:
		return cardPrice
	}
}
