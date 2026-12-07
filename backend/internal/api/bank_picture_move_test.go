package api_test

import (
	"context"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/adapters/storage"
	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/services/files"
)

const (
	moveFailureRecord   = `"msg":"bank.picture_move_failed"`
	requestPictureClean = "UPDATE upload_intents SET cleanup_requested = true, phase = CASE WHEN completion_started AND NOT completion_confirmed THEN 'uncertain' ELSE 'cleanup' END WHERE attachment_id = $1::uuid"
	abandonPicture      = "UPDATE bank_import_pictures SET claimed_at = $2::timestamptz WHERE id = $1::uuid"
	bankPictureState    = "SELECT state FROM bank_import_pictures WHERE id = $1::uuid"
)

func isOperatorPictureWrite(request *http.Request) bool {
	return request.Method == http.MethodPut && strings.Contains(request.URL.Path, "/"+domain.BankImportKeyPrefix)
}

func (h *authHarness) startPictureMove(now time.Time) <-chan error {
	moving := make(chan error, 1)
	go func() {
		_, err := h.bankMoves.run(context.Background(), now)
		moving <- err
	}()
	return moving
}

func awaitPictureMove(t *testing.T, moving <-chan error) {
	t.Helper()
	select {
	case err := <-moving:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(pauseDeadline):
		t.Fatal("the picture move did not finish")
	}
}

func (h *authHarness) heldPictureMove(t *testing.T, held *heldStorage) (string, <-chan error) {
	t.Helper()
	h.seedBankTaxonomy(t)
	h.mustImport(t, writeBankImport(t, map[string][]byte{"diagram.png": pngBytes(t, 3, 3)},
		encodedImportLine(t, withPictures(importedQuestion("pictured", "Pictured?"), "diagram.png"))))
	picture := h.importedPictures(t, "pictured")[0]
	held.holdNext(isOperatorPictureWrite)
	moving := h.startPictureMove(h.now(t))
	held.awaitReached(t)
	return picture, moving
}

func failureRecordOf(picture string, kind string) string {
	return `"attachment_id":"` + picture + `","kind":"` + kind + `"`
}

func TestBankPictureMoveFailsAPictureWhoseCleanupWasRequested(t *testing.T) {
	t.Parallel()
	h, held := newHeldStorageHarness(t)
	picture, moving := h.heldPictureMove(t, held)
	h.exec(t, requestPictureClean, picture)

	held.resume()
	awaitPictureMove(t, moving)

	if moved := h.movedPicture(t, picture); moved.picture != string(domain.BankPictureFailed) || moved.references != 0 {
		t.Fatalf("the picture whose cleanup was requested moved as %+v", moved)
	}
	if !strings.Contains(h.logs.String(), failureRecordOf(picture, "cleanup_requested")) {
		t.Fatal("the failed move was not recorded with its attachment and the cleanup_requested kind")
	}
}

func TestBankPictureMoveFailsAnAbandonedClaimThatHoldsAnAttachment(t *testing.T) {
	t.Parallel()
	h, held := newHeldStorageHarness(t)
	picture, moving := h.heldPictureMove(t, held)
	t.Cleanup(func() {
		held.resume()
		<-moving
	})

	_, err := h.bankMoves.run(context.Background(), h.now(t).Add(domain.BankPictureClaimLease+time.Minute))

	if err != nil {
		t.Fatal(err)
	}
	if h.countRows(t, bankStagedPictures, string(domain.BankPictureFailed)) != 1 {
		t.Fatal("the abandoned claim was not marked failed")
	}
	if !strings.Contains(h.logs.String(), failureRecordOf(picture, "abandoned")) {
		t.Fatal("the abandoned claim was not recorded with the attachment it holds")
	}
}

func TestBankPictureMoveWritesNoFailureForAClaimAlreadySettled(t *testing.T) {
	t.Parallel()
	h, held := newHeldStorageHarness(t)
	picture, moving := h.heldPictureMove(t, held)
	if _, err := h.bankMoves.run(context.Background(), h.now(t).Add(domain.BankPictureClaimLease+time.Minute)); err != nil {
		t.Fatal(err)
	}

	held.resume()
	awaitPictureMove(t, moving)

	if records := strings.Count(h.logs.String(), moveFailureRecord); records != 1 {
		t.Fatalf("the settled claim left %d failure records", records)
	}
	if moved := h.movedPicture(t, picture); moved.picture != string(domain.BankPictureFailed) || moved.state == string(domain.AttachmentBound) {
		t.Fatalf("the late write of a settled claim left %+v", moved)
	}
}

func TestBankPendingUpdateDropReleasesThePictureThatMoved(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	h.mustImport(t, writeBankImport(t, nil, encodedImportLine(t, importedQuestion("listed", "Before?"))))
	h.mustBank(t, "bank", "publish", "listed")
	h.mustImport(t, writeBankImport(t, map[string][]byte{"first.png": pngBytes(t, 3, 3), "second.png": pngBytes(t, 4, 4)},
		encodedImportLine(t, withPictures(importedQuestion("listed", "After?"), "first.png", "second.png"))))
	pictures := h.importedPictures(t, "listed")
	slices.Sort(pictures)
	h.exec2(t, abandonPicture, pictures[1], authStart.Add(-24*time.Hour).Format(time.RFC3339))

	h.tick(t)

	moved, failed := h.bankText(t, bankPictureState, pictures[0]), h.bankText(t, bankPictureState, pictures[1])
	if moved != string(domain.BankPictureMoved) || failed != string(domain.BankPictureFailed) {
		t.Fatalf("the pictures settled as %s and %s, not one moved and one failed", moved, failed)
	}
	if prompt := h.bankText(t, bankTaskPrompt, "listed"); prompt != "Before?" || h.bankRows(t, pendingImportUpdates) != 0 {
		t.Fatalf("the listed task holds %q or the update stayed pending", prompt)
	}
	if h.bankRows(t, sharedTaskReferences) != 0 {
		t.Fatal("the dropped update kept the moved picture's reference")
	}
}

func TestBankPendingUpdateIsDroppedWhenItsPictureWriteFails(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	h.listedUpdateWithPicture(t)
	picture := h.importedPictures(t, "listed")[0]
	settings := h.storage
	settings.SecretKey = core.NewSecret(core.NewRandomID())
	failing := files.New(files.Dependencies{Store: h.store, Objects: storage.NewS3(settings), Clock: h.clock, Random: h.random, Keys: h.keys, Logger: h.logger})
	h.bankMoves.use(h.bankImportService(failing, testBankStorageBytes))

	h.tick(t)

	if prompt := h.bankText(t, bankTaskPrompt, "listed"); prompt != "Before?" || h.bankRows(t, pendingImportUpdates) != 0 {
		t.Fatalf("the listed task holds %q or the update stayed pending", prompt)
	}
	if moved := h.movedPicture(t, picture); moved.picture != string(domain.BankPictureFailed) || moved.references != 0 {
		t.Fatalf("the picture whose write failed settled as %+v", moved)
	}
	if !strings.Contains(h.logs.String(), moveFailureRecord) {
		t.Fatal("the failed write was not recorded")
	}
}
