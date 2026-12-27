package api_test

import (
	"bytes"
	"context"
	"crypto/ecdh"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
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
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/services/export"
	"ovc/backend/internal/testdb"
	"ovc/backend/internal/teststorage"
)

const pushPath = "/api/v1/push/subscription"

func newPushHarness(t *testing.T) *authHarness {
	t.Helper()
	return newPushHarnessWithDatabase(t, testdb.New(t))
}

func newPushHarnessWithDatabase(t *testing.T, database *testdb.Database, hooks ...optionsHook) *authHarness {
	t.Helper()
	browserKey := pushTestKey(t)
	return newAuthHarnessConfigured(t, database, flowProxies(), api.NewHandler,
		func(local *teststorage.Storage) storage.Store { return local.Store }, export.Timing{Complete: exportCompleteTimeout},
		core.Settings{WebPush: core.WebPushSettings{
			Enabled: true, PublicKey: base64.RawURLEncoding.EncodeToString(browserKey), KeyID: sha256.Sum256(browserKey),
		}}, hooks...)
}

func pushTestKey(t *testing.T) []byte {
	t.Helper()
	key, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	return key.PublicKey().Bytes()
}

func pushRegistration(t *testing.T, endpoint string) (string, []byte, []byte) {
	t.Helper()
	key := pushTestKey(t)
	var auth [16]byte
	if _, err := rand.Read(auth[:]); err != nil {
		t.Fatal(err)
	}
	body, err := json.Marshal(schemas.PushSubscriptionRequest{Endpoint: endpoint, Keys: schemas.PushSubscriptionKeys{
		P256DH: base64.RawURLEncoding.EncodeToString(key), Auth: base64.RawURLEncoding.EncodeToString(auth[:]),
	}})
	if err != nil {
		t.Fatal(err)
	}
	return string(body), key, auth[:]
}

func TestPushRoutesAbsentWhenOff(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	h.seedUser(t, 1, tutorEmail, accountPassword, currentHash)
	token := accessToken(t, h.login(t, tutorEmail, accountPassword))

	profile := h.me(t, token)
	reads := []response{
		h.send(t, http.MethodGet, pushPath, "", authorised(token)),
		h.send(t, http.MethodPut, pushPath, "{}", jsonCall(token)),
		h.send(t, http.MethodDelete, pushPath, "", authorised(token)),
	}

	h.mustAnswer(t, profile, http.StatusOK)
	if !bytes.Equal(pushProfileValue(t, profile), []byte("null")) {
		t.Fatal("the disabled push field is not null")
	}
	for _, answer := range reads {
		h.mustAnswer(t, answer, http.StatusNotFound)
	}
}

func TestPushUnconfirmedAccountCannotSubscribe(t *testing.T) {
	t.Parallel()
	h := newPushHarness(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountUnverified, 2, "unconfirmed-push@example.test")
	input, _, _ := pushRegistration(t, "https://fcm.googleapis.com/send/unconfirmed-device")

	profile := h.me(t, token)
	refusal := h.send(t, http.MethodPut, pushPath, input, jsonCall(token))

	h.mustAnswer(t, profile, http.StatusOK)
	if !bytes.Equal(pushProfileValue(t, profile), []byte("null")) {
		t.Fatal("key exposed to the unconfirmed account")
	}
	assertRefused(t, "push subscription", refusal, http.StatusForbidden, "email_not_verified")
	if refusal.headers.Get("Cache-Control") != "no-store" {
		t.Fatal("push refusal is cacheable")
	}
}

