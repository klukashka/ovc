package api_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/domain"
)

type summaryLesson struct {
	ID     string `json:"id"`
	Status string `json:"status"`
}

type summaryChat struct {
	LastMessageAt *time.Time `json:"last_message_at"`
	UnreadCount   int64      `json:"unread_count"`
}

type summaryRow struct {
	ID              string         `json:"id"`
	State           string         `json:"state"`
	OpenAssignments int64          `json:"open_assignments"`
	NextLesson      *summaryLesson `json:"next_lesson"`
	CurrentLesson   *summaryLesson `json:"current_lesson"`
	Chat            *summaryChat   `json:"chat"`
}

type summaryCounts struct {
	Active  int64 `json:"active"`
	Invited int64 `json:"invited"`
	Ended   int64 `json:"ended"`
}

type summaryPage struct {
	Items      []summaryRow   `json:"items"`
	NextCursor *string        `json:"next_cursor"`
	Counts     *summaryCounts `json:"counts"`
}

type sharedStudentParties struct {
	ownerToken string
	otherToken string
	ownerCard  string
	otherCard  string
}

type chatParties struct {
	tutorToken   string
	studentToken string
	card         string
	channel      string
}

func (h *authHarness) studentList(t *testing.T, token string, query string) response {
	t.Helper()
	return h.send(t, http.MethodGet, studentsPath+"?"+query, "", jsonCall(token))
}

func (h *authHarness) summaryOf(t *testing.T, token string, query string) summaryPage {
	t.Helper()
	result := h.studentList(t, token, query)
	if result.status != http.StatusOK {
		t.Fatalf("the student list answered %s", describe(result))
	}
	var page summaryPage
	if err := json.Unmarshal([]byte(result.body), &page); err != nil {
		t.Fatalf("not a student list: %s", result.body)
	}
	return page
}

func (h *authHarness) summaryRows(t *testing.T, token string, query url.Values) map[string]summaryRow {
	t.Helper()
	rows := map[string]summaryRow{}
	for {
		page := h.summaryOf(t, token, query.Encode())
		for _, row := range page.Items {
			if _, seen := rows[row.ID]; seen {
				t.Fatalf("the card %s was listed twice", row.ID)
			}
			rows[row.ID] = row
		}
		if page.NextCursor == nil {
			return rows
		}
		query.Set("cursor", *page.NextCursor)
	}
}

func idsOf(rows map[string]summaryRow) []string {
	ids := make([]string, 0, len(rows))
	for id := range rows {
		ids = append(ids, id)
	}
	slices.Sort(ids)
	return ids
}

func sortedIDs(ids ...string) []string {
	sorted := slices.Clone(ids)
	slices.Sort(sorted)
	return sorted
}

func (h *authHarness) sharedStudent(t *testing.T) sharedStudentParties {
	t.Helper()
	owner, ownerToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	other, otherToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 2, secondTutorEmail)
	student := h.seedStudentAccount(t, 10, domain.AccountActive)
	return sharedStudentParties{
		ownerToken: ownerToken, otherToken: otherToken,
		ownerCard: h.seedCard(t, owner, 10, domain.RelationshipActive, &student),
		otherCard: h.seedCard(t, other, 20, domain.RelationshipActive, &student),
	}
}

func (h *authHarness) linkedForChat(t *testing.T, tutorToken string, id byte) chatParties {
	t.Helper()
	email := fmt.Sprintf("member-%d@example.org", id)
	h.seedStudentAccount(t, id, domain.AccountActive)
	studentToken := h.studentToken(t, id)
	card := h.linkedSignedIn(t, tutorToken, studentToken, fmt.Sprintf("Chat student %d", id), email)
	return chatParties{tutorToken: tutorToken, studentToken: studentToken, card: card.ID, channel: h.directChannel(t, card.ID).ID}
}

func (h *authHarness) liveLessonOf(t *testing.T, token string, card string) string {
	t.Helper()
	lesson := h.lessonAt(t, token, card, firstLessonDate, firstLessonLocal)
	h.joined(t, token, lesson)
	return lesson
}

