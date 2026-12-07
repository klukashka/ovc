package api_test

import (
	"encoding/json"
	"net/http"
	"testing"

	"ovc/backend/internal/domain"
)

const (
	bankTemplatesRoute = "/api/v1/bank/templates"
	fixtureSourceName  = "Fixture source"
)

type bankPickJSON struct {
	Bank   string `json:"bank"`
	TaskID string `json:"task_id"`
}

type bankPicksJSON struct {
	Version int64          `json:"version"`
	Picks   []bankPickJSON `json:"picks"`
}

type blockToBankJSON struct {
	Title     string  `json:"title"`
	FolderID  *string `json:"folder_id"`
	SubjectID string  `json:"subject_id"`
	SectionID string  `json:"section_id"`
	TopicID   string  `json:"topic_id"`
	ExamID    *string `json:"exam_id,omitempty"`
	Part      *int32  `json:"part,omitempty"`
	Line      *int32  `json:"line,omitempty"`
}

type bankWarningBody struct {
	BlockIDs []string `json:"block_ids"`
}

func sharedPick(id string) bankPickJSON {
	return bankPickJSON{Bank: string(domain.BankShared), TaskID: id}
}

func ownPick(id string) bankPickJSON {
	return bankPickJSON{Bank: string(domain.BankOwn), TaskID: id}
}

func picksJSON(t *testing.T, version int64, picks ...bankPickJSON) string {
	t.Helper()
	if picks == nil {
		picks = []bankPickJSON{}
	}
	encoded, err := json.Marshal(bankPicksJSON{Version: version, Picks: picks})
	if err != nil {
		t.Fatal(err)
	}
	return string(encoded)
}

func blockToBankJSONOf(t *testing.T, title string, folder *string, place bankPlaceJSON) string {
	t.Helper()
	encoded, err := json.Marshal(blockToBankJSON{
		Title: title, FolderID: folder, SubjectID: place.Subject, SectionID: place.Section, TopicID: place.Topic, ExamID: place.Exam,
		Part: place.Part, Line: place.Line,
	})
	if err != nil {
		t.Fatal(err)
	}
	return string(encoded)
}

func (h *authHarness) pickAnswer(t *testing.T, token string, template string, body string) response {
	t.Helper()
	return h.libraryCall(t, token, http.MethodPost, bankTemplatesRoute+"/"+template+"/bank-picks", body)
}

func (h *authHarness) picked(t *testing.T, token string, template string, version int64, picks ...bankPickJSON) templateBody {
	t.Helper()
	answer := h.pickAnswer(t, token, template, picksJSON(t, version, picks...))
	h.mustAnswer(t, answer, http.StatusOK)
	return decodeLibrary[templateBody](t, answer)
}

func (h *authHarness) copySharedAnswer(t *testing.T, token string, shared string, folder *string) response {
	t.Helper()
	return h.libraryCall(t, token, http.MethodPost, bankSharedTasksRoute+"/"+shared+"/copy", `{"folder_id":`+optionalJSON(folder)+`}`)
}

func (h *authHarness) copiedShared(t *testing.T, token string, shared string) bankTaskBody {
	t.Helper()
	answer := h.copySharedAnswer(t, token, shared, nil)
	h.mustAnswer(t, answer, http.StatusCreated)
	return decodeLibrary[bankTaskBody](t, answer)
}

func (h *authHarness) saveToBankAnswer(t *testing.T, token string, template string, block string, body string) response {
	t.Helper()
	return h.libraryCall(t, token, http.MethodPost, bankTemplatesRoute+"/"+template+"/blocks/"+block+"/save-to-bank", body)
}

func (h *authHarness) bankWarningOf(t *testing.T, token string, template string) []string {
	t.Helper()
	answer := h.libraryCall(t, token, http.MethodGet, bankTemplatesRoute+"/"+template+"/bank-warning", "")
	h.mustAnswer(t, answer, http.StatusOK)
	return decodeLibrary[bankWarningBody](t, answer).BlockIDs
}

