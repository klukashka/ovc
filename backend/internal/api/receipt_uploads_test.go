package api_test

import (
	"bytes"
	"encoding/binary"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/testdb"
)

func receiptScopePath(card string) string {
	return uploadsRoute + "?context=receipt&scope=relationship:" + card
}

func TestReceiptUploadFiltersLocationAndRequiresPreview(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	p := h.activeStudentInAGroup(t)
	route := receiptScopePath(p.card.ID)
	photo := pictureWithLocation(t)
	large := samplePicture(t, 20, 10)
	frame := bytes.Index(large, []byte{0xff, 0xc0})
	if frame < 0 {
		t.Fatal("missing JPEG frame")
	}
	binary.BigEndian.PutUint16(large[frame+5:], 10000)
	binary.BigEndian.PutUint16(large[frame+7:], 5001)

	accepted := h.homeworkUpload(t, p.studentToken, route, "receipt.jpg", photo)
	oversized := h.homeworkUpload(t, p.tutorToken, route, "receipt.webp", largeWebP(t, domain.ReceiptMaxBytes))
	noPreview := h.homeworkUpload(t, p.tutorToken, route, "receipt.jpg", large)
	wrong := h.homeworkUpload(t, p.tutorToken, route, "receipt.jpg", pdfFile(1024))
	refused := h.uploadsIn(t, p.tutor, domain.ContextReceipt)
	saved := h.uploadsIn(t, p.student, domain.ContextReceipt)

	assertPictureFiltered(t, h, p.student, domain.ContextReceipt, accepted)
	if !strings.HasPrefix(saved[0].Key, domain.ReceiptKeyPrefix) {
		t.Fatal("wrong receipt storage prefix")
	}
	assertRefused(t, "oversized receipt", oversized, http.StatusRequestEntityTooLarge, "payload_too_large")
	for _, answer := range []response{noPreview, wrong} {
		if answer.status != http.StatusUnsupportedMediaType {
			t.Fatalf("unsafe receipt answered %s", describe(answer))
		}
	}
	if len(refused) != 3 {
		t.Fatalf("got %d refused uploads", len(refused))
	}
	usage, err := h.store.Repositories().Attachments.QuotaUse(t.Context(), p.tutor, nil, authStart, authStart.Add(-domain.UploadDeadlineCeiling))
	if err != nil {
		t.Fatal(err)
	}
	if usage.PendingBytes != decodeUploaded(t, accepted).SizeBytes || usage.FileUsageBytes != 0 {
		t.Fatalf("refused receipts counted against quota: %+v", usage)
	}
	if h.capacityUsed(t, domain.UploadCapacityReceipt) != 3 || h.countRows(t, "SELECT count(*) FROM upload_intents WHERE capacity_class=$1 AND cleanup_requested", "receipt") != 3 {
		t.Fatal("an unresolved receipt lost its cleanup intent")
	}
	for _, row := range refused {
		if row.State != string(domain.AttachmentDeleted) {
			t.Fatalf("refusal kept a reservation: %+v", row)
		}
		h.assertLeftNothing(t, row)
	}
}

func TestReceiptCapacityAndScopeBeforeStorage(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	p := h.activeStudentInAGroup(t)
	_, outside := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 3, "outside@example.org")
	route := receiptScopePath(p.card.ID)
	h.fillCapacity(t, domain.UploadCapacityReceipt, 256)
	request := fmt.Sprintf("POST %s HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer %s\r\nContent-Type: multipart/form-data; boundary=waiting\r\nContent-Length: 1000\r\n\r\n", route, p.studentToken)

	foreign := h.homeworkUpload(t, outside, route, "receipt.jpg", pictureWithLocation(t))
	full := h.rawRequest(t, request)

	assertRefused(t, "foreign receipt scope", foreign, http.StatusNotFound, "not_found")
	if full.status != http.StatusServiceUnavailable || full.headers.Get("Connection") != "close" || len(h.uploadsIn(t, p.student, domain.ContextReceipt)) != 0 {
		t.Fatalf("receipt capacity consumed the body: %s", describe(full))
	}
}

