package domain

import (
	"crypto/ecdh"
	"encoding/base64"
	"errors"
	"net/url"
	"strings"
	"unicode"
)

const maxPushEndpointSize = 2048

type PushSubscriptionID [16]byte

type PushService string

const (
	PushServiceGoogle    PushService = "google"
	PushServiceMozilla   PushService = "mozilla"
	PushServiceApple     PushService = "apple"
	PushServiceMicrosoft PushService = "microsoft"
)

var (
	ErrPushEndpoint = errors.New("invalid push endpoint")
	ErrPushP256DH   = errors.New("invalid push P-256 public key")
	ErrPushAuth     = errors.New("invalid push authentication secret")
)

func CanonicalPushEndpoint(raw string) (string, PushService, error) {
	if len(raw) == 0 || len(raw) > maxPushEndpointSize || strings.ContainsAny(raw, "#\\") ||
		strings.IndexFunc(raw, unicode.IsSpace) >= 0 {
		return "", "", ErrPushEndpoint
	}
	endpoint, err := url.Parse(raw)
	if err != nil || endpoint.Scheme != "https" || endpoint.User != nil || endpoint.Opaque != "" {
		return "", "", ErrPushEndpoint
	}

	host := strings.ToLower(endpoint.Hostname())
	authority := strings.ToLower(endpoint.Host)
	if authority != host && authority != host+":443" {
		return "", "", ErrPushEndpoint
	}
	service, ok := pushServiceForHost(host)
	if !ok {
		return "", "", ErrPushEndpoint
	}
	endpoint.Host = host
	canonical := endpoint.String()
	if len(canonical) > maxPushEndpointSize {
		return "", "", ErrPushEndpoint
	}
	return canonical, service, nil
}

func pushServiceForHost(host string) (PushService, bool) {
	switch host {
	case "fcm.googleapis.com":
		return PushServiceGoogle, true
	case "updates.push.services.mozilla.com":
		return PushServiceMozilla, true
	case "web.push.apple.com":
		return PushServiceApple, true
	}

	subdomain, ok := strings.CutSuffix(host, ".notify.windows.com")
	if !ok || len(host) > 253 {
		return "", false
	}
	for label := range strings.SplitSeq(subdomain, ".") {
		if len(label) == 0 || len(label) > 63 || label[0] == '-' || label[len(label)-1] == '-' {
			return "", false
		}
		for _, char := range label {
			if !(char >= 'a' && char <= 'z' || char >= '0' && char <= '9' || char == '-') {
				return "", false
			}
		}
	}
	return PushServiceMicrosoft, true
}

func ParsePushPublicKey(value string) ([]byte, error) {
	const uncompressedP256Size = 65
	if len(value) != base64.RawURLEncoding.EncodedLen(uncompressedP256Size) {
		return nil, ErrPushP256DH
	}
	key, err := base64.RawURLEncoding.Strict().DecodeString(value)
	if err != nil || len(key) != uncompressedP256Size {
		return nil, ErrPushP256DH
	}
	if _, err := ecdh.P256().NewPublicKey(key); err != nil {
		return nil, ErrPushP256DH
	}
	return key, nil
}

func ParsePushAuth(value string) ([]byte, error) {
	const authSize = 16
	if len(value) != base64.RawURLEncoding.EncodedLen(authSize) {
		return nil, ErrPushAuth
	}
	auth, err := base64.RawURLEncoding.Strict().DecodeString(value)
	if err != nil || len(auth) != authSize {
		return nil, ErrPushAuth
	}
	return auth, nil
}
