package api_test

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"testing"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

const (
	bankNodesRoute          = "/api/v1/bank/nodes"
	bankOwnTasksRoute       = "/api/v1/bank/own/tasks"
	bankSharedSearchRoute   = "/api/v1/bank/shared/search"
	bankOwnSearchRoute      = "/api/v1/bank/own/search"
	bankSharedTasksRoute    = "/api/v1/bank/shared/tasks"
	bankExamStructuresRoute = "/api/v1/bank/exam-structures"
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

type bankFolderWrite func(t *testing.T, h *authHarness, token string, task string, folder *string, save string) response

func savedIntoFolder(t *testing.T, h *authHarness, token string, task string, folder *string, save string) response {
	t.Helper()
	return h.saveBankTaskAnswer(t, token, task, saveBankTaskJSON(t, "Filed", folder, bankPlainPlace, 1, save, instructionBlock(blockID(55, 1), "Read")))
}

func movedIntoFolder(t *testing.T, h *authHarness, token string, task string, folder *string, _ string) response {
	t.Helper()
	return h.moveBankTask(t, token, task, folder, 1)
}

func duplicatedIntoFolder(t *testing.T, h *authHarness, token string, task string, folder *string, _ string) response {
	t.Helper()
	return h.duplicateBankTask(t, token, task, "Copy", folder)
}

func anotherTutorsBankFolder(write bankFolderWrite) denialCase {
	return func(t *testing.T, h *authHarness) (response, response) {
		t.Helper()
		h.seedBankTaxonomy(t)
		_, ownerToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
		intruder, intruderToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 2, "another-tutor@example.org")
		folder := h.createFolder(t, ownerToken, "Unit 1", nil)
		task := h.createBankTask(t, intruderToken, "Mine", nil, bankPlainPlace, instructionBlock(blockID(55, 1), "Read"))
		randomFolder := randomCardID
		outOfScope := write(t, h, intruderToken, task.ID, &folder.ID, saveA)
		random := write(t, h, intruderToken, task.ID, &randomFolder, saveB)
		if h.countRows(t, "SELECT count(id) FROM bank_tasks WHERE tutor_id = $1::uuid AND folder_id IS NULL AND version = 1", intruder.String()) != 1 ||
			h.countRows(t, "SELECT count(id) FROM bank_tasks WHERE folder_id = $1::uuid", folder.ID) != 0 {
			t.Fatal("a bank task was filed in another tutor's folder")
		}
		return outOfScope, random
	}
}

type bankStudentFileBody struct {
	Filename  string `json:"filename"`
	MediaType string `json:"media_type"`
	Width     *int32 `json:"width"`
	URL       string `json:"url"`
}

type bankStudentOptionBody struct {
	ID   string `json:"id"`
	Text string `json:"text"`
}

type bankStudentBlockBody struct {
	ID      string                   `json:"id"`
	Type    string                   `json:"type"`
	Text    *string                  `json:"text"`
	Prompt  *string                  `json:"prompt"`
	Options *[]bankStudentOptionBody `json:"options"`
	Images  *[]bankStudentFileBody   `json:"images"`
}

type bankSharedTaskBody struct {
	Bank       string                 `json:"bank"`
	ID         string                 `json:"id"`
	SourceName string                 `json:"source_name"`
	Subject    bankNodeNameBody       `json:"subject"`
	Exam       *bankNodeNameBody      `json:"exam"`
	Section    bankNodeNameBody       `json:"section"`
	Topic      bankNodeNameBody       `json:"topic"`
	Part       *int32                 `json:"part"`
	Line       *int32                 `json:"line"`
	Blocks     []bankStudentBlockBody `json:"blocks"`
}

type bankSharedPageBody struct {
	Items      []bankSharedTaskBody `json:"items"`
	NextCursor *string              `json:"next_cursor"`
	Total      int64                `json:"total"`
}

type bankOwnPageBody struct {
	Items      []bankTaskBody `json:"items"`
	NextCursor *string        `json:"next_cursor"`
	Total      int64          `json:"total"`
}

