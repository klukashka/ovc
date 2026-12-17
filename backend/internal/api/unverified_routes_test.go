package api_test

import (
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"testing"

	"ovc/backend/internal/api"
	"ovc/backend/internal/domain"
)

type gatedContent struct {
	discardableLink
	scheduled, cancelled, channel, message, submission string
}

func (h *authHarness) gatedContent(t *testing.T) gatedContent {
	t.Helper()
	link := squattedLink(t, h)
	scheduled := h.lessonAt(t, link.tutorToken, link.card, "2030-03-10", "14:00")
	cancelled := h.lessonAt(t, link.tutorToken, link.card, "2030-03-10", "16:00")
	h.mustAnswer(t, h.cancelCall(t, link.tutorToken, cancelled, "this", 1), http.StatusOK)
	h.historicalRoster(t, link.student, cancelled)
	channel := h.directChannel(t, link.card).ID
	message := h.sent(t, link.tutorToken, channel, "Welcome")
	template := h.readyTemplate(t, link.tutorToken, "First exercise", 40)
	issue := h.issued(t, link.tutorToken, issueJSON(template.ID, toCard(link.card)))
	return gatedContent{
		discardableLink: link, scheduled: scheduled, cancelled: cancelled,
		channel: channel, message: message.ID, submission: h.submissionsOf(t, issue.ID)[0].id,
	}
}

func (h *authHarness) unconfirmedLinkToken(t *testing.T) string {
	t.Helper()
	return accessToken(t, h.login(t, memberEmail(provisionalStudent), newcomerPassword))
}

type gatedRequest struct {
	id, body    string
	tutorStatus int
}

func TestTheUnverifiedTutorOkAudienceRefusesOnlyUnconfirmedStudents(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	content := h.gatedContent(t)
	student := h.unconfirmedLinkToken(t)
	_, tutor := h.signedInAs(t, domain.RoleTutor, domain.AccountUnverified, 2, "unconfirmed-tutor@example.org")
	requests := map[string]gatedRequest{
		"lessons-get":              {content.scheduled, "", http.StatusNotFound},
		"lessons-join":             {content.scheduled, "", http.StatusForbidden},
		"submissions-get":          {content.submission, "", http.StatusForbidden},
		"channels-get":             {content.channel, "", http.StatusNotFound},
		"channels-messages-list":   {content.channel, "", http.StatusNotFound},
		"channels-messages-create": {content.channel, messageRequest("Hello", nil), http.StatusUnauthorized},
		"channels-messages-search": {content.channel, searchBody(t, "Welcome", nil), http.StatusNotFound},
		"channels-read":            {content.channel, `{"seq":1}`, http.StatusNotFound},
		"messages-update":          {content.message, editRequest("Hello", 1), http.StatusUnauthorized},
		"messages-delete":          {content.message, "", http.StatusNotFound},
		"messages-reaction-set":    {content.message, reactionRequest("heart"), http.StatusUnauthorized},
		"messages-reaction-delete": {content.message, "", http.StatusUnauthorized},
	}

	for _, op := range api.Operations() {
		if op.Audience != api.AudienceUnverifiedTutorOK {
			continue
		}
		request, found := requests[op.ID]
		if !found {
			t.Fatalf("unexpected shared identifier operation %s", op.ID)
		}
		delete(requests, op.ID)
		t.Run(op.ID, func(t *testing.T) {
			random, _ := requestFor(op)
			own := strings.Replace(op.Path, "{id}", request.id, 1)
			malformed := strings.Replace(op.Path, "{id}", "invalid", 1)

			known := h.send(t, op.Method, own, request.body, jsonCall(student))
			unknown := h.send(t, op.Method, random, request.body, jsonCall(student))
			invalid := h.send(t, op.Method, malformed, request.body, jsonCall(student))
			other := h.send(t, op.Method, random, request.body, jsonCall(tutor))

			assertRefused(t, op.ID, known, http.StatusForbidden, "email_not_verified")
			if refusalShape(t, known) != refusalShape(t, unknown) || refusalShape(t, known) != refusalShape(t, invalid) {
				t.Errorf("the refusal depends on the identifier: %s / %s / %s", known.body, unknown.body, invalid.body)
			}
			want := map[int]string{http.StatusUnauthorized: "unauthenticated", http.StatusForbidden: "email_not_verified", http.StatusNotFound: "not_found"}
			assertRefused(t, op.ID, other, request.tutorStatus, want[request.tutorStatus])
		})
	}

	for id := range requests {
		t.Errorf("%s is missing from the shared audience", id)
	}
}

