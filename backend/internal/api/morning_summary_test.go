package api_test

import (
	"context"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/adapters/mail"
	"ovc/backend/internal/domain"
)

var moscowMorning = time.Date(2030, time.March, 11, 5, 0, 0, 0, time.UTC)

func (h *authHarness) enableSummary(t *testing.T, token string) {
	t.Helper()
	h.mustAnswer(t, h.savePreferences(t, token, `{"groups":[{"group":"morning_summary","enabled":true}]}`), http.StatusOK)
}

func (h *authHarness) summaryTutor(t *testing.T, id byte, email, zone string) domain.UserID {
	t.Helper()
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, id, email)
	card := h.newCard(t, token, cardName, "")
	h.reportPrice(t, token, "students/"+card.ID+"/settings", financeSettingsBody)
	h.enableSummary(t, token)
	h.setTimezone(t, tutor, zone)
	return tutor
}

func (h *authHarness) checkSummaryMarker(t *testing.T, tutor domain.UserID, date string, at time.Time) {
	t.Helper()
	var gotDate string
	var marked time.Time
	err := h.database.Pool.QueryRow(t.Context(), "SELECT last_local_date::text, last_marked_at FROM morning_summaries WHERE tutor_id=$1::uuid", tutor.String()).Scan(&gotDate, &marked)
	if err != nil {
		t.Fatal(err)
	}
	if gotDate != date || !marked.Equal(at) {
		t.Fatalf("marker %s at %v, want %s at %v", gotDate, marked, date, at)
	}
}

func (h *authHarness) checkNoSummaryMarker(t *testing.T, tutor domain.UserID) {
	t.Helper()
	if h.countRows(t, "SELECT count(*) FROM morning_summaries WHERE tutor_id=$1::uuid", tutor.String()) != 0 {
		t.Fatal("unexpected morning summary marker")
	}
}

func TestMorningSummaryUsesLocalLessonsAndBalancesDespiteOtherEmailCaps(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.reminderParties(t)
	h.crossing(t, p, false, "summary")
	discarded := h.newCard(t, p.tutorToken, "Former pupil", "")
	h.reportPrice(t, p.tutorToken, "students/"+discarded.ID+"/settings", financeSettingsBody)
	h.mustAnswer(t, h.cardCall(t, p.tutorToken, http.MethodDelete, discarded.ID, "", ""), http.StatusNoContent)
	prepaid := h.newCard(t, p.tutorToken, "Prepaid pupil", "")
	h.reportPrice(t, p.tutorToken, "students/"+prepaid.ID+"/settings", financeSettingsBody)
	manualMoney(prepaid.ID, "payments", moneyDestination("", "", "")).post(t, h, p.tutorToken, "prepaid")
	h.lessonAt(t, p.tutorToken, p.card.ID, firstLessonDate, "18:00")
	h.lessonAt(t, p.tutorToken, p.card.ID, firstLessonDate, "11:00")
	h.lessonAt(t, p.tutorToken, p.card.ID, "2030-03-12", "01:00")
	h.drainSetupEmails(t)
	h.enableSummary(t, p.tutorToken)
	h.tickAt(t, moscowMorning.Add(-5*time.Minute))
	window, _ := domain.FixedWindow(moscowMorning, domain.LessonEmailWindow)
	for _, purpose := range []domain.RateLimitPurpose{domain.PurposeLessonEmails, domain.PurposeLowBalanceEmails, domain.PurposePaymentMarkEmails} {
		subject := h.keys.ThrottleSubject(string(purpose), p.tutor.String())
		if _, err := h.database.Pool.Exec(t.Context(), "INSERT INTO rate_limit_counters (purpose, subject, window_start, count) VALUES ($1,$2,$3,10)", string(purpose), subject, window); err != nil {
			t.Fatal(err)
		}
	}
	start := len(h.logs.String())

	h.tickAt(t, moscowMorning)

	h.checkSummaryMarker(t, p.tutor, firstLessonDate, moscowMorning)
	key := "finance.morning_summary:" + p.tutor.String() + ":" + firstLessonDate
	if h.countRows(t, "SELECT count(*) FROM outbox WHERE idempotency_key=$1 AND done_reason='sent'", key) != 1 {
		t.Fatal("missing daily outbox key")
	}
	if h.countRows(t, "SELECT count(*) FROM outbox WHERE idempotency_key=$1 AND payload - 'recipient' - 'zone' - 'date' = '{}'::jsonb AND payload ?& ARRAY['recipient','zone','date']", key) != 1 {
		t.Fatal("summary payload must contain only recipient and window identifiers")
	}
	messages := slices.DeleteFunc(h.mailTo(t, tutorEmail), func(m mail.SinkMessage) bool { return m.Subject != "Morning summary" })
	message := onlyMessage(t, messages, "Morning summary")
	checkReminderMessage(t, message, "Morning summary", "11:00", "/today", cardName, lessonTitle, "Former pupil", "Prepaid pupil", "01:00")
	headerToken(t, message)
	for _, part := range []string{"Lessons today: 2", "Start times: 11:00, 18:00", "Students below the balance threshold: 1"} {
		if !strings.Contains(message.Text, part) {
			t.Fatalf("missing %q", part)
		}
	}
	logs := h.logs.String()[start:]
	if !strings.Contains(logs, string(domain.JobFinanceMorningSummary)) {
		t.Fatal("missing summary log")
	}
	checkReminderPrivacy(t, logs, cardName, endingTutorAccountName, lessonTitle, "Former pupil", "Prepaid pupil")
}

