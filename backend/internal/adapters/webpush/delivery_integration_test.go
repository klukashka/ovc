package webpush

import (
	"bytes"
	"crypto/ecdh"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"ovc/backend/internal/adapters/clock"
	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/accounts"
	"ovc/backend/internal/services/notifications"
	"ovc/backend/internal/services/outbox"
	"ovc/backend/internal/services/schedule"
	"ovc/backend/internal/testdb"
	"ovc/backend/internal/worker"
)

const pushFixtureEndpoint = "https://fcm.googleapis.com/local-delivery-fixture"

type deliveryFixture struct {
	database *testdb.Database
	store    *repositories.Store
	delivery *notifications.PushDelivery
	queue    *outbox.Service
	schedule schedule.Dependencies
	cipher   core.FieldCipher
	log      bytes.Buffer
	key      *ecdh.PrivateKey
	auth     []byte
	now      time.Time
	tutor    domain.UserID
	student  domain.UserID
	session  domain.SessionID
	card     domain.RelationshipID
	lesson   domain.LessonID
}

func newDeliveryFixture(t *testing.T, server *httptest.Server) *deliveryFixture {
	t.Helper()
	sender, receiver, auth := pushTestSender(t, server)
	db := testdb.New(t)
	fixture := &deliveryFixture{
		database: db, store: repositories.NewStore(db.Pool), key: receiver, auth: auth,
		now: time.Now().UTC().Truncate(time.Second), tutor: domain.UserID{1}, student: domain.UserID{2},
		session: domain.SessionID{3}, card: domain.RelationshipID{4}, lesson: domain.LessonID{5},
	}
	log := slog.New(slog.NewJSONHandler(&fixture.log, &slog.HandlerOptions{Level: slog.LevelDebug}))
	random := core.CryptoRandom()
	var entropy [32]byte
	if _, err := rand.Read(entropy[:]); err != nil {
		t.Fatal(err)
	}
	secret := core.NewSecret(base64.StdEncoding.EncodeToString(entropy[:]))
	cipher, err := core.NewFieldCipher(secret, random)
	if err != nil {
		t.Fatal(err)
	}
	fixture.cipher = cipher
	keys, err := core.DeriveKeys(core.NewSecret(string(entropy[:])))
	if err != nil {
		t.Fatal(err)
	}
	pub, err := domain.ParsePushPublicKey(sender.signer.PublicKey())
	if err != nil {
		t.Fatal(err)
	}
	settings := core.WebPushSettings{Enabled: true, PublicKey: sender.signer.PublicKey(), KeyID: sha256.Sum256(pub)}
	fixture.schedule = schedule.Dependencies{
		Store: fixture.store, Clock: clock.System{}, Random: random, Keys: keys, Logger: log,
	}
	fixture.queue = outbox.New(fixture.store, random, log)
	fixture.delivery = notifications.NewPushDelivery(notifications.PushDeliveryDependencies{
		Store: fixture.store, Clock: clock.System{}, Random: random, Cipher: cipher, Keys: keys,
		Logger: log, Sender: sender, KeyID: settings.KeyID,
	})
	fixture.seed(t)
	registration := notifications.NewPushSubscriptions(notifications.PushSubscriptionDependencies{
		Store: fixture.store, Clock: clock.System{}, Random: random, Cipher: cipher, Keys: keys, Logger: log, Settings: settings,
	})
	if err := registration.Register(t.Context(), accounts.Principal{UserID: fixture.student, SessionID: fixture.session},
		notifications.PushRegistration{
			Endpoint: pushFixtureEndpoint, P256DH: base64.RawURLEncoding.EncodeToString(receiver.PublicKey().Bytes()),
			Auth: base64.RawURLEncoding.EncodeToString(auth),
		}); err != nil {
		t.Fatal(err)
	}
	return fixture
}

