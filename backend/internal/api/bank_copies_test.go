package api_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/domain"
)

const (
	templateLink = string(domain.BankLinkTemplate)
	taskLink     = string(domain.BankLinkBankTask)
)

type copyFixture struct {
	tutor    domain.UserID
	token    string
	shared   string
	template templateBody
}

func (h *authHarness) copyFixture(t *testing.T, group byte, blocks ...templateBlockJSON) copyFixture {
	t.Helper()
	h.seedBankTaxonomy(t)
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	if blocks == nil {
		blocks = []templateBlockJSON{sharedChoiceBlock(group), instructionBlock(blockID(group, 2), "Read")}
	}
	shared := h.listedSharedTask(t, group, 1, bankPlainPlace, blocks...)
	template := h.createTemplate(t, token, "Quiz", nil)
	return copyFixture{tutor: tutor, token: token, shared: shared, template: template}
}

func (h *authHarness) pickedFixture(t *testing.T, group byte, blocks ...templateBlockJSON) (copyFixture, templateBody) {
	t.Helper()
	fixture := h.copyFixture(t, group, blocks...)
	return fixture, h.picked(t, fixture.token, fixture.template.ID, fixture.template.Version, sharedPick(fixture.shared))
}

func copiedOptionIDs(block templateBlockJSON) []string {
	if block.Options == nil {
		return nil
	}
	ids := []string{}
	for _, option := range *block.Options {
		ids = append(ids, option.ID)
	}
	return ids
}

func TestBankPicksCopySharedBlocksWithFreshIdentifiersAndLinks(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.copyFixture(t, 61)

	answer := h.pickAnswer(t, fixture.token, fixture.template.ID, picksJSON(t, 1, sharedPick(fixture.shared)))

	h.mustAnswer(t, answer, http.StatusOK)
	picked := decodeLibrary[templateBody](t, answer)
	if len(picked.Blocks) != 2 || picked.Version != 2 {
		t.Fatalf("the picked template is %+v", picked)
	}
	for index, block := range picked.Blocks {
		if block.SourceTopicID == nil || *block.SourceTopicID != bankTopic {
			t.Errorf("the copied block %d lacks its shared topic", index)
		}
		if block.ID == blockID(61, byte(index+1)) || !block.BankLinked || block.SourceName == nil || *block.SourceName != fixtureSourceName {
			t.Errorf("the copied block %d is %+v", index, block)
		}
	}
	if options := copiedOptionIDs(picked.Blocks[0].templateBlockJSON); len(options) != 2 || slices.Contains(options, optionID(61, 1)) ||
		slices.Contains(options, optionID(61, 2)) {
		t.Errorf("the copied options kept the shared identifiers: %v", options)
	}
	if h.liveLinks(t, templateLink, picked.ID) != 2 || h.copyKeys(t, templateLink, picked.ID) != 1 {
		t.Error("the pick did not hold one link per copied block and one key per scored block")
	}
}

func TestTemplateOmitsSourceTopicForUnverifiedOwner(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture, picked := h.pickedFixture(t, 61)
	h.exec2(t, "UPDATE users SET state = 'unverified', email_verified_at = NULL, unverified_since = $2 WHERE id = $1::uuid",
		fixture.tutor.String(), h.now(t).Format(time.RFC3339Nano))
	token := h.relogin(t, tutorEmail)

	answer := h.templateAnswer(t, token, picked.ID, "")

	h.mustAnswer(t, answer, http.StatusOK)
	current := decodeLibrary[templateBody](t, answer)
	if len(current.Blocks) != 2 || !current.Blocks[0].BankLinked || strings.Contains(answer.body, "source_topic_id") {
		t.Error("an unverified owner must see the link without the shared topic")
	}
}

func TestTemplateOmitsSourceTopicAfterTakedown(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture, picked := h.pickedFixture(t, 61)
	h.takeDownShared(t, fixture.shared, domain.SharedTaskTakedownOrdinary)

	answer := h.templateAnswer(t, fixture.token, picked.ID, "")

	h.mustAnswer(t, answer, http.StatusOK)
	current := decodeLibrary[templateBody](t, answer)
	if len(current.Blocks) != 2 || !current.Blocks[0].BankLinked || strings.Contains(answer.body, "source_topic_id") {
		t.Error("a taken-down source must keep its link without a topic hint")
	}
}

