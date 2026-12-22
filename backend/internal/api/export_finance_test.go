package api_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/services/finance"
)

func (world exportWorld) financeParties() endingParties {
	return endingParties{
		tutor: world.tutor.id, tutorToken: world.tutor.token, student: world.first.id,
		studentToken: world.first.token, card: world.firstCard, group: world.group,
	}
}

func (h *authHarness) seedFinanceFormats(t *testing.T, world exportWorld) {
	t.Helper()
	call := moneyCall{recordsPath, `{"kind":"income","amount":123450,"occurred_on":"2030-03-11","category":"=HYPERLINK(\"x\")"}`}
	h.mustAnswer(t, call.send(t, h, world.tutor.token, "formula"), http.StatusCreated)
	h.pendingPaymentMark(t, world.financeParties(), "date")
}

func assertFinanceFormats(t *testing.T, archive tutorArchive) {
	t.Helper()
	records, marks := archive.sheets["Income and expenses"], archive.sheets["Payments"]
	if len(records) != 2 || len(marks) != 2 {
		t.Fatal("expected one record and one mark")
	}
	for _, field := range []struct {
		row    []archiveCell
		column int
		style  string
		kind   string
		value  string
	}{
		{records[1], 3, "2", "inlineStr", `=HYPERLINK("x")`},
		{records[1], 2, "3", "", "1234.50"},
		{records[1], 1, "4", "", "47553"},
		{marks[1], 9, "4", "", "46812"},
	} {
		index := slices.IndexFunc(field.row, func(cell archiveCell) bool { return columnOf(cell.Reference) == field.column })
		if index < 0 {
			t.Fatalf("missing finance column %d", field.column)
		}
		cell := field.row[index]
		if cell.Style != field.style || cell.Type != field.kind || cellText(cell) != field.value || cell.Formula != nil {
			t.Errorf("cell %+v, want %q with style %s", cell, field.value, field.style)
		}
	}
	if !bytes.Contains(archive.parts["xl/styles.xml"], []byte(`quotePrefix="1"`)) {
		t.Error("missing quote prefix")
	}
}

func assertExportKeyOrder(t *testing.T, archive studentArchive, want []string) {
	t.Helper()
	decoder := json.NewDecoder(bytes.NewReader(archive.entries["data.json"]))
	if start, err := decoder.Token(); err != nil || start != json.Delim('{') {
		t.Fatalf("opening data.json object: %v, %v", start, err)
	}
	var keys []string
	for decoder.More() {
		key, err := decoder.Token()
		if err != nil {
			t.Fatal(err)
		}
		name, ok := key.(string)
		if !ok {
			t.Fatalf("unexpected key %v", key)
		}
		keys = append(keys, name)
		var value json.RawMessage
		if err := decoder.Decode(&value); err != nil {
			t.Fatal(err)
		}
	}
	if !slices.Equal(keys, want) || archive.data.FormatVersion != 2 {
		t.Errorf("export version %d, keys %v, want version 2 and %v", archive.data.FormatVersion, keys, want)
	}
}

func assertFinanceItems(t *testing.T, label string, exported, routed []json.RawMessage, extra ...string) {
	t.Helper()
	ordered := func(items []json.RawMessage) []json.RawMessage {
		copied := slices.Clone(items)
		slices.SortFunc(copied, func(left, right json.RawMessage) int {
			return strings.Compare(identifierOf(t, left), identifierOf(t, right))
		})
		return copied
	}
	assertSameItems(t, label, ordered(exported), ordered(routed), append(extra, "receipt")...)
}

