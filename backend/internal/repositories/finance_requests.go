package repositories

import (
	"context"
	"time"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type FinanceRequest = dbgen.FindFinanceRequestParams
type FinanceResult = dbgen.FindFinanceRequestRow

func (r Finance) Request(ctx context.Context, request FinanceRequest) (FinanceResult, error) {
	row, err := r.queries.FindFinanceRequest(ctx, request)
	return one(row, err, "find finance request")
}

func (r Finance) SaveRequest(ctx context.Context, request FinanceRequest, hash []byte, entries []LedgerEntry, now time.Time) error {
	ids := make([]domain.LedgerEntryID, len(entries))
	for i, row := range entries {
		ids[i] = row.ID
	}
	return done(r.queries.SaveFinanceRequest(ctx, dbgen.SaveFinanceRequestParams{
		CallerID: request.CallerID, Route: request.Route, Key: request.Key,
		RequestSha256: hash, ResultIds: uuids(ids), CreatedAt: now,
	}), "save finance request")
}

func (r Finance) ResultEntries(ctx context.Context, tutor domain.UserID, result FinanceResult) ([]LedgerEntry, error) {
	if len(result.ResultIds) == 0 {
		return nil, nil
	}
	rows, err := r.queries.ReadFinanceResultEntries(ctx, dbgen.ReadFinanceResultEntriesParams{
		TutorID: tutor, ResultIds: result.ResultIds,
	})
	if err != nil {
		return nil, done(err, "read finance result entries")
	}
	if len(rows) != len(result.ResultIds) {
		return nil, ErrNotFound
	}
	return rows, nil
}

func (r Finance) CleanupRequests(ctx context.Context, before time.Time) (int64, error) {
	count, err := r.queries.CleanupFinanceRequests(ctx, before)
	return count, done(err, "clean up finance requests")
}
