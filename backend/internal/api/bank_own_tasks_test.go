package api_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/domain"
)

const unconfirmedBankEmail = "unconfirmed-bank@example.org"

func elevenBlocks() []templateBlockJSON {
	blocks := make([]templateBlockJSON, 0, domain.BankTaskMaxBlocks+1)
	for index := range domain.BankTaskMaxBlocks + 1 {
		blocks = append(blocks, instructionBlock(blockID(40, byte(index+1)), "Read"))
	}
	return blocks
}

func TestOwnBankTaskRefusesBadBlockCountsAndPlaces(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	h.retireBankNode(t, bankSpareTopic)
	read := instructionBlock(blockID(41, 1), "Read")
	fields := map[string]struct {
		body  string
		path  string
		field string
	}{
		"no blocks":     {newBankTaskJSON(t, "Task", nil, bankPlainPlace), "body.blocks", "required"},
		"eleven blocks": {newBankTaskJSON(t, "Task", nil, bankPlainPlace, elevenBlocks()...), "body.blocks", "too_many"},
		"a section of another subject": {newBankTaskJSON(t, "Task", nil,
			bankPlaceJSON{Subject: bankSubject, Section: bankOtherSection, Topic: bankOtherTopic}, read), "body.section_id", "invalid"},
		"a topic of another section": {newBankTaskJSON(t, "Task", nil,
			bankPlaceJSON{Subject: bankSubject, Section: bankSection, Topic: bankExamTopic}, read), "body.topic_id", "invalid"},
		"an exam section without its exam": {newBankTaskJSON(t, "Task", nil,
			bankPlaceJSON{Subject: bankSubject, Section: bankExamSection, Topic: bankExamTopic}, read), "body.section_id", "invalid"},
		"a subject as the exam": {newBankTaskJSON(t, "Task", nil,
			bankPlaceJSON{Subject: bankSubject, Section: bankSection, Topic: bankTopic, Exam: text(bankOtherSubject)}, read), "body.exam_id", "invalid"},
		"an exam section with another exam": {newBankTaskJSON(t, "Task", nil,
			bankPlaceJSON{Subject: bankSubject, Section: bankExamSection, Topic: bankExamTopic, Exam: text(bankOtherExam)}, read), "body.section_id", "invalid"},
		"a part without an exam": {newBankTaskJSON(t, "Task", nil,
			bankPlaceJSON{Subject: bankSubject, Section: bankSection, Topic: bankTopic, Part: points(1)}, read), "body.part", "invalid"},
		"a line past the last": {newBankTaskJSON(t, "Task", nil,
			bankPlaceJSON{Subject: bankSubject, Section: bankSection, Topic: bankTopic, Exam: text(bankExam), Line: points(41)}, read), "body.line", "invalid"},
	}
	missing := map[string]string{
		"an unknown topic": newBankTaskJSON(t, "Task", nil, bankPlaceJSON{Subject: bankSubject, Section: bankSection, Topic: randomCardID}, read),
		"a retired topic":  newBankTaskJSON(t, "Task", nil, bankPlaceJSON{Subject: bankSubject, Section: bankSection, Topic: bankSpareTopic}, read),
	}

	malformed := map[string]string{
		"a missing subject": strings.Replace(newBankTaskJSON(t, "Task", nil, bankPlainPlace, read), `"subject_id":"`+bankSubject+`",`, "", 1),
		"a missing section": strings.Replace(newBankTaskJSON(t, "Task", nil, bankPlainPlace, read), `"section_id":"`+bankSection+`",`, "", 1),
		"a missing topic":   strings.Replace(newBankTaskJSON(t, "Task", nil, bankPlainPlace, read), `"topic_id":"`+bankTopic+`",`, "", 1),
	}

	answers := map[string]response{}
	for name, body := range malformed {
		answers[name] = h.createBankTaskAnswer(t, token, "", body)
	}
	for name, refusal := range fields {
		answers[name] = h.createBankTaskAnswer(t, token, "", refusal.body)
	}
	for name, body := range missing {
		answers[name] = h.createBankTaskAnswer(t, token, "", body)
	}

	for name, refusal := range fields {
		if path, field := fieldOf(t, answers[name]); path != refusal.path || field != refusal.field {
			t.Errorf("%s answered %s at %s", name, field, path)
		}
	}
	for name, body := range malformed {
		if strings.Contains(body, name[len("a missing "):]+"_id") || answers[name].status != http.StatusUnprocessableEntity ||
			code(t, answers[name]) != "validation_failed" {
			t.Errorf("%s answered %s", name, describe(answers[name]))
		}
	}
	for name := range missing {
		if answers[name].status != http.StatusNotFound || code(t, answers[name]) != "not_found" {
			t.Errorf("%s answered %s", name, describe(answers[name]))
		}
	}
	if h.countRows(t, "SELECT count(id) FROM bank_tasks WHERE title = $1", "Task") != 0 {
		t.Fatal("a refused task was stored")
	}
}

