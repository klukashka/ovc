package api_test

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"errors"
	"io"
	"math/big"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/adapters/clock"
	"ovc/backend/internal/api"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/services/meetings"
)

type confirmedWhiteboardPeer struct {
	server *httptest.Server
	client *http.Client
}

func whiteboardTestBridge(t *testing.T, h *authHarness, lifecycle *meetings.Lifecycle) confirmedWhiteboardPeer {
	t.Helper()
	public, secret, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	now := clock.System{}.Now()
	cert := &x509.Certificate{
		SerialNumber: big.NewInt(1), DNSNames: []string{"ovc-meet-whiteboards"},
		NotBefore: now.Add(-time.Minute), NotAfter: now.Add(time.Hour),
		KeyUsage: x509.KeyUsageDigitalSignature | x509.KeyUsageCertSign, BasicConstraintsValid: true, IsCA: true,
		ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageClientAuth},
	}
	der, err := x509.CreateCertificate(rand.Reader, cert, cert, public, secret)
	if err != nil {
		t.Fatal(err)
	}
	parsed, err := x509.ParseCertificate(der)
	if err != nil {
		t.Fatal(err)
	}
	roots := x509.NewCertPool()
	roots.AddCert(parsed)
	server := httptest.NewUnstartedServer(api.NewWhiteboardBridge(lifecycle, h.files, h.logger))
	server.TLS = &tls.Config{MinVersion: tls.VersionTLS13, ClientAuth: tls.VerifyClientCertIfGiven, ClientCAs: roots}
	server.StartTLS()
	t.Cleanup(server.Close)
	serverRoots := x509.NewCertPool()
	serverRoots.AddCert(server.Certificate())
	transport := &http.Transport{TLSClientConfig: &tls.Config{
		MinVersion: tls.VersionTLS13, RootCAs: serverRoots,
		Certificates: []tls.Certificate{{Certificate: [][]byte{der}, PrivateKey: secret}},
	}}
	t.Cleanup(transport.CloseIdleConnections)
	return confirmedWhiteboardPeer{
		server: server, client: &http.Client{Transport: transport, Timeout: 10 * time.Second},
	}
}

func whiteboardCall(t *testing.T, peer confirmedWhiteboardPeer, route string, payload map[string]json.RawMessage) response {
	t.Helper()
	encoded, err := json.Marshal(payload)
	if err != nil {
		t.Fatal(err)
	}
	request, err := http.NewRequestWithContext(context.Background(), http.MethodPost,
		peer.server.URL+"/internal/whiteboards/"+route, bytes.NewReader(encoded))
	if err != nil {
		t.Fatal(err)
	}
	request.Header.Set("Content-Type", "application/json")
	answer, err := peer.client.Do(request)
	if err != nil {
		t.Fatal(err)
	}
	body, err := io.ReadAll(answer.Body)
	if err := errors.Join(err, answer.Body.Close()); err != nil {
		t.Fatal(err)
	}
	if answer.Header.Get("Cache-Control") != "no-store" {
		t.Fatal("whiteboard response may be cached")
	}
	return response{status: answer.StatusCode, body: string(body), headers: answer.Header}
}

func whiteboardField[T interface {
	string | domain.ProviderCreateTime
}](t *testing.T, value T) json.RawMessage {
	t.Helper()
	encoded, err := json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}
	return encoded
}

func boardLifecycle(h *authHarness) *meetings.Lifecycle {
	timing := meetings.DefaultRoomTiming()
	rooms := meetings.NewRooms(meetings.RoomDependencies{
		Store: h.store, Provider: h.provider, Presentations: meetings.NoPresentations{}, Kind: domain.MeetingProviderFake,
		Clock: h.clock, Random: h.random, Logger: h.logger, Monotonic: clock.System{}.Now, Timing: timing,
	})
	return meetings.NewLifecycle(meetings.LifecycleDependencies{
		Rooms: rooms, Store: h.store, Provider: h.provider, Clock: h.clock, Random: h.random, Keys: h.keys,
		Logger: h.logger, Enabled: true, BoardSessions: true, ProviderCall: timing.ProviderCall,
	})
}

