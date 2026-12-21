package api_test

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/adapters/mail"
	"ovc/backend/internal/adapters/storage"
	"ovc/backend/internal/api"
	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/services/export"
	"ovc/backend/internal/services/notifications"
	"ovc/backend/internal/services/outbox"
	"ovc/backend/internal/testdb"
	"ovc/backend/internal/teststorage"
	"ovc/backend/internal/worker"
)

func newReminderHarness(t *testing.T, settings core.Settings) *authHarness {
	t.Helper()
	return newAuthHarnessConfigured(t, testdb.New(t), flowProxies(), api.NewHandler,
		func(local *teststorage.Storage) storage.Store { return local.Store },
		export.Timing{Complete: exportCompleteTimeout}, settings)
}

func (h *authHarness) reminderParties(t *testing.T) endingParties {
	t.Helper()
	p := h.activeStudentInAGroup(t)
	h.reportPrice(t, p.tutorToken, "students/"+p.card.ID+"/settings", financeSettingsBody)
	h.drainSetupEmails(t)
	return p
}

func (h *authHarness) drainSetupEmails(t *testing.T) {
	t.Helper()
	h.tick(t)
	h.at(t, h.now(t).Add(time.Second))
}

func (h *authHarness) reminderMail(t *testing.T, recipient string, count int) []mail.SinkMessage {
	t.Helper()
	cutoff := authStart.Add(time.Second)
	messages := slices.DeleteFunc(h.mailTo(t, recipient), func(m mail.SinkMessage) bool { return m.SentAt.Before(cutoff) })
	if len(messages) != count {
		t.Fatalf("expected %d messages after setup, got %v", count, subjects(messages))
	}
	return messages
}

func (h *authHarness) crossing(t *testing.T, p endingParties, private bool, key string) {
	t.Helper()
	shared := h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared)
	destination := moneyDestination(shared, p.student.String(), "shared")
	manualMoney(p.card.ID, "payments", destination).post(t, h, p.tutorToken, key+"-payment")
	if private {
		destination = moneyDestination(shared, "", "")
	}
	manualMoney(p.card.ID, "corrections", destination).post(t, h, p.tutorToken, key+"-debit")
}

func (h *authHarness) checkReminderRow(t *testing.T, p endingParties, event domain.NotificationEvent) {
	t.Helper()
	if h.notificationEventRows(t, p.tutor, event) != 1 {
		t.Fatalf("expected exactly one tutor row for %s", event)
	}
	for _, row := range h.recentUpdatesOf(t, p.tutorToken) {
		if row.Event == string(event) && row.Label != nil && *row.Label == cardName && row.Link != nil && row.Link.Kind == "student_card" && row.Link.ID == p.card.ID {
			return
		}
	}
	t.Fatalf("missing linked %s update", event)
}

func (h *authHarness) checkNoStudentReminder(t *testing.T, p endingParties) {
	t.Helper()
	h.reminderMail(t, studentEmail, 0)
	if h.notificationEventRows(t, p.student, "low_balance", "payment_marked") != 0 {
		t.Fatal("a finance row reached the student")
	}
}

func checkReminderMessage(t *testing.T, message mail.SinkMessage, subject, name, path string, forbidden ...string) {
	t.Helper()
	if message.Subject != subject || !slices.Contains(message.Links, publicOrigin+path) {
		t.Fatal("wrong reminder subject or destination")
	}
	for _, body := range []string{message.Text, message.HTML} {
		if !strings.Contains(body, name) || !strings.Contains(body, publicOrigin+path) {
			t.Fatal("missing reminder name or destination")
		}
		checkReminderPrivacy(t, body, forbidden...)
	}
}

func checkReminderPrivacy(t *testing.T, text string, forbidden ...string) {
	t.Helper()
	sensitive := []string{"57283619", "38271596", "71463298", "8673951", "Confidential ledger note", "Private payment details", "private-receipt.png", endingStudentName, studentEmail, tutorEmail}
	for _, value := range append(sensitive, forbidden...) {
		if strings.Contains(text, value) {
			t.Fatal("private finance or account details leaked")
		}
	}
}

func (h *authHarness) checkReminderLogs(t *testing.T, start int, forbidden ...string) {
	t.Helper()
	logs := h.logs.String()[start:]
	if !strings.Contains(logs, `"msg":"notification.created"`) {
		t.Fatal("missing notification creation log")
	}
	checkReminderPrivacy(t, logs, append(forbidden, cardName, endingTutorAccountName)...)
}

