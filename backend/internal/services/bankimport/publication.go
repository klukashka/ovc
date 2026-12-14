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
	"ovc/backend/internal/services/files"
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
				if err := requireMovedFiles(ctx, repos, task.ID, task.Blocks); err != nil {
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

func requireMovedFiles(ctx context.Context, repos repositories.Repositories, task domain.SharedTaskID, stored []byte) error {
	refs, err := promptFiles(stored)
	if err != nil || len(refs) == 0 {
		return err
	}
	bound, err := repos.BankImport.BoundPictures(ctx, task)
	if err != nil {
		return err
	}
	moved := make(map[domain.AttachmentID]repositories.BankBoundPictureHash, len(bound))
	for _, file := range bound {
		moved[file.ID] = file
	}
	return validatePromptFiles(refs, moved)
}

func validatePromptFiles(refs []promptFile, moved map[domain.AttachmentID]repositories.BankBoundPictureHash) error {
	remaining := int64(domain.BankImportTaskResourceMaxBytes)
	for _, ref := range refs {
		file, ok := moved[ref.id]
		if !ok || file.MediaType == nil {
			return ErrPicturesStaged
		}
		if !ref.resource {
			if _, image := pictureExtensions[*file.MediaType]; !image {
				return ErrPicturesStaged
			}
			continue
		}
		if _, allowed := files.OperatorResourceExtension(*file.MediaType); !allowed || !file.MovedHere ||
			file.SizeBytes == nil || *file.SizeBytes <= 0 || *file.SizeBytes > domain.BankImportResourceMaxBytes || *file.SizeBytes > remaining {
			return ErrPicturesStaged
		}
		remaining -= *file.SizeBytes
	}
	return nil
}

type promptFile struct {
	id       domain.AttachmentID
	resource bool
}

func promptFiles(stored []byte) ([]promptFile, error) {
	var blocks []struct {
		Images    []string `json:"image_ids"`
		Resources []string `json:"resource_ids"`
	}
	if err := json.Unmarshal(stored, &blocks); err != nil {
		return nil, fmt.Errorf("%w: decode a shared task's blocks: %w", errInvalidStoredPicture, err)
	}
	var refs []promptFile
	for _, block := range blocks {
		if len(block.Resources) > domain.BankImportBlockResourceLimit {
			return nil, errInvalidStoredPicture
		}
		for i, ids := range [][]string{block.Images, block.Resources} {
			for _, text := range ids {
				id, valid := domain.ParseUUID[domain.AttachmentID](text)
				if !valid {
					return nil, errInvalidStoredPicture
				}
				refs = append(refs, promptFile{id: id, resource: i == 1})
			}
		}
	}
	return refs, nil
}

func attachmentIDsOf(stored []byte) ([]domain.AttachmentID, error) {
	refs, err := promptFiles(stored)
	if err != nil {
		return nil, err
	}
	var ids []domain.AttachmentID
	for _, ref := range refs {
		if !slices.Contains(ids, ref.id) {
			ids = append(ids, ref.id)
		}
	}
	return ids, nil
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
