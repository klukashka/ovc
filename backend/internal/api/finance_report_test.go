package api_test

import (
	"net/http"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
)

func (h *authHarness) readFinanceReport(t *testing.T, token, month string) schemas.FinanceReport {
	t.Helper()
	r := h.send(t, http.MethodGet, financeRoot+"report?month="+month, "", jsonCall(token))
	h.mustAnswer(t, r, http.StatusOK)
	if r.headers.Get("Cache-Control") != "no-store" {
		t.Fatal("cacheable finance report")
	}
	return decodeInto[schemas.FinanceReport](t, r)
}

func (h *authHarness) reportPrice(t *testing.T, token, path, body string) {
	t.Helper()
	h.mustAnswer(t, h.send(t, http.MethodPatch, financeRoot+path, body, jsonCall(token)), http.StatusOK)
}

func (h *authHarness) reportDefault(t *testing.T, token, card string) {
	t.Helper()
	h.reportPrice(t, token, "students/"+card+"/settings", `{"default_price":35000,"low_balance_threshold":null,"expected_default_price":null,"expected_low_balance_threshold":null}`)
}

func TestFinanceReportCountsEntriesRecordsAndLessonsInTutorMonth(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.at(t, time.Date(2030, time.March, 31, 12, 0, 0, 0, time.UTC))
	p := h.activeStudentInAGroup(t)
	token, card := p.tutorToken, p.card.ID
	h.reportDefault(t, token, card)
	old := h.lessonAt(t, token, card, "2030-03-31", "18:00")
	h.lessonAt(t, token, card, "2030-04-01", "00:00")
	missed := h.lessonAt(t, token, card, "2030-04-01", "02:00")
	cancelled := h.lessonAt(t, token, card, "2030-04-01", "05:00")
	h.mustAnswer(t, h.cancelCall(t, token, cancelled, "this", 1), http.StatusOK)
	h.tickAt(t, time.Date(2030, time.March, 31, 17, 0, 0, 0, time.UTC))
	h.tickAt(t, time.Date(2030, time.April, 1, 1, 0, 0, 0, time.UTC))
	token = h.relogin(t, tutorEmail)
	h.mustAnswer(t, h.putAttendance(t, token, old, card, "late", "absent_free"), http.StatusOK)
	h.mustAnswer(t, h.putAttendance(t, token, missed, card, "missed", "not_held"), http.StatusOK)
	shared := h.ledgerOfOrigin(t, card, domain.LedgerShared)
	destination := moneyDestination(shared, "", "")
	paid := manualMoney(card, "payments", destination).post(t, h, token, "payment")
	moneyEntries(t, carryMoney(card, paid.LedgerID, shared, p.student.String(), moneyAmount).send(t, h, token, "carry"), 2)
	correction := manualMoney(card, "corrections", moneyDestination(shared, "", paid.LedgerID)).post(t, h, token, "correction")
	reverseMoney(correction.ID).post(t, h, token, "reverse")
	manualFine(cancelled, card).post(t, h, token, "fine")
	income := moneyCall{financeRoot + "records", `{"kind":"income","amount":12000,"occurred_on":"2030-04-01","category":"Materials"}`}
	expense := moneyCall{financeRoot + "records", `{"kind":"expense","amount":90000000,"occurred_on":"2030-04-30","category":"Room"}`}
	h.mustAnswer(t, income.send(t, h, token, "income"), http.StatusCreated)
	h.mustAnswer(t, expense.send(t, h, token, "expense"), http.StatusCreated)
	start := len(h.logs.String())

	report := h.readFinanceReport(t, token, "2030-04")

	want := schemas.FinanceMonth{Month: "2030-04", Earned: 23221745, Received: 57283619, OtherIncome: 12000, Expenses: 90000000, Net: -32704381, Held: 1, Cancelled: 1, LoadMinutes: 60}
	previous := schemas.FinanceMonth{Month: "2030-03", Held: 1, LoadMinutes: 60}
	if report.Current != want || report.Previous != previous || report.Forecast == nil || *report.Forecast != (schemas.FinanceForecast{}) {
		t.Fatalf("unexpected report %+v, forecast %+v", report, report.Forecast)
	}
	logs := h.logs.String()[start:]
	if !strings.Contains(logs, "finance.report_read") {
		t.Fatal("missing report event")
	}
	assertNotLogged(t, logs, "57283619", "23221745", "Materials", "Room")
}

