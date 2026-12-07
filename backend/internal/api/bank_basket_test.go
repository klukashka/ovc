package api_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
)

const fillBasket = `INSERT INTO bank_basket_entries (id, tutor_id, position, shared_task_id, created_at)
SELECT gen_random_uuid(), $1::uuid, row_number() OVER (ORDER BY id), id, now() FROM shared_tasks WHERE id <> $2::uuid`

const sharedTaskMaxBlocks = 10

var bankSparePlace = bankPlaceJSON{Subject: bankSubject, Section: bankSection, Topic: bankSpareTopic}

func examLinePlace(line int32) bankPlaceJSON {
	return bankPlaceJSON{Subject: bankSubject, Section: bankSection, Topic: bankTopic, Exam: text(bankExam), Part: points(1), Line: points(line)}
}

type basketFixture struct {
	tutor domain.UserID
	token string
}

func (h *authHarness) basketFixture(t *testing.T) basketFixture {
	t.Helper()
	h.seedBankTaxonomy(t)
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	return basketFixture{tutor: tutor, token: token}
}

func TestABasketPastOneHundredEntriesIsRefused(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.basketFixture(t)
	for n := range byte(domain.BankBasketMaxEntries + 1) {
		h.textTask(t, 100+n, bankPlainPlace, domain.SharedTaskListed, "Read")
	}
	last := sharedTaskID(100 + domain.BankBasketMaxEntries)
	h.exec2(t, fillBasket, fixture.tutor.String(), last)

	answer := h.basketAddAnswer(t, fixture.token, sharedPick(last))

	if path, field := fieldOf(t, answer); path != "body" || field != "too_many" {
		t.Fatalf("a 101st entry answered %s at %s", field, path)
	}
	if h.countRows(t, tutorBasketEntries, fixture.tutor.String()) != domain.BankBasketMaxEntries {
		t.Error("a refused entry changed the basket")
	}
}

func TestAddingATaskAlreadyInTheBasketAnswersItsEntry(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.basketFixture(t)
	shared := h.listedSharedTask(t, 61, 1, bankPlainPlace, sharedChoiceBlock(61))
	first := h.basketAdded(t, fixture.token, sharedPick(shared))

	answer := h.basketAddAnswer(t, fixture.token, sharedPick(shared))

	h.mustAnswer(t, answer, http.StatusOK)
	if again := decodeLibrary[bankBasketEntryBody](t, answer); again.ID != first.ID || again.Task.ID != shared || again.Task.Bank != "shared" {
		t.Fatalf("re-adding answered %+v instead of %+v", again, first)
	}
	if h.countRows(t, tutorBasketEntries, fixture.tutor.String()) != 1 {
		t.Error("re-adding created a second entry")
	}
}

func TestBasketAdditionsOfUnavailableTasksAnswerAsRandomOnes(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name    string
		arrange func(t *testing.T, h *authHarness, fixture basketFixture) bankPickJSON
		random  bankPickJSON
	}{
		{"an unlisted shared task", func(t *testing.T, h *authHarness, _ basketFixture) bankPickJSON {
			return sharedPick(h.textTask(t, 62, bankPlainPlace, domain.SharedTaskUnlisted, "Hidden"))
		}, sharedPick(randomCardID)},
		{"a legally taken down shared task", func(t *testing.T, h *authHarness, _ basketFixture) bankPickJSON {
			shared := h.textTask(t, 62, bankPlainPlace, domain.SharedTaskListed, "Taken")
			h.takeDownShared(t, shared, domain.SharedTaskTakedownLegal)
			return sharedPick(shared)
		}, sharedPick(randomCardID)},
		{"a deleted own task", func(t *testing.T, h *authHarness, fixture basketFixture) bankPickJSON {
			task := h.createBankTask(t, fixture.token, "Gone", nil, bankPlainPlace, instructionBlock(blockID(62, 1), "Read"))
			h.mustAnswer(t, h.deleteBankTask(t, fixture.token, task.ID), http.StatusNoContent)
			return ownPick(task.ID)
		}, ownPick(randomCardID)},
		{"another tutor's own task", func(t *testing.T, h *authHarness, _ basketFixture) bankPickJSON {
			_, theirs := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 2, newcomerEmail)
			return ownPick(h.createBankTask(t, theirs, "Theirs", nil, bankPlainPlace, instructionBlock(blockID(62, 2), "Read")).ID)
		}, ownPick(randomCardID)},
	}
	for _, unavailable := range cases {
		t.Run(unavailable.name, func(t *testing.T) {
			t.Parallel()
			h := newFlowHarness(t)
			fixture := h.basketFixture(t)
			pick := unavailable.arrange(t, h, fixture)
			random := h.basketAddAnswer(t, fixture.token, unavailable.random)

			answer := h.basketAddAnswer(t, fixture.token, pick)

			if answer.status != http.StatusNotFound || refusal(t, answer) != refusal(t, random) {
				t.Fatalf("adding %s answered %s", unavailable.name, describe(answer))
			}
			if h.countRows(t, tutorBasketEntries, fixture.tutor.String()) != 0 {
				t.Error("an unavailable task entered the basket")
			}
		})
	}
}

