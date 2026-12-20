package finance

import (
	"context"
	"errors"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/services/files"
)

type receiptTargets map[domain.EntityID]**schemas.FinanceReceipt

func (targets receiptTargets) add(id string, target **schemas.FinanceReceipt) error {
	item, ok := domain.ParseUUID[domain.EntityID](id)
	if !ok {
		return errors.New("invalid finance receipt reference identifier")
	}
	targets[item] = target
	return nil
}

func (s *Service) receiptAddress(id domain.AttachmentID, kind domain.ReferenceKind, item domain.EntityID, role domain.Role, viewer domain.UserID, now time.Time) (schemas.FinanceReceipt, error) {
	address, err := s.files.ReceiptAddress(id, files.DownloadReference{Kind: kind, Item: item}, role, viewer, domain.DispositionInline, now)
	if err != nil {
		return schemas.FinanceReceipt{}, err
	}
	return schemas.FinanceReceipt{AttachmentID: id.String(), Address: address.URL, ExpiresAt: address.ExpiresAt}, nil
}

func (s *Service) populateReceipts(ctx context.Context, repos repositories.Repositories, role domain.Role, viewer domain.UserID, kind domain.ReferenceKind, targets receiptTargets) error {
	if len(targets) == 0 {
		return nil
	}
	items := make([]domain.EntityID, 0, len(targets))
	for id := range targets {
		items = append(items, id)
	}
	links, err := repos.Finance.ReceiptLinks(ctx, kind, items)
	if err != nil || len(links) == 0 {
		return err
	}
	now, err := s.clock.InstantWithin(ctx, repos.TestClock)
	if err != nil {
		return err
	}
	for item, id := range links {
		receipt, err := s.receiptAddress(id, kind, item, role, viewer, now)
		if err != nil {
			return err
		}
		*targets[item] = &receipt
	}
	return nil
}

func (s *Service) markReceipts(ctx context.Context, repos repositories.Repositories, role domain.Role, viewer domain.UserID, marks []schemas.PaymentMark) error {
	targets := make(receiptTargets)
	for i := range marks {
		if marks[i].State == domain.PaymentPending {
			if err := targets.add(marks[i].ID, &marks[i].Receipt); err != nil {
				return err
			}
		}
	}
	return s.populateReceipts(ctx, repos, role, viewer, domain.ReferencePaymentMark, targets)
}
