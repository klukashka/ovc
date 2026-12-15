package api_test

import (
	"net/http"
	"testing"

	"ovc/backend/internal/domain"
)

func (h *authHarness) addBookmark(t *testing.T, f copyFixture) bankTaskBody {
	t.Helper()
	answer := h.libraryCall(t, f.token, http.MethodPost, bankSharedTasksRoute+"/"+f.shared+"/copy", `{"folder_id":null,"bookmark":true}`)
	h.mustAnswer(t, answer, http.StatusCreated)
	return decodeLibrary[bankTaskBody](t, answer)
}

func (h *authHarness) removeBookmark(t *testing.T, token, source, id, version string) response {
	t.Helper()
	return h.libraryCall(t, token, http.MethodDelete, bankSharedTasksRoute+"/"+source+"/bookmark/"+id+"/"+version, "")
}

func TestBankBookmarkReusesOnlyExplicitCopy(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	f := h.copyFixture(t, 61)
	legacy := h.copiedShared(t, f.token, f.shared)
	first := h.addBookmark(t, f)

	second := h.addBookmark(t, f)

	if first.ID == legacy.ID || second.ID != first.ID {
		t.Fatal("expected one bookmark independent of the legacy copy")
	}
}

type taskWithBookmark struct {
	Bookmark *struct {
		ID      string `json:"id"`
		Version int64  `json:"version"`
	} `json:"bookmark"`
}

func TestBankBookmarkVisibleOnlyToOwner(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	f := h.copyFixture(t, 61)
	_, other := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 2, "another-tutor@example.org")
	first := h.addBookmark(t, f)
	for _, token := range []string{f.token, other} {
		owner := token == f.token

		detail := h.sharedBankTaskAnswer(t, token, f.shared)
		page := h.searchBank(t, token, bankSharedSearchRoute, bankSearchJSON{})

		h.mustAnswer(t, detail, http.StatusOK)
		h.mustAnswer(t, page, http.StatusOK)
		results := decodeLibrary[struct {
			Items []taskWithBookmark `json:"items"`
		}](t, page)
		if len(results.Items) != 1 {
			t.Fatal("expected a single shared task")
		}
		for _, item := range []taskWithBookmark{results.Items[0], decodeLibrary[taskWithBookmark](t, detail)} {
			mark := item.Bookmark
			if owner != (mark != nil) || mark != nil && (mark.ID != first.ID || mark.Version != 1) {
				t.Fatal("unexpected bookmark projection")
			}
		}
	}
}

func TestBankBookmarkRemovalGuards(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	f := h.copyFixture(t, 61)
	_, other := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 2, "another-tutor@example.org")
	first := h.addBookmark(t, f)
	legacy := h.copiedShared(t, f.token, f.shared)
	folder := h.createFolder(t, f.token, "Moved", nil)
	h.mustAnswer(t, h.moveBankTask(t, f.token, first.ID, &folder.ID, 1), http.StatusOK)

	foreign := h.removeBookmark(t, other, f.shared, first.ID, "2")
	wrong := h.removeBookmark(t, f.token, sharedTaskID(62), first.ID, "2")
	independent := h.removeBookmark(t, f.token, f.shared, legacy.ID, "1")
	stale := h.removeBookmark(t, f.token, f.shared, first.ID, "1")

	h.mustAnswer(t, foreign, http.StatusNotFound)
	h.mustAnswer(t, wrong, http.StatusNotFound)
	h.mustAnswer(t, independent, http.StatusNotFound)
	h.mustAnswer(t, stale, http.StatusConflict)
	h.mustAnswer(t, h.bankTaskAnswer(t, f.token, first.ID), http.StatusOK)
	h.mustAnswer(t, h.bankTaskAnswer(t, f.token, legacy.ID), http.StatusOK)
}

func TestUnlistedSourceKeepsBookmarkCopy(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	f := h.copyFixture(t, 61)
	first := h.addBookmark(t, f)
	h.setSharedTaskState(t, f.shared, domain.SharedTaskUnlisted)

	answer := h.removeBookmark(t, f.token, f.shared, first.ID, "1")

	h.mustAnswer(t, answer, http.StatusNotFound)
	h.mustAnswer(t, h.bankTaskAnswer(t, f.token, first.ID), http.StatusOK)
}

func TestRepeatedRemovalKeepsReplacement(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	f := h.copyFixture(t, 61)
	first := h.addBookmark(t, f)
	h.mustAnswer(t, h.removeBookmark(t, f.token, f.shared, first.ID, "1"), http.StatusNoContent)
	replacement := h.addBookmark(t, f)

	answer := h.removeBookmark(t, f.token, f.shared, first.ID, "1")

	h.mustAnswer(t, answer, http.StatusNoContent)
	if replacement.ID == first.ID {
		t.Fatal("reused the removed copy")
	}
	h.mustAnswer(t, h.bankTaskAnswer(t, f.token, replacement.ID), http.StatusOK)
}
