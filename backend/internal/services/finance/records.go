package finance

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"strings"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/services/library"
)

type RecordLimitError struct{ RetryAfter time.Duration }

func (*RecordLimitError) Error() string { return "daily finance record limit reached" }

func (s *Service) reserveRecord(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, now time.Time) error {
	day, retry := domain.FixedWindow(now, 24*time.Hour)
	allowed, err := repos.RateLimits.ReserveBelow(ctx, repositories.DailySlot{
		Purpose: domain.PurposeFinanceRecord, Subject: s.keys.ThrottleSubject(string(domain.PurposeFinanceRecord), tutor.String()), WindowStart: day, Below: 100,
	})
	if err != nil {
		return err
	}
	if !allowed {
		return &RecordLimitError{RetryAfter: retry}
	}
	return nil
}

func recordFields(body schemas.FinanceRecordCreate) (repositories.FinanceRecord, domain.LocalDate, error) {
	date, ok := domain.ParseLocalDate(body.OccurredOn)
	category := strings.TrimSpace(body.Category)
	if !ok || date.Midnight().Year() < 1 || category == "" || strings.ContainsRune(category, 0) || body.Note != nil && strings.ContainsRune(*body.Note, 0) {
		return repositories.FinanceRecord{}, date, ErrInvalidMoney
	}
	return repositories.FinanceRecord{Kind: string(body.Kind), Amount: body.Amount, Category: category, Note: body.Note}, date, nil
}

func (s *Service) bindRecordReceipt(ctx context.Context, repos repositories.Repositories, row repositories.FinanceRecord, uploadID string) error {
	upload, ok := domain.ParseUUID[domain.AttachmentID](uploadID)
	if !ok {
		return ErrNotFound
	}
	return s.bindReceipt(ctx, repos, receiptBinding{tutor: row.TutorID, uploader: row.TutorID, upload: upload, kind: domain.ReferenceFinanceRecord, item: domain.EntityID(row.ID)})
}

func (s *Service) recordResponse(ctx context.Context, repos repositories.Repositories, row repositories.FinanceRecord) (schemas.FinanceRecord, error) {
	result := recordView(row)
	err := s.populateReceipts(ctx, repos, domain.RoleTutor, row.TutorID, domain.ReferenceFinanceRecord, receiptTargets{domain.EntityID(row.ID): &result.Receipt})
	return result, err
}

func (s *Service) recordWrite(ctx context.Context, actor domain.TutorActor, apply func(repositories.Repositories) error) error {
	return scoped(s.store.WithTx(ctx, func(repos repositories.Repositories) error {
		if err := s.lockTutor(ctx, repos, actor); err != nil {
			if errors.Is(err, repositories.ErrNotFound) {
				return ErrUnauthenticated
			}
			return err
		}
		return apply(repos)
	}))
}

func (s *Service) signalRecord(ctx context.Context, repos repositories.Repositories, row repositories.FinanceRecord, event string) error {
	repos.AfterCommit(ctx, func(ctx context.Context) {
		s.logger.LogAttrs(ctx, slog.LevelInfo, event, slog.String("tutor_id", row.TutorID.String()), slog.String("record_id", row.ID.String()))
	})
	return repos.Signals.Entity(ctx, []domain.UserID{row.TutorID}, domain.EntityFinanceRecord, domain.EntityID(row.ID))
}

func (s *Service) CreateRecord(ctx context.Context, actor domain.TutorActor, key string, body schemas.FinanceRecordCreate) (schemas.FinanceRecord, error) {
	var result schemas.FinanceRecord
	request := repositories.FinanceRequest{CallerID: actor.UserID, Route: "POST /finance/records", Key: key}
	hash, err := requestDigest(request.Route, []string{}, body)
	if err != nil {
		return result, err
	}
	err = s.recordWrite(ctx, actor, func(repos repositories.Repositories) error {
		saved, err := repos.Finance.Request(ctx, request)
		if err == nil {
			if !bytes.Equal(saved.RequestSha256, hash[:]) {
				return ErrIdempotencyKeyReused
			}
			if len(saved.ResultIds) != 1 || !saved.ResultIds[0].Valid {
				return errors.New("invalid finance record request result")
			}
			row, err := repos.Finance.LockRecord(ctx, actor.UserID, domain.FinanceRecordID(saved.ResultIds[0].Bytes))
			if err != nil {
				return err
			}
			result, err = s.recordResponse(ctx, repos, row)
			return err
		}
		if !errors.Is(err, repositories.ErrNotFound) {
			return err
		}
		row, date, err := recordFields(body)
		if err != nil {
			return err
		}
		now, err := s.clock.InstantWithin(ctx, repos.TestClock)
		if err != nil {
			return err
		}
		if err := s.reserveRecord(ctx, repos, actor.UserID, now); err != nil {
			return err
		}
		row.TutorID, row.CreatedAt = actor.UserID, now
		row.ID, err = core.NewID[domain.FinanceRecordID](s.random)
		if err != nil {
			return err
		}
		row, err = repos.Finance.InsertRecord(ctx, row, date)
		if err != nil {
			return err
		}
		if body.ReceiptUploadID != nil {
			if err := s.bindRecordReceipt(ctx, repos, row, *body.ReceiptUploadID); err != nil {
				return err
			}
		}
		if err := repos.Finance.SaveRecordRequest(ctx, request, hash[:], row.ID, now); err != nil {
			return err
		}
		result, err = s.recordResponse(ctx, repos, row)
		if err != nil {
			return err
		}
		return s.signalRecord(ctx, repos, row, "finance.record_written")
	})
	return result, err
}