func TestSharedCrossingNotifiesBothPartiesWithoutFinancialDetails(t *testing.T) {
	t.Parallel()
	h := newReminderHarness(t, core.Settings{FinanceStudentLowBalanceEmails: true})
	p := h.reminderParties(t)
	start := len(h.logs.String())
	h.crossing(t, p, false, "first")

	h.tick(t)

	h.checkReminderRow(t, p, "low_balance")
	checkReminderMessage(t, h.reminderMail(t, tutorEmail, 1)[0], "Low balance", cardName, "/students/"+p.card.ID+"?tab=finance", endingTutorAccountName)
	checkReminderMessage(t, h.reminderMail(t, studentEmail, 1)[0], "Low balance", endingTutorAccountName, "/tutors/"+p.tutor.String()+"/payments", cardName)
	h.checkReminderLogs(t, start)
}

func TestSecondCrossingOnSameUTCDayAddsNoReminder(t *testing.T) {
	t.Parallel()
	h := newReminderHarness(t, core.Settings{FinanceStudentLowBalanceEmails: true})
	p := h.reminderParties(t)
	h.crossing(t, p, false, "first")
	h.tick(t)
	h.at(t, h.now(t).Add(time.Minute))
	h.crossing(t, p, false, "second")

	h.tick(t)

	h.checkReminderRow(t, p, "low_balance")
	h.reminderMail(t, tutorEmail, 1)
	h.reminderMail(t, studentEmail, 1)
}

func TestInvitedCardCrossingOnlyEmailsTutor(t *testing.T) {
	t.Parallel()
	h := newReminderHarness(t, core.Settings{FinanceStudentLowBalanceEmails: true})
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	card := h.newCard(t, token, cardName, studentEmail)
	h.reportPrice(t, token, "students/"+card.ID+"/settings", financeSettingsBody)
	h.drainSetupEmails(t)
	destination := moneyDestination("", "", "")
	payment := manualMoney(card.ID, "payments", destination).post(t, h, token, "payment")
	manualMoney(card.ID, "corrections", moneyDestination("", "", payment.LedgerID)).post(t, h, token, "debit")

	h.tick(t)

	h.reminderMail(t, studentEmail, 0)
	if !strings.Contains(h.reminderMail(t, tutorEmail, 1)[0].Text, cardName) {
		t.Fatal("missing invited card name")
	}
}

func TestStudentLowBalanceAvailability(t *testing.T) {
	t.Parallel()
	for _, enabled := range []bool{false, true} {
		t.Run(fmt.Sprintf("enabled=%t", enabled), func(t *testing.T) {
			t.Parallel()
			h := newReminderHarness(t, core.Settings{FinanceStudentLowBalanceEmails: enabled})
			_, token := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 1, studentEmail)

			result := h.preferences(t, token)

			if !slices.Contains(listed(t, result), "low_balance:on") || decodeInto[schemas.EmailPreferencesView](t, result).StudentLowBalanceAvailable != enabled {
				t.Fatal("student preference missing or wrong availability")
			}
		})
	}
}

func (h *authHarness) studentReminderCount(t *testing.T, p endingParties, reason domain.OutboxDoneReason) int64 {
	t.Helper()
	key := "finance.low_balance:" + p.student.String() + ":" + p.card.ID + ":" + h.now(t).UTC().Format(time.DateOnly)
	if reason == "" {
		return h.countRows(t, "SELECT count(*) FROM outbox WHERE idempotency_key=$1", key)
	}
	var count int64
	if err := h.database.Pool.QueryRow(t.Context(), "SELECT count(*) FROM outbox WHERE idempotency_key=$1 AND done_reason=$2", key, string(reason)).Scan(&count); err != nil {
		t.Fatal(err)
	}
	return count
}

func TestStudentReminderRequiresSharedDebtAndEnabledDelivery(t *testing.T) {
	t.Parallel()
	for _, test := range []struct {
		name     string
		settings core.Settings
		private  bool
	}{
		{name: "shared ledger with default settings"},
		{name: "private debt with student emails enabled", settings: core.Settings{FinanceStudentLowBalanceEmails: true}, private: true},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()
			h := newReminderHarness(t, test.settings)
			p := h.reminderParties(t)
			h.crossing(t, p, test.private, "first")

			h.tick(t)

			h.checkNoStudentReminder(t, p)
			if h.studentReminderCount(t, p, "") != 0 || h.reminderMail(t, tutorEmail, 1)[0].Subject != "Low balance" {
				t.Fatal("wrong audience for balance reminder")
			}
		})
	}
}

