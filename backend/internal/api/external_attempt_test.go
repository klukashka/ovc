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

func beginExternalAttempt(t *testing.T, h *authHarness) accounts.ExternalLoginAttempt {
	t.Helper()
	attempt, err := h.accounts.BeginExternalLogin(t.Context(), "yandex", netip.MustParseAddr("192.0.2.30"))
	if err != nil {
		t.Fatal(err)
	}
	return attempt
}

func TestExternalSignInAttemptRejectsMismatchesAndReplay(t *testing.T) {
	for _, scenario := range []string{"provider", "browser", "replay"} {
		t.Run(scenario, func(t *testing.T) {
			t.Parallel()
			h := newAuthHarness(t)
			a := beginExternalAttempt(t, h)
			provider, browser := "yandex", a.Browser
			switch scenario {
			case "provider":
				provider = "vk"
			case "browser":
				browser = a.State
			case "replay":
				if _, err := h.accounts.ConsumeExternalLogin(t.Context(), provider, a.State, browser); err != nil {
					t.Fatal(err)
				}
			}

			verifier, err := h.accounts.ConsumeExternalLogin(t.Context(), provider, a.State, browser)

			if !errors.Is(err, accounts.ErrInvalidCredentials) || verifier != "" {
				t.Fatal("accepted invalid attempt", err)
			}
		})
	}
}

func TestMismatchesPreserveTheOriginalExternalSignInAttempt(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	ctx := t.Context()
	a := beginExternalAttempt(t, h)
	if _, err := h.accounts.ConsumeExternalLogin(ctx, "vk", a.State, a.Browser); err != nil && !errors.Is(err, accounts.ErrInvalidCredentials) {
		t.Fatal(err)
	}
	if _, err := h.accounts.ConsumeExternalLogin(ctx, "yandex", a.State, a.State); err != nil && !errors.Is(err, accounts.ErrInvalidCredentials) {
		t.Fatal(err)
	}

	v, err := h.accounts.ConsumeExternalLogin(ctx, "yandex", a.State, a.Browser)

	if err != nil || v != a.Verifier || v == a.State || v == a.Browser {
		t.Fatal("invalid PKCE verifier", err)
	}
}

func externalResetRequest(t *testing.T, disconnect bool) (*authHarness, string) {
	t.Helper()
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
	return h, body
}

func TestPasswordResetWithExternalIdentitiesSucceeds(t *testing.T) {
	for _, disconnect := range []bool{false, true} {
		t.Run(fmt.Sprintf("disconnect=%t", disconnect), func(t *testing.T) {
			t.Parallel()
			h, body := externalResetRequest(t, disconnect)

			reset := h.postJSON(t, "/api/v1/auth/password/reset", body, nil)

			if reset.status != http.StatusOK {
				t.Fatalf("reset status %d", reset.status)
			}
		})
	}
}

func TestPasswordResetDisconnectsExternalIdentitiesOnlyOnRequest(t *testing.T) {
	for _, disconnect := range []bool{false, true} {
		for _, provider := range []string{"yandex", "vk"} {
			t.Run(fmt.Sprintf("%s/disconnect=%t", provider, disconnect), func(t *testing.T) {
				t.Parallel()
				h, body := externalResetRequest(t, disconnect)
				h.postJSON(t, "/api/v1/auth/password/reset", body, nil)

				result, err := h.accounts.CompleteExternalLogin(t.Context(), provider, "test-subject")

				if err != nil || (result.Session == nil) != disconnect || (result.Ticket != "") != disconnect {
					t.Fatal("incorrect external sign-in outcome", provider, err)
				}
			})
		}
	}
}

const registrationSubject = "registration-test-subject"

func registrationProof(t *testing.T, h *authHarness) string {
	t.Helper()
	proof, err := h.accounts.CompleteExternalLogin(t.Context(), "vk", registrationSubject)
	if err != nil {
		t.Fatal(err)
	}
	return proof.Ticket
}

