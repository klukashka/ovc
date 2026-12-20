package finance

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
)

type receiptBinding struct {
	tutor    domain.UserID
	uploader domain.UserID
	card     domain.RelationshipID
	upload   domain.AttachmentID
	kind     domain.ReferenceKind
	item     domain.EntityID
}

func (b receiptBinding) matchesScope(a repositories.Attachment) bool {
	if b.kind == domain.ReferenceFinanceRecord {
		return b.tutor == b.uploader && a.ScopeKind == nil && a.ScopeID == nil
	}
	return a.ScopeKind != nil && *a.ScopeKind == domain.ScopeRelationship && a.ScopeID != nil && *a.ScopeID == domain.EntityID(b.card)
}

func (s *Service) bindReceipt(ctx context.Context, repos repositories.Repositories, b receiptBinding) error {
	a, err := repos.Attachments.Lock(ctx, b.upload)
	if err != nil {
		return err
	}
	if a.Context != domain.ContextReceipt || a.UploaderID == nil || *a.UploaderID != b.uploader || !b.matchesScope(a) || a.QuotaTutorID == nil || *a.QuotaTutorID != b.tutor || a.State != domain.AttachmentPending || a.ExpiresAt == nil {
		return ErrNotFound
	}
	if _, err := repos.UploadIntents.Lock(ctx, b.upload); err == nil {
		return ErrNotFound
	} else if !errors.Is(err, repositories.ErrNotFound) {
		return err
	}
	now, err := s.clock.InstantWithin(ctx, repos.TestClock)
	if err != nil {
		return err
	}
	if !now.Before(*a.ExpiresAt) {
		return ErrNotFound
	}
	bound, err := repos.Attachments.Bind(ctx, b.upload, now)
	if err != nil {
		return err
	}
	if !bound {
		return ErrNotFound
	}
	charged, err := repos.Library.Charge(ctx, b.tutor, b.upload, now)
	if err != nil {
		return err
	}
	if !charged {
		return ErrConflict
	}
	return s.addReceipt(ctx, repos, b.upload, b.kind, b.item, now)
}

func (s *Service) addReceipt(ctx context.Context, repos repositories.Repositories, id domain.AttachmentID, kind domain.ReferenceKind, item domain.EntityID, now time.Time) error {
	if err := repos.Attachments.Reference(ctx, repositories.NewAttachmentRef{AttachmentID: id, RefKind: kind, RefID: item, CreatedAt: now}); err != nil {
		return err
	}
	repos.AfterCommit(ctx, func(ctx context.Context) {
		s.logger.LogAttrs(ctx, slog.LevelInfo, "file.reference.added", slog.String("attachment_id", id.String()), slog.String("ref_kind", string(kind)))
	})
	return nil
}

func (s *Service) carryReceipt(ctx context.Context, repos repositories.Repositories, mark domain.PaymentMarkID, entry domain.LedgerEntryID, now time.Time) error {
	links, err := repos.Finance.ReceiptLinks(ctx, domain.ReferencePaymentMark, []domain.EntityID{domain.EntityID(mark)})
	if err != nil {
		return err
	}
	if id, ok := links[domain.EntityID(mark)]; ok {
		return s.addReceipt(ctx, repos, id, domain.ReferenceLedgerEntry, domain.EntityID(entry), now)
	}
	return nil
}

func (s *Service) BindPaymentReceipt(ctx context.Context, actor domain.TutorActor, id domain.LedgerEntryID, key string, body schemas.PaymentReceiptCreate) (schemas.FinanceReceipt, error) {
	var result schemas.FinanceReceipt
	upload, ok := domain.ParseUUID[domain.AttachmentID](body.ReceiptUploadID)
	if !ok {
		return result, ErrNotFound
	}
	request := repositories.FinanceRequest{CallerID: actor.UserID, Route: "POST /finance/entries/{id}/receipt", Key: key}
	digest, err := requestDigest(request.Route, []string{id.String()}, body)
	if err != nil {
		return result, err
	}
	err = s.store.WithTx(ctx, func(repos repositories.Repositories) error {
		if err := s.lockTutor(ctx, repos, actor); err != nil {
			if errors.Is(err, repositories.ErrNotFound) {
				return ErrUnauthenticated
			}
			return err
		}
		tutor := actor.UserID
		row, err := repos.Finance.MoneyEntry(ctx, tutor, id)
		if err != nil {
			return err
		}
		if row.Kind != "payment" {
			return ErrNotFound
		}
		card, err := repos.Finance.AttachedCard(ctx, tutor, row.LedgerID)
		if err != nil {
			return err
		}
		if err := lockCard(ctx, repos, tutor, card, row.LedgerID); err != nil {
			return err
		}
		item := domain.EntityID(id)
		links, err := repos.Finance.ReceiptLinks(ctx, domain.ReferenceLedgerEntry, []domain.EntityID{item})
		if err != nil {
			return err
		}
		existing, hasReceipt := links[item]
		rows, created, err := s.writeOnce(ctx, repos, request, digest, func(_ time.Time) ([]repositories.LedgerEntry, error) {
			if hasReceipt {
				return nil, ErrConflict
			}
			reversed, err := repos.Finance.Reversed(ctx, tutor, id)
			if err != nil {
				return nil, err
			}
			if reversed {
				return nil, ErrConflict
			}
			binding := receiptBinding{tutor: tutor, uploader: tutor, card: card, upload: upload, kind: domain.ReferenceLedgerEntry, item: item}
			if err := s.bindReceipt(ctx, repos, binding); err != nil {
				return nil, err
			}
			return []repositories.LedgerEntry{row}, nil
		})
		if err != nil {
			return err
		}
		if !created && (!hasReceipt || existing != upload) {
			return ErrNotFound
		}
		if created {
			if err := signalEntries(ctx, repos, tutor, rows); err != nil {
				return err
			}
		}
		now, err := s.clock.InstantWithin(ctx, repos.TestClock)
		if err != nil {
			return err
		}
		result, err = s.receiptAddress(upload, domain.ReferenceLedgerEntry, item, domain.RoleTutor, tutor, now)
		return err
	})
	return result, scoped(err)
}