func (h *authHarness) reminderWorker(t *testing.T, settings core.Settings) *worker.Worker {
	t.Helper()
	emails, err := notifications.NewFinanceEmails(h.store, h.links, publicOrigin, settings.FinanceStudentLowBalanceEmails)
	if err != nil {
		t.Fatal(err)
	}
	notifier, err := notifications.New(h.mailer, publicOrigin, emails.Builders(), notifications.Dispatch{Store: h.store, Keys: h.keys, Logger: h.logger})
	if err != nil {
		t.Fatal(err)
	}
	lanes := []worker.Lane{{Name: domain.LaneEmail, Concurrency: 1, Perform: notifier.Deliver}}
	return worker.New(h.logger, h.clock, outbox.New(h.store, h.random, h.logger), lanes, nil, worker.DefaultTiming())
}

func TestStudentReminderRechecksDeliveryFlagAtDispatch(t *testing.T) {
	t.Parallel()
	h := newReminderHarness(t, core.Settings{FinanceStudentLowBalanceEmails: true})
	p := h.reminderParties(t)
	h.crossing(t, p, false, "first")
	second := h.reminderWorker(t, core.Settings{})

	err := second.Tick(t.Context(), h.now(t))

	if err != nil {
		t.Fatal(err)
	}
	h.checkNoStudentReminder(t, p)
	h.reminderMail(t, tutorEmail, 1)
	if h.studentReminderCount(t, p, domain.DoneObsolete) != 1 {
		t.Fatal("missing queued student reminder")
	}
}

func TestEndedStudentGetsOnlyEndingNoticeForPendingCrossing(t *testing.T) {
	t.Parallel()
	h := newReminderHarness(t, core.Settings{FinanceStudentLowBalanceEmails: true})
	p := h.reminderParties(t)
	h.crossing(t, p, false, "first")
	h.ended(t, p.tutorToken, p.card.ID)

	h.tick(t)

	if h.studentReminderCount(t, p, domain.DoneObsolete) != 1 || h.reminderMail(t, studentEmail, 1)[0].Subject != endedToStudentSubject {
		t.Fatal("student reminder survived relationship ending")
	}
}

func TestFineAfterEndingDoesNotQueueStudentReminder(t *testing.T) {
	t.Parallel()
	h := newReminderHarness(t, core.Settings{FinanceStudentLowBalanceEmails: true})
	p := h.activeStudentInAGroup(t)
	h.reportPrice(t, p.tutorToken, "students/"+p.card.ID+"/settings", financeSettingsBody)
	h.sharedReceiptPayment(t, p)
	lesson := h.scheduled(t, p.tutorToken, oneOffFor(p.card.ID, "2030-03-12", "18:00")).Lessons[0]
	h.cancelledThis(t, p.tutorToken, lesson)
	h.ended(t, p.tutorToken, p.card.ID)
	h.drainSetupEmails(t)
	fine := manualFine(lesson.ID, p.card.ID).post(t, h, p.tutorToken, "fine")

	h.tick(t)

	h.checkNoStudentReminder(t, p)
	if fine.LedgerID != h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared) || h.studentReminderCount(t, p, "") != 0 || h.reminderMail(t, tutorEmail, 1)[0].Subject != "Low balance" {
		t.Fatal("wrong audience after ending")
	}
}

func TestRecoveredBalanceSuppressesBothEmails(t *testing.T) {
	t.Parallel()
	h := newReminderHarness(t, core.Settings{FinanceStudentLowBalanceEmails: true})
	p := h.reminderParties(t)
	h.crossing(t, p, false, "first")
	h.sharedReceiptPayment(t, p)

	h.tick(t)

	h.reminderMail(t, tutorEmail, 0)
	h.checkNoStudentReminder(t, p)
	h.checkReminderRow(t, p, "low_balance")
}

func TestPaymentMarkReminderOmitsReceiptAndNote(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.reminderParties(t)
	start := len(h.logs.String())
	mark := h.markWithReceipt(t, p, "mark")

	h.tick(t)

	h.checkReminderRow(t, p, "payment_marked")
	h.checkNoStudentReminder(t, p)
	checkReminderMessage(t, h.reminderMail(t, tutorEmail, 1)[0], "Payment marked", cardName, "/students/"+p.card.ID+"?tab=finance", endingTutorAccountName, mark.Receipt.AttachmentID, mark.Receipt.Address)
	h.checkReminderLogs(t, start, mark.Receipt.Address)
}

func TestRecordedPaymentsAndDecidedMarksSendNoEmail(t *testing.T) {
	t.Parallel()
	for _, action := range []string{"record", "confirm", "reject"} {
		t.Run(action, func(t *testing.T) {
			t.Parallel()
			h := newReminderHarness(t, core.Settings{FinanceStudentLowBalanceEmails: true})
			p := h.reminderParties(t)
			if action == "record" {
				h.sharedReceiptPayment(t, p)
			} else {
				mark := h.pendingPaymentMark(t, p, "mark")
				h.mustAnswer(t, paymentMarkDecision(mark.ID, action).send(t, h, p.tutorToken, action), http.StatusOK)
			}

			h.tick(t)

			h.checkNoStudentReminder(t, p)
			h.reminderMail(t, tutorEmail, 0)
		})
	}
}

