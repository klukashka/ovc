package files

import (
	"context"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/accounts"
)

type receiptScope struct {
	card domain.RelationshipID
}

func (c receiptScope) row() scopeRow {
	kind, id := domain.ScopeRelationship, domain.EntityID(c.card)
	return scopeRow{kind: &kind, id: &id}
}

func (c receiptScope) describe(opened *openUpload) {
	opened.relationship = c.card
}

func (c receiptScope) lock(ctx context.Context, repos repositories.Repositories, uploader accounts.Principal, _ time.Time) (lockedScope, error) {
	if uploader.Role == domain.RoleTutor {
		card, err := repos.Relationships.LockForTutor(ctx, uploader.UserID, c.card)
		if err != nil {
			return lockedScope{}, err
		}
		if card.State == domain.RelationshipDiscarded {
			return lockedScope{}, repositories.ErrNotFound
		}
		return lockedScope{tutor: card.TutorID}, nil
	}
	before, err := repos.Relationships.ByID(ctx, c.card)
	if err != nil {
		return lockedScope{}, err
	}
	if uploader.Role != domain.RoleStudent || before.StudentID == nil || *before.StudentID != uploader.UserID || before.State != domain.RelationshipActive {
		return lockedScope{}, repositories.ErrNotFound
	}
	if err := repos.TutorProfiles.Lock(ctx, before.TutorID); err != nil {
		return lockedScope{}, err
	}
	card, err := repos.Relationships.LockOfStudentByID(ctx, uploader.UserID, c.card)
	if err != nil {
		return lockedScope{}, err
	}
	if card.State != domain.RelationshipActive || card.TutorID != before.TutorID {
		return lockedScope{}, repositories.ErrNotFound
	}
	return lockedScope{tutor: card.TutorID}, nil
}

func receiptPolicy() uploadPolicy {
	return uploadPolicy{context: domain.ContextReceipt, keyPrefix: domain.ReceiptKeyPrefix, maxBytes: domain.ReceiptMaxBytes,
		counted: []domain.AttachmentContext{domain.ContextReceipt}, openLimit: domain.ReceiptOpenUploadsPerUser,
		class: domain.UploadCapacityReceipt, kinds: kindPolicy{allowed: []fileKind{kindJPEG, kindPNG, kindWebP}}}
}

func (s *Service) BeginReceiptUpload(ctx context.Context, principal accounts.Principal, card *domain.RelationshipID, declared int64) (*UploadAdmission, error) {
	var scope uploadScope = ownLibraryScope{}
	if card != nil {
		scope = receiptScope{card: *card}
	}
	return s.beginUpload(ctx, uploadTarget{policy: receiptPolicy(), scope: scope, hourly: s.receiptHourly}, principal, declared)
}

func (s *Service) checkReceiptAllowance(ctx context.Context, repos repositories.Repositories, opened openUpload, excluded *domain.AttachmentID, size int64, now time.Time) error {
	if opened.uploader.Role != domain.RoleStudent {
		return nil
	}
	used, err := repos.Attachments.ReceiptAllowanceUse(ctx, opened.uploader.UserID, opened.relationship, excluded, now, uploadingSince(now))
	if err != nil {
		return err
	}
	if used+size > domain.ReceiptAllowanceBytes {
		s.rateLimited(ctx, opened, domain.RejectedPendingBytes, domain.LimitAttachmentBytes)
		return &ThrottledError{RetryAfter: time.Hour}
	}
	return nil
}
