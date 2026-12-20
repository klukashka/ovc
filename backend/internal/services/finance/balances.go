package finance

import (
	"context"
	"encoding/base64"
	"errors"
	"strings"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
)

const (
	studentBalance = "student"
	formerBalance  = "former"
)

func (s *Service) Balances(ctx context.Context, tutor domain.UserID, body schemas.FinanceBalanceSearch) (schemas.FinanceBalances, error) {
	result := schemas.FinanceBalances{Rows: []schemas.FinanceBalance{}}
	limit := body.Limit
	if limit == 0 {
		limit = cardPageSize
	}
	search := repositories.BalanceSearch{TutorID: tutor, Search: strings.TrimSpace(body.Q), Debt: body.Debt == 1, PageSize: limit + 1}
	if body.Cursor != "" {
		decoded, err := base64.RawURLEncoding.Strict().DecodeString(body.Cursor)
		if err != nil {
			return result, ErrInvalidCursor
		}
		kind, text, _ := strings.Cut(string(decoded), ":")
		id, ok := domain.ParseUUID[domain.RelationshipID](text)
		if !ok || (kind != studentBalance && kind != formerBalance) || (kind == formerBalance && search.Search != "") {
			return result, ErrInvalidCursor
		}
		search.After = &id
		search.Former = kind == formerBalance
	}
	err := s.store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		rows, err := repos.Finance.Balances(ctx, search)
		if errors.Is(err, repositories.ErrNotFound) {
			return ErrInvalidCursor
		}
		if err != nil {
			return err
		}
		if search.After == nil {
			totals := rows[0]
			result.Summary = &schemas.FinanceBalanceSummary{
				DebtTotal: totals.DebtTotal, DebtorCount: totals.DebtorCount, PrepaidTotal: totals.PrepaidTotal, FormerDebtTotal: totals.FormerDebtTotal,
			}
		}
		for i, row := range rows {
			if row.RelationshipID == "" {
				break
			}
			if i == int(limit) {
				last := result.Rows[i-1]
				cursor := base64.RawURLEncoding.EncodeToString([]byte(last.Kind + ":" + last.RelationshipID))
				result.NextCursor = &cursor
				break
			}
			result.Rows = append(result.Rows, balanceItem(row))
		}
		return nil
	})
	return result, err
}

func balanceItem(row repositories.FinanceBalance) schemas.FinanceBalance {
	item := schemas.FinanceBalance{RelationshipID: row.RelationshipID, Balance: row.Balance}
	state := domain.RelationshipState(row.State)
	if state == domain.RelationshipDiscarded {
		label := domain.ErasedLedgerLabel((*domain.DiscardReason)(row.DiscardReason))
		item.Kind = formerBalance
		item.Label = &label
		return item
	}
	item.Kind = studentBalance
	item.PendingMarks = row.PendingMarks
	item.State = &state
	item.Name = row.DisplayName
	item.DefaultPrice = row.DefaultPrice
	if row.LastPaymentDate != "" {
		item.LastPaymentDate = &row.LastPaymentDate
	}
	return item
}