func TestBankPicksConflictOnAStaleVersion(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.copyFixture(t, 62)

	answer := h.pickAnswer(t, fixture.token, fixture.template.ID, picksJSON(t, 7, sharedPick(fixture.shared)))

	if answer.status != http.StatusConflict || code(t, answer) != "conflict" {
		t.Fatalf("a stale pick answered %s", describe(answer))
	}
	if h.liveLinks(t, templateLink, fixture.template.ID) != 0 || h.countRows(t, "SELECT count(id) FROM templates WHERE id = $1::uuid AND version = 1",
		fixture.template.ID) != 1 {
		t.Error("a refused pick changed the template")
	}
}

func TestBankPicksPastTwentyAreRefused(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.copyFixture(t, 63)
	picks := make([]bankPickJSON, 0, domain.BankPicksMax+1)
	for range domain.BankPicksMax + 1 {
		picks = append(picks, sharedPick(fixture.shared))
	}

	answer := h.pickAnswer(t, fixture.token, fixture.template.ID, picksJSON(t, 1, picks...))

	if path, field := fieldOf(t, answer); path != "body.picks" || field != "too_many" {
		t.Fatalf("21 picks answered %s at %s", field, path)
	}
}

func TestBankPicksBeyondOneHundredBlocksAreRefused(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.copyFixture(t, 64)
	blocks := make([]templateBlockJSON, 0, domain.TemplateMaxBlocks-1)
	for index := range domain.TemplateMaxBlocks - 1 {
		blocks = append(blocks, instructionBlock(blockID(65, byte(index+1)), "Read"))
	}
	full := h.createTemplate(t, fixture.token, "Full", nil, blocks...)

	answer := h.pickAnswer(t, fixture.token, full.ID, picksJSON(t, full.Version, sharedPick(fixture.shared)))

	if path, field := fieldOf(t, answer); path != "body" || field != "too_many" {
		t.Fatalf("a pick past 100 blocks answered %s at %s", field, path)
	}
	if h.liveLinks(t, templateLink, full.ID) != 0 || h.countRows(t, "SELECT count(id) FROM templates WHERE id = $1::uuid AND version = 1", full.ID) != 1 {
		t.Error("a refused pick changed the template")
	}
}

func TestBankPicksOfAnUnlistedSharedTaskAreNotFound(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.copyFixture(t, 66)
	h.setSharedTaskState(t, fixture.shared, domain.SharedTaskTakenDown)

	answer := h.pickAnswer(t, fixture.token, fixture.template.ID, picksJSON(t, 1, sharedPick(fixture.shared)))

	if answer.status != http.StatusNotFound || code(t, answer) != "not_found" {
		t.Fatalf("a pick of a taken down task answered %s", describe(answer))
	}
}

func TestBankPicksFromTheOwnBankCarryItsLinks(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.copyFixture(t, 67)
	own := h.copiedShared(t, fixture.token, fixture.shared)

	picked := h.picked(t, fixture.token, fixture.template.ID, 1, ownPick(own.ID))

	if len(picked.Blocks) != 2 || !picked.Blocks[0].BankLinked || picked.Blocks[0].ID == own.Blocks[0].ID {
		t.Fatalf("the own pick is %+v", picked.Blocks)
	}
	if h.liveLinks(t, templateLink, picked.ID) != 2 || h.copyKeys(t, templateLink, picked.ID) != 1 {
		t.Error("the own pick did not carry the task's links and key")
	}
	if warned := h.bankWarningOf(t, fixture.token, picked.ID); !slices.Equal(warned, []string{picked.Blocks[0].ID}) {
		t.Errorf("the own pick's remapped key warns about %v", warned)
	}
}