func TestOwnBankTaskKeepsARetiredNodeItAlreadyShows(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	retiredPlace := bankPlaceJSON{Subject: bankSubject, Section: bankSection, Topic: bankSpareTopic}
	task := h.createBankTask(t, token, "Task", nil, retiredPlace, instructionBlock(blockID(42, 1), "Read"))
	h.retireBankNode(t, bankSpareTopic)

	kept := h.saveBankTaskAnswer(t, token, task.ID, saveBankTaskJSON(t, "Task", nil, retiredPlace, 1, saveA, instructionBlock(blockID(42, 1), "Read again")))
	duplicated := h.duplicateBankTask(t, token, task.ID, "Copy", nil)
	created := h.createBankTaskAnswer(t, token, "", newBankTaskJSON(t, "New", nil, retiredPlace, instructionBlock(blockID(42, 2), "Read")))

	h.mustAnswer(t, kept, http.StatusOK)
	if body := decodeLibrary[bankTaskBody](t, kept); body.Topic.ID != bankSpareTopic || body.Version != 2 {
		t.Fatalf("the save answered %+v", body)
	}
	h.mustAnswer(t, duplicated, http.StatusCreated)
	if body := decodeLibrary[bankTaskBody](t, duplicated); body.Topic.ID != bankSpareTopic {
		t.Fatalf("the duplicate lost its place: %+v", body)
	}
	if created.status != http.StatusNotFound {
		t.Fatalf("a new task in a retired topic answered %s", describe(created))
	}
}

func TestBankNodesListTheTaxonomyInTheViewersLanguage(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	h.retireBankNode(t, bankSpareTopic)

	answer := h.libraryCall(t, token, http.MethodGet, bankNodesRoute, "")

	h.mustAnswer(t, answer, http.StatusOK)
	if answer.headers.Get("Cache-Control") != "no-store" {
		t.Errorf("the taxonomy answered Cache-Control %q", answer.headers.Get("Cache-Control"))
	}
	nodes := decodeLibrary[bankNodeListBody](t, answer).Nodes
	byID := map[string]bankNodeBody{}
	for _, node := range nodes {
		byID[node.ID] = node
	}
	section, spare := byID[bankExamSection], byID[bankSpareTopic]
	if len(nodes) != 11 || byID[bankSubject].Name != "Maths" || section.ExamID == nil || *section.ExamID != bankExam || section.ParentID == nil ||
		*section.ParentID != bankSubject || !spare.Retired || byID[bankTopic].Retired {
		t.Fatalf("the taxonomy answered %+v", nodes)
	}
}

func TestOwnBankTasksAreInvisibleToAnotherTutor(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	owner, ownerToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	_, otherToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 2, newcomerEmail)
	folder := h.createFolder(t, ownerToken, "Unit", nil)
	material := h.createMaterial(t, ownerToken, h.pendingLibraryFile(t, owner, 79, 2, 10), "Worksheet", nil)
	task := h.createBankTask(t, ownerToken, "Task", nil, bankPlainPlace, instructionBlock(blockID(43, 1), "Read"))
	random := h.bankTaskAnswer(t, otherToken, randomCardID)

	answers := map[string]response{
		"a read":      h.bankTaskAnswer(t, otherToken, task.ID),
		"a save":      h.saveBankTaskAnswer(t, otherToken, task.ID, saveBankTaskJSON(t, "Taken", nil, bankPlainPlace, 1, saveA, instructionBlock(blockID(43, 1), "x"))),
		"a move":      h.moveBankTask(t, otherToken, task.ID, nil, 1),
		"a duplicate": h.duplicateBankTask(t, otherToken, task.ID, "Copy", nil),
		"a delete":    h.deleteBankTask(t, otherToken, task.ID),
		"a create with the owner's material": h.createBankTaskAnswer(t, otherToken, "",
			newBankTaskJSON(t, "Borrowed", nil, bankPlainPlace, materialBlock(blockID(43, 3), material.ID))),
		"a create in the owner's folder": h.createBankTaskAnswer(t, otherToken, "",
			newBankTaskJSON(t, "Mine", &folder.ID, bankPlainPlace, instructionBlock(blockID(43, 2), "Read"))),
	}

	for name, answer := range answers {
		if answer.status != http.StatusNotFound || refusal(t, answer) != refusal(t, random) {
			t.Errorf("%s by another tutor answered %s", name, describe(answer))
		}
	}
	if h.countRows(t, "SELECT count(id) FROM bank_tasks WHERE title = $1", "Borrowed") != 0 {
		t.Error("a task bound another tutor's material")
	}
	owned := h.bankTaskAnswer(t, ownerToken, task.ID)
	h.mustAnswer(t, owned, http.StatusOK)
	if body := decodeLibrary[bankTaskBody](t, owned); body.Version != 1 || body.Title != "Task" {
		t.Fatalf("another tutor changed the task: %+v", body)
	}
}

