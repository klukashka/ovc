package api_test

import (
	"encoding/base64"
	"net/http"
	"strings"
	"testing"

	"ovc/backend/internal/domain"
)

type receiptTarget struct {
	file  string
	query string
}

func (target receiptTarget) address(t *testing.T, h *authHarness, token string) string {
	t.Helper()
	result, addr := h.addressOf(t, token, target.file, target.query)
	if result.status != http.StatusOK || addr.URL == "" || h.fetch(t, addr.URL, nil).status != http.StatusOK {
		t.Fatalf("receipt not readable, mint status %d", result.status)
	}
	return addr.URL
}

func (target receiptTarget) denied(t *testing.T, h *authHarness, token string) {
	t.Helper()
	result, _ := h.addressOf(t, token, target.file, target.query)
	if result.status != http.StatusNotFound {
		t.Fatalf("receipt mint returned %d instead of 404", result.status)
	}
}

func TestReceiptReferencesDenyOtherAccounts(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	p := h.activeStudentInAGroup(t)
	mark := h.markWithReceipt(t, p, moneyKey)
	payment := tutorReceiptTarget(t, h, p, false)
	target := receiptTarget{mark.Receipt.AttachmentID, "?disposition=inline&ref=payment_mark:" + mark.ID}
	_, student := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 3, "another@example.org")
	_, tutor := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 4, "other@example.org")

	payment.denied(t, h, student)
	payment.denied(t, h, tutor)
	target.denied(t, h, student)
	target.denied(t, h, tutor)
}

func TestMarkReceiptGrantIsRevokedForTheStudentAlone(t *testing.T) {
	for _, change := range []string{"reject", "end"} {
		t.Run(change, func(t *testing.T) {
			t.Parallel()
			h := newUploadHarness(t)
			p := h.activeStudentInAGroup(t)
			mark := h.markWithReceipt(t, p, moneyKey)
			if mark.Receipt == nil {
				t.Fatal("missing pending mark receipt")
			}
			target := receiptTarget{mark.Receipt.AttachmentID, "?disposition=inline&ref=payment_mark:" + mark.ID}
			student := target.address(t, h, p.studentToken)
			tutor := target.address(t, h, p.tutorToken)

			if change == "reject" {
				h.mustAnswer(t, paymentMarkDecision(mark.ID, "reject").send(t, h, p.tutorToken, moneyKey), http.StatusOK)
			} else {
				h.mustAnswer(t, h.endAsTutor(t, p.tutorToken, p.card.ID), http.StatusOK)
			}

			target.denied(t, h, p.studentToken)
			if student != mark.Receipt.Address || h.fetch(t, student, nil).status != http.StatusNotFound || h.fetch(t, tutor, nil).status != http.StatusOK {
				t.Fatal("mark change must invalidate only the student's address")
			}
			target.address(t, h, p.tutorToken)
		})
	}
}

func tutorReceiptTarget(t *testing.T, h *authHarness, p endingParties, private bool) receiptTarget {
	t.Helper()
	shared := h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared)
	destination := moneyDestination(shared, p.student.String(), "shared")
	if private {
		destination = moneyDestination(shared, "", "")
	}
	entry := manualMoney(p.card.ID, "payments", destination).post(t, h, p.tutorToken, moneyKey)
	file := h.uploadReceipt(t, p.tutorToken, p.card.ID)
	h.mustAnswer(t, h.bindReceipt(t, p.tutorToken, entry.ID, file, "bind-receipt"), http.StatusOK)
	return receiptTarget{file, "?disposition=inline&ref=ledger_entry:" + entry.ID}
}

func TestPaymentReceiptGrantRequiresAnActiveSharedLedger(t *testing.T) {
	for _, state := range []string{"provisional", "reclaim_pending", "ended"} {
		t.Run(state, func(t *testing.T) {
			t.Parallel()
			h := newUploadHarness(t)
			p := h.activeStudentInAGroup(t)
			target := tutorReceiptTarget(t, h, p, false)
			student := target.address(t, h, p.studentToken)
			tutor := target.address(t, h, p.tutorToken)

			if state == "ended" {
				h.mustAnswer(t, h.endAsTutor(t, p.tutorToken, p.card.ID), http.StatusOK)
			} else {
				h.exec2(t, "UPDATE relationships SET state=$2 WHERE id=$1::uuid", p.card.ID, state)
			}

			target.denied(t, h, p.studentToken)
			if h.fetch(t, student, nil).status != http.StatusNotFound || h.fetch(t, tutor, nil).status != http.StatusOK {
				t.Fatal("inactive relationship must invalidate only the student's address")
			}
		})
	}
}

func TestPrivatePaymentReceiptCannotBeMintedByTheStudent(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	p := h.activeStudentInAGroup(t)

	target := tutorReceiptTarget(t, h, p, true)

	target.denied(t, h, p.studentToken)
	target.address(t, h, p.tutorToken)
}

func TestReceiptAddressDoesNotAcceptAnAlteredRoleOrSignature(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	p := h.activeStudentInAGroup(t)
	target := tutorReceiptTarget(t, h, p, false)
	address := target.address(t, h, p.studentToken)
	prefix, token, found := strings.Cut(address, "?t=")
	raw, err := base64.RawURLEncoding.DecodeString(token)
	if !found || err != nil || len(raw) != 76 {
		t.Fatal("unexpected receipt address")
	}

	raw[43] = 1
	role := h.fetch(t, prefix+"?t="+base64.RawURLEncoding.EncodeToString(raw), nil)
	raw[43] = 2
	raw[44] ^= 1
	signature := h.fetch(t, prefix+"?t="+base64.RawURLEncoding.EncodeToString(raw), nil)

	if role.status != http.StatusNotFound || signature.status != http.StatusNotFound {
		t.Fatal("modified grant was not refused")
	}
}

func TestReceiptValidatesRefOnlyForEligibleViewers(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	p := h.activeStudentInAGroup(t)
	mark := h.markWithReceipt(t, p, moneyKey)
	_, other := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 3, "another@example.org")
	for _, query := range []string{"?ref=payment_mark:bad", "?ref=payment_mark:" + mark.ID + "&ref=payment_mark:" + mark.ID} {
		own, _ := h.addressOf(t, p.studentToken, mark.Receipt.AttachmentID, query)
		foreign, _ := h.addressOf(t, other, mark.Receipt.AttachmentID, query)

		assertRefused(t, "malformed visible ref", own, http.StatusUnprocessableEntity, "validation_failed")
		assertRefused(t, "malformed hidden ref", foreign, http.StatusNotFound, "not_found")
	}
}

func TestReceiptAddressDoesNotFollowReplacementStudent(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	p := h.activeStudentInAGroup(t)
	target := tutorReceiptTarget(t, h, p, false)
	old := target.address(t, h, p.studentToken)
	other, token := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 3, "another@example.org")

	h.exec2(t, "UPDATE relationships SET student_id=$2::uuid WHERE id=$1::uuid", p.card.ID, other.String())
	stale := h.fetch(t, old, nil)
	current := target.address(t, h, token)

	if stale.status != http.StatusNotFound || current == old {
		t.Fatal("grant survived recipient replacement")
	}
}
