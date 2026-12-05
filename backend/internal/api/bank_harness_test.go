package api_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"
)

const (
	bankNodesRoute    = "/api/v1/bank/nodes"
	bankOwnTasksRoute = "/api/v1/bank/own/tasks"
)

type bankNodeNameBody struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type bankTaskBody struct {
	Bank          string                `json:"bank"`
	ID            string                `json:"id"`
	Title         string                `json:"title"`
	FolderID      *string               `json:"folder_id"`
	Version       int64                 `json:"version"`
	Subject       bankNodeNameBody      `json:"subject"`
	Exam          *bankNodeNameBody     `json:"exam"`
	Section       bankNodeNameBody      `json:"section"`
	Topic         bankNodeNameBody      `json:"topic"`
	Part          *int32                `json:"part"`
	Line          *int32                `json:"line"`
	Blocks        []templateBlockBody   `json:"blocks"`
	SourceNames   []string              `json:"source_names"`
	Ready         bool                  `json:"ready"`
	Problems      []templateProblemBody `json:"problems"`
	QuestionCount int32                 `json:"question_count"`
	MaxPoints     int32                 `json:"max_points"`
}

type bankNodeBody struct {
	ID       string  `json:"id"`
	Kind     string  `json:"kind"`
	ParentID *string `json:"parent_id"`
	ExamID   *string `json:"exam_id"`
	Name     string  `json:"name"`
	Retired  bool    `json:"retired"`
}

type bankNodeListBody struct {
	Nodes []bankNodeBody `json:"nodes"`
}

type bankPlaceJSON struct {
	Subject string
	Section string
	Topic   string
	Exam    *string
	Part    *int32
	Line    *int32
}

type bankTaskJSON struct {
	Title     string              `json:"title"`
	FolderID  *string             `json:"folder_id"`
	SubjectID string              `json:"subject_id"`
	SectionID string              `json:"section_id"`
	TopicID   string              `json:"topic_id"`
	ExamID    *string             `json:"exam_id,omitempty"`
	Part      *int32              `json:"part,omitempty"`
	Line      *int32              `json:"line,omitempty"`
	Blocks    []templateBlockJSON `json:"blocks"`
	Version   *int64              `json:"version,omitempty"`
	SaveID    *string             `json:"save_id,omitempty"`
}

func bankNodeID(n byte) string {
	return fmt.Sprintf("%08x-2222-4222-a222-%012x", uint32(n), uint64(n))
}

var (
	bankSubject       = bankNodeID(1)
	bankExam          = bankNodeID(2)
	bankSection       = bankNodeID(3)
	bankTopic         = bankNodeID(4)
	bankExamSection   = bankNodeID(5)
	bankExamTopic     = bankNodeID(6)
	bankSpareTopic    = bankNodeID(7)
	bankOtherSubject  = bankNodeID(8)
	bankOtherSection  = bankNodeID(9)
	bankOtherTopic    = bankNodeID(10)
	bankOtherExam     = bankNodeID(11)
	bankPlainPlace    = bankPlaceJSON{Subject: bankSubject, Section: bankSection, Topic: bankTopic}
	bankExamLinePlace = bankPlaceJSON{Subject: bankSubject, Section: bankSection, Topic: bankTopic, Exam: text(bankExam), Part: points(1), Line: points(5)}
)

const seedBankNodes = `INSERT INTO bank_nodes (id, kind, parent_id, exam_id, slug, name_ru, name_en, position, updated_at) VALUES
    ($1::uuid, 'subject', NULL, NULL, 'maths', 'Математика', 'Maths', 0, now()),
    ($2::uuid, 'exam', NULL, NULL, 'final-exam', 'Итоговый экзамен', 'Final exam', 0, now()),
    ($3::uuid, 'section', $1::uuid, NULL, 'algebra', 'Алгебра', 'Algebra', 0, now()),
    ($4::uuid, 'topic', $3::uuid, NULL, 'equations', 'Уравнения', 'Equations', 0, now()),
    ($5::uuid, 'section', $1::uuid, $2::uuid, 'exam-practice', 'Практика экзамена', 'Exam practice', 1, now()),
    ($6::uuid, 'topic', $5::uuid, NULL, 'long-answers', 'Развёрнутые ответы', 'Long answers', 0, now()),
    ($7::uuid, 'topic', $3::uuid, NULL, 'inequalities', 'Неравенства', 'Inequalities', 1, now()),
    ($8::uuid, 'subject', NULL, NULL, 'physics', 'Физика', 'Physics', 1, now()),
    ($9::uuid, 'section', $8::uuid, NULL, 'mechanics', 'Механика', 'Mechanics', 0, now()),
    ($10::uuid, 'topic', $9::uuid, NULL, 'motion', 'Движение', 'Motion', 0, now()),
    ($11::uuid, 'exam', NULL, NULL, 'olympiad', 'Олимпиада', 'Olympiad', 1, now())`

func (h *authHarness) seedBankTaxonomy(t *testing.T) {
	t.Helper()
	if _, err := h.database.Pool.Exec(t.Context(), seedBankNodes, bankSubject, bankExam, bankSection, bankTopic, bankExamSection, bankExamTopic,
		bankSpareTopic, bankOtherSubject, bankOtherSection, bankOtherTopic, bankOtherExam); err != nil {
		t.Fatal(err)
	}
}

func (h *authHarness) retireBankNode(t *testing.T, id string) {
	t.Helper()
	h.exec(t, "UPDATE bank_nodes SET retired_at = now() WHERE id = $1::uuid", id)
}

func encodedBankTask(t *testing.T, body bankTaskJSON) string {
	t.Helper()
	if body.Blocks == nil {
		body.Blocks = []templateBlockJSON{}
	}
	encoded, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	return string(encoded)
}

