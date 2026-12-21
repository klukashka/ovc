package repositories

import (
	"context"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type LowBalanceForEmail = dbgen.LowBalanceForEmailRow
type PaymentMarkForEmail = dbgen.PaymentMarkForEmailRow

func (r Finance) LowBalanceForEmail(ctx context.Context, card domain.RelationshipID, recipient domain.UserID, studentEnabled bool) (LowBalanceForEmail, error) {
	row, err := r.queries.LowBalanceForEmail(ctx, dbgen.LowBalanceForEmailParams{
		RelationshipID: card, Recipient: recipient, StudentEnabled: studentEnabled,
	})
	return one(row, err, "read low balance for email")
}

func (r Finance) PaymentMarkForEmail(ctx context.Context, mark domain.PaymentMarkID) (PaymentMarkForEmail, error) {
	row, err := r.queries.PaymentMarkForEmail(ctx, mark)
	return one(row, err, "read payment mark for email")
}
