package api_test

import (
	"net/http"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
)

const studentFinancePath = "/api/v1/me/finance/tutors"

func unrelatedFinanceTutor(t *testing.T, h *authHarness) (response, response) {
	t.Helper()
	p := h.activeStudentInAGroup(t)
	other, _ := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 3, "unrelated@example.org")
	headers := jsonCall(p.studentToken)

	return h.send(t, http.MethodGet, studentFinancePath+"/"+other.String(), "", headers), h.send(t, http.MethodGet, studentFinancePath+"/"+randomCardID, "", headers)
}

func (h *authHarness) studentHistory(t *testing.T, p endingParties, query string) response {
	t.Helper()
	return h.send(t, http.MethodGet, studentFinancePath+"/"+p.tutor.String()+query, "", jsonCall(p.studentToken))
}

func TestStudentHistoryOmitsPrivateChargesReversalsAndTransferSources(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	h.advance(t, time.Minute)
	h.writtenMoney(t, p)
	private := h.ledgerOfOrigin(t, p.card.ID, domain.LedgerTutorOnly)
	shared := h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared)
	destination := moneyDestination(shared, p.student.String(), "shared")
	payment := manualMoney(p.card.ID, "payments", destination).post(t, h, p.tutorToken, "additional-payment")
	hidden := manualMoney(p.card.ID, "corrections", destination).post(t, h, p.tutorToken, "hidden")
	lesson := h.lessonAt(t, p.tutorToken, p.card.ID, "2030-03-12", "18:00")
	h.exec2(t, `WITH charge AS (
 INSERT INTO ledger_entries(id,ledger_id,tutor_id,kind,amount,lesson_id,participant_relationship_id,created_at)
 SELECT gen_random_uuid(),id,tutor_id,'charge',100,$2::uuid,attached_relationship_id,opened_at-interval '1 day'
 FROM ledgers WHERE id=$1::uuid RETURNING *
 )
 INSERT INTO ledger_entries(id,ledger_id,tutor_id,kind,amount,reversed_entry_id,created_at)
 SELECT gen_random_uuid(),ledger_id,tutor_id,'reversal',amount,id,created_at+interval '1 day' FROM charge`, private, lesson)

	answer := h.studentHistory(t, p, "")

	history := decodeInto[schemas.StudentFinance](t, answer)
	if history.RelationshipID != p.card.ID || history.Balance != -moneyAmount || len(history.Entries) != 7 || history.Marks == nil || history.NextCursor != nil || strings.Contains(answer.body, private) || strings.Contains(answer.body, "Private fine note") {
		t.Fatal("wrong shared balance or history projection")
	}
	var total int64
	var fine, reversed string
	var transfers, notes int
	for _, e := range history.Entries {
		total += e.Amount
		if e.Note != nil {
			notes++
			if e.Kind != "correction" || e.ID == hidden.ID || *e.Note != "Confidential ledger note" {
				t.Fatal("disclosed private note")
			}
		}
		switch e.Kind {
		case "fine":
			fine = e.ID
			if e.Reason == nil || *e.Reason != "illness" || e.Amount != -23186745 {
				t.Fatal("individual fine lost reason or amount")
			}
		case "reversal":
			if e.ReversedEntryID == nil || e.Amount != 23186745 {
				t.Fatal("wrong reversal")
			}
			reversed = *e.ReversedEntryID
		case "carried_over":
			transfers++
		case "payment":
			if e.ID != payment.ID || e.MarkID != nil || e.Receipt != nil || e.Amount != moneyAmount {
				t.Fatal("wrong shared payment")
			}
		case "correction":
			if e.Amount != -moneyAmount {
				t.Fatal("wrong correction sign")
			}
		default:
			t.Fatalf("unexpected kind %s", e.Kind)
		}
	}
	if fine == "" || fine != reversed || notes != 1 || transfers != 2 || total != history.Balance {
		t.Fatal("history does not reconcile")
	}
}

func TestStudentBalanceListUsesOnlySharedLedgersOfActiveLinks(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	shared := h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared)
	manualMoney(p.card.ID, "payments", moneyDestination(shared, "", "")).post(t, h, p.tutorToken, "private")
	manualMoney(p.card.ID, "payments", moneyDestination(shared, p.student.String(), "shared")).post(t, h, p.tutorToken, "shared")
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 3, "former@example.org")
	former := h.linkedSignedIn(t, token, p.studentToken, cardName, studentEmail)
	h.mustAnswer(t, h.endAsTutor(t, token, former.ID), http.StatusOK)

	answer := h.send(t, http.MethodGet, studentFinancePath, "", jsonCall(p.studentToken))

	rows := decodeInto[schemas.StudentFinanceTutors](t, answer).Tutors
	if len(rows) != 1 || rows[0] != (schemas.StudentFinanceTutor{TutorID: p.tutor.String(), RelationshipID: p.card.ID, Balance: moneyAmount}) {
		t.Fatal("wrong active shared balances")
	}
}

