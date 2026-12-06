package api_test

import (
	"context"
	"log/slog"
	"net/http"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/adapters/clock"
	"ovc/backend/internal/adapters/storage"
	"ovc/backend/internal/api"
	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/bank"
	"ovc/backend/internal/testdb"
	"ovc/backend/internal/teststorage"
)

const (
	lockSharedTasks = "LOCK TABLE shared_tasks IN ACCESS EXCLUSIVE MODE"
	lockBankTasks   = "LOCK TABLE bank_tasks IN ACCESS EXCLUSIVE MODE"
)

type lockedBank struct {
	route string
	lock  string
	bank  string
}

var lockedBanks = []lockedBank{
	{route: bankSharedSearchRoute, lock: lockSharedTasks, bank: "shared"},
	{route: bankOwnSearchRoute, lock: lockBankTasks, bank: "own"},
}

func bankSearchSettings(statementTimeout time.Duration) bank.SearchSettings {
	settings := bank.DefaultSearchSettings()
	settings.StatementTimeout = statementTimeout
	settings.QueueWait = searchQueueWait
	return settings
}

func bankSearchHook(t *testing.T, settings bank.SearchSettings, scheduler core.Scheduler) optionsHook {
	t.Helper()
	return func(options *api.Options, shared *clock.Shared, logger *slog.Logger, database *testdb.Database) {
		options.Bank = bank.New(bank.Dependencies{
			Store: repositories.NewStore(database.Pool), Clock: shared, Random: randomPerTest(t), Logger: logger, Library: options.Library,
			Addresses: options.Files, Scheduler: scheduler, Monotonic: clock.System{}.Now, Search: settings,
		})
	}
}

func newBankSearchHarness(t *testing.T, settings bank.SearchSettings, scheduler core.Scheduler) *authHarness {
	t.Helper()
	return newAuthHarnessWithDatabase(t, testdb.NewForLockContention(t), flowProxies(), api.NewHandler,
		func(local *teststorage.Storage) storage.Store { return local.Store }, bankSearchHook(t, settings, scheduler))
}

