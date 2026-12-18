package api_test

import (
	"net/http"
	"testing"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/testdb"
)

func (h *authHarness) ledgerOfOrigin(t *testing.T, card string, kind domain.LedgerKind) string {
	t.Helper()
	var id string
	err := h.database.Pool.QueryRow(t.Context(), `SELECT COALESCE(string_agg(id::text, ','), '')
    FROM ledgers WHERE origin_relationship_id = $1::uuid AND attached_relationship_id = origin_relationship_id AND kind = $2`, card, kind).Scan(&id)
	if err != nil {
		t.Fatal(err)
	}
	return id
}

type ledgerActivation struct {
	card     string
	activate func() response
}

func (h *authHarness) inviteActivation(t *testing.T, ended bool) ledgerActivation {
	t.Helper()
	_, tutor := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	_, student := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 2, studentEmail)
	card := h.newCard(t, tutor, cardName, "")
	token := linkToken(t, card.Invitation)
	if ended {
		acceptedTutor(t, h.acceptSignedIn(t, student, token))
		h.mustAnswer(t, h.endAsTutor(t, tutor, card.ID), http.StatusOK)
		token = h.regeneratedLink(t, tutor, card.ID)
	}
	return ledgerActivation{card.ID, func() response { return h.acceptSignedIn(t, student, token) }}
}

func (h *authHarness) requestActivation(t *testing.T, ended bool) ledgerActivation {
	t.Helper()
	tutorID, tutor := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	_, student := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 2, studentEmail)
	card := h.newCard(t, tutor, cardName, studentEmail)
	if ended {
		acceptedTutor(t, h.acceptSignedIn(t, student, linkToken(t, card.Invitation)))
		h.mustAnswer(t, h.endAsTutor(t, tutor, card.ID), http.StatusOK)
	}
	request := h.enteredRequest(t, student, h.storedCode(t, tutorID).Display())
	return ledgerActivation{card.ID, func() response { return h.acceptRequest(t, tutor, requestText(request)) }}
}

func TestEveryActivationOpensOrReusesOneSharedLedger(t *testing.T) {
	t.Parallel()
	for _, path := range []struct {
		name    string
		ended   bool
		prepare func(*testing.T, *authHarness) ledgerActivation
	}{
		{"invitation", false, func(t *testing.T, h *authHarness) ledgerActivation { return h.inviteActivation(t, false) }},
		{"invitation after ending", true, func(t *testing.T, h *authHarness) ledgerActivation { return h.inviteActivation(t, true) }},
		{"join request", false, func(t *testing.T, h *authHarness) ledgerActivation { return h.requestActivation(t, false) }},
		{"join request after ending", true, func(t *testing.T, h *authHarness) ledgerActivation { return h.requestActivation(t, true) }},
		{"confirmation", false, func(t *testing.T, h *authHarness) ledgerActivation {
			link := squattedLink(t, h)
			email := memberEmail(provisionalStudent)
			token := accessToken(t, h.login(t, email, newcomerPassword))
			return ledgerActivation{link.card, func() response { return h.confirmInOwnBrowser(t, email, token) }}
		}},
		{"owner keeps link", false, func(t *testing.T, h *authHarness) ledgerActivation {
			link := squattedLink(t, h)
			owner := reclaimBeforeDiscard(t, h, link)
			return ledgerActivation{link.card, func() response { return h.decideReclaim(t, owner, reclaimChoice{KeepLinks: []string{link.card}}) }}
		}},
		{"merge after reclaim", false, func(t *testing.T, h *authHarness) ledgerActivation {
			m := h.prepareLessonMerge(t, domain.RelationshipReclaimPending)
			return ledgerActivation{m.kept, func() response { return h.acceptSignedIn(t, m.studentToken, m.link) }}
		}},
		{"merge after ending", true, func(t *testing.T, h *authHarness) ledgerActivation {
			m := h.prepareLessonMerge(t, domain.RelationshipEnded)
			return ledgerActivation{m.kept, func() response { return h.acceptSignedIn(t, m.studentToken, m.link) }}
		}},
	} {
		t.Run(path.name, func(t *testing.T) {
			t.Parallel()
			h := newFlowHarness(t)
			link := path.prepare(t, h)
			before := h.ledgerOfOrigin(t, link.card, domain.LedgerShared)

			result := link.activate()

			h.mustAnswer(t, result, http.StatusOK)
			after := h.ledgerOfOrigin(t, link.card, domain.LedgerShared)
			if _, ok := domain.ParseUUID[domain.LedgerID](after); !ok || (before != "") != path.ended || path.ended && before != after || h.storedRelationship(t, link.card).State != "active" {
				t.Fatalf("shared ledger before %q, after %q", before, after)
			}
			if h.countRows(t, "SELECT count(*) FROM relationship_finance WHERE relationship_id=$1::uuid", link.card) != 1 {
				t.Fatal("missing settings")
			}
		})
	}
}

