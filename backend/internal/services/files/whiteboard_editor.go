package files

import (
	"bytes"
	"context"
	"errors"
	"strings"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/accounts"
	"ovc/backend/internal/services/boards"
	"ovc/backend/internal/services/library"
)

var ErrWhiteboardRevision = errors.New("the whiteboard revision has changed")

type WhiteboardEdit struct {
	Revision int64
	Title    string
	Snapshot []byte
}

func (s *Service) withWhiteboardOwner(
	ctx context.Context, principal accounts.Principal,
	use func(repositories.Repositories, time.Time) error,
) error {
	if principal.Role != domain.RoleTutor {
		return ErrNotFound
	}
	return s.deps.Store.WithTx(ctx, func(repos repositories.Repositories) error {
		now, err := s.deps.Clock.InstantWithin(ctx, repos.TestClock)
		if err != nil {
			return err
		}
		if err := accounts.LockActingAccount(ctx, repos, principal, now, domain.AccountActive); err != nil {
			return err
		}
		if err := repos.TutorProfiles.Lock(ctx, principal.UserID); err != nil {
			return err
		}
		session, err := repos.Sessions.ForBoardShare(ctx, principal.SessionID)
		if errors.Is(err, repositories.ErrNotFound) {
			return accounts.ErrUnauthenticated
		}
		if err != nil {
			return err
		}
		now, err = s.deps.Clock.InstantWithin(ctx, repos.TestClock)
		if err != nil {
			return err
		}
		if session.UserID != principal.UserID || session.RevokedAt != nil || !now.Before(session.ExpiresAt) {
			return accounts.ErrUnauthenticated
		}
		return use(repos, now)
	})
}

func (s *Service) libraryWhiteboardReader(principal accounts.Principal, id domain.WhiteboardID) whiteboardReader {
	return func(ctx context.Context) (repositories.WhiteboardObject, error) {
		var object repositories.WhiteboardObject
		err := s.withWhiteboardOwner(ctx, principal, func(repos repositories.Repositories, _ time.Time) error {
			var err error
			object, err = whiteboardObject(ctx, repos, principal.UserID, id)
			return err
		})
		return object, err
	}
}

func (s *Service) OpenLibraryWhiteboard(ctx context.Context, principal accounts.Principal, id domain.WhiteboardID) (WhiteboardRevision, error) {
	return s.openWhiteboard(ctx, s.libraryWhiteboardReader(principal, id))
}

func (s *Service) EditLibraryWhiteboard(
	ctx context.Context, principal accounts.Principal, id domain.WhiteboardID, edit WhiteboardEdit,
) (int64, error) {
	title := strings.TrimSpace(edit.Title)
	if _, _, valid := domain.LibraryTitleLimits.Check(title); !valid {
		return 0, ErrWhiteboardTitle
	}
	before, err := s.libraryWhiteboardReader(principal, id)(ctx)
	if err != nil {
		return 0, err
	}
	if edit.Revision != before.Revision {
		return 0, ErrWhiteboardRevision
	}
	if err := boards.ValidateEditableSnapshot(edit.Snapshot); err != nil {
		return 0, err
	}
	stored, err := boards.EncodeSnapshot(edit.Snapshot)
	if err != nil {
		return 0, err
	}
	target := uploadTarget{
		policy: whiteboardPolicy(), scope: ownLibraryScope{}, hourly: s.libraryHourly,
		replacement: &whiteboardReplacement{id: id, revision: edit.Revision},
	}
	admission, err := s.beginUpload(ctx, target, principal, int64(len(stored)))
	if err != nil {
		return 0, err
	}
	defer admission.Close(ctx)
	uploaded, err := admission.Upload(ctx, "snapshot.ovcboard", bytes.NewReader(stored), func() error { return nil })
	if err != nil {
		return 0, err
	}
	err = s.withWhiteboardOwner(ctx, principal, func(repos repositories.Repositories, now time.Time) error {
		attachment, err := repos.Attachments.Lock(ctx, uploaded.ID)
		if err != nil {
			return err
		}
		if attachment.UploaderID == nil || *attachment.UploaderID != principal.UserID ||
			attachment.Context != domain.ContextWhiteboard || attachment.State != domain.AttachmentPending ||
			attachment.ExpiresAt == nil || !now.Before(*attachment.ExpiresAt) {
			return ErrOutOfScope
		}
		replaced, err := repos.Whiteboards.ReplaceRevision(ctx, principal.UserID, id, edit.Revision, uploaded.ID, title, now)
		if err != nil {
			return err
		}
		if !replaced {
			return ErrWhiteboardRevision
		}
		old := []domain.AttachmentID{before.AttachmentID}
		if err := repos.Whiteboards.RemoveReference(ctx, id, before.AttachmentID); err != nil {
			return err
		}
		if err := library.ReleaseReferences(ctx, repos, s.deps.Random, s.deps.Logger, domain.ReferenceWhiteboard, old, now); err != nil {
			return err
		}
		charged, err := repos.Library.Charge(ctx, principal.UserID, uploaded.ID, now)
		if err != nil {
			return err
		}
		if !charged {
			return ErrQuotaExceeded
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return edit.Revision + 1, nil
}

func (s *Service) DeleteLibraryWhiteboardCopy(ctx context.Context, principal accounts.Principal, id domain.WhiteboardID) error {
	return s.withWhiteboardOwner(ctx, principal, func(repos repositories.Repositories, now time.Time) error {
		attachment, err := repos.Whiteboards.DeleteCopy(ctx, principal.UserID, id)
		if errors.Is(err, repositories.ErrNotFound) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if err := repos.Whiteboards.RemoveReference(ctx, id, attachment); err != nil {
			return err
		}
		return library.ReleaseReferences(ctx, repos, s.deps.Random, s.deps.Logger, domain.ReferenceWhiteboard, []domain.AttachmentID{attachment}, now)
	})
}
