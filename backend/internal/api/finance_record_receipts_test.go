package api_test

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
)

const (
	recordUploadRoute   = uploadsRoute + "?context=receipt"
	recordPictureName   = "private-record-picture.png"
	recordExpenseFields = `"kind":"expense","amount":61851,"category":"Course notes","occurred_on":"2030-03-01"`
)

func (h *authHarness) uploadRecordReceipt(t *testing.T, token string) string {
	t.Helper()
	r := h.homeworkUpload(t, token, recordUploadRoute, recordPictureName, pngBytes(t, 12, 12))
	h.mustAnswer(t, r, http.StatusCreated)
	return decodeUploaded(t, r).ID
}

func expenseWithPicture(upload string) moneyCall {
	return moneyCall{financeRoot + "records", fmt.Sprintf(`{%s,"receipt_upload_id":%q}`, recordExpenseFields, upload)}
}

func (h *authHarness) expenseWithReceipt(t *testing.T, token string) schemas.FinanceRecord {
	t.Helper()
	file := h.uploadRecordReceipt(t, token)
	r := expenseWithPicture(file).send(t, h, token, "expense-with-receipt")
	h.mustAnswer(t, r, http.StatusCreated)
	row := decodeInto[schemas.FinanceRecord](t, r)
	if row.Receipt == nil || row.Receipt.AttachmentID != file || row.Receipt.Address == "" || !row.Receipt.ExpiresAt.After(h.now(t)) {
		t.Fatal("record did not include its receipt")
	}
	return row
}

func TestRecordReceiptUploadRequiresConfirmedTutorBeforeBody(t *testing.T) {
	for _, role := range []domain.Role{domain.RoleTutor, domain.RoleStudent} {
		t.Run(string(role), func(t *testing.T) {
			t.Parallel()
			h := newUploadHarness(t)
			state := domain.AccountActive
			status, reason := http.StatusNotFound, "not_found"
			if role == domain.RoleTutor {
				state = domain.AccountUnverified
				status, reason = http.StatusForbidden, "email_not_verified"
			}
			id, token := h.signedInAs(t, role, state, 1, newcomerEmail)
			stream := h.startUploadTo(t, token, recordUploadRoute)

			answer := stream.answer(t)

			assertRefused(t, "record receipt", answer, status, reason)
			if len(h.uploadsIn(t, id, domain.ContextReceipt)) != 0 {
				t.Fatal("refused record picture occupied a receipt slot")
			}
		})
	}
}

func TestPendingRecordReceiptSurvivesHourlyCleanup(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	file := h.uploadRecordReceipt(t, token)
	h.at(t, authStart.Add(time.Hour))

	h.tick(t)

	if h.uploadState(t, file) != string(domain.AttachmentPending) {
		t.Fatal("hourly cleanup removed a bindable record picture")
	}
}

func TestRecordReceiptOnlyMintedForOwner(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	p := h.activeStudentInAGroup(t)
	_, other := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 3, newcomerEmail)
	row := h.expenseWithReceipt(t, p.tutorToken)
	target := receiptTarget{row.Receipt.AttachmentID, "?disposition=inline&ref=finance_record:" + row.ID}

	address := target.address(t, h, p.tutorToken)

	if address != row.Receipt.Address || strings.Contains(h.logs.String(), recordPictureName) {
		t.Fatal("unexpected record grant or receipt filename in logs")
	}
	target.denied(t, h, other)
	target.denied(t, h, p.studentToken)
}

func TestRecordListRefreshesReceipt(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	row := h.expenseWithReceipt(t, token)
	h.at(t, authStart.Add(6*time.Minute))
	token = h.relogin(t, tutorEmail)

	r := h.send(t, http.MethodGet, financeRoot+"records?month=2030-03", "", jsonCall(token))

	h.mustAnswer(t, r, http.StatusOK)
	items := decodeInto[schemas.FinanceRecords](t, r).Items
	if len(items) != 1 || items[0].Receipt == nil || items[0].Receipt.AttachmentID != row.Receipt.AttachmentID ||
		!items[0].Receipt.ExpiresAt.After(row.Receipt.ExpiresAt) || h.fetch(t, items[0].Receipt.Address, nil).status != http.StatusOK {
		t.Fatal("record list did not issue a fresh usable address")
	}
}

