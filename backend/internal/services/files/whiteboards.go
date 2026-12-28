package files

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"io"
	"strings"

	"ovc/backend/internal/core"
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

type WhiteboardEntry = repositories.WhiteboardEntry

func whiteboardPolicy() uploadPolicy {
	return uploadPolicy{
		context: domain.ContextWhiteboard, keyPrefix: domain.WhiteboardKeyPrefix, maxBytes: boards.MaxStoredSnapshotBytes,
		counted: []domain.AttachmentContext{domain.ContextWhiteboard}, openLimit: domain.LibraryOpenUploadsPerTutor,
		class: domain.UploadCapacityLibrary, kinds: kindPolicy{allowed: []fileKind{kindWhiteboard}},
	}
}

func (s *Service) SaveRoomWhiteboard(ctx context.Context, guard WhiteboardRoomGuard, title string, raw []byte) (WhiteboardEntry, error) {
	title = strings.TrimSpace(title)
	if _, _, valid := domain.LibraryTitleLimits.Check(title); !valid {
		return WhiteboardEntry{}, ErrWhiteboardTitle
	}
	var principal accounts.Principal
	err := guard(ctx, func(_ context.Context, _ repositories.Repositories, room meetings.TutorBoardRoom) error {
		principal = accounts.Principal{UserID: room.Tutor, SessionID: room.Session, Role: domain.RoleTutor, State: domain.AccountActive}
		return nil
	})
	if err != nil {
		return WhiteboardEntry{}, err
	}

	stored, err := boards.EncodeSnapshot(raw)
	if err != nil {
		return WhiteboardEntry{}, err
	}
	if err := boards.ValidateEditableSnapshot(raw); err != nil {
		return WhiteboardEntry{}, err
	}
	target := uploadTarget{policy: whiteboardPolicy(), scope: ownLibraryScope{}, hourly: s.libraryHourly}
	admission, err := s.beginUpload(ctx, target, principal, int64(len(stored)))
	if err != nil {
		return WhiteboardEntry{}, err
	}
	defer admission.Close(ctx)
	uploaded, err := admission.Upload(ctx, "snapshot.ovcboard", bytes.NewReader(stored), func() error { return nil })
	if err != nil {
		return WhiteboardEntry{}, err
	}

	var entry WhiteboardEntry
	err = guard(ctx, func(ctx context.Context, repos repositories.Repositories, room meetings.TutorBoardRoom) error {
		if room.Tutor != principal.UserID || room.Session != principal.SessionID {
			return meetings.ErrUnauthenticated
		}
		count, err := repos.Whiteboards.Count(ctx, room.Tutor)
		if err != nil {
			return err
		}
		if count.Originals >= maxWhiteboardsPerTutor {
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
		entry = WhiteboardEntry{ID: domain.WhiteboardID(uploaded.ID), Title: title, CreatedAt: room.Now}
		return nil
	})
	if err != nil {
		return WhiteboardEntry{}, err
	}
	return entry, nil
}

type WhiteboardRevision struct {
	Title    string
	Number   int64
	Snapshot []byte
}

type whiteboardReader func(context.Context) (repositories.WhiteboardObject, error)

func whiteboardObject(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, id domain.WhiteboardID) (repositories.WhiteboardObject, error) {
	object, err := repos.Whiteboards.Object(ctx, tutor, id)
	if errors.Is(err, repositories.ErrNotFound) {
		return repositories.WhiteboardObject{}, ErrNotFound
	}
	return object, err
}

type RoomWhiteboardSnapshot struct {
	ID       domain.WhiteboardID
	Snapshot []byte
	Retained bool
}

func (s *Service) OpenRoomWhiteboard(ctx context.Context, guard WhiteboardRoomGuard, id domain.WhiteboardID) (RoomWhiteboardSnapshot, error) {
	var copyID domain.WhiteboardID
	var needsCopy bool
	err := guard(ctx, func(ctx context.Context, repos repositories.Repositories, room meetings.TutorBoardRoom) error {
		original, err := whiteboardObject(ctx, repos, room.Tutor, id)
		if err != nil {
			return err
		}
		if original.IsCopy && original.SourceLessonID != nil && *original.SourceLessonID == room.Lesson {
			copyID = id
			return nil
		}
		copyID, err = repos.Whiteboards.LessonCopy(ctx, room.Tutor, room.Lesson, id)
		if errors.Is(err, repositories.ErrNotFound) {
			copyID, needsCopy = id, true
			return nil
		}
		return err
	})
	if err != nil {
		return RoomWhiteboardSnapshot{}, err
	}
	revision, err := s.openWhiteboard(ctx, func(ctx context.Context) (repositories.WhiteboardObject, error) {
		var entry repositories.WhiteboardObject
		err := guard(ctx, func(ctx context.Context, repos repositories.Repositories, room meetings.TutorBoardRoom) error {
			var err error
			entry, err = whiteboardObject(ctx, repos, room.Tutor, copyID)
			return err
		})
		return entry, err
	})
	if err != nil {
		return RoomWhiteboardSnapshot{}, err
	}
	if !needsCopy {
		return RoomWhiteboardSnapshot{ID: copyID, Snapshot: revision.Snapshot, Retained: true}, nil
	}
	return s.keepRoomWhiteboardCopy(ctx, guard, id, revision)
}

func (s *Service) keepRoomWhiteboardCopy(
	ctx context.Context, guard WhiteboardRoomGuard, id domain.WhiteboardID, revision WhiteboardRevision,
) (RoomWhiteboardSnapshot, error) {
	result := RoomWhiteboardSnapshot{ID: id, Snapshot: revision.Snapshot}
	err := guard(ctx, func(ctx context.Context, repos repositories.Repositories, room meetings.TutorBoardRoom) error {
		original, err := whiteboardObject(ctx, repos, room.Tutor, id)
		if err != nil {
			return err
		}
		if original.Revision != revision.Number {
			return ErrWhiteboardRevision
		}
		_, err = repos.Whiteboards.LessonCopy(ctx, room.Tutor, room.Lesson, id)
		if err == nil {
			return ErrWhiteboardRevision
		}
		if !errors.Is(err, repositories.ErrNotFound) {
			return err
		}
		count, err := repos.Whiteboards.Count(ctx, room.Tutor)
		if err != nil || count.Copies >= maxWhiteboardsPerTutor {
			return err
		}
		copyID, err := core.NewID[domain.WhiteboardID](s.deps.Random)
		if err != nil {
			return err
		}
		if err := repos.Whiteboards.Copy(ctx, room.Tutor, room.Lesson, copyID, id, original.AttachmentID, original.Title, room.Now); err != nil {
			return err
		}
		result.ID, result.Retained = copyID, true
		return nil
	})
	return result, err
}

func (s *Service) openWhiteboard(ctx context.Context, current whiteboardReader) (WhiteboardRevision, error) {
	object, err := current(ctx)
	if err != nil {
		return WhiteboardRevision{}, err
	}
	body, err := s.deps.Objects.Open(ctx, object.StorageKey)
	if err != nil {
		return WhiteboardRevision{}, err
	}
	stored, readErr := io.ReadAll(io.LimitReader(body, boards.MaxStoredSnapshotBytes+1))
	if err := errors.Join(readErr, body.Close()); err != nil {
		return WhiteboardRevision{}, err
	}
	sum := sha256.Sum256(stored)
	if object.SizeBytes == nil || *object.SizeBytes != int64(len(stored)) || !bytes.Equal(sum[:], object.Sha256) {
		return WhiteboardRevision{}, ErrWhiteboardObject
	}
	snapshot, err := boards.DecodeSnapshot(stored)
	if err != nil {
		return WhiteboardRevision{}, err
	}
	if err := boards.ValidateEditableSnapshot(snapshot); err != nil {
		return WhiteboardRevision{}, err
	}
	latest, err := current(ctx)
	if err != nil {
		return WhiteboardRevision{}, err
	}
	if latest.AttachmentID != object.AttachmentID || latest.Revision != object.Revision {
		return WhiteboardRevision{}, ErrWhiteboardRevision
	}
	return WhiteboardRevision{Title: object.Title, Number: object.Revision, Snapshot: snapshot}, nil
}

func (s *Service) ListRoomWhiteboards(ctx context.Context, guard WhiteboardRoomGuard) ([]WhiteboardEntry, error) {
	var entries []WhiteboardEntry
	err := guard(ctx, func(ctx context.Context, repos repositories.Repositories, room meetings.TutorBoardRoom) error {
		var err error
		entries, err = repos.Whiteboards.List(ctx, room.Tutor)
		return err
	})
	return entries, err
}

func (s *Service) ListLibraryWhiteboards(ctx context.Context, principal accounts.Principal) ([]WhiteboardEntry, error) {
	if principal.Role != domain.RoleTutor {
		return nil, ErrNotFound
	}
	var entries []WhiteboardEntry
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