func registerWithProof(t *testing.T, h *authHarness, ticket string) error {
	t.Helper()
	form := accounts.Registration{
		TermsVersion: domain.CurrentTermsVersion, ConsentVersion: string(domain.CurrentConsentVersion),
		Role: domain.RoleTutor, Name: "Test tutor", Email: newcomerEmail,
		Language: domain.LanguageEnglish, Timezone: "Europe/Moscow", Consent: true,
	}
	return h.accounts.RegisterExternal(t.Context(), form, ticket, netip.MustParseAddr(homeAddress))
}

func externalRegistrationHarness(t *testing.T, taken bool) *authHarness {
	t.Helper()
	h := newFlowHarness(t)
	if taken {
		h.seedUser(t, 1, newcomerEmail, newcomerPassword, currentHash)
	}
	return h
}

func pendingExternalRegistration(t *testing.T, taken bool) (*authHarness, string) {
	t.Helper()
	h := externalRegistrationHarness(t, taken)
	ticket := registrationProof(t, h)
	if err := registerWithProof(t, h, ticket); err != nil {
		t.Fatal(err)
	}
	return h, ticket
}

func requireExternalChoice(t *testing.T, result accounts.ExternalResult, err error) {
	t.Helper()
	if err != nil || result.Session != nil || result.Ticket == "" {
		t.Fatal("expected the account choice", err)
	}
}

func TestUnknownExternalSubjectOffersAccountChoice(t *testing.T) {
	for _, taken := range []bool{false, true} {
		t.Run(fmt.Sprintf("taken=%t", taken), func(t *testing.T) {
			t.Parallel()
			h := externalRegistrationHarness(t, taken)

			result, err := h.accounts.CompleteExternalLogin(t.Context(), "vk", registrationSubject)

			requireExternalChoice(t, result, err)
		})
	}
}

