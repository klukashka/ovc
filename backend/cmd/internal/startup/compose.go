package startup

import (
	"context"
	"crypto/x509"
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"runtime"
	"time"
	_ "time/tzdata"

	"ovc/backend/internal/adapters/clock"
	"ovc/backend/internal/adapters/listener"
	"ovc/backend/internal/adapters/mail"
	"ovc/backend/internal/adapters/meeting"
	"ovc/backend/internal/adapters/storage"
	"ovc/backend/internal/adapters/webpush"
	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/realtime"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/accounts"
	"ovc/backend/internal/services/bank"
	"ovc/backend/internal/services/bankimport"
	"ovc/backend/internal/services/chat"
	"ovc/backend/internal/services/export"
	"ovc/backend/internal/services/files"
	"ovc/backend/internal/services/finance"
	"ovc/backend/internal/services/homework"
	"ovc/backend/internal/services/library"
	"ovc/backend/internal/services/meetings"
	"ovc/backend/internal/services/notifications"
	"ovc/backend/internal/services/outbox"
	"ovc/backend/internal/services/schedule"
	"ovc/backend/internal/services/tutoring"
	"ovc/backend/internal/worker"
)

const (
	pushLaneConcurrency     = 4
	hashWait                = 5 * time.Second
	emailLaneConcurrency    = 10
	deleteLaneConcurrency   = 4
	providerLaneConcurrency = 4
	smtpTimeout             = 30 * time.Second
)

func NewFiles(lifetime context.Context, logger *slog.Logger, settings core.Settings, database *core.Database, source clock.Source, random core.RandomSource, objects storage.Store) (*files.Service, error) {
	keys, err := core.DeriveKeys(settings.JWTSecret)
	if err != nil {
		return nil, err
	}
	return files.New(files.Dependencies{
		ProgramPreviewDir: settings.ProgramPreviewDir, Store: repositories.NewStore(database.Pool), Objects: objects, Clock: source, Random: random, Keys: keys, Logger: logger, Lifetime: lifetime,
	}), nil
}

func NewExportEffects(logger *slog.Logger, database *core.Database, random core.RandomSource, fileService *files.Service) export.Effects {
	return export.NewEffects(export.Dependencies{
		Store: repositories.NewStore(database.Pool), Wall: clock.System{}.Now, Random: random, Logger: logger, Cleanup: fileService,
	})
}

func NewExports(
	logger *slog.Logger, settings core.Settings, database *core.Database, source clock.Source, random core.RandomSource,
	objects storage.Store, fileService *files.Service, passwords export.PasswordChecker,
) (*export.Service, error) {
	keys, err := core.DeriveKeys(settings.JWTSecret)
	if err != nil {
		return nil, err
	}
	host, err := publicHost(settings.PublicURL)
	if err != nil {
		return nil, err
	}
	return export.New(export.Dependencies{
		Store: repositories.NewStore(database.Pool), Clock: source, Wall: clock.System{}.Now, Random: random, Keys: keys, Logger: logger,
		Objects: objects, Signer: storage.NewPresigner(settings.Storage, settings.ExportEndpoint), Passwords: passwords, Cleanup: fileService,
		PublicHost: host,
	}), nil
}

func publicHost(publicURL string) (string, error) {
	parsed, err := url.Parse(publicURL)
	if err != nil || parsed.Host == "" {
		return "", fmt.Errorf("read the host of the public address: %w", errors.Join(err, errNoPublicHost))
	}
	return parsed.Host, nil
}

var errNoPublicHost = errors.New("the public address has no host")

func NewTutoring(
	logger *slog.Logger, settings core.Settings, database *core.Database, source clock.Source, random core.RandomSource, exports tutoring.ExportInvalidator,
) (*tutoring.Service, error) {
	keys, err := core.DeriveKeys(settings.JWTSecret)
	if err != nil {
		return nil, err
	}
	cipher, err := core.NewFieldCipher(settings.FieldKey, core.CryptoRandom())
	if err != nil {
		return nil, err
	}
	return tutoring.New(tutoring.Dependencies{
		Store: repositories.NewStore(database.Pool), Clock: source, Random: random, Keys: keys, Cipher: cipher,
		PublicURL: settings.PublicURL, Logger: logger, Exports: exports,
	}), nil
}

