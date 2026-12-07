package bankimport

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

var errInvalidStoredPicture = errors.New("a shared task names an invalid picture")

type Status struct {
	Unlisted     int64
	Listed       int64
	TakenDown    int64
	Staged       int64
	Moved        int64
	Failed       int64
	Tombstones   int64
	StoredBytes  int64
	StorageBytes int64
}

func (s *Service) Publish(ctx context.Context, keys []string) ([]string, error) {
	return s.setListing(ctx, keys, domain.SharedTaskUnlisted, domain.SharedTaskListed)
}

func (s *Service) Unpublish(ctx context.Context, keys []string) ([]string, error) {
	return s.setListing(ctx, keys, domain.SharedTaskListed, domain.SharedTaskUnlisted)
}

func (s *Service) setListing(ctx context.Context, keys []string, from domain.SharedTaskState, to domain.SharedTaskState) ([]string, error) {
	unique := slices.Clone(keys)
	slices.Sort(unique)
	unique = slices.Compact(unique)
	for _, key := range unique {
		if !domain.ValidBankSourceKey(key) {
			return nil, ErrUnknownSourceKey
		}
	}
	err := s.write(ctx, func(repos repositories.Repositories, now time.Time) error {
		tasks, err := repos.BankImport.LockTasksByKeys(ctx, unique)
		if err != nil {
			return err
		}
		if len(tasks) != len(unique) {
			return ErrUnknownSourceKey
		}
		if to == domain.SharedTaskListed {
			tombstoned, err := repos.BankImport.TombstonedKeys(ctx, unique)
			if err != nil {
				return err
			}
			if len(tombstoned) > 0 {
				return ErrTombstoned
			}
		}
		for _, task := range tasks {
			if task.State != from {
				return ErrWrongState
			}
			if to == domain.SharedTaskListed {
				if err := requireMovedPictures(ctx, repos, task.ID, task.Blocks); err != nil {
					return err
				}
			}
			change := repositories.SharedTaskStateChange{ID: task.ID, State: to, Now: now}
			if to == domain.SharedTaskListed {
				change.PublishedAt = &now
			}
			if _, err := repos.Bank.SetSharedTaskState(ctx, change); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return unique, nil
}

func requireMovedPictures(ctx context.Context, repos repositories.Repositories, task domain.SharedTaskID, stored []byte) error {
	images, err := imagesOf(stored)
	if err != nil {
		return err
	}
	if len(images) == 0 {
		return nil
	}
	bound, err := repos.BankImport.BoundPictures(ctx, task)
	if err != nil {
		return err
	}
	moved := make(map[domain.AttachmentID]bool, len(bound))
	for _, picture := range bound {
		moved[picture.ID] = true
	}
	for _, image := range images {
		if !moved[image] {
			return ErrPicturesStaged
		}
	}
	return nil
}

func imagesOf(stored []byte) ([]domain.AttachmentID, error) {
	var blocks []domain.TemplateBlock
	if err := json.Unmarshal(stored, &blocks); err != nil {
		return nil, fmt.Errorf("decode a shared task's blocks: %w", err)
	}
	var images []domain.AttachmentID
	for _, block := range blocks {
		if block.ImageIDs == nil {
			continue
		}
		for _, text := range *block.ImageIDs {
			image, valid := domain.ParseUUID[domain.AttachmentID](text)
			if !valid {
				return nil, errInvalidStoredPicture
			}
			if !slices.Contains(images, image) {
				images = append(images, image)
			}
		}
	}
	return images, nil
}

func (s *Service) Status(ctx context.Context) (Status, error) {
	status := Status{StorageBytes: s.deps.StorageBytes}
	err := s.deps.Store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		tasks, err := repos.BankImport.TaskStateCounts(ctx)
		if err != nil {
			return err
		}
		for _, count := range tasks {
			switch count.State {
			case domain.SharedTaskUnlisted:
				status.Unlisted = count.Tasks
			case domain.SharedTaskListed:
				status.Listed = count.Tasks
			case domain.SharedTaskTakenDown:
				status.TakenDown = count.Tasks
			}
		}
		pictures, err := repos.BankImport.PictureStateCounts(ctx)
		if err != nil {
			return err
		}
		for _, count := range pictures {
			switch domain.BankPictureState(count.State) {
			case domain.BankPictureStaged:
				status.Staged = count.Pictures
			case domain.BankPictureMoved:
				status.Moved = count.Pictures
			case domain.BankPictureFailed:
				status.Failed = count.Pictures
			}
		}
		if status.Tombstones, err = repos.BankImport.ActiveTombstones(ctx); err != nil {
			return err
		}
		status.StoredBytes, err = repos.BankImport.StoredBytes(ctx)
		return err
	})
	return status, err
}