func TestCopyingASharedTaskIntoTheOwnBankLinksEveryBlock(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.copyFixture(t, 68)

	answer := h.copySharedAnswer(t, fixture.token, fixture.shared, nil)

	h.mustAnswer(t, answer, http.StatusCreated)
	task := decodeLibrary[bankTaskBody](t, answer)
	if task.Title != "Capital?" || task.Topic.ID != bankTopic || len(task.Blocks) != 2 || !slices.Equal(task.SourceNames, []string{fixtureSourceName}) {
		t.Fatalf("the copied task is %+v", task)
	}
	if task.Blocks[0].ID == blockID(68, 1) || !task.Blocks[0].BankLinked || !task.Blocks[1].BankLinked {
		t.Errorf("the copied blocks are %+v", task.Blocks)
	}
	if h.liveLinks(t, taskLink, task.ID) != 2 || h.copyKeys(t, taskLink, task.ID) != 1 {
		t.Error("the copy did not link every block")
	}
}

func TestSaveToBankKeepsTheBlocksLink(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture, picked := h.pickedFixture(t, 69)

	answer := h.saveToBankAnswer(t, fixture.token, picked.ID, picked.Blocks[0].ID, blockToBankJSONOf(t, "Saved", nil, bankPlainPlace))

	h.mustAnswer(t, answer, http.StatusCreated)
	task := decodeLibrary[bankTaskBody](t, answer)
	if task.Title != "Saved" || len(task.Blocks) != 1 || !task.Blocks[0].BankLinked || task.Blocks[0].ID == picked.Blocks[0].ID {
		t.Fatalf("the saved task is %+v", task)
	}
	if task.Blocks[0].SourceTopicID != nil {
		t.Error("a saved own task exposed the template hint")
	}
	if h.liveLinks(t, taskLink, task.ID) != 1 || h.copyKeys(t, taskLink, task.ID) != 1 {
		t.Error("the saved block lost its link or key")
	}
}

func TestACopyCarryingALinkToALegallyTakenDownTaskIsRefused(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.copyFixture(t, 70)
	own := h.copiedShared(t, fixture.token, fixture.shared)
	h.takeDownShared(t, fixture.shared, domain.SharedTaskTakedownLegal)

	answer := h.duplicateBankTask(t, fixture.token, own.ID, "Copy", nil)

	if answer.status != http.StatusConflict || code(t, answer) != "conflict" {
		t.Fatalf("a copy holding a legally taken down link answered %s", describe(answer))
	}
	if h.countRows(t, "SELECT count(id) FROM bank_tasks WHERE tutor_id = $1::uuid", fixture.tutor.String()) != 1 {
		t.Error("a refused copy created a task")
	}
}

func TestAnOrdinaryTakedownDoesNotStopACopyCarryingItsLink(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.copyFixture(t, 71)
	own := h.copiedShared(t, fixture.token, fixture.shared)
	h.takeDownShared(t, fixture.shared, domain.SharedTaskTakedownOrdinary)

	answer := h.duplicateBankTask(t, fixture.token, own.ID, "Copy", nil)

	h.mustAnswer(t, answer, http.StatusCreated)
	duplicate := decodeLibrary[bankTaskBody](t, answer)
	if h.liveLinks(t, taskLink, duplicate.ID) != 2 || h.copyKeys(t, taskLink, duplicate.ID) != 1 {
		t.Error("the duplicate did not copy the links of an ordinarily taken down task")
	}
}

func TestATemplateSaveKeepsTheLinkOfAChangedBlock(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture, picked := h.pickedFixture(t, 72)
	blocks := blocksOfBody(picked)
	blocks[0].Prompt = text("Capital of France?")
	h.nextSecond(t)

	saved := h.saveTemplate(t, fixture.token, picked.ID, saveJSON(t, "Quiz", picked.Version, saveA, blocks...))

	if !saved.Blocks[0].BankLinked || !saved.Blocks[1].BankLinked || h.liveLinks(t, templateLink, picked.ID) != 2 {
		t.Fatalf("the save dropped a link: %+v", saved.Blocks)
	}
}

func TestATemplateSaveMarksTheLinkOfARemovedBlockRemoved(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture, picked := h.pickedFixture(t, 73)
	h.nextSecond(t)

	saved := h.saveTemplate(t, fixture.token, picked.ID, saveJSON(t, "Quiz", picked.Version, saveA, blocksOfBody(picked)[1]))

	if len(saved.Blocks) != 1 || h.liveLinks(t, templateLink, picked.ID) != 1 || h.removedLinks(t, templateLink, picked.ID) != 1 ||
		h.copyKeys(t, templateLink, picked.ID) != 1 {
		t.Fatal("the removed block's link was not marked removed with its key kept")
	}
}

