package webpush

import (
	"bytes"
	"crypto/ecdh"
	"encoding/base64"
	"encoding/binary"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"strings"
	"testing"
)

const (
	rfc8291Body = "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml" +
		"mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT" +
		"pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN"
	rfc8291Payload  = "V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24"
	rfc8291Receiver = "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94"
	rfc8291Auth     = "BTBZMqHH6r4Tts7J_aSIgg"
)

func TestEncryptRFC8291Vector(t *testing.T) {
	receiver := vectorKey(t, rfc8291Receiver)
	sender := vectorKey(t, "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw")
	salt := [saltSize]byte(decodeVector(t, "DGv6ra1nlYgDCS1FRnbzlw"))
	auth := decodeVector(t, rfc8291Auth)
	payload := decodeVector(t, rfc8291Payload)
	expected := decodeVector(t, rfc8291Body)
	encrypt := newVectorEncryptor(sender, receiver.PublicKey(), salt, auth)

	body := encrypt(t, payload)

	if !bytes.Equal(body, expected) {
		t.Fatal("encrypted body differs from the RFC 8291 vector")
	}
}

func TestDecryptRFC8291Vector(t *testing.T) {
	receiver := vectorKey(t, rfc8291Receiver)
	auth := decodeVector(t, rfc8291Auth)
	expected := append(decodeVector(t, rfc8291Payload), delimiter)
	body := decodeVector(t, rfc8291Body)

	plaintext := openTestRecord(t, body, receiver, auth)

	if !bytes.Equal(plaintext, expected) {
		t.Fatal("decrypted record differs from the RFC 8291 vector")
	}
}

func TestEncryptFixedLength(t *testing.T) {
	receiver := vectorKey(t, "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94")
	auth := decodeVector(t, "BTBZMqHH6r4Tts7J_aSIgg")
	receiverKey := receiver.PublicKey().Bytes()
	var previous []byte
	for _, kind := range []string{
		"lesson.reminder_24h", "lesson.reminder_1h", "lesson.moved", "lesson.cancelled", "lesson.series_changed",
	} {
		payload := []byte(`{"k":"` + kind + `","id":"00000000-0000-4000-8000-000000000001"}`)
		expected := make([]byte, paddedPlainSize)
		copy(expected, payload)
		expected[len(payload)] = delimiter

		body, err := Encrypt(payload, receiverKey, auth)
		if err != nil {
			t.Fatal(err)
		}
		plaintext := openTestRecord(t, body, receiver, auth)

		if len(body) != headerSize+paddedPlainSize+16 {
			t.Fatalf("unexpected body length: %d", len(body))
		}
		if previous != nil && (bytes.Equal(body[:saltSize], previous[:saltSize]) ||
			bytes.Equal(body[saltSize+5:headerSize], previous[saltSize+5:headerSize])) {
			t.Fatal("pushes reuse a salt or ephemeral public key")
		}
		previous = body
		if !bytes.Equal(plaintext, expected) {
			t.Fatal("decrypted payload differs or lacks RFC 8188 padding")
		}
	}
}

func TestEncryptRefusesMalformedInputs(t *testing.T) {
	receiver := vectorKey(t, "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94").PublicKey().Bytes()
	auth := make([]byte, saltSize)
	payload := []byte("test")
	for _, test := range []struct {
		name               string
		payload, key, auth []byte
	}{
		{"empty payload", nil, receiver, auth},
		{"no space for delimiter", make([]byte, paddedPlainSize), receiver, auth},
		{"not a P-256 point", payload, make([]byte, p256PublicSize), auth},
		{"short auth secret", payload, receiver, auth[:saltSize-1]},
	} {
		t.Run(test.name, func(t *testing.T) {
			if body, err := Encrypt(test.payload, test.key, test.auth); err == nil || body != nil {
				t.Fatal("malformed inputs were accepted")
			}
		})
	}
}

func TestPushVectorConstructorIsTestOnly(t *testing.T) {
	entries, err := os.ReadDir(".")
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range entries {
		name := entry.Name()
		if !strings.HasSuffix(name, ".go") || strings.HasSuffix(name, "_test.go") {
			continue
		}
		file, err := parser.ParseFile(token.NewFileSet(), name, nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		for _, declaration := range file.Decls {
			function, ok := declaration.(*ast.FuncDecl)
			if !ok {
				continue
			}
			if function.Name.Name == "newVectorEncryptor" {
				t.Errorf("%s defines the vector constructor", name)
			}
			ast.Inspect(function.Body, func(node ast.Node) bool {
				ident, ok := node.(*ast.Ident)
				if ok && (ident.Name == "newVectorEncryptor" || (ident.Name == "sealRecord" && function.Name.Name != "Encrypt")) {
					t.Errorf("%s: unexpected %s reference in %s", name, ident.Name, function.Name.Name)
				}
				return true
			})
		}
	}
}

func newVectorEncryptor(sender *ecdh.PrivateKey, receiver *ecdh.PublicKey, salt [saltSize]byte, auth []byte) func(*testing.T, []byte) []byte {
	return func(t *testing.T, payload []byte) []byte {
		t.Helper()
		body, err := sealRecord(append(bytes.Clone(payload), delimiter), sender, receiver, salt, auth)
		if err != nil {
			t.Fatal(err)
		}
		return body
	}
}

func openTestRecord(t *testing.T, body []byte, receiver *ecdh.PrivateKey, auth []byte) []byte {
	t.Helper()
	if len(body) <= headerSize || body[saltSize+4] != p256PublicSize ||
		binary.BigEndian.Uint32(body[saltSize:saltSize+4]) != recordSize {
		t.Fatal("invalid aes128gcm header")
	}
	sender, err := ecdh.P256().NewPublicKey(body[saltSize+5 : headerSize])
	if err != nil {
		t.Fatal(err)
	}
	aead, nonce, err := recordCipher(receiver, sender, [saltSize]byte(body[:saltSize]), auth, receiver.PublicKey().Bytes(), sender.Bytes())
	if err != nil {
		t.Fatal(err)
	}
	plaintext, err := aead.Open(nil, nonce, body[headerSize:], nil)
	if err != nil {
		t.Fatal(err)
	}
	return plaintext
}

func vectorKey(t *testing.T, value string) *ecdh.PrivateKey {
	t.Helper()
	key, err := ecdh.P256().NewPrivateKey(decodeVector(t, value))
	if err != nil {
		t.Fatal(err)
	}
	return key
}

func decodeVector(t *testing.T, value string) []byte {
	t.Helper()
	decoded, err := base64.RawURLEncoding.Strict().DecodeString(value)
	if err != nil {
		t.Fatal(err)
	}
	return decoded
}
