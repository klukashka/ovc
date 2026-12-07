package api_test

import (
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"testing"

	"ovc/backend/internal/admin"
	"ovc/backend/internal/domain"
)

const (
	templateBlocksQuery   = "SELECT blocks::text FROM templates WHERE id = $1::uuid"
	bankTaskBlocksQuery   = "SELECT blocks::text FROM bank_tasks WHERE id = $1::uuid"
	templateVersionQuery  = "SELECT version FROM templates WHERE id = $1::uuid"
	bankTaskVersionQuery  = "SELECT version FROM bank_tasks WHERE id = $1::uuid"
	sharedTaskLinks       = "SELECT count(block_id) FROM bank_source_links WHERE shared_task_id = $1::uuid"
	sharedTaskTakedown    = "SELECT coalesce(taken_down_kind, 'none') FROM shared_tasks WHERE id = $1::uuid"
	activeTombstones      = "SELECT count(source_key) FROM bank_tombstones WHERE source_key = $1 AND restored_at IS NULL"
	restoredTombstones    = "SELECT count(source_key) FROM bank_tombstones WHERE source_key = $1 AND restored_at IS NOT NULL"
	sharedBasketEntries   = "SELECT count(id) FROM bank_basket_entries WHERE shared_task_id = $1::uuid"
	setAccountLanguage    = "UPDATE users SET language = $2 WHERE id = $1::uuid"
	issuedSnapshot        = "SELECT snapshot::text FROM issues WHERE id = $1::uuid"
	removedLinksOfItem    = "INSERT INTO bank_source_links (item_kind, item_id, block_id, tutor_id, shared_task_id, removed_at, created_at) SELECT 'template', $1::uuid, gen_random_uuid(), $2::uuid, $3::uuid, now(), now() FROM generate_series(1, 150)"
	pendingImportUpdates  = "SELECT count(shared_task_id) FROM bank_import_updates"
	sharedTaskReferences  = "SELECT count(attachment_id) FROM attachment_references WHERE ref_kind = 'shared_task'"
	takenDownImportPrompt = "Changed?"
)

type takedownCopy struct {
	kind    string
	item    string
	blocks  []string
	version int64
}

type takedownPath struct {
	name     string
	group    byte
	language domain.Language
	copy     func(t *testing.T, h *authHarness, fixture copyFixture) takedownCopy
}

func sourceKeyOf(shared string) string {
	return "fixture:" + shared
}

func (h *authHarness) itemVersion(t *testing.T, kind string, item string) int64 {
	t.Helper()
	if kind == templateLink {
		return h.countRows(t, templateVersionQuery, item)
	}
	return h.countRows(t, bankTaskVersionQuery, item)
}

func (h *authHarness) storedBlocks(t *testing.T, kind string, item string) []templateBlockJSON {
	t.Helper()
	query := bankTaskBlocksQuery
	if kind == templateLink {
		query = templateBlocksQuery
	}
	var stored string
	if err := h.database.Pool.QueryRow(t.Context(), query, item).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	var blocks []templateBlockJSON
	if err := json.Unmarshal([]byte(stored), &blocks); err != nil {
		t.Fatal(err)
	}
	return blocks
}

func (h *authHarness) copiedTo(t *testing.T, kind string, item string, blocks ...string) takedownCopy {
	t.Helper()
	return takedownCopy{kind: kind, item: item, blocks: blocks, version: h.itemVersion(t, kind, item)}
}

func isNotice(block templateBlockJSON, language domain.Language) bool {
	return block.Type == string(domain.BlockInstruction) && block.Text != nil && *block.Text == domain.BankTakedownNotice(language)
}