func newBankTaskJSON(t *testing.T, title string, folder *string, place bankPlaceJSON, blocks ...templateBlockJSON) string {
	t.Helper()
	return encodedBankTask(t, bankTaskJSON{
		Title: title, FolderID: folder, SubjectID: place.Subject, SectionID: place.Section, TopicID: place.Topic, ExamID: place.Exam,
		Part: place.Part, Line: place.Line, Blocks: blocks,
	})
}

func saveBankTaskJSON(t *testing.T, title string, folder *string, place bankPlaceJSON, version int64, save string, blocks ...templateBlockJSON) string {
	t.Helper()
	return encodedBankTask(t, bankTaskJSON{
		Title: title, FolderID: folder, SubjectID: place.Subject, SectionID: place.Section, TopicID: place.Topic, ExamID: place.Exam,
		Part: place.Part, Line: place.Line, Blocks: blocks, Version: &version, SaveID: &save,
	})
}

func (h *authHarness) createBankTaskAnswer(t *testing.T, token string, key string, body string) response {
	t.Helper()
	headers := jsonCall(token)
	if key != "" {
		headers["Idempotency-Key"] = key
	}
	return h.send(t, http.MethodPost, bankOwnTasksRoute, body, headers)
}

func (h *authHarness) createBankTask(t *testing.T, token string, title string, folder *string, place bankPlaceJSON, blocks ...templateBlockJSON) bankTaskBody {
	t.Helper()
	answer := h.createBankTaskAnswer(t, token, "", newBankTaskJSON(t, title, folder, place, blocks...))
	h.mustAnswer(t, answer, http.StatusCreated)
	return decodeLibrary[bankTaskBody](t, answer)
}

func (h *authHarness) bankTaskAnswer(t *testing.T, token string, id string) response {
	t.Helper()
	return h.libraryCall(t, token, http.MethodGet, bankOwnTasksRoute+"/"+id, "")
}

func (h *authHarness) saveBankTaskAnswer(t *testing.T, token string, id string, body string) response {
	t.Helper()
	return h.libraryCall(t, token, http.MethodPut, bankOwnTasksRoute+"/"+id, body)
}

func (h *authHarness) moveBankTask(t *testing.T, token string, id string, folder *string, version int64) response {
	t.Helper()
	return h.libraryCall(t, token, http.MethodPatch, bankOwnTasksRoute+"/"+id, `{"folder_id":`+optionalJSON(folder)+`,"version":`+fmt.Sprint(version)+`}`)
}

func (h *authHarness) duplicateBankTask(t *testing.T, token string, id string, title string, folder *string) response {
	t.Helper()
	return h.libraryCall(t, token, http.MethodPost, bankOwnTasksRoute+"/"+id+"/duplicate", `{"title":`+jsonText(title)+`,"folder_id":`+optionalJSON(folder)+`}`)
}

func (h *authHarness) deleteBankTask(t *testing.T, token string, id string) response {
	t.Helper()
	return h.libraryCall(t, token, http.MethodDelete, bankOwnTasksRoute+"/"+id, "")
}

func (h *authHarness) bankTaskReferences(t *testing.T, task string) int64 {
	t.Helper()
	return h.countRows(t, "SELECT count(attachment_id) FROM attachment_references WHERE ref_kind = 'bank_task' AND ref_id = $1::uuid", task)
}

func noBankBody(*testing.T) string {
	return ""
}

func bankSaveBody(t *testing.T) string {
	t.Helper()
	return saveBankTaskJSON(t, "Taken over", nil, bankPlainPlace, 1, saveA, instructionBlock(blockID(51, 1), "Taken"))
}

func bankMoveBody(*testing.T) string {
	return `{"folder_id":null,"version":1}`
}

func bankDuplicateBody(*testing.T) string {
	return `{"title":"Copy","folder_id":null}`
}

func anotherTutorsBankTask(method string, suffix string, bodyOf func(*testing.T) string) denialCase {
	return func(t *testing.T, h *authHarness) (response, response) {
		t.Helper()
		h.seedBankTaxonomy(t)
		owner, ownerToken, intruder := libraryOwners(t, h)
		task := h.createBankTask(t, ownerToken, "Task", nil, bankPlainPlace, instructionBlock(blockID(51, 1), "Read"))
		deleted := h.createBankTask(t, ownerToken, "Deleted", nil, bankPlainPlace, instructionBlock(blockID(51, 2), "Read"))
		h.mustAnswer(t, h.deleteBankTask(t, ownerToken, deleted.ID), http.StatusNoContent)
		body := bodyOf(t)
		outOfScope := h.libraryCall(t, intruder, method, bankOwnTasksRoute+"/"+task.ID+suffix, body)
		random := h.libraryCall(t, intruder, method, bankOwnTasksRoute+"/"+randomCardID+suffix, body)
		if method != http.MethodDelete {
			deletedAnswer := h.libraryCall(t, ownerToken, method, bankOwnTasksRoute+"/"+deleted.ID+suffix, body)
			ownRandom := h.libraryCall(t, ownerToken, method, bankOwnTasksRoute+"/"+randomCardID+suffix, body)
			if deletedAnswer.status != http.StatusNotFound || refusal(t, deletedAnswer) != refusal(t, ownRandom) {
				t.Fatalf("a deleted bank task answered %s", describe(deletedAnswer))
			}
		}
		if h.countRows(t, "SELECT count(id) FROM bank_tasks WHERE tutor_id = $1::uuid AND deleted_at IS NULL AND version = 1", owner.String()) != 1 {
			t.Fatal("another tutor changed a bank task")
		}
		return outOfScope, random
	}
}