func TestABasketReorderOfTheSameSetReorders(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.basketFixture(t)
	first := h.basketAdded(t, fixture.token, sharedPick(h.textTask(t, 63, bankPlainPlace, domain.SharedTaskListed, "First")))
	second := h.basketAdded(t, fixture.token, sharedPick(h.textTask(t, 64, bankPlainPlace, domain.SharedTaskListed, "Second")))

	answer := h.reorderBasketAnswer(t, fixture.token, second.ID, first.ID)

	h.mustAnswer(t, answer, http.StatusOK)
	if order := entryIDsOf(h.basketOf(t, fixture.token)); !slices.Equal(order, []string{second.ID, first.ID}) {
		t.Fatalf("the reordered basket is %v", order)
	}
}

func TestABasketReorderOfADifferentSetConflicts(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.basketFixture(t)
	first := h.basketAdded(t, fixture.token, sharedPick(h.textTask(t, 65, bankPlainPlace, domain.SharedTaskListed, "First")))
	h.basketAdded(t, fixture.token, sharedPick(h.textTask(t, 66, bankPlainPlace, domain.SharedTaskListed, "Second")))

	answer := h.reorderBasketAnswer(t, fixture.token, first.ID, randomCardID)

	if answer.status != http.StatusConflict || code(t, answer) != "conflict" {
		t.Fatalf("a reorder of a different set answered %s", describe(answer))
	}
	if order := entryIDsOf(h.basketOf(t, fixture.token)); len(order) != 2 || order[0] != first.ID {
		t.Errorf("a refused reorder changed the basket to %v", order)
	}
}

func TestDeletingAnotherTutorsBasketEntryDeletesNothing(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.basketFixture(t)
	entry := h.basketAdded(t, fixture.token, sharedPick(h.textTask(t, 67, bankPlainPlace, domain.SharedTaskListed, "Kept")))
	_, intruder := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 2, newcomerEmail)

	answer := h.libraryCall(t, intruder, http.MethodDelete, bankBasketRoute+"/"+entry.ID, "")

	h.mustAnswer(t, answer, http.StatusNoContent)
	if h.countRows(t, tutorBasketEntries, fixture.tutor.String()) != 1 {
		t.Error("another tutor deleted the entry")
	}
}

type droppedBasket struct {
	basketFixture
	kept    bankBasketEntryBody
	entries []string
}

func (h *authHarness) droppedBasket(t *testing.T) droppedBasket {
	t.Helper()
	fixture := h.basketFixture(t)
	kept := h.basketAdded(t, fixture.token, sharedPick(h.textTask(t, 68, bankPlainPlace, domain.SharedTaskListed, "Kept")))
	unlisted := h.textTask(t, 69, bankPlainPlace, domain.SharedTaskListed, "Unlisted")
	h.basketAdded(t, fixture.token, sharedPick(unlisted))
	own := h.createBankTask(t, fixture.token, "Gone", nil, bankPlainPlace, instructionBlock(blockID(70, 1), "Gone"))
	h.basketAdded(t, fixture.token, ownPick(own.ID))
	entries := entryIDsOf(h.basketOf(t, fixture.token))
	h.setSharedTaskState(t, unlisted, domain.SharedTaskUnlisted)
	h.mustAnswer(t, h.deleteBankTask(t, fixture.token, own.ID), http.StatusNoContent)
	return droppedBasket{basketFixture: fixture, kept: kept, entries: entries}
}

