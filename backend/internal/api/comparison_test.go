package api_test

import (
	"net/http"
	"strings"
	"testing"

	"ovc/backend/internal/domain"
)

func TestIssuedAnswerSheetProfile(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	profiled := templateBlockJSON{ID: workQuestion(1), Type: "short_text", Prompt: text("Complete"), Points: points(1), AcceptedAnswers: &[]string{"mañana"}, ComparisonProfile: text("es_exam_v1")}
	ordinary := profiled
	ordinary.ID = workQuestion(2)
	ordinary.ComparisonProfile = nil
	parties := h.activeStudentInAGroup(t)
	template := h.createTemplate(t, parties.tutorToken, "Spanish", nil, profiled, ordinary)
	issue, submissions := h.issueTemplate(t, parties.tutorToken, template.ID, toCard(parties.card.ID), string(domain.AnswerPolicyNever), nil)
	token, id := parties.studentToken, submissions[0].id
	profiled.ComparisonProfile = text("fr_exam_v1")
	edited := h.saveTemplate(t, parties.tutorToken, template.ID, saveJSON(t, template.Title, template.Version, saveA, profiled, ordinary))
	answers := answersJSON(t, 1, saveID(1), typedAnswer(workQuestion(1), "MANANA"), typedAnswer(workQuestion(2), "manana"))

	snapshot := h.issueDetail(t, parties.tutorToken, issue)
	initial := h.submissionAnswer(t, token, id)
	saved := h.saved(t, token, id, answers)
	submitted := h.submitted(t, token, id, saved.Version)
	review := h.tutorWork(t, parties.tutorToken, id)

	if len(edited.Blocks) != 2 || edited.Blocks[0].ComparisonProfile == nil || *edited.Blocks[0].ComparisonProfile != "fr_exam_v1" {
		t.Fatal("the source template did not switch profiles")
	}
	if len(snapshot.Blocks) != 2 || snapshot.Blocks[0].ComparisonProfile == nil || *snapshot.Blocks[0].ComparisonProfile != "es_exam_v1" ||
		snapshot.Blocks[1].ComparisonProfile != nil {
		t.Fatal("the issued profiles changed after the template edit")
	}
	h.mustAnswer(t, initial, http.StatusOK)
	if strings.Contains(initial.body, "mañana") || strings.Contains(initial.body, "accepted_answers") || strings.Contains(initial.body, "comparison_profile") {
		t.Fatal("private grading data in student work")
	}
	if submitted.Revealed != nil || review.AutoPoints == nil || *review.AutoPoints != 1 || review.MaxPoints != 2 {
		t.Fatal("expected credit only for the exam profile")
	}
	want := map[string]string{workQuestion(1): "MANANA", workQuestion(2): "manana"}
	for _, answer := range review.Answers {
		raw, ok := want[answer.QuestionID]
		if !ok || answer.Value.Text == nil || *answer.Value.Text != raw || answer.Normalised == nil || *answer.Normalised != "manana" ||
			answer.AutoCorrect == nil || *answer.AutoCorrect != (answer.QuestionID == workQuestion(1)) {
			t.Fatalf("incorrect stored answer for %s", answer.QuestionID)
		}
		delete(want, answer.QuestionID)
	}
	if len(want) != 0 {
		t.Fatal("missing graded answers")
	}
}

func TestStudentCannotSelectComparisonProfile(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	parties := h.workParties(t, automaticBlocks()...)
	body := answersJSON(t, 1, saveID(1), typedAnswer(workQuestion(3), "tree"))
	forged := strings.Replace(body, `"text":"tree"`, `"text":"tree","comparison_profile":"es_exam_v1"`, 1)

	refused := h.saveAnswers(t, parties.studentToken, parties.submission, forged)
	draft := h.studentWork(t, parties.studentToken, parties.submission)

	if refused.status != http.StatusUnprocessableEntity || fieldList(t, refused) != "body:unexpected_property" {
		t.Fatalf("a student-supplied profile answered %s", describe(refused))
	}
	if draft.Version != 1 || len(draft.Answers) != 0 {
		t.Fatal("the refused save changed the draft")
	}
}

func TestBankComparisonProfileImportAndCopy(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	template := h.createTemplate(t, token, "French", nil)
	line := importedQuestion("comparison", "Complete")
	line.Blocks = []bankImportBlockJSON{{
		ID: blockID(90, 1), Type: string(domain.BlockShortText), Prompt: text("Complete"), Points: points(1), AcceptedAnswers: textList("français"),
	}}
	h.mustImport(t, writeBankImport(t, nil, encodedImportLine(t, line)))
	const digestQuery = "SELECT encode(import_digest, 'hex') FROM shared_tasks WHERE source_key = $1"
	before := h.bankText(t, digestQuery, line.SourceKey)
	line.Blocks[0].ComparisonProfile = text("fr_exam_v1")
	file := writeBankImport(t, nil, encodedImportLine(t, line))

	updated := h.mustImport(t, file)
	after := h.bankText(t, digestQuery, line.SourceKey)
	repeated := h.mustImport(t, file)
	h.mustBank(t, "bank", "publish", line.SourceKey)
	shared := h.bankText(t, "SELECT id::text FROM shared_tasks WHERE source_key = $1", line.SourceKey)
	picked := h.picked(t, token, template.ID, template.Version, sharedPick(shared))
	copied := h.copiedShared(t, token, shared)

	if before == after || bankCounts(updated.stdout)["updated"] != "1" || bankCounts(repeated.stdout)["unchanged"] != "1" {
		t.Fatal("the digest must change exactly once when the profile changes")
	}
	for name, blocks := range map[string][]templateBlockBody{"template": picked.Blocks, "own bank": copied.Blocks} {
		if len(blocks) != 1 || blocks[0].ComparisonProfile == nil || *blocks[0].ComparisonProfile != "fr_exam_v1" ||
			blocks[0].AcceptedAnswers == nil || len(*blocks[0].AcceptedAnswers) != 1 || (*blocks[0].AcceptedAnswers)[0] != "français" {
			t.Errorf("lost profile or canonical key in %s", name)
		}
	}
}

func TestBankImportRejectsUnsupportedComparison(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	choice := importedQuestion("choice", "Choose")
	choice.Blocks[0].ComparisonProfile = text("es_exam_v1")
	unknown := importedQuestion("unknown", "Complete")
	unknown.Blocks = []bankImportBlockJSON{{
		ID: blockID(90, 1), Type: string(domain.BlockShortText), Prompt: text("Complete"), Points: points(1),
		AcceptedAnswers: textList("mañana"), ComparisonProfile: text("es_exam_v2"),
	}}
	file := writeBankImport(t, nil, encodedImportLine(t, choice), encodedImportLine(t, unknown))

	result := h.mustImport(t, file)

	if bankCounts(result.stdout)["skipped_blocks"] != "2" || h.bankRows(t, "SELECT count(id) FROM shared_tasks") != 0 {
		t.Fatalf("unsupported comparison profiles produced %q", result.stdout)
	}
}