func TestReceiptCompletionsSerializeAllowance(t *testing.T) {
	t.Parallel()
	h := newFlowHarnessForLockContention(t)
	p := h.activeStudentInAGroup(t)
	route := receiptScopePath(p.card.ID)
	photo := samplePicture(t, 20, 10)
	first := h.startUploadTo(t, p.studentToken, route)
	first.begin(t, "first.jpg", photo)
	h.awaitUploadingIn(t, p.student, domain.ContextReceipt)
	second := h.startUploadTo(t, p.studentToken, route)
	second.begin(t, "second.jpg", photo)
	h.waitFor(t, "both receipt streams", func() bool {
		return h.countRows(t, "SELECT count(*) FROM attachments WHERE uploader_id=$1::uuid AND context='receipt' AND multipart_upload_id IS NOT NULL", p.student.String()) == 2
	})
	if _, err := h.database.Pool.Exec(t.Context(), "UPDATE attachments SET reserved_bytes=1 WHERE context='receipt' AND uploader_id=$1::uuid AND state='uploading'", p.student.String()); err != nil {
		t.Fatal(err)
	}
	if _, err := h.database.Pool.Exec(t.Context(), `INSERT INTO attachments (id,uploader_id,context,scope_kind,scope_id,quota_tutor_id,storage_key,filename,media_type,size_bytes,sha256,state,expires_at,created_at,updated_at)
 SELECT md5(n::text)::uuid,$1::uuid,'receipt','relationship',$2::uuid,$3::uuid,'receipts/'||n,'prior.jpg','image/jpeg',
 CASE WHEN n=5 THEN 5000000-$4::bigint-1 ELSE 5000000 END,sha256('x'),'pending',$5::timestamptz+interval '1 day',$5::timestamptz,$5::timestamptz FROM generate_series(1,5) AS n`, p.student.String(), p.card.ID, p.tutor.String(), len(photo), authStart); err != nil {
		t.Fatal(err)
	}
	hold := h.database.HoldRow(t, "SELECT "+testdb.LockedRowPosition+" FROM tutor_profiles WHERE user_id=$1::uuid FOR UPDATE", p.tutor.String())

	written := first.completeInBackground(nil)
	h.database.AwaitDirectWaitersOn(t, hold.Row, 1)
	other := second.completeInBackground(nil)
	h.awaitLockWaiters(t, 2)
	hold.Release(t)
	a, b := first.answer(t), second.answer(t)
	for _, ch := range []<-chan error{written, other} {
		if err := <-ch; err != nil {
			t.Fatal(err)
		}
	}
	refused := h.homeworkUpload(t, p.studentToken, route, "third.jpg", photo)

	h.mustAnswer(t, a, http.StatusCreated)
	h.mustAnswer(t, b, http.StatusTooManyRequests)
	h.mustAnswer(t, refused, http.StatusTooManyRequests)
	if got := h.countRows(t, "SELECT sum(size_bytes)::bigint FROM attachments WHERE uploader_id=$1::uuid AND context='receipt' AND state='pending'", p.student.String()); got != domain.ReceiptAllowanceBytes-1 {
		t.Fatalf("pending receipt bytes %d", got)
	}
}

func TestReceiptConfirmationReleasesOnlyStudentAllowance(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	p := h.activeStudentInAGroup(t)
	card, ok := domain.ParseUUID[domain.RelationshipID](p.card.ID)
	if !ok {
		t.Fatal("invalid card id")
	}
	allowance := func() int64 {
		t.Helper()
		now := h.now(t)
		use, err := h.store.Repositories().Attachments.ReceiptAllowanceUse(t.Context(), p.student, card, nil, now, now.Add(-domain.UploadDeadlineCeiling))
		if err != nil {
			t.Fatal(err)
		}
		return use
	}
	first := h.markWithReceipt(t, p, "pending-first")
	one := allowance()
	second := h.markWithReceipt(t, p, "pending-second")
	two := allowance()
	before := h.usage(t, p.tutor)

	rejected := paymentMarkDecision(first.ID, "reject").send(t, h, p.tutorToken, "reject-first")
	afterReject := allowance()
	confirmed := paymentMarkDecision(second.ID, "confirm").send(t, h, p.tutorToken, "confirm-second")
	afterConfirm := allowance()
	after := h.usage(t, p.tutor)

	h.mustAnswer(t, rejected, http.StatusOK)
	h.mustAnswer(t, confirmed, http.StatusOK)
	if one <= 0 || two <= one || afterReject != two || afterConfirm != one || before != after || before < two {
		t.Fatalf("allowance %d %d %d %d, tutor usage %d -> %d", one, two, afterReject, afterConfirm, before, after)
	}
}

