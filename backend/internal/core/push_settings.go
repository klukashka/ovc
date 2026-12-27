package core

import (
	"crypto/ecdh"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"net/mail"
	"strings"

	"ovc/backend/internal/domain"
)

const (
	varWebPush           = "OVC_WEB_PUSH"
	varWebPushPublicKey  = "OVC_WEB_PUSH_PUBLIC_KEY"
	varWebPushPrivateKey = "OVC_WEB_PUSH_PRIVATE_KEY"
	varWebPushKeyFile    = "OVC_WEB_PUSH_PRIVATE_KEY_FILE"
	varWebPushContact    = "OVC_WEB_PUSH_CONTACT"
)

type WebPushSettings struct {
	Enabled    bool
	PublicKey  string
	KeyID      [sha256.Size]byte
	PrivateKey Secret
	Contact    string
}

func loadAPIWebPush(lookup Lookup) (WebPushSettings, error) {
	if _, present := lookup(varWebPushPrivateKey); present {
		return WebPushSettings{}, &SettingsError{Variable: varWebPushPrivateKey, Problem: "must not be present in the API environment"}
	}

	return loadPushPublicKey(lookup)
}

func loadPushPublicKey(lookup Lookup) (WebPushSettings, error) {
	enabled, err := boolOr(lookup, varWebPush, false, "on", "off")
	if err != nil || !enabled {
		return WebPushSettings{}, err
	}
	publicKey, _ := lookup(varWebPushPublicKey)
	decoded, err := domain.ParsePushPublicKey(publicKey)
	if err != nil {
		return WebPushSettings{}, &SettingsError{Variable: varWebPushPublicKey, Problem: "must be an uncompressed P-256 point in unpadded base64url when push is enabled"}
	}
	return WebPushSettings{
		Enabled:   true,
		PublicKey: publicKey,
		KeyID:     sha256.Sum256(decoded),
	}, nil
}

func loadWorkerWebPush(lookup Lookup, sender string) (WebPushSettings, error) {
	if _, present := lookup(varWebPushPrivateKey); present {
		return WebPushSettings{}, &SettingsError{Variable: varWebPushPrivateKey, Problem: "use the private key file"}
	}
	push, err := loadPushPublicKey(lookup)
	if err != nil || !push.Enabled {
		return push, err
	}
	contact, _ := lookup(varWebPushContact)
	address, schemeOK := strings.CutPrefix(contact, "mailto:")
	from, fromOK := pushMailDomain(sender)
	domain, contactOK := pushMailDomain(address)
	if !schemeOK || !contactOK || !fromOK || !strings.EqualFold(domain, from) {
		return WebPushSettings{}, &SettingsError{Variable: varWebPushContact, Problem: "must be a mailto address on the email sending domain"}
	}

	path, _ := lookup(varWebPushKeyFile)
	encoded, err := readWebPushKey(path)
	if err != nil {
		return WebPushSettings{}, &SettingsError{Variable: varWebPushKeyFile, Problem: "must name an owner-only Web Push key file outside any checkout"}
	}
	private, err := DecodeWebPushKey(encoded)
	if err != nil {
		return WebPushSettings{}, &SettingsError{Variable: varWebPushKeyFile, Problem: "does not contain a valid Web Push private key"}
	}
	if base64.RawURLEncoding.EncodeToString(private.PublicKey().Bytes()) != push.PublicKey {
		return WebPushSettings{}, &SettingsError{Variable: varWebPushKeyFile, Problem: "does not match the configured public key"}
	}
	push.PrivateKey, push.Contact = encoded, contact
	return push, nil
}

func pushMailDomain(address string) (string, bool) {
	mailbox, err := mail.ParseAddress(address)
	if err != nil || mailbox.Address != address || strings.IndexFunc(address, func(char rune) bool {
		return !strings.ContainsRune("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789._+-@", char)
	}) >= 0 {
		return "", false
	}
	_, domain, found := strings.Cut(address, "@")
	return domain, found && domain != ""
}

func DecodeWebPushKey(value Secret) (*ecdh.PrivateKey, error) {
	encoded := strings.TrimSuffix(value.Reveal(), "\n")
	if len(encoded) != base64.RawURLEncoding.EncodedLen(32) {
		return nil, errors.New("invalid Web Push private key length")
	}
	decoded, err := base64.RawURLEncoding.Strict().DecodeString(encoded)
	if err != nil {
		return nil, err
	}
	return ecdh.P256().NewPrivateKey(decoded)
}