func (f *deliveryFixture) seed(t *testing.T) {
	t.Helper()
	const user = `INSERT INTO users (id, role, state, email, email_verified_at, password_hash, name, language, timezone, theme,
		consent_version, consent_at, unverified_since, created_at, updated_at)
		VALUES ($1, $2, 'active', $3, $4, '$argon2id$v=19$m=19456,t=2,p=1$fixture', 'An account', 'en', 'Europe/Moscow',
		'system', '2026-10', $4, $4, $4, $4)`
	f.exec(t, user, f.tutor, "tutor", "push-tutor@example.test", f.now)
	f.exec(t, user, f.student, "student", "push-student@example.test", f.now)
	f.exec(t, `INSERT INTO tutor_profiles (user_id, code, file_quota_bytes, recording_quota_bytes, created_at, updated_at)
		VALUES ($1, 'ABCDEFGH', 1, 1, $2, $2)`, f.tutor, f.now)
	f.exec(t, `INSERT INTO relationships (id, tutor_id, student_id, state, display_name, colour, linked_at, created_at, updated_at)
		VALUES ($1, $2, $3, 'active', 'A student', 'clay', $4, $4, $4)`, f.card, f.tutor, f.student, f.now)
	f.exec(t, `INSERT INTO sessions (id, user_id, generation, refresh_hash, expires_at, last_used_at, created_at)
		VALUES ($1, $2, 1, $3, $4, $5, $5)`, f.session, f.student, make([]byte, 32), f.now.Add(24*time.Hour), f.now)
	f.exec(t, `INSERT INTO lessons (id, tutor_id, relationship_id, title, starts_at, duration_minutes, status, timezone, created_at, updated_at)
		VALUES ($1, $2, $3, 'Private fixture title', $4, 60, 'scheduled', 'Europe/Moscow', $5, $5)`,
		f.lesson, f.tutor, f.card, f.now.Add(time.Hour), f.now)
}

func (f *deliveryFixture) exec(t *testing.T, query string, args ...any) {
	t.Helper()
	if _, err := f.database.Pool.Exec(t.Context(), query, args...); err != nil {
		t.Fatal(err)
	}
}

func (f *deliveryFixture) remind(t *testing.T, enabled bool) {
	t.Helper()
	options := f.schedule
	options.WebPush = enabled
	jobs := schedule.NewJobs(schedule.New(options), schedule.DefaultJobSettings())
	count, err := jobs.QueueReminders(t.Context(), f.now)
	if err != nil || count != 1 {
		t.Fatalf("reminder queue count=%d err=%v", count, err)
	}
}

func (f *deliveryFixture) run(t *testing.T) {
	t.Helper()
	background := worker.New(f.schedule.Logger, f.schedule.Clock, f.queue, []worker.Lane{
		{Name: domain.LanePush, Concurrency: 4, Perform: f.delivery.Perform},
	}, nil, worker.DefaultTiming())
	if err := background.Tick(t.Context(), f.now); err != nil {
		t.Fatal(err)
	}
}

func (f *deliveryFixture) number(t *testing.T, query string, args ...any) int {
	t.Helper()
	var count int
	if err := f.database.Pool.QueryRow(t.Context(), query, args...).Scan(&count); err != nil {
		t.Fatal(err)
	}
	return count
}

func TestPushKindsAndAudiences(t *testing.T) {
	t.Parallel()
	posts := make(chan capturedPush, 5)
	peer := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(io.LimitReader(r.Body, maximumResponseBytes+1))
		posts <- capturedPush{method: r.Method, body: body, err: err, header: r.Header.Clone(), tls: r.TLS != nil}
		w.WriteHeader(http.StatusAccepted)
	}))
	defer peer.Close()
	f := newDeliveryFixture(t, peer)
	f.remind(t, true)
	f.run(t)

	if got := f.number(t, `SELECT count(*) FROM outbox WHERE kind = 'push.fan_out'`); got != 2 {
		t.Fatalf("push fan-out count = %d, want one candidate per recipient", got)
	}
	if got := f.number(t, `SELECT count(*) FROM outbox WHERE kind = 'push.send' AND done_reason = 'sent'`); got != 1 {
		t.Fatalf("push send count = %d, want one live device", got)
	}
	if len(posts) != 1 {
		t.Fatalf("TLS peer got %d requests, want one", len(posts))
	}
	posted := <-posts
	assertPushEnvelope(t, posted)
	plain := openTestRecord(t, posted.body, f.key, f.auth)
	payload := []byte(`{"k":"lesson.reminder_1h","id":"` + f.lesson.String() + `"}`)
	if !bytes.Equal(payload, plain[:len(payload)]) || plain[len(payload)] != delimiter {
		t.Fatal("worker sent a payload other than the reminder kind and lesson identifier")
	}
	for _, value := range []string{pushFixtureEndpoint, base64.RawURLEncoding.EncodeToString(f.key.PublicKey().Bytes()),
		base64.RawURLEncoding.EncodeToString(f.auth), string(payload), posted.header.Get("Authorization")} {
		if bytes.Contains(f.log.Bytes(), []byte(value)) {
			t.Fatal("a private push value reached the logs")
		}
	}
}

