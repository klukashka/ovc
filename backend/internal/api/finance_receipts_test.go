package api_test

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
)

func (h *authHarness) uploadReceipt(t *testing.T, token, cardID string) string {
	t.Helper()
	r := h.homeworkUpload(t, token, uploadsRoute+"?context=receipt&scope=relationship:"+cardID, "private-receipt.png", pngBytes(t, 12, 12))
	h.mustAnswer(t, r, http.StatusCreated)
	return decodeUploaded(t, r).ID
}

func createWithReceipt(tutor, upload string) moneyCall {
	c := createPaymentMark(tutor)
	c.body = strings.TrimSuffix(c.body, "}") + fmt.Sprintf(`,"receipt_upload_id":%q}`, upload)
	return c
}

func (h *authHarness) markWithReceipt(t *testing.T, p endingParties, key string) schemas.PaymentMark {
	t.Helper()
	upload := h.uploadReceipt(t, p.studentToken, p.card.ID)
	mark := decodeInto[schemas.PaymentMark](t, createWithReceipt(p.tutor.String(), upload).send(t, h, p.studentToken, key))
	if mark.Receipt == nil || mark.Receipt.AttachmentID != upload || mark.Receipt.Address == "" {
		t.Fatal("pending mark must carry the student's receipt")
	}
	return mark
}

func (h *authHarness) bindReceipt(t *testing.T, token, entry, upload, key string) response {
	t.Helper()
	call := moneyCall{financeRoot + "entries/" + entry + "/receipt", fmt.Sprintf(`{"receipt_upload_id":%q}`, upload)}
	return call.send(t, h, token, key)
}

func (h *authHarness) sharedReceiptPayment(t *testing.T, p endingParties) string {
	t.Helper()
	shared := h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared)
	return manualMoney(p.card.ID, "payments", moneyDestination(shared, p.student.String(), "shared")).post(t, h, p.tutorToken, "payment").ID
}

func foreignPaymentReceipt(t *testing.T, h *authHarness) (response, response) {
	t.Helper()
	p := h.activeStudentInAGroup(t)
	id := h.sharedReceiptPayment(t, p)
	_, other := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 3, "other-tutor@example.org")
	return h.bindReceipt(t, other, id, randomCardID, moneyKey), h.bindReceipt(t, other, randomCardID, randomCardID, moneyKey)
}

func TestPaymentReceiptBindsOnceByUploaderAndReplays(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.activeStudentInAGroup(t)
	entry := h.sharedReceiptPayment(t, p)
	own := h.uploadReceipt(t, p.tutorToken, p.card.ID)
	student := h.uploadReceipt(t, p.studentToken, p.card.ID)
	another := h.uploadReceipt(t, p.tutorToken, p.card.ID)

	foreign := h.bindReceipt(t, p.tutorToken, entry, student, "foreign")
	wrong := createWithReceipt(p.tutor.String(), own).send(t, h, p.studentToken, "foreign")
	forbidden := h.bindReceipt(t, p.studentToken, entry, student, "payment")
	first := h.bindReceipt(t, p.tutorToken, entry, own, moneyKey)
	replay := h.bindReceipt(t, p.tutorToken, entry, own, moneyKey)
	changed := h.bindReceipt(t, p.tutorToken, entry, another, moneyKey)
	second := h.bindReceipt(t, p.tutorToken, entry, another, "second")

	assertRefused(t, "tutor binds student upload", foreign, http.StatusNotFound, "not_found")
	assertRefused(t, "student binds tutor upload", wrong, http.StatusNotFound, "not_found")
	assertRefused(t, "student binds payment", forbidden, http.StatusNotFound, "not_found")
	for _, r := range []response{first, replay} {
		h.mustAnswer(t, r, http.StatusOK)
		receipt := decodeInto[schemas.FinanceReceipt](t, r)
		if receipt.AttachmentID != own || receipt.Address == "" || !receipt.ExpiresAt.After(h.now(t)) {
			t.Fatal("payment receipt missing on bind or replay")
		}
	}
	assertRefused(t, "changed upload", changed, http.StatusConflict, "idempotency_key_reused")
	assertRefused(t, "second receipt", second, http.StatusConflict, "conflict")
	if h.countRows(t, "SELECT count(*) FROM attachment_references WHERE ref_kind='ledger_entry' AND ref_id=$1::uuid", entry) != 1 {
		t.Fatal("expected one receipt on the payment")
	}
}

