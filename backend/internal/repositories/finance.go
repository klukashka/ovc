package repositories

import (
	"context"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type Finance struct{ queries *dbgen.Queries }

type LedgerBalance struct {
	ID            domain.LedgerID
	Kind          string
	Origin        domain.RelationshipID
	DiscardReason *domain.DiscardReason
	OpenedAt      time.Time
	Balance       int64
}

func (r Finance) EnsureSettings(ctx context.Context, tutor domain.UserID, card domain.RelationshipID) error {
	return r.queries.EnsureFinanceSettings(ctx, dbgen.EnsureFinanceSettingsParams{TutorID: tutor, RelationshipID: card})
}

func (r Finance) OpenShared(ctx context.Context, tutor domain.UserID, card domain.RelationshipID, at time.Time, random core.RandomSource) error {
	return r.open(ctx, tutor, card, at, random, domain.LedgerShared)
}

func (r Finance) OpenPrivate(ctx context.Context, tutor domain.UserID, card domain.RelationshipID, at time.Time, random core.RandomSource) error {
	return r.open(ctx, tutor, card, at, random, domain.LedgerTutorOnly)
}

func (r Finance) open(ctx context.Context, tutor domain.UserID, card domain.RelationshipID, at time.Time, random core.RandomSource, kind domain.LedgerKind) error {
	id, err := core.NewID[domain.LedgerID](random)
	if err != nil {
		return err
	}
	return r.queries.OpenLedger(ctx, dbgen.OpenLedgerParams{ID: id, TutorID: tutor, OriginID: card, OpenedAt: at, Kind: string(kind)})
}

func (r Finance) HandOver(ctx context.Context, tutor domain.UserID, from, to domain.RelationshipID, moved []domain.LessonID, merge bool) ([]domain.LedgerID, error) {
	n, err := r.queries.SetFinanceSuccessor(ctx, dbgen.SetFinanceSuccessorParams{TutorID: tutor, SourceID: from, TargetID: to})
	if err != nil {
		return nil, err
	}
	if n != 1 {
		return nil, ErrNotFound
	}
	pair, err := r.queries.LockFinanceSettingsPair(ctx, dbgen.LockFinanceSettingsPairParams{TutorID: tutor, SourceID: from, TargetID: to})
	if err != nil {
		return nil, err
	}
	if len(pair) != 2 {
		return nil, ErrNotFound
	}
	source, target := pair[0], pair[1]
	if source.RelationshipID != from {
		source, target = target, source
	}
	if !merge {
		err = r.queries.CopyFinanceSettings(ctx, dbgen.CopyFinanceSettingsParams{TutorID: tutor, SourceID: from, TargetID: to})
	} else if price := source.DefaultPrice; len(moved) > 0 && price != nil && (target.DefaultPrice == nil || *target.DefaultPrice != *price) {
		err = r.queries.PreserveMovedPrices(ctx, dbgen.PreserveMovedPricesParams{TutorID: tutor, TargetID: &to, Price: price, LessonIds: uuids(moved)})
	}
	if err != nil {
		return nil, err
	}
	return r.queries.AttachPrivateLedgers(ctx, dbgen.AttachPrivateLedgersParams{TutorID: tutor, SourceID: from, TargetID: to})
}

func (r Finance) LedgerBalances(ctx context.Context, tutor domain.UserID, card domain.RelationshipID) ([]LedgerBalance, error) {
	rows, err := r.queries.LedgerBalances(ctx, dbgen.LedgerBalancesParams{TutorID: tutor, RelationshipID: card})
	if err != nil {
		return nil, err
	}
	balances := make([]LedgerBalance, 0, len(rows))
	for _, row := range rows {
		balances = append(balances, LedgerBalance{ID: row.ID, Kind: row.Kind, Origin: row.OriginRelationshipID, DiscardReason: row.DiscardReason, OpenedAt: row.OpenedAt, Balance: row.Balance})
	}
	return balances, nil
}

func (r Finance) PurgeTutorBatch(ctx context.Context, tutor domain.UserID, batch int32) (int64, error) {
	q := r.queries
	if n, err := q.ClearTutorSuccessors(ctx, tutor); n != 0 || err != nil {
		return n, err
	}
	if n, err := q.PurgeTutorMarks(ctx, dbgen.PurgeTutorMarksParams{TutorID: tutor, BatchSize: batch}); n != 0 || err != nil {
		return n, err
	}
	if n, err := q.PurgeTutorFinanceRecords(ctx, dbgen.PurgeTutorFinanceRecordsParams{TutorID: tutor, BatchSize: batch}); n != 0 || err != nil {
		return n, err
	}
	if err := q.SetFinancePurge(ctx); err != nil {
		return 0, err
	}
	if n, err := q.PurgeTutorLedgerEntries(ctx, dbgen.PurgeTutorLedgerEntriesParams{TutorID: tutor, BatchSize: batch}); n != 0 || err != nil {
		return n, err
	}
	if n, err := q.PurgeTutorAttendance(ctx, dbgen.PurgeTutorAttendanceParams{TutorID: tutor, BatchSize: batch}); n != 0 || err != nil {
		return n, err
	}
	if n, err := q.PurgeTutorLedgers(ctx, dbgen.PurgeTutorLedgersParams{TutorID: tutor, BatchSize: batch}); n != 0 || err != nil {
		return n, err
	}
	return q.PurgeTutorFinanceSettings(ctx, dbgen.PurgeTutorFinanceSettingsParams{TutorID: tutor, BatchSize: batch})
}