func TestAcceptingARequestWithoutACardCreatesSettingsAndASharedLedger(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	tutorID, tutor := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	_, student := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 2, studentEmail)
	request := h.enteredRequest(t, student, h.storedCode(t, tutorID).Display())

	result := h.acceptRequest(t, tutor, requestText(request))

	h.mustAnswer(t, result, http.StatusOK)
	card := decodeCard(t, result).ID
	if h.ledgerOfOrigin(t, card, domain.LedgerShared) == "" || h.countRows(t, "SELECT count(*) FROM relationship_finance WHERE relationship_id=$1::uuid", card) != 1 {
		t.Fatal("missing shared ledger or settings")
	}
}

func TestTheFirstOccurrenceBeyondTheHorizonOpensAPrivateLedger(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	_, tutor := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	card := h.newCard(t, tutor, cardName, "")
	request := oneOffFor(card.ID, "2030-06-17", firstLessonLocal).until([]int{1}, mondaysUntilDecember)
	h.scheduled(t, tutor, request)
	before := h.ledgerOfOrigin(t, card.ID, domain.LedgerTutorOnly)

	h.tickAt(t, authStart.Add(21*24*time.Hour))

	if before != "" || h.ledgerOfOrigin(t, card.ID, domain.LedgerTutorOnly) == "" || h.ledgerOfOrigin(t, card.ID, domain.LedgerShared) != "" {
		t.Fatal("a private ledger must open with the first materialised lesson")
	}
}