func TestReversedPaymentRefusesNewReceipt(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.activeStudentInAGroup(t)
	entry := h.sharedReceiptPayment(t, p)
	upload := h.uploadReceipt(t, p.tutorToken, p.card.ID)
	reverseMoney(entry).post(t, h, p.tutorToken, "reverse")
	before := h.usage(t, p.tutor)

	result := h.bindReceipt(t, p.tutorToken, entry, upload, "new-receipt")

	assertRefused(t, "reversed payment", result, http.StatusConflict, "conflict")
	if h.countRows(t, "SELECT count(*) FROM attachment_references WHERE ref_kind='ledger_entry' AND ref_id=$1::uuid", entry) != 0 || h.usage(t, p.tutor) != before {
		t.Fatal("refused receipt changed payment references or storage usage")
	}
}

func TestReversedPaymentKeepsReceiptAndReplaysBinding(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.activeStudentInAGroup(t)
	entry := h.sharedReceiptPayment(t, p)
	upload := h.uploadReceipt(t, p.tutorToken, p.card.ID)
	first := h.bindReceipt(t, p.tutorToken, entry, upload, moneyKey)
	h.mustAnswer(t, first, http.StatusOK)
	original := decodeInto[schemas.FinanceReceipt](t, first)
	before := h.usage(t, p.tutor)
	reverseMoney(entry).post(t, h, p.tutorToken, "reverse")

	previous := h.fetch(t, original.Address, nil)
	replay := h.bindReceipt(t, p.tutorToken, entry, upload, moneyKey)

	h.mustAnswer(t, replay, http.StatusOK)
	receipt := decodeInto[schemas.FinanceReceipt](t, replay)
	if previous.status != http.StatusOK || receipt.AttachmentID != upload || h.fetch(t, receipt.Address, nil).status != http.StatusOK {
		t.Fatal("reversal made the original or replayed receipt inaccessible")
	}
	if h.countRows(t, "SELECT count(*) FROM attachment_references WHERE ref_kind='ledger_entry' AND ref_id=$1::uuid", entry) != 1 || h.usage(t, p.tutor) != before {
		t.Fatal("reversal or replay changed payment references or storage usage")
	}
}

func TestMarkReceiptRequiresSameRelationshipAndStudent(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.activeStudentInAGroup(t)
	upload := h.uploadReceipt(t, p.studentToken, p.card.ID)
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 3, "another@example.org")
	h.linkedSignedIn(t, token, p.studentToken, cardName, studentEmail)
	_, other := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 4, "second@example.org")
	h.linkedSignedIn(t, p.tutorToken, other, "Another", "second@example.org")
	chat := h.chatUpload(t, p.studentToken, h.directChannel(t, p.card.ID).ID, "photo.png", pngBytes(t, 12, 12))
	h.mustAnswer(t, chat, http.StatusCreated)
	call := createWithReceipt(p.tutor.String(), upload)

	scope := createWithReceipt(tutor.String(), upload).send(t, h, p.studentToken, "scope")
	foreign := call.send(t, h, other, "student")
	wrong := createWithReceipt(p.tutor.String(), decodeUploaded(t, chat).ID).send(t, h, p.studentToken, "context")
	mark := decodeInto[schemas.PaymentMark](t, call.send(t, h, p.studentToken, moneyKey))
	replay := decodeInto[schemas.PaymentMark](t, call.send(t, h, p.studentToken, moneyKey))
	bound := call.send(t, h, p.studentToken, "bound")

	assertRefused(t, "different relationship", scope, http.StatusNotFound, "not_found")
	assertRefused(t, "different student", foreign, http.StatusNotFound, "not_found")
	assertRefused(t, "chat upload", wrong, http.StatusNotFound, "not_found")
	if mark.ID != replay.ID || replay.Receipt == nil || replay.Receipt.AttachmentID != upload {
		t.Fatal("mark replay lost the receipt")
	}
	assertRefused(t, "bound upload", bound, http.StatusNotFound, "not_found")
}