type bankSearchJSON struct {
	Collection *string `json:"collection,omitempty"`
	First      *string `json:"first,omitempty"`
	SubjectID  *string `json:"subject_id,omitempty"`
	ExamID     *string `json:"exam_id,omitempty"`
	SectionID  *string `json:"section_id,omitempty"`
	TopicID    *string `json:"topic_id,omitempty"`
	Part       *int32  `json:"part,omitempty"`
	Line       *int32  `json:"line,omitempty"`
	BlockType  *string `json:"block_type,omitempty"`
	Q          *string `json:"q,omitempty"`
	Cursor     *string `json:"cursor,omitempty"`
	FolderID   *string `json:"folder_id,omitempty"`
}

type bankCheckJSON struct {
	BlockID   string    `json:"block_id"`
	OptionIDs *[]string `json:"option_ids,omitempty"`
	Text      *string   `json:"text,omitempty"`
}

type bankCheckResultBody struct {
	BlockID string `json:"block_id"`
	Result  string `json:"result"`
}

type bankSolutionOptionBody struct {
	ID      string `json:"id"`
	Correct bool   `json:"correct"`
}

type bankSolutionBlockBody struct {
	BlockID         string                    `json:"block_id"`
	Options         *[]bankSolutionOptionBody `json:"options"`
	AcceptedAnswers *[]string                 `json:"accepted_answers"`
	Value           *string                   `json:"value"`
	Tolerance       *string                   `json:"tolerance"`
	Scoring         *string                   `json:"scoring"`
	Explanation     *string                   `json:"explanation"`
}

type bankSolutionBody struct {
	Blocks []bankSolutionBlockBody `json:"blocks"`
}

type bankStructureLineBody struct {
	Part      int32              `json:"part"`
	Line      int32              `json:"line"`
	Topics    []bankNodeNameBody `json:"topics"`
	Count     int32              `json:"count"`
	Available int32              `json:"available"`
}

type bankExamStructureBody struct {
	Lines []bankStructureLineBody `json:"lines"`
}

type sharedTaskFixture struct {
	sourceKey string
	id        string
	order     int64
	state     domain.SharedTaskState
	place     bankPlaceJSON
	source    string
	blocks    []templateBlockJSON
}

func sharedTaskID(n byte) string {
	return fmt.Sprintf("%08x-3333-4333-b333-%012x", uint32(n), uint64(n))
}

func bankImportPictureID(n byte) string {
	return fmt.Sprintf("%08x-4444-4444-8444-%012x", uint32(n), uint64(n))
}

func parsedBankID[ID ~[16]byte](t *testing.T, text string) ID {
	t.Helper()
	id, valid := domain.ParseUUID[ID](text)
	if !valid {
		t.Fatalf("%q is not an identifier", text)
	}
	return id
}

func sharedStateChange(id domain.SharedTaskID, state domain.SharedTaskState, now time.Time) repositories.SharedTaskStateChange {
	change := repositories.SharedTaskStateChange{ID: id, State: state, Now: now}
	switch state {
	case domain.SharedTaskListed:
		change.PublishedAt = &now
	case domain.SharedTaskTakenDown:
		kind := domain.SharedTaskTakedownOrdinary
		change.Takedown, change.PublishedAt, change.TakenDownAt = &kind, &now, &now
	case domain.SharedTaskUnlisted:
	}
	return change
}

func (h *authHarness) createSharedTask(t *testing.T, fixture sharedTaskFixture) {
	t.Helper()
	blocks, err := json.Marshal(fixture.blocks)
	if err != nil {
		t.Fatal(err)
	}
	place := domain.BankPlace{
		Subject: parsedBankID[domain.BankNodeID](t, fixture.place.Subject), Section: parsedBankID[domain.BankNodeID](t, fixture.place.Section),
		Topic: parsedBankID[domain.BankNodeID](t, fixture.place.Topic), Part: fixture.place.Part, Line: fixture.place.Line,
	}
	if fixture.place.Exam != nil {
		exam := parsedBankID[domain.BankNodeID](t, *fixture.place.Exam)
		place.Exam = &exam
	}
	sourceKey := fixture.sourceKey
	if sourceKey == "" {
		sourceKey = "fixture:" + fixture.id
	}
	source := fixture.source
	if source == "" {
		source = "Fixture source"
	}
	change := sharedStateChange(parsedBankID[domain.SharedTaskID](t, fixture.id), fixture.state, h.now(t))
	if err := h.store.Repositories().Bank.CreateSharedTask(t.Context(), repositories.NewSharedTask{
		ID: change.ID, SourceKey: sourceKey, SourceName: source, Place: place, Blocks: blocks, SourceOrder: fixture.order,
		State: change.State, Takedown: change.Takedown, PublishedAt: change.PublishedAt, TakenDownAt: change.TakenDownAt, Now: change.Now,
	}); err != nil {
		t.Fatal(err)
	}
}

