package api_test

import (
	"context"
	"io"
	"net/http"
	"testing"
	"time"

	"ovc/backend/internal/admin"
	"ovc/backend/internal/domain"
)

func (h *authHarness) mailCommand(args ...string) int {
	command := admin.Command{Service: h.operators(), Logger: h.logger, Operator: admin.Operator{UID: "42", Name: "test"}, Stdout: io.Discard, Stderr: io.Discard}
	return command.Run(context.Background(), args)
}

func TestEmailHoldCommandAudit(t *testing.T) {
	t.Parallel()
	for _, reason := range []string{"hard-bounce", "complaint"} {
		t.Run(reason, func(t *testing.T) {
			h := newAuthHarness(t)
			tutor, _ := h.remindedPair(t)

			first := h.mailCommand("mail", reason, tutor.String())
			repeat := h.mailCommand("mail", reason, tutor.String())

			if first != admin.ExitOK || repeat != admin.ExitOK {
				t.Fatal("hold failed", first, repeat)
			}
			if h.countLogs(`"msg":"admin.command"`, `"subcommand":"mail `+reason+`"`, `"outcome":"ok"`) != 2 || h.countLogs(tutorEmail) != 0 {
				t.Fatal("incorrect command audit")
			}
		})
	}
}

func TestEmailHoldInvalidCommand(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		reason, id string
		want       int
	}{
		{"transient", domain.UserID{99}.String(), admin.ExitUsage},
		{"complaint", "invalid", admin.ExitUsage},
		{"complaint", domain.UserID{99}.String(), admin.ExitRefused},
	} {
		t.Run(tc.reason+"-"+tc.id, func(t *testing.T) {
			h := newAuthHarness(t)

			status := h.mailCommand("mail", tc.reason, tc.id)

			if status != tc.want {
				t.Fatalf("exit %d, want %d", status, tc.want)
			}
		})
	}
}

func TestEmailHoldAtDispatch(t *testing.T) {
	t.Parallel()
	for _, reason := range []string{"hard-bounce", "complaint"} {
		t.Run(reason, func(t *testing.T) {
			h := newAuthHarness(t)
			tutor, token := h.remindedPair(t)
			if h.mailCommand("mail", reason, tutor.String()) != admin.ExitOK {
				t.Fatal("hold failed")
			}
			if h.savePreferences(t, token, `{"groups":[{"group":"unknown","enabled":true}]}`).status != http.StatusUnprocessableEntity {
				t.Fatal("invalid preference accepted")
			}

			h.tickAt(t, hourBeforeFirst)

			if len(h.remindersFor(t, tutorEmail, domain.EventLessonReminder1h)) != 0 || len(h.remindersFor(t, "member-10@example.org", domain.EventLessonReminder1h)) != 1 {
				t.Fatal("unexpected recipients")
			}
		})
	}
}

func TestEmailHoldClearedBySavingPreferences(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	tutor, token := h.remindedPair(t)
	if h.mailCommand("mail", "complaint", tutor.String()) != admin.ExitOK {
		t.Fatal("hold failed")
	}
	if h.savePreferences(t, token, `{"groups":[{"group":"lesson_reminders","enabled":true}]}`).status != http.StatusOK {
		t.Fatal("save failed")
	}

	h.tickAt(t, hourBeforeFirst)

	if len(h.remindersFor(t, tutorEmail, domain.EventLessonReminder1h)) != 1 {
		t.Fatal("saving did not resume delivery")
	}
}

func TestEmailHoldDoesNotBlockPasswordReset(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	tutor, _ := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	if h.mailCommand("mail", "hard-bounce", tutor.String()) != admin.ExitOK {
		t.Fatal("hold failed")
	}

	h.forgot(t, tutorEmail)
	h.tick(t)

	if len(h.mailTo(t, tutorEmail)) != 1 {
		t.Fatal("reset not sent")
	}
}

func TestEmailHoldStopsRetry(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	tutor, _ := h.remindedPair(t)
	h.at(t, hourBeforeFirst)
	h.mailer.Pause()

	ticked := h.tickInBackground(t)
	ctx, cancel := context.WithTimeout(context.Background(), pauseDeadline)
	defer cancel()
	if err := h.mailer.AwaitHeld(ctx, 2); err != nil {
		h.mailer.Unpause()
		h.mailer.ReleaseAll()
		awaitTick(t, ticked)
		t.Fatal(err)
	}
	failed := h.mailer.Fail(tutorEmail, errSendRefused)
	h.mailer.ReleaseAll()
	awaitTick(t, ticked)
	h.mailer.Unpause()

	if !failed || h.mailCommand("mail", "complaint", tutor.String()) != admin.ExitOK {
		t.Fatal("could not prepare retry")
	}

	h.tickAt(t, hourBeforeFirst.Add(time.Minute))

	if len(h.remindersFor(t, tutorEmail, domain.EventLessonReminder1h)) != 0 || h.countLogs(`"msg":"email.dropped"`, `"reason":"preference"`) == 0 {
		t.Fatal("held retry not dropped")
	}
}

func TestEmailHoldSurvivesUnsubscribe(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	tutor, _ := h.remindedPair(t)

	h.tickAt(t, hourBeforeFirst)
	link := headerToken(t, h.remindersFor(t, tutorEmail, domain.EventLessonReminder1h)[0])
	if h.mailCommand("mail", "complaint", tutor.String()) != admin.ExitOK {
		t.Fatal("hold failed")
	}

	result := h.unsubscribe(t, link, formType, oneClickForm)

	if result.status != http.StatusNoContent {
		t.Fatal("unsubscribe failed")
	}
	if held, err := h.store.Repositories().Preferences.Held(context.Background(), tutor); err != nil || !held {
		t.Fatal("unsubscribe cleared hold", err)
	}
}

func TestEmailHoldSurvivesEmptySave(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	tutor, token := h.remindedPair(t)
	if h.mailCommand("mail", "complaint", tutor.String()) != admin.ExitOK {
		t.Fatal("hold failed")
	}

	saved := h.savePreferences(t, token, `{"groups":[]}`)

	if saved.status != http.StatusOK {
		t.Fatal(saved.status)
	}
	if held, err := h.store.Repositories().Preferences.Held(context.Background(), tutor); err != nil || !held {
		t.Fatal("empty save cleared hold", err)
	}
}

func TestEmailHoldRefusesDeletedAccount(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	if h.deleteMe(t, token, accountPassword).status != http.StatusNoContent {
		t.Fatal("delete failed")
	}

	status := h.mailCommand("mail", "complaint", tutor.String())

	if status != admin.ExitRefused {
		t.Fatal("accepted deleted account")
	}
}