func (h *authHarness) tutorSignedInAgain(t *testing.T, email string) string {
	t.Helper()
	return accessToken(t, h.login(t, email, accountPassword))
}

func (h *authHarness) seedLessonFilterCards(t *testing.T, tutor domain.UserID, first byte) []string {
	t.Helper()
	invited := h.seedCard(t, tutor, first, domain.RelationshipInvited, nil)
	provisional := h.linkedCard(t, tutor, first+1, domain.RelationshipProvisional)
	active := h.linkedCard(t, tutor, first+2, domain.RelationshipActive)
	h.setRelationshipState(t, h.linkedCard(t, tutor, first+3, domain.RelationshipActive), domain.RelationshipReclaimPending)
	h.linkedCard(t, tutor, first+4, domain.RelationshipEnded)
	h.seedCard(t, tutor, first+5, domain.RelationshipDiscarded, nil)
	return sortedIDs(invited, provisional, active)
}

func TestStudentsLessonsFilterListsOnlyTheTutorsSchedulableCards(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	owner, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	other, _ := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 2, secondTutorEmail)
	expected := h.seedLessonFilterCards(t, owner, 10)
	h.seedLessonFilterCards(t, other, 20)

	rows := h.summaryRows(t, token, url.Values{"state": {"lessons"}, "limit": {"2"}})

	if !slices.Equal(idsOf(rows), expected) {
		t.Fatalf("lesson cards are %v, want %v", idsOf(rows), expected)
	}
}

func TestStudentsSummaryCountsEachTabOverTheTutorsOwnCards(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	parties := h.sharedStudent(t)
	owner := h.userID(t, tutorEmail)
	h.linkedCard(t, owner, 11, domain.RelationshipProvisional)
	h.setRelationshipState(t, h.linkedCard(t, owner, 12, domain.RelationshipActive), domain.RelationshipReclaimPending)
	h.seedCard(t, owner, 13, domain.RelationshipInvited, nil)
	h.linkedCard(t, owner, 14, domain.RelationshipEnded)
	h.seedCard(t, owner, 15, domain.RelationshipDiscarded, nil)

	page := h.summaryOf(t, parties.ownerToken, "summary=1&q=nobody-matches")

	if page.Counts == nil || *page.Counts != (summaryCounts{Active: 3, Invited: 1, Ended: 1}) || len(page.Items) != 0 {
		t.Fatalf("the owner's counts are %+v with %d rows", page.Counts, len(page.Items))
	}
}

func TestStudentsSummaryCountsAreAbsentOnALaterPage(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	parties := h.sharedStudent(t)
	h.linkedCard(t, h.userID(t, tutorEmail), 11, domain.RelationshipActive)
	first := h.summaryOf(t, parties.ownerToken, "summary=1&limit=1")
	if first.NextCursor == nil {
		t.Fatal("the first page has no continuation")
	}

	later := h.summaryOf(t, parties.ownerToken, url.Values{"summary": {"1"}, "limit": {"1"}, "cursor": {*first.NextCursor}}.Encode())

	if later.Counts != nil || len(later.Items) != 1 {
		t.Fatalf("the later page carries counts %+v with %d rows", later.Counts, len(later.Items))
	}
}

func TestStudentsListWithoutSummaryKeepsTodaysShape(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	parties := h.linkedForChat(t, token, 10)
	h.sent(t, parties.studentToken, parties.channel, "Hello")

	result := h.studentList(t, token, "")

	if result.status != http.StatusOK {
		t.Fatalf("the student list answered %s", describe(result))
	}
	for _, key := range []string{`"counts"`, `"current_lesson"`, `"chat"`} {
		if strings.Contains(result.body, key) {
			t.Fatalf("a list without summary carries %s: %s", key, result.body)
		}
	}
}

