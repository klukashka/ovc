package api_test

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/testdb"
)

const (
	financeRoot         = "/api/v1/finance/"
	financeSettingsBody = `{"default_price":71463298,"low_balance_threshold":38271596,"expected_default_price":null,"expected_low_balance_threshold":null}`
	financeGroupBody    = `{"default_price":97137462,"expected_default_price":null}`
	financeLessonBody   = `{"price_override":23186745,"free":false,"expected_price_override":null,"expected_free":false}`
)

type financeCall struct {
	method, path, body string
}

func (h *authHarness) financeCalls(t *testing.T, p endingParties) []financeCall {
	t.Helper()
	ledger := h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared)
	lesson := h.scheduled(t, p.tutorToken, oneOffFor(p.card.ID, "2030-03-12", "18:00")).Lessons[0]
	card := financeRoot + "students/" + p.card.ID
	return []financeCall{
		{http.MethodPatch, card + "/settings", financeSettingsBody},
		{http.MethodPatch, financeRoot + "groups/" + p.group.ID + "/price", financeGroupBody},
		{http.MethodPatch, financeRoot + "lessons/" + lesson.ID + "/price", financeLessonBody},
		{http.MethodGet, card, ""},
		{http.MethodGet, financeRoot + "ledgers/" + ledger + "/entries", ""},
		{http.MethodGet, financeRoot + "groups/" + p.group.ID + "/price", ""},
		{http.MethodGet, financeRoot + "lessons/" + lesson.ID, ""},
		{http.MethodGet, card + "/entries", ""},
		{http.MethodGet, card + "/fineable-lessons", ""},
	}
}

func TestFinanceRoutesRequireAnActiveConfirmedTutorAndOwnedObjects(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	calls := h.financeCalls(t, p)
	_, foreign := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 3, "other-tutor@example.org")
	_, unconfirmed := h.signedInAs(t, domain.RoleTutor, domain.AccountUnverified, 4, "unconfirmed@example.org")
	blocked, blockedToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 5, "blocked@example.org")
	if _, err := h.store.Repositories().Users.Block(t.Context(), blocked, authStart); err != nil {
		t.Fatal(err)
	}
	if err := revokeSession(h, p.tutor, p.tutorToken); err != nil {
		t.Fatal(err)
	}

	for _, caller := range []struct {
		token  string
		status int
		code   string
	}{
		{"", http.StatusUnauthorized, "unauthenticated"},
		{p.tutorToken, http.StatusUnauthorized, "unauthenticated"},
		{p.studentToken, http.StatusNotFound, "not_found"},
		{foreign, http.StatusNotFound, "not_found"},
		{unconfirmed, http.StatusForbidden, "email_not_verified"},
		{blockedToken, http.StatusForbidden, "account_blocked"},
	} {
		headers := jsonCall(caller.token)
		if caller.token == "" {
			delete(headers, "Authorization")
		}
		for _, call := range calls {
			answer := h.send(t, call.method, call.path, call.body, headers)

			assertRefused(t, call.path, answer, caller.status, caller.code)
		}
	}
}

func TestFinanceChangesRecheckTheSessionAfterWaitingForTheProfile(t *testing.T) {
	t.Parallel()
	h := newFlowHarnessForLockContention(t)
	p := h.activeStudentInAGroup(t)
	calls := h.financeCalls(t, p)
	hold := h.database.HoldRow(t, "SELECT "+testdb.LockedRowPosition+" FROM tutor_profiles WHERE user_id=$1::uuid FOR UPDATE", p.tutor.String())
	var pending []<-chan pendingAnswer

	for _, call := range calls {
		if call.method == http.MethodPatch {
			pending = append(pending, h.sendInBackground(call.method, call.path, call.body, jsonCall(p.tutorToken)))
		}
	}
	h.database.AwaitDirectWaitersOn(t, hold.Row, len(pending))
	if err := revokeSession(h, p.tutor, p.tutorToken); err != nil {
		t.Fatal(err)
	}
	hold.Release(t)

	for _, answer := range pending {
		assertRefused(t, "finance after logout", awaitAnswer(t, answer), http.StatusUnauthorized, "unauthenticated")
	}
	if strings.Contains(h.logs.String(), "finance.settings_changed") {
		t.Fatal("recorded a change after revocation")
	}
}

