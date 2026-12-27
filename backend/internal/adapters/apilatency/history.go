package apilatency

import (
	"encoding/binary"
	"errors"
	"io"
	"os"
	"strconv"
	"strings"
	"syscall"
	"time"
)

const minuteSeconds = int64(time.Minute / time.Second)
const hourSeconds = int64(time.Hour / time.Second)
const historySuffix = ".v1"
const historySize = 8 + 2*(bucketCount+2)*4

type history struct {
	hours     map[int64]*hour
	dirty     map[int64]bool
	completed *completedWindow
}

type completedWindow struct {
	end int64
	Values
}

func newHistory() *history {
	return &history{hours: make(map[int64]*hour), dirty: make(map[int64]bool)}
}

func (h *history) add(at time.Time, pending map[int64]*hour) {
	end := hourKey(at)
	if h.completed != nil && h.completed.end != end {
		h.completed = nil
	}
	cutoff := end - WeekHours*hourSeconds
	for key := range h.hours {
		if key < cutoff || key > end {
			delete(h.hours, key)
			delete(h.dirty, key)
		}
	}
	if h.hours[end] == nil {
		h.hours[end] = &hour{hourData: hourData{Start: at.Truncate(time.Minute).Unix()}}
		h.dirty[end] = true
	}
	for key, next := range pending {
		if key < cutoff || key > end {
			continue
		}
		if key < end {
			h.completed = nil
		}
		current := h.hours[key]
		if current == nil {
			if next.Start == 0 {
				next.Start = key
			}
			h.hours[key] = next
		} else {
			if next.Start > 0 {
				current.Start = min(current.Start, next.Start)
			}
			for index, received := range next.Classes {
				if received.Count == 0 {
					continue
				}
				saved := &current.Classes[index]
				if saved.Count+received.Count <= MaxCount {
					saved.Count += received.Count
					for bucket, n := range received.Buckets {
						saved.Buckets[bucket] += n
					}
				}
				if current.lastAt[index] == 0 || next.lastAt[index] >= current.lastAt[index] {
					saved.Last = received.Last
					current.lastAt[index] = next.lastAt[index]
				}
			}
		}
		h.dirty[key] = true
	}
}

func (h *history) capture(at time.Time) Reading {
	end := hourKey(at)
	if h.completed == nil || h.completed.end != end {
		h.completed = &completedWindow{
			end: end,
			Values: Values{
				Read:  h.measure(end, 0),
				Write: h.measure(end, 1),
			},
		}
	}
	reading := Reading{At: at.Unix(), Values: h.completed.Values}
	if current := h.hours[end]; current != nil {
		addLatest(&reading.Read, &current.Classes[0])
		addLatest(&reading.Write, &current.Classes[1])
	}
	return reading
}

func addLatest(summary *Class, current *hourClass) {
	if summary.Count < MinCount && current.Count > 0 {
		last := int64(current.Last)
		summary.LastMs = &last
	}
}

func (h *history) measure(end int64, class int) Class {
	var buckets [bucketCount]uint64
	var count uint64
	var last *int64
	earliest := end
	window := WeekHours
	for offset := 1; offset <= WeekHours; offset++ {
		if offset == DayHours+1 && count >= MinCount {
			window = DayHours
			break
		}
		entry := h.hours[end-int64(offset)*hourSeconds]
		if entry == nil {
			continue
		}
		record := &entry.Classes[class]
		if last == nil && record.Count > 0 {
			value := int64(record.Last)
			last = &value
		}
		earliest = entry.Start
		count += uint64(record.Count)
		for index, n := range record.Buckets {
			buckets[index] += uint64(n)
		}
	}
	p95 := percentile(buckets, count)
	if count >= MinCount {
		last = nil
	}
	return Class{
		Hours: int64(window), CoverageSec: end - earliest, Count: int64(count),
		P95Ms: p95, LastMs: last,
	}
}

func hourName(key int64) string {
	return strconv.FormatInt(key, 10) + historySuffix
}

