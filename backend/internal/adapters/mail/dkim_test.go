package mail_test

import (
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/base64"
	"encoding/pem"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/emersion/go-msgauth/dkim"

	"ovc/backend/internal/adapters/mail"
	"ovc/backend/internal/core"
)

func signedSMTP(t *testing.T) (*mail.SMTP, smtpServer, []byte) {
	t.Helper()
	server := serveSMTP(t, true, true)
	config := testSMTPConfig(server.port, core.SMTPImplicit, server.roots, 5*time.Second)
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	pub, err := x509.MarshalPKIXPublicKey(&key.PublicKey)
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "dkim")
	if err := os.WriteFile(path, pem.EncodeToMemory(&pem.Block{Type: "RSA PRIVATE KEY", Bytes: x509.MarshalPKCS1PrivateKey(key)}), 0o600); err != nil {
		t.Fatal(err)
	}
	config.DKIM, err = mail.LoadDKIM(config.From, "ovc1", path)
	if err != nil {
		t.Fatal(err)
	}
	client := mail.NewSMTP(config)
	t.Cleanup(func() {
		if err := client.Close(); err != nil {
			t.Error(err)
		}
	})
	return client, server, pub
}

func TestInsecureUnsubscribeNeverReachesSMTP(t *testing.T) {
	client, server, _ := signedSMTP(t)
	sent := message("student@example.org", "Homework")
	sent.Unsubscribe = "http://ovc.example/unsubscribe"

	err := client.Send(t.Context(), sent)

	if !errors.Is(err, mail.ErrInvalidMessage) || server.captured.authentications() != 0 {
		t.Fatal("insecure unsubscribe reached SMTP")
	}
}

func TestSignedSMTP(t *testing.T) {
	for name, link := range map[string]string{"optional": "https://ovc.example/unsubscribe?token=synthetic", "mandatory": ""} {
		t.Run(name, func(t *testing.T) {
			client, server, pub := signedSMTP(t)
			sent := message("student@example.org", "Homework")
			sent.HTML = `<img src="cid:ovc-logo"><img src="cid:ovc-lesson">`
			sent.Unsubscribe = link

			sendErr := client.Send(t.Context(), sent)

			inbox := server.captured.to(sent.To)
			if sendErr != nil || len(inbox) != 1 {
				t.Fatal("unexpected delivery count")
			}
			item := inbox[0]
			verified, err := dkim.VerifyWithOptions(strings.NewReader(item.Raw), &dkim.VerifyOptions{LookupTXT: func(name string) ([]string, error) {
				if name != "ovc1._domainkey.ovc.example" {
					return nil, errors.New("wrong selector or domain")
				}
				return []string{"v=DKIM1; k=rsa; p=" + base64.StdEncoding.EncodeToString(pub)}, nil
			}})
			if err != nil || len(verified) != 1 || verified[0].Err != nil || verified[0].Domain != "ovc.example" {
				t.Fatal("invalid signature after SMTP")
			}
			headers := ":" + strings.ToLower(strings.Join(verified[0].HeaderKeys, ":")) + ":"
			for _, h := range []string{"list-unsubscribe", "list-unsubscribe-post"} {
				if strings.Contains(headers, ":"+h+":") != (link != "") {
					t.Fatal("unexpected signed headers")
				}
			}
			if link == "" && (item.OneClick != "" || item.Unsubscribe != "") {
				t.Fatal("mandatory mail contains an unsubscribe header")
			}
		})
	}
}

func TestInvalidDKIMKey(t *testing.T) {
	dir := t.TempDir()
	files := map[string]string{"missing": filepath.Join(dir, "missing"), "invalid": filepath.Join(dir, "invalid")}
	if err := os.WriteFile(files["invalid"], []byte("invalid"), 0o600); err != nil {
		t.Fatal(err)
	}
	for name, bits := range map[string]int{"weak": 1536, "symlink": 2048} {
		key, err := rsa.GenerateKey(rand.Reader, bits)
		if err != nil {
			t.Fatal(err)
		}
		path := filepath.Join(dir, name)
		if err := os.WriteFile(path, pem.EncodeToMemory(&pem.Block{Type: "RSA PRIVATE KEY", Bytes: x509.MarshalPKCS1PrivateKey(key)}), 0o600); err != nil {
			t.Fatal(err)
		}
		if name == "symlink" {
			if err := os.Symlink(path, path+".link"); err != nil {
				t.Fatal(err)
			}
			path += ".link"
		}
		files[name] = path
	}
	for name, path := range files {
		t.Run(name, func(t *testing.T) {
			const sender = "a@example.org"

			signer, err := mail.LoadDKIM(sender, "ovc1", path)

			if signer != nil || err == nil || strings.Contains(err.Error(), dir) {
				t.Fatal("unsafe key failure")
			}
		})
	}
}
