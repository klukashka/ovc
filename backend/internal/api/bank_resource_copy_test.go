package api_test

import (
	"net/http"
	"strings"
	"testing"

	"ovc/backend/internal/domain"
)

const resourceText = "Sample measurements"

func (h *authHarness) listedResource(t *testing.T) (string, string) {
	t.Helper()
	h.seedBankTaxonomy(t)
	source := examResourceLine(t, importedQuestion("exam-source", "Select the capital."), []string{"table.txt"})
	h.mustImport(t, writeBankImport(t, map[string][]byte{"table.txt": []byte(resourceText)}, source))
	h.tick(t)
	h.mustBank(t, "bank", "publish", "exam-source")
	return h.bankText(t, "SELECT id::text FROM shared_tasks WHERE source_key = $1", "exam-source"), h.bankText(t, bankFirstResource, "exam-source")
}

func TestBankResourceSurvivesCopySaveIssueAndOrdinaryTakedown(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	shared, id := h.listedResource(t)
	p := h.activeStudentInAGroup(t)
	original := decodeLibrary[bankTaskBody](t, h.sharedBankTaskAnswer(t, p.tutorToken, shared))
	own := h.copiedShared(t, p.tutorToken, shared)
	template := h.createTemplate(t, p.tutorToken, "Measurements", nil)
	picked := h.picked(t, p.tutorToken, template.ID, 1, ownPick(own.ID))
	h.nextSecond(t)
	saved := h.saveTemplateAnswer(t, p.tutorToken, picked.ID, saveJSON(t, "Edited", picked.Version, saveA, blocksOfBody(picked)...))
	h.mustAnswer(t, saved, http.StatusOK)
	issue := h.issued(t, p.tutorToken, issueJSONWith(picked.ID, toGroup(p.group.ID), nil, nil, string(domain.AnswerPolicyNever)))
	submission := submissionOf(t, h, issue.ID, p.student)

	h.mustBank(t, "bank", "takedown", "exam-source", "--ordinary")

	h.mustAnswer(t, h.fetch(t, original.Blocks[0].Resources[0].URL, bearer(p.tutorToken)), http.StatusNotFound)
	for _, blocks := range [][]templateBlockBody{own.Blocks, picked.Blocks, decodeLibrary[templateBody](t, saved).Blocks} {
		if len(blocks) != 1 || len(blocks[0].Resources) != 1 || blocks[0].Resources[0].AttachmentID != id {
			t.Fatal("a copy lost its resource")
		}
		file := h.fetch(t, blocks[0].Resources[0].URL, bearer(p.tutorToken))
		if file.status != http.StatusOK || file.body != resourceText {
			t.Error("a copy lost access to the resource")
		}
	}
	answer := h.submissionAnswer(t, p.studentToken, submission)
	h.mustAnswer(t, answer, http.StatusOK)
	student := decodeLibrary[templateBody](t, answer)
	if strings.Contains(answer.body, "resource_ids") || strings.Contains(answer.body, "attachment_id") || strings.Contains(answer.body, "correct") || len(student.Blocks) != 1 || len(student.Blocks[0].Resources) != 1 {
		t.Fatal("unexpected student resource projection")
	}
	downloaded := h.fetch(t, student.Blocks[0].Resources[0].URL, bearer(p.studentToken))
	if downloaded.status != http.StatusOK || downloaded.body != resourceText || !strings.HasPrefix(downloaded.headers.Get("Content-Disposition"), "attachment") || downloaded.headers.Get("Cache-Control") != "private, no-store" {
		t.Fatal("the issued resource could not be downloaded privately")
	}
}

func TestBankResourceCannotBeAttachedByIdentifier(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	_, id := h.listedResource(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	template := h.createTemplate(t, token, "Quiz", nil)
	block := sharedChoiceBlock(81)
	block.ResourceIDs = textList(id)
	h.nextSecond(t)

	answer := h.saveTemplateAnswer(t, token, template.ID, saveJSON(t, "Quiz", 1, saveA, block))

	h.mustAnswer(t, answer, http.StatusNotFound)
}

func anotherExamResource(t *testing.T, h *authHarness) (response, response) {
	t.Helper()
	shared, _ := h.listedResource(t)
	p := h.activeStudentInAGroup(t)
	original := decodeLibrary[bankTaskBody](t, h.sharedBankTaskAnswer(t, p.tutorToken, shared))
	address := original.Blocks[0].Resources[0].URL
	return h.fetch(t, address, bearer(p.studentToken)), h.fetch(t, "/api/v1/resources/"+fixtureID(8, 5)+"?t=x", bearer(p.studentToken))
}

func TestResourceRequiresBothSessionAndSignedReference(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	shared, id := h.listedResource(t)
	p := h.activeStudentInAGroup(t)
	own := h.copiedShared(t, p.tutorToken, shared)
	url := own.Blocks[0].Resources[0].URL
	_, other := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 11, "another-tutor@example.org")
	_, renewed := h.addressOf(t, p.tutorToken, id, "?ref=bank_task:"+own.ID)

	file := h.fetch(t, renewed.URL, bearer(p.tutorToken))
	public := h.fetch(t, strings.Replace(url, "/resources/", "/files/", 1), nil)
	anonymous := h.fetch(t, url, nil)
	foreign := h.fetch(t, url, bearer(other))
	forged := h.fetch(t, url+"x", bearer(p.tutorToken))

	if !strings.HasPrefix(renewed.URL, "/api/v1/resources/") || file.status != http.StatusOK || file.body != resourceText {
		t.Fatal("the owner could not renew the resource")
	}
	h.mustAnswer(t, public, http.StatusNotFound)
	h.mustAnswer(t, anonymous, http.StatusUnauthorized)
	h.mustAnswer(t, foreign, http.StatusNotFound)
	h.mustAnswer(t, forged, http.StatusNotFound)
}