func readHour(root *os.Root, key int64) (_ *hour, result error) {
	file, err := root.OpenFile(hourName(key), os.O_RDONLY|syscall.O_NOFOLLOW|syscall.O_NONBLOCK, 0)
	if err != nil {
		return nil, err
	}
	defer func() { result = errors.Join(result, file.Close()) }()
	info, err := file.Stat()
	if err != nil {
		return nil, err
	}
	var value hourData
	if !info.Mode().IsRegular() || info.Size() != historySize {
		return nil, errInvalidHistory
	}
	if err := binary.Read(io.LimitReader(file, info.Size()), binary.LittleEndian, &value); err != nil {
		return nil, err
	}
	if value.Start < key || value.Start >= key+hourSeconds || value.Start%minuteSeconds != 0 {
		return nil, errInvalidHistory
	}
	for _, class := range value.Classes {
		var total uint64
		for _, n := range class.Buckets {
			total += uint64(n)
		}
		if total != uint64(class.Count) || total > MaxCount || class.Last > MaxLast || total == 0 && class.Last != 0 {
			return nil, errInvalidHistory
		}
	}
	return &hour{hourData: value}, nil
}

var errInvalidHistory = errors.New("invalid API latency history")

func (h *history) restore(root *os.Root, at time.Time) error {
	end := hourKey(at)
	var invalid bool
	for key := end - WeekHours*hourSeconds; key <= end; key += hourSeconds {
		value, err := readHour(root, key)
		if err == nil {
			if value.Start <= at.Unix() {
				h.hours[key] = value
			} else {
				invalid = true
			}
		} else if !errors.Is(err, os.ErrNotExist) {
			invalid = true
		}
	}
	if invalid {
		return errInvalidHistory
	}
	return nil
}

func (h *history) persist(root *os.Root) error {
	var raw [historySize]byte
	var result error
	for key := range h.dirty {
		encoded, err := appendHour(raw[:0], &h.hours[key].hourData)
		if err == nil {
			err = writeAtomic(root, hourName(key), encoded, 0o600)
		}
		if err != nil {
			result = errors.Join(result, err)
		} else {
			delete(h.dirty, key)
		}
	}
	return result
}

func appendHour(raw []byte, hour *hourData) ([]byte, error) {
	raw, err := binary.Append(raw, binary.LittleEndian, hour.Start)
	if err != nil {
		return nil, err
	}
	for index := range hour.Classes {
		class := &hour.Classes[index]
		for _, count := range class.Buckets {
			raw = binary.LittleEndian.AppendUint32(raw, count)
		}
		raw = binary.LittleEndian.AppendUint32(raw, class.Count)
		raw = binary.LittleEndian.AppendUint32(raw, class.Last)
	}
	return raw, nil
}

func prune(root *os.Root, now time.Time) (result error) {
	dir, err := root.Open(".")
	if err != nil {
		return err
	}
	defer func() { result = errors.Join(result, dir.Close()) }()
	end := hourKey(now)
	oldest := end - WeekHours*hourSeconds
	for {
		entries, readErr := dir.ReadDir(32)
		for _, entry := range entries {
			if removeHistoryFile(entry.Name(), oldest, end) {
				if err := root.Remove(entry.Name()); err != nil && !errors.Is(err, os.ErrNotExist) {
					result = errors.Join(result, err)
				}
			}
		}
		if errors.Is(readErr, io.EOF) {
			return result
		}
		if readErr != nil {
			return errors.Join(result, readErr)
		}
	}
}

func removeHistoryFile(name string, oldest, end int64) bool {
	base, temp := strings.CutSuffix(name, ".tmp")
	if temp {
		base = strings.TrimPrefix(base, ".")
	}
	stem, ok := strings.CutSuffix(base, historySuffix)
	key, err := strconv.ParseInt(stem, 10, 64)
	if !ok || err != nil || base != hourName(key) || key%hourSeconds != 0 {
		return false
	}
	if temp {
		return name == atomicTemp(base)
	}
	return key < oldest || key > end
}
