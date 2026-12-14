package bankimport

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/files"
)

const picturesPerRun = 20

var pictureExtensions = map[string]string{"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif"}

type claimedPicture struct {
	picture repositories.StagedBankPicture
	key     string
	failed  domain.AttachmentID
}

type claimOutcome int

const (
	claimNone claimOutcome = iota
	claimSkipped
	claimTaken
)

func (s *Service) MovePictures(ctx context.Context, now time.Time) (int64, error) {
	var moved int64
	for range picturesPerRun {
		claimed, outcome, err := s.claim(ctx, now)
		if err != nil {
			return moved, err
		}
		switch outcome {
		case claimNone:
			return moved, nil
		case claimSkipped:
			continue
		case claimTaken:
		}
		stored, err := s.storePicture(ctx, claimed)
		if err != nil {
			return moved, err
		}
		if stored {
			moved++
		}
	}
	return moved, nil
}

func (s *Service) claim(ctx context.Context, now time.Time) (claimedPicture, claimOutcome, error) {
	var claimed claimedPicture
	outcome := claimNone
	failure := ""
	err := s.write(ctx, func(repos repositories.Repositories, instant time.Time) error {
		within, err := s.withinStorageBound(ctx, repos, 0)
		if err != nil {
			return err
		}
		candidate, err := repos.BankImport.NextStagedPicture(ctx, now.Add(-domain.BankPictureClaimLease))
		if errors.Is(err, repositories.ErrNotFound) {
			return nil
		}
		if err != nil {
			return err
		}
		outcome = claimSkipped
		claimed.failed = candidate.ID
		if _, err := repos.BankImport.LockTaskForPicture(ctx, candidate.Task); err != nil {
			return err
		}
		picture, err := repos.BankImport.LockStagedPicture(ctx, candidate.ID)
		if errors.Is(err, repositories.ErrNotFound) {
			return nil
		}
		if err != nil {
			return err
		}
		switch {
		case picture.ClaimedAt != nil:
			failure = "abandoned"
		case !within:
			failure = "storage_bound"
		}
		if failure != "" {
			return s.failPicture(ctx, repos, picture.Task, picture.ID, instant)
		}
		extension, image := pictureExtensions[picture.MediaType]
		filename := fmt.Sprintf("image-%d%s", picture.Position, extension)
		if !image {
			resourceExtension, ok := files.OperatorResourceExtension(picture.MediaType)
			if !ok {
				failure = "invalid_media_type"
				return s.failPicture(ctx, repos, picture.Task, picture.ID, instant)
			}
			filename = fmt.Sprintf("resource-%d%s", picture.Position, resourceExtension)
		}
		key, err := s.deps.Files.BeginOperatorPicture(ctx, repos, picture.ID, filename, picture.SizeBytes, instant)
		if err != nil {
			return err
		}
		if err := repos.BankImport.ClaimPicture(ctx, picture.ID, instant); err != nil {
			return err
		}
		claimed, outcome = claimedPicture{picture: picture, key: key}, claimTaken
		return nil
	})
	if err != nil {
		return claimedPicture{}, claimNone, err
	}
	if failure != "" {
		s.deps.Logger.LogAttrs(ctx, slog.LevelError, "bank.picture_move_failed", attachmentAttribute(claimed.failed), slog.String("kind", failure))
	}
	return claimed, outcome, nil
}