func TestIssuedResourceAccessFollowsTheRecipientAndWithdrawal(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	shared, _ := h.listedResource(t)
	p := h.activeStudentInAGroup(t)
	h.linkedCard(t, p.tutor, 11, domain.RelationshipActive)
	outsider := h.studentToken(t, 11)
	template := h.createTemplate(t, p.tutorToken, "Exam", nil)
	picked := h.picked(t, p.tutorToken, template.ID, 1, sharedPick(shared))
	issue := h.issued(t, p.tutorToken, issueJSONWith(picked.ID, toGroup(p.group.ID), nil, nil, string(domain.AnswerPolicyNever)))
	answer := h.submissionAnswer(t, p.studentToken, submissionOf(t, h, issue.ID, p.student))
	url := decodeLibrary[templateBody](t, answer).Blocks[0].Resources[0].URL

	recipient := h.fetch(t, url, bearer(p.studentToken))
	denied := h.fetch(t, url, bearer(outsider))
	withdrawn := h.withdrawIssue(t, p.tutorToken, issue.ID)
	former := h.fetch(t, url, bearer(p.studentToken))
	owner := h.fetch(t, url, bearer(p.tutorToken))

	h.mustAnswer(t, recipient, http.StatusOK)
	h.mustAnswer(t, denied, http.StatusNotFound)
	h.mustAnswer(t, withdrawn, http.StatusOK)
	h.mustAnswer(t, former, http.StatusNotFound)
	h.mustAnswer(t, owner, http.StatusOK)
}

func TestLegalRemovalKeepsOtherResourcesAndTheIssuedSnapshot(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	firstLine := examResourceLine(t, importedQuestion("exam-source", "Select the capital."), []string{"table.txt"})
	secondLine := examResourceLine(t, importedQuestion("second-source", "Another prompt"), []string{"second.txt"})
	h.mustImport(t, writeBankImport(t, map[string][]byte{"table.txt": []byte(resourceText), "second.txt": []byte("Second data")}, firstLine, secondLine))
	h.tick(t)
	h.mustBank(t, "bank", "publish", "exam-source", "second-source")
	first := h.bankText(t, "SELECT id::text FROM shared_tasks WHERE source_key = $1", "exam-source")
	second := h.bankText(t, "SELECT id::text FROM shared_tasks WHERE source_key = $1", "second-source")
	p := h.activeStudentInAGroup(t)
	template := h.createTemplate(t, p.tutorToken, "Exam", nil)
	picked := h.picked(t, p.tutorToken, template.ID, 1, sharedPick(first), sharedPick(second))
	issue := h.issued(t, p.tutorToken, issueJSONWith(picked.ID, toGroup(p.group.ID), nil, nil, string(domain.AnswerPolicyNever)))
	submission := submissionOf(t, h, issue.ID, p.student)

	h.mustBank(t, "bank", "takedown", "exam-source", "--legal")
	revoked := h.fetch(t, picked.Blocks[0].Resources[0].URL, bearer(p.tutorToken))
	kept := h.fetch(t, picked.Blocks[1].Resources[0].URL, bearer(p.tutorToken))
	current := decodeLibrary[templateBody](t, h.templateAnswer(t, p.tutorToken, template.ID, ""))
	h.nextSecond(t)
	saved := h.saveTemplateAnswer(t, p.tutorToken, current.ID, saveJSON(t, "Updated", current.Version, saveA, blocksOfBody(current)...))
	snapshot := decodeLibrary[templateBody](t, h.submissionAnswer(t, p.studentToken, submission))
	var downloads []response
	for _, block := range snapshot.Blocks {
		for _, resource := range block.Resources {
			downloads = append(downloads, h.fetch(t, resource.URL, bearer(p.studentToken)))
		}
	}

	h.mustAnswer(t, revoked, http.StatusNotFound)
	h.mustAnswer(t, kept, http.StatusOK)
	h.mustAnswer(t, saved, http.StatusOK)
	if len(current.Blocks) != 2 || len(current.Blocks[0].Resources) != 0 || len(current.Blocks[1].Resources) != 1 {
		t.Fatal("wrong resources after legal removal")
	}
	if len(snapshot.Blocks) != 2 || len(snapshot.Blocks[0].Resources) != 1 || len(snapshot.Blocks[1].Resources) != 1 || len(downloads) != 2 {
		t.Fatal("the issued snapshot lost resources")
	}
	for i, want := range []string{resourceText, "Second data"} {
		h.mustAnswer(t, downloads[i], http.StatusOK)
		if downloads[i].body != want {
			t.Errorf("snapshot resource %d changed", i)
		}
	}
}
