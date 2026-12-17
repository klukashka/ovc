package files

import (
	"bytes"
	"encoding/hex"
	"errors"
	"image/png"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"ovc/backend/internal/domain"
)

func previewStart() time.Time {
	return time.Date(2026, time.December, 17, 12, 0, 0, 0, time.UTC)
}

func TestPreviewRefusesInvalidPageFrames(t *testing.T) {
	for _, tc := range []struct {
		name  string
		frame []byte
	}{
		{"page count", []byte{0, 0, 0, 81}},
		{"page size", []byte{0, 0, 0, 1, 0, 128, 0, 1}},
		{"invalid PNG", []byte{0, 0, 0, 1, 0, 0, 0, 4, 1, 2, 3, 4}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			source := bytes.NewReader(tc.frame)

			_, err := readPreviewPages(source, previewStart)

			if !errors.Is(err, ErrUnsupported) {
				t.Fatalf("want unsupported preview, got %v", err)
			}
		})
	}
}

func TestPreviewQueueDeduplicatesWhileFull(t *testing.T) {
	w := previewWorker{now: previewStart, queue: make(chan previewTask, 1), pending: make(map[domain.AttachmentID]bool)}
	job := previewTask{attachment: domain.AttachmentID{1}}
	w.lookup(job, 1)

	_, duplicate := w.lookup(job, 1)
	_, other := w.lookup(previewTask{attachment: domain.AttachmentID{2}}, 1)

	if duplicate != http.StatusAccepted || other != http.StatusServiceUnavailable || len(w.queue) != 1 {
		t.Fatalf("unexpected queue results %d, %d, depth %d", duplicate, other, len(w.queue))
	}
}

func sharedPreview(t *testing.T, now func() time.Time) (*previewWorker, previewTask, domain.UserID, func()) {
	t.Helper()
	h := newUploadProtocolFixture(t)
	tutor, _ := h.tutor(t)
	job := previewTask{viewer: domain.UserID{21}, program: domain.ProgramID{22}, lesson: domain.ProgramLessonID{23}, material: domain.MaterialID{24}, attachment: domain.AttachmentID{25}}
	_, err := h.database.Pool.Exec(t.Context(), `WITH student AS (
 INSERT INTO users (id, role, state, email, email_verified_at, password_hash, name, language, timezone, theme, consent_version, consent_at, unverified_since, created_at, updated_at)
 SELECT $1, 'student', 'active', 'student@example.org', email_verified_at, password_hash, 'Student', language, timezone, theme, consent_version, consent_at, unverified_since, created_at, updated_at
 FROM users WHERE id=$2 RETURNING id
), card AS (
 INSERT INTO relationships (id, tutor_id, student_id, state, display_name, colour, linked_at, created_at, updated_at)
 SELECT $3, $2, id, 'active', 'Student', 'moss', $4, $4, $4 FROM student RETURNING id, student_id
), program AS (
 INSERT INTO programs (id, tutor_id, relationship_id) SELECT $5, $2, id FROM card RETURNING id
), lesson AS (
 INSERT INTO program_lessons (program_id, id, tutor_id, position, title, body)
 SELECT id, $6, $2, 1, 'Lesson', '' FROM program RETURNING program_id, id
), publication AS (
 INSERT INTO program_publications (program_id, lesson_id, source_version, title, body, published_at)
 SELECT program_id, id, 1, 'Lesson', '', $4 FROM lesson RETURNING program_id, lesson_id
), audience AS (
 INSERT INTO program_readers (program_id, lesson_id, tutor_id, relationship_id, student_id)
 SELECT program_id, lesson_id, $2, card.id, student_id FROM publication CROSS JOIN card
), attachment AS (
 INSERT INTO attachments (id, uploader_id, context, quota_tutor_id, storage_key, filename, media_type, size_bytes, sha256, state, created_at, updated_at)
 VALUES ($7, $2, 'library', $2, 'library/preview', 'preview.pdf', 'application/pdf', 1, sha256('x'), 'bound', $4, $4) RETURNING id
), material AS (
 INSERT INTO materials (id, tutor_id, title, normalised_title, attachment_id, created_at, updated_at)
 SELECT $8, $2, 'Preview', 'preview', id, $4, $4 FROM attachment RETURNING id, attachment_id
)
INSERT INTO program_materials (program_id, lesson_id, material_id, attachment_id, title, position, published)
SELECT program_id, lesson_id, material.id, attachment_id, 'Preview', 1, published
FROM publication CROSS JOIN material CROSS JOIN (VALUES (true), (false)) AS revisions(published)`,
		job.viewer, tutor.UserID, domain.RelationshipID{26}, h.now, job.program, job.lesson, job.attachment, job.material)
	if err != nil {
		t.Fatal(err)
	}
	revoke := func() {
		t.Helper()
		if _, err := h.database.Pool.Exec(t.Context(), "DELETE FROM program_readers WHERE program_id=$1 AND lesson_id=$2 AND student_id=$3", job.program, job.lesson, job.viewer); err != nil {
			t.Fatal(err)
		}
	}
	w := &previewWorker{service: h.service, now: now, queue: make(chan previewTask, 1), pending: make(map[domain.AttachmentID]bool), results: make(map[domain.AttachmentID]previewResult)}
	return w, job, tutor.UserID, revoke
}

