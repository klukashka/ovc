package api_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"

	"ovc/backend/internal/domain"
)

const tutorCopyState = `SELECT (SELECT count(block_id) FROM bank_source_links WHERE tutor_id = $1::uuid AND removed_at IS NULL)
    + 1000 * (SELECT count(id) FROM bank_tasks WHERE tutor_id = $1::uuid)
    + 1000000 * (SELECT coalesce(sum(version), 0) FROM templates WHERE tutor_id = $1::uuid AND deleted_at IS NULL)`

type scopeCase struct {
	name    string
	arrange func(t *testing.T, h *authHarness, fixture copyFixture, intruder string) (response, func() response)
}

type takedownCopyCase struct {
	name    string
	arrange func(t *testing.T, h *authHarness, fixture copyFixture, picked templateBody) func() response
}

func (h *authHarness) intruderToken(t *testing.T) string {
	t.Helper()
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 2, "another-tutor@example.org")
	return token
}

func freshOptions(block templateBlockJSON, group byte) templateBlockJSON {
	options := slices.Clone(*block.Options)
	for index := range options {
		options[index].ID = optionID(group, byte(index+4))
	}
	block.Options = &options
	return block
}

func TestLinkFromCarriesAChoiceKeyOntoTheNewBlocksOptions(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name  string
		block templateBlockJSON
	}{
		{"a single choice", sharedChoiceBlock(91)},
		{"a multiple choice", multipleChoiceBlock(91, "all_or_nothing")},
	}
	for _, choice := range cases {
		t.Run(choice.name, func(t *testing.T) {
			t.Parallel()
			h := newFlowHarness(t)
			fixture, picked := h.pickedFixture(t, 91, choice.block)
			blocks := blocksOfBody(picked)
			duplicate := freshOptions(blocks[0], 91)
			duplicate.ID = blockID(91, 9)
			duplicate.LinkFrom = text(blocks[0].ID)
			h.nextSecond(t)
			h.saveTemplate(t, fixture.token, picked.ID, saveJSON(t, "Quiz", picked.Version, saveA, blocks[0], duplicate))

			warned := h.bankWarningOf(t, fixture.token, picked.ID)

			if !slices.Equal(warned, []string{blocks[0].ID, blockID(91, 9)}) {
				t.Fatalf("the duplicated choice block's inherited key warns about %v", warned)
			}
		})
	}
}

