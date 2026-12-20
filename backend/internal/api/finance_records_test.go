package api_test

import (
	"net/http"
	"slices"
	"strconv"
	"strings"
	"testing"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
)

const (
	recordsPath        = financeRoot + "records"
	recordsMonth       = recordsPath + "?month=2030-03"
	recordCategoryPath = financeRoot + "record-categories"
	incomeBody         = `{"kind":"income","amount":68391247,"occurred_on":"2030-03-31","category":"  Private course  ","note":"Private income note"}`
	expensePatch       = `{"version":1,"kind":"expense","amount":76541329,"occurred_on":"2030-03-02","category":"Private expense"}`
)

func decodeCreatedRecord(t *testing.T, r response) schemas.FinanceRecord {
	t.Helper()
	if r.status != http.StatusCreated || r.headers.Get("Cache-Control") != "no-store" {
		t.Fatalf("expected private record creation, got %d with Cache-Control %q", r.status, r.headers.Get("Cache-Control"))
	}
	return decodeLibrary[schemas.FinanceRecord](t, r)
}

func (h *authHarness) createIncome(t *testing.T, token, key string) schemas.FinanceRecord {
	t.Helper()
	r := moneyCall{recordsPath, incomeBody}.send(t, h, token, key)
	h.mustAnswer(t, r, http.StatusCreated)
	return decodeCreatedRecord(t, r)
}

func anotherTutorsRecord(method string) denialCase {
	return func(t *testing.T, h *authHarness) (response, response) {
		t.Helper()
		p := h.activeStudentInAGroup(t)
		other, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 3, "second-tutor@example.org")
		h.shareStudentWith(t, other, p.student)
		row := h.createIncome(t, p.tutorToken, moneyKey)
		suffix, body := "", expensePatch
		if method == http.MethodDelete {
			suffix, body = "?version=1", ""
		}
		send := func(id string) response { return h.send(t, method, recordsPath+"/"+id+suffix, body, jsonCall(token)) }
		return send(row.ID), send(randomCardID)
	}
}

func TestFinanceRecordReplayReturnsCurrentValuesAndOnlyWritesSignalTheTutor(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	frames := h.recordFrames(t)
	token := p.tutorToken
	start := len(h.logs.String())

	created := moneyCall{recordsPath, incomeBody}.send(t, h, token, moneyKey)
	row := decodeCreatedRecord(t, created)
	path := recordsPath + "/" + row.ID
	createFrames := frames.settle(t, h)
	changed := h.send(t, http.MethodPatch, path, expensePatch, jsonCall(token))
	changeFrames := frames.settle(t, h)
	retried := moneyCall{recordsPath, incomeBody}.send(t, h, token, moneyKey)
	list := h.send(t, http.MethodGet, recordsMonth, "", jsonCall(token))
	categories := h.send(t, http.MethodGet, recordCategoryPath, "", jsonCall(token))
	replayFrames := frames.settle(t, h)
	deleted := h.send(t, http.MethodDelete, path+"?version=2", "", jsonCall(token))
	deleteFrames := frames.settle(t, h)
	missing := moneyCall{recordsPath, incomeBody}.send(t, h, token, moneyKey)
	logs := h.logs.String()[start:]

	h.mustAnswer(t, created, http.StatusCreated)
	h.mustAnswer(t, changed, http.StatusOK)
	h.mustAnswer(t, retried, http.StatusCreated)
	h.mustAnswer(t, list, http.StatusOK)
	h.mustAnswer(t, categories, http.StatusOK)
	h.mustAnswer(t, deleted, http.StatusNoContent)
	assertRefused(t, "deleted replay", missing, http.StatusNotFound, "not_found")
	for _, sent := range [][]sentFrame{createFrames, changeFrames, deleteFrames} {
		got := framesOfKind(sent, domain.EntityFinanceRecord)
		if len(got) != 1 || got[0].to != p.tutor || got[0].payload != `{"kind":"finance_record","id":"`+row.ID+`"}` {
			t.Fatalf("wrong finance record frames: %+v", got)
		}
	}
	if len(framesOfKind(replayFrames, domain.EntityFinanceRecord)) != 0 {
		t.Fatal("replay emitted an extra frame")
	}
	if row.Version != 1 || row.Category != "Private course" || row.Note == nil || row.Receipt != nil {
		t.Fatalf("unexpected record: %+v", row)
	}
	replay := decodeCreatedRecord(t, retried)
	if replay.Version != 2 || replay.ID != row.ID || replay.Note != nil || replay.Kind != "expense" || replay.Amount != 76541329 || replay.OccurredOn != "2030-03-02" || replay.Category != "Private expense" {
		t.Fatalf("stale replay: %+v", replay)
	}
	if strings.Count(logs, `"msg":"finance.record_written"`) != 2 || strings.Count(logs, `"msg":"finance.record_deleted"`) != 1 {
		t.Fatal("wrong record events")
	}
	for _, private := range []string{"68391247", "76541329", "Private income note", "Private course", "Private expense", moneyKey} {
		if strings.Contains(logs, private) {
			t.Fatal("record contents in logs")
		}
	}
}

