package apilatency

import (
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

func feedKnownWindow(meter *Meter, at time.Time) [10]Reading {
	var observations [10]Reading
	for minute := 1; minute <= 10; minute++ {
		for n := 1; n <= 20; n++ {
			read, write := int64(37), int64(237)
			if n == 20 {
				read, write = 900, 1300
			}
			meter.Observe(false, read)
			meter.Observe(true, write)
		}
		observations[minute-1] = meter.capture(at.Add(time.Duration(minute) * time.Minute))
	}
	return observations
}

func TestTenMinuteP95(t *testing.T) {
	var meter Meter
	at := time.Unix(2000, 0)
	meter.Observe(false, 800)
	meter.capture(at)

	observations := feedKnownWindow(&meter, at)

	for _, sample := range observations[:9] {
		if sample.ReadP95Ms != nil || sample.WriteP95Ms != nil {
			t.Fatal("reported a percentile before the full window")
		}
	}
	sample := observations[9]
	if sample.ReadCount != 200 || sample.WriteCount != 200 ||
		sample.ReadP95Ms == nil || *sample.ReadP95Ms != 37 ||
		sample.WriteP95Ms == nil || *sample.WriteP95Ms != 237 {
		t.Fatalf("wrong p95 for the known distribution: %+v", sample)
	}
}

func TestWindowEvictsOldestMinute(t *testing.T) {
	var meter Meter
	at := time.Unix(2000, 0)
	meter.capture(at)
	feedKnownWindow(&meter, at)
	for range 80 {
		meter.Observe(true, 450)
	}

	sample := meter.capture(at.Add(11 * time.Minute))
	afterGap := meter.capture(at.Add(30 * time.Minute))

	if sample.ReadCount != 180 || sample.WriteCount != 260 || sample.WriteP95Ms == nil || *sample.WriteP95Ms != 450 {
		t.Fatalf("the oldest minute did not leave the window: %+v", sample)
	}
	if afterGap.ReadP95Ms != nil || afterGap.WriteP95Ms != nil {
		t.Fatal("accepted a window that spans a missed publication")
	}
}

func TestConcurrentObservationAndMinimumSample(t *testing.T) {
	var meter Meter
	start := time.Unix(2000, 0)
	meter.capture(start)
	var requests sync.WaitGroup
	for range 10 {
		requests.Go(func() {
			for range 12 {
				meter.Observe(false, 1251)
			}
		})
	}
	for range 99 {
		meter.Observe(true, 35)
	}
	requests.Wait()
	for minute := 1; minute < 10; minute++ {
		meter.capture(start.Add(time.Duration(minute) * time.Minute))
	}
	sample := meter.capture(start.Add(10 * time.Minute))
	if sample.ReadCount != 120 || sample.WriteCount != 99 || sample.ReadP95Ms == nil ||
		*sample.ReadP95Ms != 1300 || sample.WriteP95Ms != nil {
		t.Fatalf("unexpected concurrent or sparse observations: %+v", sample)
	}
}

func TestPercentileOverflow(t *testing.T) {
	var readings [bucketCount]uint64
	readings[bucket(0)] = 94
	readings[bucket(MaxMilliseconds+1)] = 6
	got, count := percentile(readings, [bucketCount]uint64{})
	if got != nil || count != 100 {
		t.Fatal("overflow must suppress the value without losing the sample count")
	}
}

func TestLatencyBucketBounds(t *testing.T) {
	for milliseconds := int64(0); milliseconds <= MaxMilliseconds; milliseconds++ {
		index := bucket(milliseconds)
		upper := upperBound(index)
		exact := milliseconds <= exactLimit

		if index >= bucketCount-1 || upper < milliseconds || exact && upper != milliseconds ||
			!exact && (upper-milliseconds)*20 >= milliseconds {
			t.Fatalf("invalid upper bound %d for %d ms", upper, milliseconds)
		}
	}
}

func TestProjectionContract(t *testing.T) {
	at := time.Unix(2000, 0)
	path := filepath.Join(t.TempDir(), "reading.json")
	read := int64(80)
	reading := Reading{At: at.Unix(), ReadP95Ms: &read, ReadCount: MinCount}

	writeErr := writeReading(path, reading)
	raw, readErr := os.ReadFile(path)
	info, statErr := os.Stat(path)
	sample := Parse(raw, at)

	if writeErr != nil || readErr != nil {
		t.Fatalf("projection file write: %v, read: %v", writeErr, readErr)
	}
	if statErr != nil || info.Mode().Perm() != 0o640 {
		t.Fatalf("wrong projection mode: %v %v", info, statErr)
	}
	if sample == nil || sample.ReadP95Ms == nil || *sample.ReadP95Ms != read || sample.WriteP95Ms != nil {
		t.Fatalf("did not round-trip a partial projection: %+v", sample)
	}
}

func TestProjectionRejectsInvalidRecords(t *testing.T) {
	at := time.Unix(2000, 0)
	raw := `{"at":2000,"readCount":100,"readP95Ms":80,"writeCount":0,"writeP95Ms":null}`
	var broken []string
	for _, replacement := range []string{`"readCount":null`, `"readCount":99`, `"readCount":100,"readCount":100`, `"route":100`} {
		broken = append(broken, strings.Replace(raw, `"readCount":100`, replacement, 1))
	}
	var accepted []string
	for _, candidate := range broken {
		if Parse([]byte(candidate), at) != nil {
			accepted = append(accepted, candidate)
		}
	}
	future := Parse([]byte(raw), at.Add(-time.Second))
	expired := Parse([]byte(raw), at.Add(MaxAge))

	if len(accepted) != 0 || future != nil || expired != nil {
		t.Fatalf("accepted invalid projections %v, future %v, expired %v", accepted, future, expired)
	}
}
