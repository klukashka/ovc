package api_test

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"ovc/backend/internal/domain"
)

func structuredBlock(n byte, kind domain.BlockType, labels, keys []string) templateBlockJSON {
	return templateBlockJSON{ID: workQuestion(n), Type: string(kind), Prompt: text("Complete the exercise"), Points: points(2),
		Structure: &domain.StructuredQuestion{Labels: labels, Keys: keys, Holes: []int32{}, Scale: []int32{2, 1, 0}}}
}

func partAnswer(n byte, values ...string) answerJSON {
	return answerJSON{QuestionID: workQuestion(n), Value: answerValueJSON{Parts: &values}}
}

func TestStructuredWorkScoringAndVisibility(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	table := structuredBlock(4, domain.BlockTable, []string{"A", "B", "", ""}, []string{"private-cell", "16"})
	table.Structure.Columns = 2
	table.Structure.Holes = []int32{2, 3}
	parties := h.workParties(t,
		structuredBlock(1, domain.BlockMatching, []string{"Canada", "France"}, []string{"Ottawa", "Paris"}),
		structuredBlock(2, domain.BlockOrdering, []string{}, []string{"Start", "End"}),
		structuredBlock(3, domain.BlockCloze, []string{"First ", " then ", "."}, []string{"private-gap", "Ёлка"}), table)
	token, id := parties.studentToken, parties.submission
	body := answersJSON(t, 1, saveID(4), partAnswer(1, "Ottawa", ""), partAnswer(2, "End", "Start"), partAnswer(3, "", "елка"), partAnswer(4, "private-cell", "16"))

	initial := h.submissionAnswer(t, token, id)
	bad := h.saveAnswers(t, token, id, answersJSON(t, 1, saveID(1), partAnswer(1, "Paris", "Paris")))
	unknown := h.saveAnswers(t, token, id, answersJSON(t, 1, saveID(2), partAnswer(2, "Other", "End")))
	wrongLength := h.saveAnswers(t, token, id, answersJSON(t, 1, saveID(3), partAnswer(4, "16")))
	saved := h.saved(t, token, id, body)
	read := h.studentWork(t, token, id)
	submitted := h.submitted(t, token, id, saved.Version)
	review := h.tutorWork(t, parties.tutorToken, id)

	for _, secret := range []string{"private-cell", "private-gap", `"keys"`, `"scale"`, `"points"`, `"Start","End"`} {
		if strings.Contains(initial.body, secret) {
			t.Error("a private structured field reached the student")
		}
	}
	for _, refused := range []response{bad, unknown, wrongLength} {
		if refused.status != http.StatusUnprocessableEntity {
			t.Errorf("invalid parts returned %d", refused.status)
		}
	}
	if len(read.Answers) != 4 || read.Answers[0].Value.Parts == nil || len(*read.Answers[0].Value.Parts) != 2 {
		t.Fatal("structured autosave was not restored")
	}
	if submitted.Revealed != nil || submitted.Status != string(domain.SubmissionChecked) {
		t.Fatal("unexpected automatic submission disclosure or status")
	}
	if review.AutoPoints == nil || *review.AutoPoints != 4 || review.MaxPoints != 8 {
		t.Fatal("expected matching 1, ordering 0, cloze 1 and table 2")
	}
}