func TestStudentFinanceRequiresActiveRelationship(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	h.mustAnswer(t, h.endAsTutor(t, p.tutorToken, p.card.ID), http.StatusOK)

	answer := h.studentHistory(t, p, "")

	assertRefused(t, "ended", answer, http.StatusNotFound, "not_found")
}

func TestStudentFinanceRefusesProvisionalAndReclaimPending(t *testing.T) {
	t.Parallel()
	for _, state := range []string{"provisional", "reclaim_pending"} {
		t.Run(state, func(t *testing.T) {
			t.Parallel()
			h := newFlowHarness(t)
			link := squattedLink(t, h)
			email := memberEmail(provisionalStudent)
			var token string
			status, code := http.StatusForbidden, "email_not_verified"
			if state == "reclaim_pending" {
				token = h.reclaimed(t, email)
				status, code = http.StatusNotFound, "not_found"
			} else {
				token = accessToken(t, h.login(t, email, newcomerPassword))
			}

			answer := h.send(t, http.MethodGet, studentFinancePath+"/"+link.tutor.String(), "", jsonCall(token))

			assertRefused(t, state, answer, status, code)
		})
	}
}

func TestStudentCursorCannotLeaveOwnSharedLedgerOrDateRange(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	other := h.linkedForChat(t, p.tutorToken, 10)
	shared := h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared)
	private := manualMoney(p.card.ID, "payments", moneyDestination(shared, "", "")).post(t, h, p.tutorToken, "private")
	paid := manualMoney(p.card.ID, "payments", moneyDestination(shared, p.student.String(), "shared")).post(t, h, p.tutorToken, "shared")
	path := studentFinancePath + "/" + p.tutor.String()
	for _, tc := range []struct{ token, path string }{
		{p.studentToken, path + "?cursor=" + private.ID},
		{p.studentToken, path + "?from=2030-03-01&to=2030-03-02&cursor=" + paid.ID},
		{other.studentToken, path + "?cursor=" + paid.ID},
		{p.studentToken, financeRoot + "ledgers/" + private.LedgerID + "/entries"},
		{other.studentToken, financeRoot + "students/" + p.card.ID + "/marks"},
		{p.tutorToken, path},
	} {
		answer := h.send(t, http.MethodGet, tc.path, "", jsonCall(tc.token))

		assertRefused(t, tc.path, answer, http.StatusNotFound, "not_found")
	}
}

func TestStudentHistoryValidatesCalendarBoundsAndCursor(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	for _, query := range []string{"?from=2030-03-10", "?to=2030-03-10", "?from=2030-02-29&to=2030-03-10", "?from=2030-03-10&to=2030-03-09", "?from=2030-03-10&to=2031-03-12", "?cursor=invalid"} {
		answer := h.studentHistory(t, p, query)

		assertRefused(t, query, answer, http.StatusUnprocessableEntity, "validation_failed")
	}
}

