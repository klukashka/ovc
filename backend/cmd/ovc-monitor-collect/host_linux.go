package main

import (
	"bufio"
	"errors"
	"io"
	"math/bits"
	"os"
	"strconv"
	"strings"
	"syscall"
	"time"
)

const procLimit = 256 << 10

type cpuCounters [8]uint64

type counters struct {
	at  time.Time
	cpu *cpuCounters
	tx  *uint64
}

type availability struct {
	cpu, memory, disk, outbound, web bool
}

var errSource = errors.New("invalid host counters")

func readProc[T uint64 | cpuCounters](name string, read func(*bufio.Scanner) (T, error)) (result *T) {
	root, err := os.OpenRoot("/proc")
	if err != nil {
		return nil
	}
	defer func() {
		if err := root.Close(); err != nil {
			result = nil
		}
	}()
	file, err := root.Open(name)
	if err != nil {
		return nil
	}
	scanner := bufio.NewScanner(io.LimitReader(file, procLimit))
	value, readErr := read(scanner)
	if err := errors.Join(readErr, scanner.Err(), file.Close()); err != nil {
		return nil
	}
	return &value
}

func cpuLine(scanner *bufio.Scanner) (cpuCounters, error) {
	if !scanner.Scan() {
		return cpuCounters{}, errSource
	}
	fields := strings.Fields(scanner.Text())
	if len(fields) < 9 || fields[0] != "cpu" {
		return cpuCounters{}, errSource
	}
	var cpu cpuCounters
	for i, field := range fields[1:9] {
		value, err := strconv.ParseUint(field, 10, 64)
		if err != nil {
			return cpuCounters{}, errSource
		}
		cpu[i] = value
	}
	return cpu, nil
}

func memoryUsed(scanner *bufio.Scanner) (uint64, error) {
	var total, available *uint64
	for scanner.Scan() {
		fields := strings.Fields(scanner.Text())
		if len(fields) != 3 || fields[2] != "kB" {
			continue
		}
		switch fields[0] {
		case "MemTotal:":
			total = memoryValue(fields[1])
		case "MemAvailable:":
			available = memoryValue(fields[1])
		}
		if total != nil && available != nil {
			if *total == 0 || *available > *total {
				return 0, errSource
			}
			return percent(*total-*available, *total), nil
		}
	}
	return 0, errSource
}

func memoryValue(raw string) *uint64 {
	value, err := strconv.ParseUint(raw, 10, 64)
	if err != nil {
		return nil
	}
	return &value
}

func outboundBytes(scanner *bufio.Scanner, name string) (uint64, error) {
	for scanner.Scan() {
		iface, line, found := strings.Cut(scanner.Text(), ":")
		if !found || strings.TrimSpace(iface) != name {
			continue
		}
		fields := strings.Fields(line)
		if len(fields) != 16 {
			return 0, errSource
		}
		return strconv.ParseUint(fields[8], 10, 64)
	}
	return 0, errSource
}

func diskUsed(path string) *uint64 {
	var fs syscall.Statfs_t
	if err := syscall.Statfs(path, &fs); err != nil || fs.Blocks == 0 || fs.Bfree > fs.Blocks {
		return nil
	}
	value := percent(fs.Blocks-fs.Bfree, fs.Blocks)
	return &value
}

func percent(used, total uint64) uint64 {
	hi, lo := bits.Mul64(used, 100)
	value, _ := bits.Div64(hi, lo, total)
	return value
}

func cpuLoad(previous, next *cpuCounters) *uint64 {
	if previous == nil || next == nil {
		return nil
	}
	var total, idle uint64
	for i, value := range next {
		if value < previous[i] {
			return nil
		}
		delta := value - previous[i]
		sum, carry := bits.Add64(total, delta, 0)
		if carry != 0 {
			return nil
		}
		total = sum
		if i == 3 || i == 4 {
			idle += delta
		}
	}
	if total == 0 {
		return nil
	}
	value := percent(total-idle, total)
	return &value
}

func outboundRate(previous, next *uint64, elapsed time.Duration) *uint64 {
	if previous == nil || next == nil || *next < *previous || elapsed <= 0 {
		return nil
	}
	hi, lo := bits.Mul64(*next-*previous, 8_000_000)
	ns := uint64(elapsed)
	if hi >= ns {
		return nil
	}
	rate, _ := bits.Div64(hi, lo, ns)
	if rate > 1e9 {
		return nil
	}
	return &rate
}

func readCounters(at time.Time, network string) counters {
	return counters{
		at:  at,
		cpu: readProc("stat", cpuLine),
		tx: readProc("net/dev", func(scanner *bufio.Scanner) (uint64, error) {
			return outboundBytes(scanner, network)
		}),
	}
}

func readings(previous, next counters, disk string) snapshot {
	result := snapshot{
		At:         next.at.Unix(),
		MainDisk:   diskUsed(disk),
		MainMemory: readProc("meminfo", memoryUsed),
	}
	if elapsed := next.at.Sub(previous.at); elapsed > 0 && elapsed <= 2*interval {
		result.MainCPU = cpuLoad(previous.cpu, next.cpu)
		result.MainOut = outboundRate(previous.tx, next.tx, elapsed)
	}
	return result
}

func availableSources(sample snapshot) availability {
	return availability{sample.MainCPU != nil, sample.MainMemory != nil, sample.MainDisk != nil, sample.MainOut != nil, sample.Web != nil}
}
