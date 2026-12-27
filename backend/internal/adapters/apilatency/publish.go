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
	sample := m.capture(now())
	failed := reportPublish(ctx, logger, sample, false)
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			failed = reportPublish(ctx, logger, m.capture(now()), failed)
		}
	}
}

func reportPublish(ctx context.Context, logger *slog.Logger, sample Reading, failed bool) bool {
	err := writeReading(Path, sample)
	if err != nil && !failed {
		logger.WarnContext(ctx, "monitor.api_latency.publish_failed", "kind", "local_projection")
	}
	if err == nil && failed {
		logger.InfoContext(ctx, "monitor.api_latency.publish_restored")
	}
	return err != nil
}

func writeReading(path string, sample Reading) (result error) {
	raw, err := json.Marshal(sample)
	if err != nil {
		return err
	}
	file, err := os.CreateTemp(filepath.Dir(path), ".api-latency-*")
	if err != nil {
		return err
	}
	name := file.Name()
	defer func() {
		if result != nil {
			result = errors.Join(result, os.Remove(name))
		}
	}()
	_, writeErr := file.Write(raw)
	if err := errors.Join(writeErr, file.Chmod(0o640), file.Close()); err != nil {
		return err
	}
	return os.Rename(name, path)
}