func NewChat(logger *slog.Logger, database *core.Database, source clock.Source, random core.RandomSource, fileService *files.Service) *chat.Service {
	return chat.New(chat.Dependencies{
		Store: repositories.NewStore(database.Pool), Clock: source, Random: random, Addresses: fileService, Erasure: chat.DefaultErasureSettings(),
		Logger: logger, Scheduler: core.SystemScheduler{},
	})
}

func NewLibrary(
	logger *slog.Logger, settings core.Settings, database *core.Database, source clock.Source, random core.RandomSource, fileService *files.Service,
) (*library.Service, error) {
	keys, err := core.DeriveKeys(settings.JWTSecret)
	if err != nil {
		return nil, err
	}
	return library.New(library.Dependencies{
		Store: repositories.NewStore(database.Pool), Clock: source, Random: random, Keys: keys, Addresses: fileService, Logger: logger,
		Links: bank.SourceLinks{},
	}), nil
}

func NewBank(logger *slog.Logger, database *core.Database, source clock.Source, random core.RandomSource, fileService *files.Service,
	libraryService *library.Service,
) *bank.Service {
	return bank.New(bank.Dependencies{
		Store: repositories.NewStore(database.Pool), Clock: source, Random: random, Logger: logger, Library: libraryService, Addresses: fileService,
		Scheduler: core.SystemScheduler{}, Monotonic: clock.System{}.Now, Search: bank.DefaultSearchSettings(),
	})
}

func NewHomework(
	logger *slog.Logger, settings core.Settings, database *core.Database, source clock.Source, random core.RandomSource, fileService *files.Service,
	libraryService *library.Service,
) (*homework.Service, error) {
	keys, err := core.DeriveKeys(settings.JWTSecret)
	if err != nil {
		return nil, err
	}
	return homework.New(homework.Dependencies{
		Store: repositories.NewStore(database.Pool), Clock: source, Random: random, Keys: keys, Addresses: fileService, Templates: libraryService,
		Logger: logger,
	}), nil
}

func NewFinance(logger *slog.Logger, settings core.Settings, database *core.Database, source clock.Source, random core.RandomSource, fileService *files.Service) (*finance.Service, error) {
	keys, err := core.DeriveKeys(settings.JWTSecret)
	if err != nil {
		return nil, err
	}
	return finance.New(repositories.NewStore(database.Pool), source, logger, random, keys, fileService, settings.FinanceStudentLowBalanceEmails), nil
}

func NewSchedule(
	logger *slog.Logger, settings core.Settings, database *core.Database, source clock.Source, random core.RandomSource, fileService *files.Service,
	embed *core.Switch,
) (*schedule.Service, error) {
	keys, err := core.DeriveKeys(settings.JWTSecret)
	if err != nil {
		return nil, err
	}
	return schedule.New(schedule.Dependencies{Store: repositories.NewStore(database.Pool), Clock: source, Random: random, Keys: keys, Logger: logger, Addresses: fileService, Embed: embed, WebPush: settings.WebPush.Enabled}), nil
}

func NewAccounts(
	logger *slog.Logger, settings core.Settings, database *core.Database, source clock.Source, random core.RandomSource,
	fileService *files.Service, tutoringService *tutoring.Service, exports accounts.ExportEffects,
) (*accounts.Service, error) {
	keys, err := core.DeriveKeys(settings.JWTSecret)
	if err != nil {
		return nil, err
	}
	hasher, err := core.NewPasswordHasher(core.ProductionArgon2Params(), random, runtime.GOMAXPROCS(0), hashWait)
	if err != nil {
		return nil, err
	}
	return accounts.New(accounts.Dependencies{
		Store:       repositories.NewStore(database.Pool),
		Clock:       source,
		Random:      random,
		Hasher:      hasher,
		Tokens:      core.NewAccessTokens(keys, settings.PublicURL, settings.AccessTokenTTL),
		Keys:        keys,
		RefreshTTL:  settings.RefreshTokenTTL,
		TutorQuotas: settings.TutorQuotas,
		Avatars:     fileService,
		Uploads:     fileService,
		Tutoring:    tutoringService,
		Exports:     exports,
		Logger:      logger,
	}), nil
}