func TestCopiesNamingAnotherTutorsItemsAnswerAsRandomOnes(t *testing.T) {
	t.Parallel()
	cases := []scopeCase{
		{"a pick of another tutor's own task", func(t *testing.T, h *authHarness, fixture copyFixture, intruder string) (response, func() response) {
			theirs := h.copiedShared(t, intruder, fixture.shared)
			random := h.pickAnswer(t, fixture.token, fixture.template.ID, picksJSON(t, 1, ownPick(randomCardID)))
			return random, func() response {
				return h.pickAnswer(t, fixture.token, fixture.template.ID, picksJSON(t, 1, ownPick(theirs.ID)))
			}
		}},
		{"a pick of a deleted own task", func(t *testing.T, h *authHarness, fixture copyFixture, _ string) (response, func() response) {
			deleted := h.copiedShared(t, fixture.token, fixture.shared)
			h.mustAnswer(t, h.deleteBankTask(t, fixture.token, deleted.ID), http.StatusNoContent)
			random := h.pickAnswer(t, fixture.token, fixture.template.ID, picksJSON(t, 1, ownPick(randomCardID)))
			return random, func() response {
				return h.pickAnswer(t, fixture.token, fixture.template.ID, picksJSON(t, 1, ownPick(deleted.ID)))
			}
		}},
		{"a shared copy into another tutor's folder", func(t *testing.T, h *authHarness, fixture copyFixture, intruder string) (response, func() response) {
			folder := h.createFolder(t, intruder, "Theirs", nil).ID
			random := randomCardID
			answer := h.copySharedAnswer(t, fixture.token, fixture.shared, &random)
			return answer, func() response { return h.copySharedAnswer(t, fixture.token, fixture.shared, &folder) }
		}},
		{"a save to bank into another tutor's folder", func(t *testing.T, h *authHarness, fixture copyFixture, intruder string) (response, func() response) {
			picked := h.picked(t, fixture.token, fixture.template.ID, 1, sharedPick(fixture.shared))
			folder := h.createFolder(t, intruder, "Theirs", nil).ID
			random := randomCardID
			answer := h.saveToBankAnswer(t, fixture.token, picked.ID, picked.Blocks[0].ID, blockToBankJSONOf(t, "Saved", &random, bankPlainPlace))
			return answer, func() response {
				return h.saveToBankAnswer(t, fixture.token, picked.ID, picked.Blocks[0].ID, blockToBankJSONOf(t, "Saved", &folder, bankPlainPlace))
			}
		}},
	}
	for _, scope := range cases {
		t.Run(scope.name, func(t *testing.T) {
			t.Parallel()
			h := newFlowHarness(t)
			fixture := h.copyFixture(t, 92)
			random, act := scope.arrange(t, h, fixture, h.intruderToken(t))
			before := h.countRows(t, tutorCopyState, fixture.tutor.String())

			answer := act()

			if answer.status != http.StatusNotFound || refusal(t, answer) != refusal(t, random) {
				t.Fatalf("another tutor's item answered %s, a random one %s", describe(answer), describe(random))
			}
			if h.countRows(t, tutorCopyState, fixture.tutor.String()) != before {
				t.Error("a refused copy changed the tutor's items or links")
			}
		})
	}
}

func TestLinkFromNamingABlockOfAnotherTemplateIsRefused(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture, picked := h.pickedFixture(t, 93)
	other := h.createTemplate(t, fixture.token, "Other", nil, instructionBlock(blockID(93, 5), "Read"))
	borrowed := instructionBlock(blockID(93, 6), "Read again")
	borrowed.LinkFrom = text(picked.Blocks[0].ID)
	h.nextSecond(t)

	answer := h.saveTemplateAnswer(t, fixture.token, other.ID, saveJSON(t, "Other", other.Version, saveA, instructionBlock(blockID(93, 5), "Read"), borrowed))

	if path, field := fieldOf(t, answer); path != "body.blocks[1].link_from" || field != "invalid" {
		t.Fatalf("a link_from naming another template's block answered %s at %s", field, path)
	}
	if h.liveLinks(t, templateLink, other.ID) != 0 {
		t.Error("a link_from naming another template's block created a link")
	}
}

