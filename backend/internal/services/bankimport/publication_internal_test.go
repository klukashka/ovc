package bankimport

import (
	"errors"
	"testing"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

func TestRepeatedResourceCountsEachTime(t *testing.T) {
	t.Parallel()
	for _, test := range []struct {
		name  string
		count int
		want  error
	}{
		{"at limit", 2, nil},
		{"above limit", 3, ErrPicturesStaged},
	} {
		t.Run(test.name, func(t *testing.T) {
			id := domain.AttachmentID{1}
			size := int64(domain.BankImportResourceMaxBytes)
			mime := "application/pdf"
			file := repositories.BankBoundPictureHash{ID: id, MediaType: &mime, SizeBytes: &size, MovedHere: true}
			moved := map[domain.AttachmentID]repositories.BankBoundPictureHash{id: file}
			refs := make([]promptFile, test.count)
			for i := range refs {
				refs[i] = promptFile{id: id, resource: true}
			}

			err := validatePromptFiles(refs, moved)

			if !errors.Is(err, test.want) {
				t.Fatalf("got %v, want %v", err, test.want)
			}
		})
	}
}