func TestBankRoutesRefuseStudentsAndUnconfirmedTutors(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	_, studentToken := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 3, studentEmail)
	_, unconfirmedToken := h.signedInAs(t, domain.RoleTutor, domain.AccountUnverified, 4, unconfirmedBankEmail)
	body := newBankTaskJSON(t, "Task", nil, bankPlainPlace, instructionBlock(blockID(44, 1), "Read"))
	shared := h.listedSharedTask(t, 44, 1, bankPlainPlace, sharedChoiceBlock(44))
	check := encodedBankCheck(t, bankCheckJSON{BlockID: blockID(44, 1), OptionIDs: textList(optionID(44, 1))})
	reads := []struct {
		method string
		path   string
		body   string
	}{
		{http.MethodPost, bankSharedSearchRoute, "{}"}, {http.MethodPost, bankOwnSearchRoute, "{}"}, {http.MethodGet, bankSharedTasksRoute + "/" + shared, ""},
		{http.MethodPost, bankSharedTasksRoute + "/" + shared + "/check", check}, {http.MethodGet, bankSharedTasksRoute + "/" + shared + "/solution", ""},
		{http.MethodGet, bankExamStructuresRoute + "?exam_id=" + bankExam + "&subject_id=" + bankSubject, ""},
		{http.MethodPost, bankSharedTasksRoute + "/" + shared + "/copy", `{"folder_id":null}`},
		{http.MethodDelete, bankSharedTasksRoute + "/" + shared + "/bookmark/" + randomCardID + "/1", ""},
		{http.MethodPost, bankTemplatesRoute + "/" + randomCardID + "/bank-picks", picksJSON(t, 1, sharedPick(shared))},
		{http.MethodPost, bankTemplatesRoute + "/" + randomCardID + "/blocks/" + blockID(44, 1) + "/save-to-bank", blockToBankJSONOf(t, "Task", nil, bankPlainPlace)},
		{http.MethodGet, bankTemplatesRoute + "/" + randomCardID + "/bank-warning", ""},
		{http.MethodGet, bankBasketRoute, ""}, {http.MethodPost, bankBasketRoute, basketAdditionJSON(sharedPick(shared))},
		{http.MethodPatch, bankBasketRoute, `{"entry_ids":[]}`}, {http.MethodDelete, bankBasketRoute + "/" + randomCardID, ""},
		{http.MethodDelete, bankBasketRoute, ""}, {http.MethodPost, bankBasketBuildRoute, basketBuildJSON(t)},
	}

	answers := map[string]response{
		"a student's taxonomy":            h.libraryCall(t, studentToken, http.MethodGet, bankNodesRoute, ""),
		"a student's create":              h.createBankTaskAnswer(t, studentToken, "", body),
		"a student's read":                h.bankTaskAnswer(t, studentToken, randomCardID),
		"an unconfirmed tutor's taxonomy": h.libraryCall(t, unconfirmedToken, http.MethodGet, bankNodesRoute, ""),
		"an unconfirmed tutor's create":   h.createBankTaskAnswer(t, unconfirmedToken, "", body),
		"an anonymous taxonomy":           h.send(t, http.MethodGet, bankNodesRoute, "", nil),
		"an anonymous create":             h.send(t, http.MethodPost, bankOwnTasksRoute, body, map[string]string{"Content-Type": "application/json", "Origin": publicOrigin}),
	}
	for _, read := range reads {
		answers["a student's "+read.method+" "+read.path] = h.libraryCall(t, studentToken, read.method, read.path, read.body)
		answers["an unconfirmed tutor's "+read.method+" "+read.path] = h.libraryCall(t, unconfirmedToken, read.method, read.path, read.body)
		answers["an anonymous "+read.method+" "+read.path] = h.send(t, read.method, read.path, read.body,
			map[string]string{"Content-Type": "application/json", "Origin": publicOrigin})
	}

	for name, answer := range answers {
		want, wantCode := http.StatusNotFound, "not_found"
		switch {
		case strings.HasPrefix(name, "an unconfirmed"):
			want, wantCode = http.StatusForbidden, "email_not_verified"
		case strings.HasPrefix(name, "an anonymous"):
			want, wantCode = http.StatusUnauthorized, "unauthenticated"
		}
		if answer.status != want || code(t, answer) != wantCode {
			t.Errorf("%s answered %s", name, describe(answer))
		}
	}
	if h.countRows(t, "SELECT count(id) FROM bank_tasks WHERE title = $1", "Task") != 0 {
		t.Fatal("a refused caller stored a task")
	}
	if h.countLogs(`"msg":"bank.solution_read"`) != 0 || h.countLogs(`"msg":"bank.checked"`) != 0 || h.countLogs(`"msg":"bank.searched"`) != 0 {
		t.Fatal("a refused caller searched, checked an answer or read a solution")
	}
}