func NewPushSubscriptions(logger *slog.Logger, settings core.Settings, database *core.Database, source clock.Source, random core.RandomSource) (*notifications.PushSubscriptions, error) {
	if !settings.WebPush.Enabled {
		return nil, nil
	}
	keys, err := core.DeriveKeys(settings.JWTSecret)
	if err != nil {
		return nil, err
	}
	cipher, err := core.NewFieldCipher(settings.FieldKey, random)
	if err != nil {
		return nil, err
	}
	return notifications.NewPushSubscriptions(notifications.PushSubscriptionDependencies{
		Store: repositories.NewStore(database.Pool), Clock: source, Random: random,
		Cipher: cipher, Keys: keys, Logger: logger, Settings: settings.WebPush,
	}), nil
}

func NewPreferences(logger *slog.Logger, settings core.Settings, database *core.Database, source clock.Source) (*notifications.Preferences, error) {
	keys, err := core.DeriveKeys(settings.JWTSecret)
	if err != nil {
		return nil, err
	}
	tokens, err := core.NewUnsubscribeTokens(settings.UnsubscribeKey)
	if err != nil {
		return nil, err
	}
	return notifications.NewPreferences(notifications.PreferenceDependencies{FinanceStudentLowBalanceEmails: settings.FinanceStudentLowBalanceEmails,
		Store: repositories.NewStore(database.Pool), Clock: source, Tokens: tokens, Keys: keys, Logger: logger,
	}), nil
}

func NewInbox(logger *slog.Logger, database *core.Database, source clock.Source) *notifications.Inbox {
	return notifications.NewInbox(notifications.InboxDependencies{Store: repositories.NewStore(database.Pool), Clock: source, Logger: logger})
}

type Mailer struct {
	mail.Mailer
	Close func() error
}

func NewMailer(logger *slog.Logger, settings core.Settings, database *core.Database, random core.RandomSource) (Mailer, error) {
	if settings.MailBackend == core.MailBackendSMTP {
		signer, err := mail.LoadDKIM(settings.MailFrom, settings.SMTP.DKIMSelector, settings.SMTP.DKIMKeyFile)
		if err != nil {
			return Mailer{}, err
		}
		smtp := mail.NewSMTP(mail.SMTPConfig{
			DKIM:     signer,
			Host:     settings.SMTP.Host,
			Port:     settings.SMTP.Port,
			TLS:      settings.SMTP.TLS,
			Username: settings.SMTP.Username,
			Password: settings.SMTP.Password,
			From:     settings.MailFrom,
			PoolSize: emailLaneConcurrency,
			Timeout:  smtpTimeout,
			Logger:   logger,
		})
		return Mailer{Mailer: smtp, Close: smtp.Close}, nil
	}
	return Mailer{Mailer: mail.NewSink(database.Pool, random), Close: func() error { return nil }}, nil
}