func TestStudentsOpenWorkOmitsASharedStudentWhoseOpenWorkIsOnlyTheOtherTutors(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	parties := h.sharedStudent(t)
	template := h.readyTemplate(t, parties.otherToken, "Trip to Rome", 41).ID
	h.issuedWithStatus(t, parties.otherToken, template, toCard(parties.otherCard), domain.SubmissionNotStarted)

	rows := h.summaryRows(t, parties.ownerToken, url.Values{"open_work": {"1"}})

	if len(rows) != 0 {
		t.Fatalf("the owner's open-work list is %v", idsOf(rows))
	}
}

func TestStudentsOpenWorkListsACardWithOpenWorkInTheTutorsOwnIssue(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	parties := h.sharedStudent(t)
	h.linkedCard(t, h.userID(t, tutorEmail), 11, domain.RelationshipActive)
	template := h.readyTemplate(t, parties.ownerToken, "Trip to Paris", 40).ID
	h.issuedWithStatus(t, parties.ownerToken, template, toCard(parties.ownerCard), domain.SubmissionSubmitted)

	rows := h.summaryRows(t, parties.ownerToken, url.Values{"open_work": {"1"}})

	if !slices.Equal(idsOf(rows), []string{parties.ownerCard}) {
		t.Fatalf("the owner's open-work list is %v", idsOf(rows))
	}
}

func TestStudentsNoLessonListsAnActiveCardWithoutLessons(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	parties := h.sharedStudent(t)
	owner := h.userID(t, tutorEmail)
	scheduled := h.linkedCard(t, owner, 11, domain.RelationshipActive)
	h.lessonAt(t, parties.ownerToken, scheduled, firstLessonDate, firstLessonLocal)
	invited := h.seedCard(t, owner, 13, domain.RelationshipInvited, nil)
	h.linkedCard(t, owner, 14, domain.RelationshipEnded)

	rows := h.summaryRows(t, parties.ownerToken, url.Values{"no_lesson": {"1"}})

	if !slices.Equal(idsOf(rows), sortedIDs(parties.ownerCard, invited)) {
		t.Fatalf("the no-lesson list is %v", idsOf(rows))
	}
}

func TestStudentsNoLessonOnTheInvitedTabOmitsACardWithAScheduledLesson(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	owner, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	invited := h.seedCard(t, owner, 10, domain.RelationshipInvited, nil)
	scheduled := h.seedCard(t, owner, 11, domain.RelationshipInvited, nil)
	h.lessonAt(t, token, scheduled, firstLessonDate, firstLessonLocal)
	h.linkedCard(t, owner, 12, domain.RelationshipActive)

	rows := h.summaryRows(t, token, url.Values{"state": {"invited"}, "no_lesson": {"1"}, "summary": {"1"}})

	if !slices.Equal(idsOf(rows), []string{invited}) {
		t.Fatalf("the invited no-lesson list is %v", idsOf(rows))
	}
}

func TestStudentsNoLessonOmitsACardWhoseLessonIsLive(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	parties := h.sharedStudent(t)
	h.liveLessonOf(t, parties.ownerToken, parties.ownerCard)

	rows := h.summaryRows(t, parties.ownerToken, url.Values{"no_lesson": {"1"}})

	if len(rows) != 0 {
		t.Fatalf("the no-lesson list is %v", idsOf(rows))
	}
}

func TestStudentsTheOtherTutorsLiveLessonWithASharedStudentNeitherShowsNorStopsNoLesson(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	parties := h.sharedStudent(t)
	h.liveLessonOf(t, parties.otherToken, parties.otherCard)

	rows := h.summaryRows(t, parties.ownerToken, url.Values{"no_lesson": {"1"}, "summary": {"1"}})

	row, found := rows[parties.ownerCard]
	if !found || row.CurrentLesson != nil || row.NextLesson != nil {
		t.Fatalf("the owner's card in the no-lesson list is %+v (listed %t)", row, found)
	}
}