func (h *authHarness) assertTutorFinanceRoutes(t *testing.T, token string, archive tutorArchive, cards ...string) {
	t.Helper()
	data := archive.tutor
	var ledgers, entries, marks []json.RawMessage
	for _, card := range cards {
		path := financeRoot + "students/" + card
		ledgers = append(ledgers, h.routeArray(t, token, path, "ledgers")...)
		entries = append(entries, h.routeArray(t, token, path+"/entries", "entries")...)
		marks = append(marks, h.routeArray(t, token, path+"/marks", "marks")...)
	}
	assertFinanceItems(t, "ledgers", data.Ledgers, ledgers, "attached_relationship_id", "name", "label")
	assertFinanceItems(t, "entries", data.LedgerEntries, entries, "student", "starts_at", "mark_id")
	assertFinanceItems(t, "marks", data.PaymentMarks, marks, "student", "relationship_id")
	assertFinanceItems(t, "records", data.FinanceRecords, h.routeArray(t, token, recordsMonth, "items"))
	reports := make(map[string]json.RawMessage)
	for _, raw := range data.MonthlyReports {
		reports[decodedAs[schemas.FinanceReport](t, raw).Current.Month] = raw
	}
	if len(data.MonthlyReports) != 13 || len(archive.rows("Monthly report")) != 13 {
		t.Fatal("expected exactly thirteen months of reports")
	}
	for offset := -12; offset <= 0; offset++ {
		month := h.now(t).AddDate(0, offset, 0).Format("2006-01")
		routed := h.routedObject(t, token, financeRoot+"report?month="+month)
		assertReportCells(t, archive.rowStartingWith("Monthly report", month), decodedAs[schemas.FinanceReport](t, routed))
		if canonicalItem(t, reports[month]) != canonicalItem(t, routed) || archive.rowStartingWith("Monthly report", month) == nil {
			t.Errorf("missing or different report for %s", month)
		}
	}
}

func assertReportCells(t *testing.T, row []string, report schemas.FinanceReport) {
	t.Helper()
	m := report.Current
	amount := func(index int, want int64) {
		t.Helper()
		raw := cellAt(row, index)
		got, err := strconv.ParseInt(strings.Replace(raw, ".", "", 1), 10, 64)
		if err != nil || len(raw) < 4 || raw[len(raw)-3] != '.' || got != want {
			t.Errorf("%s column %d: %q, want %d kopecks", m.Month, index, raw, want)
		}
	}
	for i, v := range []int64{m.Earned, m.Received, m.CorrectionsUp, m.CorrectionsDown, m.OtherIncome, m.Expenses, m.Net} {
		amount(i+1, v)
	}
	counts := []int64{m.Held, m.Cancelled, m.LoadMinutes}
	if f := report.Forecast; f != nil {
		amount(11, f.Amount)
		counts = append(counts, f.Lessons, f.Unpriced, f.AwaitingCharge)
	} else {
		for i := 11; i < 15; i++ {
			if cellAt(row, i) != "" {
				t.Errorf("%s has unexpected forecast", m.Month)
			}
		}
	}
	for i, v := range counts {
		index := 8 + i
		if i >= 3 {
			index++
		}
		if cellAt(row, index) != strconv.FormatInt(v, 10) {
			t.Errorf("%s column %d: want %d", m.Month, index, v)
		}
	}
}

func (h *authHarness) exportLedgerAttachments(t *testing.T, world exportWorld) string {
	t.Helper()
	merged := h.newCard(t, world.tutor.token, "Merged finance card", "")
	h.seedLedgerHistory(t, merged.ID)
	if acceptedTutor(t, h.acceptSignedIn(t, world.first.token, linkToken(t, merged.Invitation))).RelationshipID != world.firstCard.ID {
		t.Fatal("the merge did not keep the active card")
	}
	provisional, _ := h.provisionalStudent(t, world.tutor)
	h.seedLedgerHistory(t, provisional.ID)
	return decodeRemoval(t, h.removeStudent(t, world.tutor.token, provisional.ID)).NewCard.ID
}

func (h *authHarness) seedExportFinances(t *testing.T, world exportWorld) []string {
	t.Helper()
	p := world.financeParties()
	h.writtenMoney(t, p)
	paid := h.sharedReceiptPayment(t, p)
	file := h.uploadReceipt(t, p.tutorToken, p.card.ID)
	h.mustAnswer(t, h.bindReceipt(t, p.tutorToken, paid, file, "attach"), http.StatusOK)
	pending := h.markWithReceipt(t, p, "pending")
	for _, decision := range []string{"confirm", "reject"} {
		mark := h.pendingPaymentMark(t, p, decision)
		h.mustAnswer(t, paymentMarkDecision(mark.ID, decision).send(t, h, p.tutorToken, decision), http.StatusOK)
	}
	record := h.expenseWithReceipt(t, p.tutorToken)
	h.createIncome(t, p.tutorToken, "income-one")
	h.createIncome(t, p.tutorToken, "income-two")
	return []string{file, pending.Receipt.AttachmentID, record.Receipt.AttachmentID}
}

