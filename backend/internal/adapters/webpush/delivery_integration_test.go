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
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgconn"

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
	database     *testdb.Database
	store        *repositories.Store
	delivery     *notifications.PushDelivery
	options      notifications.PushDeliveryDependencies
	registration *notifications.PushSubscriptions
	queue        *outbox.Service
	schedule     schedule.Dependencies
	cipher       core.FieldCipher
	log          bytes.Buffer
	key          *ecdh.PrivateKey
	auth         []byte
	now          time.Time
	tutor        domain.UserID
	student      domain.UserID
	session      domain.SessionID
	card         domain.RelationshipID
	lesson       domain.LessonID
}

func newDeliveryFixture(t *testing.T, server *httptest.Server) *deliveryFixture {
	t.Helper()
	sender, receiver, auth := pushTestSender(t, server)
	db := testdb.New(t)
	fixture := &deliveryFixture{
		database: db, store: repositories.NewStore(db.Pool), key: receiver, auth: auth,
		now: (clock.System{}).Now().UTC().Truncate(time.Second), tutor: domain.UserID{1}, student: domain.UserID{2},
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
	fixture.options = notifications.PushDeliveryDependencies{
		Store: fixture.store, Clock: clock.System{}, Random: random, Cipher: cipher, Keys: keys,
		Logger: log, Sender: sender, KeyID: settings.KeyID,
	}
	fixture.delivery = notifications.NewPushDelivery(fixture.options)
	fixture.seed(t)
	fixture.registration = notifications.NewPushSubscriptions(notifications.PushSubscriptionDependencies{
		Store: fixture.store, Clock: clock.System{}, Random: random, Cipher: cipher, Keys: keys, Logger: log, Settings: settings,
	})
	fixture.register(t, fixture.session)
	return fixture
}

func (f *deliveryFixture) register(t *testing.T, session domain.SessionID) {
	t.Helper()
	if err := f.registration.Register(t.Context(), accounts.Principal{UserID: f.student, SessionID: session},
		notifications.PushRegistration{
			Endpoint: pushFixtureEndpoint, P256DH: base64.RawURLEncoding.EncodeToString(f.key.PublicKey().Bytes()),
			Auth: base64.RawURLEncoding.EncodeToString(f.auth),
		}); err != nil {
		t.Fatal(err)
	}
}

func (f *deliveryFixture) seed(t *testing.T) {
	t.Helper()
	exec := f.executor(t)
	const user = `INSERT INTO users (id, role, state, email, email_verified_at, password_hash, name, language, timezone, theme,
		consent_version, consent_at, unverified_since, created_at, updated_at)
		VALUES ($1, $2, 'active', $3, $4, '$argon2id$v=19$m=19456,t=2,p=1$fixture', 'An account', 'en', 'Europe/Moscow',
		'system', '2026-10', $4, $4, $4, $4)`
	exec(f.database.Pool.Exec(t.Context(), user, f.tutor, "tutor", "push-tutor@example.test", f.now))
	exec(f.database.Pool.Exec(t.Context(), user, f.student, "student", "push-student@example.test", f.now))
	exec(f.database.Pool.Exec(t.Context(), `INSERT INTO tutor_profiles (user_id, code, file_quota_bytes, recording_quota_bytes, created_at, updated_at)
		VALUES ($1, 'ABCDEFGH', 1, 1, $2, $2)`, f.tutor, f.now))
	exec(f.database.Pool.Exec(t.Context(), `INSERT INTO relationships (id, tutor_id, student_id, state, display_name, colour, linked_at, created_at, updated_at)
		VALUES ($1, $2, $3, 'active', 'A student', 'clay', $4, $4, $4)`, f.card, f.tutor, f.student, f.now))
	exec(f.database.Pool.Exec(t.Context(), `INSERT INTO sessions (id, user_id, generation, refresh_hash, expires_at, last_used_at, created_at)
		VALUES ($1, $2, 1, $3, $4, $5, $5)`, f.session, f.student, make([]byte, 32), f.now.Add(24*time.Hour), f.now))
	exec(f.database.Pool.Exec(t.Context(), `INSERT INTO lessons (id, tutor_id, relationship_id, title, starts_at, duration_minutes, status, timezone, created_at, updated_at)
		VALUES ($1, $2, $3, 'Private fixture title', $4, 60, 'scheduled', 'Europe/Moscow', $5, $5)`,
		f.lesson, f.tutor, f.card, f.now.Add(time.Hour), f.now))
}

func (*deliveryFixture) executor(t *testing.T) func(pgconn.CommandTag, error) {
	return func(_ pgconn.CommandTag, err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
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

func (f *deliveryFixture) number(t *testing.T, query string) int {
	t.Helper()
	var count int
	if err := f.database.Pool.QueryRow(t.Context(), query).Scan(&count); err != nil {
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
		if _, err := io.WriteString(w, "synthetic-provider-response-canary"); err != nil {
			t.Errorf("write the fixture acknowledgement: %v", err)
		}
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
	escaped, err := json.Marshal(string(payload))
	if err != nil {
		t.Fatal(err)
	}
	for _, value := range []string{pushFixtureEndpoint, base64.RawURLEncoding.EncodeToString(f.key.PublicKey().Bytes()),
		base64.RawURLEncoding.EncodeToString(f.auth), string(payload), string(escaped[1 : len(escaped)-1]),
		posted.header.Get("Authorization"), "synthetic-provider-response-canary", "Private fixture title"} {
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
	f.executor(t)(f.database.Pool.Exec(t.Context(), `UPDATE sessions SET revoked_at = $2 WHERE id = $1`, f.session, f.now))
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
	endpoints := []string{
		"http://fcm.googleapis.com/local",
		"https://fcm.googleapis.com:8443/local",
		"https://@fcm.googleapis.com/local",
		"https://fcm.googleapis.com/" + strings.Repeat("x", 2048),
		"https://unlisted.example.test/local",
		"https://fcm.googleapis.com.example.test/local",
	}
	for index, endpoint := range endpoints {
		if index > 0 {
			f.register(t, f.session)
		}
		var id domain.PushSubscriptionID
		if err := f.database.Pool.QueryRow(t.Context(), `SELECT id FROM push_subscriptions WHERE session_id = $1`, f.session).Scan(&id); err != nil {
			t.Fatal(err)
		}
		unsafe, err := f.cipher.SealForPushSubscription(id, core.PushSubscriptionEndpoint, []byte(endpoint))
		if err != nil {
			t.Fatal(err)
		}
		f.executor(t)(f.database.Pool.Exec(t.Context(), `UPDATE push_subscriptions SET endpoint = $2 WHERE id = $1`, id, unsafe))
		f.pushFanOut(t, domain.PushEvent{
			Kind: domain.EventLessonMoved, Recipient: hex.EncodeToString(f.student[:]),
			Lesson: hex.EncodeToString(f.lesson[:]), Revision: 1,
		}, "push:"+core.NewRandomID())
		f.run(t)
		if dead := f.number(t, `SELECT count(*) FROM outbox WHERE kind = 'push.send' AND status = 'dead' AND last_error_code = 'endpoint_refused'`); dead != index+1 {
			t.Fatalf("refused send rows = %d, want %d", dead, index+1)
		}
		if got := f.number(t, `SELECT count(*) FROM push_subscriptions`); got != 0 || len(posts) != 0 {
			t.Fatalf("invalid endpoint was retained or used: rows=%d posts=%d", got, len(posts))
		}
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
	f.executor(t)(f.database.Pool.Exec(t.Context(), `INSERT INTO groups (id, tutor_id, name, colour, created_at, updated_at)
		VALUES ($1, $2, 'Private group', 'moss', $3, $3)`, group, f.tutor, f.now))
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
	if err := f.store.Repositories().Push.StoreSeriesOperation(t.Context(), operation, members); err != nil {
		t.Fatal(err)
	}
	f.pushFanOut(t, domain.PushEvent{
		Kind: domain.EventLessonSeriesChanged, Recipient: hex.EncodeToString(f.student[:]), Operation: hex.EncodeToString(operation[:]),
	}, "push:series-fixture")
	if _, err := f.queue.Cleanup(t.Context(), f.now); err != nil {
		t.Fatal(err)
	}
	if count := f.number(t, `SELECT count(*) FROM push_series_operations`); count != 1 {
		t.Fatalf("target sets with an open fan-out = %d", count)
	}
	f.run(t)
	if _, err := f.queue.Cleanup(t.Context(), f.now); err != nil {
		t.Fatal(err)
	}
	if count := f.number(t, `SELECT count(*) FROM push_series_operations`); count != 0 {
		t.Fatalf("target sets with no open push rows = %d", count)
	}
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

func (f *deliveryFixture) moveSend(t *testing.T) outbox.Claim {
	t.Helper()
	f.pushFanOut(t, domain.PushEvent{
		Kind: domain.EventLessonMoved, Recipient: hex.EncodeToString(f.student[:]),
		Lesson: hex.EncodeToString(f.lesson[:]), Revision: 1,
	}, "push:move-fixture")
	fanOut := f.claimOne(t, domain.KindPushFanOut)
	reason, err := f.delivery.Perform(t.Context(), fanOut.Row, f.now)
	if err != nil || reason != domain.DoneSent {
		t.Fatalf("fan-out result = %s, %v", reason, err)
	}
	if err := f.queue.Complete(t.Context(), fanOut, reason, f.now); err != nil {
		t.Fatal(err)
	}
	return f.claimOne(t, domain.KindPushSend)
}

func (f *deliveryFixture) claimOne(t *testing.T, kind domain.OutboxKind) outbox.Claim {
	t.Helper()
	claimed, err := f.queue.Claim(t.Context(), domain.LanePush, 2, f.now)
	if err != nil || len(claimed) != 1 || claimed[0].Row.Kind != kind {
		t.Fatalf("could not claim one row of kind %s: count=%d err=%v", kind, len(claimed), err)
	}
	return claimed[0]
}

type pushAuthorizationBarrier struct {
	sender   notifications.PushSender
	prepared chan struct{}
	release  chan struct{}
}

func (b pushAuthorizationBarrier) Prepare(endpoint string, payload, receiverKey, auth []byte, now time.Time) (domain.PushAttempt, error) {
	prepared, err := b.sender.Prepare(endpoint, payload, receiverKey, auth, now)
	if err != nil {
		return nil, err
	}
	close(b.prepared)
	select {
	case <-b.release:
		return prepared, nil
	case <-time.After(5 * time.Second):
		return nil, errors.New("authorization barrier timed out")
	}
}

type pushRun struct {
	reason domain.OutboxDoneReason
	err    error
}

func awaitPushBarrier(t *testing.T, barrier <-chan struct{}) {
	t.Helper()
	select {
	case <-barrier:
	case <-time.After(5 * time.Second):
		t.Fatal("push did not reach its test barrier")
	}
}

func awaitPushRun(t *testing.T, result <-chan pushRun) pushRun {
	t.Helper()
	select {
	case outcome := <-result:
		return outcome
	case <-time.After(5 * time.Second):
		t.Fatal("push did not finish")
		return pushRun{}
	}
}

func TestPushChecksSessionAndLeaseAfterPreparing(t *testing.T) {
	t.Parallel()
	for _, cause := range []string{"revoked session", "expired lease", "reclaimed lease"} {
		t.Run(cause, func(t *testing.T) {
			posts := make(chan struct{}, 1)
			peer := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				posts <- struct{}{}
				w.WriteHeader(http.StatusAccepted)
			}))
			defer peer.Close()
			f := newDeliveryFixture(t, peer)
			claim := f.moveSend(t)
			barrier := pushAuthorizationBarrier{sender: f.options.Sender, prepared: make(chan struct{}), release: make(chan struct{})}
			f.options.Sender = barrier
			outcome := make(chan pushRun, 1)
			delivery := notifications.NewPushDelivery(f.options)
			go func() {
				reason, err := delivery.Perform(t.Context(), claim.Row, f.now)
				outcome <- pushRun{reason: reason, err: err}
			}()
			awaitPushBarrier(t, barrier.prepared)
			if cause == "revoked session" {
				f.executor(t)(f.database.Pool.Exec(t.Context(), `UPDATE sessions SET revoked_at = $2 WHERE id = $1`, f.session, f.now))
			} else {
				f.executor(t)(f.database.Pool.Exec(t.Context(), `UPDATE outbox SET lease_expires_at = $2 WHERE id = $1`, claim.Row.ID, f.now))
				if cause == "reclaimed lease" {
					if err := f.queue.ReclaimExpired(t.Context(), f.now); err != nil {
						t.Fatal(err)
					}
					_ = f.claimOne(t, domain.KindPushSend)
				}
			}
			close(barrier.release)

			got := awaitPushRun(t, outcome)
			if got.err != nil || got.reason != domain.DoneObsolete || len(posts) != 0 {
				t.Fatalf("old attempt was not dropped: result=%s err=%v posts=%d", got.reason, got.err, len(posts))
			}
		})
	}
}

func TestDelayedGoneResponsePreservesAReplacementBinding(t *testing.T) {
	t.Parallel()
	started, release := make(chan struct{}), make(chan struct{})
	peer := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if _, err := io.Copy(io.Discard, r.Body); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		close(started)
		select {
		case <-release:
			w.WriteHeader(http.StatusGone)
		case <-r.Context().Done():
		}
	}))
	defer peer.Close()
	f := newDeliveryFixture(t, peer)
	claim := f.moveSend(t)
	outcome := make(chan pushRun, 1)
	go func() {
		reason, err := f.delivery.Perform(t.Context(), claim.Row, f.now)
		outcome <- pushRun{reason: reason, err: err}
	}()
	awaitPushBarrier(t, started)
	replacement := domain.SessionID{8}
	f.executor(t)(f.database.Pool.Exec(t.Context(), `INSERT INTO sessions (id, user_id, generation, refresh_hash, expires_at, last_used_at, created_at)
		VALUES ($1, $2, 1, $3, $4, $5, $5)`, replacement, f.student, make([]byte, 32), f.now.Add(24*time.Hour), f.now))
	f.register(t, replacement)
	close(release)

	got := awaitPushRun(t, outcome)
	if got.reason != domain.DoneObsolete || got.err != nil {
		t.Fatalf("delayed gone response: reason=%s err=%v", got.reason, got.err)
	}
	if count := f.number(t, `SELECT count(*) FROM push_subscriptions`); count != 1 {
		t.Fatalf("bindings left after the late response = %d, want only the replacement", count)
	}
	var committed domain.SessionID
	if err := f.database.Pool.QueryRow(t.Context(), `SELECT session_id FROM push_subscriptions`).Scan(&committed); err != nil ||
		committed != replacement {
		t.Fatal("the replacement session did not retain its subscription")
	}
}

func TestCancelledPushIsDroppedWhenTheFrozenRosterNoLongerGrantsVisibility(t *testing.T) {
	t.Parallel()
	posts := make(chan struct{}, 1)
	peer := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		posts <- struct{}{}
		w.WriteHeader(http.StatusAccepted)
	}))
	defer peer.Close()
	f := newDeliveryFixture(t, peer)
	exec := f.executor(t)
	exec(f.database.Pool.Exec(t.Context(), `INSERT INTO lesson_roster (lesson_id, student_id, lesson_starts_at, added_at)
		VALUES ($1, $2, $3, $4)`, f.lesson, f.student, f.now.Add(time.Hour), f.now))
	exec(f.database.Pool.Exec(t.Context(), `UPDATE lessons SET status = 'cancelled', cancelled_at = $2, cancel_cause = 'tutor' WHERE id = $1`,
		f.lesson, f.now))
	f.pushFanOut(t, domain.PushEvent{
		Kind: domain.EventLessonCancelled, Recipient: hex.EncodeToString(f.student[:]), Lesson: hex.EncodeToString(f.lesson[:]),
	}, "push:cancelled-fixture")
	fanOut := f.claimOne(t, domain.KindPushFanOut)
	reason, err := f.delivery.Perform(t.Context(), fanOut.Row, f.now)
	if err != nil || reason != domain.DoneSent {
		t.Fatalf("cancelled lesson fan-out result = %s, %v", reason, err)
	}
	if err := f.queue.Complete(t.Context(), fanOut, reason, f.now); err != nil {
		t.Fatal(err)
	}

	exec(f.database.Pool.Exec(t.Context(), `UPDATE relationships SET state = 'reclaim_pending' WHERE id = $1`, f.card))
	f.run(t)

	if got := f.number(t, `SELECT count(*) FROM outbox WHERE kind = 'push.send' AND done_reason = 'obsolete'`); got != 1 || len(posts) != 0 {
		t.Fatalf("hidden cancelled lesson result: obsolete=%d posts=%d", got, len(posts))
	}
}