func TestPushRegistrationIsIdempotentAndEncrypted(t *testing.T) {
	t.Parallel()
	h := newPushHarness(t)
	user := h.seedUser(t, 1, tutorEmail, accountPassword, currentHash)
	token := accessToken(t, h.login(t, tutorEmail, accountPassword))
	const endpoint = "https://fcm.googleapis.com/send/synthetic-device"
	input, key, auth := pushRegistration(t, endpoint)
	canonicalAlias := strings.Replace(input, "https://fcm.googleapis.com/", "https://FCM.GoogleAPIs.com:443/", 1)
	first := h.send(t, http.MethodPut, pushPath, input, jsonCall(token))
	h.mustAnswer(t, first, http.StatusNoContent)
	original := pushStored(t, h, user)

	second := h.send(t, http.MethodPut, pushPath, canonicalAlias, jsonCall(token))
	profile := h.me(t, token)
	state := h.send(t, http.MethodGet, pushPath, "", authorised(token))
	saved := pushStored(t, h, user)

	h.mustAnswer(t, second, http.StatusNoContent)
	h.mustAnswer(t, state, http.StatusOK)
	h.mustAnswer(t, profile, http.StatusOK)
	if second.headers.Get("Cache-Control") != "no-store" || state.headers.Get("Cache-Control") != "no-store" ||
		!strings.Contains(state.body, `"subscribed":true`) || !bytes.Contains(pushProfileValue(t, profile), []byte(`"public_key"`)) {
		t.Fatal("push state or headers did not match the contract")
	}
	if _, err := h.cipher.OpenForPushSubscription(saved.id, core.PushSubscriptionAuth, saved.endpoint); err == nil {
		t.Fatal("encrypted subscription field was accepted under a different label")
	}
	if saved.id != original.id {
		t.Fatal("identical registration replaced the binding")
	}
	fields := []struct {
		field     core.PushSubscriptionField
		encrypted []byte
		want      []byte
	}{
		{core.PushSubscriptionEndpoint, saved.endpoint, []byte(endpoint)},
		{core.PushSubscriptionP256DH, saved.p256dh, key},
		{core.PushSubscriptionAuth, saved.auth, auth},
	}
	for _, field := range fields {
		plain, err := h.cipher.OpenForPushSubscription(saved.id, field.field, field.encrypted)
		if err != nil || !bytes.Equal(plain, field.want) || bytes.Contains(field.encrypted, field.want) {
			t.Fatal("subscription field was not encrypted with its binding")
		}
		if _, err := h.cipher.OpenForPushSubscription(domain.PushSubscriptionID{0xff}, field.field, field.encrypted); err == nil {
			t.Fatal("encrypted subscription field was accepted for another row")
		}
	}
	for _, prohibited := range []string{endpoint, base64.RawURLEncoding.EncodeToString(key), base64.RawURLEncoding.EncodeToString(auth)} {
		if strings.Contains(h.logs.String(), prohibited) || strings.Contains(state.body, prohibited) || strings.Contains(profile.body, prohibited) {
			t.Fatal("subscription material escaped to API output or logs")
		}
	}
}

type pushMoveSetup struct {
	h              *authHarness
	source, target domain.UserID
	sourceToken    string
	targetToken    string
	endpoint       string
	input          string
}

func setupPushMove(t *testing.T) pushMoveSetup {
	t.Helper()
	h := newPushHarness(t)
	source := h.seedUser(t, 1, tutorEmail, accountPassword, currentHash)
	target := h.seedUser(t, 2, "next-account@example.test", accountPassword, currentHash)
	sourceToken := accessToken(t, h.login(t, tutorEmail, accountPassword))
	targetToken := accessToken(t, h.login(t, "next-account@example.test", accountPassword))
	const endpoint = "https://fcm.googleapis.com/send/movable-device"
	input, _, _ := pushRegistration(t, endpoint)
	h.mustAnswer(t, h.send(t, http.MethodPut, pushPath, input, jsonCall(sourceToken)), http.StatusNoContent)
	return pushMoveSetup{
		h: h, source: source, target: target, sourceToken: sourceToken, targetToken: targetToken,
		endpoint: endpoint, input: input,
	}
}

func TestPushEndpointMoveRequiresTheOriginalBrowserCredentials(t *testing.T) {
	t.Parallel()
	setup := setupPushMove(t)
	initial := pushStored(t, setup.h, setup.source)
	wrong, _, _ := pushRegistration(t, setup.endpoint)

	refused := setup.h.send(t, http.MethodPut, pushPath, wrong, jsonCall(setup.targetToken))
	current := pushStored(t, setup.h, setup.source)

	setup.h.mustAnswer(t, refused, http.StatusConflict)
	if initial.id != current.id {
		t.Fatal("a mismatched credential changed the original binding")
	}
}

func TestPushEndpointMovesToAnotherAccountWithANewBinding(t *testing.T) {
	t.Parallel()
	setup := setupPushMove(t)
	initial := pushStored(t, setup.h, setup.source)

	moved := setup.h.send(t, http.MethodPut, pushPath, setup.input, jsonCall(setup.targetToken))
	previous := setup.h.send(t, http.MethodGet, pushPath, "", authorised(setup.sourceToken))
	current := pushStored(t, setup.h, setup.target)

	setup.h.mustAnswer(t, moved, http.StatusNoContent)
	setup.h.mustAnswer(t, previous, http.StatusOK)
	if !strings.Contains(previous.body, `"subscribed":false`) || initial.id == current.id || !strings.Contains(setup.h.logs.String(), "push.moved") {
		t.Fatal("move did not retire the old binding and create a new one")
	}
}