func assertNoFinanceReceipts(t *testing.T, archive studentArchive, attachments []string) {
	t.Helper()
	if len(archive.entries) != 3 || bytes.Contains(archive.entries["data.json"], []byte(`"receipt`)) {
		t.Errorf("unexpected receipt key or files in %v", archive.entryNames())
	}
	for _, id := range attachments {
		if archive.holdsText(id) {
			t.Error("a receipt attachment appears in the export")
		}
	}
	for name, rows := range archive.sheets {
		for _, cell := range rows[0] {
			if strings.Contains(strings.ToLower(cellText(cell)), "receipt") {
				t.Errorf("receipt column in %s", name)
			}
		}
	}
}

func TestTutorExportMatchesTheFinanceRoutes(t *testing.T) {
	t.Parallel()
	h := newExportPagedHarness(t, 2)
	world := h.exportWorld(t)
	files := h.seedExportFinances(t, world)
	fresh := h.exportLedgerAttachments(t, world)
	h.at(t, firstLessonStart.Add(-time.Minute))
	world.tutor = h.signedInAgain(t, world.tutor)
	h.setChargePrice(t, world.secondCard.ID)
	lesson := h.endedChargeLesson(t, world.tutor.token, world.secondCard.ID)
	h.tick(t)
	h.checkCharges(t, lesson, world.secondCard.ID, world.secondCard.ID, domain.LedgerShared, 1, 0)
	start := len(h.logs.String())

	_, tutor := h.tutorArchiveOf(t, world.tutor)
	_, student := h.studentArchiveOf(t, h.signedInAgain(t, world.first))

	assertExportKeyOrder(t, tutor.studentArchive, []string{
		"format_version", "exported_at", "role", "account", "students", "groups", "lessons", "series", "issues", "submissions",
		"library_folders", "library_items", "templates", "bank_tasks", "bank_basket", "program_lessons", "ledgers", "ledger_entries",
		"payment_marks", "finance_records", "monthly_reports", "messages", "files",
	})
	library := slices.Index(tutor.names, "Library")
	if library < 0 || len(tutor.names) < library+5 || !slices.Equal(tutor.names[library+1:library+5],
		[]string{"Ledger", "Payments", "Income and expenses", "Monthly report"}) || slices.Index(tutor.names, "Messages") < library+5 {
		t.Errorf("wrong finance sheet order: %v", tutor.names)
	}
	if len(tutor.rows("Ledger")) != len(tutor.tutor.LedgerEntries) || len(tutor.rows("Payments")) != 6 || len(tutor.rows("Income and expenses")) != 3 {
		t.Error("finance sheets lost or duplicated entries, marks or records")
	}
	assertNoFinanceReceipts(t, tutor.studentArchive, files)
	assertNoFinanceReceipts(t, student, files)
	for _, marker := range []string{"Confidential ledger note", "Private course", "Private payment details", "Private rejection reason", "57283619", "8673951", "68391247"} {
		if strings.Contains(h.logs.String()[start:], marker) {
			t.Error("a finance marker reached the logs during export")
		}
	}
	h.assertTutorFinanceRoutes(t, world.tutor.token, tutor, world.firstCard.ID, world.secondCard.ID, fresh)
}

type studentFinanceCopy struct {
	Tutor   json.RawMessage   `json:"tutor"`
	Entries []json.RawMessage `json:"entries"`
	Marks   []json.RawMessage `json:"marks"`
}

func onlyExportedTutor(t *testing.T, archive studentArchive) studentFinanceCopy {
	t.Helper()
	root := decodedAs[map[string]json.RawMessage](t, archive.entries["data.json"])
	finance := decodedAs[[]studentFinanceCopy](t, root["finance"])
	if len(finance) != 1 {
		t.Fatalf("expected one active tutor, got %d", len(finance))
	}
	return finance[0]
}