func TestReAddingARemovedBlockRestoresItsLinkAndKey(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture, picked := h.pickedFixture(t, 74)
	blocks := blocksOfBody(picked)
	h.nextSecond(t)
	removed := h.saveTemplate(t, fixture.token, picked.ID, saveJSON(t, "Quiz", picked.Version, saveA, blocks[1]))
	h.at(t, h.now(t).Add(domain.BankLinkWindow-time.Hour))
	token := h.relogin(t, tutorEmail)

	restored := h.saveTemplate(t, token, picked.ID, saveJSON(t, "Quiz", removed.Version, saveB, blocks...))

	if !restored.Blocks[0].BankLinked || h.liveLinks(t, templateLink, picked.ID) != 2 || h.removedLinks(t, templateLink, picked.ID) != 0 {
		t.Fatalf("the re-added block did not get its link back: %+v", restored.Blocks)
	}
	if warned := h.bankWarningOf(t, token, picked.ID); !slices.Equal(warned, []string{blocks[0].ID}) {
		t.Errorf("the restored block's key warns about %v", warned)
	}
}

func TestLinkFromGivesTheNewBlockTheLinkAndKey(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture, picked := h.pickedFixture(t, 75, shortTextBlock(75), instructionBlock(blockID(75, 2), "Read"))
	blocks := blocksOfBody(picked)
	duplicate := blocks[0]
	duplicate.ID = blockID(75, 9)
	duplicate.LinkFrom = text(strings.ToUpper(blocks[0].ID))
	h.nextSecond(t)

	saved := h.saveTemplate(t, fixture.token, picked.ID, saveJSON(t, "Quiz", picked.Version, saveA, blocks[0], duplicate))

	if len(saved.Blocks) != 2 || !saved.Blocks[1].BankLinked || h.liveLinks(t, templateLink, picked.ID) != 2 || h.copyKeys(t, templateLink, picked.ID) != 2 {
		t.Fatalf("the duplicated block did not inherit the link: %+v", saved.Blocks)
	}
	if topic := saved.Blocks[1].SourceTopicID; topic == nil || *topic != bankTopic {
		t.Error("the duplicated block did not inherit the source topic")
	}
	if warned := h.bankWarningOf(t, fixture.token, picked.ID); !slices.Equal(warned, []string{blocks[0].ID, blockID(75, 9)}) {
		t.Errorf("the inherited key warns about %v", warned)
	}
}

func TestLinkFromNamingAnUnlinkedBlockIsRefused(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.copyFixture(t, 76)
	template := h.createTemplate(t, fixture.token, "Plain", nil, instructionBlock(blockID(76, 5), "Read"))
	copied := instructionBlock(blockID(76, 6), "Read again")
	copied.LinkFrom = text(blockID(76, 5))
	h.nextSecond(t)

	answer := h.saveTemplateAnswer(t, fixture.token, template.ID, saveJSON(t, "Plain", template.Version, saveA, instructionBlock(blockID(76, 5), "Read"), copied))

	if path, field := fieldOf(t, answer); path != "body.blocks[1].link_from" || field != "invalid" {
		t.Fatalf("a link_from naming an unlinked block answered %s at %s", field, path)
	}
	if h.liveLinks(t, templateLink, template.ID) != 0 {
		t.Error("a refused link_from created a link")
	}
}

func TestATemplateDuplicateCopiesEveryLinkWithItsKey(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture, picked := h.pickedFixture(t, 77)
	h.nextSecond(t)
	h.saveTemplate(t, fixture.token, picked.ID, saveJSON(t, "Quiz", picked.Version, saveA, blocksOfBody(picked)[0]))

	answer := h.duplicateTemplate(t, fixture.token, picked.ID, "Copy", nil)

	h.mustAnswer(t, answer, http.StatusCreated)
	duplicate := decodeLibrary[templateBody](t, answer)
	if !duplicate.Blocks[0].BankLinked || h.liveLinks(t, templateLink, duplicate.ID) != 1 || h.removedLinks(t, templateLink, duplicate.ID) != 1 ||
		h.copyKeys(t, templateLink, duplicate.ID) != 1 {
		t.Fatal("the duplicate did not copy every link, live and removed, with its key")
	}
}

