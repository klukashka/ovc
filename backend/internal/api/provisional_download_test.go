package api_test

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"ovc/backend/internal/domain"
)

type downloadProbe struct {
	attachment string
	query      string
}

func (h *authHarness) historicalDownloadWork(t *testing.T, link discardableLink) readableWork {
	t.Helper()
	restore := h.beginHistoricalHomework(t, link.student, link.card)
	student := h.unconfirmedLinkToken(t)
	tutor := link.tutorToken
	template := h.readableTemplate(t, tutor, 76)
	issue := h.issued(t, tutor, issueJSON(template.template, toCard(link.card)))
	submission := h.submissionsOf(t, issue.ID)[0].id
	answer := h.answerFile(t, student, submission, workQuestion(6), "answer.pdf", 48)
	draft := h.saved(t, student, submission, answersJSON(t, 1, saveID(1), attached(workQuestion(6), answer), typedAnswer(workQuestion(5), "We saw the tower")))
	h.submitted(t, student, submission, draft.Version)
	corrected := h.correctedFile(t, tutor, submission, workQuestion(6), "corrected.pdf", 40)
	h.reviewSaved(t, tutor, submission, reviewJSON(t, 1, 0, saveID(1), "Good", fullyScored("Nice", corrected)...))
	h.published(t, tutor, submission, domain.ReviewReturn, 1)
	restore()
	return readableWork{image: template.image, issue: issue.ID, submission: submission, answer: answer, corrected: corrected, revision: h.revisionID(t, submission, 1)}
}

func TestNoDownloadAddressIsMintedForAProvisionalLink(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	link := squattedLink(t, h)
	tutor := link.tutorToken
	work := h.historicalDownloadWork(t, link)
	avatar := uploadedID(t, h.upload(t, tutor, "portrait.png", pngBytes(t, 4, 4)))
	h.mustAnswer(t, h.patchMe(t, tutor, fmt.Sprintf(`{"avatar_id":%q}`, avatar)), http.StatusOK)
	channel := h.directChannel(t, link.card).ID
	attachment := h.pendingUpload(t, tutor, channel, "note.txt", 48)
	h.sent(t, tutor, channel, "For the lesson", attachment)
	scheduled := h.lessonAt(t, tutor, link.card, "2030-03-12", "14:00")
	cancelled := h.lessonAt(t, tutor, link.card, "2030-03-12", "16:00")
	h.mustAnswer(t, h.cancelCall(t, tutor, cancelled, "this", 1), http.StatusOK)
	h.historicalRoster(t, link.student, cancelled)
	upload := h.libraryUpload(t, tutor, domain.ContextLibrary, "lesson.pdf", pdfFile(64))
	material := h.createMaterial(t, tutor, uploadedID(t, upload), "Lesson notes", nil)
	h.attached(t, tutor, scheduled, 1, material.ID)
	h.attached(t, tutor, cancelled, 2, material.ID)
	probes := map[string]downloadProbe{
		"scheduled lesson":  {material.AttachmentID, "?ref=lesson:" + scheduled},
		"historical roster": {material.AttachmentID, "?ref=lesson:" + cancelled},
		"chat":              {attachment, ""},
		"issue":             {work.image, "?ref=issue_snapshot:" + work.issue},
		"answer":            {work.answer, "?ref=answer:" + work.submission},
		"review":            {work.corrected, "?ref=review_item:" + work.revision},
	}
	token := h.unconfirmedLinkToken(t)
	before := make(map[string]response, len(probes))
	for name, probe := range probes {
		before[name], _ = h.addressOf(t, token, probe.attachment, probe.query)
	}
	portrait := h.fetch(t, "/api/v1/avatars/"+avatar, bearer(token))

	confirmed := h.confirmLessonStudent(t)

	if portrait.status != http.StatusOK || portrait.headers.Get("Content-Type") != "image/png" || portrait.body == "" {
		t.Errorf("tutor avatar answered %d", portrait.status)
	}
	for name, probe := range probes {
		assertRefused(t, name, before[name], http.StatusNotFound, "not_found")
		minted, address := h.addressOf(t, confirmed, probe.attachment, probe.query)
		if minted.status != http.StatusOK || !strings.HasPrefix(address.URL, "/api/v1/files/"+probe.attachment+"?t=") {
			t.Fatalf("%s mint after confirmation answered %d without a signed file", name, minted.status)
		}
		if file := h.fetch(t, address.URL, nil); file.status != http.StatusOK || file.body == "" {
			t.Errorf("%s download after confirmation answered %d", name, file.status)
		}
	}
}

