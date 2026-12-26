package core

import (
	"context"
	"errors"
	"log/slog"
)

func LogStarted(ctx context.Context, logger *slog.Logger, process Process, settings Settings) {
	database := slog.String("database", "unparseable")
	if summary, err := SummarizeDatabase(settings.DatabaseURL); err == nil {
		database = slog.Any("database", summary)
	}
	attributes := []slog.Attr{
		slog.String("process", string(process)),
		slog.String("http_addr", settings.HTTPAddr),
		database,
		slog.Int("db_pool_size", int(settings.DBPoolSize)),
		slog.String("log_level", settings.LogLevel.String()),
		slog.String("log_format", string(settings.LogFormat)),
		slog.Bool("api_docs_enabled", settings.APIDocsEnabled),
		slog.Bool("test_control", settings.TestControl),
		slog.String("clock", string(settings.Clock)),
		slog.String("meeting_provider", string(settings.MeetingProvider)),
		slog.String("mail_backend", string(settings.MailBackend)),
		slog.String("public_url", settings.PublicURL),
		slog.String("storage_backend", string(settings.Storage.Backend)),
		slog.String("storage_endpoint", settings.Storage.Endpoint),
		slog.String("storage_bucket", settings.Storage.Bucket),
	}
	if process == ProcessWorker {
		attributes = append(attributes,
			slog.String("smtp_host", settings.SMTP.Host),
			slog.Int("smtp_port", settings.SMTP.Port),
			slog.String("smtp_tls", string(settings.SMTP.TLS)),
		)
	}
	if process == ProcessAPI {
		attributes = append(attributes,
			slog.Int64("access_token_ttl_seconds", int64(settings.AccessTokenTTL.Seconds())),
			slog.Int64("refresh_token_ttl_seconds", int64(settings.RefreshTokenTTL.Seconds())),
			slog.Int("trusted_proxy_ranges", len(settings.TrustedProxies)),
			slog.Int64("default_file_quota_bytes", settings.TutorQuotas.FileBytes),
			slog.Int64("default_recording_quota_bytes", settings.TutorQuotas.RecordingBytes),
		)
	}
	logger.LogAttrs(ctx, slog.LevelInfo, "process.started", attributes...)
}

func LogFailed(ctx context.Context, logger *slog.Logger, process Process, err error) {
	attributes := []slog.Attr{slog.String("process", string(process)), slog.String("kind", ErrorKind(err))}
	var refusal *TestControlRefusal
	if errors.As(err, &refusal) && refusal.WebPush {
		attributes = append(attributes, slog.String("setting", varWebPush), slog.String("reason", refusal.Problem))
	}
	logger.LogAttrs(ctx, slog.LevelError, "process.failed", attributes...)
}

func LogStopped(ctx context.Context, logger *slog.Logger, process Process, reason string) {
	logger.LogAttrs(ctx, slog.LevelInfo, "process.stopped", slog.String("process", string(process)), slog.String("reason", reason))
}