func TestReceiptCleanupReleasesStorageAndCharge(t *testing.T) {
	for _, action := range []string{"delete", "reject", "student purge", "tutor purge"} {
		t.Run(action, func(t *testing.T) {
			t.Parallel()
			h := newFlowHarness(t)
			p := h.activeStudentInAGroup(t)
			var keep string
			if action == "student purge" {
				entry := h.sharedReceiptPayment(t, p)
				own := h.uploadReceipt(t, p.tutorToken, p.card.ID)
				h.mustAnswer(t, h.bindReceipt(t, p.tutorToken, entry, own, "own"), http.StatusOK)
				keep = h.storageKeyOf(t, own)
			}
			before := h.usage(t, p.tutor)
			m := h.markWithReceipt(t, p, moneyKey)
			id := m.Receipt.AttachmentID
			key := h.storageKeyOf(t, id)
			charged := h.usage(t, p.tutor)
			if charged <= before || !h.objectExists(t, key) {
				t.Fatal("receipt missing before release")
			}

			switch action {
			case "delete":
				h.mustAnswer(t, h.send(t, http.MethodDelete, deleteMarkPath+m.ID, "", jsonCall(p.studentToken)), http.StatusNoContent)
				h.tick(t)
			case "reject":
				h.mustAnswer(t, paymentMarkDecision(m.ID, "reject").send(t, h, p.tutorToken, "reject"), http.StatusOK)
				h.tickAt(t, h.now(t).Add(31*24*time.Hour))
			default:
				h.mustAnswer(t, paymentMarkDecision(m.ID, "confirm").send(t, h, p.tutorToken, "confirm"), http.StatusOK)
				token := p.studentToken
				if action == "tutor purge" {
					token = p.tutorToken
				}
				h.mustAnswer(t, h.deleteMe(t, token, accountPassword), http.StatusNoContent)
				h.tickAt(t, h.now(t).Add(domain.DeletedAccountRetention))
				if h.countRows(t, "SELECT count(*) FROM attachments WHERE id=$1::uuid", id) != 0 {
					t.Fatal("purge left a receipt row")
				}
			}

			if h.objectExists(t, key) || h.countRows(t, "SELECT count(*) FROM attachment_references WHERE attachment_id=$1::uuid", id) != 0 {
				t.Fatal("receipt data remained after release")
			}
			if action != "tutor purge" && h.usage(t, p.tutor) != before {
				t.Fatal("receipt charge remained after release")
			}
			if keep != "" && !h.objectExists(t, keep) {
				t.Fatal("student purge removed tutor receipt")
			}
		})
	}
}

func TestBothExportsExcludeReceipts(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.activeStudentInAGroup(t)
	m := h.markWithReceipt(t, p, moneyKey)
	h.mustAnswer(t, paymentMarkDecision(m.ID, "confirm").send(t, h, p.tutorToken, "confirm"), http.StatusOK)
	record := h.expenseWithReceipt(t, p.tutorToken)
	_, student := h.studentArchiveOf(t, exportAccount{id: p.student, token: p.studentToken, email: studentEmail, password: accountPassword})
	_, tutor := h.tutorArchiveOf(t, exportAccount{id: p.tutor, token: p.tutorToken, email: tutorEmail, password: accountPassword})
	for _, secret := range []string{"private-receipt.png", m.Receipt.AttachmentID, m.Receipt.Address, recordPictureName, record.Receipt.AttachmentID, record.Receipt.Address, "receipts/", `"receipt"`} {
		if student.holdsText(secret) || tutor.holdsAnywhere(secret) || strings.Contains(strings.Join(student.entryNames(), "\n"), secret) || strings.Contains(strings.Join(tutor.entryNames(), "\n"), secret) {
			t.Fatal("receipt surfaced in export")
		}
	}
}

