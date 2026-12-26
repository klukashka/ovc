package core

import (
	"crypto/sha256"

	"ovc/backend/internal/domain"
)

const (
	varWebPush           = "OVC_WEB_PUSH"
	varWebPushPublicKey  = "OVC_WEB_PUSH_PUBLIC_KEY"
	varWebPushPrivateKey = "OVC_WEB_PUSH_PRIVATE_KEY"
)

type WebPushSettings struct {
	Enabled   bool
	PublicKey string
	KeyID     [sha256.Size]byte
}

func loadAPIWebPush(lookup Lookup) (WebPushSettings, error) {
	if _, present := lookup(varWebPushPrivateKey); present {
		return WebPushSettings{}, &SettingsError{Variable: varWebPushPrivateKey, Problem: "must not be present in the API environment"}
	}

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