func TestPushOutboxAppliesProviderDispositions(t *testing.T) {
	t.Parallel()
	for _, scenario := range []struct {
		name          string
		response      int
		priorAttempts int
		rowsLeft      int
		status        domain.OutboxStatus
		errorCode     string
	}{
		{"not found", http.StatusNotFound, 0, 0, domain.OutboxDone, ""},
		{"gone", http.StatusGone, 0, 0, domain.OutboxDone, ""},
		{"VAPID refused", http.StatusForbidden, 0, 1, domain.OutboxDead, "vapid_rejected"},
		{"retry after", http.StatusTooManyRequests, 0, 1, domain.OutboxPending, "provider_retry"},
		{"eighth attempt", http.StatusInternalServerError, 7, 1, domain.OutboxDead, "provider_retry"},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			peer := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set("Retry-After", "300")
				w.WriteHeader(scenario.response)
			}))
			defer peer.Close()
			f := newDeliveryFixture(t, peer)
			send := f.moveSend(t)
			f.executor(t)(f.database.Pool.Exec(t.Context(), `UPDATE outbox SET attempts = $2, lease_expires_at = $3 WHERE id = $1`,
				send.Row.ID, scenario.priorAttempts, f.now))
			if err := f.queue.ReclaimExpired(t.Context(), f.now); err != nil {
				t.Fatal(err)
			}
			f.run(t)
			rowsLeft := f.number(t, `SELECT count(*) FROM push_subscriptions`)
			updated, err := f.store.Repositories().Outbox.ByID(t.Context(), send.Row.ID)
			if err != nil || rowsLeft != scenario.rowsLeft || updated.Status != scenario.status {
				t.Fatalf("provider disposition: binding count=%d status=%s err=%v", rowsLeft, updated.Status, err)
			}
			errorCode := ""
			if updated.LastErrorCode != nil {
				errorCode = *updated.LastErrorCode
			}
			if errorCode != scenario.errorCode {
				t.Fatalf("outbox error code = %q, want %q", errorCode, scenario.errorCode)
			}
			if scenario.response == http.StatusTooManyRequests && !updated.NextAttemptAt.Equal(f.now.Add(5*time.Minute)) {
				t.Fatal("the retry was not delayed by Retry-After")
			}
		})
	}
}