func TestFinanceReportDatesChargeByLessonAcrossBerlinClockChange(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	h.at(t, time.Date(2030, time.October, 31, 18, 0, 0, 0, time.UTC))
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	h.mustAnswer(t, h.send(t, http.MethodPatch, "/api/v1/users/me", `{"timezone":"Europe/Berlin"}`, jsonCall(token)), http.StatusOK)
	card := h.newCard(t, token, "October", "")
	h.reportDefault(t, token, card.ID)
	h.lessonAt(t, token, card.ID, "2030-10-31", "22:30")
	h.tickAt(t, time.Date(2030, time.October, 31, 23, 1, 0, 0, time.UTC))
	token = h.relogin(t, tutorEmail)

	report := h.readFinanceReport(t, token, "2030-10")

	if report.Current.Earned != 35000 || report.Current.Held != 1 || report.Forecast != nil {
		t.Fatalf("unexpected October report %+v", report)
	}
}

func TestFinanceReportPreviousMatchesEarlierMonth(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	token, card, _ := h.invitedLesson(t)
	h.reportDefault(t, token, card.ID)
	h.tickAt(t, firstLessonEnd.Add(domain.LessonEndGrace+time.Minute))
	token = h.relogin(t, tutorEmail)
	march := h.readFinanceReport(t, token, "2030-03")

	april := h.readFinanceReport(t, token, "2030-04")

	if april.Previous != march.Current || april.Previous.Earned != 35000 {
		t.Fatalf("previous %+v differs from %+v", april.Previous, march.Current)
	}
}

func TestFinanceForecastProjectsCurrentParticipantsAndPrices(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	token := p.tutorToken
	second := h.linkedForChat(t, token, 10)
	third := h.linkedForChat(t, token, 11)
	h.changeGroupMembers(t, token, p.group.ID, []string{second.card}, nil)
	group := h.newGroup(t, token, "Larger group", []string{p.card.ID, second.card, third.card})
	h.reportPrice(t, token, "groups/"+group.ID+"/price", financeGroupBody)
	override := h.scheduled(t, token, groupLessonFor(p.group.ID, firstLessonDate, "12:00")).Lessons[0].ID
	h.reportPrice(t, token, "lessons/"+override+"/price", financeLessonBody)
	h.scheduled(t, token, groupLessonFor(group.ID, firstLessonDate, "14:00"))
	h.reportDefault(t, token, p.card.ID)
	h.lessonAt(t, token, p.card.ID, firstLessonDate, "16:00")
	free := h.lessonAt(t, token, p.card.ID, firstLessonDate, "18:00")
	h.reportPrice(t, token, "lessons/"+free+"/price", `{"price_override":null,"free":true,"expected_price_override":null,"expected_free":false}`)
	h.lessonAt(t, token, second.card, firstLessonDate, "20:00")
	h.setRelationshipState(t, third.card, domain.RelationshipDiscarded)

	report := h.readFinanceReport(t, token, "2030-03")

	if report.Forecast == nil || *report.Forecast != (schemas.FinanceForecast{Lessons: 5, Unpriced: 1, Amount: 240683414}) {
		t.Fatalf("wrong forecast %+v", report.Forecast)
	}
}

func TestFinanceForecastStartsAtFutureLocalMidnight(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	token, card, _ := h.invitedLesson(t)
	h.reportDefault(t, token, card.ID)
	h.lessonAt(t, token, card.ID, "2030-04-01", "00:00")
	h.lessonAt(t, token, card.ID, "2030-05-01", "00:00")

	report := h.readFinanceReport(t, token, "2030-04")

	if report.Forecast == nil || *report.Forecast != (schemas.FinanceForecast{Lessons: 1, Amount: 35000}) {
		t.Fatalf("wrong April forecast %+v", report.Forecast)
	}
}