func takedownPaths() []takedownPath {
	return []takedownPath{
		{name: "a copy into the own bank", group: 101, language: domain.LanguageRussian, copy: func(t *testing.T, h *authHarness, fixture copyFixture) takedownCopy {
			own := h.copiedShared(t, fixture.token, fixture.shared)
			return h.copiedTo(t, taskLink, own.ID, own.Blocks[0].ID, own.Blocks[1].ID)
		}},
		{name: "a build from the basket", group: 102, language: domain.LanguageEnglish, copy: func(t *testing.T, h *authHarness, fixture copyFixture) takedownCopy {
			entry := h.basketAdded(t, fixture.token, sharedPick(fixture.shared))
			build := h.built(t, fixture.token, basketBuildJSON(t, entry.ID))
			return h.copiedTo(t, templateLink, build.ID, build.Blocks[0].ID, build.Blocks[1].ID)
		}},
		{name: "the builder's bank picks", group: 103, language: domain.LanguageRussian, copy: func(t *testing.T, h *authHarness, fixture copyFixture) takedownCopy {
			picked := h.picked(t, fixture.token, fixture.template.ID, fixture.template.Version, sharedPick(fixture.shared))
			return h.copiedTo(t, templateLink, picked.ID, picked.Blocks[0].ID, picked.Blocks[1].ID)
		}},
		{name: "save to bank", group: 104, language: domain.LanguageEnglish, copy: func(t *testing.T, h *authHarness, fixture copyFixture) takedownCopy {
			picked := h.picked(t, fixture.token, fixture.template.ID, fixture.template.Version, sharedPick(fixture.shared))
			answer := h.saveToBankAnswer(t, fixture.token, picked.ID, picked.Blocks[0].ID, blockToBankJSONOf(t, "Saved", nil, bankPlainPlace))
			h.mustAnswer(t, answer, http.StatusCreated)
			saved := decodeLibrary[bankTaskBody](t, answer)
			return h.copiedTo(t, taskLink, saved.ID, saved.Blocks[0].ID)
		}},
		{name: "a template duplicate", group: 105, language: domain.LanguageRussian, copy: func(t *testing.T, h *authHarness, fixture copyFixture) takedownCopy {
			picked := h.picked(t, fixture.token, fixture.template.ID, fixture.template.Version, sharedPick(fixture.shared))
			answer := h.duplicateTemplate(t, fixture.token, picked.ID, "Copy", nil)
			h.mustAnswer(t, answer, http.StatusCreated)
			duplicate := decodeLibrary[templateBody](t, answer)
			return h.copiedTo(t, templateLink, duplicate.ID, duplicate.Blocks[0].ID, duplicate.Blocks[1].ID)
		}},
		{name: "an own bank task duplicate", group: 106, language: domain.LanguageEnglish, copy: func(t *testing.T, h *authHarness, fixture copyFixture) takedownCopy {
			own := h.copiedShared(t, fixture.token, fixture.shared)
			answer := h.duplicateBankTask(t, fixture.token, own.ID, "Copy", nil)
			h.mustAnswer(t, answer, http.StatusCreated)
			duplicate := decodeLibrary[bankTaskBody](t, answer)
			return h.copiedTo(t, taskLink, duplicate.ID, duplicate.Blocks[0].ID, duplicate.Blocks[1].ID)
		}},
		{name: "a link_from block", group: 107, language: domain.LanguageRussian, copy: func(t *testing.T, h *authHarness, fixture copyFixture) takedownCopy {
			picked := h.picked(t, fixture.token, fixture.template.ID, fixture.template.Version, sharedPick(fixture.shared))
			blocks := blocksOfBody(picked)
			duplicate := blocks[1]
			duplicate.ID = blockID(107, 9)
			duplicate.LinkFrom = text(blocks[1].ID)
			h.nextSecond(t)
			saved := h.saveTemplate(t, fixture.token, picked.ID, saveJSON(t, "Quiz", picked.Version, saveA, blocks[0], blocks[1], duplicate))
			return h.copiedTo(t, templateLink, saved.ID, saved.Blocks[0].ID, saved.Blocks[1].ID, saved.Blocks[2].ID)
		}},
		{name: "the builder's picks of an own copy", group: 118, language: domain.LanguageRussian, copy: func(t *testing.T, h *authHarness, fixture copyFixture) takedownCopy {
			own := h.copiedShared(t, fixture.token, fixture.shared)
			picked := h.picked(t, fixture.token, fixture.template.ID, fixture.template.Version, ownPick(own.ID))
			return h.copiedTo(t, templateLink, picked.ID, picked.Blocks[0].ID, picked.Blocks[1].ID)
		}},
		{name: "a basket build of an own copy", group: 119, language: domain.LanguageEnglish, copy: func(t *testing.T, h *authHarness, fixture copyFixture) takedownCopy {
			own := h.copiedShared(t, fixture.token, fixture.shared)
			entry := h.basketAdded(t, fixture.token, ownPick(own.ID))
			build := h.built(t, fixture.token, basketBuildJSON(t, entry.ID))
			return h.copiedTo(t, templateLink, build.ID, build.Blocks[0].ID, build.Blocks[1].ID)
		}},
		{name: "an edited copy", group: 108, language: domain.LanguageEnglish, copy: func(t *testing.T, h *authHarness, fixture copyFixture) takedownCopy {
			picked := h.picked(t, fixture.token, fixture.template.ID, fixture.template.Version, sharedPick(fixture.shared))
			blocks := blocksOfBody(picked)
			blocks[0].Prompt = text("Capital of France, edited?")
			h.nextSecond(t)
			saved := h.saveTemplate(t, fixture.token, picked.ID, saveJSON(t, "Quiz", picked.Version, saveA, blocks...))
			return h.copiedTo(t, templateLink, saved.ID, saved.Blocks[0].ID, saved.Blocks[1].ID)
		}},
	}
}

