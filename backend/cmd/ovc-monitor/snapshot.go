package main

import (
	"ovc/backend/internal/adapters/clock"

	"bytes"
	"encoding/json"
	"errors"
	"io"
	"log/slog"

	"sync/atomic"
	"time"
)

const freshness = 30 * time.Second
const sampleLimit = 4096
const webFreshness = 150 * time.Second

var limits = map[string]int64{
	"at": 1 << 40, "users": 1e8, "online": 1e8, "rooms": 4, "lessons": 1e7, "apiMs": 600000, "queue": 1e7,
	"web": 2, "database": 2, "storage": 2, "meet": 3, "mail": 2,
	"mainCPU": 100, "mainMemory": 100, "mainDisk": 100, "mainOut": 1e9,
	"meetCPU": 100, "meetMemory": 100, "meetDisk": 100, "meetOut": 1e9,
}

type sample struct {
	at             time.Time
	body           []byte
	webExpires     time.Time
	bodyWithoutWeb []byte
}
type cache struct {
	latest      atomic.Pointer[sample]
	initialized atomic.Bool
}

func (s *sample) valid(now time.Time) bool {
	return s != nil && !now.Before(s.at) && now.Sub(s.at) < freshness
}

func (s *sample) response(now time.Time, timedWeb bool) (body []byte, webRemaining time.Duration) {
	if s.webExpires.IsZero() {
		return s.body, 0
	}
	remaining := s.webExpires.Sub(now).Truncate(time.Millisecond)
	if !timedWeb || remaining <= 0 {
		return s.bodyWithoutWeb, 0
	}
	return s.body, remaining
}

func parse(raw []byte) *sample {
	if len(raw) > sampleLimit {
		return nil
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	if t, err := dec.Token(); err != nil || t != json.Delim('{') {
		return nil
	}
	fields := make(map[string]*int64, len(limits))
	hasReading := false
	hasOtherReading := false
	var webAt *int64
	for dec.More() {
		k, err := dec.Token()
		if err == nil && k == "webAt" {
			if webAt != nil || dec.Decode(&webAt) != nil || webAt == nil || *webAt <= 0 {
				return nil
			}
			continue
		}
		name, ok := k.(string)
		max, known := limits[name]
		_, seen := fields[name]
		if err != nil || !ok || !known || seen {
			return nil
		}
		var value *int64
		if dec.Decode(&value) != nil || value == nil && name == "at" || value != nil && (*value < 0 || *value > max) {
			return nil
		}
		hasReading = hasReading || name != "at" && value != nil
		hasOtherReading = hasOtherReading || name != "at" && name != "web" && value != nil
		fields[name] = value
	}
	if t, err := dec.Token(); err != nil || t != json.Delim('}') || len(fields) != len(limits) {
		return nil
	}
	if _, err := dec.Token(); !errors.Is(err, io.EOF) || !hasReading {
		return nil
	}
	users, online, meet, rooms := fields["users"], fields["online"], fields["meet"], fields["rooms"]
	if users != nil && online != nil && *online > *users || meet != nil && *meet == 3 && rooms != nil && *rooms != 0 {
		return nil
	}
	at := *fields["at"]
	if webAt != nil && (fields["web"] == nil || *webAt > at || at-*webAt >= int64(webFreshness/time.Second)) {
		return nil
	}
	body, err := json.Marshal(fields)
	if err != nil {
		return nil
	}
	result := &sample{at: time.Unix(at, 0), body: body}
	if webAt != nil {
		result.webExpires = time.Unix(*webAt, 0).Add(webFreshness)
		if hasOtherReading {
			fields["web"] = nil
			result.bodyWithoutWeb, err = json.Marshal(fields)
			if err != nil {
				return nil
			}
		}
	}
	return result
}
func readSample(path string) *sample {
	raw, err := readRegular(path, sampleLimit)
	if err != nil {
		return nil
	}
	return parse(raw)
}
func (c *cache) refresh(path string) {
	s := readSample(path)
	if !s.valid((clock.System{}).Now()) {
		s = nil
	}
	previous := c.latest.Swap(s)
	first := !c.initialized.Swap(true)
	if (first || previous != nil) && s == nil {
		slog.Warn("monitor.snapshot.unavailable", "kind", "invalid_or_stale")
	}
	if previous == nil && s != nil {
		slog.Info("monitor.snapshot.available")
	}
}
func (c *cache) collect(path string, done <-chan struct{}) {
	defer c.latest.Store(nil)
	c.refresh(path)
	t := time.NewTicker(5 * time.Second)
	defer t.Stop()
	for {
		select {
		case <-done:
			return
		case <-t.C:
			c.refresh(path)
		}
	}
}
