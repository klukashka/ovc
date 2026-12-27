package boards

import (
	"bytes"
	"compress/gzip"
	"encoding/base64"
	"encoding/json"
	"errors"
	"math/rand/v2"
	"strings"
	"testing"
)

func TestSnapshotRoundTrip(t *testing.T) {
	raw := []byte(`{"version": 1, "pages": [
		{"content":{"shapes":[{"type":"text","props":{"text":"Уравнение"}},{"type":"geo","props":{"w":115}}],"rootShapeIds":[]}},
		{"content":{"shapes":[{"type":"draw","props":{"segments":[{"points":[{"x":2.125,"y":3.25,"z":0.7}]}]}}]}}
	]}`)
	var want bytes.Buffer
	if err := json.Compact(&want, raw); err != nil {
		t.Fatal(err)
	}
	stored, err := EncodeSnapshot(raw)
	if err != nil {
		t.Fatal(err)
	}

	got, err := DecodeSnapshot(stored)

	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(got, want.Bytes()) {
		t.Fatal("snapshot changed on round trip")
	}
}

func TestSnapshotEncodingIsDeterministic(t *testing.T) {
	raw := []byte(`{"version":1,"pages":[{"content":{"shapes":[]}}]}`)
	stored, err := EncodeSnapshot(raw)
	if err != nil {
		t.Fatal(err)
	}

	again, err := EncodeSnapshot(raw)

	if err != nil || !bytes.Equal(stored, again) {
		t.Fatal("snapshot compression must be deterministic")
	}
}

func TestSnapshotRejectsAmbiguousKeys(t *testing.T) {
	for name, raw := range map[string]string{
		"version alias":     `{"version":1,"Version":1,"pages":[{"content":{"shapes":[]}}]}`,
		"duplicate version": `{"version":1,"version":1,"pages":[{"content":{"shapes":[]}}]}`,
		"pages alias":       `{"version":1,"pages":[{"content":{"shapes":[]}}],"Pages":[{"content":{"shapes":[]}}]}`,
		"duplicate pages":   `{"version":1,"pages":[{"content":{"shapes":[]}}],"pages":[{"content":{"shapes":[]}}]}`,
		"content alias":     `{"version":1,"pages":[{"content":{"shapes":[]},"Content":{"shapes":[]}}]}`,
		"duplicate content": `{"version":1,"pages":[{"content":{"shapes":[]},"content":{"shapes":[]}}]}`,
		"shapes alias":      `{"version":1,"pages":[{"content":{"shapes":[{}],"Shapes":[]}}]}`,
		"duplicate shapes":  `{"version":1,"pages":[{"content":{"shapes":[{}],"shapes":[]}}]}`,
	} {
		t.Run(name, func(t *testing.T) {
			var compressed bytes.Buffer
			zw := gzip.NewWriter(&compressed)
			if _, err := zw.Write([]byte(raw)); err != nil {
				t.Fatal(err)
			}
			if err := zw.Close(); err != nil {
				t.Fatal(err)
			}

			_, encodeErr := EncodeSnapshot([]byte(raw))
			_, decodeErr := DecodeSnapshot(compressed.Bytes())

			if !errors.Is(encodeErr, ErrInvalidSnapshot) || !errors.Is(decodeErr, ErrInvalidSnapshot) {
				t.Fatalf("expected invalid snapshot from both operations, got encode %v, decode %v", encodeErr, decodeErr)
			}
		})
	}
}

