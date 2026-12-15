package accounts

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"net/netip"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/repositories"
)

type ExternalLoginAttempt struct {
	State    string
	Browser  string
	Verifier string
}

const ExternalLoginLifetime = 5 * time.Minute

var externalStartLimit = rateLimit{purpose: "external_login_address", window: 15 * time.Minute, limit: 30}

func (s *Service) BeginExternalLogin(ctx context.Context, provider string, address netip.Addr) (ExternalLoginAttempt, error) {
	if provider != "yandex" && provider != "vk" {
		return ExternalLoginAttempt{}, ErrInvalidCredentials
	}
	now, err := s.deps.Clock.Instant(ctx)
	if err != nil {
		return ExternalLoginAttempt{}, err
	}
	if err := s.reserveAddress(ctx, address, now, externalStartLimit); err != nil {
		return ExternalLoginAttempt{}, err
	}
	_, state, err := core.RandomToken(s.deps.Random, 32)
	if err != nil {
		return ExternalLoginAttempt{}, err
	}
	_, browser, err := core.RandomToken(s.deps.Random, 32)
	if err != nil {
		return ExternalLoginAttempt{}, err
	}
	stateHash := sha256.Sum256([]byte(state))
	browserHash := sha256.Sum256([]byte(browser))
	err = s.deps.Store.Repositories().Users.CreateIdentityAttempt(ctx, repositories.IdentityAttempt{StateHash: stateHash[:], BrowserHash: browserHash[:], Provider: provider, ExpiresAt: now.Add(ExternalLoginLifetime)})
	if err != nil {
		return ExternalLoginAttempt{}, err
	}
	return ExternalLoginAttempt{State: state, Browser: browser, Verifier: s.externalVerifier(state, browser)}, nil
}

func (s *Service) externalVerifier(state, browser string) string {
	return base64.RawURLEncoding.EncodeToString(s.deps.Keys.ExternalPKCE(state, browser))
}

func (s *Service) ConsumeExternalLogin(ctx context.Context, provider, state, browser string) (string, error) {
	if len(state) != 43 || len(browser) != 43 {
		return "", ErrInvalidCredentials
	}
	now, err := s.deps.Clock.Instant(ctx)
	if err != nil {
		return "", err
	}
	stateHash := sha256.Sum256([]byte(state))
	browserHash := sha256.Sum256([]byte(browser))
	ok, err := s.deps.Store.Repositories().Users.ConsumeIdentityAttempt(ctx, repositories.IdentityAttemptUse{StateHash: stateHash[:], BrowserHash: browserHash[:], Provider: provider, Now: now})
	if err != nil {
		return "", err
	}
	if !ok {
		return "", ErrInvalidCredentials
	}
	return s.externalVerifier(state, browser), nil
}