func TestStudentsTheOtherTutorsNextLessonWithASharedStudentNeitherShowsNorStopsNoLesson(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	parties := h.sharedStudent(t)
	h.lessonAt(t, parties.otherToken, parties.otherCard, firstLessonDate, firstLessonLocal)

	rows := h.summaryRows(t, parties.ownerToken, url.Values{"no_lesson": {"1"}, "summary": {"1"}})

	row, found := rows[parties.ownerCard]
	if !found || row.CurrentLesson != nil || row.NextLesson != nil {
		t.Fatalf("the owner's card in the no-lesson list is %+v (listed %t)", row, found)
	}
}

func TestStudentsTheOtherTutorsGroupLessonWithASharedStudentNeitherShowsNorStopsNoLesson(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	parties := h.sharedStudent(t)
	group := h.newGroup(t, parties.otherToken, "Other tutor's group", []string{parties.otherCard}).ID
	h.scheduled(t, parties.otherToken, groupLessonFor(group, firstLessonDate, firstLessonLocal))

	rows := h.summaryRows(t, parties.ownerToken, url.Values{"no_lesson": {"1"}, "summary": {"1"}})

	row, found := rows[parties.ownerCard]
	if !found || row.CurrentLesson != nil || row.NextLesson != nil {
		t.Fatalf("the owner's card in the no-lesson list is %+v (listed %t)", row, found)
	}
}

func TestStudentsCurrentLessonIsTheLiveLessonWhileItIsLive(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	parties := h.sharedStudent(t)
	lesson := h.liveLessonOf(t, parties.ownerToken, parties.ownerCard)

	rows := h.summaryRows(t, parties.ownerToken, url.Values{"summary": {"1"}})

	current := rows[parties.ownerCard].CurrentLesson
	if current == nil || current.ID != lesson || current.Status != "live" {
		t.Fatalf("the current lesson is %+v", current)
	}
}

func TestStudentsAStartedLessonNobodyJoinedIsTheCurrentLesson(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	parties := h.sharedStudent(t)
	lesson := h.lessonAt(t, parties.ownerToken, parties.ownerCard, firstLessonDate, firstLessonLocal)
	h.at(t, firstLessonStart.Add(5*time.Minute))
	token := h.tutorSignedInAgain(t, tutorEmail)

	rows := h.summaryRows(t, token, url.Values{"summary": {"1"}})

	current := rows[parties.ownerCard].CurrentLesson
	if current == nil || current.ID != lesson || current.Status != "scheduled" {
		t.Fatalf("the current lesson is %+v", current)
	}
}

func TestStudentsAScheduledLessonPastItsEndInsideTheGraceIsStillTheCurrentLesson(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	parties := h.sharedStudent(t)
	lesson := h.lessonAt(t, parties.ownerToken, parties.ownerCard, firstLessonDate, firstLessonLocal)
	h.at(t, firstLessonStart.Add(70*time.Minute))
	token := h.tutorSignedInAgain(t, tutorEmail)

	rows := h.summaryRows(t, token, url.Values{"summary": {"1"}})

	current := rows[parties.ownerCard].CurrentLesson
	if current == nil || current.ID != lesson {
		t.Fatalf("the current lesson is %+v", current)
	}
}

func TestStudentsAfterTheLiveLessonEndsTheNextScheduledLessonIsNext(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	parties := h.sharedStudent(t)
	later := h.lessonAt(t, parties.ownerToken, parties.ownerCard, "2030-03-12", firstLessonLocal)
	live := h.liveLessonOf(t, parties.ownerToken, parties.ownerCard)
	h.mustAnswer(t, h.endCall(t, parties.ownerToken, live), http.StatusOK)

	rows := h.summaryRows(t, parties.ownerToken, url.Values{"summary": {"1"}})

	row := rows[parties.ownerCard]
	if row.CurrentLesson != nil || row.NextLesson == nil || row.NextLesson.ID != later {
		t.Fatalf("after the end the card shows current %+v and next %+v", row.CurrentLesson, row.NextLesson)
	}
}

