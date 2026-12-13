package bankimport_test

import (
	"bytes"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/services/bankimport"
	"ovc/backend/internal/services/files"
)

func TestInspectTaskResources(t *testing.T) {
	dir := t.TempDir()
	root, err := os.OpenRoot(dir)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := root.Close(); err != nil {
			t.Error(err)
		}
	})
	if err := os.WriteFile(filepath.Join(dir, "task.txt"), []byte("исходные данные"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink("task.txt", filepath.Join(dir, "link.txt")); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "large.pdf"), []byte("%PDF-1.7"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Truncate(filepath.Join(dir, "large.pdf"), domain.BankImportResourceMaxBytes); err != nil {
		t.Fatal(err)
	}

	got, readErr := bankimport.InspectTaskResources(root, [][]string{nil, {"task.txt", "task.txt"}})
	_, budgetErr := bankimport.InspectTaskResources(root, [][]string{{"large.pdf"}, {"large.pdf", "task.txt"}})

	if readErr != nil || len(got) != 2 || len(got[0]) != 0 || len(got[1]) != 2 || !bytes.Equal(got[1][0].Bytes, got[1][1].Bytes) {
		t.Fatalf("unexpected resource grouping: %v", readErr)
	}
	if !errors.Is(budgetErr, files.ErrTooLarge) {
		t.Fatalf("expected task budget error, got %v", budgetErr)
	}
	for _, names := range [][]string{{"task.txt", "link.txt"}, {"../task.txt"}, {"task.txt", "task.txt", "task.txt", "task.txt"}, {"folder/task.txt"}, {"a\\b.txt"}} {
		t.Run(names[0], func(t *testing.T) {
			blocks := [][]string{names}

			resources, err := bankimport.InspectTaskResources(root, blocks)

			if resources != nil || !errors.Is(err, bankimport.ErrResourceFile) {
				t.Fatalf("expected atomic refusal, got %v", err)
			}
		})
	}
}
