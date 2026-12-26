package webpush

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/asn1"
	"encoding/base64"
	"encoding/json"
	"errors"
	"math/big"
	"net/mail"
	"net/url"
	"strings"
	"time"
)

const (
	vapidHeader   = `{"typ":"JWT","alg":"ES256"}`
	vapidTTL      = 12 * time.Hour
	signaturePart = 32
)

type VAPIDSigner struct {
	private *ecdsa.PrivateKey
	public  string
	contact string
}

type vapidClaims struct {
	Audience string `json:"aud"`
	Expires  int64  `json:"exp"`
	Subject  string `json:"sub"`
}

type ecdsaSignature struct {
	R, S *big.Int
}

func NewVAPIDSigner(privateScalar []byte, contact string) (*VAPIDSigner, error) {
	address, ok := strings.CutPrefix(contact, "mailto:")
	if !ok || strings.IndexFunc(address, func(char rune) bool {
		return !strings.ContainsRune("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789._+-@", char)
	}) >= 0 {
		return nil, errors.New("invalid VAPID contact")
	}
	mailbox, err := mail.ParseAddress(address)
	if err != nil || mailbox.Address != address {
		return nil, errors.New("invalid VAPID contact")
	}

	private, err := ecdsa.ParseRawPrivateKey(elliptic.P256(), privateScalar)
	if err != nil {
		return nil, errors.New("invalid VAPID private key")
	}
	public, err := private.PublicKey.Bytes()
	if err != nil {
		return nil, errors.New("invalid VAPID public key")
	}
	return &VAPIDSigner{
		private: private,
		public:  base64.RawURLEncoding.EncodeToString(public),
		contact: contact,
	}, nil
}

func (signer *VAPIDSigner) PublicKey() string {
	return signer.public
}

func (signer *VAPIDSigner) Authorization(endpoint string, now time.Time) (string, error) {
	parsed, err := url.Parse(endpoint)
	if err != nil || parsed.Scheme != "https" || parsed.Hostname() == "" || parsed.User != nil {
		return "", errors.New("invalid VAPID audience")
	}
	host := strings.ToLower(parsed.Host)
	if parsed.Port() == "443" {
		host = strings.TrimSuffix(host, ":443")
	}
	claims, err := json.Marshal(vapidClaims{
		Audience: "https://" + host,
		Expires:  now.Add(vapidTTL).Unix(),
		Subject:  signer.contact,
	})
	if err != nil {
		return "", errors.New("could not encode VAPID claims")
	}
	signingInput := base64.RawURLEncoding.EncodeToString([]byte(vapidHeader)) + "." + base64.RawURLEncoding.EncodeToString(claims)
	digest := sha256.Sum256([]byte(signingInput))
	der, err := ecdsa.SignASN1(rand.Reader, signer.private, digest[:])
	if err != nil {
		return "", errors.New("could not sign VAPID token")
	}
	var parts ecdsaSignature
	rest, err := asn1.Unmarshal(der, &parts)
	if err != nil || len(rest) != 0 || parts.R == nil || parts.S == nil ||
		parts.R.BitLen() > 8*signaturePart || parts.S.BitLen() > 8*signaturePart {
		return "", errors.New("invalid VAPID signature encoding")
	}

	var signature [2 * signaturePart]byte
	parts.R.FillBytes(signature[:signaturePart])
	parts.S.FillBytes(signature[signaturePart:])
	token := signingInput + "." + base64.RawURLEncoding.EncodeToString(signature[:])
	return "vapid t=" + token + ", k=" + signer.PublicKey(), nil
}
