package apilatency

import (
	"os"
	"strings"
	"sync"
	"syscall"
	"testing"
	"time"
)

func TestWindowsSelectEachClassIndependently(t *testing.T) {
	end := time.Unix(200*hourSeconds, 0)
	var meter Meter
	h := newHistory()
	for n := range 20 {
		ms := int64(37)
		if n == 19 {
			ms = 900
		}
		meter.Observe(false, ms, end.Add(-time.Hour))
	}
	for range 19 {
		meter.Observe(true, 237, end.Add(-25*time.Hour))
	}
	meter.Observe(true, 4, end.Add(time.Minute))
	h.add(end.Add(2*time.Minute), meter.drain())

	sample := h.capture(end.Add(2 * time.Minute))
	later := h.capture(end.Add(time.Hour))

	if sample.Read.Hours != DayHours || sample.Read.Count != 20 ||
		sample.Read.P95Ms == nil || *sample.Read.P95Ms != 37 || sample.Read.CoverageSec != hourSeconds {
		t.Fatalf("unexpected daily read: %+v", sample.Read)
	}
	if sample.Write.Hours != WeekHours || sample.Write.Count != 19 || sample.Write.P95Ms != nil ||
		sample.Write.LastMs == nil || *sample.Write.LastMs != 4 {
		t.Fatalf("unexpected sparse weekly write: %+v", sample.Write)
	}

	if later.Write.Count != 20 || later.Write.P95Ms == nil || *later.Write.P95Ms != 237 || later.Write.LastMs != nil {
		t.Fatalf("wrong weekly percentile at the threshold: %+v", later.Write)
	}
}

func TestCompletedWindowCacheRefreshesLatestAndIncludesLateObservations(t *testing.T) {
	end := time.Unix(200*hourSeconds, 0)
	var meter Meter
	h := newHistory()
	for range 19 {
		meter.Observe(true, 35, end.Add(-time.Minute))
	}
	meter.Observe(true, 7, end.Add(time.Minute))
	h.add(end.Add(time.Minute), meter.drain())
	initial := h.capture(end.Add(time.Minute))

	meter.Observe(true, 8, end.Add(2*time.Minute))
	h.add(end.Add(2*time.Minute), meter.drain())
	current := h.capture(end.Add(2 * time.Minute))
	meter.Observe(true, 40, end.Add(-time.Second))
	h.add(end.Add(3*time.Minute), meter.drain())
	revised := h.capture(end.Add(3 * time.Minute))

	if initial.Write.Count != 19 || initial.Write.LastMs == nil || *initial.Write.LastMs != 7 ||
		current.Write.Count != 19 || current.Write.LastMs == nil || *current.Write.LastMs != 8 ||
		current.At != end.Add(2*time.Minute).Unix() {
		t.Fatalf("cached window hid a current-hour observation: initial %+v, current %+v", initial, current)
	}
	if revised.Write.Hours != DayHours || revised.Write.Count != 20 ||
		revised.Write.P95Ms == nil || *revised.Write.P95Ms != 35 || revised.Write.LastMs != nil {
		t.Fatalf("cache omitted a late observation in a completed hour: %+v", revised)
	}
}

func TestCoverageUsesThePublisherMinuteInsteadOfRequestTime(t *testing.T) {
	start := time.Unix(200*hourSeconds, 0)
	observeAt := start.Add(32*time.Minute + 11*time.Second)
	publishAt := start.Add(34*time.Minute + 50*time.Second)
	var meter Meter
	meter.Observe(false, 31, observeAt)
	h := newHistory()
	h.add(publishAt, meter.drain())

	sample := h.capture(start.Add(time.Hour))

	if sample.Read.Count != 1 || sample.Read.CoverageSec != 26*minuteSeconds {
		t.Fatalf("coverage did not use the publisher minute: %+v", sample.Read)
	}
}

