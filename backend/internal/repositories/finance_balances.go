package repositories

import (
	"context"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type FinanceBalance = dbgen.SearchFinanceBalancesRow

type BalanceSearch struct {
	TutorID  domain.UserID
	Search   string
	Debt     bool
	After    *domain.RelationshipID
	Former   bool
	PageSize int32
}

func (r Finance) Balances(ctx context.Context, search BalanceSearch) ([]FinanceBalance, error) {
	params := dbgen.SearchFinanceBalancesParams{
		TutorID: search.TutorID, Search: search.Search, Debt: search.Debt, PageSize: search.PageSize,
		FirstPage: search.After == nil, Former: search.Former, AfterID: optionalUUID(search.After),
	}
	if search.After != nil {
		cursor, err := r.queries.ReadBalanceCursor(ctx, dbgen.ReadBalanceCursorParams{TutorID: search.TutorID, ID: *search.After, Former: search.Former})
		if err != nil {
			return one([]FinanceBalance(nil), err, "resolve balance cursor")
		}
		params.AfterName = cursor.SortName
		if cursor.DiscardedAt != nil {
			params.AfterTime = *cursor.DiscardedAt
		}
	}
	rows, err := r.queries.SearchFinanceBalances(ctx, params)
	return rows, done(err, "read tutor balances")
}
