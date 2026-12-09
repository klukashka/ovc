package api_test

import (
	"net/http"
	"net/url"
	"slices"
	"testing"

	"ovc/backend/internal/domain"
)

func TestLibraryListsOwnBankTasksInTheirFolderAndInSearch(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	_, otherToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 2, newcomerEmail)
	unit := h.createFolder(t, token, "Unit", nil)
	essay := h.createTemplate(t, token, "Essay", &unit.ID)
	task := h.createBankTask(t, token, "Find the roots", &unit.ID, bankExamLinePlace,
		instructionBlock(blockID(201, 1), "Read"), instructionBlock(blockID(201, 2), "Solve"))
	rootTask := h.createBankTask(t, token, "Root task", nil, bankPlainPlace, instructionBlock(blockID(201, 3), "Read"))
	gone := h.createBankTask(t, token, "Find the gone roots", &unit.ID, bankPlainPlace, instructionBlock(blockID(201, 4), "Read"))
	h.mustAnswer(t, h.deleteBankTask(t, token, gone.ID), http.StatusNoContent)
	h.createBankTask(t, otherToken, "Find the other roots", nil, bankPlainPlace, instructionBlock(blockID(201, 5), "Read"))

	inUnit := h.libraryPage(t, token, url.Values{"folder": {unit.ID}})
	root := h.libraryPage(t, token, url.Values{})
	searched := h.libraryPage(t, token, url.Values{"q": {"find"}})

	if !slices.Equal(itemIDs(inUnit.Items), []string{essay.ID, task.ID}) {
		t.Fatalf("the folder lists %+v", inUnit.Items)
	}
	listed := inUnit.Items[1]
	if listed.Kind != string(domain.LibraryItemTask) || listed.FolderID == nil || *listed.FolderID != unit.ID || listed.Path != nil ||
		listed.BlockCount == nil || *listed.BlockCount != 2 || listed.Version == nil || *listed.Version != task.Version {
		t.Fatalf("the listed task is %+v", listed)
	}
	if listed.Subject == nil || listed.Subject.Name != "Maths" || listed.Section == nil || listed.Section.Name != "Algebra" ||
		listed.Topic == nil || listed.Topic.ID != bankTopic || listed.Topic.Name != "Equations" || listed.Exam == nil ||
		listed.Exam.Name != "Final exam" || listed.Part == nil || *listed.Part != 1 || listed.Line == nil || *listed.Line != 5 {
		t.Fatalf("the listed task's place is %+v", listed)
	}
	if !slices.Equal(itemIDs(root.Items), []string{rootTask.ID}) || root.TemplateCount != 1 || root.Items[0].Exam != nil {
		t.Fatalf("the root lists %+v with %d templates", root.Items, root.TemplateCount)
	}
	if !slices.Equal(itemIDs(searched.Items), []string{task.ID}) || len(searched.Items[0].Path) != 1 || searched.Items[0].Path[0].ID != unit.ID {
		t.Fatalf("searching found %+v", searched.Items)
	}
}

func TestLibraryOrdersOwnBankTasksByTitleThenKindAcrossPages(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	template := h.createTemplate(t, token, "Same", nil)
	task := h.createBankTask(t, token, "Same", nil, bankPlainPlace, instructionBlock(blockID(202, 1), "Read"))
	material := h.createMaterial(t, token, h.pendingLibraryFile(t, tutor, 202, 1, 10), "Same", nil)
	earlier := h.createBankTask(t, token, "Before", nil, bankPlainPlace, instructionBlock(blockID(202, 2), "Read"))

	var seen []string
	query := url.Values{"limit": {"1"}}
	for {
		page := h.libraryPage(t, token, query)
		seen = append(seen, itemIDs(page.Items)...)
		if page.NextCursor == nil {
			break
		}
		query.Set("cursor", *page.NextCursor)
	}

	if want := []string{earlier.ID, material.ID, task.ID, template.ID}; !slices.Equal(seen, want) {
		t.Fatalf("the pages listed %v instead of %v", seen, want)
	}
}
