package main

import (
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
	"time"
)

func TestWebHealthReading(t *testing.T) {
	now := time.Unix(1000, 0)
	cases := []struct {
		name string
		raw  string
		want int64
	}{
		{"healthy", `{"at":1000,"web":0}`, 0},
		{"failure", `{"at":851,"web":2}`, 2},
		{"stale", `{"at":850,"web":0}`, -1},
		{"future", `{"at":1001,"web":0}`, -1},
		{"unknown", `{"at":0,"web":null}`, -1},
		{"missing code", `{"at":1000}`, -1},
		{"unsupported code", `{"at":1000,"web":1}`, -1},
		{"additional field", `{"at":1000,"web":0,"bad":[]}`, -1},
		{"duplicate key", `{"at":1000,"web":2,"web":0}`, -1},
		{"case folded key", `{"AT":1000,"web":0}`, -1},
		{"trailing record", `{"at":1000,"web":0} {}`, -1},
		{"broken JSON", `{"at":1000,"web":`, -1},
	}
	for _, tt := range cases {
		t.Run(tt.name, func(t *testing.T) {
			got := parseWebHealth([]byte(tt.raw), now)
			if tt.want < 0 {
				if got != nil {
					t.Fatalf("got %d, want no data", *got.Web)
				}
			} else if got == nil || *got.Web != tt.want {
				t.Fatalf("want status %d from %s", tt.want, tt.raw)
			}
		})
	}
}

func TestReadWebHealthRejectsUnsafeFiles(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, "reading.json")
	link := filepath.Join(dir, "link.json")
	fifo := filepath.Join(dir, "pipe")
	oversized := filepath.Join(dir, "oversized.json")
	now := time.Unix(1000, 0)
	if err := os.WriteFile(file, []byte(`{"at":1000,"web":0}`), 0o640); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(file, link); err != nil {
		t.Fatal(err)
	}
	if err := syscall.Mkfifo(fifo, 0o640); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(oversized, []byte(`{"at":1000,"web":0}`+strings.Repeat(" ", webHealthLimit)), 0o640); err != nil {
		t.Fatal(err)
	}
	got := readWebHealth(file, now)
	if got == nil || *got.Web != 0 || got.At != now.Unix() {
		t.Fatal("a bounded regular file should supply the health status")
	}
	for _, path := range []string{"", filepath.Join(dir, "missing"), link, fifo, oversized, dir} {
		if readWebHealth(path, now) != nil {
			t.Errorf("unexpected reading from %q", path)
		}
	}
}
