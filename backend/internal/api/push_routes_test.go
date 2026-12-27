package api_test

import (
	"bytes"
	"context"
	"crypto/ecdh"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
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
	"ovc/backend/internal/repositories"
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

func TestPushEndpointDigestMatchesOnlyTheCurrentSession(t *testing.T) {
	t.Parallel()
	h := newPushHarness(t)
	h.seedUser(t, 1, tutorEmail, accountPassword, currentHash)
	first := accessToken(t, h.login(t, tutorEmail, accountPassword))
	second := accessToken(t, h.login(t, tutorEmail, accountPassword))
	const canonical = "https://fcm.googleapis.com/send/digest-fixture?x=%2f"
	input, _, _ := pushRegistration(t, strings.Replace(canonical, "fcm.googleapis.com", "FCM.GoogleAPIs.com:443", 1))
	h.mustAnswer(t, h.send(t, http.MethodPut, pushPath, input, jsonCall(first)), http.StatusNoContent)

	for _, scenario := range []struct {
		token, endpoint string
		want            bool
	}{
		{first, canonical, true},
		{first, canonical + "&y=1", false},
		{second, canonical, false},
	} {
		digest := sha256.Sum256([]byte(scenario.endpoint))
		headers := authorised(scenario.token)
		digestHeader := hex.EncodeToString(digest[:])
		headers["X-OVC-Push-Endpoint-Digest"] = digestHeader
		result := h.send(t, http.MethodGet, pushPath, "", headers)
		h.mustAnswer(t, result, http.StatusOK)
		var status schemas.PushSubscriptionStatus
		if err := json.Unmarshal([]byte(result.body), &status); err != nil || status.Subscribed != scenario.want ||
			result.headers.Get("Cache-Control") != "no-store" {
			t.Fatal("the exact push status did not match its session")
		}
		if strings.Contains(result.body, digestHeader) || strings.Contains(h.logs.String(), digestHeader) {
			t.Fatal("the query digest escaped to API output or logs")
		}
	}
	headers := authorised(first)
	headers["X-OVC-Push-Endpoint-Digest"] = strings.Repeat("g", 64)
	result := h.send(t, http.MethodGet, pushPath, "", headers)
	h.mustAnswer(t, result, http.StatusBadRequest)
	if malformed := headers["X-OVC-Push-Endpoint-Digest"]; strings.Contains(result.body, malformed) || strings.Contains(h.logs.String(), malformed) {
		t.Fatal("the malformed digest escaped to API output or logs")
	}
}

func TestPushExactBindingRequiresMatchingBrowserKeys(t *testing.T) {
	t.Parallel()
	h := newPushHarness(t)
	h.seedUser(t, 1, tutorEmail, accountPassword, currentHash)
	token := accessToken(t, h.login(t, tutorEmail, accountPassword))
	const endpoint = "https://fcm.googleapis.com/send/reused-endpoint"
	older, oldKey, oldAuth := pushRegistration(t, endpoint)
	newer, newKey, newAuth := pushRegistration(t, endpoint)
	h.mustAnswer(t, h.send(t, http.MethodPut, pushPath, older, jsonCall(token)), http.StatusNoContent)
	h.mustAnswer(t, h.send(t, http.MethodPut, pushPath, newer, jsonCall(token)), http.StatusNoContent)

	endpointHash := sha256.Sum256([]byte(endpoint))
	for _, entry := range []struct {
		key, auth []byte
		want      bool
	}{
		{oldKey, oldAuth, false},
		{newKey, oldAuth, false},
		{oldKey, newAuth, false},
		{newKey, newAuth, true},
	} {
		exact := sha256.Sum256(bytes.Join([][]byte{endpointHash[:], entry.key, entry.auth}, nil))
		headers := authorised(token)
		headers["X-OVC-Push-Endpoint-Digest"] = hex.EncodeToString(endpointHash[:])
		headers["X-OVC-Push-Binding-Digest"] = hex.EncodeToString(exact[:])
		status := h.send(t, http.MethodGet, pushPath, "", headers)
		h.mustAnswer(t, status, http.StatusOK)
		var body schemas.PushSubscriptionStatus
		if err := json.Unmarshal([]byte(status.body), &body); err != nil || body.Subscribed != entry.want {
			t.Fatal("the exact status accepted a different set of browser credentials")
		}
		if strings.Contains(h.logs.String(), headers["X-OVC-Push-Binding-Digest"]) {
			t.Fatal("the exact binding digest escaped to logs")
		}
	}
}

func TestBrowserSignInRetiresOnlyThePreviousPushBinding(t *testing.T) {
	t.Parallel()
	h := newPushHarness(t)
	h.seedUser(t, 1, tutorEmail, accountPassword, currentHash)
	const otherEmail = "next-browser@example.test"
	h.seedUser(t, 2, otherEmail, accountPassword, currentHash)
	browser := h.login(t, tutorEmail, accountPassword)
	previous := accessToken(t, browser)
	otherDevice := accessToken(t, h.login(t, tutorEmail, accountPassword))
	binding, _, _ := pushRegistration(t, "https://fcm.googleapis.com/send/previous-browser")
	unrelated, _, _ := pushRegistration(t, "https://fcm.googleapis.com/send/unrelated-device")
	h.mustAnswer(t, h.send(t, http.MethodPut, pushPath, binding, jsonCall(previous)), http.StatusNoContent)
	h.mustAnswer(t, h.send(t, http.MethodPut, pushPath, unrelated, jsonCall(otherDevice)), http.StatusNoContent)
	headers := map[string]string{
		"Origin": publicOrigin, "Content-Type": "application/json",
		"Cookie": schemas.RefreshCookieName + "=" + refreshValue(t, browser),
	}

	wrong := fmt.Sprintf(`{"email":%q,"password":"incorrect password"}`, otherEmail)
	h.mustAnswer(t, h.send(t, http.MethodPost, "/api/v1/auth/login", wrong, headers), http.StatusUnauthorized)
	active := h.send(t, http.MethodGet, pushPath, "", authorised(previous))
	if active.status != http.StatusOK || !strings.Contains(active.body, `"subscribed":true`) {
		t.Fatal("a failed sign-in retired the previous binding")
	}

	originalCookie := refreshValue(t, browser)
	rotation := h.refresh(t, originalCookie)
	h.mustAnswer(t, rotation, http.StatusOK)
	previousCookie := refreshValue(t, rotation)
	h.mustAnswer(t, h.refresh(t, previousCookie), http.StatusOK)
	valid := fmt.Sprintf(`{"email":%q,"password":%q}`, otherEmail, accountPassword)
	wrongProof := strings.Split(previousCookie, ".")
	wrongProof[2] = base64.RawURLEncoding.EncodeToString(make([]byte, 32))
	for _, unproved := range []string{originalCookie, strings.Join(wrongProof, ".")} {
		headers["Cookie"] = schemas.RefreshCookieName + "=" + unproved
		h.mustAnswer(t, h.send(t, http.MethodPost, "/api/v1/auth/login", valid, headers), http.StatusOK)
		active = h.send(t, http.MethodGet, pushPath, "", authorised(previous))
		if active.status != http.StatusOK || !strings.Contains(active.body, `"subscribed":true`) {
			t.Fatal("an older generation or incorrect previous value retired the binding")
		}
	}
	headers["Cookie"] = schemas.RefreshCookieName + "=" + previousCookie
	h.mustAnswer(t, h.send(t, http.MethodPost, "/api/v1/auth/login", valid, headers), http.StatusOK)
	previousStatus := h.send(t, http.MethodGet, pushPath, "", authorised(previous))
	deviceStatus := h.send(t, http.MethodGet, pushPath, "", authorised(otherDevice))
	if previousStatus.status != http.StatusOK || !strings.Contains(previousStatus.body, `"subscribed":false`) ||
		deviceStatus.status != http.StatusOK || !strings.Contains(deviceStatus.body, `"subscribed":true`) {
		t.Fatal("the replacement did not retire only the preceding browser's push binding")
	}
	h.mustAnswer(t, h.send(t, http.MethodPut, pushPath, binding, jsonCall(previous)), http.StatusConflict)
	h.mustAnswer(t, h.me(t, previous), http.StatusOK)
}

func TestExternalBrowserFinishRetiresTheBrowserSessionAtCompletion(t *testing.T) {
	t.Parallel()
	h := newPushHarness(t)
	ctx := t.Context()
	h.seedUser(t, 1, tutorEmail, accountPassword, currentHash)
	const otherEmail = "external-finish@example.test"
	target := h.seedUser(t, 2, otherEmail, accountPassword, currentHash)
	_, err := h.store.Repositories().Users.LinkIdentity(ctx, repositories.IdentityLink{
		Provider: "vk", Subject: "linked-browser-finish", UserID: target,
	})
	if err != nil {
		t.Fatal(err)
	}
	earlier := accessToken(t, h.login(t, tutorEmail, accountPassword))
	independent, _, _ := pushRegistration(t, "https://fcm.googleapis.com/send/independent-finish-device")
	h.mustAnswer(t, h.send(t, http.MethodPut, pushPath, independent, jsonCall(earlier)), http.StatusNoContent)

	result, err := h.accounts.PrepareExternalBrowserLogin(ctx, "vk", "linked-browser-finish")
	if err != nil || result.Handoff == "" || result.Session != nil {
		t.Fatal("the provider callback did not defer browser sign-in", err)
	}

	currentBrowser := h.login(t, tutorEmail, accountPassword)
	current := accessToken(t, currentBrowser)
	binding, _, _ := pushRegistration(t, "https://fcm.googleapis.com/send/current-finish-device")
	h.mustAnswer(t, h.send(t, http.MethodPut, pushPath, binding, jsonCall(current)), http.StatusNoContent)

	cookieBeforeRotation := refreshValue(t, currentBrowser)
	rotation := h.refresh(t, cookieBeforeRotation)
	h.mustAnswer(t, rotation, http.StatusOK)
	if refreshValue(t, rotation) == cookieBeforeRotation {
		t.Fatal("the browser cookie did not rotate")
	}
	const finish = "/api/v1/auth/external/finish"
	requestCookies := "__Host-ovc_external_finish=" + result.Handoff +
		"; " + schemas.RefreshCookieName + "=" + cookieBeforeRotation
	h.mustAnswer(t, h.send(t, http.MethodPost, finish, "", map[string]string{
		"Origin": "https://example.test", "Cookie": requestCookies,
	}), http.StatusForbidden)
	headers := map[string]string{"Origin": publicOrigin, "Cookie": requestCookies}
	signedIn := accessToken(t, h.send(t, http.MethodPost, finish, "", headers))
	if session := h.sessionOf(t, signedIn); session == h.sessionOf(t, current) {
		t.Fatal("external completion reused the previous session")
	}
	for _, scenario := range []struct{ token, value string }{
		{earlier, `"subscribed":true`},
		{current, `"subscribed":false`},
		{signedIn, `"subscribed":false`},
	} {
		status := h.send(t, http.MethodGet, pushPath, "", authorised(scenario.token))
		if status.status != http.StatusOK || !strings.Contains(status.body, scenario.value) {
			t.Fatal("external completion retired the wrong session or enabled push by itself")
		}
	}
	h.mustAnswer(t, h.send(t, http.MethodPost, finish, "", headers), http.StatusUnauthorized)
	stillSignedIn := h.refresh(t, refreshValue(t, rotation))
	h.mustAnswer(t, stillSignedIn, http.StatusOK)
	h.mustAnswer(t, h.refresh(t, refreshValue(t, rotation)), http.StatusUnauthorized)
}

func TestMailboxConfirmationReplacesOnlyTheBrowserPushSession(t *testing.T) {
	t.Parallel()
	h := newPushHarness(t)
	h.seedUser(t, 1, tutorEmail, accountPassword, currentHash)
	browser := h.login(t, tutorEmail, accountPassword)
	previous := accessToken(t, browser)
	binding, _, _ := pushRegistration(t, "https://fcm.googleapis.com/send/confirmation-previous-device")
	h.mustAnswer(t, h.send(t, http.MethodPut, pushPath, binding, jsonCall(previous)), http.StatusNoContent)

	h.mustAnswer(t, h.register(t, tutorSignUp(newcomerEmail)), http.StatusAccepted)
	h.tick(t)
	confirmation := latestToken(t, h.mailTo(t, newcomerEmail), confirmSubject)
	body := fmt.Sprintf(`{"token":%q,"new_password":"mailbox owner password"}`, confirmation)
	confirmed := h.postJSON(t, "/api/v1/auth/verify-email", body, map[string]string{
		"Cookie": schemas.RefreshCookieName + "=" + refreshValue(t, browser),
	})
	newSession := accessToken(t, confirmed)
	retired := h.send(t, http.MethodGet, pushPath, "", authorised(previous))
	fresh := h.send(t, http.MethodGet, pushPath, "", authorised(newSession))
	if retired.status != http.StatusOK || !strings.Contains(retired.body, `"subscribed":false`) ||
		fresh.status != http.StatusOK || !strings.Contains(fresh.body, `"subscribed":false`) {
		t.Fatal("confirmation failed to retire the previous browser binding or enabled a new one")
	}
}

func TestEndingAnOlderTabPreservesTheCurrentBrowserCookieAndPush(t *testing.T) {
	for _, scenario := range []struct {
		method, path, body string
	}{
		{http.MethodPost, "/api/v1/auth/logout", ""},
		{http.MethodPost, "/api/v1/auth/logout-all", ""},
		{http.MethodDelete, "/api/v1/users/me", fmt.Sprintf(`{"password":%q}`, accountPassword)},
	} {
		t.Run(scenario.path, func(t *testing.T) {
			t.Parallel()
			h := newPushHarness(t)
			h.seedUser(t, 1, tutorEmail, accountPassword, currentHash)
			const newerEmail = "current-browser@example.test"
			h.seedUser(t, 2, newerEmail, accountPassword, currentHash)
			oldBrowser := h.login(t, tutorEmail, accountPassword)
			older := accessToken(t, oldBrowser)
			browser := h.login(t, newerEmail, accountPassword)
			current := accessToken(t, browser)
			cookie := refreshValue(t, browser)
			binding, _, _ := pushRegistration(t, "https://fcm.googleapis.com/send/retained-browser")
			h.mustAnswer(t, h.send(t, http.MethodPut, pushPath, binding, jsonCall(current)), http.StatusNoContent)

			sessionHex := func(cookie string) string {
				value, err := base64.RawURLEncoding.DecodeString(strings.SplitN(cookie, ".", 2)[0])
				if err != nil {
					t.Fatal(err)
				}
				return hex.EncodeToString(value)
			}
			clear := func(origin, cookie, endedCookie string) response {
				return h.send(t, http.MethodPost, "/api/v1/auth/refresh/clear-ended", "", map[string]string{
					"Origin": origin, "Cookie": schemas.RefreshCookieName + "=" + cookie,
					"X-OVC-Ended-Session": sessionHex(endedCookie),
				})
			}
			ended := h.send(t, scenario.method, scenario.path, scenario.body, jsonCall(older))
			h.mustAnswer(t, ended, http.StatusNoContent)
			if ended.headers.Get("Set-Cookie") != "" || ended.headers.Get("X-OVC-Clear-Ended") != "1" {
				t.Fatal("ending a session must request separate cookie cleanup")
			}
			for _, requested := range []string{refreshValue(t, oldBrowser), cookie} {
				cleanup := clear(publicOrigin, cookie, requested)
				h.mustAnswer(t, cleanup, http.StatusNoContent)
				if cleanup.headers.Get("Set-Cookie") != "" {
					t.Fatal("cleanup tried to clear the active browser cookie")
				}
			}
			status := h.send(t, http.MethodGet, pushPath, "", authorised(current))
			if status.status != http.StatusOK || !strings.Contains(status.body, `"subscribed":true`) {
				t.Fatal("ending the older tab changed the active browser binding")
			}
			refreshed := h.refresh(t, cookie)
			h.mustAnswer(t, refreshed, http.StatusOK)
			rotated := refreshValue(t, refreshed)
			for _, invalid := range [][]string{{""}, {sessionHex(cookie), sessionHex(cookie)}} {
				refused := h.sendHeaders(t, http.MethodPost, "/api/v1/auth/refresh", "", http.Header{
					"Origin": {publicOrigin}, "Cookie": {schemas.RefreshCookieName + "=" + cookie},
					"X-Ovc-Refresh-Session": invalid,
				})
				h.mustAnswer(t, refused, http.StatusBadRequest)
				if refused.headers.Get("Set-Cookie") != "" {
					t.Fatal("an invalid refresh scope changed the cookie")
				}
			}
			for _, presented := range []string{rotated, cookie} {
				stale := h.send(t, http.MethodPost, "/api/v1/auth/refresh", "", map[string]string{
					"Origin": publicOrigin, "Cookie": schemas.RefreshCookieName + "=" + presented,
					"X-OVC-Refresh-Session": sessionHex(refreshValue(t, oldBrowser)),
				})
				h.mustAnswer(t, stale, http.StatusNoContent)
				if stale.headers.Get("Set-Cookie") != "" {
					t.Fatal("the older tab's scoped refresh changed the newer tab's cookie")
				}
			}
			freshToken := accessToken(t, refreshed)
			h.mustAnswer(t, h.me(t, freshToken), http.StatusOK)
			status = h.send(t, http.MethodGet, pushPath, "", authorised(freshToken))
			if status.status != http.StatusOK || !strings.Contains(status.body, `"subscribed":true`) {
				t.Fatal("a scoped refresh for the older tab changed the newer browser binding")
			}
			matching := jsonCall(freshToken)
			ended = h.send(t, http.MethodPost, "/api/v1/auth/logout", "", matching)
			h.mustAnswer(t, ended, http.StatusNoContent)
			if ended.headers.Get("Set-Cookie") != "" {
				t.Fatal("revocation cleared a cookie before the separate cleanup")
			}
			refused := clear("https://other.example.test", rotated, cookie)
			h.mustAnswer(t, refused, http.StatusForbidden)
			if refused.headers.Get("Set-Cookie") != "" {
				t.Fatal("a cross-origin cleanup tried to clear a cookie")
			}
			cleanup := clear(publicOrigin, rotated, cookie)
			h.mustAnswer(t, cleanup, http.StatusNoContent)
			if !strings.Contains(cleanup.headers.Get("Set-Cookie"), "Max-Age=0") {
				t.Fatal("cleanup did not clear the rotated cookie of the ended session")
			}
		})
	}
}