func NewWorker(ctx context.Context, logger *slog.Logger, settings core.Settings, database *core.Database, source clock.Source, mailer mail.Mailer, random core.RandomSource, objects storage.Store) (*worker.Worker, error) {
	store := repositories.NewStore(database.Pool)
	video, err := NewMeetingServices(ctx, logger, settings, database, source, random, core.ProcessWorker, nil)
	if err != nil {
		return nil, err
	}
	meetingScanner := meetings.NewRecoveryScanner(store, random, logger, clock.System{}.Now)
	cipher, err := core.NewFieldCipher(settings.FieldKey, core.CryptoRandom())
	if err != nil {
		return nil, err
	}
	fileService := files.New(files.Dependencies{ProgramPreviewDir: settings.ProgramPreviewDir, ProgramRendererSocket: settings.ProgramRendererSocket, ProgramRendererImageID: settings.ProgramRendererImageID, Store: store, Objects: objects, Clock: source, Random: random, Logger: logger})
	exportEffects := export.NewEffects(export.Dependencies{Store: store, Wall: clock.System{}.Now, Random: random, Logger: logger, Cleanup: fileService})
	tutoringService := tutoring.New(tutoring.Dependencies{Store: store, Clock: source, Random: random, Cipher: cipher, Logger: logger, Exports: exportEffects})
	purger := accounts.NewPurger(store, fileService, tutoringService, exportEffects, logger)
	host, err := publicHost(settings.PublicURL)
	if err != nil {
		return nil, err
	}
	keys, err := core.DeriveKeys(settings.JWTSecret)
	if err != nil {
		return nil, err
	}
	chatService := chat.New(chat.Dependencies{
		Store: store, Clock: source, Random: random, Addresses: fileService, Erasure: chat.DefaultErasureSettings(), Logger: logger,
		Scheduler: core.SystemScheduler{},
	})
	libraryService := library.New(library.Dependencies{
		Store: store, Clock: source, Random: random, Keys: keys, Addresses: fileService, Logger: logger, Links: bank.SourceLinks{},
	})
	homeworkService := homework.New(homework.Dependencies{
		Store: store, Clock: source, Random: random, Keys: keys, Addresses: fileService, Templates: libraryService, Logger: logger,
	})
	scheduleService := schedule.New(schedule.Dependencies{Store: store, Clock: source, Random: random, Keys: keys, Logger: logger, Addresses: fileService, WebPush: settings.WebPush.Enabled})
	bankService := bank.New(bank.Dependencies{
		Store: store, Clock: source, Random: random, Logger: logger, Library: libraryService, Addresses: fileService, Scheduler: core.SystemScheduler{},
		Monotonic: clock.System{}.Now, Search: bank.DefaultSearchSettings(),
	})
	bankImports := bankimport.New(bankimport.Dependencies{
		Store: store, Clock: source, Random: random, Logger: logger, Files: fileService, Exports: exportEffects, StorageBytes: settings.BankStorage,
	})
	exportBuilder := export.NewBuilder(export.Dependencies{
		Store: store, Clock: source, Wall: clock.System{}.Now, Random: random, Logger: logger, Objects: objects, Cleanup: fileService,
		PublicHost: host, Content: export.Content{
			Tutors: tutoringService, Lessons: scheduleService, Homework: homeworkService, Chat: chatService, Files: fileService,
			Cards: tutoringService, TutorLessons: scheduleService, Issues: homeworkService, Library: libraryService, Bank: bankService,
		},
	})
	inbox := notifications.NewInbox(notifications.InboxDependencies{Store: store, Clock: source, Logger: logger})
	queue := outbox.New(store, random, logger)
	accountEmails, err := notifications.NewAccountEmails(store, random, settings.PublicURL)
	if err != nil {
		return nil, err
	}
	relationshipEmails, err := notifications.NewRelationshipEmails(store, cipher, settings.PublicURL, settings.Operator)
	if err != nil {
		return nil, err
	}
	unsubscribeTokens, err := core.NewUnsubscribeTokens(settings.UnsubscribeKey)
	if err != nil {
		return nil, err
	}
	lessonEmails, err := notifications.NewLessonEmails(store, unsubscribeTokens, settings.PublicURL)
	if err != nil {
		return nil, err
	}
	digestEmails, err := notifications.NewDigestEmails(store, unsubscribeTokens, settings.PublicURL)
	if err != nil {
		return nil, err
	}
	homeworkEmails, err := notifications.NewHomeworkEmails(store, unsubscribeTokens, settings.PublicURL)
	if err != nil {
		return nil, err
	}
	financeEmails, err := notifications.NewFinanceEmails(store, unsubscribeTokens, settings.PublicURL, settings.FinanceStudentLowBalanceEmails)
	if err != nil {
		return nil, err
	}
	builders, err := notifications.Combine(financeEmails.Builders(),
		accountEmails.Builders(), relationshipEmails.Builders(), lessonEmails.Builders(), digestEmails.Builders(), homeworkEmails.Builders(),
	)
	if err != nil {
		return nil, err
	}
	notifier, err := notifications.New(mailer, settings.PublicURL, builders, notifications.Dispatch{Store: store, Keys: keys, Logger: logger})
	if err != nil {
		return nil, err
	}
	financeJobs := finance.New(store, source, logger, random, keys, fileService, settings.FinanceStudentLowBalanceEmails)
	lessonJobs := schedule.NewJobs(scheduleService, schedule.DefaultJobSettings())
	lanes := []worker.Lane{
		{Name: domain.LaneProviderCall, Concurrency: providerLaneConcurrency, PerformMeetingRecovery: video.recovery.Cleanup, Perform: video.Lifecycle.CheckEndedHint},
		{Name: domain.LaneEmail, Concurrency: emailLaneConcurrency, Perform: notifier.Deliver},
		{Name: domain.LaneStorageDelete, Concurrency: deleteLaneConcurrency, Perform: fileService.DeleteObject},
	}
	if settings.Process == core.ProcessWorker && settings.WebPush.Enabled {
		key, err := core.DecodeWebPushKey(settings.WebPush.PrivateKey)
		if err != nil {
			return nil, err
		}
		signer, err := webpush.NewVAPIDSigner(key.Bytes(), settings.WebPush.Contact)
		if err != nil {
			return nil, err
		}
		push := notifications.NewPushDelivery(notifications.PushDeliveryDependencies{
			Store: store, Clock: source, Random: random, Cipher: cipher, Keys: keys, Logger: logger,
			Sender: webpush.NewSender(signer), KeyID: settings.WebPush.KeyID,
		})
		lanes = append(lanes, worker.Lane{Name: domain.LanePush, Concurrency: pushLaneConcurrency, Perform: push.Perform})
	}
	jobs := []worker.Job{
		{Name: domain.JobMeetingRecovery, Every: time.Minute, Run: meetingScanner.Run},
		{Name: domain.JobOutboxCleanup, Every: time.Hour, Run: queue.Cleanup},
		{Name: domain.JobRateLimitCleanup, Every: time.Hour, Run: accounts.CleanupRateLimits(store)},
		{Name: domain.JobSessionsCleanup, Every: time.Hour, Run: accounts.CleanupSessions(store)},
		{Name: domain.JobEmailRequestsCleanup, Every: time.Hour, Run: accounts.CleanupEmailRequests(store)},
		{Name: domain.JobUploadsExpire, Every: time.Hour, Run: fileService.ExpirePending},
		{Name: domain.JobDailyUploadsCleanup, Every: time.Minute, Run: fileService.CleanupDailyUploads},
		{Name: domain.JobUploadsRecover, Every: time.Minute, Run: fileService.RecoverUploads},
		{Name: domain.JobAccountsPurge, Every: time.Hour, Run: purger.PurgeDeleted},
		{Name: domain.JobAccountsCleanupUnverified, Every: time.Hour, Run: purger.CleanupUnverified},
		{Name: domain.JobInvitationsExpire, Every: time.Hour, Run: tutoringService.ExpireInvitations},
		{Name: domain.JobReclaimExpire, Every: time.Hour, Run: tutoringService.ExpireReclaims},
		{Name: domain.JobCardsEraseEmails, Every: time.Hour, Run: tutoringService.EraseCardEmails},
		{Name: domain.JobJoinRequestsExpire, Every: time.Hour, Run: tutoringService.ExpireJoinRequests},
		{Name: domain.JobNotificationsCleanup, Every: time.Hour, Run: inbox.Cleanup},
		{Name: domain.JobMessagesDigest, Every: time.Minute, Run: chatService.QueueDigests},
		{Name: domain.JobEraseChannels, Every: time.Minute, Run: chatService.EraseChannels},
		{Name: domain.JobHomeworkCleanup, Every: time.Minute, RunHomeworkCleanup: homework.Cleanup{Store: store, Random: random, Logger: logger}.Run},
		{Name: domain.JobExpirePresence, Every: time.Minute, Run: chatService.ExpirePresence},
		{Name: domain.JobLessonStatus, Every: time.Minute, Run: lessonJobs.EndDue},
		{Name: domain.JobFinanceCharge, Every: time.Minute, Run: financeJobs.Charge},
		{Name: domain.JobFinanceMorningSummary, Every: 5 * time.Minute, RunMorning: financeJobs.MorningSummary},
		{Name: domain.JobFinanceCleanup, Every: 24 * time.Hour, Run: financeJobs.CleanupRequests},
		{Name: domain.JobRejectedMarks, Every: 24 * time.Hour, Run: financeJobs.CleanupRejectedMarks},
		{Name: domain.JobLessonReminders, Every: time.Minute, Run: lessonJobs.QueueReminders},
		{Name: domain.JobSeriesExtension, Every: time.Hour, OwnLoop: true, Run: lessonJobs.ExtendHorizons},
		{Name: domain.JobExportsRecover, Every: time.Minute, Run: exportBuilder.Recover},
		{Name: domain.JobExportsExpire, Every: time.Hour, Run: exportBuilder.Expire},
		{Name: domain.JobBankLinkExpiry, Every: time.Hour, Run: bank.LinkExpiry{Store: store}.Run},
		{Name: domain.JobBankPictureMove, Every: time.Minute, Run: bankImports.MovePictures},
	}
	exportLane := worker.ClaimLane{Name: "export", Slots: domain.ExportLaneSlots, Poll: domain.ExportLanePoll, Claim: exportBuilder.ClaimBuild}
	if err := chatService.SuspendProvisionalMembers(ctx); err != nil {
		return nil, err
	}
	result := worker.New(logger, source, queue, lanes, jobs, worker.DefaultTiming(), exportLane)
	if settings.ProgramPreviewDir != "" {
		result.WithProgramPreview(fileService.RunPreviewWorker)
	}
	return result, nil
}

