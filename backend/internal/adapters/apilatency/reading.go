package apilatency

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"time"
)

type Class struct {
	Hours       int64  `json:"hours"`
	CoverageSec int64  `json:"coverageSec"`
	Count       int64  `json:"count"`
	P95Ms       *int64 `json:"p95Ms"`
	LastMs      *int64 `json:"lastMs"`
}

type Values struct {
	Read  Class `json:"read"`
	Write Class `json:"write"`
}

type Reading struct {
	At int64 `json:"at"`
	Values
}

func Parse(raw []byte, now time.Time) *Reading {
	if len(raw) > MaxSize {
		return nil
	}
	var at *int64
	var read, write *Class
	if err := decodeFields(raw, map[string]fieldDecoder{"at": decodeValue(&at), "read": decodeValue(&read), "write": decodeValue(&write)}); err != nil ||
		at == nil || *at <= 0 || read == nil || write == nil {
		return nil
	}
	age := now.Sub(time.Unix(*at, 0))
	if age < 0 || age >= MaxAge {
		return nil
	}
	return &Reading{At: *at, Values: Values{Read: *read, Write: *write}}
}

var errInvalidReading = errors.New("invalid API latency reading")

func (c *Class) UnmarshalJSON(raw []byte) error {
	var hours, coverage, count *int64
	var result Class
	err := decodeFields(raw, map[string]fieldDecoder{
		"hours": decodeValue(&hours), "coverageSec": decodeValue(&coverage), "count": decodeValue(&count),
		"p95Ms": decodeValue(&result.P95Ms), "lastMs": decodeValue(&result.LastMs),
	})
	if err != nil || hours == nil || coverage == nil || count == nil {
		return errInvalidReading
	}
	result.Hours, result.CoverageSec, result.Count = *hours, *coverage, *count
	if !result.valid() {
		return errInvalidReading
	}
	*c = result
	return nil
}

func (c Class) valid() bool {
	if c.Hours != DayHours && c.Hours != WeekHours || c.CoverageSec < 0 ||
		c.CoverageSec > c.Hours*hourSeconds || c.CoverageSec%minuteSeconds != 0 || c.Count < 0 || c.Count > c.Hours*MaxCount ||
		c.Hours == DayHours && c.Count < MinCount || c.Count > 0 && c.CoverageSec == 0 {
		return false
	}
	return (c.P95Ms == nil || c.Count >= MinCount && *c.P95Ms >= 0 && *c.P95Ms <= MaxMilliseconds) &&
		(c.LastMs == nil || c.Count < MinCount && *c.LastMs >= 0 && *c.LastMs <= MaxLast)
}

type fieldDecoder func(*json.Decoder) error

func decodeValue[T any](value *T) fieldDecoder {
	return func(decoder *json.Decoder) error { return decoder.Decode(value) }
}

func decodeFields(raw []byte, fields map[string]fieldDecoder) error {
	decoder := json.NewDecoder(bytes.NewReader(raw))
	if token, err := decoder.Token(); err != nil || token != json.Delim('{') {
		return errInvalidReading
	}
	for decoder.More() {
		token, err := decoder.Token()
		key, ok := token.(string)
		decode, found := fields[key]
		if err != nil || !ok || !found || decode(decoder) != nil {
			return errInvalidReading
		}
		delete(fields, key)
	}
	if token, err := decoder.Token(); err != nil || token != json.Delim('}') || len(fields) != 0 {
		return errInvalidReading
	}
	if _, err := decoder.Token(); !errors.Is(err, io.EOF) {
		return errInvalidReading
	}
	return nil
}