func tutorBoardProof(t *testing.T, h *authHarness, apiURL, token, lesson string) map[string]json.RawMessage {
	t.Helper()
	joined, err := h.trySendTo(apiURL, http.MethodPost, lessonRoute(lesson, "join"), token)
	if err != nil {
		t.Fatal(err)
	}
	decodeJoin(t, joined)
	var ticket struct {
		BoardProof string `json:"board_proof"`
	}
	if err := json.Unmarshal([]byte(joined.body), &ticket); err != nil || ticket.BoardProof == "" {
		t.Fatal("the tutor join did not issue a board proof")
	}
	room := h.currentRoom(t, lesson)
	current, err := h.store.Repositories().Meetings.Current(context.Background(), lessonUUID(t, lesson))
	if err != nil {
		t.Fatal(err)
	}
	principal, err := h.accounts.Authenticate(context.Background(), token)
	if err != nil {
		t.Fatal(err)
	}
	participant, err := h.store.Repositories().Whiteboards.Participant(context.Background(), current.ID, principal.SessionID)
	if err != nil {
		t.Fatal(err)
	}
	return map[string]json.RawMessage{
		"meeting": whiteboardField(t, room.ID.String()), "participant": whiteboardField(t, participant.ParticipantID.String()),
		"browser_proof": whiteboardField(t, ticket.BoardProof),
		"create_time":   whiteboardField(t, room.CreateTime),
	}
}

