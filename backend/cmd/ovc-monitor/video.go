package main

import (
	"encoding/binary"
	"log/slog"
	"strconv"
	"sync/atomic"
	"time"
)

const (
	historySlots  = 8640
	bucketSeconds = 300
	rowSize       = 16 * 4
	absent        = 1<<32 - 1
)

var maxima = [...]uint32{100, 100, 100, 100, 1e9, 1e9, 1e9, 1e9, 100000, 1000000, 1000000, 100, 100, 100, 1e9}

type projection struct {
	from, until int64
	body        []byte
}

type videoCache struct {
	current, history atomic.Pointer[projection]
}

func (p *projection) validAt(now int64) bool {
	return p != nil && p.from <= now && now < p.until
}

func appendValues(dst, raw []byte) []byte {
	for i := 0; len(raw) > 0; i++ {
		n := binary.BigEndian.Uint32(raw)
		raw = raw[4:]
		dst = append(dst, ',')
		switch {
		case n == absent:
			dst = append(dst, "null"...)
		case n > maxima[i]:
			return nil
		default:
			dst = strconv.AppendUint(dst, uint64(n), 10)
		}
	}
	return append(dst, ']')
}

func videoReading(raw []byte, now int64) *projection {
	if len(raw) != 52 {
		return nil
	}
	at := int64(binary.BigEndian.Uint32(raw))
	rooms := int64(binary.BigEndian.Uint32(raw[4:]))
	if rooms <= 0 || rooms > at || at-rooms >= 30 || at > now || now-at >= 30 {
		return nil
	}
	end := min(at+30, rooms+45)
	if now >= end {
		return nil
	}
	body := appendValues(strconv.AppendInt([]byte{'['}, at, 10), raw[8:])
	if body == nil {
		return nil
	}
	return &projection{at, end, body}
}

func historyReading(raw []byte, now int64) *projection {
	if len(raw) == 0 || len(raw) > historySlots*rowSize || len(raw)%rowSize != 0 {
		return nil
	}
	bucket := now / bucketSeconds * bucketSeconds
	body := make([]byte, 1, len(raw)*2)
	body[0] = '['
	var previous int64
	for len(raw) > 0 {
		row := raw[:rowSize]
		raw = raw[rowSize:]
		at := int64(binary.BigEndian.Uint32(row))
		if at%bucketSeconds != 0 || at <= previous || at >= bucket {
			return nil
		}
		previous = at
		if at < bucket-historySlots*bucketSeconds {
			continue
		}
		if len(body) > 1 {
			body = append(body, ',')
		}
		body = appendValues(strconv.AppendInt(append(body, '['), at, 10), row[4:])
		if body == nil {
			return nil
		}
	}
	return &projection{bucket, bucket + bucketSeconds, append(body, ']')}
}

func (c *videoCache) refreshVideo(t time.Time) {
	now := t.Unix()
	var next *projection
	if raw, err := readRegular("/run/ovc-monitor-bbb/current.bin", 52); err == nil {
		next = videoReading(raw, now)
	}
	previous := c.current.Swap(next)
	if next == nil && previous != nil {
		slog.Warn("monitor.video.unavailable", "kind", "invalid_or_stale")
	}
	if next != nil && previous == nil {
		slog.Info("monitor.video.available")
	}
	if !c.history.Load().validAt(now) {
		var p *projection
		if rows, err := readRegular("/var/lib/ovc-monitor-bbb/history.bin", historySlots*rowSize); err == nil {
			p = historyReading(rows, now)
		}
		if p == nil {
			c.history.Store(&projection{from: now, until: now + 15})
			return
		}
		if now-p.from < 65 {
			p.until = p.from + 65
		}
		c.history.Store(p)
	}
}