func (h *authHarness) studentExportCharge(t *testing.T, world exportWorld) {
	t.Helper()
	token := world.tutor.token
	h.exec(t, "UPDATE groups SET default_price=35000 WHERE id=$1::uuid", world.group.ID)
	lesson := h.scheduled(t, token, groupLessonFor(world.group.ID, firstLessonDate, firstLessonLocal)).Lessons[0].ID
	h.seedPrivateLessonNote(t, token, lesson, "Private lesson plan")
	h.joined(t, token, lesson)
	h.mustAnswer(t, h.putAttendance(t, token, lesson, world.firstCard.ID, "absence", domain.AttendanceAbsentFree), http.StatusOK)
	h.mustAnswer(t, h.endCall(t, token, lesson), http.StatusOK)
	h.tick(t)
	h.checkCharges(t, lesson, world.secondCard.ID, world.secondCard.ID, domain.LedgerShared, 1, 0)
}

func TestStudentExportKeepsOnlyTheActiveTutorsSharedFinanceHistory(t *testing.T) {
	t.Parallel()
	h := newExportPagedHarness(t, 2)
	h.at(t, firstLessonStart.Add(-time.Minute))
	world := h.exportWorld(t)
	p := world.financeParties()
	ended := h.linkedSignedIn(t, world.outsider.token, world.first.token, "Other practice", firstExportEmail)
	another := h.ledgerOfOrigin(t, ended.ID, domain.LedgerShared)
	endedPayment := manualMoney(ended.ID, "payments", moneyDestination(another, p.student.String(), "shared")).post(t, h, world.outsider.token, "ended")
	endedMark := decodeInto[schemas.PaymentMark](t, createPaymentMark(world.outsider.id.String()).send(t, h, p.studentToken, "ended"))
	h.ended(t, world.outsider.token, ended.ID)
	h.studentExportCharge(t, world)
	shared := h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared)
	private := manualMoney(p.card.ID, "corrections", moneyDestination(shared, "", "")).post(t, h, p.tutorToken, "private")
	hidden := manualMoney(p.card.ID, "corrections", moneyDestination(shared, p.student.String(), "shared"))
	hidden.post(t, h, p.tutorToken, "hidden")
	visible := hidden
	visible.body = strings.Replace(visible.body, "Confidential ledger note", "Shared adjustment", 1)
	visible.body = strings.Replace(visible.body, `"note_visible":false`, `"note_visible":true`, 1)
	visible.post(t, h, p.tutorToken, "visible")
	h.sharedReceiptPayment(t, p)
	h.createIncome(t, p.tutorToken, "income")
	otherMark := decodeInto[schemas.PaymentMark](t, createPaymentMark(p.tutor.String()).send(t, h, world.second.token, "other"))
	h.pendingPaymentMark(t, p, "own")
	for _, action := range []string{"confirm", "reject"} {
		mark := h.pendingPaymentMark(t, p, action)
		h.mustAnswer(t, paymentMarkDecision(mark.ID, action).send(t, h, p.tutorToken, action), http.StatusOK)
	}

	_, archive := h.studentArchiveOf(t, world.first)

	assertExportKeyOrder(t, archive, []string{"format_version", "exported_at", "role", "account", "tutors", "lessons", "homework", "submissions", "program_lessons", "finance", "messages", "files"})
	finance := onlyExportedTutor(t, archive)
	path := studentFinancePath + "/" + p.tutor.String()
	assertSameItems(t, "active tutors", []json.RawMessage{finance.Tutor}, h.routeArray(t, p.studentToken, studentFinancePath, "tutors"))
	assertFinanceItems(t, "shared history", finance.Entries, h.routeArray(t, p.studentToken, path, "entries"))
	assertFinanceItems(t, "own marks", finance.Marks, h.routeArray(t, p.studentToken, path+"?from=2028-02-29&to=2028-02-29", "marks"))
	if len(archive.rows("Balance history")) != len(finance.Entries) || len(archive.rows("Payment marks")) != 3 || !slices.Contains(archive.cellTexts(), "Shared adjustment") {
		t.Error("student finance sheets lost history, marks or visible notes")
	}
	for _, secret := range []string{private.ID, private.LedgerID, endedPayment.ID, endedMark.ID, otherMark.ID, "Confidential ledger note", "Private lesson plan", "Private course", "Private income note", "-35000", "-350.00", "tutor_only"} {
		if archive.holdsText(secret) {
			t.Errorf("student archive disclosed %q", secret)
		}
	}
}

