package tutoring

import (
	"bytes"
	"context"
	"log/slog"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/schedule"
)

type lessonAudience struct {
	links  map[domain.RelationshipID]domain.UserID
	groups map[domain.GroupID][]domain.UserID
}

func (a lessonAudience) of(lesson repositories.EffectLesson) []domain.UserID {
	if lesson.RelationshipID != nil {
		if student, found := a.links[*lesson.RelationshipID]; found {
			return []domain.UserID{student}
		}
		return nil
	}
	if lesson.GroupID != nil {
		return a.groups[*lesson.GroupID]
	}
	return nil
}

func linkAudience(link domain.RelationshipID, student domain.UserID) lessonAudience {
	return lessonAudience{links: map[domain.RelationshipID]domain.UserID{link: student}}
}

func endedLinkAudience(link domain.RelationshipID, student domain.UserID, groups []domain.GroupID) lessonAudience {
	audience := lessonAudience{links: map[domain.RelationshipID]domain.UserID{link: student}, groups: make(map[domain.GroupID][]domain.UserID, len(groups))}
	for _, group := range groups {
		audience.groups[group] = []domain.UserID{student}
	}
	return audience
}

type lessonCancellation struct {
	scope    repositories.EffectScope
	cause    domain.CancelCause
	at       time.Time
	audience lessonAudience
}

type lessonEffects struct {
	tutor     domain.UserID
	cause     domain.CancelCause
	cancelled int
	series    int
	underWay  int
	frozen    int64
}

func (s *Service) endSeries(ctx context.Context, repos repositories.Repositories, scope repositories.EffectScope, at time.Time) (int, error) {
	ended, err := repos.Lessons.EndSeriesForEffect(ctx, scope, at)
	return len(ended), err
}

func (s *Service) cancelLessons(ctx context.Context, repos repositories.Repositories, cancellation lessonCancellation) (lessonEffects, error) {
	effects := lessonEffects{tutor: cancellation.scope.Tutor, cause: cancellation.cause}
	cancelled, err := repos.Lessons.CancelForEffect(ctx, cancellation.scope, cancellation.cause, cancellation.at)
	if err != nil {
		return lessonEffects{}, err
	}
	var ids []domain.LessonID
	var entries []repositories.RosterEntry
	signals := make([]domain.EntitySignal, 0, len(cancelled))
	for _, lesson := range cancelled {
		ids = append(ids, lesson.ID)
		students := cancellation.audience.of(lesson)
		for _, student := range students {
			entries = append(entries, repositories.RosterEntry{Lesson: lesson.ID, Student: student})
		}
		recipients := append([]domain.UserID{cancellation.scope.Tutor}, students...)
		signals = append(signals, domain.EntitySignal{Users: recipients, Entity: domain.EntityLesson, ID: domain.EntityID(lesson.ID)})
	}
	if effects.frozen, err = repos.Lessons.FreezeRosters(ctx, ids, entries, cancellation.at); err != nil {
		return lessonEffects{}, err
	}
	if err := repos.Signals.Entities(ctx, signals); err != nil {
		return lessonEffects{}, err
	}
	effects.cancelled = len(cancelled)
	return effects, nil
}

func (s *Service) closeMeetingsForDeletion(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, audience lessonAudience, at time.Time) error {
	ended, err := repos.Lessons.EndLiveOfTutor(ctx, tutor, at)
	if err != nil {
		return err
	}
	signals := make([]domain.EntitySignal, 0, len(ended))
	for _, lesson := range ended {
		students := audience.of(lesson)
		if lesson.RelationshipID != nil && len(students) != 0 {
			listed, err := repos.Lessons.OnRoster(ctx, lesson.ID, students[0])
			if err != nil {
				return err
			}
			if !listed {
				students = nil
			}
		}
		recipients := append([]domain.UserID{tutor}, students...)
		signals = append(signals, domain.EntitySignal{Users: recipients, Entity: domain.EntityLesson, ID: domain.EntityID(lesson.ID)})
	}
	current, err := repos.Meetings.CurrentOfTutor(ctx, tutor)
	if err != nil {
		return err
	}
	closed := 0
	for _, room := range current {
		cycle, err := core.NewID[domain.OutboxID](s.deps.Random)
		if err != nil {
			return err
		}
		applied, err := repos.CloseTutorMeetingForCleanup(ctx, room, domain.MeetingCloseTutorEnd, cycle, at)
		if err != nil {
			return err
		}
		if applied {
			closed++
		}
	}
	repos.AfterCommit(ctx, func(ctx context.Context) {
		s.deps.Logger.LogAttrs(ctx, slog.LevelInfo, "meeting.closed_for_deletion", slog.String("tutor_id", tutor.String()), slog.Int("lessons", len(ended)), slog.Int("rooms", closed))
	})
	return repos.Signals.Entities(ctx, signals)
}

func (s *Service) freezeUnderWay(
	ctx context.Context, repos repositories.Repositories, tutor domain.UserID, audience lessonAudience, at time.Time, effects *lessonEffects,
) error {
	lessons, err := repos.Lessons.UnderWayOfTutor(ctx, tutor, at)
	if err != nil {
		return err
	}
	var ids []domain.LessonID
	var entries []repositories.RosterEntry
	for _, lesson := range lessons {
		students := audience.of(lesson)
		if len(students) == 0 {
			continue
		}
		effects.underWay++
		ids = append(ids, lesson.ID)
		for _, student := range students {
			entries = append(entries, repositories.RosterEntry{Lesson: lesson.ID, Student: student})
		}
	}
	frozen, err := repos.Lessons.FreezeRosters(ctx, ids, entries, at)
	effects.frozen += frozen
	return err
}