type Realtime struct {
	Gateway  *realtime.Gateway
	Listener *listener.Listener
}

func NewRealtime(
	logger *slog.Logger, settings core.Settings, database *core.Database, source clock.Source, random core.RandomSource, sessions realtime.Sessions,
	chatService realtime.Chat,
) (Realtime, error) {
	gateway, err := realtime.New(realtime.Dependencies{
		Sessions: sessions, Chat: chatService, Scheduler: realtime.SystemScheduler{}, Clock: source, Now: clock.System{}.Now, NewID: core.NewRandomID,
		Logger:       logger,
		PublicOrigin: settings.PublicURL, Timing: realtime.DefaultTiming(), Limits: realtime.DefaultLimits(),
	})
	if err != nil {
		return Realtime{}, err
	}
	instance, err := core.NewID[domain.InstanceID](random)
	if err != nil {
		return Realtime{}, err
	}
	adapter, err := listener.New(listener.Dependencies{
		DatabaseURL: settings.DatabaseURL, Instance: instance, Heartbeats: listener.ConnectionHeartbeats{},
		Consumer: gateway, Logger: logger, Timing: listener.DefaultTiming(),
	})
	if err != nil {
		return Realtime{}, err
	}
	return Realtime{Gateway: gateway, Listener: adapter}, nil
}

