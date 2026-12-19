package finance

import (
	"context"
	"errors"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
)

var ErrInvalidCursor = errors.New("invalid finance entry cursor")

const cardPageSize = 30

func (s *Service) GroupPrice(ctx context.Context, tutor domain.UserID, id domain.GroupID) (schemas.GroupPrice, error) {
	price, err := s.store.Repositories().Finance.GroupPrice(ctx, tutor, id)
	return schemas.GroupPrice{DefaultPrice: price}, scoped(err)
}

func (s *Service) Lesson(ctx context.Context, tutor domain.UserID, id domain.LessonID) (schemas.FinanceLesson, error) {
	var result schemas.FinanceLesson
	err := s.store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		price, err := repos.Finance.LessonPrice(ctx, tutor, id)
		if err != nil {
			return err
		}
		result.LessonPrice = schemas.LessonPrice{PriceOverride: price.PriceOverride, Free: price.Free}
		result.PriceEditable = price.Status != domain.LessonCancelled
		rows, err := repos.Finance.AttendanceRows(ctx, tutor, id)
		if err != nil {
			return err
		}
		result.Attendance = make([]schemas.FinanceAttendance, 0, len(rows))
		for _, row := range rows {
			a := row.LessonAttendance
			participant := schemas.FinanceAttendance{
				RelationshipID: a.RelationshipID.String(), DisplayName: row.DisplayName, JoinedVideo: row.JoinedVideo,
				Mark: domain.AttendanceMark(a.Mark), Reason: a.Reason, Handled: a.HandledAt != nil, HandledPrice: a.HandledPrice, HandledFree: a.HandledFree,
			}
			if participant.Handled {
				result.PriceEditable = false
			}
			if row.ChargeEntryID != "" {
				participant.ChargeEntryID = &row.ChargeEntryID
			}
			result.Attendance = append(result.Attendance, participant)
		}
		result.FineableLessons = []schemas.FineableLesson{}
		if price.Status == domain.LessonCancelled {
			result.FineableLessons, err = fineableLessons(ctx, repos.Finance, repositories.FineableScope{TutorID: tutor, ByLesson: true, LessonID: id})
		}
		return err
	})
	return result, scoped(err)
}

func (s *Service) FineableLessons(ctx context.Context, tutor domain.UserID, id domain.RelationshipID) (schemas.FineableLessons, error) {
	var result schemas.FineableLessons
	err := s.store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		if _, err := repos.Finance.Card(ctx, tutor, id); err != nil {
			return err
		}
		lessons, err := fineableLessons(ctx, repos.Finance, repositories.FineableScope{TutorID: tutor, CardID: id})
		result.Lessons = lessons
		return err
	})
	return result, scoped(err)
}

func fineableLessons(ctx context.Context, repo repositories.Finance, scope repositories.FineableScope) ([]schemas.FineableLesson, error) {
	rows, err := repo.FineableLessons(ctx, scope)
	if err != nil {
		return nil, err
	}
	lessons := make([]schemas.FineableLesson, 0, len(rows))
	for _, row := range rows {
		lesson := schemas.FineableLesson{
			LessonID: row.ID.String(), Title: row.Title, StartsAt: row.StartsAt, Group: row.GroupID != nil,
			RelationshipID: row.Participant.String(), DisplayName: row.DisplayName,
		}
		if !row.Free {
			switch {
			case row.PriceOverride != nil:
				lesson.Price = row.PriceOverride
			case lesson.Group:
				lesson.Price = row.GroupPrice
			default:
				lesson.Price = row.DefaultPrice
			}
		}
		if row.Outstanding > 0 {
			lesson.FineAmount = &row.Outstanding
		}
		lessons = append(lessons, lesson)
	}
	return lessons, nil
}

func (s *Service) CardEntries(ctx context.Context, tutor domain.UserID, id domain.RelationshipID, cursor string) (schemas.FinanceEntries, error) {
	var result schemas.FinanceEntries
	err := s.store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		card, err := repos.Finance.Card(ctx, tutor, id)
		if err != nil {
			return err
		}
		var before *domain.LedgerEntryID
		var at time.Time
		if cursor != "" {
			item, ok := domain.ParseUUID[domain.LedgerEntryID](cursor)
			if !ok {
				return ErrInvalidCursor
			}
			at, err = repos.Finance.CursorTime(ctx, tutor, id, item)
			if errors.Is(err, repositories.ErrNotFound) {
				return ErrInvalidCursor
			}
			if err != nil {
				return err
			}
			before = &item
		}
		rows, err := repos.Finance.CardEntries(ctx, tutor, id, before, at, cardPageSize+1)
		if err != nil {
			return err
		}
		if len(rows) > cardPageSize {
			rows = rows[:cardPageSize]
			result.NextCursor = optionalID(&rows[cardPageSize-1].LedgerEntry.ID)
		}
		result.Entries = make([]schemas.FinanceEntry, 0, len(rows))
		for _, row := range rows {
			item := schemas.FinanceEntry{
				LedgerEntry: entry(row.LedgerEntry), LedgerKind: domain.LedgerKind(row.LedgerKind),
				SignedAmount: row.SignedAmount, LessonTitle: row.LessonTitle, ReversedAt: row.ReversalTime,
			}
			if row.UndoTime != nil {
				item.ReversedAt = row.UndoTime
			}
			if item.ReversedAt == nil {
				switch item.Kind {
				case "payment", "correction", "fine":
					item.CanUndo = true
				case "transfer_out":
					item.CanUndo = item.UndoesTransferID == nil && card.RecipientName != nil && card.RecipientEmail != nil
				}
			}
			result.Entries = append(result.Entries, item)
		}
		targets := make(receiptTargets)
		for i := range result.Entries {
			item := &result.Entries[i]
			if item.Kind == "payment" {
				if err := targets.add(item.ID, &item.Receipt); err != nil {
					return err
				}
			}
		}
		return s.populateReceipts(ctx, repos, domain.RoleTutor, tutor, domain.ReferenceLedgerEntry, targets)
	})
	return result, scoped(err)
}
