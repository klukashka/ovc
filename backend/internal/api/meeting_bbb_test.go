package api_test

import (
	"crypto/x509"
	"encoding/json"
	"encoding/xml"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"ovc/backend/internal/adapters/clock"
	"ovc/backend/internal/adapters/meeting"
	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/services/meetings"
)

func (h *authHarness) conferenceAPI(t *testing.T) (string, string, *atomic.Int32) {
	var creates atomic.Int32
	t.Helper()
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		id, valid := domain.ParseUUID[domain.ProviderMeetingID](req.URL.Query().Get("meetingID"))
		if !valid || (req.URL.Path != "/api/create" && req.URL.Path != "/api/getMeetingInfo") {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "text/xml")
		if req.URL.Path == "/api/create" {
			creates.Add(1)
		}
		body := struct {
			XMLName xml.Name `xml:"response"`
			Code    string   `xml:"returncode"`
			ID      string   `xml:"meetingID"`
			Created int64    `xml:"createTime"`
			Running bool     `xml:"running"`
			Count   int      `xml:"participantCount"`
		}{Code: "SUCCESS", ID: id.String(), Created: 101, Running: true, Count: 1}
		if err := xml.NewEncoder(w).Encode(body); err != nil {
			t.Error("cannot write the conference response")
		}
	}))
	t.Cleanup(server.Close)
	roots := x509.NewCertPool()
	roots.AddCert(server.Certificate())
	client, err := meeting.NewBigBlueButton(meeting.BigBlueButtonConfig{
		Endpoint: server.URL + "/api", PublicURL: publicOrigin, Secret: core.NewSecret(strings.Repeat("synthetic", 5)), Algorithm: meeting.ChecksumSHA256, Roots: roots, Logger: h.logger,
	})
	if err != nil {
		t.Fatal(err)
	}
	base := h.instance(t, func(d *meetings.LifecycleDependencies) {
		d.Provider = client
		d.Rooms = meetings.NewRooms(meetings.RoomDependencies{
			Store: h.store, Provider: client, Presentations: meetings.NoPresentations{}, Kind: domain.MeetingProviderBBB,
			Clock: h.clock, Random: h.random, Logger: h.logger, Monotonic: clock.System{}.Now, Timing: meetings.DefaultRoomTiming(),
		})
	})
	return base, server.URL, &creates
}

func TestBBBJoinThroughTheLessonAPI(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	parties := h.visibilityParties(t)
	lesson := oneToOneLesson(t, h, parties)
	other := h.studentToken(t, 11)
	base, origin, _ := h.conferenceAPI(t)
	join := func(token string) response {
		result, err := h.trySendTo(base, http.MethodPost, lessonRoute(lesson, "join"), token)
		if err != nil {
			t.Fatal(err)
		}
		return result
	}

	early := join(parties.studentToken)
	tutor := join(parties.tutorToken)
	outside := join(other)
	student := join(parties.studentToken)

	if early.status != http.StatusConflict || outside.status != http.StatusNotFound || strings.Contains(early.body, origin) || strings.Contains(outside.body, origin) {
		t.Fatal("a refused join must not disclose the provider address")
	}
	room := h.currentRoom(t, lesson)
	for role, result := range map[string]response{"MODERATOR": tutor, "VIEWER": student} {
		var answer joinAnswer
		if result.status != http.StatusOK || result.headers.Get("Cache-Control") != "no-store" || json.Unmarshal([]byte(result.body), &answer) != nil || answer.EmbedAllowed {
			t.Fatalf("invalid lesson join response for %s: %d", role, result.status)
		}
		link, err := url.Parse(answer.URL)
		if err != nil || !strings.HasPrefix(answer.URL, origin+"/api/join?") || link.Query().Get("role") != role || link.Query().Get("meetingID") != room.ID.String() || link.Query().Get("createTime") != "101" || link.Query().Get("checksum") == "" {
			t.Fatalf("wrong conference ticket for %s", role)
		}
	}
}

func TestBBBDelayedHintAfterRestart(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	parties := h.visibilityParties(t)
	lesson, _, old := h.liveWithRoom(t, parties)
	oldKey := h.routingKey(t, lesson)
	_ = decodeJoin(t, h.restartCall(t, parties.tutorToken, lesson))
	current := h.currentRoom(t, lesson)
	key := h.routingKey(t, lesson)
	h.at(t, h.now(t).Add(domain.MeetingHintMinimumAge))

	stale := h.hint(t, oldKey)
	repeated := h.hint(t, oldKey)
	staleChecks := h.hintRows(t)
	valid := h.hint(t, key)
	currentChecks := h.hintRows(t)
	h.tick(t)

	if old.ID == current.ID || oldKey == key || current.ID != h.currentRoom(t, lesson).ID {
		t.Fatal("restart must replace the routing key and keep the replacement open")
	}
	if staleChecks != 0 || currentChecks != 1 {
		t.Fatalf("unexpected checks for old and current hints: %d, %d", staleChecks, currentChecks)
	}
	for _, got := range []response{stale, repeated, valid} {
		if got.status != http.StatusOK || got.body != "" || got.headers.Get("Cache-Control") != "no-store" {
			t.Fatal("a meeting hint must return an empty non-cacheable acknowledgement")
		}
	}
}