func TestStudentHistoryPagesOnlyEntriesAndFiltersByLocalDay(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	h.exec(t, "UPDATE users SET timezone='Asia/Yekaterinburg' WHERE id=$1::uuid", p.student.String())
	shared := h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared)
	h.exec(t, `INSERT INTO ledger_entries(id,ledger_id,tutor_id,kind,amount,direction,note,created_at)
 SELECT gen_random_uuid(),id,tutor_id,'correction',100,'up','Hidden adjustment',
 CASE WHEN n=0 THEN '2030-03-09 18:59:59+00'::timestamptz WHEN n=52 THEN '2030-03-10 19:00:00+00'::timestamptz
 ELSE '2030-03-09 19:00:00+00'::timestamptz END
 FROM ledgers CROSS JOIN generate_series(0,52) n WHERE id=$1::uuid`, shared)
	h.exec(t, `INSERT INTO payment_marks(id,tutor_id,relationship_id,student_id,paid_on,amount,state,reject_reason,created_at,decided_at)
 SELECT gen_random_uuid(),tutor_id,id,student_id,CASE WHEN n=0 THEN '2030-03-09'::date ELSE '2030-03-10'::date END,
 1872439,'rejected','Sensitive rejection',created_at-n*interval '1 day',created_at
 FROM relationships CROSS JOIN generate_series(0,60) n WHERE id=$1::uuid`, p.card.ID)
	start := len(h.logs.String())
	query := "?from=2030-03-10&to=2030-03-10"
	first := decodeInto[schemas.StudentFinance](t, h.studentHistory(t, p, query))

	var second schemas.StudentFinance
	if first.NextCursor != nil {
		second = decodeInto[schemas.StudentFinance](t, h.studentHistory(t, p, query+"&cursor="+*first.NextCursor))
	}

	if first.NextCursor == nil || len(first.Entries) != 50 || len(second.Entries) != 1 || second.NextCursor != nil || *first.NextCursor != first.Entries[49].ID || first.Balance != 5300 || second.Balance != 5300 {
		t.Fatal("incorrect date range, page size or total")
	}
	entries := append(first.Entries, second.Entries...)
	for i, e := range entries {
		if i > 0 && e.ID >= entries[i-1].ID || e.Note != nil || e.Amount != 100 || !e.CreatedAt.Equal(time.Date(2030, 3, 9, 19, 0, 0, 0, time.UTC)) {
			t.Fatal("entry outside range, repeated or out of order")
		}
	}
	for _, page := range []schemas.StudentFinance{first, second} {
		if len(page.Marks) != 60 {
			t.Fatal("marks paginated or filtered by creation time")
		}
		for i, m := range page.Marks {
			if m.PaidOn != "2030-03-10" || m.State != domain.PaymentRejected || m.RejectReason == nil || *m.RejectReason != "Sensitive rejection" || m.Receipt != nil || i > 0 && !m.CreatedAt.Before(page.Marks[i-1].CreatedAt) {
				t.Fatal("incorrect rejected mark or order")
			}
		}
	}
	for _, secret := range []string{"from=2030", "to=2030", "1872439", "Sensitive rejection", "Hidden adjustment", *first.NextCursor} {
		if strings.Contains(h.logs.String()[start:], secret) {
			t.Fatal("student history leaked into diagnostics")
		}
	}
}

func TestStudentHistoryDefaultsToThirtyLocalDatesIncludingToday(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	h.at(t, time.Date(2030, 3, 10, 22, 0, 0, 0, time.UTC))
	p := h.activeStudentInAGroup(t)
	h.exec(t, `INSERT INTO payment_marks(id,tutor_id,relationship_id,student_id,paid_on,amount,created_at)
 SELECT gen_random_uuid(),tutor_id,id,student_id,DATE '2030-03-11'-n,100,created_at-n*interval '1 minute'
 FROM relationships CROSS JOIN unnest(ARRAY[-1,0,29,30]) AS n WHERE id=$1::uuid`, p.card.ID)

	answer := h.studentHistory(t, p, "")

	history := decodeInto[schemas.StudentFinance](t, answer)
	if len(history.Marks) != 2 || history.Marks[0].PaidOn != "2030-03-11" || history.Marks[1].PaidOn != "2030-02-10" || history.Balance != 0 || history.Entries == nil {
		t.Fatal("default period is not the last thirty local dates")
	}
}

func TestStudentHistoryNeverMixesStudentsOfTheSameTutor(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	other := h.linkedForChat(t, p.tutorToken, 10)
	h.exec(t, `INSERT INTO payment_marks(id,tutor_id,relationship_id,student_id,paid_on,amount,note,created_at)
 SELECT gen_random_uuid(),tutor_id,id,student_id,DATE '2030-03-10',173872,'Other student note',created_at
 FROM relationships WHERE id=$1::uuid`, other.card)
	h.exec(t, `INSERT INTO ledger_entries(id,ledger_id,tutor_id,kind,amount,payment_date,created_at)
 SELECT gen_random_uuid(),id,tutor_id,'payment',173872,DATE '2030-03-10',opened_at
 FROM ledgers WHERE attached_relationship_id=$1::uuid AND kind='shared'`, other.card)

	answer := h.studentHistory(t, p, "?from=2029-03-09&to=2030-03-10")

	history := decodeInto[schemas.StudentFinance](t, answer)
	if history.Balance != 0 || len(history.Marks) != 0 || len(history.Entries) != 0 || strings.Contains(answer.body, "Other student note") {
		t.Fatal("read another student's ledger or marks")
	}
}
