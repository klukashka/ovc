package boards

import (
	"bytes"
	"compress/gzip"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"
	"unicode/utf8"
)

const (
	SnapshotVersion        = 1
	MaxSnapshotBytes       = 8 << 20
	MaxStoredSnapshotBytes = 2 << 20
	MaxSnapshotPages       = 32
	MaxSnapshotShapes      = 3000
)

var ErrInvalidSnapshot = errors.New("invalid whiteboard snapshot")

func EncodeSnapshot(raw []byte) ([]byte, error) {
	if err := validateEnvelope(raw); err != nil {
		return nil, err
	}
	var compact bytes.Buffer
	if err := json.Compact(&compact, raw); err != nil {
		return nil, fmt.Errorf("%w: malformed JSON", ErrInvalidSnapshot)
	}

	var stored bytes.Buffer
	zw, err := gzip.NewWriterLevel(&stored, 6)
	if err != nil {
		return nil, fmt.Errorf("open whiteboard compressor: %w", err)
	}
	_, writeErr := compact.WriteTo(zw)
	closeErr := zw.Close()
	if err := errors.Join(writeErr, closeErr); err != nil {
		return nil, fmt.Errorf("compress whiteboard snapshot: %w", err)
	}
	if stored.Len() > MaxStoredSnapshotBytes {
		return nil, fmt.Errorf("%w: stored size limit", ErrInvalidSnapshot)
	}
	return stored.Bytes(), nil
}

func DecodeSnapshot(stored []byte) ([]byte, error) {
	if len(stored) == 0 || len(stored) > MaxStoredSnapshotBytes {
		return nil, fmt.Errorf("%w: stored size limit", ErrInvalidSnapshot)
	}
	reader := bytes.NewReader(stored)
	zr, err := gzip.NewReader(reader)
	if err != nil {
		return nil, fmt.Errorf("%w: malformed compression", ErrInvalidSnapshot)
	}
	zr.Multistream(false)
	raw, err := io.ReadAll(io.LimitReader(zr, MaxSnapshotBytes+1))
	if errors.Join(err, zr.Close()) != nil || reader.Len() != 0 {
		return nil, fmt.Errorf("%w: malformed or trailing compressed data", ErrInvalidSnapshot)
	}
	if err := validateEnvelope(raw); err != nil {
		return nil, err
	}
	return raw, nil
}

func validateEnvelope(raw []byte) error {
	if len(raw) == 0 || len(raw) > MaxSnapshotBytes || !utf8.Valid(raw) || !json.Valid(raw) {
		return fmt.Errorf("%w: decoded size, encoding or syntax", ErrInvalidSnapshot)
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	if !readDelimiter(decoder, '{') {
		return fmt.Errorf("%w: malformed envelope", ErrInvalidSnapshot)
	}
	hasVersion, hasPages := false, false
	for decoder.More() {
		key, err := decoder.Token()
		if err != nil {
			return fmt.Errorf("%w: malformed envelope key", ErrInvalidSnapshot)
		}
		switch key {
		case "version":
			var version int
			if hasVersion || decoder.Decode(&version) != nil || version != SnapshotVersion {
				return fmt.Errorf("%w: invalid version", ErrInvalidSnapshot)
			}
			hasVersion = true
		case "pages":
			if hasPages {
				return fmt.Errorf("%w: duplicate pages", ErrInvalidSnapshot)
			}
			if err := validatePages(decoder); err != nil {
				return err
			}
			hasPages = true
		default:
			return fmt.Errorf("%w: unknown envelope key", ErrInvalidSnapshot)
		}
	}
	if !hasVersion || !hasPages || !readDelimiter(decoder, '}') {
		return fmt.Errorf("%w: incomplete envelope", ErrInvalidSnapshot)
	}
	return nil
}

func validatePages(decoder *json.Decoder) error {
	if !readDelimiter(decoder, '[') {
		return fmt.Errorf("%w: expected pages array", ErrInvalidSnapshot)
	}
	pages, remainingShapes := 0, MaxSnapshotShapes
	for decoder.More() {
		if pages >= MaxSnapshotPages {
			return fmt.Errorf("%w: page count limit", ErrInvalidSnapshot)
		}
		count, err := validatePage(decoder, remainingShapes)
		if err != nil {
			return err
		}
		pages++
		remainingShapes -= count
	}
	if pages == 0 || !readDelimiter(decoder, ']') {
		return fmt.Errorf("%w: incomplete pages array", ErrInvalidSnapshot)
	}
	return nil
}

func validatePage(decoder *json.Decoder, remainingShapes int) (int, error) {
	if !readDelimiter(decoder, '{') {
		return 0, fmt.Errorf("%w: expected page object", ErrInvalidSnapshot)
	}
	key, err := decoder.Token()
	if err != nil || key != "content" {
		return 0, fmt.Errorf("%w: expected page content", ErrInvalidSnapshot)
	}
	count, err := countContentShapes(decoder, remainingShapes)
	if err != nil {
		return 0, err
	}
	if !readDelimiter(decoder, '}') {
		return 0, fmt.Errorf("%w: unexpected page field", ErrInvalidSnapshot)
	}
	return count, nil
}

func countContentShapes(decoder *json.Decoder, remainingShapes int) (int, error) {
	if !readDelimiter(decoder, '{') {
		return 0, fmt.Errorf("%w: expected editor content object", ErrInvalidSnapshot)
	}
	count, hasShapes := 0, false
	for decoder.More() {
		token, err := decoder.Token()
		key, ok := token.(string)
		if err != nil || !ok {
			return 0, fmt.Errorf("%w: malformed content key", ErrInvalidSnapshot)
		}
		if key == "shapes" {
			if hasShapes {
				return 0, fmt.Errorf("%w: duplicate shapes", ErrInvalidSnapshot)
			}
			count, err = countShapes(decoder, remainingShapes)
			if err != nil {
				return 0, err
			}
			hasShapes = true
			continue
		}
		if strings.EqualFold(key, "shapes") || decoder.Decode(new(json.RawMessage)) != nil {
			return 0, fmt.Errorf("%w: malformed content field", ErrInvalidSnapshot)
		}
	}
	if !hasShapes || !readDelimiter(decoder, '}') {
		return 0, fmt.Errorf("%w: missing shapes", ErrInvalidSnapshot)
	}
	return count, nil
}

func countShapes(decoder *json.Decoder, limit int) (int, error) {
	if !readDelimiter(decoder, '[') {
		return 0, fmt.Errorf("%w: expected shapes array", ErrInvalidSnapshot)
	}
	count := 0
	for decoder.More() {
		if count >= limit {
			return 0, fmt.Errorf("%w: shape count limit", ErrInvalidSnapshot)
		}
		var shape json.RawMessage
		if err := decoder.Decode(&shape); err != nil || len(shape) == 0 || shape[0] != '{' {
			return 0, fmt.Errorf("%w: expected shape object", ErrInvalidSnapshot)
		}
		count++
	}
	if !readDelimiter(decoder, ']') {
		return 0, fmt.Errorf("%w: malformed shapes array", ErrInvalidSnapshot)
	}
	return count, nil
}

func readDelimiter(decoder *json.Decoder, want json.Delim) bool {
	token, err := decoder.Token()
	return err == nil && token == want
}