func TestALegalTakedownReplacesEveryCopyWithTheNotice(t *testing.T) {
	t.Parallel()
	for _, path := range takedownPaths() {
		t.Run(path.name, func(t *testing.T) {
			t.Parallel()
			h := newFlowHarness(t)
			fixture := h.copyFixture(t, path.group)
			h.exec2(t, setAccountLanguage, fixture.tutor.String(), string(path.language))
			copied := path.copy(t, h, fixture)

			result := h.bankCommand("bank", "takedown", sourceKeyOf(fixture.shared), "--legal")

			if result.code != admin.ExitOK || !strings.HasPrefix(result.stdout, "taken_down\t"+sourceKeyOf(fixture.shared)+"\n") {
				t.Fatalf("the legal takedown exited %d: %q %q", result.code, result.stdout, result.stderr)
			}
			stored := h.storedBlocks(t, copied.kind, copied.item)
			for _, block := range copied.blocks {
				index := slices.IndexFunc(stored, func(candidate templateBlockJSON) bool { return candidate.ID == block })
				if index < 0 || !isNotice(stored[index], path.language) {
					t.Errorf("the copied block %s was not replaced by the %s notice under its identifier: %+v", block, path.language, stored)
				}
			}
			if h.liveLinks(t, copied.kind, copied.item)+h.removedLinks(t, copied.kind, copied.item) != 0 || h.copyKeys(t, copied.kind, copied.item) != 0 {
				t.Error("the copy kept a link or a copy key")
			}
			if version := h.itemVersion(t, copied.kind, copied.item); version != copied.version+1 {
				t.Errorf("the copy's version is %d after %d, so a stale save would not conflict", version, copied.version)
			}
		})
	}
}

func TestAStaleSaveAfterALegalTakedownConflicts(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture, picked := h.pickedFixture(t, 120)
	h.mustBank(t, "bank", "takedown", sourceKeyOf(fixture.shared), "--legal")

	answer := h.saveTemplateAnswer(t, fixture.token, picked.ID, saveJSON(t, "Quiz", picked.Version, saveA, blocksOfBody(picked)...))

	if answer.status != http.StatusConflict {
		t.Fatalf("the stale save answered %d %s", answer.status, answer.body)
	}
	if blocks := h.storedBlocks(t, templateLink, picked.ID); !isNotice(blocks[0], domain.LanguageEnglish) && !isNotice(blocks[0], domain.LanguageRussian) {
		t.Error("the stale save brought back the taken-down block")
	}
}

func TestALegalTakedownLeavesAnIssuedSnapshotUnchanged(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	parties := h.activeStudentInAGroup(t)
	shared := h.listedSharedTask(t, 109, 1, bankPlainPlace, sharedChoiceBlock(109))
	template := h.createTemplate(t, parties.tutorToken, "Quiz", nil)
	picked := h.picked(t, parties.tutorToken, template.ID, 1, sharedPick(shared))
	issue := h.issued(t, parties.tutorToken, issueJSONWith(picked.ID, toGroup(parties.group.ID), nil, nil, string(domain.AnswerPolicyAfterCheck)))
	var before string
	if err := h.database.Pool.QueryRow(t.Context(), issuedSnapshot, issue.ID).Scan(&before); err != nil {
		t.Fatal(err)
	}

	result := h.bankCommand("bank", "takedown", sourceKeyOf(shared), "--legal")

	var after string
	if err := h.database.Pool.QueryRow(t.Context(), issuedSnapshot, issue.ID).Scan(&after); err != nil {
		t.Fatal(err)
	}
	if result.code != admin.ExitOK || bankCounts(result.stdout)["templates"] != "1" {
		t.Fatalf("the legal takedown exited %d: %q", result.code, result.stdout)
	}
	if after != before {
		t.Fatal("the legal takedown changed the issued snapshot")
	}
}