func TestOwnBankTaskLifecycle(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	folder := h.createFolder(t, token, "Unit", nil)
	question := singleChoiceBlock(blockID(45, 2), "Capital?", optionID(45, 1), optionID(45, 2))

	created := h.createBankTaskAnswer(t, token, "bank-key-1", newBankTaskJSON(t, "Fractions", nil, bankExamLinePlace, instructionBlock(blockID(45, 1), "Read")))
	replayed := h.createBankTaskAnswer(t, token, "bank-key-1", newBankTaskJSON(t, "Other", nil, bankPlainPlace, instructionBlock(blockID(45, 9), "x")))
	first := decodeLibrary[bankTaskBody](t, created)
	saved := h.saveBankTaskAnswer(t, token, first.ID,
		saveBankTaskJSON(t, "Fractions", nil, bankExamLinePlace, 1, saveA, instructionBlock(blockID(45, 1), "Read"), question))
	replayedSave := h.saveBankTaskAnswer(t, token, first.ID, saveBankTaskJSON(t, "Ignored", nil, bankExamLinePlace, 1, saveA))
	stale := h.saveBankTaskAnswer(t, token, first.ID, saveBankTaskJSON(t, "Stale", nil, bankExamLinePlace, 1, saveB, question))
	read := h.bankTaskAnswer(t, token, first.ID)
	moved := h.moveBankTask(t, token, first.ID, &folder.ID, 2)
	folderInUse := h.deleteFolder(t, token, folder.ID)
	duplicated := h.duplicateBankTask(t, token, first.ID, "Fractions (copy)", nil)
	deleted := h.deleteBankTask(t, token, first.ID)
	repeated := h.deleteBankTask(t, token, first.ID)
	afterDelete := h.bankTaskAnswer(t, token, first.ID)

	h.mustAnswer(t, created, http.StatusCreated)
	if first.Bank != "own" || first.Version != 1 || first.Exam == nil || first.Exam.Name != "Final exam" || first.Topic.Name != "Equations" ||
		first.Part == nil || *first.Part != 1 || first.Line == nil || *first.Line != 5 || len(first.SourceNames) != 0 {
		t.Fatalf("the create answered %+v", first)
	}
	for name, answer := range map[string]response{
		"create": created, "replay": replayed, "save": saved, "save replay": replayedSave, "stale save": stale, "read": read, "move": moved,
		"duplicate": duplicated, "delete": deleted, "read after delete": afterDelete,
	} {
		if answer.headers.Get("Cache-Control") != "no-store" || answer.headers.Get("Referrer-Policy") != "no-referrer" {
			t.Errorf("the %s answered Cache-Control %q and Referrer-Policy %q", name, answer.headers.Get("Cache-Control"),
				answer.headers.Get("Referrer-Policy"))
		}
	}
	h.mustAnswer(t, replayed, http.StatusCreated)
	if again := decodeLibrary[bankTaskBody](t, replayed); again.ID != first.ID || again.Title != "Fractions" {
		t.Fatalf("the replay answered %+v", again)
	}
	h.mustAnswer(t, saved, http.StatusOK)
	if body := decodeLibrary[bankTaskBody](t, saved); body.Version != 2 || len(body.Blocks) != 2 || body.QuestionCount != 1 || body.MaxPoints != 2 {
		t.Fatalf("the save answered %+v", body)
	}
	h.mustAnswer(t, replayedSave, http.StatusOK)
	if body := decodeLibrary[bankTaskBody](t, replayedSave); body.Version != 2 || body.Title != "Fractions" || len(body.Blocks) != 2 {
		t.Fatalf("the replayed save answered %+v", body)
	}
	if stale.status != http.StatusConflict || code(t, stale) != "conflict" {
		t.Fatalf("a stale save answered %s", describe(stale))
	}
	h.mustAnswer(t, read, http.StatusOK)
	readBody := decodeLibrary[bankTaskBody](t, read)
	options := readBody.Blocks[1].Options
	if options == nil || !slices.ContainsFunc(*options, func(option templateOptionJSON) bool { return option.Correct != nil && *option.Correct }) ||
		!readBody.Ready || len(readBody.Problems) != 0 {
		t.Fatalf("the read answered %+v", readBody)
	}
	h.mustAnswer(t, moved, http.StatusOK)
	if body := decodeLibrary[bankTaskBody](t, moved); body.Version != 3 || body.FolderID == nil || *body.FolderID != folder.ID {
		t.Fatalf("the move answered %+v", body)
	}
	if folderInUse.status != http.StatusConflict {
		t.Fatalf("a folder holding a bank task answered %s", describe(folderInUse))
	}
	h.mustAnswer(t, duplicated, http.StatusCreated)
	if body := decodeLibrary[bankTaskBody](t, duplicated); body.ID == first.ID || body.Title != "Fractions (copy)" || body.FolderID != nil ||
		body.Exam == nil || body.Line == nil || *body.Line != 5 || len(body.Blocks) != 2 {
		t.Fatalf("the duplicate answered %+v", body)
	}
	h.mustAnswer(t, deleted, http.StatusNoContent)
	h.mustAnswer(t, repeated, http.StatusNoContent)
	if afterDelete.status != http.StatusNotFound {
		t.Fatalf("a deleted task answered %s", describe(afterDelete))
	}
	if h.countRows(t, "SELECT count(id) FROM bank_tasks WHERE tutor_id = $1::uuid AND deleted_at IS NULL", tutor.String()) != 1 {
		t.Fatal("the tutor does not hold exactly the duplicate")
	}
}

