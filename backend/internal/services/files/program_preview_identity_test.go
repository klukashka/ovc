package files

import (
	"errors"
	"os"
	"strings"
	"testing"
)

func TestPreviewOwnershipRequiresMatchingContainerMetadata(t *testing.T) {
	token := strings.Repeat("a", 64)
	image := "sha256:" + strings.Repeat("b", 64)
	id := strings.Repeat("c", 64)
	job := previewJob{token: token, image: image, createdID: id}
	name := "/ovc-program-preview-" + token
	for _, tc := range []struct {
		caseName, id, name, image, label string
		owned                            bool
	}{
		{"match", id, name, image, token, true},
		{"different container", strings.Repeat("d", 64), name, image, token, false},
		{"short ID", id[:12], name, image, token, false},
		{"malformed ID", strings.Repeat("z", 64), name, image, token, false},
		{"foreign name", id, "/another", image, token, false},
		{"replaced image", id, name, "sha256:" + id, token, false},
		{"missing label", id, name, image, "", false},
		{"another job", id, name, image, id, false},
	} {
		t.Run(tc.caseName, func(t *testing.T) {
			container := previewContainer{ID: tc.id, Name: tc.name, Image: tc.image}
			if tc.label != "" {
				container.Config.Labels = map[string]string{previewJobLabel: tc.label}
			}

			owned := job.owns(container)

			if owned != tc.owned {
				t.Fatalf("ownership = %t, want %t", owned, tc.owned)
			}
		})
	}
}

func TestRecoveryDiscardsLegacyContainerIDsWithoutContactingEngine(t *testing.T) {
	for name, data := range map[string]string{"empty": "", "partial": "abc", "malformed": strings.Repeat("z", 64), "foreign": strings.Repeat("d", 64)} {
		t.Run(name, func(t *testing.T) {
			root, err := os.OpenRoot(t.TempDir())
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() {
				if err := root.Close(); err != nil {
					t.Error(err)
				}
			})
			if err := root.WriteFile("job.cid", []byte(data), 0600); err != nil {
				t.Fatal(err)
			}
			if err := root.WriteFile("job.owner", []byte("partial"), 0600); err != nil {
				t.Fatal(err)
			}
			client := previewEngine("unix://" + root.Name() + "/absent.sock")

			err = recoverPreviewJob(t.Context(), root, client, "sha256:"+strings.Repeat("a", 64))

			if err != nil {
				t.Fatal(err)
			}
			for _, path := range []string{"job.cid", "job.owner"} {
				if _, err := root.Stat(path); !errors.Is(err, os.ErrNotExist) {
					t.Fatalf("unexpected %s state: %v", path, err)
				}
			}
		})
	}
}