func TestABasketReadDropsUnavailableEntries(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	basket := h.droppedBasket(t)

	first := h.basketOf(t, basket.token)

	if first.Dropped != 2 || !slices.Equal(entryIDsOf(first), []string{basket.kept.ID}) {
		t.Fatalf("the first read is %+v", first)
	}
}

func TestABasketReadAfterADropDropsNothing(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	basket := h.droppedBasket(t)
	h.basketOf(t, basket.token)

	second := h.basketOf(t, basket.token)

	if second.Dropped != 0 || !slices.Equal(entryIDsOf(second), []string{basket.kept.ID}) {
		t.Fatalf("the second read is %+v", second)
	}
}

func TestABuildDropsUnavailableEntriesAndKeepsTheBasket(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	basket := h.droppedBasket(t)

	answer := h.buildAnswer(t, basket.token, "", basketBuildJSON(t, basket.entries...))

	h.mustAnswer(t, answer, http.StatusCreated)
	build := decodeLibrary[bankBuildBody](t, answer)
	if build.Dropped != 2 || !slices.Equal(blockTexts(build.templateBody), []string{"Kept"}) || !build.Blocks[0].BankLinked {
		t.Fatalf("the build is %+v", build)
	}
	if after := h.basketOf(t, basket.token); after.Dropped != 0 || !slices.Equal(entryIDsOf(after), []string{basket.kept.ID}) {
		t.Errorf("the basket after the build is %+v", after)
	}
}

func TestABuildFromAChangedBasketConflicts(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.basketFixture(t)
	first := h.basketAdded(t, fixture.token, sharedPick(h.textTask(t, 71, bankPlainPlace, domain.SharedTaskListed, "First")))
	h.basketAdded(t, fixture.token, sharedPick(h.textTask(t, 72, bankPlainPlace, domain.SharedTaskListed, "Second")))

	answer := h.buildAnswer(t, fixture.token, "", basketBuildJSON(t, first.ID))

	if answer.status != http.StatusConflict || code(t, answer) != "conflict" {
		t.Fatalf("a build from a changed basket answered %s", describe(answer))
	}
	if h.countRows(t, tutorTemplates, fixture.tutor.String()) != 0 {
		t.Error("a refused build created a template")
	}
}

func TestABuildReplaysItsIdempotencyKey(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.basketFixture(t)
	entry := h.basketAdded(t, fixture.token, sharedPick(h.textTask(t, 73, bankPlainPlace, domain.SharedTaskListed, "Once")))
	body := basketBuildJSON(t, entry.ID)
	first := h.buildAnswer(t, fixture.token, "variant-1", body)

	again := h.buildAnswer(t, fixture.token, "variant-1", body)

	h.mustAnswer(t, again, http.StatusCreated)
	if decodeLibrary[bankBuildBody](t, again).ID != decodeLibrary[bankBuildBody](t, first).ID {
		t.Fatal("the replayed build created another template")
	}
	if h.countRows(t, tutorTemplates, fixture.tutor.String()) != 1 {
		t.Error("the replay created a second template")
	}
}

func TestABuildIsTitledWithTheBuildDayInTheTutorsTimezone(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.basketFixture(t)
	h.exec2(t, "UPDATE users SET language = 'ru', timezone = $2 WHERE id = $1::uuid", fixture.tutor.String(), "Asia/Vladivostok")
	entry := h.basketAdded(t, fixture.token, sharedPick(h.textTask(t, 74, bankPlainPlace, domain.SharedTaskListed, "Titled")))
	zone, err := time.LoadLocation("Asia/Vladivostok")
	if err != nil {
		t.Fatal(err)
	}

	build := h.built(t, fixture.token, basketBuildJSON(t, entry.ID))

	if want := core.VariantTitle(domain.LanguageRussian, h.now(t), zone); build.Title != want || !strings.HasPrefix(build.Title, "Вариант от ") {
		t.Fatalf("the build is titled %q instead of %q", build.Title, want)
	}
}