func TestPushSubscriptionsAreRemovedOnSessionRevocation(t *testing.T) {
	t.Parallel()
	h := newPushHarness(t)
	user := h.seedUser(t, 1, tutorEmail, accountPassword, currentHash)
	token := accessToken(t, h.login(t, tutorEmail, accountPassword))
	input, _, _ := pushRegistration(t, "https://fcm.googleapis.com/send/session-device")
	h.mustAnswer(t, h.send(t, http.MethodPut, pushPath, input, jsonCall(token)), http.StatusNoContent)

	logout := h.send(t, http.MethodPost, "/api/v1/auth/logout", "", authorised(token))
	count, err := h.store.Repositories().Push.Count(context.Background(), user)

	h.mustAnswer(t, logout, http.StatusNoContent)
	if err != nil || count != 0 {
		t.Fatalf("subscription count after revocation: %d %v", count, err)
	}
}

func TestConcurrentPushRegistrationKeepsOneBinding(t *testing.T) {
	t.Parallel()
	h := newPushHarness(t)
	user := h.seedUser(t, 1, tutorEmail, accountPassword, currentHash)
	token := accessToken(t, h.login(t, tutorEmail, accountPassword))
	input, _, _ := pushRegistration(t, "https://fcm.googleapis.com/send/concurrent-device")
	var requests [4]<-chan pendingAnswer

	for index := range requests {
		requests[index] = h.sendInBackground(http.MethodPut, pushPath, input, jsonCall(token))
	}
	var answers [4]response
	for index, pending := range requests {
		answers[index] = awaitAnswer(t, pending)
	}
	count, err := h.store.Repositories().Push.Count(context.Background(), user)

	for _, answer := range answers {
		h.mustAnswer(t, answer, http.StatusNoContent)
	}
	if err != nil || count != 1 {
		t.Fatalf("subscription count after equivalent writes: %d %v", count, err)
	}
}

func TestPushSubscriptionRefusals(t *testing.T) {
	t.Parallel()
	h := newPushHarness(t)
	h.seedUser(t, 1, tutorEmail, accountPassword, currentHash)
	token := accessToken(t, h.login(t, tutorEmail, accountPassword))
	insecure, _, _ := pushRegistration(t, "http://fcm.googleapis.com/send/insecure")
	for _, scenario := range []struct {
		name, body, mediaType, code string
		status                      int
	}{
		{"oversized", strings.Repeat("x", 4097), "application/json", "payload_too_large", http.StatusRequestEntityTooLarge},
		{"wrong type", "{}", "text/plain", "unsupported_media_type", http.StatusUnsupportedMediaType},
		{"insecure endpoint", insecure, "application/json", "validation_failed", http.StatusUnprocessableEntity},
		{"bad keys", `{"endpoint":"https://fcm.googleapis.com/send/x","keys":{"p256dh":"bad","auth":"bad"}}`, "application/json", "validation_failed", http.StatusUnprocessableEntity},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			headers := authorised(token)
			headers["Content-Type"] = scenario.mediaType

			result := h.send(t, http.MethodPut, pushPath, scenario.body, headers)

			assertRefused(t, "push subscription", result, scenario.status, scenario.code)
			if result.headers.Get("Cache-Control") != "no-store" || strings.Contains(result.body, "fcm.googleapis.com") {
				t.Fatal("push refusal is cacheable or contains an endpoint")
			}
		})
	}
}

func TestPushRegistrationRateLimitCountsInvalidEndpointAttempts(t *testing.T) {
	t.Parallel()
	h := newPushHarness(t)
	h.seedUser(t, 1, tutorEmail, accountPassword, currentHash)
	token := accessToken(t, h.login(t, tutorEmail, accountPassword))
	input, _, _ := pushRegistration(t, "http://fcm.googleapis.com/send/insecure")
	for range 20 {
		h.mustAnswer(t, h.send(t, http.MethodPut, pushPath, input, jsonCall(token)), http.StatusUnprocessableEntity)
	}

	refusal := h.send(t, http.MethodPut, pushPath, input, jsonCall(token))

	assertRefused(t, "push registration limit", refusal, http.StatusTooManyRequests, "rate_limited")
	if refusal.headers.Get("Retry-After") == "" {
		t.Fatal("registration limit omitted Retry-After")
	}
}