func TestWindowEvictsWholeHours(t *testing.T) {
	end := time.Unix(200*hourSeconds, 0)
	var meter Meter
	h := newHistory()
	for range 20 {
		meter.Observe(false, 10, end.Add(-24*time.Hour))
		meter.Observe(true, 25, end.Add(-168*time.Hour))
	}
	h.add(end, meter.drain())
	first := h.capture(end)
	next := end.Add(time.Hour)
	h.add(next, nil)
	sample := h.capture(next)

	if first.Read.Hours != DayHours || first.Write.Hours != WeekHours || first.Write.Count != 20 {
		t.Fatalf("boundary hour was omitted: %+v", first)
	}
	if sample.Read.Hours != WeekHours || sample.Read.Count != 20 || sample.Write.Count != 0 || sample.Write.LastMs != nil {
		t.Fatalf("oldest hours not removed: %+v", sample)
	}
}

func TestDrainKeepsLateCompletionsInTheirOwnHour(t *testing.T) {
	end := time.Unix(200*hourSeconds, 0)
	previous := end.Add(-time.Second)
	var meter Meter
	meter.Observe(false, 15, previous)
	meter.Observe(false, 30, end)
	meter.Observe(false, 17, previous)
	meter.Observe(true, 25, previous)

	hours := meter.drain()
	empty := meter.drain()

	older, current := hours[hourKey(previous)], hours[hourKey(end)]
	if older == nil || current == nil || older.Classes[0].Count != 2 ||
		older.Classes[0].Buckets[bucket(17)] != 1 || older.Classes[1].Count != 1 ||
		current.Classes[0].Count != 1 || current.Classes[0].Last != 30 || len(empty) != 0 {
		t.Fatalf("drain lost, repeated or misclassified observations")
	}
}

func TestLateCompletionKeepsTheNewestDurationAcrossPublications(t *testing.T) {
	start := time.Unix(200*hourSeconds, 0)
	var meter Meter
	h := newHistory()
	meter.Observe(false, 31, start.Add(32*time.Second))
	meter.Observe(false, 17, start.Add(31*time.Second))
	h.add(start.Add(time.Minute), meter.drain())

	meter.Observe(false, 7, start.Add(30*time.Second))
	h.add(start.Add(2*time.Minute), meter.drain())
	sample := h.capture(start.Add(time.Hour))

	if sample.Read.Count != 3 || sample.Read.LastMs == nil || *sample.Read.LastMs != 31 {
		t.Fatalf("late observations replaced the newest duration: %+v", sample.Read)
	}
}

func TestConcurrentObservationsAndRestart(t *testing.T) {
	end := time.Unix(200*hourSeconds, 0)
	at := end.Add(-time.Hour)
	var meter Meter
	var requests sync.WaitGroup
	for range 10 {
		requests.Go(func() {
			for range 12 {
				meter.Observe(false, 1251, at)
			}
		})
	}
	requests.Wait()
	h := newHistory()
	h.add(end, meter.drain())
	root := testRoot(t)
	if err := h.persist(root); err != nil {
		t.Fatal(err)
	}
	if err := root.WriteFile(hourName(hourKey(end)), []byte("damaged"), 0o600); err != nil {
		t.Fatal(err)
	}
	restored := newHistory()

	restoreErr := restored.restore(root, end)
	sample := restored.capture(end)

	if restoreErr == nil || sample.Read.Count != 120 || sample.Read.P95Ms == nil ||
		*sample.Read.P95Ms != 1300 || sample.Write.Count != 0 {
		t.Fatalf("wrong history after restart with one damaged hour: %+v, %v", sample, restoreErr)
	}
}

func TestPruneRemovesOnlyExpiredHistoryAndPublisherTemps(t *testing.T) {
	end := time.Unix(200*hourSeconds, 0)
	root := testRoot(t)
	old := hourName(hourKey(end.Add(-169 * time.Hour)))
	current := hourName(hourKey(end))
	orphan := atomicTemp(hourName(hourKey(end.Add(-time.Hour))))
	unrelated := current + ".tmp"
	for _, name := range []string{old, current, orphan, unrelated} {
		if err := root.WriteFile(name, []byte("fixture"), 0o600); err != nil {
			t.Fatal(err)
		}
	}

	pruneErr := prune(root, end)
	_, removedOld := root.Stat(old)
	_, removedOrphan := root.Stat(orphan)
	_, keepCurrent := root.Stat(current)
	_, keepUnrelated := root.Stat(unrelated)

	if pruneErr != nil || !os.IsNotExist(removedOld) || !os.IsNotExist(removedOrphan) ||
		keepCurrent != nil || keepUnrelated != nil {
		t.Fatalf("unexpected prune result: %v, %v, %v, %v, %v", pruneErr, removedOld, removedOrphan, keepCurrent, keepUnrelated)
	}
}