func TestOwnBankTasksShareTheLibraryCapsAndBudget(t *testing.T) {
	t.Parallel()
	h := newLibraryHarnessWithCaps(t, domain.LibraryCaps{BankTasks: 1, Rows: 3, TemplateBlockBytes: 450})
	h.seedBankTaxonomy(t)
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	long := strings.Repeat("a", 250)
	h.createTemplate(t, token, "Template", nil, instructionBlock(blockID(46, 1), long))

	overBudget := h.createBankTaskAnswer(t, token, "", newBankTaskJSON(t, "Long", nil, bankPlainPlace, instructionBlock(blockID(46, 2), long)))
	first := h.createBankTask(t, token, "Short", nil, bankPlainPlace, instructionBlock(blockID(46, 3), "Read"))
	overCap := h.createBankTaskAnswer(t, token, "", newBankTaskJSON(t, "Second", nil, bankPlainPlace, instructionBlock(blockID(46, 4), "Read")))
	duplicate := h.duplicateBankTask(t, token, first.ID, "Copy", nil)
	material := h.createMaterialAnswer(t, token, h.pendingLibraryFile(t, tutor, 46, 5, 10), "Worksheet", nil)
	overRows := h.createTemplateAnswer(t, token, "", newTemplateJSON(t, "Third", nil))
	savedOverBudget := h.saveBankTaskAnswer(t, token, first.ID, saveBankTaskJSON(t, "Short", nil, bankPlainPlace, 1, saveA, instructionBlock(blockID(46, 3), long)))

	for name, answer := range map[string]response{
		"a task past the shared budget": overBudget, "a second task past the bank cap": overCap, "a duplicate past the bank cap": duplicate,
		"a template past the shared rows": overRows, "a save past the shared budget": savedOverBudget,
	} {
		if path, field := fieldOf(t, answer); path != "body" || field != "too_many" {
			t.Errorf("%s answered %s at %s", name, field, path)
		}
	}
	h.mustAnswer(t, material, http.StatusCreated)
	if first.ID == "" {
		t.Fatal("a task within the caps was refused")
	}
}

func TestOwnBankTaskPictureDownloads(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	h.seedBankTaxonomy(t)
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	_, otherToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 2, newcomerEmail)
	upload := h.libraryUpload(t, token, domain.ContextPromptImage, "prompt.png", pngBytes(t, 2, 2))
	h.mustAnswer(t, upload, http.StatusCreated)
	image := uploadedID(t, upload)
	task := h.createBankTask(t, token, "Task", nil, bankPlainPlace, imageQuestion(blockID(47, 1), image))
	foreign := h.createBankTask(t, otherToken, "Foreign", nil, bankPlainPlace, instructionBlock(blockID(47, 2), "Read"))
	charged := h.fileUsage(t, tutor)

	otherUpload := h.libraryUpload(t, otherToken, domain.ContextPromptImage, "other.png", pngBytes(t, 2, 2))
	h.mustAnswer(t, otherUpload, http.StatusCreated)

	served := h.fetch(t, task.Blocks[0].Images[0].URL, nil)
	foreignImage := h.createBankTaskAnswer(t, token, "", newBankTaskJSON(t, "Borrowed", nil, bankPlainPlace, imageQuestion(blockID(47, 3), uploadedID(t, otherUpload))))
	minted, _ := h.addressOf(t, token, image, "?ref=bank_task:"+task.ID+"&disposition=inline")
	byOther, _ := h.addressOf(t, otherToken, image, "?ref=bank_task:"+task.ID)
	withForeign, _ := h.addressOf(t, token, image, "?ref=bank_task:"+foreign.ID)
	random, _ := h.addressOf(t, token, fixtureID(77, 1), "?ref=bank_task:"+task.ID)
	deleted := h.deleteBankTask(t, token, task.ID)
	afterDelete := h.fetch(t, task.Blocks[0].Images[0].URL, nil)

	if served.status != http.StatusOK || !strings.HasPrefix(served.headers.Get("Content-Disposition"), "inline") ||
		served.headers.Get("Referrer-Policy") != "no-referrer" {
		t.Fatalf("the task picture answered %s", describe(served))
	}
	if !strings.Contains(task.Blocks[0].Images[0].URL, "/api/v1/files/"+image+"?t=") {
		t.Fatalf("the task picture address is %q", task.Blocks[0].Images[0].URL)
	}
	h.mustAnswer(t, minted, http.StatusOK)
	h.mustAnswer(t, deleted, http.StatusNoContent)
	if charged == 0 || h.bankTaskReferences(t, task.ID) != 0 {
		t.Errorf("the bound picture charged %d and the deleted task kept %d references", charged, h.bankTaskReferences(t, task.ID))
	}
	if foreignImage.status != http.StatusNotFound || h.uploadState(t, uploadedID(t, otherUpload)) != string(domain.AttachmentPending) {
		t.Errorf("a block naming another tutor's picture answered %s", describe(foreignImage))
	}
	for name, refused := range map[string]response{"another tutor": byOther, "another tutor's task": withForeign} {
		if refused.status != http.StatusNotFound || refusal(t, refused) != refusal(t, random) {
			t.Errorf("%s answered %s", name, describe(refused))
		}
	}
	if afterDelete.status != http.StatusNotFound || h.uploadState(t, image) != string(domain.AttachmentDeleted) {
		t.Fatalf("a deleted task's address answered %s and its picture is %s", describe(afterDelete), h.uploadState(t, image))
	}
}

