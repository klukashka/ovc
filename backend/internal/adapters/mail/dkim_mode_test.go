package mail

import (
	"os"
	"testing"
)

func TestDKIMKeyPermissions(t *testing.T) {
	modes := []os.FileMode{0o640, 0o644, 0o604, os.ModeDir | 0o600}

	for _, mode := range modes {
		allowed := privateKeyMode(mode)

		if allowed {
			t.Fatalf("accepted unsafe key mode %v", mode)
		}
	}
}