func TestNoPushRowsWhenOff(t *testing.T) {
	t.Parallel()
	peer := httptest.NewTLSServer(http.NotFoundHandler())
	defer peer.Close()
	f := newDeliveryFixture(t, peer)
	f.remind(t, false)
	if got := f.number(t, `SELECT count(*) FROM outbox WHERE lane = 'push'`); got != 0 {
		t.Fatalf("push rows with the setting off: %d", got)
	}
	if got := f.number(t, `SELECT count(*) FROM outbox WHERE lane = 'email' AND kind = 'lesson.reminder_1h'`); got == 0 {
		t.Fatal("the scenario did not queue any lesson reminder emails")
	}
}

func TestPushFanOutDecidesAgain(t *testing.T) {
	t.Parallel()
	posts := make(chan struct{}, 1)
	peer := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		posts <- struct{}{}
		w.WriteHeader(http.StatusAccepted)
	}))
	defer peer.Close()
	f := newDeliveryFixture(t, peer)
	f.remind(t, true)
	fanouts, err := f.queue.Claim(t.Context(), domain.LanePush, 5, f.now)
	if err != nil || len(fanouts) != 2 {
		t.Fatalf("claim fan-outs=%d err=%v", len(fanouts), err)
	}
	for _, claim := range fanouts {
		reason, err := f.delivery.Perform(t.Context(), claim.Row, f.now)
		if err != nil {
			t.Fatal(err)
		}
		if err := f.queue.Complete(t.Context(), claim, reason, f.now); err != nil {
			t.Fatal(err)
		}
	}
	f.exec(t, `UPDATE sessions SET revoked_at = $2 WHERE id = $1`, f.session, f.now)
	f.run(t)

	if got := f.number(t, `SELECT count(*) FROM outbox WHERE kind = 'push.send' AND done_reason = 'obsolete'`); got != 1 {
		t.Fatalf("obsolete send rows = %d, want one", got)
	}
	if len(posts) != 0 {
		t.Fatal("worker posted to a revoked binding")
	}
}

func TestPushSendRevalidatesEndpoint(t *testing.T) {
	t.Parallel()
	posts := make(chan struct{}, 1)
	peer := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		posts <- struct{}{}
		w.WriteHeader(http.StatusAccepted)
	}))
	defer peer.Close()
	f := newDeliveryFixture(t, peer)
	var id domain.PushSubscriptionID
	if err := f.database.Pool.QueryRow(t.Context(), `SELECT id FROM push_subscriptions WHERE session_id = $1`, f.session).Scan(&id); err != nil {
		t.Fatal(err)
	}
	unsafe, err := f.cipher.SealForPushSubscription(id, core.PushSubscriptionEndpoint, []byte("https://fcm.googleapis.com.example.test"))
	if err != nil {
		t.Fatal(err)
	}
	f.exec(t, `UPDATE push_subscriptions SET endpoint = $2 WHERE id = $1`, id, unsafe)
	input, err := json.Marshal(domain.PushSend{
		PushEvent: domain.PushEvent{Kind: domain.EventLessonMoved, Recipient: hex.EncodeToString(f.student[:]),
			Lesson: hex.EncodeToString(f.lesson[:]), Revision: 1},
		Subscription: hex.EncodeToString(id[:]),
	})
	if err != nil {
		t.Fatal(err)
	}
	_, err = f.delivery.Perform(t.Context(), repositories.ClaimedOutboxRow{
		Kind: domain.KindPushSend, Payload: input, CreatedAt: f.now,
	}, f.now)
	var disposition domain.PushDeliveryError
	if !errors.As(err, &disposition) || disposition.Code != "endpoint_refused" || !disposition.Permanent {
		t.Fatalf("invalid endpoint disposition = %v", err)
	}
	if got := f.number(t, `SELECT count(*) FROM push_subscriptions WHERE id = $1`, id); got != 0 || len(posts) != 0 {
		t.Fatalf("invalid endpoint was retained or used: rows=%d posts=%d", got, len(posts))
	}
}