func TestIssuedDigitPositions(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	maxDigit := int32(7)
	strict := structuredBlock(1, domain.BlockCloze, []string{"A", "B", ""}, []string{"2", "2"})
	strict.Structure.DigitMax = &maxDigit
	strict.Structure.RequireComplete = true
	loose := structuredBlock(2, domain.BlockCloze, []string{"A", "B", ""}, []string{"2", "2"})
	loose.Structure.DigitMax = &maxDigit
	parties := h.workParties(t, strict, loose)
	token, id := parties.studentToken, parties.submission
	body := answersJSON(t, 1, saveID(4), partAnswer(1, "2", ""), partAnswer(2, "2", ""))

	initial := h.submissionAnswer(t, token, id)
	multi := h.saveAnswers(t, token, id, answersJSON(t, 1, saveID(1), partAnswer(1, "12", "2")))
	outside := h.saveAnswers(t, token, id, answersJSON(t, 1, saveID(2), partAnswer(1, "8", "2")))
	saved := h.saved(t, token, id, body)
	restored := h.studentWork(t, token, id)
	submitted := h.submitted(t, token, id, saved.Version)
	review := h.tutorWork(t, parties.tutorToken, id)

	h.mustAnswer(t, initial, http.StatusOK)
	var response struct {
		Blocks []struct {
			Structure json.RawMessage `json:"structure"`
		} `json:"blocks"`
	}
	if err := json.Unmarshal([]byte(initial.body), &response); err != nil || len(response.Blocks) != 2 {
		t.Fatal("missing digit questions")
	}
	check := contractCheck{t: t}
	for _, block := range response.Blocks {
		fields := check.object("digit structure", block.Structure, []string{"labels", "choices", "columns", "holes", "digit_max"})
		if decodedAs[int32](t, fields["digit_max"]) != 7 {
			t.Fatal("missing digit limit")
		}
	}
	if multi.status != http.StatusUnprocessableEntity || outside.status != http.StatusUnprocessableEntity {
		t.Fatal("invalid position accepted")
	}
	if len(restored.Answers) != 2 || restored.Answers[0].Value.Parts == nil || len(*restored.Answers[0].Value.Parts) != 2 || (*restored.Answers[0].Value.Parts)[1] != "" {
		t.Fatal("missing position lost during autosave")
	}
	if submitted.Revealed != nil || review.AutoPoints == nil || *review.AutoPoints != 1 || review.MaxPoints != 4 {
		t.Fatal("expected strict zero plus one partial point")
	}
}

func TestSingleExchangeInIssuedWork(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	block := workBlocks()[1]
	block.Scoring = text(string(domain.ScoringOneError))
	block.Points = points(2)
	parties := h.workParties(t, block)
	token, id := parties.studentToken, parties.submission
	options := h.workOptions(t, token, id)[block.ID]
	body := answersJSON(t, 1, saveID(4), chosen(block.ID, options[0], options[2]))

	initial := h.submissionAnswer(t, token, id)
	saved := h.saved(t, token, id, body)
	submitted := h.submitted(t, token, id, saved.Version)
	review := h.tutorWork(t, parties.tutorToken, id)
	after := h.submissionAnswer(t, token, id)

	h.mustAnswer(t, initial, http.StatusOK)
	h.mustAnswer(t, after, http.StatusOK)
	for _, field := range []string{`"points"`, `"scoring"`, string(domain.ScoringOneError)} {
		if strings.Contains(initial.body, field) || strings.Contains(after.body, field) {
			t.Fatalf("student response contains %s", field)
		}
	}
	if submitted.Revealed != nil || submitted.Status != string(domain.SubmissionChecked) {
		t.Fatal("expected checked work without a revealed key")
	}
	if review.AutoPoints == nil || *review.AutoPoints != 1 || review.MaxPoints != 2 {
		t.Fatal("one replacement must earn one of two points")
	}
}

func TestIssuedTableKeepsPairCreditPrivate(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	table := structuredBlock(1, domain.BlockTable, []string{"First", "Second", "", ""}, []string{"2357901", "1894623"})
	table.Structure.PairCredit = true
	table.Structure.Columns = 2
	table.Structure.Holes = []int32{2, 3}
	p := h.workParties(t, table)
	body := answersJSON(t, 1, saveID(1), partAnswer(1, "1894623", "2357901"))

	initial := h.submissionAnswer(t, p.studentToken, p.submission)
	saved := h.saved(t, p.studentToken, p.submission, body)
	submitted := h.submitted(t, p.studentToken, p.submission, saved.Version)
	review := h.tutorWork(t, p.tutorToken, p.submission)

	h.mustAnswer(t, initial, http.StatusOK)
	for _, secret := range []string{"2357901", "1894623", "pair_credit", `"scale"`} {
		if strings.Contains(initial.body, secret) {
			t.Error("private pair information reached the student")
		}
	}
	if submitted.Revealed != nil || review.AutoPoints == nil || *review.AutoPoints != 1 || review.MaxPoints != 2 {
		t.Fatal("issued pair did not give private partial credit")
	}
}