func TestBankRecordsCarryNoContent(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	const titleSentinel, promptSentinel, answerSentinel, explanationSentinel, keySentinel, copySentinel = "Title sentinel",
		"Prompt sentinel", "answersentinel", "Explanation sentinel", "key-sentinel", "Copy sentinel"
	image := h.pendingPromptImage(t, tutor, 78, 1)
	question := templateBlockJSON{
		ID: blockID(48, 1), Type: "short_text", Prompt: text(promptSentinel), ImageIDs: textList(image), AcceptedAnswers: textList(answerSentinel),
		Points: points(1), Explanation: text(explanationSentinel),
	}
	created := h.createBankTaskAnswer(t, token, keySentinel, newBankTaskJSON(t, titleSentinel, nil, bankPlainPlace, question))
	h.mustAnswer(t, created, http.StatusCreated)
	task := decodeLibrary[bankTaskBody](t, created)
	h.saveBankTaskAnswer(t, token, task.ID, saveBankTaskJSON(t, titleSentinel, nil, bankPlainPlace, 1, saveA, question))
	h.saveBankTaskAnswer(t, token, task.ID, saveBankTaskJSON(t, titleSentinel, nil, bankPlainPlace, 1, saveB, question))
	duplicate := h.duplicateBankTask(t, token, task.ID, copySentinel, nil)
	h.mustAnswer(t, duplicate, http.StatusCreated)
	h.mustAnswer(t, h.libraryCall(t, token, http.MethodGet, bankNodesRoute, ""), http.StatusOK)
	const sourceSentinel, sharedPromptSentinel, optionSentinel, sharedExplanationSentinel, querySentinel, checkSentinel = "Source sentinel",
		"Shared prompt sentinel", "Option sentinel", "Shared explanation sentinel", "querysentinel", "checkanswersentinel"
	sharedOptions := []templateOptionJSON{{ID: optionID(48, 1), Text: optionSentinel, Correct: flag(true)}, {ID: optionID(48, 2), Text: "Other", Correct: flag(false)}}
	shared := sharedTaskID(48)
	h.createSharedTask(t, sharedTaskFixture{id: shared, order: 1, state: domain.SharedTaskListed, place: bankPlainPlace, source: sourceSentinel,
		blocks: []templateBlockJSON{
			{ID: blockID(48, 2), Type: "single_choice", Prompt: text(sharedPromptSentinel), Options: &sharedOptions, Points: points(1)},
			{ID: blockID(48, 3), Type: "short_text", Prompt: text(sharedPromptSentinel), AcceptedAnswers: textList("кошка"), Points: points(1),
				Explanation: text(sharedExplanationSentinel)},
		}})
	pickedTemplate := h.picked(t, token, h.createTemplate(t, token, titleSentinel, nil).ID, 1, sharedPick(shared))
	toBank := h.saveToBankAnswer(t, token, pickedTemplate.ID, pickedTemplate.Blocks[0].ID, blockToBankJSONOf(t, copySentinel, nil, bankPlainPlace))
	h.mustAnswer(t, toBank, http.StatusCreated)
	sharedCopy := h.copiedShared(t, token, shared)
	h.bankWarningOf(t, token, pickedTemplate.ID)
	entry := h.basketAdded(t, token, sharedPick(shared))
	h.mustAnswer(t, h.buildAnswer(t, token, "", basketBuildJSON(t)), http.StatusConflict)
	build := h.built(t, token, basketBuildJSON(t, entry.ID))

	deleted := h.deleteBankTask(t, token, task.ID)
	searched := h.searchBank(t, token, bankSharedSearchRoute, bankSearchJSON{Q: text(querySentinel)})
	checked := h.checkSharedBankTask(t, token, shared, bankCheckJSON{BlockID: blockID(48, 3), Text: text(checkSentinel)})
	solution := h.sharedBankSolution(t, token, shared)
	records := h.logs.String()

	h.mustAnswer(t, deleted, http.StatusNoContent)
	h.mustAnswer(t, searched, http.StatusOK)
	h.mustAnswer(t, checked, http.StatusOK)
	h.mustAnswer(t, solution, http.StatusOK)
	for _, value := range []string{
		titleSentinel, promptSentinel, answerSentinel, explanationSentinel, keySentinel, copySentinel, "prompt.png", "/api/v1/files/", "?t=",
		"Maths", "Математика", "Algebra", "Equations", sourceSentinel, sharedPromptSentinel, optionSentinel, sharedExplanationSentinel, querySentinel,
		checkSentinel, "кошка", "query_length", `"length"`, "Variant of", "Вариант от",
	} {
		if strings.Contains(records, value) {
			t.Fatalf("a record carries %q", value)
		}
	}
	copied := decodeLibrary[bankTaskBody](t, duplicate)
	for event, fragments := range map[string][]string{
		"bank.task.created":   {task.ID, tutor.String()},
		"bank.task.saved":     {task.ID, `"block_count":1`, `"references_added":0`, `"references_removed":0`},
		"bank.save_conflict":  {task.ID},
		"bank.copied":         {copied.ID, `"source":"own"`, `"target":"bank"`, `"task_count":1`},
		"bank.task.deleted":   {task.ID},
		"bank.searched":       {tutor.String(), `"bank":"shared"`, `"result_count":0`, `"has_more":false`, `"duration_ms":`},
		"bank.checked":        {tutor.String(), shared, `"outcome":"incorrect"`},
		"bank.solution_read":  {tutor.String(), shared},
		"bank.basket.changed": {tutor.String(), `"level":"DEBUG"`, `"change":"add"`, `"entry_count":1`},
		"bank.basket_built":   {tutor.String(), build.ID, `"mode":"basket"`, `"task_count":1`},
		"bank.build_refused":  {tutor.String(), `"level":"DEBUG"`, `"reason":"changed"`},
	} {
		if h.countLogs(append([]string{`"msg":"` + event + `"`}, fragments...)...) != 1 {
			t.Errorf("no single %s record with %v", event, fragments)
		}
	}
	if h.countLogs(`"msg":"file.reference.added"`, image, `"ref_kind":"bank_task"`) != 2 {
		t.Error("the bank task references were not recorded")
	}
	for _, fragments := range [][]string{
		{pickedTemplate.ID, `"source":"shared"`, `"target":"template"`, `"task_count":1`, `"block_count":2`, `"links_created":2`},
		{sharedCopy.ID, `"source":"shared"`, `"target":"bank"`, `"task_count":1`, `"links_created":2`},
		{build.ID, `"source":"shared"`, `"target":"basket_build"`, `"task_count":1`, `"block_count":2`, `"links_created":2`},
		{decodeLibrary[bankTaskBody](t, toBank).ID, `"source":"own"`, `"target":"bank"`, `"block_count":1`, `"links_created":1`},
	} {
		if h.countLogs(append([]string{`"msg":"bank.copied"`}, fragments...)...) != 1 {
			t.Errorf("no single bank.copied record with %v", fragments)
		}
	}
}

