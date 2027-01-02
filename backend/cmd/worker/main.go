package main

import (
	"context"
	"errors"
	"fmt"
	"os"

	"ovc/backend/cmd/internal/startup"
	"ovc/backend/internal/adapters/clock"
	"ovc/backend/internal/adapters/storage"
	"ovc/backend/internal/core"
	"ovc/backend/internal/repositories"
)

func main() {
	os.Exit(run(os.Args[1:]))
}

func run(args []string) int {
	switch {
	case len(args) == 0:
		return withProcess()
	case len(args) == 1 && args[0] == "check-settings":
		return startup.CheckSettings(core.ProcessWorker, os.Stdout, os.Stderr)
	}
	return startup.Usage(os.Stderr, "usage: worker [check-settings]")
}

func withProcess() int {
	settings, err := core.LoadFromEnvironment(core.ProcessWorker)
	if err != nil {
		fmt.Fprintln(os.Stderr, "configuration:", err)
		return 1
	}
	logging := core.NewLogging(os.Stdout, settings.LogLevel, settings.LogFormat)
	defer startup.CloseLogging(logging)
	ctx, stop := startup.SignalContext()
	defer stop()
	core.LogStarted(ctx, logging.Logger, core.ProcessWorker, settings)
	if err := work(ctx, settings, logging); err != nil {
		core.LogFailed(context.Background(), logging.Logger, core.ProcessWorker, err)
		core.LogStopped(context.Background(), logging.Logger, core.ProcessWorker, "error")
		fmt.Fprintln(os.Stderr, "worker:", startup.Describe(err))
		return 1
	}
	core.LogStopped(context.Background(), logging.Logger, core.ProcessWorker, "shutdown")
	return 0
}

func work(ctx context.Context, settings core.Settings, logging *core.Logging) error {
	systemClock := clock.System{}
	database, err := core.Connect(ctx, settings, logging.Logger, systemClock.Now)
	if err != nil {
		return err
	}
	defer startup.CloseDatabase(database, logging.Logger)
	if err := startup.CheckMigrations(ctx, database.SQL, logging.Logger); err != nil {
		return err
	}
	if err := retirePushSubscriptions(ctx, repositories.NewStore(database.Pool).Repositories().Push, settings.WebPush); err != nil {
		return err
	}
	if settings.Clock == core.ClockTest {
		<-ctx.Done()
		return nil
	}
	random := core.CryptoRandom()
	mailer, err := startup.NewMailer(logging.Logger, settings, database, random)
	if err != nil {
		return err
	}
	background, err := startup.NewWorker(ctx, logging.Logger, settings, database, systemClock, mailer, random, storage.NewS3(settings.Storage))
	if err != nil {
		return errors.Join(err, mailer.Close())
	}
	return errors.Join(background.Run(ctx), mailer.Close())
}

func retirePushSubscriptions(ctx context.Context, subscriptions repositories.PushSubscriptions, settings core.WebPushSettings) error {
	if !settings.Enabled {
		return subscriptions.Clear(ctx)
	}
	return subscriptions.DropOldKey(ctx, settings.KeyID[:])
}
