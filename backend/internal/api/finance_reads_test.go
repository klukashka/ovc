package api_test

import (
	"net/http"
	"testing"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
)

func TestCardEntriesPageAcrossLedgersAndResolveReversalsBeyondThePage(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	token, card := p.tutorToken, p.card.ID
	shared := h.ledgerOfOrigin(t, card, domain.LedgerShared)
	paid := manualMoney(card, "payments", moneyDestination(shared, "", "")).post(t, h, token, "payment")
	h.exec(t, `INSERT INTO ledger_entries(id,ledger_id,tutor_id,kind,amount,direction,note,created_at)
 SELECT gen_random_uuid(),id,tutor_id,'correction',n,'down','Adjustment',opened_at+interval '1 second'
 FROM ledgers CROSS JOIN generate_series(1,31) n WHERE id=$1::uuid`, shared)
	h.at(t, h.now(t).Add(time.Minute))
	reversal := reverseMoney(paid.ID).post(t, h, token, "reverse")
	path := financeRoot + "students/" + card + "/entries"
	other := h.newCard(t, token, "Other card", "")
	foreign := manualMoney(other.ID, "payments", moneyDestination("", "", "")).post(t, h, token, "other")

	first := decodeInto[schemas.FinanceEntries](t, h.send(t, http.MethodGet, path, "", jsonCall(token)))
	var last schemas.FinanceEntries
	if first.NextCursor != nil {
		last = decodeInto[schemas.FinanceEntries](t, h.send(t, http.MethodGet, path+"?cursor="+*first.NextCursor, "", jsonCall(token)))
	}
	malformed := h.send(t, http.MethodGet, path+"?cursor=wrong", "", jsonCall(token))
	outside := h.send(t, http.MethodGet, path+"?cursor="+foreign.ID, "", jsonCall(token))

	if len(first.Entries) != 30 || len(last.Entries) != 3 || last.NextCursor != nil {
		t.Fatal("expected exactly 30 and 3 entries")
	}
	items := append(first.Entries, last.Entries...)
	if items[0].ID != reversal.ID || items[0].SignedAmount != -moneyAmount || items[0].CanUndo {
		t.Fatal("wrong reversal effect")
	}
	for i, item := range items[1:32] {
		if item.LedgerID != shared || item.LedgerKind != domain.LedgerShared || item.Kind != "correction" || item.SignedAmount != -item.Amount || !item.CanUndo || i > 0 && items[i].ID <= item.ID {
			t.Fatal("unordered or repeated shared entry")
		}
	}
	original := items[32]
	if original.ID != paid.ID || original.LedgerKind != domain.LedgerTutorOnly || original.ReversedAt == nil || !original.ReversedAt.Equal(reversal.CreatedAt) || original.CanUndo || original.Receipt != nil || original.SignedAmount != moneyAmount {
		t.Fatal("private payment lost its reversal across pages")
	}
	for _, refused := range []response{malformed, outside} {
		if refused.status != http.StatusUnprocessableEntity || fieldList(t, refused) != "query.cursor:invalid" {
			t.Fatal("accepted malformed or unrelated cursor")
		}
	}
}

func TestCardEntriesAllowOnlyAnOriginalOutstandingOutgoingLegToBeUndone(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	token, card, student := p.tutorToken, p.card.ID, p.student.String()
	shared := h.ledgerOfOrigin(t, card, domain.LedgerShared)
	paid := manualMoney(card, "payments", moneyDestination(shared, "", "")).post(t, h, token, "payment")
	carry := carryMoney(card, paid.LedgerID, shared, student, moneyAmount)
	first := moneyEntries(t, carry.send(t, h, token, "first"), 2)
	undo := moneyEntries(t, undoMoney(*first[0].TransferID, shared, student, moneyAmount).send(t, h, token, "undo"), 2)
	second := moneyEntries(t, carry.send(t, h, token, "second"), 2)

	response := h.send(t, http.MethodGet, financeRoot+"students/"+card+"/entries", "", jsonCall(token))

	page := decodeInto[schemas.FinanceEntries](t, response)
	if len(page.Entries) != 7 {
		t.Fatal("incomplete transfer history")
	}
	for _, item := range page.Entries {
		if item.ID == paid.ID {
			continue
		}
		if item.TransferID == nil {
			t.Fatal("missing transfer identifier")
		}
		ready := *item.TransferID == *second[0].TransferID && item.Kind == "transfer_out"
		if item.CanUndo != ready || (item.ReversedAt != nil) != (*item.TransferID == *first[0].TransferID) || item.ReversedAt != nil && !item.ReversedAt.Equal(undo[0].CreatedAt) {
			t.Fatalf("incorrect transfer actions for %s", item.ID)
		}
	}
}