func TestBankPicksReferenceOperatorPicturesWithoutACharge(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	picture := bankImportPictureID(78)
	pictured := sharedChoiceBlock(78)
	pictured.ImageIDs = textList(picture)
	fixture := h.copyFixture(t, 78, pictured)
	h.bindBankImportPicture(t, fixture.shared, picture, "image-1.png")

	picked := h.picked(t, fixture.token, fixture.template.ID, 1, sharedPick(fixture.shared))

	if len(picked.Blocks[0].Images) != 1 || picked.Blocks[0].Images[0].AttachmentID != picture || h.templateReferences(t, picked.ID) != 1 {
		t.Fatalf("the picked picture is %+v", picked.Blocks[0].Images)
	}
	if h.countRows(t, "SELECT count(attachment_id) FROM quota_charges WHERE attachment_id = $1::uuid", picture) != 0 {
		t.Error("the operator picture was charged to the tutor")
	}
	if h.countRows(t, "SELECT count(id) FROM attachments WHERE id = $1::uuid AND filename = 'image-1.png'", picture) != 1 {
		t.Error("the operator picture lost its generated name")
	}
}

func TestResendingAReferencedOperatorPictureSucceeds(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	picture := bankImportPictureID(79)
	pictured := sharedChoiceBlock(79)
	pictured.ImageIDs = textList(picture)
	fixture := h.copyFixture(t, 79, pictured)
	h.bindBankImportPicture(t, fixture.shared, picture, "image-1.png")
	picked := h.picked(t, fixture.token, fixture.template.ID, 1, sharedPick(fixture.shared))
	h.nextSecond(t)

	answer := h.saveTemplateAnswer(t, fixture.token, picked.ID, saveJSON(t, "Quiz", picked.Version, saveA, blocksOfBody(picked)...))

	h.mustAnswer(t, answer, http.StatusOK)
	if h.templateReferences(t, picked.ID) != 1 {
		t.Error("the resent picture lost its reference")
	}
}

func TestASaveNamingAnUnreferencedOperatorPictureIsNotFound(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	picture := bankImportPictureID(80)
	pictured := sharedChoiceBlock(80)
	pictured.ImageIDs = textList(picture)
	fixture := h.copyFixture(t, 80, pictured)
	h.bindBankImportPicture(t, fixture.shared, picture, "image-1.png")
	h.nextSecond(t)

	answer := h.saveTemplateAnswer(t, fixture.token, fixture.template.ID, saveJSON(t, "Quiz", 1, saveA, pictured))

	if answer.status != http.StatusNotFound || code(t, answer) != "not_found" {
		t.Fatalf("a save naming an unreferenced operator picture answered %s", describe(answer))
	}
}

func TestRemovingATemplatesLastReferenceKeepsASharedPicture(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	picture := bankImportPictureID(81)
	pictured := sharedChoiceBlock(81)
	pictured.ImageIDs = textList(picture)
	fixture := h.copyFixture(t, 81, pictured)
	h.bindBankImportPicture(t, fixture.shared, picture, "image-1.png")
	picked := h.picked(t, fixture.token, fixture.template.ID, 1, sharedPick(fixture.shared))
	h.nextSecond(t)

	h.saveTemplate(t, fixture.token, picked.ID, saveJSON(t, "Quiz", picked.Version, saveA))

	if h.templateReferences(t, picked.ID) != 0 || h.uploadState(t, picture) != "bound" {
		t.Fatalf("the shared picture is %s after the template dropped it", h.uploadState(t, picture))
	}
	if h.countRows(t, "SELECT count(id) FROM outbox WHERE lane = 'storage_delete' AND payload::text LIKE '%' || $1 || '%'", picture) != 0 {
		t.Error("the shared picture was queued for deletion")
	}
}

type warningCase struct {
	name   string
	block  templateBlockJSON
	change func(*templateBlockJSON)
	warned bool
}

func multipleChoiceBlock(group byte, scoring string) templateBlockJSON {
	options := []templateOptionJSON{
		{ID: optionID(group, 1), Text: "Two", Correct: flag(true)}, {ID: optionID(group, 2), Text: "Three", Correct: flag(true)},
		{ID: optionID(group, 3), Text: "Four", Correct: flag(false)},
	}
	return templateBlockJSON{ID: blockID(group, 1), Type: string(domain.BlockMultipleChoice), Prompt: text("Primes?"), Options: &options,
		Scoring: text(scoring), Points: points(2)}
}

