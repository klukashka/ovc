package repositories

import (
	"context"
	"time"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type (
	FinanceLessonPrice = dbgen.ReadLessonPriceRow
	FinanceAttendance  = dbgen.ReadLessonAttendanceRow
	FineableLesson     = dbgen.FineableLessonsRow
	FineableScope      = dbgen.FineableLessonsParams
	CardEntry          = dbgen.ReadCardEntriesRow
)

func (r Finance) GroupPrice(ctx context.Context, tutor domain.UserID, id domain.GroupID) (*int64, error) {
	price, err := r.queries.ReadGroupPrice(ctx, dbgen.ReadGroupPriceParams{TutorID: tutor, ID: id})
	return one(price, err, "read group price")
}

func (r Finance) LessonPrice(ctx context.Context, tutor domain.UserID, id domain.LessonID) (FinanceLessonPrice, error) {
	price, err := r.queries.ReadLessonPrice(ctx, dbgen.ReadLessonPriceParams{TutorID: tutor, ID: id})
	return one(price, err, "read lesson price")
}

func (r Finance) AttendanceRows(ctx context.Context, tutor domain.UserID, id domain.LessonID) ([]FinanceAttendance, error) {
	rows, err := r.queries.ReadLessonAttendance(ctx, dbgen.ReadLessonAttendanceParams{TutorID: tutor, LessonID: id})
	return rows, done(err, "read lesson attendance")
}

func (r Finance) FineableLessons(ctx context.Context, scope FineableScope) ([]FineableLesson, error) {
	rows, err := r.queries.FineableLessons(ctx, scope)
	return rows, done(err, "read cancelled lessons and outstanding fines")
}

func (r Finance) CursorTime(ctx context.Context, tutor domain.UserID, card domain.RelationshipID, id domain.LedgerEntryID) (time.Time, error) {
	at, err := r.queries.FinanceCursorTime(ctx, dbgen.FinanceCursorTimeParams{TutorID: tutor, CardID: card, EntryID: id})
	return one(at, err, "resolve card entry cursor")
}

func (r Finance) CardEntries(ctx context.Context, tutor domain.UserID, card domain.RelationshipID, before *domain.LedgerEntryID, at time.Time, limit int32) ([]CardEntry, error) {
	rows, err := r.queries.ReadCardEntries(ctx, dbgen.ReadCardEntriesParams{TutorID: tutor, CardID: card, FirstPage: before == nil, BeforeID: optionalUUID(before), BeforeTime: at, PageSize: limit})
	return rows, done(err, "read card entries")
}
