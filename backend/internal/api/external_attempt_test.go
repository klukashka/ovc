package api_test

import (
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/netip"
	"testing"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/accounts"
)

func TestExternalSignInAttemptIsBrowserAndProviderBoundAndSingleUse(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	ctx := t.Context()
	attempt, err := h.accounts.BeginExternalLogin(ctx, "yandex", netip.MustParseAddr("192.0.2.30"))
	if err != nil {
		t.Fatal(err)
	}
	for _, wrong := range []struct{ provider, browser string }{{"vk", attempt.Browser}, {"yandex", attempt.State}} {
		if _, err := h.accounts.ConsumeExternalLogin(ctx, wrong.provider, attempt.State, wrong.browser); !errors.Is(err, accounts.ErrInvalidCredentials) {
			t.Fatal("accepted mismatched attempt", err)
		}
	}
	v, err := h.accounts.ConsumeExternalLogin(ctx, "yandex", attempt.State, attempt.Browser)
	if err != nil || v != attempt.Verifier || v == attempt.State || v == attempt.Browser {
		t.Fatal("invalid PKCE verifier", err)
	}
	if _, err := h.accounts.ConsumeExternalLogin(ctx, "yandex", attempt.State, attempt.Browser); !errors.Is(err, accounts.ErrInvalidCredentials) {
		t.Fatal("accepted used attempt", err)
	}
}

func TestPasswordResetDisconnectsExternalIdentitiesOnlyOnRequest(t *testing.T) {
	for _, disconnect := range []bool{false, true} {
		t.Run(fmt.Sprintf("disconnect=%t", disconnect), func(t *testing.T) {
			t.Parallel()
			h := newFlowHarness(t)
			user := h.seedUser(t, 1, newcomerEmail, newcomerPassword, currentHash)
			repos := h.store.Repositories()
			for _, provider := range []string{"yandex", "vk"} {
				ok, err := repos.Users.LinkIdentity(t.Context(), repositories.IdentityLink{Provider: provider, Subject: "test-subject", UserID: user, CreatedAt: authStart})
				if err != nil || !ok {
					t.Fatal("seed external identity", err)
				}
			}
			h.forgot(t, newcomerEmail)
			h.tick(t)
			token := latestToken(t, h.mailTo(t, newcomerEmail), resetSubject)
			body := fmt.Sprintf(`{"token":%q,"new_password":"replacement test password","disconnect_external":%t}`, token, disconnect)
			reset := h.postJSON(t, "/api/v1/auth/password/reset", body, nil)
			if reset.status != http.StatusOK {
				t.Fatalf("reset status %d", reset.status)
			}
			for _, provider := range []string{"yandex", "vk"} {
				result, err := h.accounts.CompleteExternalLogin(t.Context(), provider, "test-subject")
				if err != nil || (result.Session == nil) != disconnect || (result.Ticket != "") != disconnect {
					t.Fatal("incorrect external sign-in outcome", provider, err)
				}
			}
		})
	}
}

