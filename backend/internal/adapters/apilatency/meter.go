package apilatency

import (
	"sync/atomic"
	"time"
)

const (
	Path            = "/run/ovc-api-latency/reading.json"
	MaxSize         = 256
	MaxAge          = 150 * time.Second
	MinCount        = 100
	MaxCount        = 1_000_000_000
	MaxMilliseconds = 60_000

	windowMinutes = 10
	exactLimit    = 500
	bucketCount   = 722
)

type Reading struct {
	At         int64  `json:"at"`
	ReadP95Ms  *int64 `json:"readP95Ms"`
	WriteP95Ms *int64 `json:"writeP95Ms"`
	ReadCount  uint64 `json:"readCount"`
	WriteCount uint64 `json:"writeCount"`
}

type counts [2][bucketCount]uint64

type checkpoint struct {
	at     time.Time
	totals counts
}

type Meter struct {
	totals  [2][bucketCount]atomic.Uint64
	history [windowMinutes]checkpoint
	next    int
}

func (m *Meter) Observe(write bool, milliseconds int64) {
	if milliseconds < 0 {
		return
	}
	class := 0
	if write {
		class = 1
	}
	m.totals[class][bucket(milliseconds)].Add(1)
}

var ranges = [...]struct{ upper, step int64 }{
	{1000, 10}, {2000, 50}, {5000, 100}, {10000, 250}, {MaxMilliseconds, 500},
}

func bucket(ms int64) int {
	if ms <= exactLimit {
		return int(ms)
	}
	lower, index := int64(exactLimit), exactLimit
	for _, band := range ranges {
		if ms <= band.upper {
			return index + int((ms-lower+band.step-1)/band.step)
		}
		index += int((band.upper - lower) / band.step)
		lower = band.upper
	}
	return bucketCount - 1
}

func upperBound(index int) int64 {
	if index <= exactLimit {
		return int64(index)
	}
	offset, lower := int64(index-exactLimit), int64(exactLimit)
	for _, band := range ranges {
		size := (band.upper - lower) / band.step
		if offset <= size {
			return lower + offset*band.step
		}
		offset -= size
		lower = band.upper
	}
	return MaxMilliseconds
}

func (m *Meter) capture(at time.Time) Reading {
	current := checkpoint{at: at}
	for class := range current.totals {
		for i := range current.totals[class] {
			current.totals[class][i] = m.totals[class][i].Load()
		}
	}
	earlier := m.history[m.next]
	m.history[m.next] = current
	m.next = (m.next + 1) % len(m.history)

	result := Reading{At: at.Unix()}
	span := at.Sub(earlier.at)
	if span < windowMinutes*time.Minute-time.Second || span > windowMinutes*time.Minute+time.Second {
		return result
	}
	result.ReadP95Ms, result.ReadCount = percentile(current.totals[0], earlier.totals[0])
	result.WriteP95Ms, result.WriteCount = percentile(current.totals[1], earlier.totals[1])
	return result
}

func percentile(newer, earlier [bucketCount]uint64) (*int64, uint64) {
	var count uint64
	for i := range newer {
		count += newer[i] - earlier[i]
	}
	if count < MinCount || count > MaxCount {
		return nil, min(count, MaxCount)
	}
	rank := count - count/20
	var observed uint64
	for i := range newer {
		observed += newer[i] - earlier[i]
		if observed < rank {
			continue
		}
		if i == bucketCount-1 {
			return nil, count
		}
		upper := upperBound(i)
		return &upper, count
	}
	return nil, count
}