func TestADrawPicksDistinctTasksOfEachRow(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.basketFixture(t)
	for n, body := range []string{"Shared 1", "Shared 2", "Shared 3"} {
		h.textTask(t, byte(75+n), bankPlainPlace, domain.SharedTaskListed, body)
	}
	h.textTask(t, 78, bankPlainPlace, domain.SharedTaskUnlisted, "Hidden")
	h.textTask(t, 79, bankSparePlace, domain.SharedTaskListed, "Spare 1")
	h.textTask(t, 80, bankSparePlace, domain.SharedTaskListed, "Spare 2")
	h.createBankTask(t, fixture.token, "Own 1", nil, bankPlainPlace, instructionBlock(blockID(81, 1), "Own 1"))
	h.createBankTask(t, fixture.token, "Own 2", nil, bankPlainPlace, instructionBlock(blockID(81, 2), "Own 2"))
	gone := h.createBankTask(t, fixture.token, "Gone", nil, bankPlainPlace, instructionBlock(blockID(81, 3), "Gone"))
	h.mustAnswer(t, h.deleteBankTask(t, fixture.token, gone.ID), http.StatusNoContent)
	_, theirs := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 2, newcomerEmail)
	h.createBankTask(t, theirs, "Theirs", nil, bankPlainPlace, instructionBlock(blockID(81, 4), "Theirs"))

	build := h.built(t, fixture.token, drawJSON(t, topicRow(bankTopic, 3), topicRow(bankTopic, 2), topicRow(bankSpareTopic, 1)))

	texts := blockTexts(build.templateBody)
	if len(texts) != 6 {
		t.Fatalf("the draw holds %v", texts)
	}
	topic := slices.Sorted(slices.Values(texts[:5]))
	if !slices.Equal(topic, []string{"Own 1", "Own 2", "Shared 1", "Shared 2", "Shared 3"}) {
		t.Errorf("the topic rows drew %v", texts[:5])
	}
	if texts[5] != "Spare 1" && texts[5] != "Spare 2" {
		t.Errorf("the spare row drew %q", texts[5])
	}
}

func TestADrawShortOfTasksAnswersAtTheRowsCount(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.basketFixture(t)
	h.textTask(t, 82, bankPlainPlace, domain.SharedTaskListed, "Only")
	h.textTask(t, 83, bankSparePlace, domain.SharedTaskListed, "Spare")

	answer := h.buildAnswer(t, fixture.token, "", drawJSON(t, topicRow(bankSpareTopic, 1), topicRow(bankTopic, 2)))

	if path, field := fieldOf(t, answer); path != "body.rows[1].count" || field != "too_many" {
		t.Fatalf("a short draw answered %s at %s", field, path)
	}
	if h.countRows(t, tutorTemplates, fixture.tutor.String()) != 0 {
		t.Error("a short draw created a template")
	}
}

func TestAFullBuildFollowsTheExamStructureInLineOrder(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.basketFixture(t)
	h.exec(t, `INSERT INTO bank_exam_structures (exam_id, subject_id, line, part, count, topic_ids, updated_at)
VALUES ($1::uuid, '`+bankSubject+`'::uuid, 2, 1, 2, ARRAY['`+bankTopic+`'::uuid], now()),
    ($1::uuid, '`+bankSubject+`'::uuid, 1, 1, 1, ARRAY['`+bankTopic+`'::uuid], now())`, bankExam)
	h.textTask(t, 84, examLinePlace(1), domain.SharedTaskListed, "Line 1")
	h.textTask(t, 85, examLinePlace(2), domain.SharedTaskListed, "Line 2 shared")
	h.createBankTask(t, fixture.token, "Line 2 own", nil, examLinePlace(2), instructionBlock(blockID(86, 1), "Line 2 own"))
	h.textTask(t, 87, examLinePlace(3), domain.SharedTaskListed, "Line 3")

	build := h.built(t, fixture.token, encodedJSON(t, bankBuildJSON{Mode: string(domain.BankBuildFull), ExamID: text(bankExam), SubjectID: text(bankSubject)}))

	texts := blockTexts(build.templateBody)
	if len(texts) != 3 || texts[0] != "Line 1" || !slices.Equal(slices.Sorted(slices.Values(texts[1:])), []string{"Line 2 own", "Line 2 shared"}) {
		t.Fatalf("the full build holds %v", texts)
	}
}

