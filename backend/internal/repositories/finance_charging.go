package repositories

import (
	"context"
	"errors"
	"time"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type PendingCharge = dbgen.PendingChargesRow
type ChargeLink = dbgen.ChargeLinksRow
type ChargeSettings = dbgen.RelationshipFinance
type ChargeLedger = dbgen.Ledger
type LessonEntry = dbgen.WriteLessonEntryParams

type Attendance struct {
	dbgen.LessonAttendance
	Lesson      dbgen.LockChargedLessonRow
	Destination domain.RelationshipID
}

func (r Finance) PendingCharges(ctx context.Context) ([]PendingCharge, error) {
	return r.queries.PendingCharges(ctx)
}

func (r Finance) ShareProfile(ctx context.Context, tutor domain.UserID) error {
	_, err := r.queries.ShareChargingProfile(ctx, tutor)
	_, err = one(tutor, err, "share charging profile")
	return err
}

func (r Finance) ChargeLinks(ctx context.Context, tutor domain.UserID, cards []domain.RelationshipID) (map[domain.RelationshipID]ChargeLink, error) {
	rows, err := r.queries.ChargeLinks(ctx, dbgen.ChargeLinksParams{TutorID: tutor, Cards: uuids(cards)})
	if err != nil {
		return nil, err
	}
	links := make(map[domain.RelationshipID]ChargeLink, len(rows))
	for _, row := range rows {
		links[row.ID] = row
	}
	return links, nil
}

func (r Finance) LockChargeLinks(ctx context.Context, tutor domain.UserID, ids []domain.RelationshipID) error {
	locked, err := r.queries.LockChargeLinks(ctx, dbgen.LockChargeLinksParams{TutorID: tutor, Ids: uuids(ids)})
	if err != nil {
		return err
	}
	if len(locked) != len(ids) {
		return ErrNotFound
	}
	return nil
}

func (r Finance) LockAttendance(ctx context.Context, tutor domain.UserID, lesson domain.LessonID, cards []domain.RelationshipID) ([]Attendance, error) {
	locked, err := r.queries.LockChargedLesson(ctx, dbgen.LockChargedLessonParams{TutorID: tutor, LessonID: lesson})
	if err != nil {
		_, err = one(locked, err, "lock charged lesson")
		return nil, err
	}
	if !locked.HasAttendance {
		return nil, nil
	}
	rows, err := r.queries.LockAttendanceRows(ctx, dbgen.LockAttendanceRowsParams{TutorID: tutor, LessonID: lesson, Cards: uuids(cards)})
	if err != nil {
		return nil, err
	}
	if len(rows) != len(cards) {
		return nil, ErrNotFound
	}
	result := make([]Attendance, 0, len(rows))
	for _, row := range rows {
		result = append(result, Attendance{LessonAttendance: row, Lesson: locked})
	}
	return result, nil
}

func (r Finance) LockSettings(ctx context.Context, tutor domain.UserID, cards []domain.RelationshipID) ([]ChargeSettings, error) {
	return r.queries.LockChargeSettings(ctx, dbgen.LockChargeSettingsParams{TutorID: tutor, Cards: uuids(cards)})
}

func (r Finance) LockLedgers(ctx context.Context, tutor domain.UserID, cards []domain.RelationshipID) ([]ChargeLedger, error) {
	return r.queries.LockChargeLedgers(ctx, dbgen.LockChargeLedgersParams{TutorID: tutor, Cards: uuids(cards)})
}

func (r Finance) OpenAttached(ctx context.Context, row Attendance, id domain.LedgerID, now time.Time) error {
	return r.queries.OpenAttachedLedger(ctx, dbgen.OpenAttachedLedgerParams{ID: id, TutorID: row.TutorID, OriginID: row.RelationshipID, TargetID: row.Destination, OpenedAt: now})
}

func (r Finance) Handle(ctx context.Context, row Attendance) error {
	n, err := r.queries.HandleAttendance(ctx, dbgen.HandleAttendanceParams{TutorID: row.TutorID, LessonID: row.LessonID, RelationshipID: row.RelationshipID, HandledAt: row.HandledAt, HandledPrice: row.HandledPrice, HandledFree: row.HandledFree})
	if err != nil {
		return err
	}
	if n != 1 {
		return ErrNotFound
	}
	return nil
}

func (r Finance) Mark(ctx context.Context, row Attendance) error {
	return r.queries.SetAttendanceMark(ctx, dbgen.SetAttendanceMarkParams{TutorID: row.TutorID, LessonID: row.LessonID, RelationshipID: row.RelationshipID, Mark: row.Mark, Reason: row.Reason})
}

func (r Finance) CurrentCharge(ctx context.Context, row Attendance) (*LedgerEntry, error) {
	entry, err := r.queries.CurrentCharge(ctx, dbgen.CurrentChargeParams{TutorID: row.TutorID, LessonID: &row.LessonID, Participant: &row.RelationshipID})
	entry, err = one(entry, err, "read current charge")
	if errors.Is(err, ErrNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &entry, nil
}

func (r Finance) Post(ctx context.Context, entry LessonEntry) (LedgerEntry, error) {
	return r.queries.WriteLessonEntry(ctx, entry)
}

func (r Finance) Stamp(ctx context.Context, settings ChargeSettings, tutor, student *time.Time) error {
	return r.queries.StampCrossing(ctx, dbgen.StampCrossingParams{TutorID: settings.TutorID, RelationshipID: settings.RelationshipID, TutorAt: tutor, StudentAt: student})
}