func TestCopiesHoldingALinkToALegallyTakenDownTaskAreRefused(t *testing.T) {
	t.Parallel()
	cases := []takedownCopyCase{
		{"a save to bank", func(t *testing.T, h *authHarness, fixture copyFixture, picked templateBody) func() response {
			return func() response {
				return h.saveToBankAnswer(t, fixture.token, picked.ID, picked.Blocks[0].ID, blockToBankJSONOf(t, "Saved", nil, bankPlainPlace))
			}
		}},
		{"a pick of an own task", func(t *testing.T, h *authHarness, fixture copyFixture, picked templateBody) func() response {
			own := h.copiedShared(t, fixture.token, fixture.shared)
			return func() response {
				return h.pickAnswer(t, fixture.token, picked.ID, picksJSON(t, picked.Version, ownPick(own.ID)))
			}
		}},
		{"a link_from save", func(t *testing.T, h *authHarness, fixture copyFixture, picked templateBody) func() response {
			blocks := blocksOfBody(picked)
			duplicate := blocks[1]
			duplicate.ID = blockID(94, 9)
			duplicate.LinkFrom = text(blocks[1].ID)
			h.nextSecond(t)
			return func() response {
				return h.saveTemplateAnswer(t, fixture.token, picked.ID, saveJSON(t, "Quiz", picked.Version, saveA, append(blocks, duplicate)...))
			}
		}},
		{"a template duplicate", func(t *testing.T, h *authHarness, fixture copyFixture, picked templateBody) func() response {
			return func() response { return h.duplicateTemplate(t, fixture.token, picked.ID, "Copy", nil) }
		}},
		{"a basket build of an own task", func(t *testing.T, h *authHarness, fixture copyFixture, _ templateBody) func() response {
			own := h.copiedShared(t, fixture.token, fixture.shared)
			entry := h.basketAdded(t, fixture.token, ownPick(own.ID))
			return func() response { return h.buildAnswer(t, fixture.token, "", basketBuildJSON(t, entry.ID)) }
		}},
	}
	for _, copied := range cases {
		t.Run(copied.name, func(t *testing.T) {
			t.Parallel()
			h := newFlowHarness(t)
			fixture, picked := h.pickedFixture(t, 94)
			act := copied.arrange(t, h, fixture, picked)
			h.takeDownShared(t, fixture.shared, domain.SharedTaskTakedownLegal)
			before := h.countRows(t, tutorCopyState, fixture.tutor.String())

			answer := act()

			if answer.status != http.StatusConflict || code(t, answer) != "conflict" {
				t.Fatalf("a copy holding a legally taken down link answered %s", describe(answer))
			}
			if h.countRows(t, tutorCopyState, fixture.tutor.String()) != before {
				t.Error("a refused copy changed the tutor's items or links")
			}
		})
	}
}

func ownBlocksOf(task bankTaskBody) []templateBlockJSON {
	blocks := make([]templateBlockJSON, 0, len(task.Blocks))
	for _, block := range task.Blocks {
		blocks = append(blocks, block.templateBlockJSON)
	}
	return blocks
}

func TestAnOwnTaskSaveMarksTheLinkOfARemovedBlockRemoved(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.copyFixture(t, 95)
	own := h.copiedShared(t, fixture.token, fixture.shared)
	h.nextSecond(t)

	answer := h.saveBankTaskAnswer(t, fixture.token, own.ID, saveBankTaskJSON(t, own.Title, nil, bankPlainPlace, own.Version, saveA, ownBlocksOf(own)[1]))

	h.mustAnswer(t, answer, http.StatusOK)
	if h.liveLinks(t, taskLink, own.ID) != 1 || h.removedLinks(t, taskLink, own.ID) != 1 || h.copyKeys(t, taskLink, own.ID) != 1 {
		t.Fatal("the own task's removed block did not keep its link as removed with its key")
	}
}

func TestLinkFromOnAnOwnTaskCreateIsRefused(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.copyFixture(t, 96)
	own := h.copiedShared(t, fixture.token, fixture.shared)
	borrowed := instructionBlock(blockID(96, 6), "Read")
	borrowed.LinkFrom = text(own.Blocks[1].ID)

	answer := h.createBankTaskAnswer(t, fixture.token, "", newBankTaskJSON(t, "New", nil, bankPlainPlace, borrowed))

	if path, field := fieldOf(t, answer); path != "body.blocks[0].link_from" || field != "invalid" {
		t.Fatalf("a link_from on an own task create answered %s at %s", field, path)
	}
}

func TestATemplateDuplicateInheritsTheIssueWarning(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture, picked := h.pickedFixture(t, 97)
	duplicate := h.duplicatedTemplate(t, fixture.token, picked.ID)

	warned := h.bankWarningOf(t, fixture.token, duplicate.ID)

	if !slices.Equal(warned, []string{duplicate.Blocks[0].ID}) {
		t.Fatalf("the duplicate's inherited key warns about %v", warned)
	}
}

func (h *authHarness) duplicatedTemplate(t *testing.T, token string, id string) templateBody {
	t.Helper()
	answer := h.duplicateTemplate(t, token, id, "Copy", nil)
	h.mustAnswer(t, answer, http.StatusCreated)
	return decodeLibrary[templateBody](t, answer)
}