func TestMalformedBuildRequestsAreRefused(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name   string
		body   string
		status int
		path   string
		field  string
	}{
		{"a topic row naming an exam", encodedJSON(t, bankBuildJSON{Mode: string(domain.BankBuildDraw),
			Rows: []bankDrawRowJSON{{TopicID: text(bankTopic), ExamID: text(bankExam), Count: 1}}}), http.StatusUnprocessableEntity, "body.rows[0]", "invalid"},
		{"a row naming part of a line", encodedJSON(t, bankBuildJSON{Mode: string(domain.BankBuildDraw),
			Rows: []bankDrawRowJSON{{ExamID: text(bankExam), Line: points(1), Count: 1}}}), http.StatusUnprocessableEntity, "body.rows[0]", "invalid"},
		{"a full build without an exam", encodedJSON(t, bankBuildJSON{Mode: string(domain.BankBuildFull), SubjectID: text(bankSubject)}),
			http.StatusUnprocessableEntity, "body.exam_id", "required"},
		{"a full build of an exam without a structure", encodedJSON(t, bankBuildJSON{Mode: string(domain.BankBuildFull), ExamID: text(bankExam),
			SubjectID: text(bankSubject)}), http.StatusNotFound, "", ""},
	}
	for _, malformed := range cases {
		t.Run(malformed.name, func(t *testing.T) {
			t.Parallel()
			h := newFlowHarness(t)
			fixture := h.basketFixture(t)
			h.textTask(t, 88, bankPlainPlace, domain.SharedTaskListed, "Present")

			answer := h.buildAnswer(t, fixture.token, "", malformed.body)

			if answer.status != malformed.status {
				t.Fatalf("the request answered %s", describe(answer))
			}
			if malformed.path != "" {
				if path, field := fieldOf(t, answer); path != malformed.path || field != malformed.field {
					t.Errorf("the request answered %s at %s", field, path)
				}
			}
			if h.countRows(t, tutorTemplates, fixture.tutor.String()) != 0 {
				t.Error("a refused build created a template")
			}
		})
	}
}

func (h *authHarness) basketOfTasks(t *testing.T, token string, groups []byte, blockOf func(group byte, n byte) templateBlockJSON) []string {
	t.Helper()
	entries := make([]string, 0, len(groups))
	for _, group := range groups {
		blocks := make([]templateBlockJSON, 0, sharedTaskMaxBlocks)
		for n := range byte(sharedTaskMaxBlocks) {
			blocks = append(blocks, blockOf(group, n+1))
		}
		h.createSharedTask(t, sharedTaskFixture{id: sharedTaskID(group), order: int64(group), state: domain.SharedTaskListed, place: bankPlainPlace, blocks: blocks})
		entries = append(entries, h.basketAdded(t, token, sharedPick(sharedTaskID(group))).ID)
	}
	return entries
}

func readBlock(group byte, n byte) templateBlockJSON {
	return instructionBlock(blockID(group, n), "Read")
}

func largeBlock(group byte, n byte) templateBlockJSON {
	long := strings.Repeat("ж", domain.TemplateTextMaxRunes)
	return templateBlockJSON{
		ID: blockID(group, n), Type: string(domain.BlockShortText), Prompt: text(long), Explanation: text(long), AcceptedAnswers: textList("кошка"),
		Points: points(1),
	}
}

func TestABuildBeyondOneHundredBlocksIsRefused(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.basketFixture(t)
	groups := make([]byte, 0, domain.TemplateMaxBlocks/sharedTaskMaxBlocks+1)
	for index := range byte(domain.TemplateMaxBlocks/sharedTaskMaxBlocks + 1) {
		groups = append(groups, 110+index)
	}
	entries := h.basketOfTasks(t, fixture.token, groups, readBlock)

	answer := h.buildAnswer(t, fixture.token, "", basketBuildJSON(t, entries...))

	if path, field := fieldOf(t, answer); path != "body" || field != "too_many" {
		t.Fatalf("a build beyond 100 blocks answered %s at %s", field, path)
	}
	if h.countRows(t, tutorTemplates, fixture.tutor.String()) != 0 {
		t.Error("a refused build created a template")
	}
}

func TestABuildBeyondOneMebibyteOfBlocksIsRefused(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.basketFixture(t)
	entries := h.basketOfTasks(t, fixture.token, []byte{120, 121, 122}, largeBlock)

	answer := h.buildAnswer(t, fixture.token, "", basketBuildJSON(t, entries...))

	if path, field := fieldOf(t, answer); path != "body" || field != "too_many" {
		t.Fatalf("a build beyond 1 MiB answered %s at %s", field, path)
	}
	if h.countRows(t, tutorTemplates, fixture.tutor.String()) != 0 {
		t.Error("a refused build created a template")
	}
}