func TestStudentsAGroupsLiveLessonIsTheCurrentLessonOfEachMemberCard(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	parties := h.visibilityParties(t)
	lesson := groupLesson(t, h, parties)
	h.joined(t, parties.tutorToken, lesson)

	rows := h.summaryRows(t, parties.tutorToken, url.Values{"summary": {"1"}})

	for _, card := range []string{parties.card, parties.other} {
		if current := rows[card].CurrentLesson; current == nil || current.ID != lesson {
			t.Fatalf("the current lesson of %s is %+v", card, current)
		}
	}
}

func TestStudentsChatSummaryCarriesTheLastMessageTimeAndTheTutorsUnreadCount(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	parties := h.linkedForChat(t, token, 10)
	h.sent(t, parties.studentToken, parties.channel, "First")
	h.advance(t, time.Minute)
	last := h.sent(t, parties.studentToken, parties.channel, "Second")

	rows := h.summaryRows(t, token, url.Values{"summary": {"1"}})

	chat := rows[parties.card].Chat
	if chat == nil || chat.UnreadCount != 2 || chat.LastMessageAt == nil || !chat.LastMessageAt.Equal(last.CreatedAt) {
		t.Fatalf("the chat summary is %+v, the last message was at %s", chat, last.CreatedAt)
	}
}

func TestStudentsAnActiveCardWhoseChannelHasNoMessageHasANullLastMessageTime(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	parties := h.linkedForChat(t, token, 10)

	rows := h.summaryRows(t, token, url.Values{"summary": {"1"}})

	chat := rows[parties.card].Chat
	if chat == nil || chat.LastMessageAt != nil || chat.UnreadCount != 0 {
		t.Fatalf("the chat summary is %+v", chat)
	}
}

func TestStudentsMessagesInTheOtherTutorsChannelWithASharedStudentDoNotChangeTheSummary(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	_, ownerToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	_, otherToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 2, secondTutorEmail)
	owner := h.linkedForChat(t, ownerToken, 10)
	otherCard := h.linkedSignedIn(t, otherToken, owner.studentToken, "Shared student", "member-10@example.org")
	h.sent(t, owner.studentToken, h.directChannel(t, otherCard.ID).ID, "Only for the other tutor")

	rows := h.summaryRows(t, ownerToken, url.Values{"summary": {"1"}})

	chat := rows[owner.card].Chat
	if chat == nil || chat.LastMessageAt != nil || chat.UnreadCount != 0 {
		t.Fatalf("the owner's chat summary is %+v", chat)
	}
}

func TestStudentsAnInvitedCardHasNoChatSummary(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	card := h.newCard(t, token, "Invited student", "invited@example.org")

	rows := h.summaryRows(t, token, url.Values{"summary": {"1"}})

	if row, found := rows[card.ID]; !found || row.Chat != nil {
		t.Fatalf("the invited card is %+v (listed %t)", row, found)
	}
}

func TestStudentsAnEndedCardKeepsItsChatSummaryFromTheReadOnlyChannel(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	parties := h.linkedForChat(t, token, 10)
	h.sent(t, parties.studentToken, parties.channel, "Before the end")
	h.mustAnswer(t, h.send(t, http.MethodPost, studentsPath+"/"+parties.card+"/end", "", jsonCall(token)), http.StatusOK)

	rows := h.summaryRows(t, token, url.Values{"summary": {"1"}, "state": {"ended"}})

	chat := rows[parties.card].Chat
	if chat == nil || chat.UnreadCount != 1 || chat.LastMessageAt == nil {
		t.Fatalf("the ended card's chat summary is %+v", chat)
	}
}

func TestStudentsTheChatSummaryCarriesOnlyItsTwoFields(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	parties := h.linkedForChat(t, token, 10)
	h.sent(t, parties.studentToken, parties.channel, "A private body")

	result := h.studentList(t, token, "summary=1")

	var page struct {
		Items []struct {
			Chat map[string]json.RawMessage `json:"chat"`
		} `json:"items"`
	}
	if err := json.Unmarshal([]byte(result.body), &page); err != nil || len(page.Items) != 1 {
		t.Fatalf("not a one-card list: %s", result.body)
	}
	keys := make([]string, 0, len(page.Items[0].Chat))
	for key := range page.Items[0].Chat {
		keys = append(keys, key)
	}
	slices.Sort(keys)
	if !slices.Equal(keys, []string{"last_message_at", "unread_count"}) || strings.Contains(result.body, "A private body") {
		t.Fatalf("the chat summary carries %v: %s", keys, result.body)
	}
}

