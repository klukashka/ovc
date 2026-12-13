package api_test

import (
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"testing"

	"ovc/backend/internal/domain"
)

func measurementBlock(n byte) templateBlockJSON {
	block := structuredBlock(n, domain.BlockCloze, []string{"Reading: ", "Uncertainty: ", ""}, []string{"-12,300", "0.0100"})
	block.Structure.DecimalPair = true
	block.Structure.Scale[1] = 0
	return block
}

func checkMeasurementProjection(t *testing.T, raw json.RawMessage) {
	t.Helper()
	var payload struct {
		Blocks []struct {
			Structure json.RawMessage `json:"structure"`
		} `json:"blocks"`
	}
	if err := json.Unmarshal(raw, &payload); err != nil || len(payload.Blocks) != 3 {
		t.Fatal("missing measurement blocks")
	}
	check := contractCheck{t: t}
	for _, block := range payload.Blocks {
		fields := check.object("measurement", block.Structure, []string{"decimal_pair", "columns", "holes", "labels", "choices"})
		if !decodedAs[bool](t, fields["decimal_pair"]) || len(check.array("choices", fields["choices"])) != 0 ||
			!slices.Equal(decodedAs[[]string](t, fields["labels"]), []string{"Reading: ", "Uncertainty: ", ""}) {
			t.Fatal("expected only public measurement controls")
		}
	}
}

func TestIssuedMeasurementScoringAndExport(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	parties := h.workParties(t, measurementBlock(1), measurementBlock(2), measurementBlock(3))
	token, id := parties.studentToken, parties.submission
	student := exportAccount{id: parties.student, token: token, email: studentEmail, password: accountPassword}
	answers := answersJSON(t, 1, saveID(3), partAnswer(1, "-12.3", "0,01"), partAnswer(2, "-12.3", ""), partAnswer(3, "-12.3", "not a number"))
	forged := strings.Replace(answers, `"parts":`, `"decimal_pair":false,"parts":`, 1)

	initial := h.submissionAnswer(t, token, id)
	extra := h.saveAnswers(t, token, id, answersJSON(t, 1, saveID(1), partAnswer(1, "-12.3", "0.01", "0")))
	refused := h.saveAnswers(t, token, id, forged)
	saved := h.saved(t, token, id, answers)
	restored := h.studentWork(t, token, id)
	submitted := h.submitted(t, token, id, saved.Version)
	review := h.tutorWork(t, parties.tutorToken, id)
	_, archive := h.studentArchiveOf(t, student)

	h.mustAnswer(t, initial, http.StatusOK)
	checkMeasurementProjection(t, json.RawMessage(initial.body))
	if extra.status != http.StatusUnprocessableEntity || refused.status != http.StatusUnprocessableEntity || fieldList(t, refused) != "body:unexpected_property" {
		t.Fatal("accepted unexpected measurement data")
	}
	want := map[string][]string{workQuestion(1): {"-12.3", "0,01"}, workQuestion(2): {"-12.3", ""}, workQuestion(3): {"-12.3", "not a number"}}
	for _, answer := range restored.Answers {
		raw, ok := want[answer.QuestionID]
		if !ok || answer.Value.Parts == nil || !slices.Equal(*answer.Value.Parts, raw) {
			t.Fatal("lost raw measurement draft")
		}
		delete(want, answer.QuestionID)
	}
	if len(want) != 0 || submitted.Revealed != nil || review.AutoPoints == nil || *review.AutoPoints != 2 || review.MaxPoints != 6 || len(review.Answers) != 3 {
		t.Fatal("expected full credit only for the complete valid pair")
	}
	for _, answer := range review.Answers {
		if answer.AutoCorrect == nil || *answer.AutoCorrect != (answer.QuestionID == workQuestion(1)) {
			t.Fatal("incorrect measurement grade")
		}
	}
	if len(archive.data.Submissions) != 1 || archive.holdsText("-12,300") || archive.holdsText("0.0100") {
		t.Fatal("expected one submission without canonical keys")
	}
	checkMeasurementProjection(t, archive.data.Submissions[0])
}

func measurementImport(t *testing.T, block templateBlockJSON) string {
	t.Helper()
	raw, err := json.Marshal(struct {
		bankImportLineJSON
		Blocks []templateBlockJSON `json:"blocks"`
	}{importedQuestion("measurement", "Complete"), []templateBlockJSON{block}})
	if err != nil {
		t.Fatal(err)
	}
	return writeBankImport(t, nil, string(raw))
}

func TestBankMeasurementImportAndCopy(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	template := h.createTemplate(t, token, "Measurement", nil)
	block := measurementBlock(1)
	block.Structure.DecimalPair = false
	h.mustImport(t, measurementImport(t, block))
	block.Structure.DecimalPair = true
	file := measurementImport(t, block)

	update := h.mustImport(t, file)
	repeated := h.mustImport(t, file)
	h.mustBank(t, "bank", "publish", "measurement")
	shared := h.bankText(t, "SELECT id::text FROM shared_tasks WHERE source_key = $1", "measurement")
	picked := h.picked(t, token, template.ID, template.Version, sharedPick(shared))
	copied := h.copiedShared(t, token, shared)

	if bankCounts(update.stdout)["updated"] != "1" || bankCounts(repeated.stdout)["unchanged"] != "1" {
		t.Fatal("measurement mode missing from import digest")
	}
	for name, blocks := range map[string][]templateBlockBody{"template": picked.Blocks, "own bank": copied.Blocks} {
		if len(blocks) != 1 || blocks[0].Structure == nil || !blocks[0].Structure.DecimalPair || !slices.Equal(blocks[0].Structure.Keys, block.Structure.Keys) {
			t.Errorf("lost measurement configuration in %s", name)
		}
	}
}
