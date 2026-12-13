package files

import (
	"bytes"
	"crypto/sha256"
	"errors"
	"slices"
	"testing"

	"ovc/backend/internal/domain"
)

func TestOperatorResourceContent(t *testing.T) {
	word := containerOf(t, wordDocument(nil, nil))
	cases := []struct {
		name string
		data []byte
		kind fileKind
	}{
		{"audio.MP3", repeated(mpegFrame(), 3), kindMP3},
		{"voice.ogg", oggPage(t, "OpusHead"), kindOGG},
		{"voice.m4a", m4aHeader(t, "M4A "), kindM4A},
		{"voice.wav", []byte("RIFF\x00\x00\x00\x00WAVEfmt "), kindWAV},
		{"table.docx", word, kindDOCX},
		{"notes.odt", containerOf(t, odfText()), kindODT},
		{"notes.PDF", []byte("%PDF-1.7"), kindPDF},
		{"plain.txt", []byte("testftypography"), kindPlainText},
		{"text.txt", []byte("Данные\n1\t2\n"), kindPlainText},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			expected := sha256.Sum256(tc.data)

			got, err := InspectOperatorResource(tc.name, tc.data)

			if err != nil || got.MediaType != tc.kind.mediaType() || got.Extension != ruleOf(tc.kind).extensions[0] || !bytes.Equal(got.Bytes, tc.data) || !bytes.Equal(expected[:], got.SHA256) {
				t.Fatalf("incorrect operator resource for %s: %v", tc.name, err)
			}
		})
	}
}

func TestOperatorResourceRejections(t *testing.T) {
	text := bytes.Repeat([]byte("a"), detectionBytes+1)
	cases := []struct {
		name string
		data []byte
		want error
	}{
		{"voice.oga", oggPage(t, "OpusHead"), ErrUnsupported},
		{"voice.opus", oggPage(t, "OpusHead"), ErrUnsupported},
		{"empty.txt", nil, ErrUnsupported},
		{"control.txt", append(bytes.Clone(text), 0), ErrUnsupported},
		{"incomplete.txt", append(bytes.Clone(text), 0xd0), ErrUnsupported},
		{"image.png", pngSignature, ErrUnsupported},
		{"renamed.pdf", pngSignature, ErrUnsupported},
		{"movie.mp4", m4aHeader(t, "isom", "mp42"), ErrUnsupported},
		{"mixed.m4a", m4aHeader(t, "isom", "M4A ", "mp42"), ErrUnsupported},
		{"renamed.m4a", m4aHeader(t, "isom", "mp42"), ErrUnsupported},
		{"renamed.xlsx", containerOf(t, wordDocument(nil, nil)), ErrContainer},
		{"archive.zip", containerOf(t, wordDocument(nil, nil)), ErrUnsupported},
		{"large.pdf", make([]byte, domain.BankImportResourceMaxBytes+1), ErrTooLarge},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			name, data := tc.name, tc.data

			got, err := InspectOperatorResource(name, data)

			if !errors.Is(err, tc.want) || got.Bytes != nil || got.SHA256 != nil {
				t.Fatalf("expected rejection %v, got %v", tc.want, err)
			}
		})
	}
}

func TestOperatorResourceExtension(t *testing.T) {
	t.Parallel()
	for _, rule := range kindRules {
		t.Run(rule.mediaType, func(t *testing.T) {
			mediaType := rule.kind.mediaType()

			extension, ok := OperatorResourceExtension(mediaType)

			if ok != slices.Contains(operatorResourceKinds.allowed, rule.kind) || ok && extension != rule.extensions[0] {
				t.Fatalf("unexpected extension %q for %s", extension, mediaType)
			}
		})
	}
}