func (s *Service) ChangeRecord(ctx context.Context, actor domain.TutorActor, id domain.FinanceRecordID, body schemas.FinanceRecordChange) (schemas.FinanceRecord, error) {
	return s.modifyRecord(ctx, actor, id, body.Version, &body)
}

func (s *Service) DeleteRecord(ctx context.Context, actor domain.TutorActor, id domain.FinanceRecordID, version int32) error {
	_, err := s.modifyRecord(ctx, actor, id, version, nil)
	return err
}

func lockRecordPicturesInIDOrder(ctx context.Context, repos repositories.Repositories, id domain.FinanceRecordID, replacement string) error {
	next, ok := domain.ParseUUID[domain.AttachmentID](replacement)
	if !ok {
		return ErrNotFound
	}
	item := domain.EntityID(id)
	links, err := repos.Finance.ReceiptLinks(ctx, domain.ReferenceFinanceRecord, []domain.EntityID{item})
	if err != nil {
		return err
	}
	old, exists := links[item]
	if !exists {
		return nil
	}
	if old == next {
		return ErrNotFound
	}
	if bytes.Compare(old[:], next[:]) > 0 {
		old, next = next, old
	}
	for _, picture := range []domain.AttachmentID{old, next} {
		if _, err := repos.Attachments.Lock(ctx, picture); err != nil {
			return err
		}
	}
	return nil
}

func (s *Service) modifyRecord(ctx context.Context, actor domain.TutorActor, id domain.FinanceRecordID, version int32, body *schemas.FinanceRecordChange) (schemas.FinanceRecord, error) {
	var result schemas.FinanceRecord
	err := s.recordWrite(ctx, actor, func(repos repositories.Repositories) error {
		current, err := repos.Finance.LockRecord(ctx, actor.UserID, id)
		if err != nil {
			return err
		}
		if current.Version != version {
			return ErrConflict
		}
		now, err := s.clock.InstantWithin(ctx, repos.TestClock)
		if err != nil {
			return err
		}
		if body != nil && body.RemoveReceipt && body.ReceiptUploadID != nil {
			return ErrInvalidMoney
		}
		if body != nil && body.ReceiptUploadID != nil {
			if err := lockRecordPicturesInIDOrder(ctx, repos, id, *body.ReceiptUploadID); err != nil {
				return err
			}
		}
		if body == nil || body.RemoveReceipt || body.ReceiptUploadID != nil {
			removed, err := repos.Finance.RemoveRecordReceipt(ctx, id)
			if err != nil {
				return err
			}
			if err := library.ReleaseReferences(ctx, repos, s.random, s.logger, domain.ReferenceFinanceRecord, removed, now); err != nil {
				return err
			}
		}
		if body == nil {
			if err := repos.Finance.DeleteRecord(ctx, actor.UserID, id); err != nil {
				return err
			}
			return s.signalRecord(ctx, repos, current, "finance.record_deleted")
		}
		row, date, err := recordFields(body.FinanceRecordCreate)
		if err != nil {
			return err
		}
		row.ID, row.TutorID, row.UpdatedAt = id, actor.UserID, now
		row, err = repos.Finance.UpdateRecord(ctx, row, date)
		if err != nil {
			return err
		}
		if body.ReceiptUploadID != nil {
			if err := s.bindRecordReceipt(ctx, repos, row, *body.ReceiptUploadID); err != nil {
				return err
			}
		}
		result, err = s.recordResponse(ctx, repos, row)
		if err != nil {
			return err
		}
		return s.signalRecord(ctx, repos, row, "finance.record_written")
	})
	return result, err
}