func previewRequest(t *testing.T, w *previewWorker, job previewTask) *httptest.ResponseRecorder {
	t.Helper()
	path := "/" + job.viewer.String() + "/" + job.program.String() + "/" + job.lesson.String() + "/" + job.material.String() + "/1"
	response := httptest.NewRecorder()
	w.ServeHTTP(response, httptest.NewRequestWithContext(t.Context(), http.MethodGet, path, nil))
	return response
}

func queuedPreview(w *previewWorker) (previewTask, bool) {
	select {
	case job := <-w.queue:
		return job, true
	default:
		return previewTask{}, false
	}
}

func TestPreviewRevokedBeforeBuildDoesNotBlockAnotherReader(t *testing.T) {
	t.Parallel()
	start := previewStart()
	now := start
	w, student, tutorID, revoke := sharedPreview(t, func() time.Time { return now })
	tutor := student
	tutor.viewer = tutorID
	result, err := readPreviewPages(bytes.NewReader(previewFrame(t)), w.now)
	if err != nil {
		t.Fatal(err)
	}
	initial := previewRequest(t, w, student)
	job, queued := queuedPreview(w)
	pendingBefore := w.pending[student.attachment]
	revoke()

	if queued {
		w.process(t.Context(), job)
	}
	_, pendingAfter := w.pending[student.attachment]
	_, cachedAfter := w.results[student.attachment]
	denied := previewRequest(t, w, student)
	idleAfterDenial := len(w.pending) == 0 && len(w.queue) == 0
	retry := previewRequest(t, w, tutor)
	next, requeued := queuedPreview(w)
	pendingRetry := w.pending[tutor.attachment]
	if requeued {
		w.finish(next.attachment, result)
	}
	ready := previewRequest(t, w, tutor)
	stillDenied := previewRequest(t, w, student)
	cleared := len(w.pending) == 0 && len(w.queue) == 0
	deadline := start.Add(5 * time.Minute)
	now = deadline.Add(-time.Nanosecond)
	w.expire(now)
	before := previewRequest(t, w, tutor)
	now = deadline
	atExpiry := previewRequest(t, w, tutor)
	renewed, queuedAgain := queuedPreview(w)
	w.expire(now)
	_, cachedAtExpiry := w.results[tutor.attachment]

	if initial.Code != http.StatusAccepted || !queued || job != student || !pendingBefore {
		t.Fatal("the student request did not queue a pending preview")
	}
	if pendingAfter || cachedAfter {
		t.Fatalf("revoked build left pending=%t cached=%t", pendingAfter, cachedAfter)
	}
	if !requeued || next != tutor || !pendingRetry {
		t.Fatal("the tutor could not immediately queue the same attachment")
	}
	if !cleared {
		t.Fatal("the completed preview left outstanding work")
	}
	if denied.Code != http.StatusNotFound || stillDenied.Code != http.StatusNotFound {
		t.Fatalf("revoked reader received %d before and %d after rendering", denied.Code, stillDenied.Code)
	}
	if !idleAfterDenial {
		t.Fatal("the revoked reader scheduled preview work")
	}
	if denied.Body.Len() != 0 || stillDenied.Body.Len() != 0 {
		t.Fatal("the revoked reader received response bytes before or after rendering")
	}
	if retry.Code != http.StatusAccepted || ready.Code != http.StatusOK || !bytes.Equal(ready.Body.Bytes(), result.pages[0]) {
		t.Fatalf("other reader received %d then %d", retry.Code, ready.Code)
	}
	if !result.expires.Equal(deadline) || before.Code != http.StatusOK || !bytes.Equal(before.Body.Bytes(), result.pages[0]) {
		t.Fatalf("preview expires at %v, want %v, status before expiry %d", result.expires, deadline, before.Code)
	}
	if atExpiry.Code != http.StatusAccepted || !queuedAgain || renewed != tutor || cachedAtExpiry || w.total != 0 {
		t.Fatalf("preview at five minutes returned %d, queued=%t cached=%t bytes=%d", atExpiry.Code, queuedAgain, cachedAtExpiry, w.total)
	}
}

