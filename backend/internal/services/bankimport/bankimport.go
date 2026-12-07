package bankimport

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"ovc/backend/internal/adapters/clock"
	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/files"
)

var (
	ErrUnknownSourceKey = errors.New("no shared task has this source key")
	ErrTombstoned       = errors.New("the source key is tombstoned")
	ErrWrongState       = errors.New("the task's state does not allow this change")
	ErrPicturesStaged   = errors.New("the task's pictures have not been moved to storage yet")
	ErrStorageBound     = errors.New("the bank's stored bytes would pass OVC_BANK_STORAGE_BYTES")
	ErrUnknownRun       = errors.New("no import run has this identifier")
	ErrRunFinished      = errors.New("the import run has already finished")
	ErrRunFile          = errors.New("the import file is not the file the run started with")
	ErrUnknownNode      = errors.New("no bank node has this identifier")
	ErrInvalidNode      = errors.New("the node breaks the taxonomy's rules")
	ErrSlugTaken        = errors.New("a sibling node already has this slug")
	ErrInvalidStructure = errors.New("the exam structure breaks its rules")
	ErrImportFile       = errors.New("the import file cannot be read")
	ErrPictureFolder    = errors.New("the picture folder is a symbolic link or not a folder")
)

type Dependencies struct {
	Store        *repositories.Store
	Clock        clock.Source
	Random       core.RandomSource
	Logger       *slog.Logger
	Files        *files.Service
	Exports      ExportWithdrawer
	StorageBytes int64
}

type Service struct {
	deps Dependencies
}

func New(dependencies Dependencies) *Service {
	if dependencies.Files == nil || dependencies.Exports == nil {
		panic("the bank import service needs the file service and the export effects")
	}
	return &Service{deps: dependencies}
}

func (s *Service) write(ctx context.Context, work func(repos repositories.Repositories, now time.Time) error) error {
	return s.deps.Store.WithTx(ctx, func(repos repositories.Repositories) error {
		now, err := s.deps.Clock.InstantWithin(ctx, repos.TestClock)
		if err != nil {
			return err
		}
		return work(repos, now)
	})
}

func (s *Service) withinStorageBound(ctx context.Context, repos repositories.Repositories, added int64) (bool, error) {
	if err := repos.BankImport.LockStorageBound(ctx); err != nil {
		return false, err
	}
	stored, err := repos.BankImport.StoredBytes(ctx)
	if err != nil {
		return false, err
	}
	return stored+added <= s.deps.StorageBytes, nil
}

func attachmentAttribute(attachment domain.AttachmentID) slog.Attr {
	return slog.String("attachment_id", attachment.String())
}
