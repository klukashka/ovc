package files

import (
	"bufio"
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"io"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

type OperatorPicture struct {
	Bytes     []byte
	MediaType string
	Extension string
	SHA256    []byte
	Width     *int32
	Height    *int32
}

func InspectOperatorPicture(name string, data []byte) (OperatorPicture, error) {
	if len(data) > domain.BankImportPictureMaxBytes {
		return OperatorPicture{}, ErrTooLarge
	}
	head := data[:min(len(data), detectionBytes)]
	kind, detected := promptImageKinds.detect(head, name)
	if !detected || len(head) == 0 {
		return OperatorPicture{}, ErrUnsupported
	}
	filtered, size, err := filterOperatorPicture(kind, data)
	if err != nil {
		return OperatorPicture{}, err
	}
	if len(filtered) == 0 || len(filtered) > domain.BankImportPictureMaxBytes {
		return OperatorPicture{}, ErrUnsupported
	}
	if !size.known() {
		return OperatorPicture{}, ErrUnsupported
	}
	width, widthFits := int32Of(size.width)
	height, heightFits := int32Of(size.height)
	if !size.previewable() || !widthFits || !heightFits {
		return OperatorPicture{}, ErrTooLarge
	}
	sum := sha256.Sum256(filtered)
	return OperatorPicture{
		Bytes: filtered, MediaType: kind.mediaType(), Extension: ruleOf(kind).extensions[0], SHA256: sum[:], Width: &width, Height: &height,
	}, nil
}

func filterOperatorPicture(kind fileKind, data []byte) ([]byte, pictureSize, error) {
	if kind == kindWebP {
		return filterWebP(data)
	}
	var output bytes.Buffer
	input := bufio.NewReaderSize(bytes.NewReader(data), detectionBytes)
	size, err := filterPicture(kind, input, &output)
	if err != nil {
		return nil, pictureSize{}, err
	}
	if _, err := io.Copy(io.Discard, input); err != nil {
		return nil, pictureSize{}, err
	}
	return output.Bytes(), size, nil
}

func (s *Service) BeginOperatorPicture(
	ctx context.Context, repos repositories.Repositories, id domain.AttachmentID, filename string, size int64, now time.Time,
) (string, error) {
	_, keyText, err := core.RandomToken(s.deps.Random, storageKeyBytes)
	if err != nil {
		return "", err
	}
	key := domain.BankImportKeyPrefix + keyText
	if err := repos.BankImport.CreateUploadingPicture(ctx, id, key, filename, size, now); err != nil {
		return "", err
	}
	if err := repos.UploadIntents.Create(ctx, id, key, domain.UploadCapacityLibrary, now); err != nil {
		return "", err
	}
	return key, nil
}

func (s *Service) PutOperatorPicture(ctx context.Context, key string, data []byte, mediaType string) error {
	return s.deps.Objects.Put(ctx, key, data, mediaType)
}

func (s *Service) SettleOperatorPicture(ctx context.Context, repos repositories.Repositories, picture repositories.BoundBankPicture) (bool, error) {
	attachment, err := repos.Attachments.Lock(ctx, picture.ID)
	if errors.Is(err, repositories.ErrNotFound) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if attachment.Context != domain.ContextBankImport || attachment.State != domain.AttachmentUploading {
		return false, nil
	}
	intent, err := repos.UploadIntents.Lock(ctx, picture.ID)
	if errors.Is(err, repositories.ErrNotFound) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if intent.StorageKey != picture.StorageKey || intent.CleanupRequested {
		return false, nil
	}
	bound, err := repos.BankImport.BindPicture(ctx, picture)
	if err != nil || !bound {
		return false, err
	}
	return true, repos.UploadIntents.Remove(ctx, picture.ID, picture.StorageKey, picture.Now)
}

func (s *Service) DiscardOperatorPicture(ctx context.Context, repos repositories.Repositories, id domain.AttachmentID, now time.Time) error {
	locked, err := repos.Attachments.Lock(ctx, id)
	if errors.Is(err, repositories.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	if locked.Context != domain.ContextBankImport {
		return repositories.ErrUploadTransition
	}
	if locked.State == domain.AttachmentDeleted {
		return nil
	}
	if locked.State != domain.AttachmentUploading {
		return repositories.ErrUploadTransition
	}
	return s.discard(ctx, repos, id, now)
}