func TestMorningSummarySkipsInvalidZoneOnDaylightSavingChange(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	east := h.summaryTutor(t, 1, tutorEmail, "America/New_York")
	invalid := h.summaryTutor(t, 2, "invalid@example.org", "Nowhere/Unknown")
	south := h.summaryTutor(t, 3, "south@example.org", "America/Sao_Paulo")
	morning := authStart.Add(3 * time.Hour)
	h.tickAt(t, morning)

	h.tickAt(t, morning.Add(5*time.Minute))

	h.checkSummaryMarker(t, east, "2030-03-10", morning)
	h.checkSummaryMarker(t, south, "2030-03-10", morning)
	h.checkNoSummaryMarker(t, invalid)
	onlyMessage(t, h.mailTo(t, tutorEmail), "Morning summary")
	onlyMessage(t, h.mailTo(t, "south@example.org"), "Morning summary")
	if len(h.mailTo(t, "invalid@example.org")) != 0 || h.countLogs(`"msg":"job.run"`, string(domain.JobFinanceMorningSummary), `"invalid_zone_count":1`) != 2 {
		t.Fatal("invalid zone was not isolated and counted")
	}
}

func TestMorningSummaryDefaultsOffForSeededTutor(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	h.lessonAt(t, token, h.linkedCard(t, tutor, 10, domain.RelationshipActive), firstLessonDate, firstLessonLocal)
	settings := h.preferences(t, token)

	h.tickAt(t, moscowMorning)

	if !slices.Contains(listed(t, settings), "morning_summary:off") || h.countRows(t, "SELECT count(*) FROM email_preferences WHERE user_id=$1::uuid AND email_group='morning_summary'", tutor.String()) != 0 {
		t.Fatal("summary must default off without a stored preference")
	}
	h.checkNoSummaryMarker(t, tutor)
	if h.countRows(t, "SELECT count(*) FROM outbox WHERE kind=$1", string(domain.EventMorningSummary)) != 0 {
		t.Fatal("summary queued without consent")
	}
}

func TestMorningSummaryMarksEmptyOrMissedDayWithoutMail(t *testing.T) {
	t.Parallel()
	for _, test := range []struct {
		name  string
		delay time.Duration
	}{
		{"empty", 0}, {"cutoff", 3 * time.Hour}, {"downtime", 6 * time.Hour},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()
			h := newFlowHarness(t)
			tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
			h.enableSummary(t, token)
			if test.delay != 0 {
				h.lessonAt(t, token, h.linkedCard(t, tutor, 10, domain.RelationshipActive), firstLessonDate, firstLessonLocal)
			}
			now := moscowMorning.Add(test.delay)
			h.at(t, now)

			h.tick(t)

			h.checkSummaryMarker(t, tutor, firstLessonDate, now)
			if h.countRows(t, "SELECT count(*) FROM outbox WHERE kind=$1", string(domain.EventMorningSummary)) != 0 {
				t.Fatal("unexpected summary")
			}
			if test.delay != 0 && h.countLogs(`"msg":"job.run"`, string(domain.JobFinanceMorningSummary), `"missed_count":1`) != 1 {
				t.Fatal("missing missed window count")
			}
		})
	}
}

func TestMorningSummaryWaitsForBothANewLocalDateAndMoreThanTwelveHours(t *testing.T) {
	t.Parallel()
	for _, test := range []struct {
		name, from, to string
		first          time.Time
		elapsed        time.Duration
		repeat         bool
	}{
		{"west same date", "Europe/Moscow", "Pacific/Honolulu", moscowMorning, 13 * time.Hour, false},
		{"exactly twelve hours", "UTC", "Pacific/Fiji", authStart, 12 * time.Hour, false},
		{"nine hours east after late send", "UTC", "Asia/Tokyo", authStart.Add(119 * time.Minute), 12*time.Hour + time.Minute, true},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()
			h := newFlowHarness(t)
			tutor := h.summaryTutor(t, 1, tutorEmail, test.from)
			h.tickAt(t, test.first)
			h.setTimezone(t, tutor, test.to)
			next := test.first.Add(test.elapsed)

			h.tickAt(t, next)

			messages := h.mailTo(t, tutorEmail)
			if test.repeat {
				h.checkSummaryMarker(t, tutor, firstLessonDate, next)
				if !slices.Equal(subjects(messages), []string{"Morning summary", "Morning summary"}) || !messages[0].SentAt.Equal(test.first) || !messages[1].SentAt.Equal(next) {
					t.Fatal("expected a summary in each local window")
				}
			} else {
				h.checkSummaryMarker(t, tutor, test.first.Format(time.DateOnly), test.first)
				if !onlyMessage(t, messages, "Morning summary").SentAt.Equal(test.first) {
					t.Fatal("summary was not sent at the first tick")
				}
			}
		})
	}
}