func TestALegalTakedownRemovesTheTaskFromEveryBasket(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.copyFixture(t, 111)
	h.basketAdded(t, fixture.token, sharedPick(fixture.shared))

	result := h.bankCommand("bank", "takedown", sourceKeyOf(fixture.shared), "--legal")

	counts := bankCounts(result.stdout)
	if result.code != admin.ExitOK || counts["basket_entries"] != "1" || counts["templates"] != "0" || counts["bank_tasks"] != "0" {
		t.Fatalf("the legal takedown exited %d: %q", result.code, result.stdout)
	}
	if h.countRows(t, sharedBasketEntries, fixture.shared) != 0 || h.countRows(t, activeTombstones, sourceKeyOf(fixture.shared)) != 1 {
		t.Fatal("the task stayed in the basket or its key was not tombstoned")
	}
}

func TestALegalTakedownWithdrawsOnlyTheAffectedTutorsExports(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	world := h.exportWorld(t)
	h.seedBankTaxonomy(t)
	picture := bankImportPictureID(112)
	pictured := sharedChoiceBlock(112)
	pictured.ImageIDs = textList(picture)
	shared := h.listedSharedTask(t, 112, 1, bankPlainPlace, pictured)
	h.bindBankImportPicture(t, shared, picture, "image-1.png")
	picked := h.picked(t, world.tutor.token, h.createTemplate(t, world.tutor.token, "Quiz", nil).ID, 1, sharedPick(shared))
	h.issued(t, world.tutor.token, issueJSONWith(picked.ID, toGroup(world.group.ID), nil, nil, string(domain.AnswerPolicyAfterCheck)))
	_, tutorArchive := h.tutorArchiveOf(t, h.signedInAgain(t, world.tutor))
	_, studentArchive := h.studentArchiveOf(t, h.signedInAgain(t, world.first))
	h.readyExportOf(t, h.signedInAgain(t, world.outsider))

	result := h.bankCommand("bank", "takedown", sourceKeyOf(shared), "--legal")

	tutor, _ := h.exportOf(t, world.tutor.id)
	student, _ := h.exportOf(t, world.first.id)
	outsider, _ := h.exportOf(t, world.outsider.id)
	if result.code != admin.ExitOK || bankCounts(result.stdout)["exports"] != "1" {
		t.Fatalf("the legal takedown exited %d: %q", result.code, result.stdout)
	}
	if !holdsPromptImage(tutorArchive.entries) || !holdsPromptImage(studentArchive.entries) {
		t.Error("an export built before the takedown held no prompt picture, so the withdrawal was not shown on one that did")
	}
	if tutor.State != domain.ExportFailed || tutor.Failure == nil || *tutor.Failure != domain.ExportFailureWithdrawn {
		t.Errorf("the affected tutor's export is %s", tutor.State)
	}
	if student.State != domain.ExportReady || outsider.State != domain.ExportReady {
		t.Errorf("an export outside the affected tutor's was withdrawn: the student's is %s, the other tutor's is %s", student.State, outsider.State)
	}
	if !strings.Contains(h.logs.String(), `"cause":"`+string(domain.ExportCauseBankLegalTakedown)+`"`) {
		t.Error("the withdrawal was not recorded with the legal takedown's cause")
	}
}