func TestSnapshotEnvelopeLimits(t *testing.T) {
	const empty = `{"content":{"shapes":[]}}`
	for name, raw := range map[string]string{
		"version":         `{"version":2,"pages":[` + empty + `]}`,
		"no pages":        `{"version":1,"pages":[]}`,
		"page limit":      `{"version":1,"pages":[` + strings.Repeat(empty+",", MaxSnapshotPages) + empty + `]}`,
		"missing content": `{"version":1,"pages":[{}]}`,
		"missing shapes":  `{"version":1,"pages":[{"content":{}}]}`,
		"shape limit":     `{"version":1,"pages":[{"content":{"shapes":[` + strings.Repeat("{},", MaxSnapshotShapes) + `{}]}}]}`,
		"invalid UTF-8":   `{"version":1,"pages":[{"content":{"shapes":[],"text":"` + string([]byte{0xff}) + `"}}]}`,
		"trailing JSON":   `{"version":1,"pages":[` + empty + `]} null`,
		"decoded size":    strings.Repeat(" ", MaxSnapshotBytes+1),
	} {
		t.Run(name, func(t *testing.T) {
			_, err := EncodeSnapshot([]byte(raw))

			if !errors.Is(err, ErrInvalidSnapshot) {
				t.Fatalf("expected invalid snapshot, got %v", err)
			}
		})
	}
}

func TestEncodeSnapshotAcceptsStructuralLimits(t *testing.T) {
	const emptyPage = `{"content":{"shapes":[]}}`
	firstPage := `{"content":{"shapes":[` + strings.Repeat("{},", MaxSnapshotShapes-2) + `{}]}}`
	lastPage := `{"content":{"shapes":[{}]}}`
	raw := []byte(`{"version":1,"pages":[` + firstPage + "," +
		strings.Repeat(emptyPage+",", MaxSnapshotPages-2) + lastPage + `]}`)

	_, err := EncodeSnapshot(raw)

	if err != nil {
		t.Fatal(err)
	}
}

func TestEncodeSnapshotCountsShapesAcrossPages(t *testing.T) {
	firstPage := `{"content":{"shapes":[` + strings.Repeat("{},", MaxSnapshotShapes-1) + `{}]}}`
	raw := []byte(`{"version":1,"pages":[` + firstPage + `,{"content":{"shapes":[{}]}}]}`)

	_, err := EncodeSnapshot(raw)

	if !errors.Is(err, ErrInvalidSnapshot) {
		t.Fatalf("expected shape count refusal, got %v", err)
	}
}

func TestEncodeSnapshotRejectsOversizedCompressedResult(t *testing.T) {
	random := rand.NewChaCha8([32]byte{1})
	blob := make([]byte, 3<<20)
	if _, err := random.Read(blob); err != nil {
		t.Fatal(err)
	}
	raw := []byte(`{"version":1,"pages":[{"content":{"shapes":[],"fixture":"` +
		base64.StdEncoding.EncodeToString(blob) + `"}}]}`)

	_, err := EncodeSnapshot(raw)

	if !errors.Is(err, ErrInvalidSnapshot) || !strings.Contains(err.Error(), "stored size limit") {
		t.Fatalf("expected stored size refusal, got %v", err)
	}
}

func TestDecodeSnapshotRejectsMalformedStorage(t *testing.T) {
	stored, err := EncodeSnapshot([]byte(`{"version":1,"pages":[{"content":{"shapes":[]}}]}`))
	if err != nil {
		t.Fatal(err)
	}
	var oversized bytes.Buffer
	zw := gzip.NewWriter(&oversized)
	if _, err := zw.Write(bytes.Repeat([]byte(" "), MaxSnapshotBytes+1)); err != nil {
		t.Fatal(err)
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	for name, blob := range map[string][]byte{
		"truncated":        stored[:len(stored)-1],
		"trailing bytes":   append(bytes.Clone(stored), '!'),
		"multiple members": append(bytes.Clone(stored), stored...),
		"stored size":      make([]byte, MaxStoredSnapshotBytes+1),
		"decoded size":     oversized.Bytes(),
	} {
		t.Run(name, func(t *testing.T) {
			_, err := DecodeSnapshot(blob)

			if !errors.Is(err, ErrInvalidSnapshot) {
				t.Fatalf("expected invalid snapshot, got %v", err)
			}
		})
	}
}