func TestABuildPastTheSharedBudgetIsRefused(t *testing.T) {
	t.Parallel()
	h := newLibraryHarnessWithCaps(t, copiedCaps())
	token, shared, template := h.cappedCopyFixture(t)
	entry := h.basketAdded(t, token, sharedPick(shared))

	answer := h.buildAnswer(t, token, "", basketBuildJSON(t, entry.ID))

	if path, field := fieldOf(t, answer); path != "body" || field != "too_many" {
		t.Fatalf("a build past the shared budget answered %s at %s", field, path)
	}
	if h.countRows(t, "SELECT count(id) FROM templates WHERE id <> $1::uuid", template.ID) != 0 {
		t.Error("a refused build created a template")
	}
}

func TestABuildOfAnOwnTaskNamingAnUnreferencedDeletedMaterialIsNotFound(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.basketFixture(t)
	material := h.createMaterial(t, fixture.token, h.pendingLibraryFile(t, fixture.tutor, 91, 1, 10), "Worksheet", nil)
	task := h.createBankTask(t, fixture.token, "Worksheet task", nil, bankPlainPlace, materialBlock(blockID(91, 2), material.ID))
	entry := h.basketAdded(t, fixture.token, ownPick(task.ID))
	h.mustAnswer(t, h.deleteMaterial(t, fixture.token, material.ID), http.StatusNoContent)

	answer := h.buildAnswer(t, fixture.token, "", basketBuildJSON(t, entry.ID))

	if answer.status != http.StatusNotFound || code(t, answer) != "not_found" {
		t.Fatalf("a build naming a deleted material answered %s", describe(answer))
	}
	if h.countRows(t, tutorTemplates, fixture.tutor.String()) != 0 {
		t.Error("a refused build created a template")
	}
}

func TestTutorPurgeRemovesTheBasket(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	fixture := h.basketFixture(t)
	shared := h.textTask(t, 92, bankPlainPlace, domain.SharedTaskListed, "Kept")
	h.basketAdded(t, fixture.token, sharedPick(shared))
	own := h.createBankTask(t, fixture.token, "Own", nil, bankPlainPlace, instructionBlock(blockID(92, 2), "Own"))
	h.basketAdded(t, fixture.token, ownPick(own.ID))
	h.mustAnswer(t, h.deleteMe(t, fixture.token, accountPassword), http.StatusNoContent)
	h.at(t, authStart.Add(domain.DeletedAccountRetention+time.Hour))

	h.tick(t)
	h.tick(t)

	if count := h.countRows(t, tutorBasketEntries, fixture.tutor.String()); count != 0 {
		t.Errorf("%d basket entries survived the purge", count)
	}
	if h.countRows(t, "SELECT count(id) FROM bank_tasks WHERE tutor_id = $1::uuid", fixture.tutor.String()) != 0 {
		t.Error("the purge kept the own task")
	}
	if h.countRows(t, "SELECT count(id) FROM shared_tasks WHERE id = $1::uuid", shared) != 1 {
		t.Error("the purge removed the shared task")
	}
}

type tutorExportBasketEntry struct {
	Position   int32                `json:"position"`
	Bank       string               `json:"bank"`
	TaskID     string               `json:"task_id"`
	Title      *string              `json:"title"`
	Subject    *bankNodeNameJSON    `json:"subject"`
	Section    *bankNodeNameJSON    `json:"section"`
	Topic      *bankNodeNameJSON    `json:"topic"`
	SourceName *string              `json:"source_name"`
	Blocks     *[]templateBlockJSON `json:"blocks"`
}

type bankNodeNameJSON struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

