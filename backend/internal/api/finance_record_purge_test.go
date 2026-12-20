package api_test

import (
	"net/http"
	"testing"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/accounts"
	"ovc/backend/internal/services/files"
	"ovc/backend/internal/services/tutoring"
)

func TestTutorPurgeReleasesRecordReceiptsOneAtATime(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	first := h.expenseWithReceipt(t, token)
	second := h.uploadRecordReceipt(t, token)
	h.mustAnswer(t, expenseWithPicture(second).send(t, h, token, "another-record"), http.StatusCreated)
	pending := h.uploadRecordReceipt(t, token)
	ids := []string{first.Receipt.AttachmentID, second, pending}
	var keys []string
	for _, id := range ids {
		keys = append(keys, h.storageKeyOf(t, id))
	}
	charged := h.usage(t, tutor)
	random := randomPerTest(t)
	effects := tutoring.New(tutoring.Dependencies{
		Store: h.store, Clock: h.clock, Random: random, Keys: h.keys, Cipher: h.cipher, Logger: h.logger, Exports: h.effects, PurgeBatchRows: 1,
	})
	uploads := files.New(files.Dependencies{Store: h.store, Objects: h.objects, Clock: h.clock, Random: random, Keys: h.keys, Logger: h.logger})
	purger := accounts.NewPurger(h.store, uploads, effects, h.effects, h.logger)
	h.mustAnswer(t, h.deleteMe(t, token, accountPassword), http.StatusNoContent)
	now := h.now(t).Add(domain.DeletedAccountRetention)
	h.at(t, now)
	var usage []int64

	for range 2 {
		err := h.store.WithTx(t.Context(), func(repos repositories.Repositories) error {
			_, err := effects.PurgeTutorBatch(t.Context(), repos, tutor, now)
			return err
		})
		if err != nil {
			t.Fatal(err)
		}
		usage = append(usage, h.usage(t, tutor))
	}
	purged, err := purger.PurgeDeleted(t.Context(), now)
	h.tick(t)

	if err != nil || purged != 1 || h.userExists(t, tutorEmail) {
		t.Fatalf("purged %d tutors: %v", purged, err)
	}
	if usage[0] <= 0 || usage[0] >= charged || usage[1] != 0 {
		t.Fatal("receipt charges did not fall to zero in two batches")
	}
	if h.countRows(t, "SELECT count(*) FROM finance_records WHERE tutor_id=$1::uuid", tutor.String()) != 0 {
		t.Fatal("finance records survived tutor purge")
	}
	for i, id := range ids {
		if h.objectExists(t, keys[i]) || h.countRows(t, "SELECT count(*) FROM attachments WHERE id=$1::uuid", id) != 0 || h.countRows(t, "SELECT count(*) FROM attachment_references WHERE attachment_id=$1::uuid", id) != 0 {
			t.Fatal("receipt survived tutor purge")
		}
	}
}
