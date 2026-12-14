package api_test

import (
	"bytes"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/admin"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/services/bankimport"
)

const bankFirstResource = "SELECT blocks #>> '{0,resource_ids,0}' FROM shared_tasks WHERE source_key = $1"

func examResourceLine(t *testing.T, line bankImportLineJSON, resources ...[]string) string {
	t.Helper()
	type block struct {
		bankImportBlockJSON
		Resources []string `json:"resources,omitempty"`
	}
	input := struct {
		bankImportLineJSON
		Blocks []block `json:"blocks"`
	}{bankImportLineJSON: line}
	if len(resources) > len(line.Blocks) {
		t.Fatal("expected one resource list per block")
	}
	for i, original := range line.Blocks {
		if i >= len(resources) {
			t.Fatal("missing resource list")
		}
		input.Blocks = append(input.Blocks, block{bankImportBlockJSON: original, Resources: resources[i]})
	}
	encoded, err := json.Marshal(input)
	if err != nil {
		t.Fatal(err)
	}
	return string(encoded)
}

func TestBankImportMovesMixedFilesOnceAndPreservesResourceOrder(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	line := withPictures(importedQuestion("listening", "What did you hear?"), "figure.png")
	line.Blocks = append(line.Blocks, bankImportBlockJSON{ID: blockID(90, 2), Type: string(domain.BlockInstruction), Text: text("Use the transcript.")})
	audio := []byte("RIFF\x26\x00\x00\x00WAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00\x40\x1f\x00\x00\x40\x1f\x00\x00\x01\x00\x08\x00data\x02\x00\x00\x00\x80\x80")
	transcript := []byte("Синтетическая запись")
	file := writeBankImport(t, map[string][]byte{"figure.png": pngBytes(t, 3, 3), "lecture.wav": audio, "words.txt": transcript, "alias.txt": transcript},
		examResourceLine(t, line, []string{"lecture.wav", "words.txt"}, []string{"alias.txt"}))
	result := h.mustImport(t, file)

	h.tick(t)

	if bankCounts(result.stdout)["pictures_staged"] != "3" {
		t.Fatalf("the mixed import printed %q", result.stdout)
	}
	imageID := h.bankText(t, "SELECT blocks #>> '{0,image_ids,0}' FROM shared_tasks WHERE source_key = $1", "listening")
	audioID := h.bankText(t, bankFirstResource, "listening")
	textID := h.bankText(t, "SELECT blocks #>> '{0,resource_ids,1}' FROM shared_tasks WHERE source_key = $1", "listening")
	if h.bankText(t, "SELECT blocks #>> '{1,resource_ids,0}' FROM shared_tasks WHERE source_key = $1", "listening") != textID || h.movedPicture(t, imageID).filename != "image-1.png" {
		t.Fatal("the instruction lost its shared transcript or the picture changed")
	}
	for _, item := range []struct {
		id, filename string
		content      []byte
	}{
		{audioID, "resource-1.wav", audio}, {textID, "resource-2.txt", transcript},
	} {
		moved := h.movedPicture(t, item.id)
		stored, found := h.storedObject(t, moved.storageKey)
		if !found || !bytes.Equal(stored, item.content) || moved.filename != item.filename || moved.references != 1 ||
			moved.staged || moved.picture != string(domain.BankPictureMoved) || moved.state != string(domain.AttachmentBound) ||
			moved.uploader != nil || moved.context != string(domain.ContextBankImport) {
			t.Errorf("the %s resource did not move intact with one reference", item.filename)
		}
	}
}

func TestBankReimportWaitsForReplacementResourceAndReusesPendingBytes(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	line := importedQuestion("exercise", "Read the text.")
	source := examResourceLine(t, line, []string{"data.txt"})
	h.mustImport(t, writeBankImport(t, map[string][]byte{"data.txt": []byte("Original")}, source))
	h.tick(t)
	h.mustBank(t, "bank", "publish", "exercise")
	old := h.bankText(t, bankFirstResource, "exercise")
	replacement := []byte("Replacement")
	update := h.mustImport(t, writeBankImport(t, map[string][]byte{"data.txt": replacement}, source))
	replay := h.mustImport(t, writeBankImport(t, map[string][]byte{"copy.txt": replacement}, examResourceLine(t, line, []string{"copy.txt"})))
	before := h.bankText(t, bankFirstResource, "exercise")
	h.at(t, h.now(t).Add(time.Minute))

	h.tick(t)

	if counts := bankCounts(update.stdout); counts["updated"] != "1" || counts["pictures_staged"] != "1" || before != old {
		t.Fatalf("a change to the bytes alone did not queue a replacement: %q", update.stdout)
	}
	if counts := bankCounts(replay.stdout); counts["unchanged"] != "1" || counts["pictures_staged"] != "0" {
		t.Fatalf("the pending replacement was not reused: %q", replay.stdout)
	}
	current := h.bankText(t, bankFirstResource, "exercise")
	stored, found := h.storedObject(t, h.movedPicture(t, current).storageKey)
	if current == old || !found || !bytes.Equal(stored, replacement) || h.bankText(t, bankTaskState, "exercise") != string(domain.SharedTaskListed) ||
		h.bankRows(t, "SELECT count(shared_task_id) FROM bank_import_updates") != 0 {
		t.Fatal("the worker did not promote the replacement resource")
	}
}

func TestBankImportRejectsInvalidResourcesWithoutPartialStaging(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	line := func(key string, names ...string) string {
		return examResourceLine(t, withPictures(importedQuestion(key, "Read the file."), "page.png"), names)
	}
	file := writeBankImport(t, map[string][]byte{"page.png": pngBytes(t, 3, 3), "data.txt": []byte("Example"), "alias.txt": []byte("Example"), "wrong.pdf": []byte("not PDF")},
		line("wrong", "wrong.pdf"), line("missing", "data.txt", "missing.txt"), line("nested", "../data.txt"),
		line("duplicate", "data.txt", "alias.txt"), line("four", "data.txt", "two.txt", "three.txt", "four.txt"),
		strings.Replace(line("ids", "data.txt"), `"resources"`, `"resource_ids"`, 1))

	result := h.mustImport(t, file)

	counts := bankCounts(result.stdout)
	for name, value := range map[string]string{
		"skipped": "6", "skipped_blocks": "2", "skipped_picture_name": "1", "skipped_picture_missing": "1",
		"skipped_picture_type": "1", "skipped_malformed": "1", "pictures_staged": "0",
	} {
		if counts[name] != value {
			t.Errorf("%s printed %q instead of %q", name, counts[name], value)
		}
	}
	if h.bankRows(t, "SELECT count(id) FROM shared_tasks") != 0 || h.bankRows(t, "SELECT count(id) FROM bank_import_pictures") != 0 {
		t.Fatal("a rejected resource left a task or staged file")
	}
}

func TestBankImportChargesResourcesAgainstStorageBeforeStaging(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	file := writeBankImport(t, map[string][]byte{"data.txt": []byte("Example")},
		examResourceLine(t, importedQuestion("exercise", "Read the file."), []string{"data.txt"}))

	result := h.bankCommandWith(h.bankImportService(h.files, 1), "bank", "import", file)

	if result.code != admin.ExitRefused || strings.TrimSpace(result.stderr) != refusedWith(bankimport.ErrStorageBound) ||
		h.countRows(t, bankImportedTasks, "exercise") != 0 || h.bankRows(t, "SELECT count(id) FROM bank_import_pictures") != 0 {
		t.Fatal("the resource storage limit did not refuse the whole task")
	}
}
