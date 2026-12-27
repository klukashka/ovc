package apilatency

import (
	"sync"
	"time"
)

const (
	Path            = "/run/ovc-api-latency/reading.json"
	historyPath     = "/var/lib/ovc-api-latency"
	MaxSize         = 512
	MaxAge          = 150 * time.Second
	MinCount        = 20
	MaxCount        = 1_000_000_000
	MaxMilliseconds = 60_000
	MaxLast         = MaxMilliseconds + 1
	DayHours        = 24
	WeekHours       = 168

	exactLimit  = 500
	bucketCount = 722
)

type hourClass struct {
	Buckets [bucketCount]uint32
	Count   uint32
	Last    uint32
}

type hourData struct {
	Start   int64
	Classes [2]hourClass
}

type hour struct {
	hourData
	lastAt [2]int64
}

type observedClass struct {
	hourClass
	lastAt int64
}

type Meter struct {
	classes [2]pendingClass
}

type pendingClass struct {
	mu      sync.Mutex
	key     int64
	current observedClass
	earlier map[int64]*observedClass
}

func (m *Meter) Observe(write bool, milliseconds int64, completedAt time.Time) {
	if milliseconds < 0 {
		return
	}
	class := 0
	if write {
		class = 1
	}
	m.classes[class].observe(hourKey(completedAt), bucket(milliseconds), uint32(min(milliseconds, MaxLast)), completedAt.UnixNano())
}

func (c *pendingClass) observe(key int64, index int, milliseconds uint32, completedAt int64) {
	c.mu.Lock()
	defer c.mu.Unlock()

	record := &c.current
	switch {
	case key == c.key || c.current.Count == 0:
		c.key = key
	case key > c.key:
		previous := c.earlierHour(c.key)
		if previous == nil {
			return
		}
		*previous = c.current
		c.key = key
		c.current = observedClass{}
	default:
		record = c.earlierHour(key)
		if record == nil {
			return
		}
	}
	if record.Count < MaxCount {
		record.Buckets[index]++
		record.Count++
	}
	if record.lastAt == 0 || completedAt >= record.lastAt {
		record.Last = milliseconds
		record.lastAt = completedAt
	}
}

func (c *pendingClass) earlierHour(key int64) *observedClass {
	record := c.earlier[key]
	if record != nil {
		return record
	}
	if len(c.earlier) >= WeekHours {
		return nil
	}
	if c.earlier == nil {
		c.earlier = make(map[int64]*observedClass)
	}
	record = new(observedClass)
	c.earlier[key] = record
	return record
}

func (c *pendingClass) take() (int64, observedClass, map[int64]*observedClass) {
	c.mu.Lock()
	defer c.mu.Unlock()
	key, current, earlier := c.key, c.current, c.earlier
	c.current = observedClass{}
	c.earlier = nil
	return key, current, earlier
}

func (m *Meter) drain() map[int64]*hour {
	hours := make(map[int64]*hour)
	for class := range m.classes {
		key, current, earlier := m.classes[class].take()
		for previousKey, record := range earlier {
			putClass(hours, previousKey, class, *record)
		}
		if current.Count > 0 {
			putClass(hours, key, class, current)
		}
	}
	return hours
}

func putClass(hours map[int64]*hour, key int64, class int, record observedClass) {
	entry := hours[key]
	if entry == nil {
		entry = new(hour)
		hours[key] = entry
	}
	entry.Classes[class], entry.lastAt[class] = record.hourClass, record.lastAt
}

func hourKey(at time.Time) int64 {
	seconds := at.Unix()
	remainder := seconds % hourSeconds
	if remainder < 0 {
		remainder += hourSeconds
	}
	return seconds - remainder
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

func percentile(buckets [bucketCount]uint64, count uint64) *int64 {
	if count < MinCount {
		return nil
	}
	rank := count - count/20
	var observed uint64
	for index, n := range buckets {
		observed += n
		if observed >= rank {
			if index == bucketCount-1 {
				return nil
			}
			upper := upperBound(index)
			return &upper
		}
	}
	return nil
}