func TestUnconfirmedExternalRegistrationKeepsTheSameSignInChoiceForNewAndTakenEmail(t *testing.T) {
	for _, taken := range []bool{false, true} {
		t.Run(fmt.Sprintf("taken=%t", taken), func(t *testing.T) {
			t.Parallel()
			h := newFlowHarness(t)
			if taken {
				h.seedUser(t, 1, newcomerEmail, newcomerPassword, currentHash)
			}
			ctx := t.Context()
			login := func() accounts.ExternalResult {
				t.Helper()
				result, err := h.accounts.CompleteExternalLogin(ctx, "vk", "registration-test-subject")
				if err != nil || result.Session != nil || result.Ticket == "" {
					t.Fatal("expected the account choice", err)
				}
				return result
			}
			ticket := login().Ticket
			form := accounts.Registration{TermsVersion: domain.CurrentTermsVersion, ConsentVersion: string(domain.CurrentConsentVersion), Role: domain.RoleTutor, Name: "Test tutor", Email: newcomerEmail, Language: domain.LanguageEnglish, Timezone: "Europe/Moscow", Consent: true}
			address := netip.MustParseAddr(homeAddress)

			if err := h.accounts.RegisterExternal(ctx, form, ticket, address); err != nil {
				t.Fatal(err)
			}

			login()
			if err := h.accounts.RegisterExternal(ctx, form, ticket, address); !errors.Is(err, accounts.ErrTokenInvalid) {
				t.Fatal("used receipt", err)
			}
			if taken {
				return
			}
			h.tick(t)
			token := latestToken(t, h.mailTo(t, newcomerEmail), confirmSubject)
			if _, confirmed, err := h.accounts.ConfirmExternalEmail(ctx, token, ""); err != nil || confirmed {
				t.Fatal("registration cookie required", err)
			}
			replacement := "replacement owner password"
			if _, err := h.accounts.ConfirmEmail(ctx, nil, token, &replacement); err != nil {
				t.Fatal("mailbox reclaim", err)
			}
			proof := login()
			owner, err := h.accounts.Authenticate(ctx, accessToken(t, h.login(t, newcomerEmail, replacement)))
			if err != nil {
				t.Fatal(err)
			}
			var invalid *accounts.ValidationError
			if err := h.accounts.LinkExternalLogin(ctx, owner, proof.Ticket, replacement, ""); !errors.As(err, &invalid) {
				t.Fatal("reclaim must require the mailbox owner's consent", err)
			}
		})
	}
}

func TestFirstExternalLinkRequiresCurrentConsentAndRecordsItsDate(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	user, access := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	ctx := t.Context()
	principal, err := h.accounts.Authenticate(ctx, access)
	if err != nil {
		t.Fatal(err)
	}
	proof, err := h.accounts.CompleteExternalLogin(ctx, "vk", "consent-test-subject")
	if err != nil {
		t.Fatal(err)
	}

	for _, version := range []string{"", "2026-11-26.1"} {
		var validation *accounts.ValidationError
		if err := h.accounts.LinkExternalLogin(ctx, principal, proof.Ticket, accountPassword, version); !errors.As(err, &validation) {
			t.Fatal("accepted missing or obsolete consent", err)
		}
	}
	if err := h.accounts.LinkExternalLogin(ctx, principal, proof.Ticket, accountPassword, string(domain.CurrentConsentVersion)); err != nil {
		t.Fatal(err)
	}

	stored, err := h.store.Repositories().Users.ByID(ctx, user)
	if err != nil || stored.ExternalConsentVersion != string(domain.CurrentConsentVersion) || stored.ExternalConsentAt == nil || !stored.ExternalConsentAt.Equal(authStart) {
		t.Fatal("missing consent record", err)
	}
}

func externalStartDenied(t *testing.T, h *authHarness) (response, response) {
	t.Helper()
	start := func(provider string) response {
		t.Helper()
		return h.send(t, http.MethodPost, "/api/v1/auth/external/"+provider+"/start", "{}", map[string]string{"Origin": publicOrigin, "Content-Type": "application/json"})
	}
	return start("vk"), start("unknown-identity-service")
}

func externalCallbackDenied(t *testing.T, h *authHarness) (response, response) {
	t.Helper()
	client := http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	callback := func(provider string) response {
		t.Helper()
		req, err := http.NewRequestWithContext(t.Context(), http.MethodGet, h.server.URL+"/api/v1/auth/external/"+provider+"/callback", nil)
		if err != nil {
			t.Fatal(err)
		}
		reply, err := client.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		body, readErr := io.ReadAll(reply.Body)
		if err := reply.Body.Close(); err != nil || readErr != nil {
			t.Fatal(err, readErr)
		}
		if reply.Header.Get("Location") != "/login?external=failed" || reply.Header.Get("Set-Cookie") != "" || reply.Header.Get("Cache-Control") != "no-store" {
			t.Fatal("callback refusal changed browser state or destination")
		}
		return response{status: reply.StatusCode, headers: reply.Header, body: string(body)}
	}
	return callback("vk"), callback("unknown-identity-service")
}