func TestPushRegistrationLimitsBindingsPerAccount(t *testing.T) {
	t.Parallel()
	h := newPushHarness(t)
	user := h.seedUser(t, 1, tutorEmail, accountPassword, currentHash)
	for index := range 10 {
		token := accessToken(t, h.login(t, tutorEmail, accountPassword))
		input, _, _ := pushRegistration(t, fmt.Sprintf("https://fcm.googleapis.com/send/device-%d", index))
		h.mustAnswer(t, h.send(t, http.MethodPut, pushPath, input, jsonCall(token)), http.StatusNoContent)
	}
	token := accessToken(t, h.login(t, tutorEmail, accountPassword))
	excess, _, _ := pushRegistration(t, "https://fcm.googleapis.com/send/excess-device")

	result := h.send(t, http.MethodPut, pushPath, excess, jsonCall(token))
	count, err := h.store.Repositories().Push.Count(context.Background(), user)

	h.mustAnswer(t, result, http.StatusConflict)
	if err != nil || count != 10 {
		t.Fatalf("registration exceeded the ten-device limit: %d %v", count, err)
	}
}

func TestPushUnsubscribeIsIdempotent(t *testing.T) {
	t.Parallel()
	h := newPushHarness(t)
	user := h.seedUser(t, 1, tutorEmail, accountPassword, currentHash)
	token := accessToken(t, h.login(t, tutorEmail, accountPassword))
	input, _, _ := pushRegistration(t, "https://fcm.googleapis.com/send/unsubscribe-device")
	h.mustAnswer(t, h.send(t, http.MethodPut, pushPath, input, jsonCall(token)), http.StatusNoContent)

	first := h.send(t, http.MethodDelete, pushPath, "", authorised(token))
	second := h.send(t, http.MethodDelete, pushPath, "", authorised(token))
	count, err := h.store.Repositories().Push.Count(context.Background(), user)

	h.mustAnswer(t, first, http.StatusNoContent)
	h.mustAnswer(t, second, http.StatusNoContent)
	if err != nil || count != 0 || !strings.Contains(h.logs.String(), "push.unsubscribed") {
		t.Fatalf("unsubscribe left a binding or missed the audit event: %d %v", count, err)
	}
}

func pushProfileValue(t *testing.T, result response) json.RawMessage {
	t.Helper()
	var profile struct {
		WebPush json.RawMessage `json:"web_push"`
	}
	if err := json.Unmarshal([]byte(result.body), &profile); err != nil {
		t.Fatal(err)
	}
	return profile.WebPush
}

type encryptedPushFields struct {
	id domain.PushSubscriptionID

	endpoint, p256dh, auth []byte
}

func pushStored(t *testing.T, h *authHarness, user domain.UserID) encryptedPushFields {
	t.Helper()
	var result encryptedPushFields
	err := h.database.Pool.QueryRow(context.Background(),
		"SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1", user,
	).Scan(&result.id, &result.endpoint, &result.p256dh, &result.auth)
	if err != nil {
		t.Fatal(fmt.Errorf("read stored test subscription: %w", err))
	}
	return result
}

func TestPushSubscribeRacesRevocation(t *testing.T) {
	t.Parallel()
	h := newPushHarnessWithDatabase(t, testdb.NewForLockContention(t))
	user := h.seedUser(t, 1, tutorEmail, accountPassword, currentHash)
	token := accessToken(t, h.login(t, tutorEmail, accountPassword))
	input, _, _ := pushRegistration(t, "https://fcm.googleapis.com/send/race-device")
	var session domain.SessionID
	if err := h.database.Pool.QueryRow(context.Background(), "SELECT id FROM sessions WHERE user_id = $1", user).Scan(&session); err != nil {
		t.Fatal(err)
	}
	release := h.holdRowThen(t,
		"SELECT "+lockedRowPosition+" FROM sessions WHERE id = $1::uuid FOR UPDATE", session.String(),
		"UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP WHERE id = $1::uuid")

	pending := h.sendInBackground(http.MethodPut, pushPath, input, jsonCall(token))
	h.waitForLockWaiters(t, 1)
	release()
	answer := awaitAnswer(t, pending)
	count, err := h.store.Repositories().Push.Count(context.Background(), user)

	assertRefused(t, "revoked push session", answer, http.StatusUnauthorized, "unauthenticated")
	if err != nil || count != 0 {
		t.Fatalf("revocation left a subscription: %d %v", count, err)
	}
}

