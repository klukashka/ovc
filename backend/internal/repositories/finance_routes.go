package repositories

import (
	"context"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type (
	FinanceCard           = dbgen.ReadFinanceCardRow
	LedgerEntry           = dbgen.LedgerEntry
	FinanceSettingsChange = dbgen.ChangeFinanceSettingsParams
	GroupPriceChange      = dbgen.ChangeGroupPriceParams
	LessonPriceChange     = dbgen.ChangeLessonPriceParams
	FinanceLessonAudience = dbgen.FinanceLessonAudienceRow
	LockedLessonPrice     = dbgen.LockLessonPriceRow
)

func (r Finance) Card(ctx context.Context, tutor domain.UserID, id domain.RelationshipID) (FinanceCard, error) {
	row, err := r.queries.ReadFinanceCard(ctx, dbgen.ReadFinanceCardParams{TutorID: tutor, ID: id})
	return one(row, err, "read finance card")
}

func (r Finance) AttachedCard(ctx context.Context, tutor domain.UserID, id domain.LedgerID) (domain.RelationshipID, error) {
	row, err := r.queries.ReadAttachedLedger(ctx, dbgen.ReadAttachedLedgerParams{TutorID: tutor, ID: id})
	return one(row, err, "read attached ledger")
}

func (r Finance) Entries(ctx context.Context, tutor domain.UserID, id domain.LedgerID) ([]LedgerEntry, error) {
	rows, err := r.queries.ListFinanceEntries(ctx, dbgen.ListFinanceEntriesParams{TutorID: tutor, LedgerID: id})
	return rows, done(err, "list ledger entries")
}

func (r Finance) ChangeSettings(ctx context.Context, change FinanceSettingsChange) (bool, error) {
	rows, err := r.queries.ChangeFinanceSettings(ctx, change)
	return applied(rows, err, "change finance settings")
}

func (r Finance) ChangeGroupPrice(ctx context.Context, change GroupPriceChange) (bool, error) {
	rows, err := r.queries.ChangeGroupPrice(ctx, change)
	return applied(rows, err, "change group price")
}

func (r Finance) LessonAudience(ctx context.Context, tutor domain.UserID, id domain.LessonID) (FinanceLessonAudience, error) {
	row, err := r.queries.FinanceLessonAudience(ctx, dbgen.FinanceLessonAudienceParams{TutorID: tutor, ID: id})
	return one(row, err, "read lesson audience for pricing")
}

func (r Finance) LockLessonPrice(ctx context.Context, tutor domain.UserID, id domain.LessonID) (LockedLessonPrice, error) {
	row, err := r.queries.LockLessonPrice(ctx, dbgen.LockLessonPriceParams{TutorID: tutor, ID: id})
	return one(row, err, "lock lesson for pricing")
}

func (r Finance) ChangeLessonPrice(ctx context.Context, change LessonPriceChange) (bool, error) {
	rows, err := r.queries.ChangeLessonPrice(ctx, change)
	return applied(rows, err, "change lesson price")
}