func (h *authHarness) failSummaryAttempt(t *testing.T) {
	t.Helper()
	h.at(t, moscowMorning)
	h.mailer.Pause()
	defer h.mailer.Unpause()
	defer h.mailer.ReleaseAll()
	done := h.tickInBackground(t)
	ctx, cancel := context.WithTimeout(t.Context(), pauseDeadline)
	defer cancel()
	if err := h.mailer.AwaitHeld(ctx, 1); err != nil {
		t.Fatal(err)
	}
	if !h.mailer.Fail(tutorEmail, errSendRefused) {
		t.Fatal("expected a held tutor send")
	}
	awaitTick(t, done)
}

func TestMorningSummaryRetryDropsStaleMail(t *testing.T) {
	t.Parallel()
	for _, reason := range []string{"window closed", "zone changed", "deleted", "next day"} {
		t.Run(reason, func(t *testing.T) {
			t.Parallel()
			h := newFlowHarness(t)
			tutor := h.summaryTutor(t, 1, tutorEmail, "Europe/Moscow")
			h.failSummaryAttempt(t)
			retry := moscowMorning.Add(5 * time.Minute)
			switch reason {
			case "next day":
				retry = moscowMorning.Add(24 * time.Hour)
			case "window closed":
				retry = moscowMorning.Add(3 * time.Hour)
			case "zone changed":
				h.setTimezone(t, tutor, "Asia/Dubai")
			case "deleted":
				h.exec2(t, "UPDATE users SET state='deleted',deleted_at=$2::timestamptz WHERE id=$1::uuid", tutor.String(), rfc3339(moscowMorning))
			}

			h.tickAt(t, retry)

			if h.outboxOf(t, domain.EventMorningSummary, "done:obsolete") != 1 {
				t.Fatal("stale summary was not dropped")
			}
			messages := h.mailTo(t, tutorEmail)
			if reason == "next day" {
				h.checkSummaryMarker(t, tutor, "2030-03-12", retry)
				onlyMessage(t, messages, "Morning summary")
			} else if len(messages) != 0 {
				t.Fatal("unexpected delivery after retry")
			}
		})
	}
}

func TestMorningSummaryRetrySkipsCancelledLastLesson(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	h.enableSummary(t, token)
	card := h.linkedCard(t, tutor, 10, domain.RelationshipActive)
	lesson := h.scheduled(t, token, oneOffFor(card, firstLessonDate, "18:00")).Lessons[0]
	h.failSummaryAttempt(t)
	h.cancelledThis(t, h.relogin(t, tutorEmail), lesson)

	h.tickAt(t, moscowMorning.Add(5*time.Minute))

	if h.outboxOf(t, domain.EventMorningSummary, "done:obsolete") != 1 {
		t.Fatal("empty retry was not dropped")
	}
	for _, msg := range h.mailTo(t, tutorEmail) {
		if msg.Subject == "Morning summary" {
			t.Fatal("empty summary was delivered")
		}
	}
}

func TestMorningSummaryUsesLocalDateAcrossAMissingMidnight(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.at(t, time.Date(2030, time.September, 5, 12, 0, 0, 0, time.UTC))
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	h.setTimezone(t, tutor, "America/Santiago")
	token = h.relogin(t, tutorEmail)
	h.enableSummary(t, token)
	card := h.linkedCard(t, tutor, 10, domain.RelationshipActive)
	h.lessonAt(t, token, card, "2030-09-07", "23:15")
	h.lessonAt(t, token, card, "2030-09-08", "23:30")
	h.lessonAt(t, token, card, "2030-09-09", "00:45")

	h.tickAt(t, time.Date(2030, time.September, 8, 11, 0, 0, 0, time.UTC))

	messages := slices.DeleteFunc(h.mailTo(t, tutorEmail), func(m mail.SinkMessage) bool { return m.Subject != "Morning summary" })
	message := onlyMessage(t, messages, "Morning summary")
	if !strings.Contains(message.Text, "Lessons today: 1") || !strings.Contains(message.Text, "Start times: 23:30") {
		t.Fatal("wrong lesson selected across missing midnight")
	}
}
