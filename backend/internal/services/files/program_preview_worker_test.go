package files

import (
	"bytes"
	"encoding/binary"
	"errors"
	"image"
	"image/png"
	"net/http"
	"testing"

	"ovc/backend/internal/domain"
)

func TestPreviewRefusesInvalidPageFrames(t *testing.T) {
	for _, tc := range []struct {
		name  string
		frame []byte
	}{
		{"page count", []byte{0, 0, 0, 81}},
		{"page size", []byte{0, 0, 0, 1, 0, 128, 0, 1}},
		{"invalid PNG", []byte{0, 0, 0, 1, 0, 0, 0, 4, 1, 2, 3, 4}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			source := bytes.NewReader(tc.frame)

			_, err := readPreviewPages(source)

			if !errors.Is(err, ErrUnsupported) {
				t.Fatalf("want unsupported preview, got %v", err)
			}
		})
	}
}

func TestPreviewQueueDeduplicatesWhileFull(t *testing.T) {
	w := previewWorker{queue: make(chan previewTask, 1), pending: make(map[domain.AttachmentID]bool)}
	job := previewTask{attachment: domain.AttachmentID{1}}
	w.lookup(job, 1)

	_, duplicate := w.lookup(job, 1)
	_, other := w.lookup(previewTask{attachment: domain.AttachmentID{2}}, 1)

	if duplicate != http.StatusAccepted || other != http.StatusServiceUnavailable || len(w.queue) != 1 {
		t.Fatalf("unexpected queue results %d, %d, depth %d", duplicate, other, len(w.queue))
	}
}

func TestPreviewDecodesAndReencodesPage(t *testing.T) {
	var page, frame bytes.Buffer
	if err := png.Encode(&page, image.NewGray(image.Rect(0, 0, 8, 3))); err != nil {
		t.Fatal(err)
	}
	original := page.Len()
	page.WriteString("discarded trailing bytes")
	frame.Write(binary.BigEndian.AppendUint32(nil, 1))
	length := page.Len()
	if length < 1 || length > 8<<20 {
		t.Fatalf("invalid fixture length %d", length)
	}
	frame.Write(binary.BigEndian.AppendUint32(nil, uint32(length)))
	frame.Write(page.Bytes())

	result, err := readPreviewPages(&frame)

	if err != nil || len(result.pages) != 1 || !bytes.Equal(result.pages[0], page.Bytes()[:original]) {
		t.Fatalf("wrong normalized page: %v", err)
	}
}
