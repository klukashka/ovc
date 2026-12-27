package startup_test

import (
	"context"
	"crypto/ecdh"
	"crypto/rand"
	"encoding/base64"
	"net/http"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
	"time"

	"ovc/backend/internal/adapters/clock"
	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/testdb"
)

func webPushAPISettings(t *testing.T) []string {
	t.Helper()
	pair, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	return []string{"OVC_WEB_PUSH=on", "OVC_WEB_PUSH_PUBLIC_KEY=" + base64.RawURLEncoding.EncodeToString(pair.PublicKey().Bytes())}
}

func TestPushStartupGuard(t *testing.T) {
	t.Parallel()
	enabled := webPushAPISettings(t)
	for _, scenario := range []struct {
		name, assignment, message string
	}{
		{"production name", "OVC_DATABASE_URL=postgres://ovc@127.0.0.1:1/ovc_prod", "the database name must end in _test or _dev"},
		{"non-loopback host", "OVC_DATABASE_URL=postgres://ovc@192.0.2.1:1/ovc_test", "the database host must be loopback or a Unix socket"},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			env := append(append([]string{}, enabled...), scenario.assignment)

			result := runBinary(t, "api", env)

			if result.exitCode != 1 || !strings.Contains(result.stderr, "OVC_WEB_PUSH=on refused: "+scenario.message) {
				t.Fatalf("expected Web Push startup refusal, got exit %d", result.exitCode)
			}
		})
	}
}

func TestPushStartupGuardRefusesPrivateKeyEvenWhenOff(t *testing.T) {
	t.Parallel()
	privateMaterial := core.NewRandomID()
	env := []string{unreachableDatabase, "OVC_WEB_PUSH=off", "OVC_WEB_PUSH_PRIVATE_KEY=" + privateMaterial}

	result := runBinary(t, "api", env, "check-settings")

	if result.exitCode != 1 || result.stdout != "" || !strings.Contains(result.stderr, "OVC_WEB_PUSH_PRIVATE_KEY") ||
		strings.Contains(result.stderr, privateMaterial) {
		t.Fatalf("API private key refusal did not match its contract, exit %d", result.exitCode)
	}
}

func TestPushStartupGuardAcceptsTestDatabase(t *testing.T) {
	t.Parallel()
	holdProcessSlotAfterParallel(t)
	database := testdb.New(t)
	address := freeAddress(t)
	env := append(webPushAPISettings(t), "OVC_DATABASE_URL="+database.URL.Reveal(), "OVC_HTTP_ADDR="+address, "OVC_WEB_PUSH_PRIVATE_KEY_FILE="+t.TempDir()+"/absent")
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	server, output := startServer(t, ctx, withRequestLogs(env))

	waitForStatus(t, ctx, "http://"+address+"/api/v1/health/ready")
	ready := call(t, ctx, http.MethodGet, "http://"+address+"/api/v1/health/ready", "", nil)
	push := call(t, ctx, http.MethodGet, "http://"+address+"/api/v1/push/subscription", "", nil)
	signalErr := server.Process.Signal(syscall.SIGTERM)
	waitErr := server.Wait()

	if ready.status != http.StatusOK || push.status != http.StatusUnauthorized || signalErr != nil || waitErr != nil {
		t.Fatalf("push-enabled API on a test database: ready %d, push %d, signal %v, exit %v", ready.status, push.status, signalErr, waitErr)
	}
	if unanswered := answeredElsewhere(output.String(), ready, push); len(unanswered) != 0 {
		t.Fatalf("another process answered the requests %v", unanswered)
	}
}

func TestPushWorkerStartupRefusesNonlocalDatabases(t *testing.T) {
	t.Parallel()
	path := filepath.Join(t.TempDir(), "push-key")
	public, err := core.GenerateWebPushKey(path)
	if err != nil {
		t.Fatal(err)
	}
	for _, scenario := range []struct {
		name       string
		assignment string
		reason     string
	}{
		{"production name", "OVC_DATABASE_URL=postgres://ovc@127.0.0.1:1/ovc_prod", "the database name must end in _test or _dev"},
		{"non-loopback host", "OVC_DATABASE_URL=postgres://ovc@192.0.2.1:1/ovc_test", "the database host must be loopback or a Unix socket"},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			result := runBinary(t, "worker", []string{
				scenario.assignment, "OVC_MAIL_BACKEND=sink", "OVC_WEB_PUSH=on", "OVC_WEB_PUSH_PUBLIC_KEY=" + public,
				"OVC_WEB_PUSH_PRIVATE_KEY_FILE=" + path, "OVC_WEB_PUSH_CONTACT=mailto:notifications@example.test",
			})
			if result.exitCode != 1 || !strings.Contains(result.stderr, "OVC_WEB_PUSH=on refused: "+scenario.reason) {
				t.Fatalf("worker refused with unexpected result (exit %d)", result.exitCode)
			}
		})
	}
}

func TestPushAdminPrintsOnlyThePublicKey(t *testing.T) {
	t.Parallel()
	file := filepath.Join(t.TempDir(), "push-key")
	generated := runBinary(t, "ovc-admin", nil, "push", "generate-keys", file)
	if _, err := domain.ParsePushPublicKey(strings.TrimSuffix(generated.stdout, "\n")); err != nil ||
		generated.exitCode != 0 || generated.stderr != "" {
		t.Fatalf("unexpected generate-keys output (exit %d)", generated.exitCode)
	}
	existing := runBinary(t, "ovc-admin", nil, "push", "generate-keys", file)
	if existing.exitCode == 0 || existing.stdout != "" {
		t.Fatalf("generate-keys accepted an existing file (exit %d)", existing.exitCode)
	}
}

func TestWorkerWithPushOffClearsStoredSubscriptions(t *testing.T) {
	t.Parallel()
	f := newAdminFixture(t)
	user := f.seed(t, 1, domain.RoleStudent, domain.AccountActive, "offline-push@example.test")
	session := domain.SessionID{2}
	now := (clock.System{}).Now()
	if _, err := f.database.Pool.Exec(t.Context(), `INSERT INTO sessions (id, user_id, generation, refresh_hash, expires_at, last_used_at, created_at)
		VALUES ($1, $2, 1, $3, $4, $5, $5)`, session, user, make([]byte, 32), now.Add(time.Hour), now); err != nil {
		t.Fatal(err)
	}
	if err := f.store.Repositories().Push.Create(t.Context(), repositories.NewPushSubscription{
		ID: domain.PushSubscriptionID{3}, UserID: user, SessionID: session, EndpointHash: make([]byte, 32),
		Endpoint: []byte{1}, P256dh: []byte{2}, Auth: []byte{3}, PushService: domain.PushServiceGoogle,
		VapidKeyID: make([]byte, 32), CreatedAt: now,
	}); err != nil {
		t.Fatal(err)
	}

	ctx, cancel := context.WithTimeout(t.Context(), 20*time.Second)
	defer cancel()
	output := runSweepWorker(t, ctx, f)

	var count int
	if err := f.database.Pool.QueryRow(t.Context(), `SELECT count(*) FROM push_subscriptions`).Scan(&count); err != nil || count != 0 {
		t.Fatalf("push subscriptions after the off worker starts: %d, err=%v", count, err)
	}
	if strings.Contains(output, `"lane":"push"`) {
		t.Fatal("the off worker started a push lane")
	}
}