func TestStudentExportIncludesEntriesFourHundredDaysApart(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	world := h.exportWorld(t)
	p := world.financeParties()
	h.sharedReceiptPayment(t, p)
	h.at(t, authStart.AddDate(0, 0, 400))
	student := h.signedInAgain(t, world.first)
	shared := h.ledgerOfOrigin(t, p.card.ID, domain.LedgerShared)
	manualMoney(p.card.ID, "payments", moneyDestination(shared, p.student.String(), "shared")).post(t, h, h.signedInAgain(t, world.tutor).token, "later")

	_, archive := h.studentArchiveOf(t, student)

	var entries []json.RawMessage
	for _, date := range []time.Time{authStart, h.now(t)} {
		day := date.Format(time.DateOnly)
		path := studentFinancePath + "/" + p.tutor.String() + "?from=" + day + "&to=" + day
		entries = append(entries, h.routeArray(t, student.token, path, "entries")...)
	}
	if len(entries) != 2 || len(archive.rows("Balance history")) != 2 {
		t.Fatal("expected both payments 400 days apart")
	}
	assertFinanceItems(t, "full history", onlyExportedTutor(t, archive).Entries, entries)
}

func (h *authHarness) withdrawnExportLedger(t *testing.T, token, name, email string, routes ...string) string {
	t.Helper()
	card := h.newCard(t, token, name, email)
	ledger := ""
	for _, route := range routes {
		ledger = manualMoney(card.ID, route, moneyDestination("", "", ledger)).post(t, h, token, card.ID).LedgerID
	}
	h.mustAnswer(t, h.cardCall(t, token, http.MethodDelete, card.ID, "", ""), http.StatusNoContent)
	return card.ID
}

func TestTutorExportReconcilesDiscardedLedgersAndExcludesAnotherPractice(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	world := h.exportWorld(t)
	token := world.tutor.token
	other := h.linkedSignedIn(t, world.outsider.token, world.second.token, "Other practice card", secondExportEmail)
	h.seedLedgerHistory(t, other.ID)
	foreign := h.withdrawnExportLedger(t, world.outsider.token, "Another former card", "", "payments")
	h.setAccount(t, world.first.id, "Erased account name", domain.LanguageEnglish)
	h.sharedReceiptPayment(t, world.financeParties())
	h.seedLedgerHistory(t, world.firstCard.ID)
	positive := h.withdrawnExportLedger(t, token, "Erased payer", "erased-payer@example.org", "payments")
	negative := h.withdrawnExportLedger(t, token, "Erased debtor", "", "corrections")
	zero := h.withdrawnExportLedger(t, token, "Erased zero", "", "payments", "corrections")
	h.mustAnswer(t, h.deleteMe(t, world.first.token, world.first.password), http.StatusNoContent)
	h.tickAt(t, h.deletedAtOf(t, world.first.id).Add(domain.DeletedAccountRetention))
	tutor := h.signedInAgain(t, world.tutor)

	_, archive := h.tutorArchiveOf(t, tutor)

	if held := archive.heldTexts("Erased account name", "First student", firstExportEmail, "Erased payer", "erased-payer@example.org",
		"Erased debtor", "Erased zero", other.ID, foreign); len(held) != 0 {
		t.Errorf("erased or foreign fields in archive: %v", held)
	}
	wanted := map[string]domain.LabelKind{
		world.firstCard.ID: domain.LabelFormerStudent, positive: domain.LabelWithdrawnStudent,
		negative: domain.LabelWithdrawnStudent, zero: domain.LabelWithdrawnStudent,
	}
	cards := archive.cards(t)
	totals := map[string]int64{}
	ledgers := map[string]schemas.TutorExportFinanceLedger{}
	for _, ledger := range decodedItems[schemas.TutorExportFinanceLedger](t, archive.tutor.Ledgers) {
		card := ledger.AttachedRelationshipID
		if _, live := cards[card]; live {
			if card != world.secondCard.ID {
				t.Fatalf("unexpected live ledger %s", ledger.ID)
			}
			continue
		}
		if label, expected := wanted[card]; !expected || ledger.Label == nil || *ledger.Label != label || ledger.Name != nil {
			t.Fatalf("unexpected discarded ledger %+v", ledger)
		}
		totals[card] += ledger.Balance
		ledgers[ledger.ID] = ledger
	}
	if len(totals) != 4 || len(ledgers) != 5 || totals[zero] != 0 || totals[world.firstCard.ID] != moneyAmount+2000 {
		t.Fatalf("unexpected discarded totals %v", totals)
	}
	balances := decodeInto[schemas.FinanceBalances](t, h.searchBalances(t, tutor.token, "{}"))
	var got, want []string
	for card, total := range totals {
		if total != 0 {
			got = append(got, fmt.Sprintf("%s:%d", wanted[card], total))
		}
	}
	for _, row := range balances.Rows {
		if row.Kind == "former" && row.Label != nil {
			want = append(want, fmt.Sprintf("%s:%d", *row.Label, row.Balance))
		}
	}
	slices.Sort(got)
	slices.Sort(want)
	if len(want) != 3 || !slices.Equal(got, want) {
		t.Errorf("discarded totals %v, balances route %v", got, want)
	}
	assertDiscardedLedgerRows(t, archive, ledgers)
}