func TestPushDropsExpiredEventsAndRetiresOldVAPIDBindings(t *testing.T) {
	t.Parallel()
	for _, cause := range []string{"expired event", "old VAPID key"} {
		t.Run(cause, func(t *testing.T) {
			posts := make(chan struct{}, 1)
			peer := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				posts <- struct{}{}
				w.WriteHeader(http.StatusAccepted)
			}))
			defer peer.Close()
			f := newDeliveryFixture(t, peer)
			send := f.moveSend(t)
			want := 1
			if cause == "expired event" {
				send.Row.CreatedAt = f.now.Add(-domain.PushEventTTL)
			} else {
				f.executor(t)(f.database.Pool.Exec(t.Context(), `UPDATE push_subscriptions SET vapid_key_id = $2 WHERE session_id = $1`,
					f.session, make([]byte, 32)))
				want = 0
			}
			reason, err := f.delivery.Perform(t.Context(), send.Row, f.now)
			if reason != domain.DoneObsolete || err != nil || len(posts) != 0 {
				t.Fatalf("ineligible attempt was not dropped: result=%s err=%v posts=%d", reason, err, len(posts))
			}
			if got := f.number(t, `SELECT count(*) FROM push_subscriptions`); got != want {
				t.Fatalf("remaining bindings = %d, want %d", got, want)
			}
		})
	}
}