func TestStudentsListFlagsAcceptOnlyOne(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	for _, name := range []string{"summary", "open_work", "no_lesson"} {
		for label, query := range map[string]string{
			"an empty value":    name + "=",
			"zero":              name + "=0",
			"true":              name + "=true",
			"a repeated value":  name + "=1&" + name + "=1",
			"any other value 2": name + "=2",
		} {
			t.Run(name+" with "+label, func(t *testing.T) {
				result := h.studentList(t, token, query)

				if result.status != http.StatusUnprocessableEntity || !strings.Contains(result.body, `"query.`+name+`"`) {
					t.Fatalf("%s answered %s", query, describe(result))
				}
			})
		}
	}
}

func TestStudentsNoLessonWithTheEndedStateAnswersAnEmptyPage(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	h.linkedCard(t, h.userID(t, tutorEmail), 14, domain.RelationshipEnded)

	page := h.summaryOf(t, token, "state=ended&no_lesson=1")

	if len(page.Items) != 0 || page.NextCursor != nil {
		t.Fatalf("the ended no-lesson page is %+v", page)
	}
}

func TestStudentsFiltersPageThroughThirtyCardsWithoutGapsOrRepeats(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	cards := h.activeCards(t, h.userID(t, tutorEmail), 30, 30)

	rows := h.summaryRows(t, token, url.Values{"no_lesson": {"1"}, "summary": {"1"}, "limit": {"10"}})

	if !slices.Equal(idsOf(rows), sortedIDs(cards...)) {
		t.Fatalf("the paged no-lesson list holds %d of %d cards", len(rows), len(cards))
	}
}

func TestStudentsNoLessonMatchesExactlyTheSchedulableCardsWithoutACurrentOrNextLesson(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	h.at(t, authStart)
	parties := h.sharedStudent(t)
	owner := h.userID(t, tutorEmail)
	live := h.linkedCard(t, owner, 11, domain.RelationshipActive)
	started := h.linkedCard(t, owner, 12, domain.RelationshipActive)
	overdue := h.linkedCard(t, owner, 13, domain.RelationshipProvisional)
	next := h.linkedCard(t, owner, 14, domain.RelationshipActive)
	past := h.linkedCard(t, owner, 15, domain.RelationshipActive)
	h.setRelationshipState(t, h.linkedCard(t, owner, 16, domain.RelationshipActive), domain.RelationshipReclaimPending)
	h.linkedCard(t, owner, 17, domain.RelationshipEnded)
	invited := h.seedCard(t, owner, 18, domain.RelationshipInvited, nil)
	h.lessonAt(t, parties.otherToken, parties.otherCard, firstLessonDate, "12:00")
	h.lessonAt(t, parties.ownerToken, started, firstLessonDate, "17:30")
	h.lessonAt(t, parties.ownerToken, overdue, firstLessonDate, "16:40")
	h.lessonAt(t, parties.ownerToken, next, "2030-03-20", firstLessonLocal)
	pastLesson := h.lessonAt(t, parties.ownerToken, past, firstLessonDate, "14:00")
	liveLesson := h.lessonAt(t, parties.ownerToken, live, firstLessonDate, firstLessonLocal)
	h.at(t, firstLessonStart.Add(-4*time.Hour-5*time.Minute))
	earlier := h.tutorSignedInAgain(t, tutorEmail)
	h.joined(t, earlier, pastLesson)
	h.mustAnswer(t, h.endCall(t, earlier, pastLesson), http.StatusOK)
	h.drainMeetingCleanup(t)
	h.at(t, firstLessonStart.Add(-5*time.Minute))
	token := h.tutorSignedInAgain(t, tutorEmail)
	h.joined(t, token, liveLesson)
	unfiltered := h.summaryRows(t, token, url.Values{"summary": {"1"}})

	filtered := h.summaryRows(t, token, url.Values{"no_lesson": {"1"}})

	expected := []string{}
	for id, row := range unfiltered {
		if (row.State == "invited" || row.State == "active" || row.State == "provisional") && row.CurrentLesson == nil && row.NextLesson == nil {
			expected = append(expected, id)
		}
	}
	if !slices.Equal(idsOf(filtered), sortedIDs(expected...)) || !slices.Equal(idsOf(filtered), sortedIDs(parties.ownerCard, past, invited)) {
		t.Fatalf("no_lesson lists %v, the fields name %v", idsOf(filtered), sortedIDs(expected...))
	}
}