func (s *Service) storePicture(ctx context.Context, claimed claimedPicture) (bool, error) {
	picture := claimed.picture
	putting, cancel := context.WithTimeout(ctx, domain.BankPictureMoveTimeout)
	putErr := s.deps.Files.PutOperatorPicture(putting, claimed.key, picture.Bytes, picture.MediaType)
	cancel()
	stored := false
	failure := ""
	settling := context.WithoutCancel(ctx)
	err := s.write(settling, func(repos repositories.Repositories, now time.Time) error {
		stored, failure = false, failureOf(putErr)
		if _, err := repos.BankImport.LockTaskForPicture(settling, picture.Task); err != nil {
			return err
		}
		locked, err := repos.BankImport.LockPicture(settling, picture.ID)
		if err != nil {
			return err
		}
		if locked.State != domain.BankPictureStaged {
			return s.deps.Files.DiscardOperatorPicture(settling, repos, picture.ID, now)
		}
		if putErr == nil {
			bound, err := s.deps.Files.SettleOperatorPicture(settling, repos, repositories.BoundBankPicture{
				ID: picture.ID, StorageKey: claimed.key, MediaType: picture.MediaType, SizeBytes: picture.SizeBytes, SHA256: picture.SHA256,
				Width: picture.Width, Height: picture.Height, Now: now,
			})
			if err != nil {
				return err
			}
			if bound {
				stored = true
				return s.completeMove(settling, repos, picture, now)
			}
			failure = "cleanup_requested"
		}
		if err := s.deps.Files.DiscardOperatorPicture(settling, repos, picture.ID, now); err != nil {
			return err
		}
		return s.failPicture(settling, repos, picture.Task, picture.ID, now)
	})
	if err != nil {
		return false, err
	}
	if stored {
		s.deps.Logger.LogAttrs(ctx, slog.LevelDebug, "bank.picture_moved", attachmentAttribute(picture.ID), slog.Int64("size", picture.SizeBytes))
		return true, nil
	}
	if failure == "" {
		return false, nil
	}
	s.deps.Logger.LogAttrs(ctx, slog.LevelError, "bank.picture_move_failed", attachmentAttribute(picture.ID), slog.String("kind", failure))
	return false, nil
}

func failureOf(putErr error) string {
	if putErr == nil {
		return ""
	}
	return core.ErrorKind(putErr)
}

func (s *Service) completeMove(ctx context.Context, repos repositories.Repositories, picture repositories.StagedBankPicture, now time.Time) error {
	if err := repos.Bank.AddSharedTaskReference(ctx, picture.Task, picture.ID, now); err != nil {
		return err
	}
	if _, err := repos.BankImport.SettlePicture(ctx, picture.ID, domain.BankPictureMoved, now); err != nil {
		return err
	}
	return s.applyPendingUpdate(ctx, repos, picture.Task, now)
}

func (s *Service) applyPendingUpdate(ctx context.Context, repos repositories.Repositories, task domain.SharedTaskID, now time.Time) error {
	pending, err := repos.BankImport.LockUpdate(ctx, task)
	if errors.Is(err, repositories.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	images, err := attachmentIDsOf(pending.Content.Blocks)
	if errors.Is(err, errInvalidStoredPicture) {
		return s.dropUpdate(ctx, repos, task, now)
	}
	if err != nil {
		return err
	}
	states, err := repos.BankImport.PictureStates(ctx, task, images)
	if err != nil {
		return err
	}
	for _, image := range images {
		switch states[image] {
		case domain.BankPictureStaged:
			return nil
		case domain.BankPictureFailed:
			return s.dropUpdate(ctx, repos, task, now)
		case domain.BankPictureMoved:
		}
	}
	if err := requireMovedFiles(ctx, repos, task, pending.Content.Blocks); err != nil {
		if errors.Is(err, ErrPicturesStaged) || errors.Is(err, errInvalidStoredPicture) {
			return s.dropUpdate(ctx, repos, task, now)
		}
		return err
	}
	return s.apply(ctx, repos, task, pending.Content, now)
}

func (s *Service) failPicture(ctx context.Context, repos repositories.Repositories, task domain.SharedTaskID, picture domain.AttachmentID, now time.Time) error {
	if _, err := repos.BankImport.SettlePicture(ctx, picture, domain.BankPictureFailed, now); err != nil {
		return err
	}
	pending, err := repos.BankImport.LockUpdate(ctx, task)
	if errors.Is(err, repositories.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	images, err := attachmentIDsOf(pending.Content.Blocks)
	if errors.Is(err, errInvalidStoredPicture) {
		return s.dropUpdate(ctx, repos, task, now)
	}
	if err != nil || !slices.Contains(images, picture) {
		return err
	}
	return s.dropUpdate(ctx, repos, task, now)
}

func (s *Service) dropUpdate(ctx context.Context, repos repositories.Repositories, task domain.SharedTaskID, now time.Time) error {
	if _, err := repos.BankImport.DeleteUpdate(ctx, task); err != nil {
		return err
	}
	current, err := repos.BankImport.TaskBlocks(ctx, task)
	if err != nil {
		return err
	}
	named, err := attachmentIDsOf(current)
	if err != nil {
		return err
	}
	if _, err := repos.BankImport.FailStagedPicturesOutside(ctx, task, named, now); err != nil {
		return err
	}
	return s.pruneReferences(ctx, repos, task, named, now)
}
