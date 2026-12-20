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

func (h *authHarness) searchBalances(t *testing.T, token, body string) response {
	t.Helper()
	headers := jsonCall(token)
	if token == "" {
		delete(headers, "Authorization")
	}
	return h.send(t, http.MethodPost, financeRoot+"balances/search", body, headers)
}

func TestBalanceSearchRequiresAConfirmedTutor(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	_, student := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 1, studentEmail)
	_, unconfirmed := h.signedInAs(t, domain.RoleTutor, domain.AccountUnverified, 2, tutorEmail)

	anonymous := h.searchBalances(t, "", "{}")
	wrongRole := h.searchBalances(t, student, "{}")
	pending := h.searchBalances(t, unconfirmed, "{}")

	assertRefused(t, "anonymous", anonymous, http.StatusUnauthorized, "unauthenticated")
	assertRefused(t, "student", wrongRole, http.StatusNotFound, "not_found")
	assertRefused(t, "unconfirmed", pending, http.StatusForbidden, "email_not_verified")
}

func TestBalanceSearchCountsOnlyPendingMarksWithinTheTutorsRelationship(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	other, otherToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 3, "another@example.org")
	foreign := h.linkedSignedIn(t, otherToken, p.studentToken, cardName, studentEmail)
	unlinked := h.newCard(t, p.tutorToken, "Unlinked", "")
	h.mustAnswer(t, createPaymentMark(other.String()).send(t, h, p.studentToken, "foreign"), http.StatusOK)
	confirmed := h.pendingPaymentMark(t, p, "confirmed")
	rejected := h.pendingPaymentMark(t, p, "rejected")
	h.mustAnswer(t, paymentMarkDecision(confirmed.ID, "confirm").send(t, h, p.tutorToken, "confirm"), http.StatusOK)
	h.mustAnswer(t, paymentMarkDecision(rejected.ID, "reject").send(t, h, p.tutorToken, "reject"), http.StatusOK)
	h.pendingPaymentMark(t, p, "first")
	h.pendingPaymentMark(t, p, "second")
	h.ended(t, p.tutorToken, p.card.ID)

	own := decodeInto[schemas.FinanceBalances](t, h.searchBalances(t, p.tutorToken, "{}"))
	alternate := decodeInto[schemas.FinanceBalances](t, h.searchBalances(t, otherToken, "{}"))

	if len(own.Rows) != 2 || len(alternate.Rows) != 1 || alternate.Rows[0].RelationshipID != foreign.ID || alternate.Rows[0].PendingMarks != 1 {
		t.Fatal("payment mark counts crossed tutor boundaries")
	}
	counts := make(map[string]int64)
	for _, row := range own.Rows {
		counts[row.RelationshipID] = row.PendingMarks
	}
	if zero, ok := counts[unlinked.ID]; !ok || zero != 0 || counts[p.card.ID] != 2 {
		t.Fatal("expected two pending marks on the ended relationship and none on the unlinked card")
	}
}

func (h *authHarness) withdrawnBalance(t *testing.T, token, name, route string) string {
	t.Helper()
	card := h.newCard(t, token, name, "")
	if route != "" {
		manualMoney(card.ID, route, moneyDestination("", "", "")).post(t, h, token, card.ID)
	}
	h.mustAnswer(t, h.cardCall(t, token, http.MethodDelete, card.ID, "", ""), http.StatusNoContent)
	return card.ID
}