func TestConfirmationOpensPublishedProgramMaterialsAndHomework(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	shared, resource := h.listedResource(t)
	link := squattedLink(t, h)
	tutor := link.tutorToken
	restore := h.beginHistoricalHomework(t, link.student, link.card)
	path, list, material := materialFixture(t, h, tutor, link.card)
	template := h.createTemplate(t, tutor, "Exam", nil)
	picked := h.picked(t, tutor, template.ID, 1, sharedPick(shared))
	issue := h.issued(t, tutor, issueJSON(picked.ID, toCard(link.card)))
	submission := h.submissionsOf(t, issue.ID)[0].id
	set := fmt.Sprintf(`{"material_id":%q,"version":1,"attached":true}`, material)
	attach := fmt.Sprintf(`{"issue_id":%q,"version":2,"attached":true}`, issue.ID)
	h.mustAnswer(t, h.send(t, http.MethodPut, path+"/materials", set, jsonCall(tutor)), http.StatusNoContent)
	h.mustAnswer(t, h.send(t, http.MethodPut, path+"/homework", attach, jsonCall(tutor)), http.StatusNoContent)
	h.mustAnswer(t, h.send(t, http.MethodPost, path+"/publication", `{"version":3}`, jsonCall(tutor)), http.StatusNoContent)
	earlier := h.unconfirmedLinkToken(t)
	work := decodeLibrary[templateBody](t, h.submissionAnswer(t, earlier, submission))
	oldAddress := work.Blocks[0].Resources[0].URL
	restore()
	token := h.unconfirmedLinkToken(t)
	routes := map[string]string{
		"/api/v1/my/program?relationship_id=" + link.card:      "Practice",
		"/api/v1/my/programs":                                  link.card,
		"/api/v1/my/program-homework?submission=" + submission: submission,
		list: material,
	}
	before := make(map[string]response, len(routes))
	for route := range routes {
		before[route] = h.fetch(t, route, bearer(token))
	}
	content := list + "/" + material
	read := func(student string) response {
		headers := bearer(student)
		headers["Range"] = "bytes=0-3"
		return h.fetch(t, content, headers)
	}
	hidden := read(token)
	stale := h.fetch(t, oldAddress, bearer(token))
	reference := "?ref=issue_snapshot:" + issue.ID + "&disposition=attachment"
	denied, _ := h.addressOf(t, token, resource, reference)

	confirmed := h.confirmLessonStudent(t)

	for route, want := range routes {
		assertRefused(t, route, before[route], http.StatusForbidden, "email_not_verified")
		if result := h.fetch(t, route, bearer(confirmed)); result.status != http.StatusOK || !strings.Contains(result.body, want) {
			t.Errorf("missing published content on %s after confirmation: %d", route, result.status)
		}
	}
	assertRefused(t, "program material", hidden, http.StatusForbidden, "email_not_verified")
	if file := read(confirmed); file.status != http.StatusPartialContent || file.body != "%PDF" {
		t.Errorf("program material after confirmation: %d", file.status)
	}
	assertRefused(t, "earlier resource address", stale, http.StatusNotFound, "not_found")
	assertRefused(t, "resource mint", denied, http.StatusNotFound, "not_found")
	minted, address := h.addressOf(t, confirmed, resource, reference)
	if minted.status != http.StatusOK || !strings.HasPrefix(address.URL, "/api/v1/resources/") {
		t.Fatalf("resource mint after confirmation: %d", minted.status)
	}
	if result := h.fetch(t, address.URL, bearer(confirmed)); result.status != http.StatusOK || result.body != resourceText {
		t.Errorf("bank resource after confirmation: %d", result.status)
	}
}