func TestWhiteboardBridgePersistsForANewLessonAndRefusesOtherScopes(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	h.at(t, firstLessonStart.Add(-5*time.Minute))
	parties := h.visibilityParties(t)
	first := groupLesson(t, h, parties)
	second := groupLesson(t, h, parties)
	lifecycle := boardLifecycle(h)
	options := h.options
	options.Meetings = lifecycle
	apiURL := h.serve(t, options)
	peer := whiteboardTestBridge(t, h, lifecycle)
	payload := tutorBoardProof(t, h, apiURL, parties.tutorToken, first)
	snapshot, err := os.ReadFile("testdata/whiteboard-editor-v1.json")
	if err != nil {
		t.Fatal(err)
	}
	payload["title"] = whiteboardField(t, "First board")
	payload["snapshot"] = snapshot

	ambiguous := bytes.Replace(snapshot, []byte(`"props":{`), []byte(`"props":{},"Props":{`), 1)
	payload["snapshot"] = ambiguous
	rejected := whiteboardCall(t, peer, "save", payload)
	payload["snapshot"] = snapshot
	if rejected.status != http.StatusUnprocessableEntity {
		t.Fatalf("ambiguous editor property returned %d", rejected.status)
	}
	saved := whiteboardCall(t, peer, "save", payload)
	if saved.status != http.StatusOK {
		t.Fatalf("save returned %d", saved.status)
	}
	var metadata struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal([]byte(saved.body), &metadata); err != nil || metadata.ID == "" {
		t.Fatal("save returned no board identifier")
	}
	library := h.send(t, http.MethodGet, "/api/v1/library/whiteboards", "", jsonCall(parties.tutorToken))
	student := h.send(t, http.MethodGet, "/api/v1/library/whiteboards", "", jsonCall(parties.studentToken))
	otherTutor, otherToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 81, "other-whiteboard@example.test")
	other := h.send(t, http.MethodGet, "/api/v1/library/whiteboards", "", jsonCall(otherToken))
	if library.status != http.StatusOK || !bytes.Contains([]byte(library.body), []byte(metadata.ID)) ||
		student.status != http.StatusNotFound || other.status != http.StatusOK || bytes.Contains([]byte(other.body), []byte(metadata.ID)) {
		t.Fatalf("library scopes returned %d, %d, %d", library.status, student.status, other.status)
	}
	ordinaryDownload, _ := h.addressOf(t, parties.tutorToken, metadata.ID, "")
	ordinaryUpload := h.libraryUpload(t, parties.tutorToken, domain.ContextWhiteboard, "fixture.ovcboard", snapshot)
	if ordinaryDownload.status != http.StatusNotFound || ordinaryUpload.status != http.StatusUnprocessableEntity {
		t.Fatalf("ordinary attachment routes returned download %d and upload %d", ordinaryDownload.status, ordinaryUpload.status)
	}
	h.joined(t, parties.studentToken, first)
	viewer := boardRoomActor(t, h, parties.studentToken)
	studentParticipant := h.participantOf(t, first, viewer.UserID)
	payload["board"] = whiteboardField(t, metadata.ID)
	delete(payload, "snapshot")
	delete(payload, "title")
	viewerProof := map[string]json.RawMessage{
		"meeting": payload["meeting"], "create_time": payload["create_time"], "board": payload["board"],
		"participant": whiteboardField(t, studentParticipant.String()), "browser_proof": payload["browser_proof"],
	}

	withoutProof := map[string]json.RawMessage{
		"meeting": payload["meeting"], "create_time": payload["create_time"], "board": payload["board"],
		"participant": payload["participant"], "browser_proof": whiteboardField(t, strings.Repeat("A", 43)),
	}
	unpaired := whiteboardCall(t, peer, "open", withoutProof)
	if unpaired.status != http.StatusNotFound {
		t.Fatalf("a room session without the browser proof returned %d", unpaired.status)
	}
	viewerOpen := whiteboardCall(t, peer, "open", viewerProof)
	h.shareStudentWith(t, otherTutor, parties.student)
	otherLesson := h.lessonOfSecondTutor(t, otherTutor, otherToken, parties.student)
	otherProof := tutorBoardProof(t, h, apiURL, otherToken, otherLesson)
	otherProof["board"] = payload["board"]
	otherOpen := whiteboardCall(t, peer, "open", otherProof)
	if otherOpen.status != http.StatusNotFound {
		t.Fatalf("another confirmed tutor in their own room received %d", otherOpen.status)
	}
	h.mustAnswer(t, h.endCall(t, otherToken, otherLesson), http.StatusOK)
	withoutCertificate := whiteboardCall(t, confirmedWhiteboardPeer{server: peer.server, client: peer.server.Client()}, "open", payload)
	ended := h.endCall(t, parties.tutorToken, first)
	staleOpen := whiteboardCall(t, peer, "open", payload)
	h.at(t, h.now(t).Add(time.Minute))
	h.drainMeetingCleanup(t)
	next := tutorBoardProof(t, h, apiURL, parties.tutorToken, second)
	next["board"] = payload["board"]
	opened := whiteboardCall(t, peer, "open", next)

	if ended.status != http.StatusOK || viewerOpen.status != http.StatusNotFound || withoutCertificate.status != http.StatusForbidden ||
		staleOpen.status != http.StatusNotFound || opened.status != http.StatusOK || !bytes.Equal(bytes.TrimSpace([]byte(opened.body)), snapshot) {
		t.Fatalf("end %d, viewer %d, unauthenticated peer %d, stale %d, new room %d", ended.status, viewerOpen.status,
			withoutCertificate.status, staleOpen.status, opened.status)
	}
	key := h.storageKeyOf(t, metadata.ID)
	if !h.objectExists(t, key) {
		t.Fatal("the uploaded whiteboard is missing from object storage")
	}
	h.mustAnswer(t, h.endCall(t, parties.tutorToken, second), http.StatusOK)
	h.at(t, h.now(t).Add(time.Minute))
	h.drainMeetingCleanup(t)
	h.mustAnswer(t, h.deleteMe(t, parties.tutorToken, accountPassword), http.StatusNoContent)
	purgeAt := h.now(t).Add(domain.DeletedAccountRetention + time.Hour)
	h.at(t, purgeAt)
	count, err := h.purger.PurgeDeleted(t.Context(), purgeAt)
	h.tick(t)

	if err != nil || count != 1 || h.objectExists(t, key) ||
		h.countRows(t, "SELECT count(*) FROM quota_charges WHERE attachment_id=$1::uuid", metadata.ID) != 0 ||
		h.countRows(t, "SELECT count(*) FROM whiteboards WHERE attachment_id=$1::uuid", metadata.ID) != 0 {
		t.Fatalf("whiteboard purge count %d: %v", count, err)
	}
}