func TestPushOppositeDirectionEndpointMoves(t *testing.T) {
	t.Parallel()
	setup := setupPushMove(t)
	other, _, _ := pushRegistration(t, "https://web.push.apple.com/other-device")
	h := setup.h
	h.mustAnswer(t, h.send(t, http.MethodPut, pushPath, other, jsonCall(setup.targetToken)), http.StatusNoContent)

	forward := h.sendInBackground(http.MethodPut, pushPath, setup.input, jsonCall(setup.targetToken))
	backward := h.sendInBackground(http.MethodPut, pushPath, other, jsonCall(setup.sourceToken))
	first, second := awaitAnswer(t, forward), awaitAnswer(t, backward)
	from, errFrom := h.store.Repositories().Push.Count(context.Background(), setup.source)
	to, errTo := h.store.Repositories().Push.Count(context.Background(), setup.target)

	h.mustAnswer(t, first, http.StatusNoContent)
	h.mustAnswer(t, second, http.StatusNoContent)
	if errFrom != nil || errTo != nil || from != 1 || to != 1 {
		t.Fatalf("opposite moves left inconsistent bindings: %d %v / %d %v", from, errFrom, to, errTo)
	}
}

func TestPushRegistrationAcceptsExactlyFourKiB(t *testing.T) {
	t.Parallel()
	h := newPushHarness(t)
	h.seedUser(t, 1, tutorEmail, accountPassword, currentHash)
	token := accessToken(t, h.login(t, tutorEmail, accountPassword))
	input, _, _ := pushRegistration(t, "https://fcm.googleapis.com/send/bounded-device")
	boundary := input + strings.Repeat(" ", 4096-len(input))

	accepted := h.send(t, http.MethodPut, pushPath, boundary, jsonCall(token))
	refused := h.send(t, http.MethodPut, pushPath, boundary+" ", jsonCall(token))

	h.mustAnswer(t, accepted, http.StatusNoContent)
	assertRefused(t, "push body limit", refused, http.StatusRequestEntityTooLarge, "payload_too_large")
}

func TestPushRegistrationDeadlineBoundsTheWaitForALock(t *testing.T) {
	t.Parallel()
	h := newPushHarnessWithDatabase(t, testdb.NewForLockContention(t),
		func(options *api.Options, _ *clock.Shared, _ *slog.Logger, _ *testdb.Database) {
			options.WriteDeadline = 4 * time.Second
		})
	user := h.seedUser(t, 1, tutorEmail, accountPassword, currentHash)
	token := accessToken(t, h.login(t, tutorEmail, accountPassword))
	input, _, _ := pushRegistration(t, "https://fcm.googleapis.com/send/deadline-device")
	release := h.holdUserRow(t, user)

	pending := h.sendInBackground(http.MethodPut, pushPath, input, jsonCall(token))
	h.waitForLockWaiters(t, 1)
	answer := awaitAnswer(t, pending)
	release()
	count, err := h.store.Repositories().Push.Count(context.Background(), user)

	assertRefused(t, "push registration deadline", answer, http.StatusServiceUnavailable, "service_unavailable")
	if err != nil || count != 0 {
		t.Fatalf("registration outlived its HTTP deadline: %d %v", count, err)
	}
}

func TestPushRegistrationCompletesBeforeAWaitingRevocation(t *testing.T) {
	t.Parallel()
	h := newPushHarnessWithDatabase(t, testdb.NewForLockContention(t))
	user := h.seedUser(t, 1, tutorEmail, accountPassword, currentHash)
	token := accessToken(t, h.login(t, tutorEmail, accountPassword))
	input, _, _ := pushRegistration(t, "https://fcm.googleapis.com/send/old-device")
	replacement, _, _ := pushRegistration(t, "https://fcm.googleapis.com/send/replacement-device")
	h.mustAnswer(t, h.send(t, http.MethodPut, pushPath, input, jsonCall(token)), http.StatusNoContent)
	release := h.holdRow(t, "SELECT "+lockedRowPosition+" FROM push_subscriptions WHERE user_id = $1::uuid FOR UPDATE", user.String())

	registration := h.sendInBackground(http.MethodPut, pushPath, replacement, jsonCall(token))
	h.waitForLockWaiters(t, 1)
	revocation := h.sendInBackground(http.MethodPost, "/api/v1/auth/logout", "", authorised(token))
	h.waitForLockWaiters(t, 2)
	release()
	written, revoked := awaitAnswer(t, registration), awaitAnswer(t, revocation)
	count, err := h.store.Repositories().Push.Count(context.Background(), user)

	h.mustAnswer(t, written, http.StatusNoContent)
	h.mustAnswer(t, revoked, http.StatusNoContent)
	if err != nil || count != 0 {
		t.Fatalf("the waiting revocation left a subscription: %d %v", count, err)
	}
}