func TestDisabledLowBalanceEmailsKeepRecentUpdate(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.reminderParties(t)
	h.crossing(t, p, false, "first")
	h.mustAnswer(t, h.savePreferences(t, p.tutorToken, `{"groups":[{"group":"low_balance","enabled":false}]}`), http.StatusOK)

	h.tick(t)

	h.reminderMail(t, tutorEmail, 0)
	h.checkReminderRow(t, p, "low_balance")
}

func TestFinanceDailyCapsAreIndependentAndPreserveUpdates(t *testing.T) {
	t.Parallel()
	for _, test := range []struct {
		purpose   domain.RateLimitPurpose
		group     domain.EmailGroup
		delivered string
	}{
		{domain.PurposeLowBalanceEmails, domain.EmailGroupLowBalance, "Payment marked"},
		{domain.PurposePaymentMarkEmails, domain.EmailGroupPaymentMarks, "Low balance"},
	} {
		t.Run(string(test.group), func(t *testing.T) {
			t.Parallel()
			h := newFlowHarness(t)
			p := h.reminderParties(t)
			window, _ := domain.FixedWindow(h.now(t), domain.LessonEmailWindow)
			subject := h.keys.ThrottleSubject(string(test.purpose), p.tutor.String())
			if _, err := h.database.Pool.Exec(t.Context(), "INSERT INTO rate_limit_counters (purpose, subject, window_start, count) VALUES ($1,$2,$3,10)", string(test.purpose), subject, window); err != nil {
				t.Fatal(err)
			}
			h.crossing(t, p, false, "first")
			h.pendingPaymentMark(t, p, "mark")

			h.tick(t)

			h.checkReminderRow(t, p, "low_balance")
			h.checkReminderRow(t, p, "payment_marked")
			if h.reminderMail(t, tutorEmail, 1)[0].Subject != test.delivered {
				t.Fatal("cap suppressed wrong email")
			}
			for line := range strings.SplitSeq(h.logs.String(), "\n") {
				if strings.Contains(line, `"level":"DEBUG"`) && strings.Contains(line, `"msg":"email.dropped"`) &&
					strings.Contains(line, `"reason":"daily_cap"`) && strings.Contains(line, `"group":"`+string(test.group)+`"`) {
					return
				}
			}
			t.Fatal("missing daily cap debug log")
		})
	}
}

func TestDelayedCrossingsReserveOneDeliveryPerCardAndUTCDay(t *testing.T) {
	t.Parallel()
	h := newReminderHarness(t, core.Settings{FinanceStudentLowBalanceEmails: true})
	midnight := authStart.Truncate(24 * time.Hour).Add(24 * time.Hour)
	h.at(t, midnight.Add(-2*time.Minute))
	p := h.reminderParties(t)
	h.at(t, midnight.Add(-time.Minute))
	h.crossing(t, p, false, "first")
	h.at(t, midnight.Add(time.Minute))
	h.crossing(t, p, false, "second")

	h.tick(t)

	if h.notificationEventRows(t, p.tutor, domain.NotificationLowBalance) != 2 {
		t.Fatal("missing event from a different UTC date")
	}
	for _, address := range []string{tutorEmail, studentEmail} {
		var count int
		for _, msg := range h.mailTo(t, address) {
			if msg.Subject == "Low balance" {
				count++
			}
		}
		if count != 1 {
			t.Fatalf("got %d low balance messages, want one", count)
		}
	}
}

func TestFailedBalanceSendReleasesBothReservations(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.reminderParties(t)
	h.crossing(t, p, false, "first")
	h.mailer.Pause()
	ticked := h.tickInBackground(t)
	if err := h.mailer.AwaitHeld(t.Context(), 1); err != nil {
		h.mailer.Unpause()
		t.Fatal(err)
	}
	failed := h.mailer.Fail(tutorEmail, errSendRefused)
	h.mailer.ReleaseAll()
	awaitTick(t, ticked)
	h.mailer.Unpause()
	if !failed {
		t.Fatal("expected a failed tutor reminder")
	}

	h.tickAt(t, h.now(t).Add(time.Minute))

	if h.reminderMail(t, tutorEmail, 1)[0].Subject != "Low balance" {
		t.Fatal("missing retry")
	}
	if h.countRows(t, "SELECT count(*) FROM rate_limit_counters WHERE purpose=$1 AND count=1", string(domain.PurposeLowBalanceEmails)) != 2 {
		t.Fatal("expected one reservation per limit after retry")
	}
}