func TestTutorExportHoldsOwnBankTasks(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	h.seedBankTaxonomy(t)
	owner := h.exportAccountAs(t, domain.RoleTutor, 1, tutorEmail)
	other := h.exportAccountAs(t, domain.RoleTutor, 2, newcomerEmail)
	folder := h.createFolder(t, owner.token, "Unit", nil)
	upload := h.libraryUpload(t, owner.token, domain.ContextPromptImage, "prompt.png", pngBytes(t, 2, 2))
	h.mustAnswer(t, upload, http.StatusCreated)
	image := uploadedID(t, upload)
	keyed := singleChoiceBlock(blockID(49, 2), "Capital?", optionID(49, 1), optionID(49, 2))
	pictured := imageQuestion(blockID(49, 3), image)
	task := h.createBankTask(t, owner.token, "Owner bank task", &folder.ID, bankExamLinePlace, keyed, pictured)
	gone := h.createBankTask(t, owner.token, "Deleted bank task", nil, bankPlainPlace, instructionBlock(blockID(49, 4), "Read"))
	h.mustAnswer(t, h.deleteBankTask(t, owner.token, gone.ID), http.StatusNoContent)
	h.createBankTask(t, other.token, "Other tutor's bank task", nil, bankPlainPlace, instructionBlock(blockID(49, 5), "Read"))

	_, archive := h.tutorArchiveOf(t, h.signedInAgain(t, owner))

	exported := decodedItems[tutorExportBankTask](t, archive.tutor.BankTasks)
	if len(exported) != 1 || exported[0].ID != task.ID || exported[0].Bank != "own" || exported[0].Exam == nil || exported[0].Line == nil ||
		*exported[0].Line != 5 || len(exported[0].Blocks) != 2 {
		t.Fatalf("the data copy holds the bank tasks %+v", exported)
	}
	options := exported[0].Blocks[0].Options
	if options == nil || !slices.ContainsFunc(*options, func(option templateOptionJSON) bool { return option.Correct != nil && *option.Correct }) ||
		exported[0].Blocks[0].Points == nil {
		t.Errorf("the exported bank task lost its key: %+v", exported[0].Blocks[0])
	}
	picture := exported[0].Blocks[1].Images
	if len(picture) != 1 || picture[0].Path == nil || !strings.HasPrefix(*picture[0].Path, "files/bank/"+image+"-") {
		t.Errorf("the exported bank task picture is %+v", picture)
	}
	row := archive.rowStartingWith("Bank tasks", "Owner bank task")
	if cellAt(row, 1) != "Unit" || cellAt(row, 2) != "Maths" || cellAt(row, 3) != "Final exam" || cellAt(row, 5) != "Equations" ||
		cellAt(row, 7) != "5" || cellAt(row, 8) != "2" {
		t.Errorf("the Bank tasks sheet holds %q", row)
	}
	if held := archive.heldTexts("Deleted bank task", "Other tutor's bank task"); len(held) != 0 {
		t.Errorf("the export holds %v", held)
	}
	for _, item := range archive.tutor.LibraryItems {
		if kind := decodedAs[struct {
			Kind string `json:"kind"`
		}](t, item).Kind; kind == string(domain.LibraryItemTask) {
			t.Errorf("the data copy's library items hold the bank task %s", item)
		}
	}
}