func TestStudentOnlyRoutesKeepTheirRole(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	link := squattedLink(t, h)
	student := h.unconfirmedLinkToken(t)
	_, tutor := h.signedInAs(t, domain.RoleTutor, domain.AccountUnverified, 2, "unconfirmed-tutor@example.org")
	template := h.readyTemplate(t, link.tutorToken, "First exercise", 40)
	issue := h.issued(t, link.tutorToken, issueJSON(template.ID, toCard(link.card)))
	submission := h.submissionsOf(t, issue.ID)[0].id
	bodies := map[string]string{
		"assignments-list":          "",
		"submissions-answers-save":  answersJSON(t, 1, saveID(1)),
		"submissions-submit":        `{"version":1}`,
		"submissions-feedback-seen": feedbackSeenBody(1),
	}

	for _, op := range api.Operations() {
		body, found := bodies[op.ID]
		if !found {
			continue
		}
		delete(bodies, op.ID)
		t.Run(op.ID, func(t *testing.T) {
			own := strings.Replace(op.Path, "{id}", submission, 1)
			random, _ := requestFor(op)

			known := h.send(t, op.Method, own, body, jsonCall(student))
			unknown := h.send(t, op.Method, random, body, jsonCall(student))
			active := h.send(t, op.Method, own, body, jsonCall(link.tutorToken))
			unconfirmed := h.send(t, op.Method, own, body, jsonCall(tutor))

			if op.Audience != api.AudienceStudent {
				t.Errorf("registered for %q", op.Audience)
			}
			assertRefused(t, op.ID, known, http.StatusForbidden, "email_not_verified")
			if refusalShape(t, known) != refusalShape(t, unknown) {
				t.Errorf("the refusal depends on the identifier: %s / %s", known.body, unknown.body)
			}
			assertRefused(t, op.ID, active, http.StatusNotFound, "not_found")
			assertRefused(t, op.ID, unconfirmed, http.StatusNotFound, "not_found")
		})
	}

	for id := range bodies {
		t.Errorf("missing student operation %s", id)
	}
}

func assertProvisionalTutor(t *testing.T, raw json.RawMessage, card string) {
	t.Helper()
	tutors := decodedAs[[]map[string]json.RawMessage](t, raw)
	if len(tutors) != 1 || decodedAs[string](t, tutors[0]["relationship_id"]) != card ||
		string(tutors[0]["state"]) != `"provisional"` || string(tutors[0]["channel_id"]) != "null" {
		t.Fatalf("expected only the provisional tutor without a channel, got %s", raw)
	}
}

func assertUnconfirmedHome(t *testing.T, parts map[string]json.RawMessage, card string) {
	t.Helper()
	assertProvisionalTutor(t, parts["tutors"], card)
	for field, want := range map[string]string{
		"tutors_count": "1", "today_lessons_count": "0", "next_lesson": "null",
		"next_seven_days": "[]", "next_seven_days_count": "0", "recently_checked": "[]",
	} {
		if got := compactValue(t, parts[field]); got != want {
			t.Errorf("%s = %s, want %s", field, got, want)
		}
	}
	todo := decodedAs[map[string]json.RawMessage](t, parts["todo"])
	if compactValue(t, todo["count"]) != "0" || compactValue(t, todo["items"]) != "[]" {
		t.Errorf("unexpected work: %s", parts["todo"])
	}
}