func (h *authHarness) cappedCopyFixture(t *testing.T) (string, string, templateBody) {
	t.Helper()
	h.seedBankTaxonomy(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	shared := h.listedSharedTask(t, 98, 1, bankPlainPlace, sharedChoiceBlock(98))
	template := h.createTemplate(t, token, "Template", nil, instructionBlock(blockID(98, 5), strings.Repeat("a", 250)))
	h.createBankTask(t, token, "Short", nil, bankPlainPlace, instructionBlock(blockID(98, 6), "Read"))
	return token, shared, template
}

func copiedCaps() domain.LibraryCaps {
	return domain.LibraryCaps{BankTasks: 1, Rows: 10, TemplateBlockBytes: 450}
}

func TestAPickPastTheSharedBudgetIsRefused(t *testing.T) {
	t.Parallel()
	h := newLibraryHarnessWithCaps(t, copiedCaps())
	token, shared, template := h.cappedCopyFixture(t)

	answer := h.pickAnswer(t, token, template.ID, picksJSON(t, template.Version, sharedPick(shared)))

	if path, field := fieldOf(t, answer); path != "body" || field != "too_many" {
		t.Fatalf("a pick past the shared budget answered %s at %s", field, path)
	}
}

func TestASharedCopyPastTheBankCapIsRefused(t *testing.T) {
	t.Parallel()
	h := newLibraryHarnessWithCaps(t, copiedCaps())
	token, shared, _ := h.cappedCopyFixture(t)

	answer := h.copySharedAnswer(t, token, shared, nil)

	if path, field := fieldOf(t, answer); path != "body" || field != "too_many" {
		t.Fatalf("a shared copy past the bank cap answered %s at %s", field, path)
	}
}

func TestALegalTakedownOutranksAnInvalidLinkFromInTheSameSave(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture, picked := h.pickedFixture(t, 99)
	blocks := blocksOfBody(picked)
	duplicate := blocks[1]
	duplicate.ID = blockID(99, 8)
	duplicate.LinkFrom = text(blocks[1].ID)
	borrowed := instructionBlock(blockID(99, 9), "Borrowed")
	borrowed.LinkFrom = text(randomCardID)
	h.nextSecond(t)
	h.takeDownShared(t, fixture.shared, domain.SharedTaskTakedownLegal)
	before := h.countRows(t, tutorCopyState, fixture.tutor.String())

	answer := h.saveTemplateAnswer(t, fixture.token, picked.ID, saveJSON(t, "Quiz", picked.Version, saveA, append(blocks, duplicate, borrowed)...))

	if answer.status != http.StatusConflict || code(t, answer) != "conflict" {
		t.Fatalf("a save with a legally taken down link and an invalid link_from answered %s", describe(answer))
	}
	if h.countRows(t, tutorCopyState, fixture.tutor.String()) != before {
		t.Error("the refused save changed the tutor's items or links")
	}
}

func TestAnOwnTaskDuplicateCountsOnlyItsLiveLinksAsCreated(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.copyFixture(t, 100)
	own := h.copiedShared(t, fixture.token, fixture.shared)
	h.nextSecond(t)
	saved := h.saveBankTaskAnswer(t, fixture.token, own.ID, saveBankTaskJSON(t, own.Title, nil, bankPlainPlace, own.Version, saveA, ownBlocksOf(own)[1]))
	h.mustAnswer(t, saved, http.StatusOK)

	answer := h.duplicateBankTask(t, fixture.token, own.ID, "Copy", nil)

	h.mustAnswer(t, answer, http.StatusCreated)
	copied := decodeLibrary[bankTaskBody](t, answer)
	if h.liveLinks(t, taskLink, copied.ID) != 1 || h.removedLinks(t, taskLink, copied.ID) != 1 {
		t.Fatal("the duplicate did not copy the live and the removed link")
	}
	if h.countLogs(`"msg":"bank.copied"`, copied.ID, `"links_created":1`) != 1 {
		t.Error("the duplicate's record counted a removed link as created")
	}
}
