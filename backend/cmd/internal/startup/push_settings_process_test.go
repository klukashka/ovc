package startup_test

import (
	"context"
	"crypto/ecdh"
	"crypto/rand"
	"encoding/base64"
	"net/http"
	"strings"
	"syscall"
	"testing"
	"time"

	"ovc/backend/internal/core"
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
