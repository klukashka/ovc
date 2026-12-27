package main

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"time"

	"ovc/backend/cmd/internal/startup"
	"ovc/backend/internal/adapters/apilatency"
	"ovc/backend/internal/adapters/clock"
	"ovc/backend/internal/adapters/identity"
	"ovc/backend/internal/adapters/mail"
	"ovc/backend/internal/adapters/storage"
	"ovc/backend/internal/api"
	"ovc/backend/internal/core"
	"ovc/backend/internal/services/accounts"
	"ovc/backend/internal/testcontrol"
)

const (
	readHeaderTimeout = 10 * time.Second
	idleTimeout       = 120 * time.Second
	maxHeaderBytes    = 16 * 1024
	shutdownTimeout   = 40 * time.Second
)

func main() {
	os.Exit(run(os.Args[1:]))
}

func run(args []string) int {
	command := ""
	if len(args) > 0 {
		command = args[0]
	}
	switch command {
	case "openapi":
		return writeOpenAPI()
	case "check-settings":
		if len(args) == 1 {
			return startup.CheckSettings(core.ProcessAPI, os.Stdout, os.Stderr)
		}
	case "migrate":
		return withProcess(migrate)
	case "ensure-bucket":
		if len(args) == 1 {
			return ensureBucket()
		}
	case "":
		return withProcess(serve)
	}
	return startup.Usage(os.Stderr, "usage: api [migrate|openapi|check-settings|ensure-bucket]")
}

func writeOpenAPI() int {
	document, err := api.OpenAPIDocument()
	if err != nil {
		fmt.Fprintln(os.Stderr, "openapi: the document could not be built")
		return 1
	}
	if _, err := os.Stdout.Write(document); err != nil {
		return 1
	}
	return 0
}

const ensureBucketTimeout = 30 * time.Second

func ensureBucket() int {
	settings, err := core.StorageFromEnvironment()
	if err != nil {
		fmt.Fprintln(os.Stderr, "configuration:", err)
		return 1
	}
	ctx, cancel := context.WithTimeout(context.Background(), ensureBucketTimeout)
	defer cancel()
	if err := storage.NewS3(settings).EnsureBucket(ctx); err != nil {
		fmt.Fprintln(os.Stderr, "ensure-bucket:", core.ErrorKind(err))
		return 1
	}
	if _, err := fmt.Fprintln(os.Stdout, "ok"); err != nil {
		return 1
	}
	return 0
}

type processFunc func(ctx context.Context, settings core.Settings, logging *core.Logging) error

func withProcess(body processFunc) int {
	settings, err := core.LoadFromEnvironment(core.ProcessAPI)
	if err != nil {
		fmt.Fprintln(os.Stderr, "configuration:", err)
		return 1
	}
	logging := core.NewLogging(os.Stdout, settings.LogLevel, settings.LogFormat)
	defer startup.CloseLogging(logging)
	ctx, stop := startup.SignalContext()
	defer stop()
	core.LogStarted(ctx, logging.Logger, core.ProcessAPI, settings)
	if err := body(ctx, settings, logging); err != nil {
		core.LogFailed(context.Background(), logging.Logger, core.ProcessAPI, err)
		core.LogStopped(context.Background(), logging.Logger, core.ProcessAPI, "error")
		fmt.Fprintln(os.Stderr, "api:", startup.Describe(err))
		return 1
	}
	core.LogStopped(context.Background(), logging.Logger, core.ProcessAPI, "shutdown")
	return 0
}

func migrate(ctx context.Context, settings core.Settings, logging *core.Logging) error {
	database, err := core.Connect(ctx, settings, logging.Logger, clock.System{}.Now)
	if err != nil {
		return err
	}
	defer startup.CloseDatabase(database, logging.Logger)
	return startup.Migrate(ctx, database.SQL, logging.Logger)
}

func checkPublicRegistration(settings core.Settings) error {
	if !settings.TestControl && settings.MailBackend == core.MailBackendSMTP && settings.PublicOperator.Contact().IsZero() {
		return errors.New("public registration requires published operator and processor details with SMTP")
	}
	return nil
}

