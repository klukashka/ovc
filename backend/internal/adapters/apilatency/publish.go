package apilatency

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"os"
	"path/filepath"
	"time"
)

func (m *Meter) Publish(ctx context.Context, logger *slog.Logger, now func() time.Time) {
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	h := newHistory()
	var root *os.Root
	defer func() {
		if root != nil {
			if err := root.Close(); err != nil {
				logger.WarnContext(ctx, "monitor.api_latency.history_close_failed")
			}
		}
	}()

	var failed, historyFailed bool
	var lastPrune int64
	publish := func(shutdown bool) {
		pending := m.drain()
		at := now()
		var historyErr error
		if root == nil {
			root, historyErr = os.OpenRoot(historyPath)
			if root != nil {
				restored := newHistory()
				historyErr = restored.restore(root, at)
				restored.add(at, h.hours)
				h = restored
			}
		}
		h.add(at, pending)
		if root != nil {
			historyErr = errors.Join(historyErr, h.persist(root))
			if key := hourKey(at); key != lastPrune {
				pruneErr := prune(root, at)
				if pruneErr == nil {
					lastPrune = key
				}
				historyErr = errors.Join(historyErr, pruneErr)
			}
		}
		historyFailed = reportTransition(ctx, logger, "history", historyErr, historyFailed)
		if !shutdown {
			failed = reportTransition(ctx, logger, "projection", publishReading(h.capture(at)), failed)
		}
	}

	publish(false)
	for {
		select {
		case <-ctx.Done():
			publish(true)
			return
		case <-ticker.C:
			publish(false)
		}
	}
}

func reportTransition(ctx context.Context, logger *slog.Logger, source string, err error, failed bool) bool {
	if err != nil && !failed {
		logger.WarnContext(ctx, "monitor.api_latency.publish_failed", "kind", source)
	}
	if err == nil && failed {
		logger.InfoContext(ctx, "monitor.api_latency.publish_restored", "kind", source)
	}
	return err != nil
}

func publishReading(sample Reading) (result error) {
	root, err := os.OpenRoot(filepath.Dir(Path))
	if err != nil {
		return err
	}
	defer func() { result = errors.Join(result, root.Close()) }()
	return writeReading(root, sample)
}

func writeReading(root *os.Root, sample Reading) error {
	raw, err := json.Marshal(sample)
	if err != nil {
		return err
	}
	if len(raw) > MaxSize {
		return errInvalidReading
	}
	return writeAtomic(root, filepath.Base(Path), raw, 0o640)
}

func writeAtomic(root *os.Root, name string, raw []byte, mode os.FileMode) (result error) {
	temp := atomicTemp(name)
	file, err := root.OpenFile(temp, os.O_WRONLY|os.O_CREATE|os.O_EXCL, mode)
	if errors.Is(err, os.ErrExist) {
		if err := root.Remove(temp); err != nil && !errors.Is(err, os.ErrNotExist) {
			return err
		}
		file, err = root.OpenFile(temp, os.O_WRONLY|os.O_CREATE|os.O_EXCL, mode)
	}
	if err != nil {
		return err
	}
	defer func() {
		if result != nil {
			result = errors.Join(result, root.Remove(temp))
		}
	}()
	_, writeErr := file.Write(raw)
	if err := errors.Join(writeErr, file.Chmod(mode), file.Close()); err != nil {
		return err
	}
	return root.Rename(temp, name)
}

func atomicTemp(name string) string {
	return "." + name + ".tmp"
}
