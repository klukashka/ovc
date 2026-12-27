package accounts

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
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

func (s *Service) BrowserPushSession(ctx context.Context, value string) (*domain.SessionID, error) {
	cookie, ok := parseRefreshCookie(value)
	if !ok || !hmac.Equal(cookie.mac, s.deps.Keys.RefreshMAC(cookie.session, cookie.generation)) {
		return nil, nil
	}
	session, err := s.deps.Store.Repositories().Sessions.ByID(ctx, cookie.session)
	if errors.Is(err, repositories.ErrNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	now, err := s.deps.Clock.Instant(ctx)
	if err != nil {
		return nil, err
	}
	if session.RevokedAt != nil || !now.Before(session.ExpiresAt) {
		return nil, nil
	}
	presented := sha256.Sum256(cookie.random)
	current := cookie.generation == session.Generation && subtle.ConstantTimeCompare(presented[:], session.RefreshHash) == 1
	previous := cookie.generation == session.Generation-1 && subtle.ConstantTimeCompare(presented[:], session.PreviousPushRefreshHash) == 1
	if current || previous {
		return &session.ID, nil
	}
	return nil, nil
}

func retirePreviousBrowserPush(ctx context.Context, repos repositories.Repositories, previous *domain.SessionID, replacement domain.SessionID, now time.Time) error {
	if previous == nil || *previous == replacement {
		return nil
	}
	user, err := repos.Push.RetireBrowserSession(ctx, *previous, now)
	if errors.Is(err, repositories.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	_, err = repos.Push.DeleteOfSession(ctx, user, *previous)
	if errors.Is(err, repositories.ErrNotFound) {
		return nil
	}
	return err
}