func TestHistoryReaderRefusesLinksAndPipes(t *testing.T) {
	root := testRoot(t)
	end := time.Unix(200*hourSeconds, 0)
	named := hourKey(end)
	link := hourKey(end.Add(-time.Hour))
	pipe := hourKey(end.Add(-2 * time.Hour))
	h := newHistory()
	h.add(end, nil)
	if err := h.persist(root); err != nil {
		t.Fatal(err)
	}
	if err := root.Symlink(hourName(named), hourName(link)); err != nil {
		t.Fatal(err)
	}
	if err := syscall.Mkfifo(root.Name()+"/"+hourName(pipe), 0o600); err != nil {
		t.Fatal(err)
	}

	linkValue, linkErr := readHour(root, link)
	pipeValue, pipeErr := readHour(root, pipe)

	if linkValue != nil || linkErr == nil || pipeValue != nil || pipeErr == nil {
		t.Fatalf("unsafe history input accepted: link %v, FIFO %v", linkErr, pipeErr)
	}
}

func testRoot(t *testing.T) *os.Root {
	t.Helper()
	root, err := os.OpenRoot(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := root.Close(); err != nil {
			t.Error(err)
		}
	})
	return root
}

func TestPercentileOverflow(t *testing.T) {
	var buckets [bucketCount]uint64
	buckets[bucket(0)] = 18
	buckets[bucket(MaxMilliseconds+1)] = 2
	if got := percentile(buckets, 20); got != nil {
		t.Fatal("overflow must suppress the numeric value")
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
	root := testRoot(t)
	if err := root.WriteFile(atomicTemp("reading.json"), []byte("abandoned"), 0o600); err != nil {
		t.Fatal(err)
	}
	p95, last := int64(80), int64(0)
	reading := Reading{At: at.Unix(), Values: Values{
		Read:  Class{Hours: DayHours, CoverageSec: 600, Count: MinCount, P95Ms: &p95},
		Write: Class{Hours: WeekHours, LastMs: &last},
	}}
	if err := writeReading(root, reading); err != nil {
		t.Fatal(err)
	}
	raw, err := root.ReadFile("reading.json")
	if err != nil {
		t.Fatal(err)
	}
	info, err := root.Stat("reading.json")
	sample := Parse(raw, at)
	if err != nil || info.Mode().Perm() != 0o640 {
		t.Fatalf("wrong projection mode: %v %v", info, err)
	}
	if sample == nil || sample.Read.P95Ms == nil || *sample.Read.P95Ms != p95 ||
		sample.Write.LastMs == nil || *sample.Write.LastMs != last {
		t.Fatalf("did not round-trip a mixed projection: %+v", sample)
	}
}

func TestProjectionRejectsInvalidRecords(t *testing.T) {
	at := time.Unix(2000, 0)
	raw := `{"at":2000,"read":{"hours":24,"coverageSec":3600,"count":20,"p95Ms":80,"lastMs":null},"write":{"hours":168,"coverageSec":0,"count":0,"p95Ms":null,"lastMs":null}}`
	if Parse([]byte(raw), at) == nil {
		t.Fatal("expected a valid fixture")
	}
	for _, replacement := range []string{`"count":null`, `"count":19`, `"count":20,"count":20`, `"route":20`} {
		candidate := strings.Replace(raw, `"count":20`, replacement, 1)
		if Parse([]byte(candidate), at) != nil {
			t.Fatalf("accepted invalid projection %v", candidate)
		}
	}
	if Parse([]byte(raw), at.Add(-time.Second)) != nil || Parse([]byte(raw), at.Add(MaxAge)) != nil {
		t.Fatal("accepted a future or stale projection")
	}
}