func anotherTutorsWhiteboardCopy(method string) denialCase {
	return func(t *testing.T, h *authHarness) (response, response) {
		t.Helper()
		h.at(t, firstLessonStart.Add(-5*time.Minute))
		parties := h.visibilityParties(t)
		lesson := groupLesson(t, h, parties)
		lifecycle := boardLifecycle(h)
		options := h.options
		options.Meetings = lifecycle
		apiURL := h.serve(t, options)
		peer := whiteboardTestBridge(t, h, lifecycle)
		snapshot, err := os.ReadFile("testdata/whiteboard-editor-v1.json")
		if err != nil {
			t.Fatal(err)
		}
		proof := tutorBoardProof(t, h, apiURL, parties.tutorToken, lesson)
		proof["title"] = whiteboardField(t, "A tutor's board")
		proof["snapshot"] = snapshot
		saved := whiteboardCall(t, peer, "save", proof)
		h.mustAnswer(t, saved, http.StatusOK)
		original := decodeLibrary[struct {
			ID string `json:"id"`
		}](t, saved)
		proof["board"] = whiteboardField(t, original.ID)
		delete(proof, "title")
		delete(proof, "snapshot")
		opened := whiteboardCall(t, peer, "open", proof)
		h.mustAnswer(t, opened, http.StatusOK)
		copyID := opened.headers.Get("X-OVC-Board-Id")
		if copyID == "" || copyID == original.ID {
			t.Fatal("the fixture did not create a separate lesson copy")
		}

		body := ""
		if method == http.MethodPut {
			encoded, err := json.Marshal(whiteboardEditFixture{Revision: 1, Title: "Foreign edit", Snapshot: snapshot})
			if err != nil {
				t.Fatal(err)
			}
			body = string(encoded)
		}
		_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 83, "foreign-board@example.test")
		path := "/api/v1/library/whiteboards/"
		return h.send(t, method, path+copyID, body, jsonCall(token)),
			h.send(t, method, path+randomCardID, body, jsonCall(token))
	}
}

type whiteboardEditFixture struct {
	Revision int64           `json:"revision"`
	Title    string          `json:"title"`
	Snapshot json.RawMessage `json:"snapshot"`
}