func (h *authHarness) setSharedTaskState(t *testing.T, id string, state domain.SharedTaskState) {
	t.Helper()
	changed, err := h.store.Repositories().Bank.SetSharedTaskState(t.Context(), sharedStateChange(parsedBankID[domain.SharedTaskID](t, id), state, h.now(t)))
	if err != nil || !changed {
		t.Fatalf("the shared task %s did not become %s: %v", id, state, err)
	}
}

func (h *authHarness) bindBankImportPicture(t *testing.T, task string, picture string, filename string) {
	t.Helper()
	content := pngBytes(t, 2, 2)
	digest := sha256.Sum256(content)
	key := "bank/" + picture
	if err := h.objects.Put(t.Context(), key, content, "image/png"); err != nil {
		t.Fatal(err)
	}
	repos := h.store.Repositories()
	now := h.now(t)
	if err := repos.Bank.CreateBankImportPicture(t.Context(), repositories.NewBankImportPicture{
		ID: parsedBankID[domain.AttachmentID](t, picture), StorageKey: key, Filename: filename, MediaType: "image/png", SizeBytes: int64(len(content)),
		SHA256: digest[:], Width: 2, Height: 2, Now: now,
	}); err != nil {
		t.Fatal(err)
	}
	if err := repos.Bank.AddSharedTaskReference(t.Context(), parsedBankID[domain.SharedTaskID](t, task), parsedBankID[domain.AttachmentID](t, picture), now); err != nil {
		t.Fatal(err)
	}
}

func encodedBankSearch(t *testing.T, body bankSearchJSON) string {
	t.Helper()
	encoded, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	return string(encoded)
}

func (h *authHarness) searchBank(t *testing.T, token string, route string, body bankSearchJSON) response {
	t.Helper()
	return h.libraryCall(t, token, http.MethodPost, route, encodedBankSearch(t, body))
}

func (h *authHarness) sharedBankTaskAnswer(t *testing.T, token string, id string) response {
	t.Helper()
	return h.libraryCall(t, token, http.MethodGet, bankSharedTasksRoute+"/"+id, "")
}

func encodedBankCheck(t *testing.T, body bankCheckJSON) string {
	t.Helper()
	encoded, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	return string(encoded)
}

func (h *authHarness) checkSharedBankTask(t *testing.T, token string, id string, body bankCheckJSON) response {
	t.Helper()
	return h.libraryCall(t, token, http.MethodPost, bankSharedTasksRoute+"/"+id+"/check", encodedBankCheck(t, body))
}

func (h *authHarness) sharedBankSolution(t *testing.T, token string, id string) response {
	t.Helper()
	return h.libraryCall(t, token, http.MethodGet, bankSharedTasksRoute+"/"+id+"/solution", "")
}

func sharedCheckBody(*testing.T) string {
	return `{"block_id":"` + blockID(60, 1) + `","option_ids":[]}`
}

func anUnlistedSharedTask(method string, suffix string, bodyOf func(*testing.T) string) denialCase {
	return func(t *testing.T, h *authHarness) (response, response) {
		t.Helper()
		h.seedBankTaxonomy(t)
		_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
		h.createSharedTask(t, sharedTaskFixture{
			id: sharedTaskID(60), order: 1, state: domain.SharedTaskUnlisted, place: bankPlainPlace,
			blocks: []templateBlockJSON{singleChoiceBlock(blockID(60, 1), "Capital?", optionID(60, 1), optionID(60, 2))},
		})
		body := bodyOf(t)
		outOfScope := h.libraryCall(t, token, method, bankSharedTasksRoute+"/"+sharedTaskID(60)+suffix, body)
		random := h.libraryCall(t, token, method, bankSharedTasksRoute+"/"+randomCardID+suffix, body)
		return outOfScope, random
	}
}
