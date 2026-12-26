package files

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"io"
	"strings"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/accounts"
	"ovc/backend/internal/services/boards"
	"ovc/backend/internal/services/meetings"
)

const maxWhiteboardsPerTutor = 100

var (
	ErrWhiteboardLimit  = errors.New("whiteboard library limit")
	ErrWhiteboardTitle  = errors.New("invalid whiteboard title")
	ErrWhiteboardObject = errors.New("invalid stored whiteboard object")
)

type WhiteboardRoomGuard func(context.Context, meetings.TutorBoardTransaction) error

func whiteboardPolicy() uploadPolicy {
	return uploadPolicy{
		context: domain.ContextWhiteboard, keyPrefix: domain.WhiteboardKeyPrefix, maxBytes: boards.MaxStoredSnapshotBytes,
		counted: []domain.AttachmentContext{domain.ContextWhiteboard}, openLimit: domain.LibraryOpenUploadsPerTutor,
		class: domain.UploadCapacityLibrary, kinds: kindPolicy{allowed: []fileKind{kindWhiteboard}},
	}
}

func (s *Service) SaveRoomWhiteboard(ctx context.Context, guard WhiteboardRoomGuard, title string, raw []byte) (repositories.WhiteboardEntry, error) {
	title = strings.TrimSpace(title)
	if _, _, valid := domain.LibraryTitleLimits.Check(title); !valid {
		return repositories.WhiteboardEntry{}, ErrWhiteboardTitle
	}
	var principal accounts.Principal
	err := guard(ctx, func(_ context.Context, _ repositories.Repositories, room meetings.TutorBoardRoom) error {
		principal = accounts.Principal{UserID: room.Tutor, SessionID: room.Session, Role: domain.RoleTutor, State: domain.AccountActive}
		return nil
	})
	if err != nil {
		return repositories.WhiteboardEntry{}, err
	}

	stored, err := boards.EncodeSnapshot(raw)
	if err != nil {
		return repositories.WhiteboardEntry{}, err
	}
	if err := boards.ValidateEditableSnapshot(raw); err != nil {
		return repositories.WhiteboardEntry{}, err
	}
	target := uploadTarget{policy: whiteboardPolicy(), scope: ownLibraryScope{}, hourly: s.libraryHourly}
	admission, err := s.beginUpload(ctx, target, principal, int64(len(stored)))
	if err != nil {
		return repositories.WhiteboardEntry{}, err
	}
	defer admission.Close(ctx)
	uploaded, err := admission.Upload(ctx, "snapshot.ovcboard", bytes.NewReader(stored), func() error { return nil })
	if err != nil {
		return repositories.WhiteboardEntry{}, err
	}

	var entry repositories.WhiteboardEntry
	err = guard(ctx, func(ctx context.Context, repos repositories.Repositories, room meetings.TutorBoardRoom) error {
		if room.Tutor != principal.UserID || room.Session != principal.SessionID {
			return meetings.ErrUnauthenticated
		}
		count, err := repos.Whiteboards.Count(ctx, room.Tutor)
		if err != nil {
			return err
		}
		if count >= maxWhiteboardsPerTutor {
			return ErrWhiteboardLimit
		}
		attachment, err := repos.Attachments.Lock(ctx, uploaded.ID)
		if err != nil {
			return err
		}
		if attachment.UploaderID == nil || *attachment.UploaderID != room.Tutor ||
			attachment.Context != domain.ContextWhiteboard || attachment.State != domain.AttachmentPending ||
			attachment.ExpiresAt == nil || !room.Now.Before(*attachment.ExpiresAt) {
			return ErrOutOfScope
		}
		if err := repos.Whiteboards.Create(ctx, room.Tutor, room.Lesson, uploaded.ID, title, room.Now); err != nil {
			return err
		}
		charged, err := repos.Library.Charge(ctx, room.Tutor, uploaded.ID, room.Now)
		if err != nil {
			return err
		}
		if !charged {
			return ErrQuotaExceeded
		}
		entry = repositories.WhiteboardEntry{AttachmentID: uploaded.ID, Title: title, CreatedAt: room.Now}
		return nil
	})
	if err != nil {
		return repositories.WhiteboardEntry{}, err
	}
	return entry, nil
}

func (s *Service) OpenRoomWhiteboard(ctx context.Context, guard WhiteboardRoomGuard, id domain.AttachmentID) ([]byte, error) {
	load := func(object *repositories.WhiteboardObject) meetings.TutorBoardTransaction {
		return func(ctx context.Context, repos repositories.Repositories, room meetings.TutorBoardRoom) error {
			found, err := repos.Whiteboards.Object(ctx, room.Tutor, id)
			if err != nil {
				return err
			}
			*object = found
			return nil
		}
	}
	var object repositories.WhiteboardObject
	if err := guard(ctx, load(&object)); err != nil {
		return nil, err
	}
	body, err := s.deps.Objects.Open(ctx, object.StorageKey)
	if err != nil {
		return nil, err
	}
	stored, readErr := io.ReadAll(io.LimitReader(body, boards.MaxStoredSnapshotBytes+1))
	if err := errors.Join(readErr, body.Close()); err != nil {
		return nil, err
	}
	sum := sha256.Sum256(stored)
	if object.SizeBytes == nil || *object.SizeBytes != int64(len(stored)) || !bytes.Equal(sum[:], object.Sha256) {
		return nil, ErrWhiteboardObject
	}
	snapshot, err := boards.DecodeSnapshot(stored)
	if err != nil {
		return nil, err
	}
	if err := boards.ValidateEditableSnapshot(snapshot); err != nil {
		return nil, err
	}
	var current repositories.WhiteboardObject
	if err := guard(ctx, load(&current)); err != nil {
		return nil, err
	}
	if current.StorageKey != object.StorageKey {
		return nil, ErrWhiteboardObject
	}
	return snapshot, nil
}

func (s *Service) ListRoomWhiteboards(ctx context.Context, guard WhiteboardRoomGuard) ([]repositories.WhiteboardEntry, error) {
	var entries []repositories.WhiteboardEntry
	err := guard(ctx, func(ctx context.Context, repos repositories.Repositories, room meetings.TutorBoardRoom) error {
		var err error
		entries, err = repos.Whiteboards.List(ctx, room.Tutor)
		return err
	})
	return entries, err
}

func (s *Service) ListLibraryWhiteboards(ctx context.Context, principal accounts.Principal) ([]repositories.WhiteboardEntry, error) {
	if principal.Role != domain.RoleTutor {
		return nil, ErrNotFound
	}
	var entries []repositories.WhiteboardEntry
	err := s.deps.Store.WithTx(ctx, func(repos repositories.Repositories) error {
		now, err := s.deps.Clock.InstantWithin(ctx, repos.TestClock)
		if err != nil {
			return err
		}
		if err := s.lockUploader(ctx, repos, principal, now); err != nil {
			return err
		}
		entries, err = repos.Whiteboards.List(ctx, principal.UserID)
		return err
	})
	return entries, err
}