func TestLibraryWhiteboardEditsKeepTheirIdentityAndRefuseStaleSaves(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	h.at(t, firstLessonStart.Add(-5*time.Minute))
	parties := h.visibilityParties(t)
	first := groupLesson(t, h, parties)
	second := groupLesson(t, h, parties)
	lifecycle := boardLifecycle(h)
	options := h.options
	options.Meetings = lifecycle
	apiURL := h.serve(t, options)
	peer := whiteboardTestBridge(t, h, lifecycle)

	snapshot, err := os.ReadFile("testdata/whiteboard-editor-v1.json")
	if err != nil {
		t.Fatal(err)
	}
	proof := tutorBoardProof(t, h, apiURL, parties.tutorToken, first)
	proof["title"] = whiteboardField(t, "Library original")
	proof["snapshot"] = snapshot
	saved := whiteboardCall(t, peer, "save", proof)
	h.mustAnswer(t, saved, http.StatusOK)
	metadata := decodeLibrary[struct {
		ID string `json:"id"`
	}](t, saved)
	path := "/api/v1/library/whiteboards/" + metadata.ID
	changed := bytes.Replace(snapshot, []byte("Page 1"), []byte("Edited page 1"), 1)
	if bytes.Equal(changed, snapshot) {
		t.Fatal("the fixture has no text to edit")
	}
	request, err := json.Marshal(whiteboardEditFixture{Revision: 1, Title: "Edited original", Snapshot: changed})
	if err != nil {
		t.Fatal(err)
	}
	_, otherToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 81, "other-editor@example.test")
	_, unverifiedToken := h.signedInAs(t, domain.RoleTutor, domain.AccountUnverified, 82, "unverified-editor@example.test")

	student := h.send(t, http.MethodPut, path, string(request), jsonCall(parties.studentToken))
	other := h.send(t, http.MethodGet, path, "", jsonCall(otherToken))
	unverified := h.send(t, http.MethodGet, path, "", jsonCall(unverifiedToken))
	edited := h.send(t, http.MethodPut, path, string(request), jsonCall(parties.tutorToken))
	stale := h.send(t, http.MethodPut, path, string(request), jsonCall(parties.tutorToken))
	original := h.send(t, http.MethodGet, path, "", jsonCall(parties.tutorToken))
	h.mustAnswer(t, h.endCall(t, parties.tutorToken, first), http.StatusOK)
	h.at(t, h.now(t).Add(time.Minute))
	h.drainMeetingCleanup(t)
	next := tutorBoardProof(t, h, apiURL, parties.tutorToken, second)
	next["board"] = whiteboardField(t, metadata.ID)
	opened := whiteboardCall(t, peer, "open", next)

	h.mustAnswer(t, student, http.StatusNotFound)
	h.mustAnswer(t, other, http.StatusNotFound)
	h.mustAnswer(t, unverified, http.StatusForbidden)
	h.mustAnswer(t, edited, http.StatusOK)
	h.mustAnswer(t, stale, http.StatusConflict)
	h.mustAnswer(t, original, http.StatusOK)
	h.mustAnswer(t, opened, http.StatusOK)
	reopened := decodeLibrary[struct {
		Revision int64           `json:"revision"`
		Title    string          `json:"title"`
		Snapshot json.RawMessage `json:"snapshot"`
	}](t, original)
	if original.headers.Get("Cache-Control") != "no-store" || reopened.Revision != 2 || reopened.Title != "Edited original" {
		t.Fatal("the original is not protected or has the wrong revision")
	}
	repeated := whiteboardCall(t, peer, "open", next)
	h.mustAnswer(t, repeated, http.StatusOK)
	if h.countRows(t, "SELECT count(*) FROM whiteboards WHERE copied_from_id=$1::uuid", metadata.ID) != 1 {
		t.Fatal("opening the same board twice did not retain exactly one copy for the lesson")
	}
	list := h.send(t, http.MethodGet, "/api/v1/library/whiteboards", "", jsonCall(parties.tutorToken))
	h.mustAnswer(t, list, http.StatusOK)
	entries := decodeLibrary[struct {
		Items []struct {
			ID     string `json:"id"`
			IsCopy bool   `json:"is_copy"`
		} `json:"items"`
	}](t, list)
	var copyID string
	for _, entry := range entries.Items {
		if entry.IsCopy {
			copyID = entry.ID
		}
	}
	if copyID == "" || copyID == metadata.ID {
		t.Fatal("the lesson copy has no separate board identity")
	}
	if h.countRows(t, "SELECT count(DISTINCT attachment_id) FROM whiteboards WHERE id=$1::uuid OR copied_from_id=$1::uuid", metadata.ID) != 1 {
		t.Fatal("the unedited lesson copy did not share the stored snapshot")
	}
	charge := h.countRows(t, "SELECT file_usage_bytes FROM tutor_profiles WHERE user_id=$1::uuid", parties.tutor.String())
	h.setQuota(t, parties.tutor, int64(charge), int64(charge))
	smaller, err := json.Marshal(whiteboardEditFixture{
		Revision: 2, Title: "Smaller original",
		Snapshot: json.RawMessage(`{"version":1,"pages":[{"content":{"shapes":[],"rootShapeIds":[],"assets":[]}}]}`),
	})
	if err != nil {
		t.Fatal(err)
	}
	pinned := h.send(t, http.MethodPut, path, string(smaller), jsonCall(parties.tutorToken))
	h.mustAnswer(t, pinned, http.StatusInsufficientStorage)
	h.setQuota(t, parties.tutor, 1_000_000, int64(charge))
	copyChanged := bytes.Replace(changed, []byte("Edited page 1"), []byte("Only in the lesson copy"), 1)
	copyEdit, err := json.Marshal(whiteboardEditFixture{Revision: 1, Title: "Edited lesson copy", Snapshot: copyChanged})
	if err != nil {
		t.Fatal(err)
	}
	h.mustAnswer(t, h.send(t, http.MethodPut, "/api/v1/library/whiteboards/"+copyID, string(copyEdit), jsonCall(parties.tutorToken)), http.StatusOK)
	stillOriginal := h.send(t, http.MethodGet, path, "", jsonCall(parties.tutorToken))
	h.mustAnswer(t, stillOriginal, http.StatusOK)
	if stillOriginal.body != original.body {
		t.Fatal("editing the lesson copy changed the original")
	}
	copyPath := "/api/v1/library/whiteboards/" + copyID
	deleteCopy := func(token, boardPath string) int {
		return h.send(t, http.MethodDelete, boardPath, "", jsonCall(token)).status
	}
	if deleteCopy(otherToken, copyPath) != http.StatusNotFound ||
		deleteCopy(parties.studentToken, copyPath) != http.StatusNotFound ||
		deleteCopy(parties.tutorToken, path) != http.StatusNotFound {
		t.Fatal("a non-owner or the owner of an original could use copy deletion")
	}
	if deleteCopy(parties.tutorToken, copyPath) != http.StatusNoContent ||
		deleteCopy(parties.tutorToken, copyPath) != http.StatusNotFound {
		t.Fatal("deleting the owned copy did not free its identifier exactly once")
	}
	if h.countRows(t, "SELECT count(*) FROM whiteboards WHERE copied_from_id=$1::uuid", metadata.ID) != 0 ||
		h.countRows(t, "SELECT count(*) FROM attachment_references WHERE ref_kind='whiteboard' AND ref_id=$1::uuid", copyID) != 0 {
		t.Fatal("the deleted copy still consumes a slot or references its snapshot")
	}
	afterDeletion := h.send(t, http.MethodGet, path, "", jsonCall(parties.tutorToken))
	h.mustAnswer(t, afterDeletion, http.StatusOK)
	if afterDeletion.body != original.body {
		t.Fatal("deleting a copy changed its original")
	}
	charge = h.countRows(t, "SELECT file_usage_bytes FROM tutor_profiles WHERE user_id=$1::uuid", parties.tutor.String())
	h.setQuota(t, parties.tutor, int64(charge), int64(charge))
	reduced := h.send(t, http.MethodPut, path, string(smaller), jsonCall(parties.tutorToken))
	h.mustAnswer(t, reduced, http.StatusOK)
	usage := h.countRows(t, "SELECT file_usage_bytes FROM tutor_profiles WHERE user_id=$1::uuid", parties.tutor.String())
	if usage >= charge {
		t.Fatalf("shrinking the only reference did not free quota: before %d, after %d", charge, usage)
	}
	if !bytes.Equal(reopened.Snapshot, changed) || !bytes.Equal(bytes.TrimSpace([]byte(opened.body)), changed) {
		t.Fatal("the editor or the next lesson lost the editable objects")
	}
}
