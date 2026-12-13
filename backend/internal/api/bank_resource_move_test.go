package api_test

import (
	"testing"

	"ovc/backend/internal/domain"
)

func TestBankResourceMoveGeneratesName(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	h.mustImport(t, writeBankImport(t, nil, encodedImportLine(t, importedQuestion("reading", "Read the passage"))))
	h.exec(t, `INSERT INTO bank_import_pictures
(id,run_id,shared_task_id,position,bytes,media_type,size_bytes,sha256,state,created_at,updated_at)
SELECT $1::uuid, r.id, s.id, 1, 'text'::bytea, 'text/plain', 4, sha256('text'::bytea), 'staged', now(), now()
FROM bank_import_runs r CROSS JOIN shared_tasks s WHERE s.source_key='reading'`, "40fb1c52-20ea-4360-8164-e833ca97cd67")

	h.tick(t)

	moved := h.movedPicture(t, "40fb1c52-20ea-4360-8164-e833ca97cd67")
	if moved.references != 1 || moved.uploader != nil || moved.context != string(domain.ContextBankImport) || moved.state != string(domain.AttachmentBound) ||
		moved.filename != "resource-1.txt" || moved.picture != string(domain.BankPictureMoved) || moved.staged || !h.objectExists(t, moved.storageKey) {
		t.Fatal("resource not moved with the generated name")
	}
}