func TestWithdrawalKeepsThePrivateLedgerUnderTheWithdrawnStudentLabel(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	tutor, card, _ := h.invitedLesson(t)
	ledger := h.ledgerOfOrigin(t, card.ID, domain.LedgerTutorOnly)

	result := h.cardCall(t, tutor, http.MethodDelete, card.ID, "", "")

	h.mustAnswer(t, result, http.StatusNoContent)
	id, ok := domain.ParseUUID[domain.RelationshipID](card.ID)
	if !ok {
		t.Fatal("invalid card ID")
	}
	row, err := h.store.Repositories().Relationships.ByID(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	if row.SuccessorID != nil || ledger == "" || h.ledgerOfOrigin(t, card.ID, domain.LedgerTutorOnly) != ledger || domain.ErasedLedgerLabel(row.DiscardReason) != "withdrawn_student" {
		t.Fatal("withdrawal lost the private ledger, changed its attachment or used the wrong label")
	}
}

func TestRemovalLocksHomeworkBeforeFinance(t *testing.T) {
	t.Parallel()
	h := newFlowHarnessForLockContention(t)
	parties := h.issueParties(t)
	card := h.linkedCard(t, parties.tutor, 10, domain.RelationshipActive)
	issue := h.issued(t, parties.tutorToken, issueJSON(parties.template.ID, toCard(card)))
	submission := h.submissionsOf(t, issue.ID)[0].id
	h.setRelationshipState(t, card, domain.RelationshipProvisional)
	h.seedLedgerHistory(t, card)
	hold := h.database.HoldRow(t, "SELECT "+testdb.LockedRowPosition+" FROM submissions WHERE id=$1::uuid FOR UPDATE", submission)

	removal := h.sendInBackground(http.MethodPost, studentsPath+"/"+card+"/remove", "", jsonCall(parties.tutorToken))
	pid := h.database.AwaitDirectWaitersOn(t, hold.Row, 1)[0]
	var locks int
	err := h.database.Pool.QueryRow(t.Context(), `SELECT count(*) FROM pg_locks
        WHERE pid=$1 AND granted AND relation IN ('relationship_finance'::regclass, 'ledgers'::regclass)`, pid).Scan(&locks)
	hold.Release(t)
	result := awaitAnswer(t, removal)

	h.mustAnswer(t, result, http.StatusOK)
	if err != nil || locks != 0 {
		t.Fatalf("finance locks while waiting on a submission: %d, error %v", locks, err)
	}
}

func (h *authHarness) seedLedgerHistory(t *testing.T, card string) {
	t.Helper()
	h.exec(t, `INSERT INTO relationship_finance (relationship_id,tutor_id,default_price,low_balance_threshold)
        SELECT id,tutor_id,50000,900 FROM relationships WHERE id=$1::uuid
        ON CONFLICT (relationship_id) DO UPDATE SET default_price=50000, low_balance_threshold=900`, card)
	h.exec(t, `INSERT INTO ledgers (id,tutor_id,kind,origin_relationship_id,attached_relationship_id,opened_at)
        SELECT id,tutor_id,'tutor_only',id,id,created_at FROM relationships WHERE id=$1::uuid
        ON CONFLICT (origin_relationship_id,kind) DO NOTHING`, card)
	h.exec(t, `INSERT INTO ledger_entries (id,ledger_id,tutor_id,kind,amount,direction,note,author_id,created_at)
        SELECT id,id,tutor_id,'correction',2000,'up','Opening credit',tutor_id,opened_at FROM ledgers
        WHERE origin_relationship_id=$1::uuid AND kind='tutor_only'`, card)
}

func (h *authHarness) attachedHistory(t *testing.T, card string) string {
	t.Helper()
	var entries string
	err := h.database.Pool.QueryRow(t.Context(), `SELECT jsonb_agg(jsonb_build_array(l.origin_relationship_id,e) ORDER BY e.id)::text
        FROM ledgers l JOIN ledger_entries e ON e.ledger_id=l.id WHERE l.attached_relationship_id=$1::uuid`, card).Scan(&entries)
	if err != nil {
		t.Fatal(err)
	}
	return entries
}

func (h *authHarness) checkFinanceTransfer(t *testing.T, from, to, history string, price, threshold int64) {
	t.Helper()
	var successor string
	var gotPrice, gotThreshold int64
	err := h.database.Pool.QueryRow(t.Context(), `SELECT r.successor_id::text,f.default_price,f.low_balance_threshold FROM relationships r
        JOIN relationship_finance f ON f.relationship_id=r.successor_id WHERE r.id=$1::uuid`, from).Scan(&successor, &gotPrice, &gotThreshold)
	if err != nil {
		t.Fatal(err)
	}
	if successor != to || gotPrice != price || gotThreshold != threshold || h.attachedHistory(t, to) != history ||
		h.countRows(t, "SELECT count(*) FROM ledgers WHERE attached_relationship_id=$1::uuid", from) != 0 {
		t.Fatalf("hand-over from %s to %s: successor %s, price %d, threshold %d or history differs", from, to, successor, gotPrice, gotThreshold)
	}
}

func TestEveryDiscardHandsOverLedgerHistoryAndSettings(t *testing.T) {
	t.Parallel()
	for name, path := range discardPaths() {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			h := newAuthHarness(t)
			link := path.link(t, h)
			h.seedLedgerHistory(t, link.card)
			history := h.attachedHistory(t, link.card)
			h.lessonAt(t, link.tutorToken, link.card, effectSeriesDate, "14:00")
			token := path.ready(t, h, link)

			path.discard(t, h, link, token)

			fresh := h.onlyNewCard(t, link.tutor)
			h.checkFinanceTransfer(t, link.card, fresh, history, 50000, 900)
			if h.ledgerOfOrigin(t, fresh, domain.LedgerShared) != "" || h.countRows(t, "SELECT count(*) FROM ledgers WHERE attached_relationship_id=$1::uuid", fresh) != 1 {
				t.Fatal("the replacement must have only the transferred ledger")
			}
		})
	}
}

