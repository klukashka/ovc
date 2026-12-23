package startup

import (
	"bytes"
	"crypto/x509"
	"encoding/xml"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"ovc/backend/internal/adapters/clock"
	"ovc/backend/internal/adapters/meeting"
	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/meetings"
	"ovc/backend/internal/services/outbox"
	"ovc/backend/internal/testdb"
)

type localConference struct {
	mu          sync.Mutex
	id          domain.ProviderMeetingID
	ended       bool
	generation  int64
	client      *http.Client
	unavailable bool
}

func (c *localConference) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	c.mu.Lock()
	defer c.mu.Unlock()
	q := r.URL.Query()
	id, valid := domain.ParseUUID[domain.ProviderMeetingID](q.Get("meetingID"))
	if c.unavailable || !valid || q.Get("checksum") == "" {
		w.WriteHeader(http.StatusServiceUnavailable)
		return
	}

	switch r.URL.Path {
	case "/bigbluebutton/api/create":
		if (c.id != (domain.ProviderMeetingID{}) && !c.ended) || q.Get("record") != "false" || q.Get("autoStartRecording") != "false" || q.Get("allowStartStopRecording") != "false" {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		c.id = id
		c.ended = false
		c.generation++
	case "/bigbluebutton/api/join":
		if c.ended || c.id != id || q.Get("createTime") != strconv.FormatInt(c.generation, 10) {
			w.WriteHeader(http.StatusGone)
			return
		}
		w.WriteHeader(http.StatusNoContent)
		return
	case "/bigbluebutton/api/getMeetingInfo":
		if c.ended || c.id != id {
			writeBBBResponse(w, conferenceResponse{Code: "FAILED", Key: "notFound"})
			return
		}
	case "/bigbluebutton/api/end":
		if c.id != id || c.ended {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		c.ended = true
		writeBBBResponse(w, conferenceResponse{Code: "SUCCESS", Key: "sentEndMeetingRequest"})
		return
	default:
		w.WriteHeader(http.StatusNotFound)
		return
	}
	writeBBBResponse(w, conferenceResponse{Code: "SUCCESS", ID: id.String(), Created: c.generation, Running: true, Count: 1})
}

type conferenceResponse struct {
	XMLName xml.Name `xml:"response"`
	Code    string   `xml:"returncode"`
	Key     string   `xml:"messageKey,omitempty"`
	ID      string   `xml:"meetingID,omitempty"`
	Created int64    `xml:"createTime,omitempty"`
	Running bool     `xml:"running,omitempty"`
	Count   int      `xml:"participantCount,omitempty"`
}

func writeBBBResponse(w http.ResponseWriter, body conferenceResponse) {
	w.Header().Set("Content-Type", "text/xml")
	if err := xml.NewEncoder(w).Encode(body); err != nil {
		panic("local conference response failed: " + core.ErrorKind(err))
	}
}

func localConfig(t *testing.T, conference *localConference) meeting.BigBlueButtonConfig {
	t.Helper()
	server := httptest.NewTLSServer(conference)
	t.Cleanup(server.Close)
	conference.generation = 100
	conference.client = server.Client()
	conference.client.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	roots := x509.NewCertPool()
	roots.AddCert(server.Certificate())
	return meeting.BigBlueButtonConfig{Endpoint: server.URL + "/bigbluebutton/api", PublicURL: "https://ovc.example", Secret: core.NewSecret(strings.Repeat("synthetic", 5)), Algorithm: meeting.ChecksumSHA256, Roots: roots, Logger: slog.New(slog.DiscardHandler)}
}

func requireVideoOK(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

func videoRandom() core.RandomSource {
	data := make([]byte, 1024)
	for i := range data {
		data[i] = byte(i%256) ^ byte(i/256)
	}
	return bytes.NewReader(data)
}

func videoActor(t *testing.T, repos repositories.Repositories, now time.Time, role domain.Role, id byte) meetings.Actor {
	t.Helper()
	actor := meetings.Actor{Role: role, UserID: domain.UserID{id}, SessionID: domain.SessionID{id}}
	requireVideoOK(t, repos.Users.Create(t.Context(), repositories.NewUser{
		ID: actor.UserID, Role: role, State: domain.AccountActive, Email: fmt.Sprintf("account%d@example.test", id),
		EmailVerifiedAt: &now, PasswordHash: "$argon2id$v=19$m=19456,t=2,p=1$" + strings.Repeat("a", 64), Name: "Participant", Language: domain.LanguageEnglish,
		Timezone: "UTC", Theme: domain.ThemeSystem, ConsentVersion: "test", ConsentAt: now, CreatedAt: now,
	}))
	if role == domain.RoleTutor {
		profile := repositories.NewTutorProfile{UserID: actor.UserID, FileQuotaBytes: 1, RecordingQuotaBytes: 1, CreatedAt: now}
		requireVideoOK(t, repos.TutorProfiles.Create(t.Context(), profile, bytes.NewReader(bytes.Repeat([]byte{id}, 8))))
	}
	requireVideoOK(t, repos.Sessions.Create(t.Context(), repositories.NewSession{ID: actor.SessionID, UserID: actor.UserID, RefreshHash: bytes.Repeat([]byte{id}, 32), ExpiresAt: now.Add(time.Hour), CreatedAt: now}))
	return actor
}

type videoFixture struct {
	api, worker    MeetingServices
	tutor, student meetings.Actor
	lesson         domain.LessonID
	repos          repositories.Repositories
	now            time.Time
}

func newVideoFixture(t *testing.T, config meeting.BigBlueButtonConfig) videoFixture {
	t.Helper()
	db := testdb.New(t)
	repos := repositories.NewStore(db.Pool).Repositories()
	now := time.Date(2030, 1, 1, 10, 0, 0, 0, time.UTC)
	source := clock.NewShared(db.Pool)
	_, err := source.Set(t.Context(), now)
	requireVideoOK(t, err)
	f := videoFixture{now: now, repos: repos, lesson: domain.LessonID{4}, tutor: videoActor(t, repos, now, domain.RoleTutor, 1), student: videoActor(t, repos, now, domain.RoleStudent, 2)}
	card := domain.RelationshipID{3}
	_, err = db.Pool.Exec(t.Context(), `INSERT INTO relationships (id,tutor_id,student_id,state,display_name,colour,linked_at,created_at,updated_at)
 VALUES ($1,$2,$3,'active','Student','clay',$4,$4,$4)`, card, f.tutor.UserID, f.student.UserID, now)
	requireVideoOK(t, err)
	requireVideoOK(t, repos.Lessons.Create(t.Context(), repositories.NewLessons{TutorID: f.tutor.UserID, RelationshipID: &card, Title: "Private lesson", DurationMinutes: 60, Timezone: "UTC", Now: now, Items: []repositories.NewLessonItem{{ID: f.lesson, StartsAt: now}}}))
	for _, target := range []*MeetingServices{&f.api, &f.worker} {
		client, err := meeting.NewBigBlueButton(config)
		requireVideoOK(t, err)
		settings := core.Settings{MeetingProvider: core.MeetingProviderBBB, JWTSecret: core.NewSecret(strings.Repeat("test", 10))}
		*target, err = composeMeetings(config.Logger, settings, &core.Database{Pool: db.Pool}, source, videoRandom(), client, meetings.NoPresentations{}, nil)
		requireVideoOK(t, err)
	}
	return f
}

func cleanupJob(t *testing.T, row repositories.StoredMeetingRecovery) outbox.Row {
	t.Helper()
	if row.CycleOutboxID == nil {
		t.Fatal("missing cleanup cycle")
	}
	return outbox.Row{ID: *row.CycleOutboxID, Kind: domain.KindMeetingCleanup}
}

func TestBBBLocalLessonAndWorker(t *testing.T) {
	c := &localConference{}
	config := localConfig(t, c)
	f := newVideoFixture(t, config)
	ctx := t.Context()

	tutor, err := f.api.Lifecycle.Join(ctx, f.tutor, f.lesson)
	requireVideoOK(t, err)
	student, err := f.api.Lifecycle.Join(ctx, f.student, f.lesson)
	requireVideoOK(t, err)
	room, err := f.repos.Meetings.Current(ctx, f.lesson)
	requireVideoOK(t, err)
	requireVideoOK(t, f.api.Lifecycle.End(ctx, f.tutor, f.lesson))
	row, err := f.repos.MeetingRecovery.ByProviderID(ctx, room.ProviderMeetingID)
	requireVideoOK(t, err)
	job := cleanupJob(t, row)

	outcome, err := f.worker.recovery.Cleanup(ctx, job, f.now)
	requireVideoOK(t, err)
	endedTutor := videoEntryStatus(t, c, config, tutor, "MODERATOR")
	endedStudent := videoEntryStatus(t, c, config, student, "VIEWER")

	if endedTutor != http.StatusGone || endedStudent != http.StatusGone {
		t.Fatal("ended meeting still accepts a join ticket")
	}
	if f.api.TestRoom != nil || f.worker.TestRoom != nil || room.Provider != domain.MeetingProviderBBB || row.Provider != domain.MeetingProviderBBB || outcome.Settlement != domain.MeetingRecoverySettledConfirmedEnd {
		t.Fatal("wrong provider or unconfirmed end")
	}
	for role, ticket := range map[string]meetings.JoinTicket{"MODERATOR": tutor, "VIEWER": student} {
		u, parseErr := url.Parse(ticket.Link.Reveal())
		if parseErr != nil || ticket.EmbedAllowed || !strings.HasPrefix(ticket.Link.Reveal(), config.Endpoint+"/join?") || u.Query().Get("role") != role || u.Query().Get("createTime") != "101" || u.Query().Get("meetingID") != room.ProviderMeetingID.String() {
			t.Fatal("invalid join ticket for " + role)
		}
	}
}

func TestBBBRefusesStudentsOutsideTheLesson(t *testing.T) {
	conference := &localConference{}
	f := newVideoFixture(t, localConfig(t, conference))
	other := videoActor(t, f.repos, f.now, domain.RoleStudent, 5)
	ctx := t.Context()

	early, earlyErr := f.api.Lifecycle.Join(ctx, f.student, f.lesson)
	_, err := f.api.Lifecycle.Join(ctx, f.tutor, f.lesson)
	requireVideoOK(t, err)
	outside, outsideErr := f.api.Lifecycle.Join(ctx, other, f.lesson)

	if !errors.Is(earlyErr, meetings.ErrLessonNotLive) || early.Link.Reveal() != "" {
		t.Fatal("a student must wait for the tutor")
	}
	if !errors.Is(outsideErr, meetings.ErrNotFound) || outside.Link.Reveal() != "" {
		t.Fatal("an unrelated student must not receive a ticket")
	}
}

func TestBBBUnavailableDoesNotIssueTicket(t *testing.T) {
	f := newVideoFixture(t, localConfig(t, &localConference{unavailable: true}))

	ticket, err := f.api.Lifecycle.Join(t.Context(), f.tutor, f.lesson)

	if !errors.Is(err, meetings.ErrProviderUnavailable) || !ticket.Link.IsZero() {
		t.Fatalf("expected unavailable without a ticket, got %v", err)
	}
}

func TestBBBIsolatedServices(t *testing.T) {
	db := testdb.New(t)
	logger := slog.New(slog.DiscardHandler)
	for _, process := range []core.Process{core.ProcessAPI, core.ProcessWorker} {
		for _, tc := range []struct {
			name          string
			embed         *core.Switch
			missingSecret bool
			wantError     bool
		}{
			{name: "enabled"},
			{name: "embedding", embed: &core.Switch{}, wantError: true},
			{name: "missing-secret", missingSecret: true, wantError: true},
		} {
			t.Run(string(process)+"/"+tc.name, func(t *testing.T) {
				settings := core.Settings{
					MeetingProvider: core.MeetingProviderBBB,
					PublicURL:       core.BetaMeetingPublicURL,
					Clock:           core.ClockSystem,
					JWTSecret:       core.NewSecret(strings.Repeat("test", 10)),
				}
				if !tc.missingSecret {
					settings.BBBSecret = core.NewSecret(strings.Repeat("synthetic", 5))
				}

				video, err := NewMeetingServices(t.Context(), logger, settings, &core.Database{Pool: db.Pool}, clock.System{}, videoRandom(), process, tc.embed)

				if (err != nil) != tc.wantError {
					t.Fatal("unexpected startup result")
				}
				if err == nil && (video.Lifecycle == nil || video.TestRoom != nil) {
					t.Fatal("invalid service boundary")
				}
			})
		}
	}
}

func TestBBBProcessBoundary(t *testing.T) {
	config := localConfig(t, &localConference{})
	client, err := meeting.NewBigBlueButton(config)
	requireVideoOK(t, err)
	settings := core.Settings{MeetingProvider: core.MeetingProviderBBB, JWTSecret: core.NewSecret(strings.Repeat("test", 10))}
	config.Secret = core.Secret{}

	_, missing := meeting.NewBigBlueButton(config)
	_, ordinary := NewMeetingServices(t.Context(), config.Logger, settings, nil, clock.System{}, videoRandom(), core.ProcessAPI, nil)
	_, worker := NewMeetingServices(t.Context(), config.Logger, settings, nil, clock.System{}, videoRandom(), core.ProcessWorker, nil)
	_, embedded := composeMeetings(config.Logger, settings, &core.Database{}, clock.System{}, videoRandom(), client, meetings.NoPresentations{}, &core.Switch{})
	settings.TestControl = true
	_, guarded := composeMeetings(config.Logger, settings, &core.Database{}, clock.System{}, videoRandom(), client, meetings.NoPresentations{}, nil)
	settings.TestControl = false
	settings.MeetingProvider = core.MeetingProviderFake
	_, mismatch := composeMeetings(config.Logger, settings, &core.Database{}, clock.System{}, videoRandom(), client, meetings.NoPresentations{}, nil)

	if missing == nil || ordinary == nil || worker == nil || embedded == nil || guarded == nil || mismatch == nil {
		t.Fatal("unsafe BBB configuration admitted")
	}
}

func videoEntryStatus(t *testing.T, c *localConference, config meeting.BigBlueButtonConfig, ticket meetings.JoinTicket, role string) int {
	t.Helper()
	raw := ticket.Link.Reveal()
	u, err := url.Parse(raw)
	if err != nil || !strings.HasPrefix(raw, config.Endpoint+"/join?") || u.Query().Get("role") != role || ticket.EmbedAllowed {
		t.Fatal("unexpected ticket")
	}
	req, err := http.NewRequestWithContext(t.Context(), http.MethodGet, raw, nil)
	if err != nil {
		t.Fatal("invalid local request")
	}
	res, err := c.client.Do(req)
	if err != nil {
		t.Fatal("local entry failed")
	}
	requireVideoOK(t, res.Body.Close())
	return res.StatusCode
}

func TestBBBRestartReplacesBothTickets(t *testing.T) {
	c := &localConference{}
	config := localConfig(t, c)
	f := newVideoFixture(t, config)
	ctx := t.Context()
	tutor, err := f.api.Lifecycle.Join(ctx, f.tutor, f.lesson)
	requireVideoOK(t, err)
	student, err := f.api.Lifecycle.Join(ctx, f.student, f.lesson)
	requireVideoOK(t, err)

	originalTutor := videoEntryStatus(t, c, config, tutor, "MODERATOR")
	originalStudent := videoEntryStatus(t, c, config, student, "VIEWER")
	before, err := f.repos.Meetings.Current(ctx, f.lesson)
	requireVideoOK(t, err)
	replacement, err := f.api.Lifecycle.Restart(ctx, f.tutor, f.lesson)
	requireVideoOK(t, err)
	fresh, err := f.api.Lifecycle.Join(ctx, f.student, f.lesson)
	requireVideoOK(t, err)
	after, err := f.repos.Meetings.Current(ctx, f.lesson)
	requireVideoOK(t, err)
	oldTutor := videoEntryStatus(t, c, config, tutor, "MODERATOR")
	oldStudent := videoEntryStatus(t, c, config, student, "VIEWER")
	newTutor := videoEntryStatus(t, c, config, replacement, "MODERATOR")
	newStudent := videoEntryStatus(t, c, config, fresh, "VIEWER")

	if before.ProviderMeetingID == after.ProviderMeetingID || before.CreateTime == nil || after.CreateTime == nil || *before.CreateTime == *after.CreateTime {
		t.Fatal("room generation reused")
	}
	if originalTutor != http.StatusNoContent || originalStudent != http.StatusNoContent || newTutor != http.StatusNoContent || newStudent != http.StatusNoContent {
		t.Fatal("current ticket rejected")
	}
	if oldTutor != http.StatusGone || oldStudent != http.StatusGone {
		t.Fatal("previous ticket not rejected")
	}
}