type MeetingServices struct {
	Lifecycle *meetings.Lifecycle
	TestRoom  *meeting.SharedFake
	recovery  *meetings.Service
}

func NewMeetingServices(ctx context.Context, logger *slog.Logger, settings core.Settings, database *core.Database, source clock.Source, random core.RandomSource, process core.Process, embed *core.Switch) (MeetingServices, error) {
	if settings.MeetingProvider == core.MeetingProviderBBB {
		if settings.TestControl || embed != nil || settings.Clock != core.ClockSystem ||
			settings.PublicURL != core.BetaMeetingPublicURL || (process != core.ProcessAPI && process != core.ProcessWorker) || settings.BBBSecret.IsZero() {
			return MeetingServices{}, errors.New("invalid video service configuration")
		}
		roots, err := x509.SystemCertPool()
		if err != nil {
			return MeetingServices{}, errors.New("video TLS roots unavailable")
		}
		client, err := meeting.NewBigBlueButton(meeting.BigBlueButtonConfig{Endpoint: core.BetaMeetingEndpoint, PublicURL: settings.PublicURL, Secret: settings.BBBSecret, Algorithm: meeting.ChecksumSHA256, Roots: roots, Logger: logger})
		if err != nil {
			return MeetingServices{}, err
		}
		var signer meetings.PresentationSigner = meetings.NoPresentations{}
		if process == core.ProcessAPI {
			signer = NewPresentations(settings)
		}
		return composeMeetings(logger, settings, database, source, random, client, signer, nil)
	}
	if settings.MeetingProvider != core.MeetingProviderFake {
		return MeetingServices{}, errors.New("meeting provider unavailable before remote verification")
	}
	var origin string
	if process == core.ProcessAPI {
		origin = settings.Presentation
	}
	initCtx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	shared, err := meeting.NewSharedFakeReceivingPresentations(initCtx, database.Pool, source, random, logger, meeting.DefaultFakeLimits(), origin)
	if err != nil {
		return MeetingServices{}, err
	}
	var presentations meetings.PresentationSigner = meetings.NoPresentations{}
	var provider meeting.Provider = shared
	if process == core.ProcessAPI {
		presentations = NewPresentations(settings)
		provider, err = NewJoinProvider(settings, shared)
		if err != nil {
			return MeetingServices{}, err
		}
	}
	video, err := composeMeetings(logger, settings, database, source, random, provider, presentations, embed)
	if err != nil {
		return MeetingServices{}, err
	}
	if settings.TestControl && process == core.ProcessAPI {
		video.TestRoom = shared
	}
	return video, nil
}