func assertDiscardedLedgerRows(t *testing.T, archive tutorArchive, ledgers map[string]schemas.TutorExportFinanceLedger) {
	t.Helper()
	sums := map[string]int64{}
	entries := map[string]schemas.TutorExportFinanceEntry{}
	for _, entry := range decodedItems[schemas.TutorExportFinanceEntry](t, archive.tutor.LedgerEntries) {
		if _, ok := ledgers[entry.LedgerID]; !ok {
			t.Fatalf("foreign entry %s", entry.ID)
		}
		entries[entry.ID] = entry
	}
	if len(entries) != 6 || len(archive.tutor.LedgerEntries) != 6 {
		t.Fatalf("expected six discarded entries, got %d", len(entries))
	}
	for _, row := range archive.rows("Ledger") {
		entry, ok := entries[cellAt(row, 11)]
		if !ok || cellAt(row, 12) != entry.LedgerID {
			t.Fatalf("unknown or duplicate entry: %q", row)
		}
		delete(entries, entry.ID)
		label := string(*ledgers[entry.LedgerID].Label)
		amount := cellAt(row, 4)
		kopecks, err := strconv.ParseInt(strings.Replace(amount, ".", "", 1), 10, 64)
		if err != nil || len(amount) < 4 || amount[len(amount)-3] != '.' || kopecks != entry.SignedAmount || cellAt(row, 1) != label {
			t.Errorf("incorrect discarded entry row %q", row)
		}
		sums[entry.LedgerID] += kopecks
	}
	for id, ledger := range ledgers {
		if total, ok := sums[id]; !ok || total != ledger.Balance {
			t.Errorf("ledger %s: sheet total %d, balance %d", id, total, ledger.Balance)
		}
	}
	if len(entries) != 0 {
		t.Error("discarded entries missing from Ledger")
	}
}