func (f *deliveryFixture) pushFanOut(t *testing.T, event domain.PushEvent, name string) repositories.ClaimedOutboxRow {
	t.Helper()
	id, err := core.NewID[domain.OutboxID](f.schedule.Random)
	if err != nil {
		t.Fatal(err)
	}
	payload, err := json.Marshal(event)
	if err != nil {
		t.Fatal(err)
	}
	row := repositories.ClaimedOutboxRow{
		ID: id, Kind: domain.KindPushFanOut, Payload: payload, Priority: domain.PriorityNormal,
		IdempotencyKey: name, CreatedAt: f.now,
	}
	inserted, err := f.store.Repositories().Outbox.Insert(t.Context(), repositories.NewOutboxRow{
		ID: row.ID, Lane: domain.LanePush, Kind: row.Kind, Payload: row.Payload, Priority: row.Priority,
		IdempotencyKey: row.IdempotencyKey, CreatedAt: f.now, NextAttemptAt: f.now,
	})
	if err != nil || !inserted {
		t.Fatalf("could not queue a push fan-out: %v", err)
	}
	return row
}

func TestPushDailyCap(t *testing.T) {
	t.Parallel()
	peer := httptest.NewTLSServer(http.NotFoundHandler())
	defer peer.Close()
	f := newDeliveryFixture(t, peer)
	event := domain.PushEvent{Kind: domain.EventLessonMoved, Recipient: hex.EncodeToString(f.student[:]),
		Lesson: hex.EncodeToString(f.lesson[:]), Revision: 1}
	for range domain.PushDailyCap + 1 {
		row := f.pushFanOut(t, event, "push:"+core.NewRandomID())
		for range 2 {
			if _, err := f.delivery.Perform(t.Context(), row, f.now); err != nil {
				t.Fatal(err)
			}
		}
	}
	if got := f.number(t, `SELECT count(*) FROM outbox WHERE kind = 'push.send'`); got != domain.PushDailyCap {
		t.Fatalf("send rows after repeating each logical event and exceeding the cap = %d", got)
	}
}

func TestPushSeriesSkipsHiddenLessonsBeyondTheEmailLimit(t *testing.T) {
	t.Parallel()
	posts := make(chan []byte, 1)
	peer := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		value, err := io.ReadAll(io.LimitReader(r.Body, maximumResponseBytes+1))
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		posts <- value
		w.WriteHeader(http.StatusAccepted)
	}))
	defer peer.Close()
	f := newDeliveryFixture(t, peer)
	group := domain.GroupID{6}
	f.exec(t, `INSERT INTO groups (id, tutor_id, name, colour, created_at, updated_at)
		VALUES ($1, $2, 'Private group', 'moss', $3, $3)`, group, f.tutor, f.now)
	rows, err := f.database.Pool.Query(t.Context(),
		`INSERT INTO lessons (id, tutor_id, group_id, title, starts_at, duration_minutes, status, timezone, created_at, updated_at)
		 SELECT gen_random_uuid(), $1, $2, 'Hidden lesson', $3, 60, 'scheduled', 'Europe/Moscow', $4, $4
		 FROM generate_series(1, $5::integer) RETURNING id`, f.tutor, group, f.now.Add(10*time.Minute), f.now, domain.SeriesChangeLessonLimit)
	if err != nil {
		t.Fatal(err)
	}
	var ids domain.PushSeriesLessons
	for rows.Next() {
		var member domain.LessonID
		if err := rows.Scan(&member); err != nil {
			rows.Close()
			t.Fatal(err)
		}
		ids = append(ids, hex.EncodeToString(member[:]))
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	ids = append(ids, hex.EncodeToString(f.lesson[:]))
	members, err := json.Marshal(ids)
	if err != nil {
		t.Fatal(err)
	}
	operation := domain.OperationID{7}
	if err := f.store.Repositories().Push.StoreSeriesOperation(t.Context(), operation, members, f.now); err != nil {
		t.Fatal(err)
	}
	f.pushFanOut(t, domain.PushEvent{
		Kind: domain.EventLessonSeriesChanged, Recipient: hex.EncodeToString(f.student[:]), Operation: hex.EncodeToString(operation[:]),
	}, "push:series-fixture")
	f.run(t)
	if len(posts) != 1 {
		t.Fatalf("TLS peer got %d requests, want one", len(posts))
	}
	body := <-posts
	payload := []byte(`{"k":"lesson.series_changed","id":"` + f.lesson.String() + `"}`)
	plain := openTestRecord(t, body, f.key, f.auth)
	if !bytes.Equal(payload, plain[:len(payload)]) || plain[len(payload)] != delimiter {
		t.Fatal("series push did not select the earliest visible affected lesson")
	}
}
