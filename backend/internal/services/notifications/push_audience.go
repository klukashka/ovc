package notifications

import (
	"context"
	"errors"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

func pushTarget(ctx context.Context, repos repositories.Repositories, event domain.PushEvent, recipient domain.UserID, now time.Time) (repositories.LessonForEmail, bool, error) {
	if event.Kind == domain.EventLessonSeriesChanged {
		return seriesPushTarget(ctx, repos, event.Operation, recipient)
	}
	id, err := decodeID[domain.LessonID](event.Lesson)
	if err != nil {
		return repositories.LessonForEmail{}, false, err
	}
	lesson, err := repos.Lessons.ForEmail(ctx, id)
	if errors.Is(err, repositories.ErrNotFound) {
		return lesson, false, nil
	}
	if err != nil || lesson.TutorState != domain.AccountActive {
		return lesson, false, err
	}
	if reminder, found := domain.ReminderKindOf(event.Kind); found {
		if lesson.Status != domain.LessonScheduled || lesson.ScheduleRevision != event.Revision || reminder.Late(lesson.StartsAt, now) {
			return lesson, false, nil
		}
		if lesson.TutorID == recipient {
			return lesson, true, nil
		}
		member, err := inCurrentLessonAudience(ctx, repos, lesson, recipient)
		return lesson, member, err
	}
	if lesson.TutorID == recipient {
		return lesson, false, nil
	}
	switch event.Kind {
	case domain.EventLessonMoved:
		if lesson.Status != domain.LessonScheduled || lesson.ScheduleRevision != event.Revision {
			return lesson, false, nil
		}
		member, err := inCurrentLessonAudience(ctx, repos, lesson, recipient)
		return lesson, member, err
	case domain.EventLessonCancelled:
		if lesson.Status != domain.LessonCancelled {
			return lesson, false, nil
		}
		visible, err := repos.Lessons.StudentNotificationLessons(ctx, recipient, []domain.LessonID{id})
		return lesson, len(visible) != 0, err
	default:
		return lesson, false, domain.PermanentEffect(errUnknownKind)
	}
}

func seriesPushTarget(ctx context.Context, repos repositories.Repositories, operation string, recipient domain.UserID) (repositories.LessonForEmail, bool, error) {
	id, err := decodeID[domain.OperationID](operation)
	if err != nil {
		return repositories.LessonForEmail{}, false, err
	}
	encoded, err := repos.Push.SeriesLessons(ctx, id)
	if errors.Is(err, repositories.ErrNotFound) {
		return repositories.LessonForEmail{}, false, nil
	}
	if err != nil {
		return repositories.LessonForEmail{}, false, err
	}
	var members domain.PushSeriesLessons
	if err := decodePayload(encoded, &members); err != nil {
		return repositories.LessonForEmail{}, false, err
	}
	ids := make([]domain.LessonID, 0, len(members))
	for _, member := range members {
		lesson, err := decodeID[domain.LessonID](member)
		if err != nil {
			return repositories.LessonForEmail{}, false, err
		}
		ids = append(ids, lesson)
	}
	visible, err := repos.Lessons.StudentNotificationLessons(ctx, recipient, ids)
	if err != nil || len(visible) == 0 {
		return repositories.LessonForEmail{}, false, err
	}
	ids = ids[:0]
	for _, lesson := range visible {
		ids = append(ids, lesson.ID)
	}
	ordered, err := repos.Lessons.ForChangeEmail(ctx, ids)
	if err != nil || len(ordered) == 0 {
		return repositories.LessonForEmail{}, false, err
	}
	first, err := repos.Lessons.ForEmail(ctx, ordered[0].ID)
	if errors.Is(err, repositories.ErrNotFound) {
		return first, false, nil
	}
	return first, err == nil && first.TutorID != recipient && first.TutorState == domain.AccountActive, err
}

func lockPushScope(ctx context.Context, repos repositories.Repositories, expected repositories.LessonForEmail, recipient domain.UserID) (bool, error) {
	if err := repos.Push.LockActiveRecipient(ctx, expected.TutorID); err != nil {
		return false, ignoreMissingPushRow(err)
	}
	if expected.RelationshipID != nil {
		if _, err := repos.Lessons.LockRelationship(ctx, expected.TutorID, *expected.RelationshipID); err != nil {
			return false, ignoreMissingPushRow(err)
		}
	}
	if expected.GroupID != nil {
		if err := repos.Push.LockGroupMembership(ctx, *expected.GroupID, recipient); err != nil {
			return false, err
		}
		if _, err := repos.Lessons.LockGroup(ctx, expected.TutorID, *expected.GroupID); err != nil {
			return false, ignoreMissingPushRow(err)
		}
	}
	locked, err := repos.Lessons.LockForJob(ctx, expected.ID)
	if err != nil {
		return false, ignoreMissingPushRow(err)
	}
	return equalPushAudience(locked.RelationshipID, expected.RelationshipID) &&
		equalPushAudience(locked.GroupID, expected.GroupID), nil
}

func equalPushAudience[ID comparable](left, right *ID) bool {
	return left == right || left != nil && right != nil && *left == *right
}

func ignoreMissingPushRow(err error) error {
	if errors.Is(err, repositories.ErrNotFound) {
		return nil
	}
	return err
}