func (h *authHarness) itemCount(t *testing.T, query string, kind string, item string) int64 {
	t.Helper()
	var count int64
	if err := h.database.Pool.QueryRow(t.Context(), query, kind, item).Scan(&count); err != nil {
		t.Fatal(err)
	}
	return count
}

func (h *authHarness) liveLinks(t *testing.T, kind string, item string) int64 {
	t.Helper()
	return h.itemCount(t, "SELECT count(block_id) FROM bank_source_links WHERE item_kind = $1 AND item_id = $2::uuid AND removed_at IS NULL", kind, item)
}

func (h *authHarness) removedLinks(t *testing.T, kind string, item string) int64 {
	t.Helper()
	return h.itemCount(t, "SELECT count(block_id) FROM bank_source_links WHERE item_kind = $1 AND item_id = $2::uuid AND removed_at IS NOT NULL", kind, item)
}

func (h *authHarness) copyKeys(t *testing.T, kind string, item string) int64 {
	t.Helper()
	return h.itemCount(t, "SELECT count(block_id) FROM bank_copy_keys WHERE item_kind = $1 AND item_id = $2::uuid", kind, item)
}

func (h *authHarness) takeDownShared(t *testing.T, id string, kind domain.SharedTaskTakedownKind) {
	t.Helper()
	h.exec2(t, "UPDATE shared_tasks SET state = 'taken_down', taken_down_kind = $2, taken_down_at = published_at WHERE id = $1::uuid", id, string(kind))
}

func blocksOfBody(template templateBody) []templateBlockJSON {
	blocks := make([]templateBlockJSON, 0, len(template.Blocks))
	for _, block := range template.Blocks {
		blocks = append(blocks, block.templateBlockJSON)
	}
	return blocks
}

func sharedCopyBody(*testing.T) string {
	return `{"folder_id":null}`
}

func bankPicksBody(t *testing.T) string {
	t.Helper()
	return picksJSON(t, 1, sharedPick(randomCardID))
}

func blockToBankBody(t *testing.T) string {
	t.Helper()
	return blockToBankJSONOf(t, "Saved", nil, bankPlainPlace)
}

func anotherTutorsBankTemplate(method string, suffix string, bodyOf func(*testing.T) string) denialCase {
	return func(t *testing.T, h *authHarness) (response, response) {
		t.Helper()
		h.seedBankTaxonomy(t)
		owner, ownerToken, intruder := libraryOwners(t, h)
		template := h.createTemplate(t, ownerToken, "Quiz", nil, instructionBlock(blockID(52, 1), "Read"))
		deleted := h.createTemplate(t, ownerToken, "Deleted", nil, instructionBlock(blockID(52, 1), "Read"))
		h.mustAnswer(t, h.deleteTemplate(t, ownerToken, deleted.ID), http.StatusNoContent)
		body := bodyOf(t)
		outOfScope := h.libraryCall(t, intruder, method, bankTemplatesRoute+"/"+template.ID+suffix, body)
		random := h.libraryCall(t, intruder, method, bankTemplatesRoute+"/"+randomCardID+suffix, body)
		deletedAnswer := h.libraryCall(t, ownerToken, method, bankTemplatesRoute+"/"+deleted.ID+suffix, body)
		ownRandom := h.libraryCall(t, ownerToken, method, bankTemplatesRoute+"/"+randomCardID+suffix, body)
		if deletedAnswer.status != http.StatusNotFound || refusal(t, deletedAnswer) != refusal(t, ownRandom) {
			t.Fatalf("a deleted template answered %s", describe(deletedAnswer))
		}
		if h.countRows(t, "SELECT count(id) FROM templates WHERE tutor_id = $1::uuid AND deleted_at IS NULL AND version = 1", owner.String()) != 1 ||
			h.countRows(t, "SELECT count(id) FROM bank_tasks WHERE tutor_id = $1::uuid", owner.String()) != 0 {
			t.Fatal("another tutor changed a template or created a bank task")
		}
		return outOfScope, random
	}
}