func TestALegalTakedownWithdrawsTheExportOfATutorWhoseCopyWasRemoved(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	world := h.exportWorld(t)
	h.seedBankTaxonomy(t)
	shared := h.listedSharedTask(t, 117, 1, bankPlainPlace, sharedChoiceBlock(117))
	picked := h.picked(t, world.tutor.token, h.createTemplate(t, world.tutor.token, "Quiz", nil).ID, 1, sharedPick(shared))
	h.nextSecond(t)
	h.saveTemplate(t, world.tutor.token, picked.ID, saveJSON(t, "Quiz", picked.Version, saveA, instructionBlock(blockID(117, 5), "Read")))
	h.readyExportOf(t, h.signedInAgain(t, world.tutor))

	result := h.bankCommand("bank", "takedown", sourceKeyOf(shared), "--legal")

	tutor, _ := h.exportOf(t, world.tutor.id)
	if counts := bankCounts(result.stdout); result.code != admin.ExitOK || counts["templates"] != "0" || counts["exports"] != "1" {
		t.Fatalf("the legal takedown exited %d: %q", result.code, result.stdout)
	}
	if tutor.State != domain.ExportFailed || tutor.Failure == nil || *tutor.Failure != domain.ExportFailureWithdrawn {
		t.Errorf("the export of the tutor whose removed copy was linked is %s", tutor.State)
	}
	if h.countRows(t, sharedTaskLinks, shared) != 0 {
		t.Error("the removed link outlived the legal takedown")
	}
}

func holdsPromptImage(entries map[string][]byte) bool {
	for name := range entries {
		if strings.Contains(name, "prompt-images/") {
			return true
		}
	}
	return false
}

func TestALegalTakedownResumesAfterAnInterruption(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture := h.copyFixture(t, 113)
	picked := h.picked(t, fixture.token, fixture.template.ID, fixture.template.Version, sharedPick(fixture.shared))
	h.exec2(t, setAccountLanguage, fixture.tutor.String(), string(domain.LanguageEnglish))
	if _, err := h.database.Pool.Exec(t.Context(), removedLinksOfItem, picked.ID, fixture.tutor.String(), fixture.shared); err != nil {
		t.Fatal(err)
	}
	h.takeDownShared(t, fixture.shared, domain.SharedTaskTakedownLegal)

	result := h.bankCommand("bank", "takedown", sourceKeyOf(fixture.shared), "--legal")

	if result.code != admin.ExitOK || bankCounts(result.stdout)["templates"] != "1" {
		t.Fatalf("the resumed takedown exited %d: %q %q", result.code, result.stdout, result.stderr)
	}
	if h.countRows(t, sharedTaskLinks, fixture.shared) != 0 || h.copyKeys(t, templateLink, picked.ID) != 0 {
		t.Fatal("the resumed takedown left links over its batches")
	}
	if blocks := h.storedBlocks(t, templateLink, picked.ID); !isNotice(blocks[0], domain.LanguageEnglish) || !isNotice(blocks[1], domain.LanguageEnglish) {
		t.Errorf("the resumed takedown left the copy %+v", blocks[0])
	}
	if h.countRows(t, activeTombstones, sourceKeyOf(fixture.shared)) != 1 {
		t.Fatal("the resumed takedown did not tombstone the key")
	}
}

func TestAnOrdinaryTakedownLeavesCopiesAndLinks(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture, picked := h.pickedFixture(t, 114)

	result := h.bankCommand("bank", "takedown", sourceKeyOf(fixture.shared), "--ordinary")

	if result.code != admin.ExitOK || result.stdout != "taken_down\t"+sourceKeyOf(fixture.shared)+"\n" {
		t.Fatalf("the ordinary takedown exited %d: %q %q", result.code, result.stdout, result.stderr)
	}
	if kind := h.bankText(t, sharedTaskTakedown, fixture.shared); kind != string(domain.SharedTaskTakedownOrdinary) {
		t.Errorf("the task's takedown kind is %s", kind)
	}
	if blocks := h.storedBlocks(t, templateLink, picked.ID); isNotice(blocks[0], domain.LanguageEnglish) || isNotice(blocks[0], domain.LanguageRussian) ||
		h.countRows(t, activeTombstones, sourceKeyOf(fixture.shared)) != 0 || h.liveLinks(t, templateLink, picked.ID) != 2 {
		t.Error("the ordinary takedown replaced the copy, removed its links or tombstoned the key")
	}
}

