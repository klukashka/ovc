package api_test

import (
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/admin"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/services/bankimport"
)

const stagedReadingID = "40fb1c52-20ea-4360-8164-e833ca97cd67"

func stageReadingFile(t *testing.T, h *authHarness) {
	t.Helper()
	h.exec(t, `INSERT INTO bank_import_pictures
(id,run_id,shared_task_id,position,bytes,media_type,size_bytes,sha256,state,created_at,updated_at)
SELECT $1::uuid, r.id, s.id, 1, 'text'::bytea, 'text/plain', 4, sha256('text'::bytea), 'staged', now(), now()
FROM bank_import_runs r CROSS JOIN shared_tasks s WHERE s.source_key='reading'`, stagedReadingID)
}

func TestBankResourceMoveGeneratesName(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	h.mustImport(t, writeBankImport(t, nil, encodedImportLine(t, importedQuestion("reading", "Read the passage"))))
	stageReadingFile(t, h)

	h.tick(t)

	moved := h.movedPicture(t, stagedReadingID)
	if moved.references != 1 || moved.uploader != nil || moved.context != string(domain.ContextBankImport) || moved.state != string(domain.AttachmentBound) ||
		moved.filename != "resource-1.txt" || moved.picture != string(domain.BankPictureMoved) || moved.staged || !h.objectExists(t, moved.storageKey) {
		t.Fatal("resource not moved with the generated name")
	}
}

func TestBankResourcePublicationRequiresExactBinding(t *testing.T) {
	t.Parallel()
	for _, test := range []struct {
		name       string
		change     string
		beforeMove bool
		other      bool
		allowed    bool
	}{
		{name: "staged", beforeMove: true},
		{name: "different task", other: true},
		{name: "document used as image", change: `UPDATE shared_tasks SET blocks=jsonb_set(blocks,'{0,image_ids}',jsonb_build_array($1::text)) WHERE source_key='reading'`},
		{name: "failed", change: `UPDATE bank_import_pictures SET state='failed' WHERE id=$1::uuid`},
		{name: "wrong digest", change: `UPDATE bank_import_pictures SET sha256=sha256('different'::bytea) WHERE id=$1::uuid`},
		{name: "wrong size", change: `UPDATE bank_import_pictures SET size_bytes=5 WHERE id=$1::uuid`},
		{name: "wrong type", change: `UPDATE bank_import_pictures SET media_type='application/pdf' WHERE id=$1::uuid`},
		{name: "ready", allowed: true},
	} {
		t.Run(test.name, func(t *testing.T) {
			h := newFlowHarness(t)
			h.seedBankTaxonomy(t)
			h.mustImport(t, writeBankImport(t, nil, encodedImportLine(t, importedQuestion("reading", "Read?")), encodedImportLine(t, importedQuestion("other", "Other?"))))
			stageReadingFile(t, h)
			h.exec(t, `UPDATE shared_tasks SET blocks=jsonb_set(blocks,'{0,resource_ids}',jsonb_build_array($1::text))`, stagedReadingID)
			if !test.beforeMove {
				h.tick(t)
			}
			if test.change != "" {
				h.exec(t, test.change, stagedReadingID)
			}
			key := "reading"
			if test.other {
				key = "other"
			}

			result := h.bankCommand("bank", "publish", key)

			state := h.bankText(t, bankTaskState, key)
			if test.allowed {
				if result.code != admin.ExitOK || state != string(domain.SharedTaskListed) {
					t.Fatal("refused a valid binding")
				}
			} else if result.code != admin.ExitRefused || strings.TrimSpace(result.stderr) != refusedWith(bankimport.ErrPicturesStaged) || state != string(domain.SharedTaskUnlisted) {
				t.Fatal("an incomplete or misbound task was not refused")
			}
		})
	}
}

func TestBankFailedResourceReplacementKeepsCurrentFile(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	h.mustImport(t, writeBankImport(t, nil, encodedImportLine(t, importedQuestion("reading", "Before?"))))
	stageReadingFile(t, h)
	h.exec(t, `UPDATE shared_tasks SET blocks=jsonb_set(blocks,'{0,resource_ids}',jsonb_build_array($1::text)) WHERE source_key='reading'`, stagedReadingID)
	h.tick(t)
	h.mustBank(t, "bank", "publish", "reading")
	h.mustImport(t, writeBankImport(t, map[string][]byte{"diagram.png": pngBytes(t, 3, 3)}, encodedImportLine(t, withPictures(importedQuestion("reading", "After?"), "diagram.png"))))
	h.exec(t, `UPDATE bank_import_updates SET blocks=jsonb_set(blocks,'{0,resource_ids}',jsonb_build_array($1::text))`, "40fb1c52-20ea-4360-8164-e833ca97cd68")
	h.at(t, h.now(t).Add(time.Minute))

	h.tick(t)

	file := h.movedPicture(t, stagedReadingID)
	if h.bankText(t, bankTaskPrompt, "reading") != "Before?" || h.bankRows(t, "SELECT count(*) FROM bank_import_updates") != 0 || file.references != 1 || !h.objectExists(t, file.storageKey) {
		t.Fatal("an invalid replacement affected the listed task or its original resource")
	}
}
