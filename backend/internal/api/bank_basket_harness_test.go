package api_test

import (
	"encoding/json"
	"net/http"
	"testing"

	"ovc/backend/internal/domain"
)

const (
	bankBasketRoute      = "/api/v1/bank/basket"
	bankBasketBuildRoute = bankBasketRoute + "/build"
	tutorBasketEntries   = "SELECT count(id) FROM bank_basket_entries WHERE tutor_id = $1::uuid"
	tutorTemplates       = "SELECT count(id) FROM templates WHERE tutor_id = $1::uuid"
)

type bankBasketTaskBody struct {
	Bank  string  `json:"bank"`
	ID    string  `json:"id"`
	Title *string `json:"title"`
}

type bankBasketEntryBody struct {
	ID   string             `json:"id"`
	Task bankBasketTaskBody `json:"task"`
}

type bankBasketBody struct {
	Entries []bankBasketEntryBody `json:"entries"`
	Dropped int                   `json:"dropped"`
}

type bankBuildBody struct {
	templateBody
	Dropped int `json:"dropped"`
}

type bankDrawRowJSON struct {
	TopicID   *string `json:"topic_id,omitempty"`
	ExamID    *string `json:"exam_id,omitempty"`
	SubjectID *string `json:"subject_id,omitempty"`
	Line      *int32  `json:"line,omitempty"`
	Count     int     `json:"count"`
}

type bankBuildJSON struct {
	Mode      string            `json:"mode"`
	EntryIDs  []string          `json:"entry_ids,omitempty"`
	Rows      []bankDrawRowJSON `json:"rows,omitempty"`
	ExamID    *string           `json:"exam_id,omitempty"`
	SubjectID *string           `json:"subject_id,omitempty"`
}

func basketAdditionJSON(pick bankPickJSON) string {
	return `{"bank":"` + pick.Bank + `","task_id":"` + pick.TaskID + `"}`
}

func encodedJSON[Value any](t *testing.T, value Value) string {
	t.Helper()
	encoded, err := json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}
	return string(encoded)
}

func basketBuildJSON(t *testing.T, entries ...string) string {
	t.Helper()
	if entries == nil {
		entries = []string{}
	}
	return `{"mode":"basket","entry_ids":` + encodedJSON(t, entries) + `}`
}

func topicRow(topic string, count int) bankDrawRowJSON {
	return bankDrawRowJSON{TopicID: text(topic), Count: count}
}

func drawJSON(t *testing.T, rows ...bankDrawRowJSON) string {
	t.Helper()
	return encodedJSON(t, bankBuildJSON{Mode: string(domain.BankBuildDraw), Rows: rows})
}

func (h *authHarness) basketAddAnswer(t *testing.T, token string, pick bankPickJSON) response {
	t.Helper()
	return h.libraryCall(t, token, http.MethodPost, bankBasketRoute, basketAdditionJSON(pick))
}

func (h *authHarness) basketAdded(t *testing.T, token string, pick bankPickJSON) bankBasketEntryBody {
	t.Helper()
	answer := h.basketAddAnswer(t, token, pick)
	h.mustAnswer(t, answer, http.StatusCreated)
	return decodeLibrary[bankBasketEntryBody](t, answer)
}

func (h *authHarness) basketOf(t *testing.T, token string) bankBasketBody {
	t.Helper()
	answer := h.libraryCall(t, token, http.MethodGet, bankBasketRoute, "")
	h.mustAnswer(t, answer, http.StatusOK)
	return decodeLibrary[bankBasketBody](t, answer)
}

func (h *authHarness) reorderBasketAnswer(t *testing.T, token string, entries ...string) response {
	t.Helper()
	return h.libraryCall(t, token, http.MethodPatch, bankBasketRoute, `{"entry_ids":`+encodedJSON(t, entries)+`}`)
}

func (h *authHarness) buildAnswer(t *testing.T, token string, key string, body string) response {
	t.Helper()
	headers := jsonCall(token)
	if key != "" {
		headers["Idempotency-Key"] = key
	}
	return h.send(t, http.MethodPost, bankBasketBuildRoute, body, headers)
}

func (h *authHarness) built(t *testing.T, token string, body string) bankBuildBody {
	t.Helper()
	answer := h.buildAnswer(t, token, "", body)
	h.mustAnswer(t, answer, http.StatusCreated)
	return decodeLibrary[bankBuildBody](t, answer)
}

func (h *authHarness) textTask(t *testing.T, n byte, place bankPlaceJSON, state domain.SharedTaskState, body string) string {
	t.Helper()
	h.createSharedTask(t, sharedTaskFixture{id: sharedTaskID(n), order: int64(n), state: state, place: place,
		blocks: []templateBlockJSON{instructionBlock(blockID(n, 1), body)}})
	return sharedTaskID(n)
}

func entryIDsOf(basket bankBasketBody) []string {
	ids := make([]string, 0, len(basket.Entries))
	for _, entry := range basket.Entries {
		ids = append(ids, entry.ID)
	}
	return ids
}

func blockTexts(template templateBody) []string {
	texts := make([]string, 0, len(template.Blocks))
	for _, block := range template.Blocks {
		if block.Text != nil {
			texts = append(texts, *block.Text)
		}
	}
	return texts
}

func anotherTutorsBasketEntry(t *testing.T, h *authHarness) (response, response) {
	t.Helper()
	h.seedBankTaxonomy(t)
	owner, ownerToken, intruder := libraryOwners(t, h)
	shared := h.listedSharedTask(t, 53, 1, bankPlainPlace, sharedChoiceBlock(53))
	entry := h.basketAdded(t, ownerToken, sharedPick(shared))
	outOfScope := h.libraryCall(t, intruder, http.MethodDelete, bankBasketRoute+"/"+entry.ID, "")
	random := h.libraryCall(t, intruder, http.MethodDelete, bankBasketRoute+"/"+randomCardID, "")
	if h.countRows(t, tutorBasketEntries, owner.String()) != 1 {
		t.Fatal("another tutor deleted the owner's basket entry")
	}
	return outOfScope, random
}

func anotherTutorsBasketTask(t *testing.T, h *authHarness) (response, response) {
	t.Helper()
	h.seedBankTaxonomy(t)
	_, ownerToken, intruder := libraryOwners(t, h)
	task := h.createBankTask(t, ownerToken, "Task", nil, bankPlainPlace, instructionBlock(blockID(54, 1), "Read"))
	outOfScope := h.basketAddAnswer(t, intruder, ownPick(task.ID))
	random := h.basketAddAnswer(t, intruder, ownPick(randomCardID))
	return outOfScope, random
}