func shortTextBlock(group byte) templateBlockJSON {
	return templateBlockJSON{ID: blockID(group, 1), Type: string(domain.BlockShortText), Prompt: text("Animal?"), AcceptedAnswers: textList("кошка"),
		Points: points(1)}
}

func shortNumberBlock(group byte) templateBlockJSON {
	return templateBlockJSON{ID: blockID(group, 1), Type: string(domain.BlockShortNumber), Prompt: text("Half of seven?"), Value: text("3.5"),
		Tolerance: text("0.1"), Points: points(1)}
}

func markCorrect(flags ...bool) func(*templateBlockJSON) {
	return func(block *templateBlockJSON) {
		for index := range *block.Options {
			(*block.Options)[index].Correct = flag(flags[index])
		}
	}
}

func unchanged(*templateBlockJSON) {}

func TestBankWarningListsCopiedBlocksWhileTheSharedKeyEarnsPoints(t *testing.T) {
	t.Parallel()
	cases := []warningCase{
		{"an unchanged single choice", sharedChoiceBlock(82), unchanged, true},
		{"a single choice with another correct option", sharedChoiceBlock(82), markCorrect(false, true), false},
		{"an unchanged all or nothing multiple choice", multipleChoiceBlock(82, "all_or_nothing"), unchanged, true},
		{"an all or nothing multiple choice with one more correct option", multipleChoiceBlock(82, "all_or_nothing"), markCorrect(true, true, true), false},
		{"a partial multiple choice with one more correct option", multipleChoiceBlock(82, "partial"), markCorrect(true, true, true), true},
		{"a partial multiple choice with only another correct option", multipleChoiceBlock(82, "partial"), markCorrect(false, false, true), false},
		{"an unchanged short text", shortTextBlock(82), unchanged, true},
		{"a short text with one more accepted answer", shortTextBlock(82), func(block *templateBlockJSON) {
			block.AcceptedAnswers = textList("кошка", "кот")
		}, true},
		{"a short text with another accepted answer", shortTextBlock(82), func(block *templateBlockJSON) { block.AcceptedAnswers = textList("собака") }, false},
		{"a short number with a wider tolerance", shortNumberBlock(82), func(block *templateBlockJSON) { block.Tolerance = text("0.5") }, true},
		{"a short number with another value", shortNumberBlock(82), func(block *templateBlockJSON) { block.Value = text("7") }, false},
		{"a choice turned into a long text", sharedChoiceBlock(82), func(block *templateBlockJSON) {
			*block = templateBlockJSON{ID: block.ID, Type: string(domain.BlockLongText), Prompt: text("Explain"), MaxLength: points(2000), Points: points(1)}
		}, false},
	}
	for _, warning := range cases {
		t.Run(warning.name, func(t *testing.T) {
			t.Parallel()
			h := newFlowHarness(t)
			fixture, picked := h.pickedFixture(t, 82, warning.block)
			blocks := blocksOfBody(picked)
			warning.change(&blocks[0])
			h.nextSecond(t)
			h.saveTemplate(t, fixture.token, picked.ID, saveJSON(t, "Quiz", picked.Version, saveA, blocks...))

			warned := h.bankWarningOf(t, fixture.token, picked.ID)

			if listed := slices.Equal(warned, []string{blocks[0].ID}); listed != warning.warned {
				t.Fatalf("the warning lists %v", warned)
			}
		})
	}
}