func TestALegalTakedownAfterAnOrdinaryOneRunsInFull(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture, picked := h.pickedFixture(t, 115)
	h.mustBank(t, "bank", "takedown", sourceKeyOf(fixture.shared), "--ordinary")

	result := h.bankCommand("bank", "takedown", sourceKeyOf(fixture.shared), "--legal")

	if result.code != admin.ExitOK || bankCounts(result.stdout)["templates"] != "1" {
		t.Fatalf("the legal takedown exited %d: %q %q", result.code, result.stdout, result.stderr)
	}
	if kind := h.bankText(t, sharedTaskTakedown, fixture.shared); kind != string(domain.SharedTaskTakedownLegal) {
		t.Errorf("the task's takedown kind is %s", kind)
	}
	if h.liveLinks(t, templateLink, picked.ID) != 0 || h.countRows(t, activeTombstones, sourceKeyOf(fixture.shared)) != 1 {
		t.Error("the legal takedown after an ordinary one left a link or no tombstone")
	}
}

func TestRestoreUnlistsTheTaskAndLiftsItsTombstone(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	fixture, picked := h.pickedFixture(t, 116)
	h.exec2(t, setAccountLanguage, fixture.tutor.String(), string(domain.LanguageRussian))
	h.mustBank(t, "bank", "takedown", sourceKeyOf(fixture.shared), "--legal")

	result := h.bankCommand("bank", "restore", sourceKeyOf(fixture.shared))

	if result.code != admin.ExitOK || result.stdout != "unlisted\t"+sourceKeyOf(fixture.shared)+"\n" {
		t.Fatalf("the restore exited %d: %q %q", result.code, result.stdout, result.stderr)
	}
	if state := h.bankText(t, "SELECT state FROM shared_tasks WHERE id = $1::uuid", fixture.shared); state != string(domain.SharedTaskUnlisted) {
		t.Errorf("the restored task is %s", state)
	}
	if kind := h.bankText(t, sharedTaskTakedown, fixture.shared); kind != "none" {
		t.Errorf("the restored task keeps the takedown kind %s", kind)
	}
	if h.countRows(t, activeTombstones, sourceKeyOf(fixture.shared)) != 0 || h.countRows(t, restoredTombstones, sourceKeyOf(fixture.shared)) != 1 {
		t.Error("the restore did not lift the tombstone")
	}
	if blocks := h.storedBlocks(t, templateLink, picked.ID); !isNotice(blocks[0], domain.LanguageRussian) {
		t.Error("the restore brought back a replaced block")
	}
}

func TestARestoredKeyImportsAgain(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	h.mustImport(t, writeBankImport(t, nil, encodedImportLine(t, importedQuestion("restored", "Before?"))))
	h.mustBank(t, "bank", "takedown", "restored", "--legal")
	h.mustBank(t, "bank", "restore", "restored")

	result := h.bankCommand("bank", "import", writeBankImport(t, nil, encodedImportLine(t, importedQuestion("restored", takenDownImportPrompt))))

	if counts := bankCounts(result.stdout); result.code != admin.ExitOK || counts["updated"] != "1" {
		t.Fatalf("the import after the restore exited %d: %q", result.code, result.stdout)
	}
	if prompt := h.bankText(t, bankTaskPrompt, "restored"); prompt != takenDownImportPrompt {
		t.Fatalf("the restored task holds %q", prompt)
	}
}

func TestAnImportSkipsATakenDownTask(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	h.mustImport(t, writeBankImport(t, nil, encodedImportLine(t, importedQuestion("down", "Before?"))))
	h.mustBank(t, "bank", "takedown", "down", "--ordinary")

	result := h.bankCommand("bank", "import", writeBankImport(t, map[string][]byte{"diagram.png": pngBytes(t, 3, 3)},
		encodedImportLine(t, withPictures(importedQuestion("down", takenDownImportPrompt), "diagram.png"))))

	counts := bankCounts(result.stdout)
	if result.code != admin.ExitOK || counts["skipped"] != "1" || counts["skipped_taken_down"] != "1" || counts["pictures_staged"] != "0" {
		t.Fatalf("the import exited %d: %q", result.code, result.stdout)
	}
	if prompt := h.bankText(t, bankTaskPrompt, "down"); prompt != "Before?" || h.bankRows(t, pendingImportUpdates) != 0 {
		t.Fatalf("the taken-down task holds %q or a pending update", prompt)
	}
	if !strings.Contains(h.logs.String(), `"skipped_taken_down":1`) {
		t.Fatal("the bank.import audit lacks the taken-down skip")
	}
}
