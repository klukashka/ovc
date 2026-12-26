package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestPublishHostReadings(t *testing.T) {
	at := time.Unix(1798286400, 0)
	dir := t.TempDir()
	path := filepath.Join(dir, "snapshot.json")
	priorTX, nextTX := uint64(100), uint64(1350)
	previous := counters{at: at.Add(-interval), cpu: &cpuCounters{0: 10, 3: 10}, tx: &priorTX}
	next := counters{at: at, cpu: &cpuCounters{0: 10, 3: 20}, tx: &nextTX}

	err := publish(path, readings(previous, next, dir))

	if err != nil {
		t.Fatal(err)
	}
	file, err := os.Lstat(path)
	if err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var fields map[string]*int64
	if err := json.Unmarshal(raw, &fields); err != nil {
		t.Fatal(err)
	}
	if !file.Mode().IsRegular() || file.Mode().Perm() != 0640 || len(raw) > snapshotLimit || len(fields) != 20 {
		t.Fatal("snapshot file has an unexpected format or mode")
	}
	for name, want := range map[string]int64{"at": at.Unix(), "mainCPU": 0, "mainOut": 1} {
		if got := fields[name]; got == nil || *got != want {
			t.Errorf("%s should be %d", name, want)
		}
	}
	if fields["mainDisk"] == nil || fields["mainMemory"] == nil {
		t.Error("missing local Linux disk or memory observation")
	}
	for _, name := range []string{"users", "online", "rooms", "lessons", "apiMs", "queue", "web", "database", "storage",
		"meet", "mail", "meetCPU", "meetMemory", "meetDisk", "meetOut"} {
		if value, exists := fields[name]; !exists || value != nil {
			t.Errorf("%s must be explicitly unavailable", name)
		}
	}
}

func TestCounterResetLeavesRatesUnavailable(t *testing.T) {
	at := time.Unix(1798286400, 0)
	priorTX, nextTX := uint64(2000), uint64(1000)
	previous := counters{at: at.Add(-interval), cpu: &cpuCounters{0: 20, 3: 10}, tx: &priorTX}
	next := counters{at: at, cpu: &cpuCounters{0: 10, 3: 80}, tx: &nextTX}
	disk := t.TempDir()

	sample := readings(previous, next, disk)

	if sample.MainCPU != nil || sample.MainOut != nil {
		t.Fatal("counter reset must leave both rates unavailable")
	}
}

func TestCPULoadRoundsDownExactly(t *testing.T) {
	previous, next := cpuCounters{}, cpuCounters{0: 29, 3: 71}

	load := cpuLoad(&previous, &next)

	if load == nil || *load != 29 {
		t.Fatal("29 busy ticks out of 100 must give 29 percent")
	}
}