func TestCancelledGroupShowsOnlyOutstandingFinesAndUsesGroupPrice(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	token, card := p.tutorToken, p.card.ID
	other := h.linkedForChat(t, token, 10)
	h.changeGroupMembers(t, token, p.group.ID, []string{other.card}, nil)
	h.setChargePrice(t, card)
	h.exec(t, "UPDATE groups SET default_price=27000 WHERE id=$1::uuid", p.group.ID)
	lesson := h.scheduled(t, token, groupLessonFor(p.group.ID, firstLessonDate, firstLessonLocal)).Lessons[0]
	h.cancelledThis(t, token, lesson)
	fine := manualFine(lesson.ID, card).post(t, h, token, "fine")
	reverseMoney(fine.ID).post(t, h, token, "reverse")
	manualFine(lesson.ID, other.card).post(t, h, token, "other-participant")
	h.lessonAt(t, token, card, "2030-03-12", "18:00")

	cancelled := h.send(t, http.MethodGet, financeRoot+"lessons/"+lesson.ID, "", jsonCall(token))
	eligible := h.send(t, http.MethodGet, financeRoot+"students/"+card+"/fineable-lessons", "", jsonCall(token))

	detail := decodeInto[schemas.FinanceLesson](t, cancelled)
	list := decodeInto[schemas.FineableLessons](t, eligible)
	if detail.PriceEditable || len(detail.FineableLessons) != 2 || len(list.Lessons) != 1 || list.Lessons[0].RelationshipID != card || list.Lessons[0].FineAmount != nil {
		t.Fatal("incorrect participant filtering or cancellation status")
	}
	for _, row := range detail.FineableLessons {
		if row.LessonID != lesson.ID || !row.Group || row.Price == nil || *row.Price != 27000 || (row.FineAmount != nil) != (row.RelationshipID == other.card) || row.FineAmount != nil && *row.FineAmount != 23186745 {
			t.Fatal("incorrect price or unreversed fine")
		}
	}
}

func TestFinanceLessonShowsParticipantJoinAndOnlyTheCurrentCharge(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.at(t, firstLessonStart.Add(-time.Minute))
	p := h.activeStudentInAGroup(t)
	token, card := p.tutorToken, p.card.ID
	h.setChargePrice(t, card)
	lesson := h.lessonAt(t, token, card, firstLessonDate, firstLessonLocal)
	h.joined(t, token, lesson)
	h.joined(t, p.studentToken, lesson)
	h.mustAnswer(t, h.endCall(t, token, lesson), http.StatusOK)
	h.tick(t)
	h.mustAnswer(t, h.putAttendance(t, token, lesson, card, "absent", "absent_free"), http.StatusOK)
	replaced := decodeInto[schemas.AttendanceResult](t, h.putAttendance(t, token, lesson, card, "charged", "absent_charged"))

	read := h.send(t, http.MethodGet, financeRoot+"lessons/"+lesson, "", jsonCall(token))
	entries := h.send(t, http.MethodGet, financeRoot+"students/"+card+"/entries", "", jsonCall(token))

	detail := decodeInto[schemas.FinanceLesson](t, read)
	page := decodeInto[schemas.FinanceEntries](t, entries)
	if detail.PriceEditable || len(detail.Attendance) != 1 || len(replaced.Entries) != 1 || len(page.Entries) != 3 {
		t.Fatal("incomplete handled attendance or charge history")
	}
	a := detail.Attendance[0]
	if !a.JoinedVideo || a.RelationshipID != card || a.DisplayName == nil || *a.DisplayName != cardName || a.Mark != "absent_charged" || a.Reason == nil || *a.Reason != "illness" || !a.Handled || a.HandledPrice == nil || *a.HandledPrice != 35000 || a.HandledFree || a.ChargeEntryID == nil || *a.ChargeEntryID != replaced.Entries[0].ID {
		t.Fatal("incorrect handled participant")
	}
	for _, item := range page.Entries {
		if item.CanUndo || item.Kind == "charge" && (item.LessonTitle == nil || *item.LessonTitle != lessonTitle || item.SignedAmount != -35000) {
			t.Fatal("incorrect charge title, sign or direct reversal option")
		}
	}
}

func TestCardEntriesFollowTheTransferredLedgerAndIdentifyItsOrigin(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	m := h.prepareLessonMerge(t, domain.RelationshipActive)
	payment := manualMoney(m.source, "payments", moneyDestination("", "", "")).post(t, h, m.tutorToken, "before-merge")
	acceptedTutor(t, h.acceptSignedIn(t, m.studentToken, m.link))

	kept := h.moneyCard(t, m.tutorToken, m.kept)
	current := h.send(t, http.MethodGet, financeRoot+"students/"+m.kept+"/entries", "", jsonCall(m.tutorToken))
	discarded := h.send(t, http.MethodGet, financeRoot+"students/"+m.source+"/entries", "", jsonCall(m.tutorToken))

	history := decodeInto[schemas.FinanceEntries](t, current)
	assertRefused(t, "merged card", discarded, http.StatusNotFound, "not_found")
	if len(kept.Ledgers) != 2 || len(history.Entries) != 1 || history.Entries[0].ID != payment.ID || history.Entries[0].LedgerKind != domain.LedgerTutorOnly {
		t.Fatal("missing attached ledger or its previous payment")
	}
	for _, ledger := range kept.Ledgers {
		if ledger.ID == payment.LedgerID && (ledger.Origin != "merged" || ledger.OriginRelationshipID != m.source) || ledger.ID != payment.LedgerID && ledger.Origin != "own" {
			t.Fatal("mislabelled attached ledger")
		}
	}
}

func TestEndedLessonPriceRemainsEditableBeforeHandling(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	h.at(t, firstLessonStart.Add(-time.Minute))
	token, card, lesson := h.invitedLesson(t)
	h.joined(t, token, lesson)
	h.mustAnswer(t, h.endCall(t, token, lesson), http.StatusOK)

	read := h.send(t, http.MethodGet, financeRoot+"lessons/"+lesson, "", jsonCall(token))

	detail := decodeInto[schemas.FinanceLesson](t, read)
	if !detail.PriceEditable || len(detail.Attendance) != 1 || detail.Attendance[0].RelationshipID != card.ID || detail.Attendance[0].Handled || detail.Attendance[0].ChargeEntryID != nil || detail.Attendance[0].JoinedVideo {
		t.Fatal("incorrect attendance before handling a tutor-only lesson")
	}
}