func TestFinanceRoutesReturnTheDestinationAndKeepFinancialDetailsOutOfLogs(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	calls := h.financeCalls(t, p)
	ledger := h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared)
	h.exec(t, `INSERT INTO ledger_entries (id,ledger_id,tutor_id,kind,amount,payment_date,note,created_at)
		SELECT '016862bd-fbbd-46f1-987e-66e8b8bdc23f',id,tutor_id,'payment',57283619,'2030-03-10','Private payment note','2030-03-10T15:00:00Z'
		FROM ledgers WHERE id=$1::uuid`, ledger)
	start := len(h.logs.String())
	var answers []response

	for _, call := range calls {
		answers = append(answers, h.send(t, call.method, call.path, call.body, jsonCall(p.tutorToken)))
	}

	for i, answer := range answers {
		if answer.status != http.StatusOK || answer.headers.Get("Cache-Control") != "no-store" {
			t.Fatalf("%s answered %s", calls[i].path, describe(answer))
		}
	}
	var card schemas.FinanceCard
	if err := json.Unmarshal([]byte(answers[3].body), &card); err != nil {
		t.Fatal(err)
	}
	if card.SharedLedgerID == nil || *card.SharedLedgerID != ledger || !card.StudentAccess || !card.OwnPrivate ||
		card.RecipientAccountID == nil || *card.RecipientAccountID != p.student.String() ||
		card.RecipientName == nil || *card.RecipientName != endingStudentName || card.RecipientEmail == nil || *card.RecipientEmail != studentEmail ||
		card.Settings.DefaultPrice == nil || *card.Settings.DefaultPrice != 71463298 ||
		card.Settings.LowBalanceThreshold == nil || *card.Settings.LowBalanceThreshold != 38271596 ||
		card.Balance != 57283619 || len(card.Ledgers) != 1 || card.Ledgers[0].Balance != card.Balance {
		t.Fatal("the tutor did not receive the scoped destination, settings and balance")
	}
	var entries schemas.LedgerEntries
	if err := json.Unmarshal([]byte(answers[4].body), &entries); err != nil {
		t.Fatal(err)
	}
	if entries.Card.RelationshipID != p.card.ID || len(entries.Entries) != 1 || entries.Entries[0].Amount != card.Balance ||
		entries.Entries[0].PaymentDate == nil || *entries.Entries[0].PaymentDate != "2030-03-10" {
		t.Fatal("the ledger does not match its card")
	}
	group := decodeInto[schemas.GroupPrice](t, answers[5])
	lesson := decodeInto[schemas.FinanceLesson](t, answers[6])
	if group.DefaultPrice == nil || *group.DefaultPrice != 97137462 || lesson.PriceOverride == nil || *lesson.PriceOverride != 23186745 || lesson.Free || !lesson.PriceEditable || len(lesson.Attendance) != 0 || len(lesson.FineableLessons) != 0 {
		t.Fatal("scheduled lesson or group pricing does not reflect the tutor's edits")
	}
	logs := h.logs.String()[start:]
	if strings.Count(logs, `"msg":"finance.settings_changed"`) != 3 {
		t.Fatal("missing finance change record")
	}
	for _, private := range []string{"71463298", "38271596", "97137462", "23186745", "57283619", "Private payment note", endingStudentName, studentEmail, cardName, groupName} {
		if strings.Contains(logs, private) {
			t.Fatal("a finance request logged private data")
		}
	}
}

func TestStudentLessonSchemasOmitPricingAndAttendance(t *testing.T) {
	t.Parallel()
	names := []string{"CalendarItem", "CalendarAudience", "LessonView", "LessonDetail", "LessonAudience", "StudentHome"}

	document := loadPublishedDocument(t)

	for _, name := range names {
		schema, found := document.Components.Schemas[name]
		if !found {
			t.Fatalf("missing schema %s", name)
		}
		for _, field := range []string{"price_override", "free", "default_price", "attendance"} {
			if _, exists := schema.Properties[field]; exists {
				t.Errorf("%s exposes %s", name, field)
			}
		}
	}
}

func TestFinanceWritesRejectStaleValues(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	calls := h.financeCalls(t, p)
	for _, call := range calls {
		if call.method != http.MethodPatch {
			continue
		}
		h.mustAnswer(t, h.send(t, call.method, call.path, call.body, jsonCall(p.tutorToken)), http.StatusOK)

		answer := h.send(t, call.method, call.path, call.body, jsonCall(p.tutorToken))

		assertRefused(t, call.path, answer, http.StatusConflict, "conflict")
	}
}