func TestReceiptMovesFromPendingMarkToPaymentInBothLists(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.activeStudentInAGroup(t)
	m := h.markWithReceipt(t, p, moneyKey)
	studentMarks := func() []schemas.PaymentMark {
		return decodeInto[schemas.StudentFinance](t, h.studentHistory(t, p, "?from="+m.PaidOn+"&to="+m.PaidOn)).Marks
	}
	tutorGet := func(suffix string) response {
		return h.send(t, http.MethodGet, financeRoot+"students/"+p.card.ID+suffix, "", jsonCall(p.tutorToken))
	}
	tutorMarks := func() []schemas.PaymentMark {
		return decodeInto[schemas.PaymentMarks](t, tutorGet("/marks")).Marks
	}
	check := func(student, tutor *schemas.FinanceReceipt) {
		t.Helper()
		if student == nil || tutor == nil || student.AttachmentID != m.Receipt.AttachmentID || tutor.AttachmentID != student.AttachmentID || tutor.Address == student.Address {
			t.Fatal("expected two grants for one receipt")
		}
		for _, r := range []*schemas.FinanceReceipt{student, tutor} {
			if h.fetch(t, r.Address, nil).status != http.StatusOK {
				t.Fatal("list did not mint a usable receipt")
			}
		}
	}
	student, tutor := studentMarks(), tutorMarks()
	decision := paymentMarkDecision(m.ID, "confirm").send(t, h, p.tutorToken, "confirm")
	confirmed := [][]schemas.PaymentMark{studentMarks(), tutorMarks()}
	studentEntries := decodeInto[schemas.StudentFinance](t, h.studentHistory(t, p, "")).Entries
	tutorEntries := decodeInto[schemas.FinanceEntries](t, tutorGet("/entries")).Entries

	h.mustAnswer(t, decision, http.StatusOK)
	if len(student) != 1 || len(tutor) != 1 {
		t.Fatal("pending mark missing")
	}
	check(student[0].Receipt, tutor[0].Receipt)
	for _, rows := range confirmed {
		if len(rows) != 1 || rows[0].State != domain.PaymentConfirmed || rows[0].Receipt != nil {
			t.Fatal("confirmed mark must have a null receipt")
		}
	}
	if len(studentEntries) != 1 || len(tutorEntries) != 1 {
		t.Fatal("payment missing")
	}
	check(studentEntries[0].Receipt, tutorEntries[0].Receipt)
}

func TestTutorReceiptBatchReleasesOneChargeForTwoReferences(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.activeStudentInAGroup(t)
	m := h.markWithReceipt(t, p, moneyKey)
	charged := h.usage(t, p.tutor)
	h.mustAnswer(t, paymentMarkDecision(m.ID, "confirm").send(t, h, p.tutorToken, "confirm"), http.StatusOK)
	afterConfirm := h.usage(t, p.tutor)
	refs := h.countRows(t, "SELECT count(*) FROM attachment_references WHERE attachment_id=$1::uuid", m.Receipt.AttachmentID)
	h.mustAnswer(t, h.deleteMe(t, p.tutorToken, accountPassword), http.StatusNoContent)
	now := h.now(t).Add(domain.DeletedAccountRetention)

	err := h.store.WithTx(t.Context(), func(repos repositories.Repositories) error {
		_, err := h.tutoring.PurgeTutorBatch(t.Context(), repos, p.tutor, now)
		return err
	})

	if err != nil {
		t.Fatal(err)
	}
	if charged <= 0 || afterConfirm != charged || refs != 2 || h.usage(t, p.tutor) != 0 {
		t.Fatal("expected one charge after confirmation and no charge after tutor receipt purge")
	}
}
