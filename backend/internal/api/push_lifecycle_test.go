package api_test

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/accounts"
)

func TestPushSubscriptionLifecycle(t *testing.T) {
	t.Parallel()
	for _, path := range []struct {
		name string
		act  func(*testing.T, *authHarness, response)
	}{
		{"sign out everywhere", func(t *testing.T, h *authHarness, signedIn response) {
			token := accessToken(t, signedIn)
			h.mustAnswer(t, h.send(t, http.MethodPost, "/api/v1/auth/logout-all", "", authorised(token)), http.StatusNoContent)
		}},
		{"refresh reuse", func(t *testing.T, h *authHarness, signedIn response) {
			old := refreshValue(t, signedIn)
			h.mustAnswer(t, h.refresh(t, old), http.StatusOK)
			h.mustAnswer(t, h.refresh(t, old), http.StatusUnauthorized)
		}},
		{"password reset", func(t *testing.T, h *authHarness, _ response) {
			recovery := h.resetToken(t, tutorEmail)
			h.mustAnswer(t, h.reset(t, recovery), http.StatusOK)
		}},
		{"password change in another session", func(t *testing.T, h *authHarness, _ response) {
			token := accessToken(t, h.login(t, tutorEmail, accountPassword))
			input := fmt.Sprintf(`{"current_password":%q,"new_password":"new synthetic pass phrase"}`, accountPassword)
			h.mustAnswer(t, h.postJSON(t, "/api/v1/auth/password/change", input, authorised(token)), http.StatusNoContent)
		}},
		{"account deletion", func(t *testing.T, h *authHarness, signedIn response) {
			h.mustAnswer(t, h.deleteMe(t, accessToken(t, signedIn), accountPassword), http.StatusNoContent)
		}},
		{"account blocking", func(t *testing.T, h *authHarness, _ response) {
			user := h.userID(t, tutorEmail)
			blocked, err := h.operators().Block(context.Background(), tutorEmail)
			if err != nil || blocked != user {
				t.Fatalf("operator could not block the account: %v", err)
			}
		}},
		{"deleted account purge", func(t *testing.T, h *authHarness, signedIn response) {
			row := pushBindingForTest(t, h, h.userID(t, tutorEmail))
			h.mustAnswer(t, h.deleteMe(t, accessToken(t, signedIn), accountPassword), http.StatusNoContent)
			if err := h.store.Repositories().Push.Create(context.Background(), repositories.NewPushSubscription(row)); err != nil {
				t.Fatal(err)
			}
			purged, err := h.purger.PurgeDeleted(context.Background(), authStart.Add(domain.DeletedAccountRetention+time.Hour))
			if err != nil || purged != 1 {
				t.Fatalf("deleted account purge: %d %v", purged, err)
			}
		}},
		{"unconfirmed account cleanup", func(t *testing.T, h *authHarness, _ response) {
			markPushAccountUnconfirmed(t, h)
			purged, err := h.purger.CleanupUnverified(context.Background(), authStart.Add(8*24*time.Hour))
			if err != nil || purged != 1 {
				t.Fatalf("unconfirmed account cleanup: %d %v", purged, err)
			}
		}},
		{"same-browser email confirmation", func(t *testing.T, h *authHarness, _ response) {
			markPushAccountUnconfirmed(t, h)
			otherSession := accessToken(t, h.login(t, tutorEmail, accountPassword))
			h.resend(t, tutorEmail)
			h.tick(t)
			token := latestToken(t, h.mailTo(t, tutorEmail), confirmSubject)
			answer := h.verify(t, fmt.Sprintf(`{"token":%q}`, token), otherSession)
			h.mustAnswer(t, answer, http.StatusOK)
		}},
		{"mailbox reclaim", func(t *testing.T, h *authHarness, _ response) {
			markPushAccountUnconfirmed(t, h)
			h.resend(t, tutorEmail)
			h.mustAnswer(t, h.confirmFromAnotherBrowser(t, tutorEmail, ""), http.StatusOK)
		}},
		{"expired session cleanup", func(t *testing.T, h *authHarness, signedIn response) {
			h.advance(t, 32*24*time.Hour)
			token := accessToken(t, signedIn)
			h.mustAnswer(t, h.send(t, http.MethodGet, pushPath, "", authorised(token)), http.StatusUnauthorized)
			deleted, err := accounts.CleanupSessions(h.store)(context.Background(), authStart.Add(32*24*time.Hour))
			if err != nil || deleted != 1 {
				t.Fatalf("expired session cleanup: %d %v", deleted, err)
			}
		}},
	} {
		t.Run(path.name, func(t *testing.T) {
			t.Parallel()
			h := newPushHarness(t)
			user := h.seedUser(t, 1, tutorEmail, accountPassword, currentHash)
			signedIn := h.login(t, tutorEmail, accountPassword)
			input, _, _ := pushRegistration(t, "https://fcm.googleapis.com/send/lifecycle-device")
			h.mustAnswer(t, h.send(t, http.MethodPut, pushPath, input, jsonCall(accessToken(t, signedIn))), http.StatusNoContent)

			path.act(t, h, signedIn)
			count, err := h.store.Repositories().Push.Count(context.Background(), user)

			if err != nil || count != 0 {
				t.Fatalf("subscription survived the lifecycle transition: %d %v", count, err)
			}
		})
	}
}

func markPushAccountUnconfirmed(t *testing.T, h *authHarness) {
	t.Helper()
	user := h.userID(t, tutorEmail)
	_, err := h.database.Pool.Exec(context.Background(),
		"UPDATE users SET state = 'unverified', email_verified_at = NULL, unverified_since = $1 WHERE id = $2", authStart, user)
	if err != nil {
		t.Fatal(err)
	}
}

func pushBindingForTest(t *testing.T, h *authHarness, user domain.UserID) repositories.PushSubscription {
	t.Helper()
	var session domain.SessionID
	if err := h.database.Pool.QueryRow(context.Background(), "SELECT id FROM sessions WHERE user_id = $1", user).Scan(&session); err != nil {
		t.Fatal(err)
	}
	binding, err := h.store.Repositories().Push.LockBySession(context.Background(), session)
	if err != nil {
		t.Fatal(err)
	}
	return binding
}
