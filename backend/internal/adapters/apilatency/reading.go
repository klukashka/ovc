package apilatency

import (
	"bytes"
	"encoding/json"
	"io"
	"time"
)

func Parse(raw []byte, now time.Time) *Reading {
	if len(raw) > MaxSize {
		return nil
	}
	var result Reading
	var readCount, writeCount *uint64
	seen := make(map[string]bool, 5)
	decoder := json.NewDecoder(bytes.NewReader(raw))
	if marker, err := decoder.Token(); err != nil || marker != json.Delim('{') {
		return nil
	}
	for decoder.More() {
		rawKey, err := decoder.Token()
		key, ok := rawKey.(string)
		if err != nil || !ok || seen[key] {
			return nil
		}
		switch key {
		case "at":
			err = decoder.Decode(&result.At)
		case "readCount":
			err = decoder.Decode(&readCount)
		case "writeCount":
			err = decoder.Decode(&writeCount)
		case "readP95Ms":
			err = decoder.Decode(&result.ReadP95Ms)
		case "writeP95Ms":
			err = decoder.Decode(&result.WriteP95Ms)
		default:
			return nil
		}
		if err != nil {
			return nil
		}
		seen[key] = true
	}
	if marker, err := decoder.Token(); err != nil || marker != json.Delim('}') || len(seen) != 5 {
		return nil
	}
	if _, err := decoder.Token(); err != io.EOF {
		return nil
	}
	age := now.Sub(time.Unix(result.At, 0))
	if result.At <= 0 || age < 0 || age >= MaxAge || readCount == nil || writeCount == nil ||
		!validClass(result.ReadP95Ms, *readCount) || !validClass(result.WriteP95Ms, *writeCount) {
		return nil
	}
	result.ReadCount, result.WriteCount = *readCount, *writeCount
	return &result
}

func validClass(value *int64, count uint64) bool {
	return count <= MaxCount && (value == nil || count >= MinCount && *value >= 0 && *value <= MaxMilliseconds)
}