func (h *authHarness) exportRecordPage(t *testing.T, tutor domain.UserID, before *finance.ExportCursor) []schemas.TutorExportFinanceRecord {
	t.Helper()
	var page []schemas.TutorExportFinanceRecord
	err := h.store.WithReadTx(t.Context(), func(repos repositories.Repositories) error {
		var err error
		page, _, err = finance.ExportRecordsIn(t.Context(), repos, tutor, before, 2)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	return page
}

func TestFinanceExportRecordPagingSurvivesDateEditsAcrossTheCursor(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	tutor := h.exportAccountAs(t, domain.RoleTutor, 1, tutorEmail)
	var ids []string
	for day := 10; day <= 14; day++ {
		h.advance(t, time.Second)
		date := fmt.Sprintf("2030-03-%02d", day)
		create := moneyCall{recordsPath, strings.Replace(incomeBody, "2030-03-31", date, 1)}
		record := decodeCreatedRecord(t, create.send(t, h, tutor.token, date))
		ids = append(ids, record.ID)
	}
	slices.Reverse(ids)
	move := func(id, date string) {
		t.Helper()
		body := `{"version":1,` + strings.TrimPrefix(strings.Replace(incomeBody, "2030-03-31", date, 1), "{")
		h.mustAnswer(t, h.send(t, http.MethodPatch, recordsPath+"/"+id, body, jsonCall(tutor.token)), http.StatusOK)
	}

	first := h.exportRecordPage(t, tutor.id, nil)
	if len(first) != 2 {
		t.Fatalf("first page has %d records, want two", len(first))
	}
	before := &finance.ExportCursor{CreatedAt: first[1].CreatedAt, ID: first[1].ID}
	move(ids[0], "2030-03-30")
	move(ids[4], "2030-03-01")
	move(ids[1], "2030-03-03")
	move(ids[2], "2030-03-29")
	second := h.exportRecordPage(t, tutor.id, before)
	if len(second) != 2 {
		t.Fatalf("second page has %d records, want two", len(second))
	}
	last := h.exportRecordPage(t, tutor.id, &finance.ExportCursor{CreatedAt: second[1].CreatedAt, ID: second[1].ID})

	var got []string
	for _, page := range [][]schemas.TutorExportFinanceRecord{first, second, last} {
		for _, record := range page {
			got = append(got, record.ID)
		}
	}
	if !slices.Equal(got, ids) {
		t.Fatalf("export after date edits returned %v, want each record once in creation order %v", got, ids)
	}
	if second[0].OccurredOn != "2030-03-29" || last[0].OccurredOn != "2030-03-01" {
		t.Error("later pages did not read the edited dates")
	}
}

func TestExportShowsOnlyOutstandingFinesAsReversibleAfterWithdrawal(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	tutor := h.exportAccountAs(t, domain.RoleTutor, 1, tutorEmail)
	card := h.newCard(t, tutor.token, cardName, studentEmail)
	lesson := h.lessonAt(t, tutor.token, card.ID, firstLessonDate, firstLessonLocal)
	h.mustAnswer(t, h.cardCall(t, tutor.token, http.MethodDelete, card.ID, "", ""), http.StatusNoContent)
	first := manualFine(lesson, card.ID).post(t, h, tutor.token, "first")
	duplicate := manualFine(lesson, card.ID).post(t, h, tutor.token, "duplicate")
	reverseMoney(duplicate.ID).post(t, h, tutor.token, "undo")

	_, archive := h.tutorArchiveOf(t, tutor)

	entries := decodedItems[schemas.TutorExportFinanceEntry](t, archive.tutor.LedgerEntries)
	if len(entries) != 3 {
		t.Fatalf("got %d entries", len(entries))
	}
	for _, item := range entries {
		if item.CanUndo != (item.ID == first.ID) {
			t.Errorf("unexpected undo availability for %s", item.ID)
		}
	}
}

func TestTutorExportForecastExcludesLegacyFrozenLessons(t *testing.T) {
	t.Parallel()
	h := newExportPagedHarness(t, 2)
	p := h.legacyForecastLessons(t, true)
	owner := exportAccount{id: p.tutor, token: p.tutorToken, email: tutorEmail, password: accountPassword}

	_, archive := h.tutorArchiveOf(t, owner)

	for _, report := range decodedItems[schemas.FinanceReport](t, archive.tutor.MonthlyReports) {
		if report.Current.Month == "2030-03" {
			assertLegacyForecast(t, report)
			assertReportCells(t, archive.rowStartingWith("Monthly report", report.Current.Month), report)
			return
		}
	}
	t.Fatal("missing March report")
}