func TestFinanceRecordRejectsChangedRequestsAndStaleVersions(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	row := h.createIncome(t, token, moneyKey)
	path := recordsPath + "/" + row.ID
	changed := h.send(t, http.MethodPatch, path, expensePatch, jsonCall(token))
	different := strings.Replace(incomeBody, "68391247", "68391248", 1)
	receiptBody := strings.TrimSuffix(incomeBody, "}") + `,"receipt_upload_id":"` + randomCardID + `"}`

	differentAmount := moneyCall{recordsPath, different}.send(t, h, token, moneyKey)
	differentReceipt := moneyCall{recordsPath, receiptBody}.send(t, h, token, moneyKey)
	edit := h.send(t, http.MethodPatch, path, expensePatch, jsonCall(token))
	deletion := h.send(t, http.MethodDelete, path+"?version=1", "", jsonCall(token))

	h.mustAnswer(t, changed, http.StatusOK)
	assertRefused(t, "different body", differentAmount, http.StatusConflict, "idempotency_key_reused")
	assertRefused(t, "changed receipt", differentReceipt, http.StatusConflict, "idempotency_key_reused")
	assertRefused(t, "stale edit", edit, http.StatusConflict, "conflict")
	assertRefused(t, "stale deletion", deletion, http.StatusConflict, "conflict")
}

func TestFinanceRecordScopeAndValidation(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	_, foreign := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 3, "second-tutor@example.org")
	_, unverified := h.signedInAs(t, domain.RoleTutor, domain.AccountUnverified, 4, "unconfirmed@example.org")
	row := h.createIncome(t, p.tutorToken, moneyKey)
	path := recordsPath + "/" + row.ID
	calls := []financeCall{
		{http.MethodPatch, path, expensePatch},
		{http.MethodDelete, path + "?version=1", ""},
		{http.MethodPost, recordsPath, incomeBody},
		{http.MethodGet, recordsMonth, ""},
		{http.MethodGet, recordCategoryPath, ""},
		{http.MethodGet, financeRoot + "report?month=2030-03", ""},
	}

	var student, unconfirmed, invalid []response
	for _, call := range calls {
		send := func(token string) response {
			return h.send(t, call.method, call.path, call.body, attendanceHeaders(token, moneyKey))
		}
		student = append(student, send(p.studentToken))
		unconfirmed = append(unconfirmed, send(unverified))
	}
	foreignList := h.send(t, http.MethodGet, recordsMonth, "", jsonCall(foreign))
	foreignCategories := h.send(t, http.MethodGet, recordCategoryPath, "", jsonCall(foreign))
	for _, body := range []string{strings.Replace(incomeBody, "68391247", "100000001", 1), strings.Replace(incomeBody, "Private course", "", 1), strings.Replace(incomeBody, "2030-03-31", "2030-02-30", 1)} {
		invalid = append(invalid, moneyCall{recordsPath, body}.send(t, h, p.tutorToken, "invalid-record"))
	}

	for i, call := range calls {
		assertRefused(t, call.path, student[i], http.StatusNotFound, "not_found")
		assertRefused(t, call.path, unconfirmed[i], http.StatusForbidden, "email_not_verified")
	}
	h.mustAnswer(t, foreignList, http.StatusOK)
	h.mustAnswer(t, foreignCategories, http.StatusOK)
	if len(decodeInto[schemas.FinanceRecords](t, foreignList).Items) != 0 || len(decodeInto[schemas.FinanceRecordCategories](t, foreignCategories).Categories) != 0 {
		t.Fatal("another tutor saw private records")
	}
	for _, r := range invalid {
		assertRefused(t, "invalid record", r, http.StatusUnprocessableEntity, "validation_failed")
	}
}

func TestFinanceRecordDailyLimitAndPagination(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	ids := make([]string, 0, 99)
	for i := range 99 {
		row := h.createIncome(t, token, strconv.Itoa(i))
		ids = append(ids, row.ID)
	}
	slices.Sort(ids)
	slices.Reverse(ids)
	get := func(path string) response { return h.send(t, http.MethodGet, path, "", jsonCall(token)) }

	expense := moneyCall{recordsPath, `{` + recordExpenseFields + `}`}.send(t, h, token, "expense")
	replay := moneyCall{recordsPath, incomeBody}.send(t, h, token, "0")
	denied := moneyCall{recordsPath, incomeBody}.send(t, h, token, "101")
	firstPage := get(recordsMonth + "&kind=income")
	lastPage := get(recordsMonth + "&kind=income&cursor=" + ids[49])
	ranking := get(recordCategoryPath)
	outside := get(recordsPath + "?month=2030-04")

	h.mustAnswer(t, expense, http.StatusCreated)
	h.mustAnswer(t, replay, http.StatusCreated)
	assertRefused(t, "101st record", denied, http.StatusTooManyRequests, "rate_limited")
	if denied.headers.Get("Retry-After") == "" {
		t.Fatal("missing retry delay")
	}
	for _, r := range []response{firstPage, lastPage, ranking, outside} {
		h.mustAnswer(t, r, http.StatusOK)
		if r.headers.Get("Cache-Control") != "no-store" {
			t.Fatal("cacheable record response")
		}
	}
	first := decodeInto[schemas.FinanceRecords](t, firstPage)
	if len(first.Items) != 50 || first.NextCursor == nil || *first.NextCursor != ids[49] {
		t.Fatal("expected full first page with cursor")
	}
	second := decodeInto[schemas.FinanceRecords](t, lastPage)
	if len(second.Items) != 49 || second.NextCursor != nil {
		t.Fatal("unexpected last page")
	}
	for i, item := range slices.Concat(first.Items, second.Items) {
		if item.ID != ids[i] {
			t.Fatal("misordered or missing record")
		}
	}
	categories := decodeInto[schemas.FinanceRecordCategories](t, ranking)
	if !slices.Equal(categories.Categories, []string{"Private course", "Course notes"}) {
		t.Fatal("wrong category ranking")
	}
	if len(decodeInto[schemas.FinanceRecords](t, outside).Items) != 0 {
		t.Fatal("outside month")
	}
}