func (s *Service) endLinkLessons(
	ctx context.Context, repos repositories.Repositories, ended repositories.Relationship, student domain.UserID, groups []domain.GroupID,
) (lessonEffects, error) {
	if ended.EndedAt == nil {
		return lessonEffects{}, errEndedWithoutTime
	}
	scope := repositories.EffectScope{Tutor: ended.TutorID, Relationships: []domain.RelationshipID{ended.ID}}
	series, err := s.endSeries(ctx, repos, scope, *ended.EndedAt)
	if err != nil {
		return lessonEffects{}, err
	}
	effects, err := s.cancelLessons(ctx, repos, lessonCancellation{
		scope: scope, cause: domain.CancelRelationshipEnded, at: *ended.EndedAt, audience: linkAudience(ended.ID, student),
	})
	if err != nil {
		return lessonEffects{}, err
	}
	effects.series = series
	err = s.freezeUnderWay(ctx, repos, ended.TutorID, endedLinkAudience(ended.ID, student, groups), *ended.EndedAt, &effects)
	return effects, err
}

func (s *Service) discardLinkLessons(ctx context.Context, repos repositories.Repositories, drop *droppedLink, at time.Time) error {
	if _, err := repos.Lessons.DeleteRosterRowsOfLinks(ctx, []repositories.LinkStudent{drop.link}); err != nil {
		return err
	}
	moved, err := s.handOverLessons(ctx, repos, drop.tutor, drop.link.Relationship, drop.to, nil, at)
	drop.moved = moved
	return err
}

func (s *Service) handOverLessons(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, from, to domain.RelationshipID, student *domain.UserID, at time.Time) ([]domain.LessonID, error) {
	moved, err := schedule.HandOverFutureLessons(ctx, repos, tutor, from, to, at, s.deps.Random)
	if err != nil {
		return nil, err
	}
	if err := repos.Lessons.EraseLeftBehindNotes(ctx, tutor, from); err != nil {
		return nil, err
	}
	recipients := []domain.UserID{tutor}
	cause := "removal"
	if student != nil {
		recipients = append(recipients, *student)
		cause = "merge"
	}
	signals := make([]domain.EntitySignal, 0, len(moved.Lessons))
	for _, lesson := range moved.Lessons {
		signals = append(signals, domain.EntitySignal{Users: recipients, Entity: domain.EntityLesson, ID: domain.EntityID(lesson)})
	}
	if err := repos.Signals.Entities(ctx, signals); err != nil {
		return nil, err
	}
	repos.AfterCommit(ctx, func(ctx context.Context) {
		s.deps.Logger.LogAttrs(ctx, slog.LevelInfo, "lessons.handed_over", slog.String("tutor_id", tutor.String()), slog.String("relationship_id", from.String()), slog.String("to_relationship_id", to.String()), slog.String("cause", cause), slog.Int("count", len(moved.Lessons)), slog.Int("series_split", moved.Series))
	})
	return moved.Lessons, nil
}

func handOverFinance(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, from, to domain.RelationshipID, moved []domain.LessonID, merge bool) error {
	first, second := from, to
	if bytes.Compare(first[:], second[:]) > 0 {
		first, second = second, first
	}
	for _, id := range []domain.RelationshipID{first, second} {
		if err := repos.Finance.EnsureSettings(ctx, tutor, id); err != nil {
			return err
		}
	}
	ledgers, err := repos.Finance.HandOver(ctx, tutor, from, to, moved, merge)
	if err != nil {
		return err
	}
	signals := make([]domain.EntitySignal, 0, len(ledgers))
	for _, id := range ledgers {
		signals = append(signals, domain.EntitySignal{Users: []domain.UserID{tutor}, Entity: domain.EntityLedger, ID: domain.EntityID(id)})
	}
	return repos.Signals.Entities(ctx, signals)
}

func (s *Service) settleDiscardedFinance(ctx context.Context, repos repositories.Repositories, discarded []droppedLink, now time.Time) error {
	for _, drop := range discarded {
		if err := handOverFinance(ctx, repos, drop.tutor, drop.link.Relationship, drop.to, drop.moved, false); err != nil {
			return err
		}
		if len(drop.moved) == 0 {
			continue
		}
		attached, err := repos.Finance.LedgerBalances(ctx, drop.tutor, drop.to)
		if err != nil {
			return err
		}
		if len(attached) == 0 {
			if err := repos.Finance.OpenPrivate(ctx, drop.tutor, drop.to, now, s.deps.Random); err != nil {
				return err
			}
		}
	}
	return nil
}

func (s *Service) logLessonEffects(ctx context.Context, effects ...lessonEffects) {
	for _, effect := range effects {
		if effect.cancelled == 0 && effect.series == 0 && effect.underWay == 0 {
			continue
		}
		s.deps.Logger.LogAttrs(ctx, slog.LevelInfo, "lessons.cancelled_by_effect", slog.String("tutor_id", effect.tutor.String()),
			slog.String("cause", string(effect.cause)), slog.Int("count", effect.cancelled), slog.Int("series_ended", effect.series),
			slog.Int("under_way", effect.underWay), slog.Int64("roster_rows", effect.frozen))
	}
}
