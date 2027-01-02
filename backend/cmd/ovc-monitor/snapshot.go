package main

import (
	"ovc/backend/internal/adapters/clock"

	"bytes"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"maps"
	"strconv"
	"sync/atomic"
	"time"

	"ovc/backend/internal/adapters/apilatency"
)

const freshness = 30 * time.Second
const sampleLimit = 4096
const webFreshness = 150 * time.Second

var limits = map[string]int64{
	"at": 1 << 40, "users": 1e8, "online": 1e8, "rooms": 100000, "lessons": 1e7, "apiMs": 600000, "queue": 1e7,
	"web": 2, "database": 2, "storage": 2, "meet": 3, "mail": 2,
	"mainCPU": 100, "mainMemory": 100, "mainDisk": 100, "mainOut": 1e9,
	"meetCPU": 100, "meetMemory": 100, "meetDisk": 100, "meetOut": 1e9,
}

type sample struct {
	at         time.Time
	webExpires time.Time
	apiExpires time.Time
	variants   [4][]byte
}
type cache struct {
	videoCache
	latest      atomic.Pointer[sample]
	initialized atomic.Bool
}

func (s *sample) valid(now time.Time) bool {
	return s != nil && !now.Before(s.at) && now.Sub(s.at) < freshness
}

const (
	hideWeb = 1 << iota
	hideAPI
)

func (s *sample) response(now time.Time, timedWeb, timedAPI bool) (body []byte, webRemaining, apiRemaining time.Duration) {
	var mask int
	if !s.webExpires.IsZero() {
		webRemaining = s.webExpires.Sub(now).Truncate(time.Millisecond)
		if !timedWeb || webRemaining <= 0 {
			mask |= hideWeb
			webRemaining = 0
		}
	}
	if !s.apiExpires.IsZero() {
		apiRemaining = s.apiExpires.Sub(now).Truncate(time.Millisecond)
		if !timedAPI || apiRemaining <= 0 {
			mask |= hideAPI
			apiRemaining = 0
		}
	}
	return s.variants[mask], webRemaining, apiRemaining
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
	var latencyRaw json.RawMessage
	for dec.More() {
		k, err := dec.Token()
		name, ok := k.(string)
		if err != nil || !ok {
			return nil
		}
		if name == "apiLatency" {
			if latencyRaw != nil || dec.Decode(&latencyRaw) != nil {
				return nil
			}
			continue
		}
		max, known := limits[name]
		switch name {
		case "webAt", "apiP95At":
			max, known = limits["at"], true
		case "apiReadP95Ms", "apiWriteP95Ms":
			max, known = apilatency.MaxMilliseconds, true
		}
		_, seen := fields[name]
		if !known || seen {
			return nil
		}
		var value *int64
		if dec.Decode(&value) != nil || value == nil && (name == "at" || name == "webAt" || name == "apiP95At") ||
			value != nil && (*value < 0 || *value > max) {
			return nil
		}
		fields[name] = value
	}
	if t, err := dec.Token(); err != nil || t != json.Delim('}') {
		return nil
	}
	if _, err := dec.Token(); !errors.Is(err, io.EOF) {
		return nil
	}
	for key := range limits {
		if _, ok := fields[key]; !ok {
			return nil
		}
	}
	users, online, meet, rooms := fields["users"], fields["online"], fields["meet"], fields["rooms"]
	if users != nil && online != nil && *online > *users || meet != nil && *meet == 3 && rooms != nil && *rooms != 0 {
		return nil
	}
	at := *fields["at"]
	webAt, apiAt := fields["webAt"], fields["apiP95At"]
	hasAPI := fields["apiReadP95Ms"] != nil || fields["apiWriteP95Ms"] != nil
	if webAt != nil && (fields["web"] == nil || !freshSource(at, *webAt, webFreshness)) ||
		hasAPI != (apiAt != nil) || apiAt != nil && !freshSource(at, *apiAt, apilatency.MaxAge) {
		return nil
	}
	var latency *apilatency.Reading
	if latencyRaw != nil {
		latency = apilatency.Parse(latencyRaw, time.Unix(at, 0))
		if latency == nil || apiAt != nil {
			return nil
		}
		apiAt = &latency.At
	}
	delete(fields, "webAt")
	delete(fields, "apiP95At")
	result := &sample{at: time.Unix(at, 0)}
	if webAt != nil {
		result.webExpires = time.Unix(*webAt, 0).Add(webFreshness)
	}
	if apiAt != nil {
		result.apiExpires = time.Unix(*apiAt, 0).Add(apilatency.MaxAge)
	}
	if !result.encode(fields, latency) {
		return nil
	}
	return result
}

func freshSource(at, source int64, maxAge time.Duration) bool {
	return source > 0 && source <= at && at-source < int64(maxAge/time.Second)
}

func (s *sample) encode(fields map[string]*int64, latency *apilatency.Reading) bool {
	values := make(map[string]json.RawMessage, len(fields))
	for name, value := range fields {
		if value == nil {
			values[name] = json.RawMessage("null")
		} else {
			values[name] = strconv.AppendInt(nil, *value, 10)
		}
	}
	var timed json.RawMessage
	if latency != nil {
		var err error
		timed, err = json.Marshal(struct {
			apilatency.Values
			Through int64 `json:"through"`
		}{latency.Values, time.Unix(latency.At, 0).Truncate(time.Hour).Unix()})
		if err != nil {
			return false
		}
	}
	for mask := range s.variants {
		if mask&hideWeb != 0 && s.webExpires.IsZero() || mask&hideAPI != 0 && s.apiExpires.IsZero() {
			continue
		}
		exposed := maps.Clone(values)
		if mask&hideWeb != 0 {
			exposed["web"] = json.RawMessage("null")
		}
		if mask&hideAPI != 0 {
			delete(exposed, "apiReadP95Ms")
			delete(exposed, "apiWriteP95Ms")
		} else if timed != nil {
			exposed["apiLatency"] = timed
		}
		for name, value := range exposed {
			if name != "at" && !bytes.Equal(value, []byte("null")) {
				encoded, err := json.Marshal(exposed)
				if err != nil {
					return false
				}
				s.variants[mask] = encoded
				break
			}
		}
	}
	return s.variants[0] != nil
}

func readSample(path string) *sample {
	raw, err := readRegular(path, sampleLimit)
	if err != nil {
		return nil
	}
	return parse(raw)
}
func (c *cache) refresh(path string) {
	if path == "/run/ovc-monitor/snapshot.json" {
		c.refreshVideo((clock.System{}).Now())
	}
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