func TestLessonPriceClosesOnCancellationOrFirstHandling(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	cancelled := h.scheduled(t, p.tutorToken, oneOffFor(p.card.ID, "2030-03-12", "18:00")).Lessons[0].ID
	h.cancelLesson(t, cancelled)
	group := h.scheduled(t, p.tutorToken, groupLessonFor(p.group.ID, "2030-03-13", "18:00")).Lessons[0].ID
	h.exec2(t, `INSERT INTO lesson_attendance (lesson_id,relationship_id,tutor_id,tutor_only_at_freeze,handled_at)
		SELECT id,$2::uuid,tutor_id,false,starts_at FROM lessons WHERE id=$1::uuid`, group, p.card.ID)

	for _, id := range []string{cancelled, group} {
		answer := h.send(t, http.MethodPatch, financeRoot+"lessons/"+id+"/price", financeLessonBody, jsonCall(p.tutorToken))

		if answer.status != http.StatusConflict {
			t.Fatalf("closed price answered %s", describe(answer))
		}
	}
}

func TestWithdrawnCardHidesTheAttachedLedgerAndSettings(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	token, card, _ := h.invitedLesson(t)
	ledger := h.ledgerOfOrigin(t, card.ID, domain.LedgerTutorOnly)
	h.mustAnswer(t, h.cardCall(t, token, http.MethodDelete, card.ID, "", ""), http.StatusNoContent)
	path := financeRoot + "students/" + card.ID

	read := h.send(t, http.MethodGet, path, "", jsonCall(token))
	history := h.send(t, http.MethodGet, path+"/entries", "", jsonCall(token))
	fines := h.send(t, http.MethodGet, path+"/fineable-lessons", "", jsonCall(token))
	entries := h.send(t, http.MethodGet, financeRoot+"ledgers/"+ledger+"/entries", "", jsonCall(token))
	write := h.send(t, http.MethodPatch, path+"/settings", financeSettingsBody, jsonCall(token))

	for _, answer := range []response{read, entries, write, history, fines} {
		assertRefused(t, "withdrawn card", answer, http.StatusNotFound, "not_found")
	}
}

func anotherTutorsFinance(method, resource, suffix, body string) denialCase {
	return func(t *testing.T, h *authHarness) (response, response) {
		t.Helper()
		p := h.activeStudentInAGroup(t)
		intruder, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 3, "second-tutor@example.org")
		h.shareStudentWith(t, intruder, p.student)
		var id string
		switch resource {
		case "students":
			id = p.card.ID
		case "groups":
			id = p.group.ID
		case "lessons":
			id = h.lessonAt(t, p.tutorToken, p.card.ID, firstLessonDate, firstLessonLocal)
		case "ledgers":
			id = h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared)
		}
		if id == "" {
			t.Fatalf("missing fixture for %s", resource)
		}
		path := financeRoot + resource + "/"

		foreign := h.send(t, method, path+id+suffix, body, jsonCall(token))
		random := h.send(t, method, path+randomCardID+suffix, body, jsonCall(token))
		return foreign, random
	}
}

func TestLessonPriceRequiresTheDisplayedFreeFlag(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	token, _, lesson := h.invitedLesson(t)
	path := financeRoot + "lessons/" + lesson + "/price"
	free := `{"price_override":null,"free":true,"expected_price_override":null,"expected_free":false}`
	h.mustAnswer(t, h.send(t, http.MethodPatch, path, free, jsonCall(token)), http.StatusOK)

	answer := h.send(t, http.MethodPatch, path, financeLessonBody, jsonCall(token))

	assertRefused(t, "stale free flag", answer, http.StatusConflict, "conflict")
	if h.countRows(t, "SELECT count(*) FROM lessons WHERE id=$1::uuid AND free AND price_override IS NULL", lesson) != 1 {
		t.Fatal("a stale request changed the free lesson")
	}
}

func TestFinanceSettingsRejectInvalidPricesAndThresholds(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	calls := h.financeCalls(t, p)
	for _, change := range []struct {
		call       financeCall
		old, value string
	}{
		{calls[0], "38271596", "-1"},
		{calls[0], "71463298", "0"},
		{calls[1], "97137462", "100000001"},
		{calls[2], "23186745", "-1"},
		{calls[2], `"free":false`, `"free":true`},
	} {
		body := strings.Replace(change.call.body, change.old, change.value, 1)

		answer := h.send(t, change.call.method, change.call.path, body, jsonCall(p.tutorToken))

		assertRefused(t, change.call.path, answer, http.StatusUnprocessableEntity, "validation_failed")
	}
}
