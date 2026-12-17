package startup_test

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"log/slog"
	"net/http"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
	"time"

	"ovc/backend/internal/adapters/clock"
	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/chat"
)

type sweepLink struct {
	student domain.UserID
	link    domain.RelationshipID
	channel domain.ChannelID
}

func seedSweepLink(t *testing.T, f *adminFixture, tutor domain.UserID, id byte, email string, state domain.RelationshipState) sweepLink {
	t.Helper()
	ctx := t.Context()
	now := clock.System{}.Now().UTC()
	account := domain.AccountUnverified
	if state == domain.RelationshipActive {
		account = domain.AccountActive
	}
	student := f.seed(t, id, domain.RoleStudent, account, email)
	if _, err := f.database.Pool.Exec(ctx, "UPDATE users SET unverified_since=$2 WHERE id=$1", student, now); err != nil {
		t.Fatal(err)
	}
	link := domain.RelationshipID{id}
	if _, err := f.database.Pool.Exec(ctx, insertInterimLink, link, tutor, student, string(state), now); err != nil {
		t.Fatal(err)
	}
	mirror := chat.Mirror{Random: core.CryptoRandom(), Logger: slog.New(slog.DiscardHandler)}
	if err := f.store.WithTx(ctx, func(repos repositories.Repositories) error {
		return mirror.Apply(ctx, repos, domain.PathLinking, chat.Audiences{Relationships: []domain.RelationshipID{link}}, now)
	}); err != nil {
		t.Fatal(err)
	}
	var channel domain.ChannelID
	if err := f.database.Pool.QueryRow(ctx, "SELECT id FROM channels WHERE relationship_id=$1", link).Scan(&channel); err != nil {
		t.Fatal(err)
	}
	return sweepLink{student: student, link: link, channel: channel}
}

func confirmSweepLink(t *testing.T, ctx context.Context, f *adminFixture, student domain.UserID) {
	t.Helper()
	now := clock.System{}.Now().UTC()
	raw, token, err := core.RandomToken(core.CryptoRandom(), domain.EmailTokenBytes)
	if err != nil {
		t.Fatal(err)
	}
	hash := sha256.Sum256(raw)
	request := repositories.NewEmailRequest{ID: domain.EmailRequestID{1}, UserID: student, Purpose: domain.EmailPurposeVerify, CreatedAt: now}
	tokens := f.store.Repositories().EmailTokens
	if err := tokens.CreateRequest(ctx, request); err != nil {
		t.Fatal(err)
	}
	if err := tokens.Create(ctx, repositories.NewEmailToken{
		ID: domain.EmailTokenID{1}, RequestID: request.ID, UserID: student, Purpose: request.Purpose, TokenHash: hash[:], CreatedAt: now, ExpiresAt: now.Add(time.Hour),
	}); err != nil {
		t.Fatal(err)
	}
	address := freeAddress(t)
	base := "http://" + address + "/api/v1"
	server, _ := startServer(t, ctx, []string{"OVC_DATABASE_URL=" + f.database.URL.Reveal(), "OVC_HTTP_ADDR=" + address})
	waitForStatus(t, ctx, base+"/health/ready")
	headers := map[string]string{"Content-Type": "application/json", "Origin": "https://ovc.example"}
	signedIn := call(t, ctx, http.MethodPost, base+"/auth/login", `{"email":"first@example.org","password":"operator test password"}`, headers)
	var session struct {
		Access string `json:"access_token"`
	}
	if err := json.Unmarshal([]byte(signedIn.body), &session); err != nil || session.Access == "" {
		t.Fatalf("student login: %d", signedIn.status)
	}
	headers["Authorization"] = "Bearer " + session.Access
	verified := call(t, ctx, http.MethodPost, base+"/auth/verify-email", `{"token":"`+token+`"}`, headers)
	signalErr := server.Process.Signal(syscall.SIGTERM)
	waitErr := server.Wait()
	if verified.status != http.StatusOK || signalErr != nil || waitErr != nil {
		t.Fatalf("confirmation: %d, signal %v, exit %v", verified.status, signalErr, waitErr)
	}
}

func watchSweepSignals(t *testing.T, ctx context.Context, f *adminFixture) func() {
	t.Helper()
	conn, err := f.database.Pool.Acquire(ctx)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(conn.Release)
	if _, err := conn.Exec(ctx, "LISTEN "+domain.SignalChannel); err != nil {
		t.Fatal(err)
	}
	return func() {
		t.Helper()
		marker := domain.EntitySignal{Users: []domain.UserID{{0xff}}, Entity: domain.EntityRelationship, ID: domain.EntityID{0xfe}}
		encoded, err := domain.EncodeSignal(marker)
		if err != nil {
			t.Fatal(err)
		}
		if err := f.store.Repositories().Signals.Entity(ctx, marker.Users, marker.Entity, marker.ID); err != nil {
			t.Fatal(err)
		}
		first, err := conn.Conn().WaitForNotification(ctx)
		if err != nil {
			t.Fatal(err)
		}
		if first.Payload != string(encoded) {
			t.Fatal("worker startup emitted a realtime signal before the sentinel")
		}
	}
}

