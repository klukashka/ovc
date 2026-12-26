package webpush

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/asn1"
	"encoding/json"
	"math/big"
	"strings"
	"testing"
	"time"
)

func TestRFC8292(t *testing.T) {
	token := "eyJ0eXAiOiJKV1QiLCJhbGciOiJFUzI1NiJ9.eyJhdWQiOiJodHRwczovL3" +
		"B1c2guZXhhbXBsZS5uZXQiLCJleHAiOjE0NTM1MjM3NjgsInN1YiI6Im1ha" +
		"Wx0bzpwdXNoQGV4YW1wbGUuY29tIn0.i3CYb7t4xfxCDquptFOepC9GAu_H" +
		"LGkMlMuCGSK2rpiUfnK9ojFwDXb1JrErtmysazNjjvW2L9OkSSHzvoD1oA"
	key := "BA1Hxzyi1RUM1b5wjxsn7nGxAszw2u61m164i3MrAIxHF6YK5h4SDYic-dR" +
		"uU_RCPCfA5aq9ojSwk5Y2EmClBPs"
	claims := verifyTestToken(t, token, key)
	if claims != (vapidClaims{"https://push.example.net", 1453523768, "mailto:push@example.com"}) {
		t.Fatalf("unexpected claims: %+v", claims)
	}
}

func TestVAPIDAuthorization(t *testing.T) {
	scalar := decodeVector(t, "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw")
	signer, err := NewVAPIDSigner(scalar, "mailto:push@example.com")
	if err != nil {
		t.Fatal(err)
	}
	expectedKey := "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8"

	now := time.Unix(1800000000, 345000000)
	for endpoint, audience := range map[string]string{
		"https://Push.Example.NET:443/path?token=" + rand.Text(): "https://push.example.net",
		"https://127.0.0.1:8443/push":                            "https://127.0.0.1:8443",
	} {
		t.Run(audience, func(t *testing.T) {
			header, err := signer.Authorization(endpoint, now)
			if err != nil {
				t.Fatal(err)
			}
			credentials, ok := strings.CutPrefix(header, "vapid t=")
			token, key, separated := strings.Cut(credentials, ", k=")
			if !ok || !separated || key != expectedKey {
				t.Fatal("unexpected VAPID authorization header")
			}
			claims := verifyTestToken(t, token, key)
			if claims.Audience != audience || claims.Subject != "mailto:push@example.com" ||
				claims.Expires != now.Add(12*time.Hour).Unix() {
				t.Fatalf("unexpected claims: %+v", claims)
			}
		})
	}
}

func TestVAPIDRejectsInvalidAudience(t *testing.T) {
	scalar := decodeVector(t, "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw")
	signer, err := NewVAPIDSigner(scalar, "mailto:push@example.com")
	if err != nil {
		t.Fatal(err)
	}
	now := time.Unix(1800000000, 0)

	for _, endpoint := range []string{"invalid", "http://push.example.net/path", "https://user@push.example.net"} {
		if _, err := signer.Authorization(endpoint, now); err == nil {
			t.Errorf("invalid audience accepted: %s", endpoint)
		}
	}
}

func TestVAPIDSignerRejectsBadSettings(t *testing.T) {
	validScalar := decodeVector(t, "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw")
	for _, test := range []struct {
		name, contact string
		scalar        []byte
	}{
		{"zero scalar", "mailto:push@example.com", make([]byte, 32)},
		{"wrong scheme", "https://example.com", validScalar},
		{"missing domain", "mailto:invalid", validScalar},
		{"query", "mailto:push@example.com?body=invalid", validScalar},
		{"unsafe character", "mailto:push&ops@example.com", validScalar},
		{"non-ASCII character", "mailto:püsh@example.com", validScalar},
	} {
		t.Run(test.name, func(t *testing.T) {
			_, err := NewVAPIDSigner(test.scalar, test.contact)

			if err == nil {
				t.Fatal("invalid VAPID settings accepted")
			}
		})
	}
}

func verifyTestToken(t *testing.T, token, key string) vapidClaims {
	t.Helper()
	parts := strings.Split(token, ".")
	if len(parts) != 3 || string(decodeVector(t, parts[0])) != `{"typ":"JWT","alg":"ES256"}` {
		t.Fatal("unexpected VAPID token header")
	}
	public, err := ecdsa.ParseUncompressedPublicKey(elliptic.P256(), decodeVector(t, key))
	if err != nil {
		t.Fatal(err)
	}
	sig := decodeVector(t, parts[2])
	if len(sig) != 64 {
		t.Fatal("VAPID signature is not a pair of 32-byte integers")
	}
	der, err := asn1.Marshal(ecdsaSignature{
		R: new(big.Int).SetBytes(sig[:32]),
		S: new(big.Int).SetBytes(sig[32:]),
	})
	if err != nil {
		t.Fatal(err)
	}
	digest := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
	if !ecdsa.VerifyASN1(public, digest[:], der) {
		t.Fatal("VAPID signature did not verify")
	}
	var claims vapidClaims
	if err := json.Unmarshal(decodeVector(t, parts[1]), &claims); err != nil {
		t.Fatal(err)
	}
	return claims
}
