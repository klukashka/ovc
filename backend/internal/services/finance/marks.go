package finance

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"log/slog"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
)

var (
	ErrIdempotencyKeyReused = errors.New("finance key already used for a different request")
	ErrAttendanceReason     = errors.New("a reason is required exactly for absence or cancellation")
)

const attendanceRoute = "PUT /finance/lessons/{id}/attendance/{relationship_id}"

func requestDigest[Body any](route string, path []string, body Body) ([sha256.Size]byte, error) {
	canonical, err := json.Marshal(struct {
		Route string
		Path  []string
		Body  Body
	}{route, path, body})
	if err != nil {
		return [sha256.Size]byte{}, err
	}
	return sha256.Sum256(canonical), nil
}

func (s *Service) writeOnce(ctx context.Context, repos repositories.Repositories, request repositories.FinanceRequest, digest [sha256.Size]byte, apply func(time.Time) ([]repositories.LedgerEntry, error)) ([]repositories.LedgerEntry, bool, error) {
	saved, err := repos.Finance.Request(ctx, request)
	if err == nil {
		if !bytes.Equal(saved.RequestSha256, digest[:]) {
			return nil, false, ErrIdempotencyKeyReused
		}
		entries, err := repos.Finance.ResultEntries(ctx, request.CallerID, saved)
		return entries, false, err
	}
	if !errors.Is(err, repositories.ErrNotFound) {
		return nil, false, err
	}
	now, err := s.clock.InstantWithin(ctx, repos.TestClock)
	if err != nil {
		return nil, false, err
	}
	entries, err := apply(now)
	if err != nil {
		return nil, false, err
	}
	if err := repos.Finance.SaveRequest(ctx, request, digest[:], entries, now); err != nil {
		return nil, false, err
	}
	return entries, true, nil
}

func (s *Service) ChangeAttendance(ctx context.Context, actor domain.TutorActor, lesson domain.LessonID, card domain.RelationshipID, key string, change schemas.AttendanceChange) (schemas.AttendanceResult, error) {
	var result schemas.AttendanceResult
	request := repositories.FinanceRequest{CallerID: actor.UserID, Route: attendanceRoute, Key: key}
	digest, err := requestDigest(request.Route, []string{lesson.String(), card.String()}, change)
	if err != nil {
		return result, err
	}
	var written bool
	var posted []repositories.LedgerEntry
	write := func(repos repositories.Repositories) error {
		if err := s.lockTutor(ctx, repos, actor); err != nil {
			if errors.Is(err, repositories.ErrNotFound) {
				return ErrUnauthenticated
			}
			return err
		}
		rows, err := s.lockAttendance(ctx, repos, actor.UserID, lesson, []domain.RelationshipID{card})
		if err != nil {
			return err
		}
		row := rows[0]
		entries, created, err := s.writeOnce(ctx, repos, request, digest, func(now time.Time) ([]repositories.LedgerEntry, error) {
			if (change.Mark == domain.AttendancePresent) != (change.Reason == nil) {
				return nil, ErrAttendanceReason
			}
			return s.applyMark(ctx, repos, row, string(change.Mark), change.Reason, now)
		})
		if err != nil {
			return err
		}
		written = created && (row.Mark != string(change.Mark) || !sameValue(row.Reason, change.Reason))
		result.Mark, result.Reason = domain.AttendanceMark(row.Mark), row.Reason
		if written {
			posted = entries
			result.Mark, result.Reason = change.Mark, change.Reason
		}
		result.Entries = make([]schemas.LedgerEntry, 0, len(entries))
		for _, item := range entries {
			result.Entries = append(result.Entries, entry(item))
		}
		return nil
	}
	err = s.store.WithTx(ctx, write)
	if errors.Is(err, errLinkChanged) {
		err = s.store.WithTx(ctx, write)
	}
	if errors.Is(err, errLinkChanged) {
		return schemas.AttendanceResult{}, ErrConflict
	}
	if err != nil {
		return schemas.AttendanceResult{}, scoped(err)
	}
	if written {
		s.logEntries(ctx, posted)
		s.logger.LogAttrs(ctx, slog.LevelInfo, "finance.mark_changed", slog.String("tutor_id", actor.UserID.String()), slog.String("lesson_id", lesson.String()), slog.String("relationship_id", card.String()))
	}
	return result, nil
}