func TestRecordPictureRejectsRelationshipUploads(t *testing.T) {
	for _, role := range []domain.Role{domain.RoleTutor, domain.RoleStudent} {
		t.Run(string(role), func(t *testing.T) {
			t.Parallel()
			h := newUploadHarness(t)
			p := h.activeStudentInAGroup(t)
			token := p.tutorToken
			if role == domain.RoleStudent {
				token = p.studentToken
			}
			file := h.uploadReceipt(t, token, p.card.ID)

			r := expenseWithPicture(file).send(t, h, p.tutorToken, moneyKey)

			assertRefused(t, "relationship upload on record", r, http.StatusNotFound, "not_found")
			if h.uploadState(t, file) != string(domain.AttachmentPending) {
				t.Fatal("refused record consumed a relationship upload")
			}
		})
	}
}

func TestPaymentRejectsTutorRecordUpload(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	p := h.activeStudentInAGroup(t)
	entry := h.sharedReceiptPayment(t, p)
	file := h.uploadRecordReceipt(t, p.tutorToken)

	r := h.bindReceipt(t, p.tutorToken, entry, file, moneyKey)

	assertRefused(t, "record upload on payment", r, http.StatusNotFound, "not_found")
}

func TestRecordChangesRevokeOnlyReleasedPictures(t *testing.T) {
	for _, action := range []string{"keep", "replace", "remove", "delete"} {
		t.Run(action, func(t *testing.T) {
			t.Parallel()
			h := newUploadHarness(t)
			id, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
			before := h.usage(t, id)
			record := h.expenseWithReceipt(t, token)
			charged := h.usage(t, id)
			if charged <= before || h.fetch(t, record.Receipt.Address, nil).status != http.StatusOK {
				t.Fatal("expected a charged, usable record receipt")
			}
			path := financeRoot + "records/" + record.ID
			method, body, status := http.MethodPatch, "", http.StatusOK
			expected := record.Receipt.AttachmentID
			extra := ""
			switch action {
			case "delete":
				method, path, status, expected = http.MethodDelete, path+"?version=1", http.StatusNoContent, ""
			case "replace":
				expected = h.uploadRecordReceipt(t, token)
				extra = fmt.Sprintf(`,"receipt_upload_id":%q`, expected)
			case "remove":
				expected, extra = "", `,"remove_receipt":true`
			}
			if method == http.MethodPatch {
				body = fmt.Sprintf(`{%s,"version":1%s}`, recordExpenseFields, extra)
			}

			r := h.send(t, method, path, body, jsonCall(token))

			h.mustAnswer(t, r, status)
			wantOld := http.StatusNotFound
			if action == "keep" {
				wantOld = http.StatusOK
			}
			if h.fetch(t, record.Receipt.Address, nil).status != wantOld {
				t.Fatal("old grant did not follow receipt retention")
			}
			if expected == "" {
				if h.usage(t, id) != before || h.countRows(t, "SELECT count(*) FROM attachment_references WHERE attachment_id=$1::uuid", record.Receipt.AttachmentID) != 0 {
					t.Fatal("record retained the released receipt or quota")
				}
				if action == "remove" && decodeInto[schemas.FinanceRecord](t, r).Receipt != nil {
					t.Fatal("removed receipt still present")
				}
				return
			}
			current := decodeInto[schemas.FinanceRecord](t, r).Receipt
			if current == nil || current.AttachmentID != expected || h.fetch(t, current.Address, nil).status != http.StatusOK || h.usage(t, id) != charged {
				t.Fatal("expected one usable receipt and a single quota charge")
			}
		})
	}
}

func TestRecordRejectsAnotherTutorsPictureWithoutLosingItsOwn(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	_, other := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 2, "second-tutor@example.org")
	own, foreign := h.expenseWithReceipt(t, token), h.expenseWithReceipt(t, other)
	charged := h.usage(t, tutor)
	body := fmt.Sprintf(`{%s,"version":1,"receipt_upload_id":%q}`, recordExpenseFields, foreign.Receipt.AttachmentID)

	r := h.send(t, http.MethodPatch, recordsPath+"/"+own.ID, body, jsonCall(token))

	assertRefused(t, "foreign receipt", r, http.StatusNotFound, "not_found")
	if h.usage(t, tutor) != charged || h.fetch(t, own.Receipt.Address, nil).status != http.StatusOK || h.fetch(t, foreign.Receipt.Address, nil).status != http.StatusOK {
		t.Fatal("refused replacement affected a receipt or quota")
	}
}