func TestBalanceSearchFiltersRowsButAlwaysSummarizesAllOfTheTutorsCards(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	_, other := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 2, "other-tutor@example.org")
	foreign := h.newCard(t, other, "Foreign", "")
	debtor := h.newCard(t, token, "alice", "")
	creditor := h.newCard(t, token, "Betty Sensitive", "")
	noLedger := h.newCard(t, token, "Carol", "")
	h.setChargePrice(t, creditor.ID)
	manualMoney(foreign.ID, "corrections", moneyDestination("", "", "")).post(t, h, other, "foreign")
	manualMoney(debtor.ID, "corrections", moneyDestination("", "", "")).post(t, h, token, "debit")
	manualMoney(creditor.ID, "payments", moneyDestination("", "", "")).post(t, h, token, "credit")
	former := h.withdrawnBalance(t, token, "Erased debtor", "corrections")
	h.withdrawnBalance(t, token, "Erased creditor", "payments")
	h.withdrawnBalance(t, token, "Without entries", "")
	start := len(h.logs.String())

	all := decodeInto[schemas.FinanceBalances](t, h.searchBalances(t, token, "{}"))
	debtResponse := h.searchBalances(t, token, `{"debt":1}`)
	named := decodeInto[schemas.FinanceBalances](t, h.searchBalances(t, token, `{"q":"sEnsItIve"}`))
	empty := decodeInto[schemas.FinanceBalances](t, h.searchBalances(t, token, `{"q":"sEnsItIve","debt":1}`))

	debts := decodeInto[schemas.FinanceBalances](t, debtResponse)
	expected := schemas.FinanceBalanceSummary{DebtTotal: moneyAmount, DebtorCount: 1, PrepaidTotal: moneyAmount, FormerDebtTotal: moneyAmount}
	for _, page := range []schemas.FinanceBalances{all, debts, named, empty} {
		if page.Summary == nil || *page.Summary != expected || page.NextCursor != nil {
			t.Fatal("filters, discarded cards or another tutor changed the summary")
		}
	}
	if len(all.Rows) != 5 || all.Rows[0].RelationshipID != debtor.ID || all.Rows[1].RelationshipID != creditor.ID || all.Rows[2].RelationshipID != noLedger.ID || all.Rows[2].Balance != 0 {
		t.Fatal("wrong tutor, name order or ledgerless card")
	}
	if len(debts.Rows) != 2 || debts.Rows[0].RelationshipID != debtor.ID || debts.Rows[0].Balance != -moneyAmount || debts.Rows[1].RelationshipID != former || debts.Rows[1].Balance != -moneyAmount {
		t.Fatal("debt filter missed a debtor or included a creditor")
	}
	erased := debts.Rows[1]
	if erased.Kind != "former" || erased.Name != nil || erased.State != nil || erased.Label == nil || *erased.Label != domain.LabelWithdrawnStudent || strings.Contains(debtResponse.body, `"email"`) || !strings.Contains(debtResponse.body, `"name":null`) {
		t.Fatal("incorrectly labelled or identifying withdrawn row")
	}
	if len(named.Rows) != 1 || empty.Rows == nil || len(empty.Rows) != 0 {
		t.Fatal("incorrect name or combined filter")
	}
	row := named.Rows[0]
	if row.RelationshipID != creditor.ID || row.Kind != "student" || row.State == nil || *row.State != domain.RelationshipInvited || row.Name == nil || *row.Name != "Betty Sensitive" || row.DefaultPrice == nil || *row.DefaultPrice != 35000 || row.LastPaymentDate == nil || *row.LastPaymentDate != "2028-02-29" || row.Balance != moneyAmount {
		t.Fatal("missing card or payment details")
	}
	logs := h.logs.String()[start:]
	if strings.Contains(strings.ToLower(logs), "sensitive") || strings.Contains(logs, "57283619") {
		t.Fatal("logged a search term, name or amount")
	}
}

func TestBalanceSearchCountsHandedOverLedgersOnceAndNetsEachCardBeforeSumming(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	m := h.prepareLessonMerge(t, domain.RelationshipActive)
	shared := h.ledgerOfOrigin(t, m.kept, domain.LedgerShared)
	manualMoney(m.source, "payments", moneyDestination("", "", "")).post(t, h, m.tutorToken, "before-merge")
	acceptedTutor(t, h.acceptSignedIn(t, m.studentToken, m.link))
	target := moneyDestination(shared, m.student.String(), "shared")
	manualMoney(m.kept, "corrections", target).post(t, h, m.tutorToken, "shared")
	later := manualMoney(m.kept, "payments", target)
	later.body = strings.Replace(later.body, "2028-02-29", "2029-03-01", 1)
	paid := later.post(t, h, m.tutorToken, "later")
	reverseMoney(paid.ID).post(t, h, m.tutorToken, "undo")

	page := decodeInto[schemas.FinanceBalances](t, h.searchBalances(t, m.tutorToken, "{}"))

	if len(page.Rows) != 1 || page.Rows[0].RelationshipID != m.kept || page.Rows[0].Balance != 0 || page.Rows[0].LastPaymentDate == nil || *page.Rows[0].LastPaymentDate != "2028-02-29" || page.Summary == nil || *page.Summary != (schemas.FinanceBalanceSummary{}) {
		t.Fatal("a transferred or reversed entry changed the net total or last payment")
	}
}