func TestStudentsOpenWorkMatchesExactlyTheCardsWithOpenAssignmentsAboveZero(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	seed := h.seedOpenAssignments(t)
	unfiltered := h.summaryRows(t, seed.ownerToken, url.Values{})

	filtered := h.summaryRows(t, seed.ownerToken, url.Values{"open_work": {"1"}})

	expected := []string{}
	for id, row := range unfiltered {
		if row.OpenAssignments > 0 {
			expected = append(expected, id)
		}
	}
	if !slices.Equal(idsOf(filtered), sortedIDs(expected...)) || !slices.Equal(idsOf(filtered), sortedIDs(seed.sharedCard, seed.reclaimedCard)) {
		t.Fatalf("open_work lists %v, the counts name %v", idsOf(filtered), sortedIDs(expected...))
	}
}

func TestStudentsAfterAProvisionalLinksRemovalTheReplacementInvitedCardHasNoChatSummary(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	card, _ := h.linkedStudent(t, token, newcomerEmail)
	h.sent(t, token, h.directChannel(t, card.ID).ID, "Before the removal")
	removed := h.removeStudent(t, token, card.ID)
	h.mustAnswer(t, removed, http.StatusOK)
	var replacement removal
	if err := json.Unmarshal([]byte(removed.body), &replacement); err != nil {
		t.Fatalf("not a removal: %s", removed.body)
	}

	rows := h.summaryRows(t, token, url.Values{"summary": {"1"}})

	row, found := rows[replacement.NewCard.ID]
	if _, oldListed := rows[card.ID]; oldListed || !found || row.State != "invited" || row.Chat != nil {
		t.Fatalf("after the removal the list holds %v and the replacement is %+v", idsOf(rows), row)
	}
}

func TestStudentsAReclaimPendingCardShowsOnlyTheTutorsOwnMemberRowInItsSummary(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	card, _ := h.squat(t, token, newcomerEmail, newcomerEmail)
	message := h.sent(t, token, h.directChannel(t, card.ID).ID, "Before the reclaim")
	h.reclaimed(t, newcomerEmail)

	result := h.studentList(t, token, "summary=1")

	var page struct {
		Items []struct {
			ID      string          `json:"id"`
			State   string          `json:"state"`
			Account json.RawMessage `json:"account"`
			Chat    *summaryChat    `json:"chat"`
		} `json:"items"`
	}
	if err := json.Unmarshal([]byte(result.body), &page); err != nil || len(page.Items) != 1 {
		t.Fatalf("not a one-card list: %s", result.body)
	}
	row := page.Items[0]
	if row.ID != card.ID || row.State != "reclaim_pending" || string(row.Account) != "null" || row.Chat == nil ||
		row.Chat.UnreadCount != 0 || row.Chat.LastMessageAt == nil || !row.Chat.LastMessageAt.Equal(message.CreatedAt) {
		t.Fatalf("the reclaim-pending card is %+v", row)
	}
}

func (h *authHarness) liveGroupLessonOf(t *testing.T, token string, members []string) (string, string) {
	t.Helper()
	group := h.newGroup(t, token, "Live group", members).ID
	lesson := h.scheduled(t, token, groupLessonFor(group, firstLessonDate, firstLessonLocal)).Lessons[0].ID
	h.joined(t, token, lesson)
	return group, lesson
}