func TestAMergeAfterRemovalPreservesBothLedgersAndMovedPrices(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	link := seededProvisionalLink(t, h)
	h.seedLedgerHistory(t, link.card)
	_, student := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 2, studentEmail)
	kept := h.linkedSignedIn(t, link.tutorToken, student, cardName, "").ID
	h.exec(t, "UPDATE relationship_finance SET default_price=80000, low_balance_threshold=0 WHERE relationship_id=$1::uuid", kept)
	series := h.effectSeries(t, link.tutorToken, link.card)
	standard, free, overridden := series.Lessons[0].ID, series.Lessons[1].ID, series.Lessons[2].ID
	h.exec2(t, `UPDATE lessons SET free=(id=$1::uuid), price_override=CASE WHEN id=$2::uuid THEN 10000 END
        WHERE id IN ($1::uuid,$2::uuid)`, free, overridden)
	fresh := decodeRemoval(t, h.removeStudent(t, link.tutorToken, link.card)).NewCard
	h.lessonAt(t, link.tutorToken, fresh.ID, effectSeriesDate, "14:00")
	h.seedLedgerHistory(t, fresh.ID)
	history := h.attachedHistory(t, fresh.ID)
	invitation := linkToken(t, fresh.Invitation)

	result := h.acceptSignedIn(t, student, invitation)

	if acceptedTutor(t, result).RelationshipID != kept {
		t.Fatal("merge did not keep the active card")
	}
	h.checkFinanceTransfer(t, fresh.ID, kept, history, 80000, 0)
	var correct int
	err := h.database.Pool.QueryRow(t.Context(), `SELECT count(*) FROM lessons WHERE relationship_id=$1::uuid AND (
        (id=$2::uuid AND NOT free AND price_override=50000)
        OR (id=$3::uuid AND free AND price_override IS NULL)
        OR (id=$4::uuid AND NOT free AND price_override=10000))`, kept, standard, free, overridden).Scan(&correct)
	if err != nil || correct != 3 {
		t.Fatalf("lessons with preserved prices: %d, error %v", correct, err)
	}
	if h.countRows(t, "SELECT count(*) FROM ledgers WHERE attached_relationship_id=$1::uuid AND kind='tutor_only'", kept) != 2 {
		t.Fatal("merge lost a private ledger")
	}
}

func TestAReplacementWithoutAnInheritedLedgerOpensOneForMovedLessons(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	link := seededProvisionalLink(t, h)
	h.lessonAt(t, link.tutorToken, link.card, effectSeriesDate, "14:00")

	result := h.removeStudent(t, link.tutorToken, link.card)

	fresh := decodeRemoval(t, result).NewCard
	if h.ledgerOfOrigin(t, fresh.ID, domain.LedgerTutorOnly) == "" || h.countRows(t, "SELECT count(*) FROM ledgers WHERE attached_relationship_id=$1::uuid", fresh.ID) != 1 {
		t.Fatal("no private ledger for the first moved lesson")
	}
}

func TestSharedLedgerOpensAfterCancellationWhileAcceptanceWaits(t *testing.T) {
	t.Parallel()
	h := newFlowHarnessForLockContention(t)
	_, tutor := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	student, token := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 2, studentEmail)
	card := h.newCard(t, tutor, cardName, "")
	lesson := h.scheduled(t, tutor, oneOffFor(card.ID, "2030-03-12", "18:00")).Lessons[0].ID
	release := h.holdUserRow(t, student)

	pending := h.trySignedInAcceptance(token, linkToken(t, card.Invitation))
	h.waitForLockWaiters(t, 1)
	h.advance(t, time.Minute)
	cancellation := h.cancelCall(t, tutor, lesson, "this", 1)
	h.advance(t, time.Minute)
	release()
	activation := awaitAnswer(t, pending)

	h.mustAnswer(t, cancellation, http.StatusOK)
	acceptedTutor(t, activation)
	var later bool
	err := h.database.Pool.QueryRow(t.Context(), `SELECT l.opened_at > s.cancelled_at
 FROM ledgers l JOIN lessons s ON s.relationship_id=l.origin_relationship_id
 WHERE l.kind='shared' AND s.id=$1::uuid`, lesson).Scan(&later)
	if err != nil || !later {
		t.Fatalf("shared ledger did not open after the private cancellation: %v", err)
	}
}
