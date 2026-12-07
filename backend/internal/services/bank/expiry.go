package bank

import (
	"context"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

type LinkExpiry struct {
	Store *repositories.Store
}

func (e LinkExpiry) Run(ctx context.Context, now time.Time) (int64, error) {
	var deleted int64
	for range domain.BankLinkExpiryRounds {
		rows, err := e.Store.Repositories().Bank.DeleteExpiredLinks(ctx, now.Add(-domain.BankLinkWindow), domain.BankLinkExpiryBatch)
		if err != nil {
			return deleted, err
		}
		deleted += rows
		if rows < domain.BankLinkExpiryBatch {
			break
		}
	}
	return deleted, nil
}