func TestUnavailablePreviewRendererStillCachesFailure(t *testing.T) {
	t.Parallel()
	start := previewStart()
	now := start
	w, student, tutorID, _ := sharedPreview(t, func() time.Time { return now })
	tutor := student
	tutor.viewer = tutorID
	initial := previewRequest(t, w, student)
	job, queued := queuedPreview(w)

	if queued {
		w.process(t.Context(), job)
	}
	response := previewRequest(t, w, tutor)
	depth := len(w.queue)
	_, pending := w.pending[student.attachment]
	failure, cached := w.results[student.attachment]
	deadline := start.Add(time.Minute)
	now = deadline.Add(-time.Nanosecond)
	w.expire(now)
	before := previewRequest(t, w, tutor)
	now = deadline
	retry := previewRequest(t, w, tutor)
	next, requeued := queuedPreview(w)
	w.expire(now)
	_, cachedAtExpiry := w.results[tutor.attachment]

	if initial.Code != http.StatusAccepted || !queued || job != student {
		t.Fatal("the student request did not queue a preview")
	}
	if !cached || failure.expires.IsZero() || pending || response.Code != http.StatusUnprocessableEntity || depth != 0 {
		t.Fatalf("renderer failure returned %d with queue depth %d, cached=%t pending=%t", response.Code, depth, cached, pending)
	}
	if !failure.expires.Equal(deadline) || before.Code != http.StatusUnprocessableEntity {
		t.Fatalf("failure expires at %v, want %v, status before expiry %d", failure.expires, deadline, before.Code)
	}
	if cachedAtExpiry {
		t.Fatal("the renderer failure remained cached after one minute")
	}
	if retry.Code != http.StatusAccepted || !requeued || next != tutor {
		t.Fatal("the tutor could not queue a preview after the renderer failure expired")
	}
}

func previewFrame(t *testing.T) []byte {
	t.Helper()
	frame, err := hex.DecodeString("000000010000005c89504e470d0a1a0a0000000d49484452000000080000000308000000008ba311940000000b49444154789c6360c00900001b0001ca3c4a0d0000000049454e44ae42608264697363617264656420747261696c696e67206279746573")
	if err != nil {
		t.Fatal(err)
	}
	return frame
}

func TestPreviewDecodesAndReencodesPage(t *testing.T) {
	frame := previewFrame(t)

	result, err := readPreviewPages(bytes.NewReader(frame), previewStart)

	if err != nil || len(result.pages) != 1 {
		t.Fatalf("wrong normalized page: %v", err)
	}
	page := result.pages[0]
	dimensions, err := png.DecodeConfig(bytes.NewReader(page))
	if err != nil || dimensions.Width != 8 || dimensions.Height != 3 || bytes.Contains(page, []byte("discarded trailing bytes")) {
		t.Fatalf("normalized page carries unexpected data: %v", err)
	}
}