func TestPushScheduleWritesOnlyTheFiveKinds(t *testing.T) {
	t.Parallel()
	peer := httptest.NewTLSServer(http.NotFoundHandler())
	defer peer.Close()
	f := newDeliveryFixture(t, peer)
	execute := f.executor(t)
	teacherSession := domain.SessionID{9}
	execute(f.database.Pool.Exec(t.Context(), `INSERT INTO sessions (id, user_id, generation, refresh_hash, expires_at, last_used_at, created_at)
		VALUES ($1, $2, 1, $3, $4, $5, $5)`, teacherSession, f.tutor, make([]byte, 32), f.now.Add(time.Hour), f.now))
	execute(f.database.Pool.Exec(t.Context(),
		`INSERT INTO lessons (id, tutor_id, relationship_id, title, starts_at, duration_minutes, status, timezone, created_at, updated_at)
		 VALUES ($1, $2, $3, 'Tomorrow lesson', $4, 60, 'scheduled', 'Europe/Moscow', $5, $5)`,
		domain.LessonID{10}, f.tutor, f.card, f.now.Add(24*time.Hour), f.now))
	options := f.schedule
	options.WebPush = true
	service := schedule.New(options)
	if count, err := schedule.NewJobs(service, schedule.DefaultJobSettings()).QueueReminders(t.Context(), f.now); err != nil || count != 2 {
		t.Fatalf("expected both reminder producers, got %d, %v", count, err)
	}

	teacher := domain.TutorActor{UserID: f.tutor, SessionID: teacherSession}
	title := "An updated fixture lesson"
	renamed, err := service.EditLesson(t.Context(), teacher, f.lesson, schedule.LessonEdit{
		Scope: domain.ScopeThis, Version: 1, Title: &title,
	})
	if err != nil || len(renamed.Lessons) != 1 {
		t.Fatalf("rename lesson: %v", err)
	}
	zone, err := time.LoadLocation("Europe/Moscow")
	if err != nil {
		t.Fatal(err)
	}
	movedTo := f.now.In(zone).Add(2 * time.Hour)
	movedDate := movedTo.Format("2006-01-02")
	movedStart := movedTo.Format("15:04")
	moved, err := service.EditLesson(t.Context(), teacher, f.lesson, schedule.LessonEdit{
		Scope: domain.ScopeThis, Version: renamed.Lessons[0].Version, Date: &movedDate, Start: &movedStart,
	})
	if err != nil || len(moved.Lessons) != 1 {
		t.Fatalf("move lesson: %v", err)
	}
	if _, err := service.CancelLesson(t.Context(), teacher, f.lesson, schedule.LessonCancellation{
		Scope: domain.ScopeThis, Version: moved.Lessons[0].Version,
	}); err != nil {
		t.Fatal(err)
	}

	next := f.now.In(zone).AddDate(0, 0, 10)
	occurrences := int16(2)
	series, err := service.CreateLessons(t.Context(), teacher, schedule.NewLesson{
		RelationshipID: &f.card, Title: "A fixture series", Date: next.Format("2006-01-02"),
		Start: "12:00", DurationMinutes: 60, Count: &occurrences, Weekdays: []int16{int16(domain.ISOWeekday(next.Weekday()))},
	})
	if err != nil || len(series.Lessons) == 0 {
		t.Fatalf("create series: %v", err)
	}
	first := series.Lessons[0]
	newStart := "13:00"
	if _, err := service.EditLesson(t.Context(), teacher, first.ID, schedule.LessonEdit{
		Scope: domain.ScopeFollowing, Version: first.Version, Start: &newStart,
	}); err != nil {
		t.Fatal(err)
	}

	rows, err := f.database.Pool.Query(t.Context(), `SELECT payload->>'kind', payload->>'recipient' FROM outbox WHERE kind = 'push.fan_out'`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	type eventAudience struct {
		kind domain.OutboxKind
		user string
	}
	tutor, student := hex.EncodeToString(f.tutor[:]), hex.EncodeToString(f.student[:])
	want := map[eventAudience]int{
		{domain.EventLessonReminder1h, tutor}: 1, {domain.EventLessonReminder1h, student}: 1,
		{domain.EventLessonReminder24h, tutor}: 1, {domain.EventLessonReminder24h, student}: 1,
		{domain.EventLessonMoved, student}: 1, {domain.EventLessonCancelled, student}: 1,
		{domain.EventLessonSeriesChanged, student}: 1,
	}
	for rows.Next() {
		var entry eventAudience
		if err := rows.Scan(&entry.kind, &entry.user); err != nil {
			t.Fatal(err)
		}
		if want[entry] != 1 {
			t.Fatalf("unexpected or repeated %s push audience", entry.kind)
		}
		delete(want, entry)
	}
	if err := rows.Err(); err != nil || len(want) != 0 {
		t.Fatalf("producer matrix missed %d audience entries, err=%v", len(want), err)
	}
}