func TestReceiptOpenLimitIsSeparateFromChat(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	p := h.activeStudentInAGroup(t)
	route := receiptScopePath(p.card.ID)
	picture := samplePicture(t, 4, 4)
	channel := h.directChannel(t, p.card.ID).ID
	for range 20 {
		h.mustAnswer(t, h.homeworkUpload(t, p.studentToken, route, "receipt.jpg", picture), http.StatusCreated)
	}

	twentyFirst := h.homeworkUpload(t, p.studentToken, route, "another.jpg", picture)
	chat := h.chatUpload(t, p.studentToken, channel, "chat.jpg", picture)
	tutor := h.homeworkUpload(t, p.tutorToken, route, "tutor.jpg", picture)

	assertRefused(t, "twenty-first receipt", twentyFirst, http.StatusTooManyRequests, "rate_limited")
	if twentyFirst.headers.Get("Retry-After") == "" || h.countLogs(`"msg":"upload.rejected"`, `"context":"receipt"`, `"reason":"pending_cap"`) != 1 {
		t.Fatal("missing receipt open-limit diagnostics")
	}
	h.mustAnswer(t, chat, http.StatusCreated)
	h.mustAnswer(t, tutor, http.StatusCreated)
}

func TestReceiptHourlyLimitCountsQuotaRefusals(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	p := h.activeStudentInAGroup(t)
	route := receiptScopePath(p.card.ID)
	picture := samplePicture(t, 4, 4)
	h.setQuota(t, p.tutor, 1_000_000, 1_000_000)
	for range 60 {
		h.mustAnswer(t, h.homeworkUpload(t, p.tutorToken, route, "receipt.jpg", picture), http.StatusInsufficientStorage)
	}
	h.setQuota(t, p.tutor, 1_000_000, 0)

	denied := h.homeworkUpload(t, p.tutorToken, route, "receipt.jpg", picture)
	library := h.libraryUpload(t, p.tutorToken, domain.ContextLibrary, "library.jpg", picture)
	h.at(t, authStart.Add(time.Hour))
	next := h.homeworkUpload(t, h.relogin(t, tutorEmail), route, "receipt.jpg", picture)

	assertRefused(t, "sixty-first receipt", denied, http.StatusTooManyRequests, "rate_limited")
	if denied.headers.Get("Retry-After") == "" || h.countLogs(`"msg":"upload.rejected"`, `"context":"receipt"`, `"reason":"hourly_cap"`) != 1 {
		t.Fatal("missing receipt hourly-limit diagnostics")
	}
	h.mustAnswer(t, library, http.StatusCreated)
	h.mustAnswer(t, next, http.StatusCreated)
}

func TestTickReleasesUnbindableReceiptsBeforeExpiry(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	p := h.activeStudentInAGroup(t)
	student := h.uploadReceipt(t, p.studentToken, p.card.ID)
	tutor := h.uploadReceipt(t, p.tutorToken, p.card.ID)
	studentKey := h.storageKeyOf(t, student)
	tutorKey := h.storageKeyOf(t, tutor)
	h.mustAnswer(t, h.endAsTutor(t, p.tutorToken, p.card.ID), http.StatusOK)

	h.at(t, authStart.Add(time.Hour))
	h.tick(t)
	h.tick(t)
	studentRemains := h.objectExists(t, studentKey)
	tutorRemains := h.objectExists(t, tutorKey) && h.uploadState(t, tutor) == string(domain.AttachmentPending)
	h.exec(t, "UPDATE users SET state='blocked',state_before_block='active' WHERE id=$1::uuid", p.tutor.String())
	h.at(t, authStart.Add(2*time.Hour))
	h.tick(t)
	h.tick(t)

	if studentRemains || !tutorRemains || h.objectExists(t, tutorKey) {
		t.Fatalf("wrong receipt retention after ending: student %t tutor %t, then tutor blocked", studentRemains, tutorRemains)
	}
}
