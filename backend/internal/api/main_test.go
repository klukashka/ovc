package api_test

import (
	"fmt"
	"net/http/httptest"
	"os"
	"runtime"
	"runtime/metrics"
	"runtime/pprof"
	"testing"
	"time"
)

const (
	heapObjectsMetric  = "/memory/classes/heap/objects:bytes"
	liveHeapMetric     = "/gc/heap/live:bytes"
	heapObjectsTrigger = 3 << 30
	liveHeapBudget     = 2 << 30
	heapSampleInterval = 100 * time.Millisecond
	heapBudgetExitCode = 2
)

type heapLimits struct {
	trigger uint64
	budget  uint64
}

type heapWatchdog struct {
	stop chan struct{}
	done chan struct{}
}

func TestMain(m *testing.M) {
	watchdog := watchHeap(heapLimits{trigger: heapObjectsTrigger, budget: liveHeapBudget}, heapSampleInterval)
	code := m.Run()
	watchdog.halt()
	os.Exit(code)
}

func watchHeap(limits heapLimits, interval time.Duration) heapWatchdog {
	samples := []metrics.Sample{{Name: heapObjectsMetric}, {Name: liveHeapMetric}}
	metrics.Read(samples)
	for _, sample := range samples {
		if sample.Value.Kind() != metrics.KindUint64 {
			panic(fmt.Sprintf("the runtime does not report %s", sample.Name))
		}
	}
	watchdog := heapWatchdog{stop: make(chan struct{}), done: make(chan struct{})}
	go watchdog.run(samples, limits, interval)
	return watchdog
}

func (w heapWatchdog) run(samples []metrics.Sample, limits heapLimits, interval time.Duration) {
	defer close(w.done)
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-w.stop:
			return
		case <-ticker.C:
		}
		metrics.Read(samples)
		if samples[0].Value.Uint64() <= limits.trigger {
			continue
		}
		runtime.GC()
		metrics.Read(samples)
		if live := samples[1].Value.Uint64(); live > limits.budget {
			exitOverBudget(live, limits.budget)
		}
	}
}

func exitOverBudget(live uint64, budget uint64) {
	report := fmt.Sprintf("the api tests' live heap reached %d MiB after a collection, over their budget of %d MiB\n", live>>20, budget>>20)
	failure := pprof.Lookup("heap").WriteTo(os.Stderr, 1)
	if failure == nil {
		failure = pprof.Lookup("goroutine").WriteTo(os.Stderr, 2)
	}
	if failure == nil {
		_, failure = os.Stderr.WriteString(report)
	}
	if failure != nil {
		panic(fmt.Sprintf("report the heap budget: %v", failure))
	}
	os.Exit(heapBudgetExitCode)
}

func closeReleasingHandler(tb testing.TB, server *httptest.Server) {
	tb.Cleanup(func() {
		server.Close()
		server.Config.Handler = nil
	})
}

func (w heapWatchdog) halt() {
	close(w.stop)
	<-w.done
}