type tutorExportBankFile struct {
	AttachmentID string  `json:"attachment_id"`
	Path         *string `json:"path"`
}

type tutorExportBankBlock struct {
	templateBlockJSON
	Images []tutorExportBankFile `json:"images"`
}

type tutorExportBankTask struct {
	Bank   string                 `json:"bank"`
	ID     string                 `json:"id"`
	Exam   *bankNodeNameBody      `json:"exam"`
	Line   *int32                 `json:"line"`
	Blocks []tutorExportBankBlock `json:"blocks"`
}

func TestTutorPurgeRemovesOwnBank(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	h.seedBankTaxonomy(t)
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	upload := h.libraryUpload(t, token, domain.ContextPromptImage, "prompt.png", pngBytes(t, 2, 2))
	h.mustAnswer(t, upload, http.StatusCreated)
	folder := h.createFolder(t, token, "Unit", nil)
	task := h.createBankTask(t, token, "Task", &folder.ID, bankPlainPlace, imageQuestion(blockID(50, 1), uploadedID(t, upload)))
	gone := h.createBankTask(t, token, "Gone", nil, bankPlainPlace, instructionBlock(blockID(50, 2), "Read"))
	h.mustAnswer(t, h.deleteBankTask(t, token, gone.ID), http.StatusNoContent)
	uploads := h.uploadsIn(t, tutor, libraryContexts...)
	h.mustAnswer(t, h.deleteMe(t, token, accountPassword), http.StatusNoContent)

	h.at(t, authStart.Add(domain.DeletedAccountRetention+time.Hour))
	h.tick(t)
	h.tick(t)

	for table, query := range map[string]string{
		"bank tasks": "SELECT count(id) FROM bank_tasks WHERE tutor_id = $1::uuid",
		"folders":    "SELECT count(id) FROM folders WHERE tutor_id = $1::uuid",
		"charges":    "SELECT count(attachment_id) FROM quota_charges WHERE tutor_id = $1::uuid",
		"references": "SELECT count(attachment_id) FROM attachment_references WHERE ref_kind = 'bank_task' AND ref_id = $1::uuid",
	} {
		argument := tutor.String()
		if table == "references" {
			argument = task.ID
		}
		if count := h.countRows(t, query, argument); count != 0 {
			t.Errorf("%d %s survived the purge", count, table)
		}
	}
	for _, stored := range uploads {
		if _, kept := h.storedObject(t, stored.Key); kept || h.uploadState(t, stored.ID) != "gone" {
			t.Errorf("the purged tutor's file %s survived", stored.ID)
		}
	}
	if h.countRows(t, "SELECT count(id) FROM bank_nodes WHERE id = $1::uuid", bankSubject) != 1 {
		t.Error("the purge removed the operator's taxonomy")
	}
}
