package repositories

import (
	"context"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type ReceiptGrant = dbgen.GetReceiptGrantsRow

func (r Attachments) ReceiptGrants(ctx context.Context, id domain.AttachmentID) ([]ReceiptGrant, error) {
	rows, err := r.queries.GetReceiptGrants(ctx, id)
	return one(rows, err, "eligible viewers of a receipt")
}
