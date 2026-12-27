package accounts

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"errors"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

func (s *Service) RefreshCookieNamesSession(value string, id domain.SessionID) bool {
	cookie, ok := parseRefreshCookie(value)
	return ok && cookie.session == id && hmac.Equal(cookie.mac, s.deps.Keys.RefreshMAC(cookie.session, cookie.generation))
}

func (s *Service) EndedRefreshCookie(ctx context.Context, value string, id domain.SessionID) (bool, error) {
	if !s.RefreshCookieNamesSession(value, id) {
		return false, nil
	}
	session, err := s.deps.Store.Repositories().Sessions.ByID(ctx, id)
	if errors.Is(err, repositories.ErrNotFound) {
		return true, nil
	}
	if err != nil {
		return false, err
	}
	return session.RevokedAt != nil, nil
}

type BrowserPushProof struct {
	session    domain.SessionID
	generation int64
	hash       [sha256.Size]byte
}

func (s *Service) BrowserPushProof(value string) *BrowserPushProof {
	cookie, ok := parseRefreshCookie(value)
	if !ok || !hmac.Equal(cookie.mac, s.deps.Keys.RefreshMAC(cookie.session, cookie.generation)) {
		return nil
	}
	return &BrowserPushProof{session: cookie.session, generation: cookie.generation, hash: sha256.Sum256(cookie.random)}
}

func retirePreviousBrowserPush(ctx context.Context, repos repositories.Repositories, previous *BrowserPushProof, replacement domain.SessionID, now time.Time) error {
	if previous == nil || previous.session == replacement {
		return nil
	}
	user, err := repos.Push.RetireBrowserSession(ctx, previous.session, previous.generation, previous.hash[:], now)
	if errors.Is(err, repositories.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	_, err = repos.Push.DeleteOfSession(ctx, user, previous.session)
	if errors.Is(err, repositories.ErrNotFound) {
		return nil
	}
	return err
}