func runSweepWorker(t *testing.T, ctx context.Context, f *adminFixture) string {
	t.Helper()
	worker := exec.CommandContext(ctx, filepath.Join(binaries, "worker"))
	worker.Env = withPublicURL([]string{"OVC_DATABASE_URL=" + f.database.URL.Reveal(), "OVC_LOG_LEVEL=debug"})
	output := newProcessOutput()
	worker.Stdout = output
	worker.Stderr = output
	if err := worker.Start(); err != nil {
		t.Fatal(err)
	}
	waitForLogged(t, ctx, output, "outbox.lane.started")
	waitForLogged(t, ctx, output, "job.run")
	signalErr := worker.Process.Signal(syscall.SIGTERM)
	waitErr := worker.Wait()
	if signalErr != nil || waitErr != nil {
		t.Fatalf("worker signal %v, exit %v", signalErr, waitErr)
	}
	return output.String()
}

func TestTheWorkerStartSweepSuspendsProvisionalMembers(t *testing.T) {
	t.Parallel()
	for name, confirm := range map[string]bool{"two unsuspended links": false, "one confirmed before startup": true} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			f := newAdminFixture(t)
			ctx, cancel := context.WithTimeout(t.Context(), 30*time.Second)
			defer cancel()
			tutor := f.seed(t, 1, domain.RoleTutor, domain.AccountActive, "tutor@example.org")
			first := seedSweepLink(t, f, tutor, 2, "first@example.org", domain.RelationshipProvisional)
			second := seedSweepLink(t, f, tutor, 3, "second@example.org", domain.RelationshipProvisional)
			active := seedSweepLink(t, f, tutor, 4, "active@example.org", domain.RelationshipActive)
			var lifted backfilledChannel
			if confirm {
				confirmSweepLink(t, ctx, f, first.student)
				lifted, _ = backfilled(t, f.database, "relationship_id", first.link)
			}
			for _, link := range []sweepLink{first, second} {
				if confirm && link == first {
					continue
				}
				result, err := f.database.Pool.Exec(ctx, `UPDATE channel_members SET suspended_since=NULL
 WHERE channel_id=$1 AND user_id=$2 AND suspended_since IS NOT NULL`, link.channel, link.student)
				if err != nil || result.RowsAffected() != 1 {
					t.Fatalf("prepare provisional membership: %v", err)
				}
			}
			checkSignals := watchSweepSignals(t, ctx, f)

			logs := runSweepWorker(t, ctx, f)

			checkSignals()
			beforeJobs, _, found := strings.Cut(logs, `"msg":"job.run"`)
			if !found {
				t.Fatal("no job ran")
			}
			beforeJobs, _, _ = strings.Cut(beforeJobs, `"msg":"outbox.lane.started"`)
			expected := 0
			for link, suspended := range map[sweepLink]bool{first: !confirm, second: true, active: false} {
				channel, found := backfilled(t, f.database, "relationship_id", link.link)
				got, listed := channel.members[link.student]
				if !found || !listed || got != suspended || channel.members[tutor] || len(channel.members) != 2 {
					t.Fatalf("unexpected membership for %s: %v", link.link, channel.members)
				}
				if suspended {
					expected++
					events := 0
					for line := range strings.SplitSeq(beforeJobs, "\n") {
						if strings.Contains(line, `"msg":"chat.member.suspended"`) && strings.Contains(line, `"channel_id":"`+link.channel.String()+`"`) &&
							strings.Contains(line, `"user_id":"`+link.student.String()+`"`) && strings.Contains(line, `"relationship_id":"`+link.link.String()+`"`) {
							events++
						}
					}
					if events != 1 {
						t.Errorf("expected one suspension before the first job for %s", link.channel)
					}
				}
			}
			if strings.Count(logs, `"msg":"chat.member.suspended"`) != expected {
				t.Errorf("expected %d suspension logs", expected)
			}
			if confirm {
				row, err := f.store.Repositories().Relationships.ForTutor(ctx, tutor, first.link)
				if err != nil {
					t.Fatal(err)
				}
				if suspended, listed := lifted.members[first.student]; !listed || suspended || row.State != domain.RelationshipActive || f.user(t, first.student).State != domain.AccountActive {
					t.Fatal("confirmation did not activate the link and lift its suspension")
				}
			}
		})
	}
}