func TestTutorExportHoldsTheBasket(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	h.seedBankTaxonomy(t)
	owner := h.exportAccountAs(t, domain.RoleTutor, 1, tutorEmail)
	other := h.exportAccountAs(t, domain.RoleTutor, 2, newcomerEmail)
	shared := h.listedSharedTask(t, 93, 1, bankPlainPlace, sharedChoiceBlock(93))
	own := h.createBankTask(t, owner.token, "Own basket task", nil, bankPlainPlace, instructionBlock(blockID(93, 5), "Read"))
	unlisted := h.textTask(t, 94, bankPlainPlace, domain.SharedTaskListed, "Unlisted")
	h.basketAdded(t, owner.token, ownPick(own.ID))
	h.basketAdded(t, owner.token, sharedPick(shared))
	h.basketAdded(t, owner.token, sharedPick(unlisted))
	h.basketAdded(t, other.token, sharedPick(unlisted))
	h.setSharedTaskState(t, unlisted, domain.SharedTaskUnlisted)

	_, archive := h.tutorArchiveOf(t, h.signedInAgain(t, owner))

	exported := decodedItems[tutorExportBasketEntry](t, archive.tutor.BankBasket)
	if len(exported) != 2 || exported[0].Bank != "own" || exported[0].TaskID != own.ID || exported[0].Title == nil ||
		*exported[0].Title != "Own basket task" || exported[0].Subject != nil {
		t.Fatalf("the data copy holds the basket %+v", exported)
	}
	if exported[1].Bank != "shared" || exported[1].TaskID != shared || exported[1].Title != nil || exported[1].Topic == nil ||
		exported[1].Topic.Name != "Equations" || exported[1].SourceName == nil || *exported[1].SourceName != fixtureSourceName || exported[1].Blocks != nil {
		t.Fatalf("the shared basket entry is %+v", exported[1])
	}
	if row := archive.rowStartingWith("Basket", "2"); cellAt(row, 1) != "shared" || cellAt(row, 2) != "" || cellAt(row, 3) != "Maths" ||
		cellAt(row, 5) != "Equations" || cellAt(row, 6) != fixtureSourceName {
		t.Errorf("the Basket sheet holds %q", row)
	}
	if held := archive.heldTexts("Capital?", "Paris"); len(held) != 0 {
		t.Errorf("the export holds the shared task's content %v", held)
	}
}

type builtPicture struct {
	owner   exportAccount
	picture string
	build   string
	issue   string
}

func (h *authHarness) builtPicture(t *testing.T) builtPicture {
	t.Helper()
	h.seedBankTaxonomy(t)
	owner := h.exportAccountAs(t, domain.RoleTutor, 1, tutorEmail)
	card := h.linkedCard(t, owner.id, 10, domain.RelationshipActive)
	picture := bankImportPictureID(95)
	h.listedSharedTask(t, 95, 1, bankPlainPlace, imageQuestion(blockID(95, 1), picture))
	h.bindBankImportPicture(t, sharedTaskID(95), picture, "image-1.png")
	entry := h.basketAdded(t, owner.token, sharedPick(sharedTaskID(95)))
	build := h.built(t, owner.token, basketBuildJSON(t, entry.ID))
	issue := h.issued(t, owner.token, issueJSON(build.ID, toCard(card)))
	return builtPicture{owner: owner, picture: picture, build: build.ID, issue: issue.ID}
}

func TestOperatorPicturesKeepTheirGeneratedNamesThroughABuild(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name    string
		address func(t *testing.T, h *authHarness, built builtPicture) downloadAddress
	}{
		{"the copy", func(t *testing.T, h *authHarness, built builtPicture) downloadAddress {
			_, address := h.addressOf(t, built.owner.token, built.picture, "?ref=template:"+built.build+"&disposition=attachment")
			return address
		}},
		{"the student's snapshot", func(t *testing.T, h *authHarness, built builtPicture) downloadAddress {
			_, address := h.addressOf(t, h.studentToken(t, 10), built.picture, "?ref=issue_snapshot:"+built.issue+"&disposition=attachment")
			return address
		}},
	}
	for _, download := range cases {
		t.Run(download.name, func(t *testing.T) {
			t.Parallel()
			h := newUploadHarness(t)
			address := download.address(t, h, h.builtPicture(t))

			served := h.fetch(t, address.URL, nil)

			if served.status != http.StatusOK || !strings.Contains(served.headers.Get("Content-Disposition"), `filename="image-1.png"`) {
				t.Errorf("the download answered %s with Content-Disposition %q", describe(served), served.headers.Get("Content-Disposition"))
			}
		})
	}
}

func TestTheExportKeepsAnOperatorPicturesGeneratedNameThroughABuild(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	built := h.builtPicture(t)

	_, archive := h.tutorArchiveOf(t, h.signedInAgain(t, built.owner))

	index := slices.IndexFunc(archive.tutor.Files, func(file schemas.TutorExportFileEntry) bool { return strings.Contains(file.Path, built.picture) })
	if index < 0 || archive.tutor.Files[index].Filename != "image-1.png" {
		t.Errorf("the export's file entries are %+v", archive.tutor.Files)
	}
}
