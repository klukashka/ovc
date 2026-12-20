package finance

import (
	"context"
	"log/slog"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/library"
)

type Purge struct {
	Random core.RandomSource
	Logger *slog.Logger
}

func (p Purge) StudentBatch(ctx context.Context, repos repositories.Repositories, student domain.UserID, batch int32, now time.Time) (int64, error) {
	ids, tutors, err := repos.Finance.StudentReceiptBatch(ctx, student, batch)
	if err != nil || len(ids) == 0 {
		return 0, err
	}
	if err := repos.TutorProfiles.LockAll(ctx, tutors); err != nil {
		return 0, err
	}
	return p.release(ctx, repos, ids, now)
}

func (p Purge) TutorBatch(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, batch int32, now time.Time) (int64, error) {
	ids, err := repos.Finance.TutorReceiptBatch(ctx, tutor, batch)
	if err != nil || len(ids) == 0 {
		return 0, err
	}
	return p.release(ctx, repos, ids, now)
}

func (p Purge) release(ctx context.Context, repos repositories.Repositories, ids []domain.AttachmentID, now time.Time) (int64, error) {
	var count int64
	for _, kind := range []domain.ReferenceKind{domain.ReferencePaymentMark, domain.ReferenceLedgerEntry, domain.ReferenceFinanceRecord} {
		removed, err := repos.Finance.RemoveReceiptLinks(ctx, kind, ids)
		if err != nil {
			return 0, err
		}
		if err := library.ReleaseReferences(ctx, repos, p.Random, p.Logger, kind, removed, now); err != nil {
			return 0, err
		}
		count += int64(len(removed))
	}
	return count, nil
}

func (p Purge) OnStudentPurged(ctx context.Context, repos repositories.Repositories, student domain.UserID, now time.Time) error {
	for {
		n, err := p.StudentBatch(ctx, repos, student, 500, now)
		if err != nil {
			return err
		}
		if n == 0 {
			return repos.Finance.PurgeStudentMarks(ctx, student)
		}
	}
}

func (s *Service) removeMarkReceipts(ctx context.Context, repos repositories.Repositories, marks []domain.PaymentMarkID, now time.Time) error {
	removed, err := repos.Finance.RemoveMarkReceipts(ctx, marks)
	if err != nil {
		return err
	}
	return library.ReleaseReferences(ctx, repos, s.random, s.logger, domain.ReferencePaymentMark, removed, now)
}