func TestFinanceForecastMatchesNextChargeTick(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	token, card, _ := h.invitedLesson(t)
	h.reportDefault(t, token, card.ID)
	before := h.readFinanceReport(t, token, "2030-03")

	h.tickAt(t, firstLessonEnd.Add(domain.LessonEndGrace+time.Minute))

	after := h.readFinanceReport(t, h.relogin(t, tutorEmail), "2030-03")
	if before.Forecast == nil || before.Forecast.Amount != 35000 || before.Forecast.Amount != after.Current.Earned || after.Forecast == nil || after.Forecast.Lessons != 0 {
		t.Fatalf("projected %+v, charged %+v", before.Forecast, after)
	}
}

func TestFinanceForecastSkipsAbsentFreeAmountBeforeHandling(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	h.at(t, firstLessonStart.Add(-time.Minute))
	token, card, lesson := h.invitedLesson(t)
	h.reportDefault(t, token, card.ID)
	h.joined(t, token, lesson)
	h.mustAnswer(t, h.putAttendance(t, token, lesson, card.ID, "absence", "absent_free"), http.StatusOK)
	h.mustAnswer(t, h.endCall(t, token, lesson), http.StatusOK)

	report := h.readFinanceReport(t, token, "2030-03")

	if report.Forecast == nil || *report.Forecast != (schemas.FinanceForecast{Lessons: 1, AwaitingCharge: 1}) {
		t.Fatalf("absent participant in forecast %+v", report.Forecast)
	}
}

func TestFinanceReportRejectsOutOfRangeMonths(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	for _, month := range []string{"2029-02", "2031-04", "2030-13", "2030-3", ""} {
		path := financeRoot + "report?month=" + month

		r := h.send(t, http.MethodGet, path, "", jsonCall(token))

		assertRefused(t, path, r, http.StatusUnprocessableEntity, "validation_failed")
	}
}

func TestFinanceReportInvalidStoredTimezone(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	h.unloadableTimezone(t, tutor)
	start := len(h.logs.String())

	r := h.send(t, http.MethodGet, financeRoot+"report?month=2030-03", "", jsonCall(token))

	assertRefused(t, "report", r, http.StatusInternalServerError, "internal")
	logs := h.logs.String()[start:]
	if !strings.Contains(logs, "finance.report_failed") || !strings.Contains(logs, "invalid_timezone") || strings.Contains(logs, "Nowhere/Unknown") {
		t.Fatal("unsafe or missing timezone diagnostic")
	}
}

func TestFinanceReportReversesFineAtOriginAndCashAtWriteTime(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	token, card, lesson := h.invitedLesson(t)
	h.mustAnswer(t, h.cancelCall(t, token, lesson, "this", 1), http.StatusOK)
	destination := moneyDestination("", "", h.ledgerOfOrigin(t, card.ID, domain.LedgerTutorOnly))
	payment := manualMoney(card.ID, "payments", destination).post(t, h, token, "payment")
	correction := manualMoney(card.ID, "corrections", destination).post(t, h, token, "correction")
	fine := manualFine(lesson, card.ID).post(t, h, token, "fine")
	h.at(t, time.Date(2030, time.March, 31, 21, 0, 0, 0, time.UTC))
	token = h.relogin(t, tutorEmail)
	reverseMoney(payment.ID).post(t, h, token, "reverse-payment")
	reverseMoney(correction.ID).post(t, h, token, "reverse-correction")
	reverseMoney(fine.ID).post(t, h, token, "reverse-fine")

	report := h.readFinanceReport(t, token, "2030-04")

	previous := schemas.FinanceMonth{Month: "2030-03", Cancelled: 1, Received: 57283619, Net: 57283619, CorrectionsDown: 57283619}
	current := schemas.FinanceMonth{Month: "2030-04", Received: -57283619, Net: -57283619, CorrectionsDown: -57283619}
	if report.Previous != previous || report.Current != current {
		t.Fatalf("wrong reversal months %+v", report)
	}
}

