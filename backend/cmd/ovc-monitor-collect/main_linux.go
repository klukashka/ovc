package main

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"os"
	"os/signal"
	"path/filepath"
	"regexp"
	"syscall"
	"time"

	"ovc/backend/internal/adapters/apilatency"
	"ovc/backend/internal/adapters/clock"
	"ovc/backend/internal/core"
)

const interval = 10 * time.Second
const snapshotLimit = 4096

var interfaceName = regexp.MustCompile(`^[a-zA-Z0-9_.-]{1,15}$`)
var errConfiguration = errors.New("invalid collector configuration")
var errOversize = errors.New("snapshot exceeds size limit")

type config struct {
	output, disk, network string
	webHealth             string
	apiLatency            string
}

type snapshot struct {
	At         int64   `json:"at"`
	Users      *int64  `json:"users"`
	Online     *int64  `json:"online"`
	Rooms      *int64  `json:"rooms"`
	Lessons    *int64  `json:"lessons"`
	APIMs      *int64  `json:"apiMs"`
	Queue      *int64  `json:"queue"`
	Web        *int64  `json:"web"`
	WebAt      *int64  `json:"webAt,omitempty"`
	Database   *int64  `json:"database"`
	Storage    *int64  `json:"storage"`
	Meet       *int64  `json:"meet"`
	Mail       *int64  `json:"mail"`
	MainCPU    *uint64 `json:"mainCPU"`
	MainMemory *uint64 `json:"mainMemory"`
	MainDisk   *uint64 `json:"mainDisk"`
	MainOut    *uint64 `json:"mainOut"`
	MeetCPU    *int64  `json:"meetCPU"`
	MeetMemory *int64  `json:"meetMemory"`
	MeetDisk   *int64  `json:"meetDisk"`
	MeetOut    *int64  `json:"meetOut"`

	APIReadP95Ms  *int64 `json:"apiReadP95Ms,omitempty"`
	APIWriteP95Ms *int64 `json:"apiWriteP95Ms,omitempty"`
	APIP95At      *int64 `json:"apiP95At,omitempty"`
}

func settings(args []string) (config, error) {
	if len(args) < 3 || len(args) > 5 || !filepath.IsAbs(args[0]) || !filepath.IsAbs(args[1]) || !interfaceName.MatchString(args[2]) {
		return config{}, errConfiguration
	}
	c := config{output: filepath.Clean(args[0]), disk: filepath.Clean(args[1]), network: args[2]}
	if len(args) >= 4 {
		if !filepath.IsAbs(args[3]) {
			return config{}, errConfiguration
		}
		c.webHealth = filepath.Clean(args[3])
	}
	if len(args) == 5 {
		if !filepath.IsAbs(args[4]) {
			return config{}, errConfiguration
		}
		c.apiLatency = filepath.Clean(args[4])
	}
	return c, nil
}

func publish(path string, sample snapshot) (result error) {
	raw, err := json.Marshal(sample)
	if err != nil {
		return err
	}
	if len(raw) > snapshotLimit {
		return errOversize
	}
	file, err := os.CreateTemp(filepath.Dir(path), ".snapshot-*")
	if err != nil {
		return err
	}
	name := file.Name()
	defer func() {
		if result != nil {
			result = errors.Join(result, os.Remove(name))
		}
	}()
	if err := writeSnapshot(file, raw); err != nil {
		return err
	}
	return os.Rename(name, path)
}

func writeSnapshot(file *os.File, raw []byte) error {
	if _, err := file.Write(raw); err != nil {
		return errors.Join(err, file.Close())
	}
	return errors.Join(file.Chmod(0640), file.Close())
}

func collect(ctx context.Context, c config, logger *slog.Logger, wall clock.System) error {
	var previous counters
	var reported bool
	var last availability
	for {
		if ctx.Err() != nil {
			return nil
		}
		at := wall.Now()
		next := readCounters(at, c.network)
		sample := readings(previous, next, c.disk)
		if web := readWebHealth(c.webHealth, at); web != nil {
			sample.Web, sample.WebAt = web.Web, &web.At
		}
		latency := apilatency.Parse(readProjection(c.apiLatency, apilatency.MaxSize), at)
		if latency != nil && (latency.ReadP95Ms != nil || latency.WriteP95Ms != nil) {
			sample.APIReadP95Ms, sample.APIWriteP95Ms, sample.APIP95At = latency.ReadP95Ms, latency.WriteP95Ms, &latency.At
		}
		available := availableSources(sample)
		if !reported || available != last {
			logger.Info("monitor.collector.sources", "cpu_available", available.cpu, "memory_available", available.memory,
				"disk_available", available.disk, "outbound_available", available.outbound, "web_available", available.web)
			last, reported = available, true
		}
		if err := publish(c.output, sample); err != nil {
			return err
		}
		previous = next
		wait := time.NewTimer(interval)
		select {
		case <-ctx.Done():
			wait.Stop()
			return nil
		case <-wait.C:
		}
	}
}

func execute() int {
	logging := core.NewLogging(os.Stderr, slog.LevelInfo, core.LogFormatJSON)
	logger := logging.Logger.With("component", "monitor-collector")
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	c, err := settings(os.Args[1:])
	code := 0
	if err != nil {
		logger.Error("monitor.collector.stopped", "kind", "configuration")
		code = 1
	} else {
		logger.Info("monitor.collector.started")
		if err := collect(ctx, c, logger, clock.System{}); err != nil {
			logger.Error("monitor.collector.stopped", "kind", "publish")
			code = 1
		} else {
			logger.Info("monitor.collector.stopped", "kind", "shutdown")
		}
	}
	if err := logging.Close(); err != nil {
		return 1
	}
	return code
}

func main() {
	os.Exit(execute())
}
