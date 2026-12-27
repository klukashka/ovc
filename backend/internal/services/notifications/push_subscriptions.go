package notifications

import (
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"errors"
	"log/slog"
	"time"

	"ovc/backend/internal/adapters/clock"
	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/accounts"
)

const (
	pushRegistrationPurpose = domain.RateLimitPurpose("push_subscriptions_hour")
	pushRegistrationLimit   = 20
	pushSubscriptionLimit   = 10
)

var ErrPushSubscriptionConflict = errors.New("push subscription conflict")

type PushSubscriptionDependencies struct {
	Store    *repositories.Store
	Clock    clock.Source
	Random   core.RandomSource
	Cipher   core.FieldCipher
	Keys     core.Keys
	Logger   *slog.Logger
	Settings core.WebPushSettings
}

type PushSubscriptions struct {
	deps PushSubscriptionDependencies
}

type PushRegistration struct {
	Endpoint string
	P256DH   string
	Auth     string
}

type pushCredentials struct {
	endpoint string
	service  domain.PushService
	p256dh   []byte
	auth     []byte
}

func NewPushSubscriptions(deps PushSubscriptionDependencies) *PushSubscriptions {
	return &PushSubscriptions{deps: deps}
}

func (p *PushSubscriptions) PublicKey() string {
	return p.deps.Settings.PublicKey
}

func (p *PushSubscriptions) Subscribed(ctx context.Context, principal accounts.Principal, endpointDigest, bindingDigest []byte) (bool, error) {
	repo := p.deps.Store.Repositories().Push
	if bindingDigest == nil {
		return repo.Has(ctx, principal.UserID, principal.SessionID, p.deps.Settings.KeyID[:], endpointDigest)
	}
	row, err := repo.BindingCredentials(ctx, principal.UserID, principal.SessionID, p.deps.Settings.KeyID[:], endpointDigest)
	if errors.Is(err, repositories.ErrNotFound) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	key, auth, err := p.bindingKeys(row.ID, row.P256dh, row.Auth)
	if err != nil {
		return false, err
	}
	exact := sha256.Sum256(bytes.Join([][]byte{endpointDigest, key, auth}, nil))
	return subtle.ConstantTimeCompare(exact[:], bindingDigest) == 1, nil
}

func (p *PushSubscriptions) Register(ctx context.Context, principal accounts.Principal, registration PushRegistration) error {
	now, err := p.deps.Clock.Instant(ctx)
	if err != nil {
		return err
	}
	if err := p.reserveRegistration(ctx, principal.UserID, now); err != nil {
		return err
	}
	credentials, err := validatePushRegistration(registration)
	if err != nil {
		return err
	}
	var event string
	err = p.deps.Store.WithTx(ctx, func(repos repositories.Repositories) error {
		if err := repos.Push.LockRegistration(ctx); err != nil {
			return err
		}
		lockedAt, err := p.lockSession(ctx, repos, principal, now, true)
		if err != nil {
			return err
		}
		event, err = p.replace(ctx, repos.Push, principal, credentials, lockedAt)
		return err
	})
	if err != nil {
		return err
	}
	if event != "" {
		p.log(ctx, event, principal, credentials.service)
	}
	return nil
}

func (p *PushSubscriptions) Unregister(ctx context.Context, principal accounts.Principal) error {
	now, err := p.deps.Clock.Instant(ctx)
	if err != nil {
		return err
	}
	var service domain.PushService
	err = p.deps.Store.WithTx(ctx, func(repos repositories.Repositories) error {
		if _, err := p.lockSession(ctx, repos, principal, now, false); err != nil {
			return err
		}
		var err error
		service, err = repos.Push.DeleteOfSession(ctx, principal.UserID, principal.SessionID)
		if errors.Is(err, repositories.ErrNotFound) {
			return nil
		}
		return err
	})
	if err != nil {
		return err
	}
	if service != "" {
		p.log(ctx, "push.unsubscribed", principal, service)
	}
	return nil
}

func (p *PushSubscriptions) lockSession(ctx context.Context, repos repositories.Repositories, principal accounts.Principal, now time.Time, registration bool) (time.Time, error) {
	if err := accounts.LockActingAccount(ctx, repos, principal, now, domain.AccountActive); err != nil {
		return time.Time{}, err
	}
	expires, retired, err := repos.Push.LockLiveSession(ctx, principal.UserID, principal.SessionID)
	if errors.Is(err, repositories.ErrNotFound) {
		return time.Time{}, accounts.ErrUnauthenticated
	}
	if err != nil {
		return time.Time{}, err
	}
	lockedAt, err := p.deps.Clock.InstantWithin(ctx, repos.TestClock)
	if err != nil {
		return time.Time{}, err
	}
	if !lockedAt.Before(expires) {
		return time.Time{}, accounts.ErrUnauthenticated
	}
	if registration && retired {
		return time.Time{}, ErrPushSubscriptionConflict
	}
	return lockedAt, nil
}

func (p *PushSubscriptions) reserveRegistration(ctx context.Context, user domain.UserID, now time.Time) error {
	window, retry := domain.FixedWindow(now, time.Hour)
	count, err := p.deps.Store.Repositories().RateLimits.Reserve(ctx, repositories.RateLimitSlot{
		Purpose: pushRegistrationPurpose, Subject: p.deps.Keys.ThrottleSubject(string(pushRegistrationPurpose), user.String()), WindowStart: window,
	})
	if err != nil {
		return err
	}
	if count > pushRegistrationLimit {
		return &accounts.ThrottledError{RetryAfter: retry}
	}
	return nil
}