func serve(ctx context.Context, settings core.Settings, logging *core.Logging) error {
	if err := checkPublicRegistration(settings); err != nil {
		return err
	}
	systemClock := clock.System{}
	database, err := core.Connect(ctx, settings, logging.Logger, systemClock.Now)
	if err != nil {
		return err
	}
	defer startup.CloseDatabase(database, logging.Logger)
	if err := startup.CheckMigrations(ctx, database.SQL, logging.Logger); err != nil {
		return err
	}

	random := core.CryptoRandom()
	var shared *clock.Shared
	var source clock.Source = systemClock
	if settings.Clock == core.ClockTest {
		shared = clock.NewShared(database.Pool)
		source = shared
	}
	objects := storage.NewS3(settings.Storage)
	uploadLifetime, stopUploads := context.WithCancel(context.Background())
	defer stopUploads()
	fileService, err := startup.NewFiles(uploadLifetime, logging.Logger, settings, database, source, random, objects)
	if err != nil {
		return err
	}
	exportEffects := startup.NewExportEffects(logging.Logger, database, random, fileService)
	tutoringService, err := startup.NewTutoring(logging.Logger, settings, database, source, random, exportEffects)
	if err != nil {
		return err
	}
	accountService, err := startup.NewAccounts(logging.Logger, settings, database, source, random, fileService, tutoringService, exportEffects)
	if err != nil {
		return err
	}
	providers := map[string]api.ExternalProvider{}
	for provider, id := range map[identity.Provider]string{identity.Yandex: settings.YandexIDClient, identity.VK: settings.VKIDClient} {
		if settings.TestControl || id == "" {
			continue
		}
		client, err := identity.New(provider, id, settings.PublicURL+"/api/v1/auth/external/"+string(provider)+"/callback")
		if err != nil {
			return err
		}
		providers[string(provider)] = client
	}
	exportService, err := startup.NewExports(logging.Logger, settings, database, source, random, objects, fileService, accountService)
	if err != nil {
		return err
	}
	var embed *core.Switch
	if settings.MeetingProvider == core.MeetingProviderFake {
		embed = &core.Switch{}
	}
	scheduleService, err := startup.NewSchedule(logging.Logger, settings, database, source, random, fileService, embed)
	if err != nil {
		return err
	}
	financeService, err := startup.NewFinance(logging.Logger, settings, database, source, random, fileService)
	if err != nil {
		return err
	}
	preferences, err := startup.NewPreferences(logging.Logger, settings, database, source)
	if err != nil {
		return err
	}
	push, err := startup.NewPushSubscriptions(logging.Logger, settings, database, source, random)
	if err != nil {
		return err
	}
	chatService := startup.NewChat(logging.Logger, database, source, random, fileService)
	defer chatService.Close()
	libraryService, err := startup.NewLibrary(logging.Logger, settings, database, source, random, fileService)
	if err != nil {
		return err
	}
	bankService := startup.NewBank(logging.Logger, database, source, random, fileService, libraryService)
	homeworkService, err := startup.NewHomework(logging.Logger, settings, database, source, random, fileService, libraryService)
	if err != nil {
		return err
	}
	video, err := startup.NewMeetingServices(ctx, logging.Logger, settings, database, source, random, core.ProcessAPI, embed)
	if err != nil {
		return err
	}
	bridge, err := whiteboardBridge(settings.WhiteboardBridge, video.Lifecycle, fileService, logging.Logger)
	if err != nil {
		return err
	}
	live, err := startup.NewRealtime(logging.Logger, settings, database, source, random, accountService, chatService)
	if err != nil {
		return err
	}
	live.Gateway.Start(ctx, live.Listener)
	listening := core.Run(ctx, logging.Logger, "realtime.listener", func() error {
		live.Listener.Run(ctx)
		return nil
	})
	options := api.Options{
		PublicOperator: settings.PublicOperator,

		Logger:       logging.Logger,
		Now:          systemClock.Now,
		NewRequestID: core.NewRandomID,
		Readiness: api.AllReady(
			api.ReadinessCheck{Name: "database", Check: database.Ping},
			api.ReadinessCheck{Name: "storage", Check: objects.Ping},
		),
		Files:       fileService,
		Tutoring:    tutoringService,
		Schedule:    scheduleService,
		Finance:     financeService,
		Preferences: preferences,
		Push:        push,
		Inbox:       startup.NewInbox(logging.Logger, database, source),
		Chat:        chatService,
		Library:     libraryService,
		Bank:        bankService,
		Homework:    homeworkService,
		Exports:     exportService,
		Meetings:    video.Lifecycle,
		Realtime:    live.Gateway,
		DocsEnabled: settings.APIDocsEnabled,
		Auth:        api.Auth{IdentityProviders: providers, Accounts: accountService, PublicOrigin: settings.PublicURL, TrustedProxies: settings.TrustedProxies},
	}
	var latency *apilatency.Meter
	if settings.APILatencyEnabled {
		latency = new(apilatency.Meter)
		options.ObserveLatency = latency.Observe
	}
	if settings.TestControl {
		sink := mail.NewSink(database.Pool, random)
		background, err := startup.NewWorker(ctx, logging.Logger, settings, database, source, sink, random, objects)
		if err != nil {
			return err
		}
		seeder, err := accounts.NewSeeder(accountService)
		if err != nil {
			return err
		}
		fakeIdentities := map[string]*testcontrol.FakeIdentity{}
		for _, name := range []string{"yandex", "vk"} {
			fake, err := testcontrol.LocalFakeIdentity(name, settings.PublicURL, settings.HTTPAddr, settings.FakeRoomOrigin, random)
			if err != nil {
				return err
			}
			if fake == nil {
				continue
			}
			providers[name] = fake
			fakeIdentities[name] = fake
		}
		routes := testcontrol.New(testcontrol.Dependencies{
			Logger: logging.Logger, Clock: shared, Worker: background, Sink: sink, Realtime: live.Gateway,
			Seeder: seeder, Room: video.TestRoom, Embed: embed, FramingOrigin: settings.PublicURL,
		})
		options.Mount = func(mux *http.ServeMux) {
			routes.Mount(mux)
			for name, fake := range fakeIdentities {
				mux.Handle("GET /__test__/identity/"+name, fake)
			}
		}
	}
	handler, err := api.NewHandler(options)
	if err != nil {
		return err
	}
	if latency != nil {
		publisherCtx, cancelPublisher := context.WithCancel(context.WithoutCancel(ctx))
		published := core.Run(publisherCtx, logging.Logger, "monitor.api_latency", func() error {
			latency.Publish(publisherCtx, logging.Logger, systemClock.Now)
			return nil
		})
		defer func() {
			cancelPublisher()
			<-published
		}()
	}

	server := &http.Server{
		Addr:              settings.HTTPAddr,
		Handler:           handler,
		ReadHeaderTimeout: readHeaderTimeout,
		IdleTimeout:       idleTimeout,
		MaxHeaderBytes:    maxHeaderBytes,
		ErrorLog:          logging.ServerErrorLog("http.server.error"),
	}
	serveErrors := core.Run(ctx, logging.Logger, "http-server", server.ListenAndServe)

	var bridgeErrors <-chan error
	if bridge != nil {
		bridgeErrors = core.Run(ctx, logging.Logger, "whiteboard-bridge", func() error {
			return bridge.ListenAndServeTLS("", "")
		})
	}
	defer func() {
		if bridge != nil {
			if err := bridge.Close(); err != nil {
				logging.Logger.Warn("whiteboard.bridge.close_failed")
			}
		}
	}()
	select {
	case err := <-serveErrors:
		if errors.Is(err, http.ErrServerClosed) {
			return nil
		}
		return fmt.Errorf("serve http: %w", err)
	case err := <-bridgeErrors:
		if !errors.Is(err, http.ErrServerClosed) {
			return fmt.Errorf("serve the whiteboard bridge: %w", err)
		}
	case <-ctx.Done():
	}
	shutdownContext, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
	defer cancel()
	stopUploadDeadline := context.AfterFunc(shutdownContext, stopUploads)
	defer stopUploadDeadline()
	if bridge != nil {
		if err := bridge.Shutdown(shutdownContext); err != nil {
			return fmt.Errorf("shut down the whiteboard bridge: %w", err)
		}
	}
	live.Gateway.Shutdown(shutdownContext)
	if err := server.Shutdown(shutdownContext); err != nil {
		return fmt.Errorf("shut down http: %w", err)
	}
	if err := <-listening; err != nil {
		return fmt.Errorf("stop the realtime listener: %w", err)
	}
	return nil
}