func (h *authHarness) holdBankTable(t *testing.T, lock string) messagesTableHolder {
	t.Helper()
	transaction, err := h.database.Pool.Begin(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	released := false
	release := func() {
		if released {
			return
		}
		released = true
		if err := transaction.Rollback(context.Background()); err != nil {
			t.Error(err)
		}
	}
	t.Cleanup(release)
	if _, err := transaction.Exec(t.Context(), lock); err != nil {
		t.Fatal(err)
	}
	var pid int32
	if err := transaction.QueryRow(t.Context(), "SELECT pg_backend_pid()").Scan(&pid); err != nil {
		t.Fatal(err)
	}
	blocked := func() int64 {
		var count int64
		if _, err := transaction.Exec(t.Context(), "SELECT pg_stat_clear_snapshot()"); err != nil {
			t.Fatal(err)
		}
		if err := transaction.QueryRow(t.Context(), blockingHolderPoll, pid).Scan(&count); err != nil {
			t.Fatal(err)
		}
		return count
	}
	return messagesTableHolder{blocked: blocked, release: release}
}

func (h *authHarness) searchableTutor(t *testing.T) string {
	t.Helper()
	h.seedBankTaxonomy(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	h.listedSharedTask(t, 90, 1, bankPlainPlace, instructionBlock(blockID(90, 1), "Held words"))
	h.createBankTask(t, token, "Held", nil, bankPlainPlace, instructionBlock(blockID(90, 2), "Held words"))
	return token
}

func TestABankSearchThatOutlivesItsStatementTimeoutAnswersBusy(t *testing.T) {
	t.Parallel()
	for _, locked := range lockedBanks {
		t.Run(locked.bank, func(t *testing.T) {
			t.Parallel()
			h := newBankSearchHarness(t, bankSearchSettings(2*time.Second), &manualScheduler{})
			token := h.searchableTutor(t)
			holder := h.holdBankTable(t, locked.lock)

			answer := h.sendInBackground(http.MethodPost, locked.route, encodedBankSearch(t, bankSearchJSON{Q: text("held")}), jsonCall(token))
			h.awaitBlockedBy(t, holder, 1)
			timedOut := awaitAnswer(t, answer)
			holder.release()

			if timedOut.status != http.StatusServiceUnavailable || timedOut.headers.Get("Retry-After") != "5" || code(t, timedOut) != "service_unavailable" {
				t.Fatalf("the %s search that timed out answered %s", locked.bank, describe(timedOut))
			}
			if h.countLogs(`"msg":"bank.search_timed_out"`, `"level":"WARN"`, `"bank":"`+locked.bank+`"`) != 1 || h.countLogs(`"msg":"bank.searched"`) != 0 {
				t.Fatal("the timeout was not recorded, or the search was recorded as answered")
			}
		})
	}
}

func TestAFifthConcurrentBankSearchAnswersBusyAfterItsQueueWait(t *testing.T) {
	t.Parallel()
	scheduler := &manualScheduler{}
	h := newBankSearchHarness(t, bankSearchSettings(time.Hour), scheduler)
	token := h.searchableTutor(t)
	holder := h.holdBankTable(t, lockSharedTasks)
	held := make([]<-chan pendingAnswer, 0, domain.BankSearchSlots)
	for range domain.BankSearchSlots {
		held = append(held, h.sendInBackground(http.MethodPost, bankSharedSearchRoute, encodedBankSearch(t, bankSearchJSON{}), jsonCall(token)))
	}
	h.awaitBlockedBy(t, holder, domain.BankSearchSlots)

	fifth := h.sendInBackground(http.MethodPost, bankOwnSearchRoute, encodedBankSearch(t, bankSearchJSON{}), jsonCall(token))
	h.waitFor(t, "the fifth search queued for a slot", func() bool { return scheduler.pendingTimers(searchQueueWait) == 1 })
	scheduler.advance(searchQueueWait)
	busy := awaitAnswer(t, fifth)
	holder.release()
	finished := make([]response, 0, len(held))
	for _, answer := range held {
		finished = append(finished, awaitAnswer(t, answer))
	}

	if busy.status != http.StatusServiceUnavailable || busy.headers.Get("Retry-After") != "5" {
		t.Fatalf("the fifth search answered %s", describe(busy))
	}
	for _, answer := range finished {
		h.mustAnswer(t, answer, http.StatusOK)
	}
	if h.countLogs(`"msg":"bank.search_busy"`, `"level":"WARN"`, `"bank":"own"`) != 1 {
		t.Fatal("the busy refusal was not recorded")
	}
}

func TestABankSearchTheClientAbortsEndsQuietly(t *testing.T) {
	t.Parallel()
	h := newBankSearchHarness(t, bankSearchSettings(time.Hour), &manualScheduler{})
	token := h.searchableTutor(t)
	holder := h.holdBankTable(t, lockSharedTasks)
	abortable, abort := context.WithCancel(t.Context())
	aborted := make(chan error, 1)
	go func() {
		request, err := http.NewRequestWithContext(abortable, http.MethodPost, h.server.URL+bankSharedSearchRoute,
			strings.NewReader(encodedBankSearch(t, bankSearchJSON{Q: text("held")})))
		if err != nil {
			aborted <- err
			return
		}
		for name, value := range jsonCall(token) {
			request.Header.Set(name, value)
		}
		answer, err := http.DefaultClient.Do(request)
		if err == nil {
			err = answer.Body.Close()
		}
		aborted <- err
	}()
	h.awaitBlockedBy(t, holder, 1)

	abort()
	clientErr := <-aborted
	h.awaitLogs(t, 1, `"msg":"http.request.completed"`, "/bank/shared/search")
	holder.release()

	if clientErr == nil {
		t.Fatal("the aborted search was answered")
	}
	if h.countLogs("bank.shared.search.failed") != 0 || h.countLogs(`"msg":"bank.search_timed_out"`) != 0 || h.countLogs(`"msg":"bank.searched"`) != 0 {
		t.Fatal("the aborted search was logged as a failure, a timeout or an answer")
	}
}

func TestBankSearchRateLimit(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	h.listedSharedTask(t, 91, 1, bankPlainPlace, instructionBlock(blockID(91, 1), "Counted words"))
	var refused, allowed []response
	for range 3 {
		refused = append(refused, h.searchBank(t, token, bankSharedSearchRoute, bankSearchJSON{Q: text(strings.Repeat("я", domain.BankSearchMaxQuery+1))}))
		refused = append(refused, h.searchBank(t, token, bankSharedSearchRoute, bankSearchJSON{Q: text("!!!")}))
	}
	for index := range domain.BankSearchesPerMinute {
		route := bankSharedSearchRoute
		if index%2 == 1 {
			route = bankOwnSearchRoute
		}
		allowed = append(allowed, h.searchBank(t, token, route, bankSearchJSON{}))
	}

	pastLimit := h.searchBank(t, token, bankOwnSearchRoute, bankSearchJSON{})

	for index, answer := range refused {
		if answer.status != http.StatusUnprocessableEntity {
			t.Fatalf("refused search %d answered %s", index+1, describe(answer))
		}
	}
	for index, answer := range allowed {
		if answer.status != http.StatusOK {
			t.Fatalf("search %d within the limit answered %s", index+1, describe(answer))
		}
	}
	if pastLimit.status != http.StatusTooManyRequests || code(t, pastLimit) != "rate_limited" || pastLimit.headers.Get("Retry-After") == "" {
		t.Fatalf("the search past the limit answered %s", describe(pastLimit))
	}
	if h.countLogs(`"msg":"bank.rate_limited"`, `"limit":"searches"`) != 1 {
		t.Fatal("the refusal was not recorded")
	}
}