func composeMeetings(
	logger *slog.Logger, settings core.Settings, database *core.Database, source clock.Source, random core.RandomSource, provider meeting.Provider,
	presentations meetings.PresentationSigner, embed *core.Switch,
) (MeetingServices, error) {
	var kind domain.MeetingProvider
	switch client := provider.(type) {
	case *meeting.SharedFake:
		if client != nil {
			kind = domain.MeetingProviderFake
		}
	case *meeting.NavigableFake:
		if client != nil && settings.TestControl {
			kind = domain.MeetingProviderFake
		}
	case *meeting.BigBlueButton:
		if client != nil && !settings.TestControl && embed == nil {
			kind = domain.MeetingProviderBBB
		}
	}
	if kind == "" || core.MeetingProvider(kind) != settings.MeetingProvider {
		return MeetingServices{}, errors.New("meeting provider does not match configuration")
	}
	keys, err := core.DeriveKeys(settings.JWTSecret)
	if err != nil {
		return MeetingServices{}, err
	}
	store := repositories.NewStore(database.Pool)
	timing := meetings.DefaultRoomTiming()
	rooms := meetings.NewRooms(meetings.RoomDependencies{
		Store: store, Provider: provider, Presentations: presentations, Kind: kind, Clock: source, Random: random, Logger: logger,
		Monotonic: clock.System{}.Now, Timing: timing,
	})
	lifecycle := meetings.NewLifecycle(meetings.LifecycleDependencies{
		Rooms: rooms, Store: store, Provider: provider, Clock: source, Random: random, Keys: keys, Logger: logger,
		Enabled: settings.TestControl || kind == domain.MeetingProviderBBB, BoardSessions: settings.WhiteboardBridge.Address != "", Embed: embed, ProviderCall: timing.ProviderCall,
	})
	return MeetingServices{Lifecycle: lifecycle, recovery: meetings.New(store, provider, kind, logger)}, nil
}

func NewPresentations(settings core.Settings) *storage.Presigner {
	return storage.NewPresigner(settings.Storage, settings.Presentation)
}

func NewJoinProvider(settings core.Settings, provider *meeting.SharedFake) (meeting.Provider, error) {
	if !settings.TestControl {
		return provider, nil
	}
	origin := settings.FakeRoomOrigin
	if origin == "" {
		origin = "http://" + settings.HTTPAddr
	}
	return meeting.NewNavigableFake(provider, origin)
}