func TestExternalRegistrationAcceptsNewAndTakenEmail(t *testing.T) {
	for _, taken := range []bool{false, true} {
		t.Run(fmt.Sprintf("taken=%t", taken), func(t *testing.T) {
			t.Parallel()
			h := externalRegistrationHarness(t, taken)
			ticket := registrationProof(t, h)

			err := registerWithProof(t, h, ticket)

			if err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestUnconfirmedExternalRegistrationKeepsTheSameSignInChoiceForNewAndTakenEmail(t *testing.T) {
	for _, taken := range []bool{false, true} {
		t.Run(fmt.Sprintf("taken=%t", taken), func(t *testing.T) {
			t.Parallel()
			h, _ := pendingExternalRegistration(t, taken)

			result, err := h.accounts.CompleteExternalLogin(t.Context(), "vk", registrationSubject)

			requireExternalChoice(t, result, err)
		})
	}
}

func TestExternalRegistrationConsumesTheReceiptForNewAndTakenEmail(t *testing.T) {
	for _, taken := range []bool{false, true} {
		t.Run(fmt.Sprintf("taken=%t", taken), func(t *testing.T) {
			t.Parallel()
			h, ticket := pendingExternalRegistration(t, taken)
			registrationProof(t, h)

			err := registerWithProof(t, h, ticket)

			if !errors.Is(err, accounts.ErrTokenInvalid) {
				t.Fatal("used receipt", err)
			}
		})
	}
}

func externalConfirmation(t *testing.T) (*authHarness, string) {
	t.Helper()
	h, _ := pendingExternalRegistration(t, false)
	h.tick(t)
	return h, latestToken(t, h.mailTo(t, newcomerEmail), confirmSubject)
}

func TestExternalConfirmationRequiresRegistrationCookie(t *testing.T) {
	t.Parallel()
	h, token := externalConfirmation(t)

	_, confirmed, err := h.accounts.ConfirmExternalEmail(t.Context(), token, "")

	if err != nil || confirmed {
		t.Fatal("registration cookie required", err)
	}
}

func reclaimedRegistration(t *testing.T) (*authHarness, string) {
	t.Helper()
	h, token := externalConfirmation(t)
	if _, _, err := h.accounts.ConfirmExternalEmail(t.Context(), token, ""); err != nil {
		t.Fatal(err)
	}
	replacement := "replacement owner password"
	if _, err := h.accounts.ConfirmEmail(t.Context(), nil, token, &replacement, nil); err != nil {
		t.Fatal("mailbox reclaim", err)
	}
	return h, replacement
}

func TestMailboxReclaimLeavesTheExternalSubjectUnlinked(t *testing.T) {
	t.Parallel()
	h, _ := reclaimedRegistration(t)

	result, err := h.accounts.CompleteExternalLogin(t.Context(), "vk", registrationSubject)

	requireExternalChoice(t, result, err)
}

func TestMailboxReclaimRequiresConsentToLink(t *testing.T) {
	t.Parallel()
	h, replacement := reclaimedRegistration(t)
	ticket := registrationProof(t, h)
	owner, err := h.accounts.Authenticate(t.Context(), accessToken(t, h.login(t, newcomerEmail, replacement)))
	if err != nil {
		t.Fatal(err)
	}
	var invalid *accounts.ValidationError

	err = h.accounts.LinkExternalLogin(t.Context(), owner, ticket, replacement, "")

	if !errors.As(err, &invalid) {
		t.Fatal("reclaim must require the mailbox owner's consent", err)
	}
}

func firstExternalLink(t *testing.T) (*authHarness, accounts.Principal, string) {
	t.Helper()
	h := newFlowHarness(t)
	_, access := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	principal, err := h.accounts.Authenticate(t.Context(), access)
	if err != nil {
		t.Fatal(err)
	}
	proof, err := h.accounts.CompleteExternalLogin(t.Context(), "vk", "consent-test-subject")
	if err != nil {
		t.Fatal(err)
	}
	return h, principal, proof.Ticket
}

func TestFirstExternalLinkRequiresCurrentConsent(t *testing.T) {
	for _, version := range []string{"", "2026-11-26.1"} {
		t.Run("version="+version, func(t *testing.T) {
			t.Parallel()
			h, principal, ticket := firstExternalLink(t)
			var validation *accounts.ValidationError

			err := h.accounts.LinkExternalLogin(t.Context(), principal, ticket, accountPassword, version)

			if !errors.As(err, &validation) {
				t.Fatal("accepted missing or obsolete consent", err)
			}
		})
	}
}

func TestFirstExternalLinkRecordsConsentAfterRefusals(t *testing.T) {
	t.Parallel()
	h, principal, ticket := firstExternalLink(t)
	ctx := t.Context()
	for _, version := range []string{"", "2026-11-26.1"} {
		var validation *accounts.ValidationError
		if err := h.accounts.LinkExternalLogin(ctx, principal, ticket, accountPassword, version); err != nil && !errors.As(err, &validation) {
			t.Fatal(err)
		}
	}

	err := h.accounts.LinkExternalLogin(ctx, principal, ticket, accountPassword, string(domain.CurrentConsentVersion))

	if err != nil {
		t.Fatal(err)
	}
	stored, err := h.store.Repositories().Users.ByID(ctx, principal.UserID)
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
	return disabledProviderCallback(t, h, "vk"), disabledProviderCallback(t, h, "unknown-identity-service")
}

func disabledProviderCallback(t *testing.T, h *authHarness, provider string) response {
	t.Helper()
	client := http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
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
	return response{status: reply.StatusCode, headers: reply.Header, body: string(body)}
}

func TestDisabledExternalCallbackPreservesBrowserState(t *testing.T) {
	for _, provider := range []string{"vk", "unknown-identity-service"} {
		t.Run(provider, func(t *testing.T) {
			t.Parallel()
			h := newAuthHarness(t)

			reply := disabledProviderCallback(t, h, provider)

			if reply.headers.Get("Location") != "/login?external=failed" || reply.headers.Get("Set-Cookie") != "" || reply.headers.Get("Cache-Control") != "no-store" {
				t.Fatal("callback refusal changed browser state or destination")
			}
		})
	}
}

func externalFinishDenied(t *testing.T, h *authHarness) (response, response) {
	t.Helper()
	const route = "/api/v1/auth/external/finish"
	return h.send(t, http.MethodPost, route, "", map[string]string{"Origin": publicOrigin}),
		h.send(t, http.MethodPost, route, "", map[string]string{"Origin": publicOrigin, "Cookie": "__Host-ovc_external_finish=invalid"})
}