func TestAnUnverifiedStudentsSharedListsHoldNoProvisionalContent(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	content := h.gatedContent(t)
	token := h.unconfirmedLinkToken(t)

	calendar := h.calendarOf(t, token, calendarFrom, calendarTo)
	channels, page := h.channelList(t, token, "")
	unread := h.send(t, http.MethodGet, channelsRoute+"/unread", "", jsonCall(token))
	home := h.home(t, token, "")

	if len(calendar.Items) != 0 {
		t.Errorf("visible lessons: %v", calendarIDs(calendar))
	}
	assertNoChannels(t, channels, page, unread)
	assertUnconfirmedHome(t, home, content.card)
}

func assertNoChannels(t *testing.T, channels response, page channelPage, unread response) {
	t.Helper()
	if channels.status != http.StatusOK || page.Items == nil || len(page.Items) != 0 || page.UnreadChannels != 0 || page.NextCursor != nil ||
		unread.status != http.StatusOK || unreadCount(t, unread) != 0 {
		t.Fatalf("expected empty channels and no unread messages, got %s and %s", channels.body, unread.body)
	}
}

func TestConfirmingOpensTheSharedLists(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	content := h.gatedContent(t)
	token := h.confirmLessonStudent(t)

	calendar := h.calendarOf(t, token, calendarFrom, calendarTo)
	channels, page := h.channelList(t, token, "")
	unread := h.send(t, http.MethodGet, channelsRoute+"/unread", "", jsonCall(token))
	home := h.home(t, token, "")

	if !slices.Equal(calendarIDs(calendar), []string{content.scheduled, content.cancelled}) {
		t.Errorf("visible lessons: %v", calendarIDs(calendar))
	}
	if channels.status != http.StatusOK || !slices.Equal(listedChannelIDs(page), []string{content.channel}) || page.UnreadChannels != 1 ||
		unread.status != http.StatusOK || unreadCount(t, unread) != 1 {
		t.Errorf("expected the direct channel and one unread conversation, got %s and %s", channels.body, unread.body)
	}
	h.assertStudentHomeMatchesReads(t, token, "", home)
	for field, id := range map[string]string{
		"next_lesson": content.scheduled, "next_seven_days": content.cancelled,
		"tutors": content.channel, "todo": content.submission,
	} {
		if !strings.Contains(string(home[field]), id) {
			t.Errorf("%s missing from %s: %s", id, field, home[field])
		}
	}
}

func TestUnconfirmedTutorsKeepTheirSharedRoutes(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountUnverified, 1, tutorEmail)

	calendar := h.calendarOf(t, token, calendarFrom, calendarTo)
	channels, page := h.channelList(t, token, "")
	unread := h.send(t, http.MethodGet, channelsRoute+"/unread", "", jsonCall(token))
	home := h.home(t, token, "")

	if len(calendar.Items) != 0 {
		t.Errorf("visible lessons: %v", calendarIDs(calendar))
	}
	assertNoChannels(t, channels, page, unread)
	assertTutorHomeShape(t, home)
}

func TestAProvisionalLinkKeepsMyTutorsAndStopStudying(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	link := squattedLink(t, h)
	token := h.unconfirmedLinkToken(t)
	before := h.routeBody(t, token, "/api/v1/tutors")

	stopped := h.stopStudying(t, token, link.card)

	assertProvisionalTutor(t, before["tutors"], link.card)
	h.mustAnswer(t, stopped, http.StatusNoContent)
	if _, after := h.myTutors(t, token); len(after) != 0 {
		t.Errorf("tutors after removal: %+v", after)
	}
}

func TestHomeListsAProvisionalTutorButFiltersOnlyActive(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	link := squattedLink(t, h)
	token := h.unconfirmedLinkToken(t)
	query := homeQuery(link.card)
	before := h.home(t, token, "")
	refused := h.homeAnswer(t, token, query)

	confirmed := h.confirmLessonStudent(t)

	assertUnconfirmedHome(t, before, link.card)
	assertRefused(t, "provisional filter", refused, http.StatusNotFound, "not_found")
	after := h.home(t, confirmed, query)
	h.assertStudentHomeMatchesReads(t, confirmed, link.card, after)
}