func TestFinanceReportIsolatesTutorTotalsAndForecast(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	h.reportDefault(t, p.tutorToken, p.card.ID)
	h.lessonAt(t, p.tutorToken, p.card.ID, firstLessonDate, "12:00")
	cancelled := h.lessonAt(t, p.tutorToken, p.card.ID, firstLessonDate, "14:00")
	h.mustAnswer(t, h.cancelCall(t, p.tutorToken, cancelled, "this", 1), http.StatusOK)
	manualFine(cancelled, p.card.ID).post(t, h, p.tutorToken, "fine")
	h.createIncome(t, p.tutorToken, moneyKey)
	_, other := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 3, "second-tutor@example.org")
	expense := moneyCall{recordsPath, `{` + recordExpenseFields + `}`}
	h.mustAnswer(t, expense.send(t, h, other, "expense"), http.StatusCreated)

	report := h.readFinanceReport(t, other, "2030-03")

	want := schemas.FinanceMonth{Month: "2030-03", Expenses: 61851, Net: -61851}
	if report.Current != want || report.Forecast == nil || *report.Forecast != (schemas.FinanceForecast{}) {
		t.Fatalf("report crossed tutor boundary: %+v, forecast %+v", report, report.Forecast)
	}
}

func (h *authHarness) legacyForecastLessons(t *testing.T, endGroup bool) endingParties {
	t.Helper()
	h.at(t, firstLessonStart.Add(-time.Minute))
	p := h.activeStudentInAGroup(t)
	token := p.tutorToken
	h.reportDefault(t, token, p.card.ID)
	group := h.scheduled(t, token, groupLessonFor(p.group.ID, firstLessonDate, firstLessonLocal)).Lessons[0].ID
	individual := h.lessonAt(t, token, p.card.ID, firstLessonDate, firstLessonLocal)
	h.lessonAt(t, token, p.card.ID, firstLessonDate, "20:00")
	ended, live := individual, group
	if endGroup {
		ended, live = group, individual
	}
	h.joined(t, token, ended)
	h.mustAnswer(t, h.endCall(t, token, ended), http.StatusOK)
	h.drainMeetingCleanup(t)
	h.clearForecastAttendance(t, ended)
	h.tickAt(t, firstLessonStart)
	h.joined(t, token, live)
	h.clearForecastAttendance(t, live)
	h.at(t, firstLessonStart.Add(time.Minute))
	return p
}

func (h *authHarness) clearForecastAttendance(t *testing.T, lesson string) {
	t.Helper()
	h.exec(t, "DELETE FROM lesson_attendance WHERE lesson_id=$1::uuid", lesson)
	h.exec(t, "UPDATE lessons SET attendance_written=false WHERE id=$1::uuid", lesson)
}

func assertLegacyForecast(t *testing.T, report schemas.FinanceReport) {
	t.Helper()
	want := schemas.FinanceMonth{Month: "2030-03", Held: 1, LoadMinutes: 60}
	forecast := schemas.FinanceForecast{Lessons: 1, Amount: 35000}
	if report.Current != want || report.Forecast == nil || *report.Forecast != forecast {
		t.Fatalf("unexpected month %+v or forecast %+v for legacy lessons", report.Current, report.Forecast)
	}
}

func TestFinanceForecastExcludesLegacyFrozenLessons(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.legacyForecastLessons(t, false)

	report := h.readFinanceReport(t, p.tutorToken, "2030-03")

	assertLegacyForecast(t, report)
}

func TestFinanceForecastIncludesUnprocessedGroupAttendance(t *testing.T) {
	t.Parallel()
	for _, phase := range []string{"live", "ended"} {
		t.Run(phase, func(t *testing.T) {
			t.Parallel()
			h := newAuthHarness(t)
			h.at(t, firstLessonStart.Add(-time.Minute))
			p := h.activeStudentInAGroup(t)
			token := p.tutorToken
			h.reportPrice(t, token, "groups/"+p.group.ID+"/price", financeGroupBody)
			lesson := h.scheduled(t, token, groupLessonFor(p.group.ID, firstLessonDate, firstLessonLocal)).Lessons[0].ID
			h.joined(t, token, lesson)
			want := schemas.FinanceForecast{Lessons: 1, Amount: 97137462}
			if phase == "ended" {
				h.mustAnswer(t, h.endCall(t, token, lesson), http.StatusOK)
				want.AwaitingCharge = 1
			}

			report := h.readFinanceReport(t, token, "2030-03")

			if report.Forecast == nil || *report.Forecast != want {
				t.Fatalf("forecast %+v, want %+v", report.Forecast, want)
			}
		})
	}
}