func TestBBBMissingHintAtLessonDeadline(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	parties := h.visibilityParties(t)
	lesson, _, room := h.liveWithRoom(t, parties)
	if err := h.provider.EndMeeting(t.Context(), room); err != nil {
		t.Fatal(err)
	}

	deadline := firstLessonEnd.Add(domain.LessonEndGrace)
	h.tickAt(t, deadline)
	h.tickAt(t, deadline.Add(time.Minute))
	tutor := accessToken(t, h.login(t, tutorEmail, accountPassword))

	if h.lessonState(t, lesson) != "ended" || h.roomLesson(t, tutor, lesson).RoomOpen ||
		h.providerRooms(t) != 0 || h.unsettled(t) != 0 {
		t.Fatal("the status job did not settle an absent room without a provider hint")
	}
}

func TestBBBLateHintsAfterSettlement(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	parties := h.visibilityParties(t)
	lesson, _, room := h.liveWithRoom(t, parties)
	key := h.routingKey(t, lesson)
	if err := h.provider.EndMeeting(t.Context(), room); err != nil {
		t.Fatal(err)
	}
	deadline := firstLessonEnd.Add(domain.LessonEndGrace)
	h.tickAt(t, deadline)
	h.tickAt(t, deadline.Add(time.Minute))
	path := "/api/v1/integrations/bbb/" + key + "/ended?recordingmarks=false"

	first := h.send(t, http.MethodGet, path, "", nil)
	repeated := h.send(t, http.MethodGet, path, "", nil)
	pending := h.hintRows(t)
	h.tickAt(t, deadline.Add(2*time.Minute))

	for _, got := range []response{first, repeated} {
		if got.status != http.StatusOK || got.body != "" || got.headers.Get("Cache-Control") != "no-store" {
			t.Fatal("a late hint was not acknowledged privately")
		}
	}
	if pending != 0 || h.hintRows(t) != 0 || h.meetingCount(t, lesson) != 1 || h.lessonState(t, lesson) != "ended" || h.unsettled(t) != 0 {
		t.Fatal("a repeated hint disturbed the settled lesson")
	}
}

func TestBBBHostGroupReentry(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	parties := h.visibilityParties(t)
	lesson := groupLesson(t, h, parties)
	base, _, creates := h.conferenceAPI(t)
	path := lessonRoute(lesson, "join")

	first, err := h.trySendTo(base, http.MethodPost, path, parties.tutorToken)
	again, againErr := h.trySendTo(base, http.MethodPost, path, parties.tutorToken)
	student, studentErr := h.trySendTo(base, http.MethodPost, path, parties.studentToken)

	if err != nil || againErr != nil || studentErr != nil || first.status != http.StatusOK ||
		again.status != http.StatusOK || student.status != http.StatusOK || creates.Load() != 1 || h.meetingCount(t, lesson) != 1 {
		t.Fatal("the exclusive group slot must permit reentry without a second create")
	}
}

func TestBBBHostUnknownRoomBlocksCreate(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	parties := h.visibilityParties(t)
	lesson := oneToOneLesson(t, h, parties)
	base, _, creates := h.conferenceAPI(t)
	_, err := h.database.Pool.Exec(t.Context(), `INSERT INTO meeting_recovery
	(provider_meeting_id, provider, origin, create_state, dispatched_at, created_at, updated_at)
	VALUES (gen_random_uuid(), 'bbb', 'legacy', 'uncertain', $1, $1, $1)`, h.now(t))
	if err != nil {
		t.Fatal(err)
	}
	if _, err = h.database.Pool.Exec(t.Context(), "UPDATE meeting_recovery_capacity SET unsettled = 1"); err != nil {
		t.Fatal(err)
	}

	got, joinErr := h.trySendTo(base, http.MethodPost, lessonRoute(lesson, "join"), parties.tutorToken)

	if joinErr != nil || creates.Load() != 0 || h.meetingCount(t, lesson) != 0 {
		t.Fatal("an unknown room must prevent dispatch and reservation")
	}
	expectRefusal(t, "an unknown host reservation", got, http.StatusServiceUnavailable, "service_unavailable")
}