func TestBalanceSearchPagesIntoFormerCardsAndScopesItsCursor(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	_, other := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 2, "other-tutor@example.org")
	b := h.newCard(t, token, "Bob", "")
	a := h.newCard(t, token, "ann", "")
	first := h.withdrawnBalance(t, token, "First", "payments")
	h.at(t, h.now(t).Add(time.Minute))
	second := h.withdrawnBalance(t, token, "Second", "corrections")
	start := len(h.logs.String())

	pages := []schemas.FinanceBalances{}
	body := `{"limit":1}`
	for range 4 {
		page := decodeInto[schemas.FinanceBalances](t, h.searchBalances(t, token, body))
		pages = append(pages, page)
		if page.NextCursor == nil {
			break
		}
		body = fmt.Sprintf(`{"limit":1,"cursor":%q}`, *page.NextCursor)
	}
	var wrongFilter, foreign response
	if len(pages) == 4 {
		wrongFilter = h.searchBalances(t, token, fmt.Sprintf(`{"q":"ann","cursor":%q}`, *pages[2].NextCursor))
		foreign = h.searchBalances(t, other, fmt.Sprintf(`{"cursor":%q}`, *pages[0].NextCursor))
	}
	invalid := h.searchBalances(t, token, `{"cursor":"invalid!"}`)

	for i, id := range []string{a.ID, b.ID, first, second} {
		if len(pages) != 4 || len(pages[i].Rows) != 1 || pages[i].Rows[0].RelationshipID != id || (pages[i].Summary != nil) != (i == 0) || (pages[i].NextCursor != nil) != (i < 3) {
			t.Fatal("incorrect cursor order, page size or summary presence")
		}
		if cursor := pages[i].NextCursor; cursor != nil && strings.Contains(h.logs.String()[start:], *cursor) {
			t.Fatal("logged a cursor")
		}
	}
	for _, refused := range []response{wrongFilter, foreign, invalid} {
		if refused.status != http.StatusUnprocessableEntity || code(t, refused) != "validation_failed" || fieldList(t, refused) != "body.cursor:invalid" {
			t.Fatal("accepted a former cursor with search, another tutor's cursor or a malformed cursor")
		}
	}
}

func TestBalanceSearchRetainsOnlyTheFixedLabelAndNetAmountAfterStudentPurge(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.activeStudentInAGroup(t)
	shared := h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared)
	manualMoney(p.card.ID, "payments", moneyDestination(shared, p.student.String(), "shared")).post(t, h, p.tutorToken, "credit")
	manualMoney(p.card.ID, "corrections", moneyDestination(shared, "", "")).post(t, h, p.tutorToken, "debit")
	h.setChargePrice(t, p.card.ID)
	h.mustAnswer(t, h.deleteMe(t, p.studentToken, accountPassword), http.StatusNoContent)
	h.tickAt(t, h.now(t).Add(domain.DeletedAccountRetention))
	token := h.relogin(t, tutorEmail)

	page := decodeInto[schemas.FinanceBalances](t, h.searchBalances(t, token, "{}"))

	if len(page.Rows) != 1 || page.Summary == nil || *page.Summary != (schemas.FinanceBalanceSummary{}) {
		t.Fatal("opposite nonzero ledgers must keep one former row with zero net balance")
	}
	row := page.Rows[0]
	if row.Kind != "former" || row.RelationshipID != p.card.ID || row.Label == nil || *row.Label != domain.LabelFormerStudent || row.Name != nil || row.State != nil || row.DefaultPrice != nil || row.LastPaymentDate != nil || row.Balance != 0 {
		t.Fatal("unexpected retained fields after purge")
	}
}