func validatePushRegistration(registration PushRegistration) (pushCredentials, error) {
	endpoint, service, endpointErr := domain.CanonicalPushEndpoint(registration.Endpoint)
	key, keyErr := domain.ParsePushPublicKey(registration.P256DH)
	auth, authErr := domain.ParsePushAuth(registration.Auth)
	var issues []accounts.FieldProblem
	if endpointErr != nil {
		issues = append(issues, accounts.FieldProblem{Path: "body.endpoint", Code: domain.FieldInvalid})
	}
	if keyErr != nil {
		issues = append(issues, accounts.FieldProblem{Path: "body.keys.p256dh", Code: domain.FieldInvalid})
	}
	if authErr != nil {
		issues = append(issues, accounts.FieldProblem{Path: "body.keys.auth", Code: domain.FieldInvalid})
	}
	if len(issues) != 0 {
		return pushCredentials{}, &accounts.ValidationError{Fields: issues}
	}
	return pushCredentials{endpoint: endpoint, service: service, p256dh: key, auth: auth}, nil
}

func (p *PushSubscriptions) replace(ctx context.Context, repo repositories.PushSubscriptions, principal accounts.Principal, credentials pushCredentials, now time.Time) (string, error) {
	hash := sha256.Sum256([]byte(credentials.endpoint))
	existing, err := repo.LockByEndpoint(ctx, hash[:])
	endpointBound := err == nil
	if !endpointBound && !errors.Is(err, repositories.ErrNotFound) {
		return "", err
	}
	moving := endpointBound && existing.SessionID != principal.SessionID
	if endpointBound {
		matches, err := p.matches(existing, credentials)
		if err != nil {
			return "", err
		}
		if moving && !matches {
			return "", ErrPushSubscriptionConflict
		}
		if !moving && matches {
			return "", nil
		}
	}

	current, err := repo.LockBySession(ctx, principal.SessionID)
	currentBound := err == nil
	if !currentBound && !errors.Is(err, repositories.ErrNotFound) {
		return "", err
	}
	if !currentBound && (!endpointBound || existing.UserID != principal.UserID) {
		count, err := repo.Count(ctx, principal.UserID)
		if err != nil {
			return "", err
		}
		if count >= pushSubscriptionLimit {
			return "", ErrPushSubscriptionConflict
		}
	}

	row, err := p.encryptedRegistration(principal, credentials, hash, now)
	if err != nil {
		return "", err
	}
	if currentBound {
		if err := repo.Delete(ctx, current.ID); err != nil {
			return "", err
		}
	}
	if moving {
		if err := repo.Delete(ctx, existing.ID); err != nil {
			return "", err
		}
	}
	if err := repo.Create(ctx, row); err != nil {
		return "", err
	}
	if moving {
		return "push.moved", nil
	}
	return "push.subscribed", nil
}

func (p *PushSubscriptions) matches(row repositories.PushSubscription, credentials pushCredentials) (bool, error) {
	if subtle.ConstantTimeCompare(row.VapidKeyID, p.deps.Settings.KeyID[:]) == 0 {
		return false, nil
	}
	key, auth, err := p.bindingKeys(row.ID, row.P256dh, row.Auth)
	if err != nil {
		return false, err
	}
	return subtle.ConstantTimeCompare(key, credentials.p256dh)&subtle.ConstantTimeCompare(auth, credentials.auth) == 1, nil
}

func (p *PushSubscriptions) bindingKeys(id domain.PushSubscriptionID, encryptedKey, encryptedAuth []byte) ([]byte, []byte, error) {
	key, err := p.deps.Cipher.OpenForPushSubscription(id, core.PushSubscriptionP256DH, encryptedKey)
	if err != nil {
		return nil, nil, err
	}
	auth, err := p.deps.Cipher.OpenForPushSubscription(id, core.PushSubscriptionAuth, encryptedAuth)
	return key, auth, err
}

func (p *PushSubscriptions) encryptedRegistration(principal accounts.Principal, credentials pushCredentials, hash [sha256.Size]byte, now time.Time) (repositories.NewPushSubscription, error) {
	id, err := core.NewID[domain.PushSubscriptionID](p.deps.Random)
	if err != nil {
		return repositories.NewPushSubscription{}, err
	}
	endpoint, err := p.deps.Cipher.SealForPushSubscription(id, core.PushSubscriptionEndpoint, []byte(credentials.endpoint))
	if err != nil {
		return repositories.NewPushSubscription{}, err
	}
	key, err := p.deps.Cipher.SealForPushSubscription(id, core.PushSubscriptionP256DH, credentials.p256dh)
	if err != nil {
		return repositories.NewPushSubscription{}, err
	}
	auth, err := p.deps.Cipher.SealForPushSubscription(id, core.PushSubscriptionAuth, credentials.auth)
	if err != nil {
		return repositories.NewPushSubscription{}, err
	}
	return repositories.NewPushSubscription{
		ID: id, SessionID: principal.SessionID, UserID: principal.UserID,
		EndpointHash: hash[:], Endpoint: endpoint, P256dh: key, Auth: auth,
		PushService: credentials.service, VapidKeyID: p.deps.Settings.KeyID[:], CreatedAt: now,
	}, nil
}

func (p *PushSubscriptions) log(ctx context.Context, event string, principal accounts.Principal, provider domain.PushService) {
	p.deps.Logger.LogAttrs(ctx, slog.LevelInfo, event, slog.String("actor_user_id", principal.UserID.String()),
		slog.String("session_id", principal.SessionID.String()), slog.String("push_service", string(provider)))
}
