package core

import (
	"encoding/base64"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestGenerateWebPushKeyFile(t *testing.T) {
	t.Parallel()
	directory := t.TempDir()
	keyFile := filepath.Join(directory, "push-key")
	public, err := GenerateWebPushKey(keyFile)
	if err != nil {
		t.Fatal(err)
	}
	info, err := os.Stat(keyFile)
	if err != nil || info.Mode().Perm() != webPushKeyMode {
		t.Fatal("generated Web Push key must have mode 0600")
	}
	encoded, err := readWebPushKey(keyFile)
	if err != nil {
		t.Fatal(err)
	}
	private, err := DecodeWebPushKey(encoded)
	if err != nil || base64.RawURLEncoding.EncodeToString(private.PublicKey().Bytes()) != public {
		t.Fatal("generated Web Push key does not match its public key")
	}
	if _, err := GenerateWebPushKey(keyFile); err == nil {
		t.Fatal("an existing key was not refused")
	}
	symlink := filepath.Join(directory, "link")
	if err := os.Symlink(keyFile, symlink); err != nil {
		t.Fatal(err)
	}
	if _, err := GenerateWebPushKey(symlink); err == nil {
		t.Fatal("a symlink was not refused")
	}
	if _, err := readWebPushKey(symlink); err == nil {
		t.Fatal("a symlink to a key was not refused")
	}

	if err := os.Chmod(keyFile, 0o640); err != nil {
		t.Fatal(err)
	}
	if _, err := readWebPushKey(keyFile); err == nil {
		t.Fatal("a group-readable key was not refused")
	}

	checkout := filepath.Join(directory, "checkout")
	if err := os.MkdirAll(filepath.Join(checkout, ".git"), 0o700); err != nil {
		t.Fatal(err)
	}
	if _, err := GenerateWebPushKey(filepath.Join(checkout, "key")); err == nil {
		t.Fatal("a key path in a checkout was not refused")
	}
}

func TestWorkerWebPushRequiresAMatchingKeyAndContact(t *testing.T) {
	t.Parallel()
	path := filepath.Join(t.TempDir(), "push-key")
	public, err := GenerateWebPushKey(path)
	if err != nil {
		t.Fatal(err)
	}
	other, err := GenerateWebPushKey(path + "-other")
	if err != nil {
		t.Fatal(err)
	}
	for _, scenario := range []struct {
		name     string
		key      string
		contact  string
		variable string
	}{
		{"local mail domain", public, "mailto:notifications@example.test", ""},
		{"third party mail domain", public, "mailto:notifications@example.org", varWebPushContact},
		{"web contact", public, "https://example.test/notifications", varWebPushContact},
		{"mismatched private key", other, "mailto:notifications@example.test", varWebPushKeyFile},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			env := map[string]string{
				varWebPush: "on", varWebPushPublicKey: scenario.key,
				varWebPushKeyFile: path, varWebPushContact: scenario.contact,
			}
			lookup := func(key string) (string, bool) {
				value, set := env[key]
				return value, set
			}
			settings, err := loadWorkerWebPush(lookup, "sender@example.test")
			if scenario.variable == "" {
				if err != nil || !settings.Enabled || settings.PrivateKey.IsZero() {
					t.Fatalf("local push configuration was refused: %v", err)
				}
				return
			}
			var invalid *SettingsError
			if !errors.As(err, &invalid) || invalid.Variable != scenario.variable {
				t.Fatalf("expected a refusal naming %s, got %v", scenario.variable, err)
			}
		})
	}
}