func TestAnIssuedSnapshotOfALinkedTemplateCarriesNoLink(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	parties := h.activeStudentInAGroup(t)
	shared := h.listedSharedTask(t, 83, 1, bankPlainPlace, sharedChoiceBlock(83))
	template := h.createTemplate(t, parties.tutorToken, "Quiz", nil)
	picked := h.picked(t, parties.tutorToken, template.ID, 1, sharedPick(shared))

	issue := h.issued(t, parties.tutorToken, issueJSONWith(picked.ID, toGroup(parties.group.ID), nil, nil, string(domain.AnswerPolicyAfterCheck)))

	var snapshot string
	if err := h.database.Pool.QueryRow(t.Context(), "SELECT snapshot::text FROM issues WHERE id = $1::uuid", issue.ID).Scan(&snapshot); err != nil {
		t.Fatal(err)
	}
	student := h.submissionAnswer(t, parties.studentToken, submissionOf(t, h, issue.ID, parties.student)).body
	tutor := h.issueDetailAnswer(t, parties.tutorToken, issue.ID).body
	for name, body := range map[string]string{"the snapshot": snapshot, "the student's work": student, "the tutor's issue": tutor} {
		for _, mark := range []string{"bank_linked", "source_name", "source_topic_id", fixtureSourceName, shared} {
			if strings.Contains(body, mark) {
				t.Errorf("%s carries %q", name, mark)
			}
		}
	}
}

func TestBankLinkExpiryDeletesLinksRemovedOverThirtyDaysAgo(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture, old := h.pickedFixture(t, 84)
	recent := h.picked(t, fixture.token, h.createTemplate(t, fixture.token, "Recent", nil).ID, 1, sharedPick(fixture.shared))
	h.nextSecond(t)
	h.saveTemplate(t, fixture.token, old.ID, saveJSON(t, "Quiz", old.Version, saveA))
	h.at(t, h.now(t).Add(2*24*time.Hour))
	h.saveTemplate(t, h.relogin(t, tutorEmail), recent.ID, saveJSON(t, "Recent", recent.Version, saveA))
	h.at(t, h.now(t).Add(domain.BankLinkWindow-24*time.Hour))

	h.tick(t)

	if h.removedLinks(t, templateLink, old.ID) != 0 || h.copyKeys(t, templateLink, old.ID) != 0 {
		t.Error("links removed more than 30 days ago survived the expiry")
	}
	if h.removedLinks(t, templateLink, recent.ID) != 2 || h.copyKeys(t, templateLink, recent.ID) != 1 {
		t.Error("the expiry deleted links removed less than 30 days ago")
	}
	if !strings.Contains(h.logs.String(), `"job":"bank.link_expiry","result":"ok","batch_size":2`) {
		t.Error("no job.run record of the link expiry counts the two deleted links")
	}
}

func TestTutorExportNamesTheSourcesOfLinkedBlocks(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	h.seedBankTaxonomy(t)
	owner := h.exportAccountAs(t, domain.RoleTutor, 1, tutorEmail)
	shared := h.listedSharedTask(t, 85, 1, bankPlainPlace, sharedChoiceBlock(85))
	h.copiedShared(t, owner.token, shared)

	_, archive := h.tutorArchiveOf(t, h.signedInAgain(t, owner))

	row := archive.rowStartingWith("Bank tasks", "Capital?")
	if cellAt(row, 9) != fixtureSourceName {
		t.Errorf("the Bank tasks sheet holds %q", row)
	}
	if held := archive.heldTexts("bank_linked"); len(held) == 0 {
		t.Error("the export's bank_tasks blocks do not mark the linked blocks as GET /bank/own/tasks/{id} does")
	}
}

func TestTutorPurgeRemovesSourceLinks(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	h.seedBankTaxonomy(t)
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	shared := h.listedSharedTask(t, 86, 1, bankPlainPlace, sharedChoiceBlock(86))
	h.copiedShared(t, token, shared)
	template := h.createTemplate(t, token, "Quiz", nil)
	h.picked(t, token, template.ID, 1, sharedPick(shared))
	h.mustAnswer(t, h.deleteMe(t, token, accountPassword), http.StatusNoContent)
	h.at(t, authStart.Add(domain.DeletedAccountRetention+time.Hour))

	h.tick(t)
	h.tick(t)

	if count := h.countRows(t, "SELECT count(block_id) FROM bank_source_links WHERE tutor_id = $1::uuid", tutor.String()); count != 0 {
		t.Errorf("%d source links survived the purge", count)
	}
	if h.countRows(t, "SELECT count(block_id) FROM bank_copy_keys WHERE item_kind <> $1", "none") != 0 {
		t.Error("copy keys survived the purge")
	}
	if h.countRows(t, "SELECT count(id) FROM shared_tasks WHERE id = $1::uuid", shared) != 1 {
		t.Error("the purge removed the shared task")
	}
}