func (h *authHarness) changedMembers(t *testing.T, token string, group string, change string, cards []string) {
	t.Helper()
	result := h.groupCall(t, token, http.MethodPatch, group, "", `{"`+change+`":`+idList(cards)+`}`)
	if result.status != http.StatusOK {
		t.Fatalf("changing the group's members answered %s", describe(result))
	}
}

func TestStudentsAMemberRemovedDuringALiveGroupLessonKeepsItAsTheCurrentLesson(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	parties := h.sharedStudent(t)
	group, lesson := h.liveGroupLessonOf(t, parties.ownerToken, []string{parties.ownerCard})
	h.changedMembers(t, parties.ownerToken, group, "remove", []string{parties.ownerCard})

	rows := h.summaryRows(t, parties.ownerToken, url.Values{"summary": {"1"}})

	row, found := rows[parties.ownerCard]
	if !found || row.CurrentLesson == nil || row.CurrentLesson.ID != lesson {
		t.Fatalf("the removed member's row is %+v (listed %t), not the live lesson %s", row, found, lesson)
	}
}

func TestStudentsAMemberRemovedDuringALiveGroupLessonIsNotWithoutALesson(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	parties := h.sharedStudent(t)
	group, _ := h.liveGroupLessonOf(t, parties.ownerToken, []string{parties.ownerCard})
	h.changedMembers(t, parties.ownerToken, group, "remove", []string{parties.ownerCard})

	rows := h.summaryRows(t, parties.ownerToken, url.Values{"no_lesson": {"1"}})

	if _, found := rows[parties.ownerCard]; found {
		t.Fatalf("the no-lesson list holds the member removed during the live lesson: %v", idsOf(rows))
	}
}

func TestStudentsTheOtherTutorsLiveGroupLessonWithASharedStudentNeitherShowsNorStopsNoLesson(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	parties := h.sharedStudent(t)
	h.liveGroupLessonOf(t, parties.otherToken, []string{parties.otherCard})

	rows := h.summaryRows(t, parties.ownerToken, url.Values{"no_lesson": {"1"}, "summary": {"1"}})

	row, found := rows[parties.ownerCard]
	if !found || row.CurrentLesson != nil {
		t.Fatalf("the owner's card in the no-lesson list is %+v (listed %t)", row, found)
	}
}

func TestStudentsAnEndedGroupLessonOnTheRosterNeitherShowsNorStopsNoLesson(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	parties := h.sharedStudent(t)
	_, lesson := h.liveGroupLessonOf(t, parties.ownerToken, []string{parties.ownerCard})
	h.mustAnswer(t, h.endCall(t, parties.ownerToken, lesson), http.StatusOK)

	rows := h.summaryRows(t, parties.ownerToken, url.Values{"no_lesson": {"1"}, "summary": {"1"}})

	row, found := rows[parties.ownerCard]
	if !found || row.CurrentLesson != nil {
		t.Fatalf("the card after its group lesson ended is %+v (listed without a lesson %t)", row, found)
	}
}

func TestStudentsAMemberAddedDuringALiveGroupLessonHasNoCurrentLessonBeforeJoining(t *testing.T) {
	t.Parallel()
	h := newMeetingHarness(t)
	parties := h.sharedStudent(t)
	owner := h.userID(t, tutorEmail)
	earlier := h.linkedCard(t, owner, 11, domain.RelationshipActive)
	group, _ := h.liveGroupLessonOf(t, parties.ownerToken, []string{earlier})
	h.changedMembers(t, parties.ownerToken, group, "add", []string{parties.ownerCard})

	rows := h.summaryRows(t, parties.ownerToken, url.Values{"no_lesson": {"1"}, "summary": {"1"}})

	row, found := rows[parties.ownerCard]
	if !found || row.CurrentLesson != nil {
		t.Fatalf("the member added during the live lesson is %+v (listed without a lesson %t)", row, found)
	}
}
