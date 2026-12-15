package accounts

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"errors"
	"log/slog"
	"net/netip"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

type ExternalResult struct {
	Session *SignIn
	Ticket  string
}

func (s *Service) CompleteExternalLogin(ctx context.Context, provider, subject string) (ExternalResult, error) {
	now, err := s.deps.Clock.Instant(ctx)
	if err != nil {
		return ExternalResult{}, err
	}
	var result ExternalResult
	var signedIn domain.UserID
	err = s.deps.Store.WithTx(ctx, func(repos repositories.Repositories) error {
		user, err := repos.Users.IdentityOwner(ctx, provider, subject)
		if errors.Is(err, repositories.ErrNotFound) {
			_, ticket, err := core.RandomToken(s.deps.Random, 32)
			if err != nil {
				return err
			}
			hash := sha256.Sum256([]byte(ticket))
			result.Ticket = ticket
			return repos.Users.StoreIdentityReceipt(ctx, repositories.NewIdentityReceipt{Provider: provider, Subject: subject, TicketHash: hash[:], ExpiresAt: now.Add(ExternalLoginLifetime)})
		}
		if err != nil {
			return err
		}
		locked, err := repos.Users.LockCredentials(ctx, user)
		if err != nil {
			return err
		}
		if locked.State == domain.AccountBlocked {
			return ErrAccountBlocked
		}
		if locked.State != domain.AccountActive {
			return ErrInvalidCredentials
		}
		current, err := repos.Users.IdentityOwner(ctx, provider, subject)
		if errors.Is(err, repositories.ErrNotFound) || (err == nil && current != user) {
			return ErrInvalidCredentials
		}
		if err != nil {
			return err
		}
		session, err := s.newSession(user, now)
		if err != nil {
			return err
		}
		if err := repos.Sessions.Create(ctx, session.row); err != nil {
			return err
		}
		signIn, err := s.signIn(user, session.row.ID, 1, session.random, session.row.ExpiresAt, now)
		if err != nil {
			return err
		}
		signedIn = user
		result.Session = &signIn
		return nil
	})
	if err != nil {
		return ExternalResult{}, err
	}
	if result.Session != nil {
		s.deps.Logger.LogAttrs(ctx, slog.LevelInfo, "auth.login.succeeded", userAttribute(signedIn))
	}
	return result, nil
}

func consumeReceipt(ctx context.Context, repos repositories.Repositories, ticket string, now time.Time) (repositories.IdentityReceipt, error) {
	if len(ticket) != 43 {
		return repositories.IdentityReceipt{}, ErrTokenInvalid
	}
	hash := sha256.Sum256([]byte(ticket))
	proof, err := repos.Users.ConsumeIdentityReceipt(ctx, hash[:], now)
	if errors.Is(err, repositories.ErrNotFound) {
		return repositories.IdentityReceipt{}, ErrTokenInvalid
	}
	return proof, err
}

func attachIdentity(ctx context.Context, repos repositories.Repositories, user domain.UserID, proof repositories.IdentityReceipt, now time.Time, verification []byte) error {
	ok, err := repos.Users.LinkIdentity(ctx, repositories.IdentityLink{VerificationHash: verification, UserID: user, Provider: proof.Provider, Subject: proof.Subject, CreatedAt: now})
	if err != nil {
		return err
	}
	if !ok {
		return ErrTokenInvalid
	}
	return nil
}

func (s *Service) LinkExternalLogin(ctx context.Context, principal Principal, ticket, password, consentVersion string) error {
	now, err := s.deps.Clock.Instant(ctx)
	if err != nil {
		return err
	}
	user, err := s.verifyCurrentPassword(ctx, principal.UserID, password, fieldPassword, now)
	if err != nil {
		return err
	}
	return s.deps.Store.WithTx(ctx, func(repos repositories.Repositories) error {
		if err := LockActingAccount(ctx, repos, principal, now, domain.AccountActive); err != nil {
			return err
		}
		current, err := repos.Users.LockCredentials(ctx, principal.UserID)
		if err != nil {
			return err
		}
		if subtle.ConstantTimeCompare([]byte(current.PasswordHash), []byte(user.PasswordHash)) != 1 {
			return ErrTokenInvalid
		}
		proof, err := consumeReceipt(ctx, repos, ticket, now)
		if err != nil {
			return err
		}
		if current.ExternalConsentVersion != string(domain.CurrentConsentVersion) {
			if consentVersion != string(domain.CurrentConsentVersion) {
				return invalid("body.consent_version", domain.FieldRequired)
			}
			if err := repos.Users.AcceptExternalConsent(ctx, principal.UserID, now); err != nil {
				return err
			}
		}
		return attachIdentity(ctx, repos, principal.UserID, proof, now, nil)
	})
}

func (s *Service) RegisterExternal(ctx context.Context, registration Registration, ticket string, address netip.Addr) error {
	if len(ticket) != 43 {
		return ErrTokenInvalid
	}
	_, unusable, err := core.RandomToken(s.deps.Random, 32)
	if err != nil {
		return err
	}
	registration.Password = unusable
	registration.identityTicket = ticket
	return s.Register(ctx, registration, address)
}

var errDifferentRegistration = errors.New("the registration belongs to another browser")

func (s *Service) ConfirmExternalEmail(ctx context.Context, token, receipt string) (Confirmation, bool, error) {
	if len(receipt) != 43 {
		return Confirmation{}, false, nil
	}
	now, err := s.deps.Clock.Instant(ctx)
	if err != nil {
		return Confirmation{}, false, err
	}
	stored, err := s.usableToken(ctx, token, domain.EmailPurposeVerify, now)
	if err != nil {
		return Confirmation{}, false, err
	}
	hash := sha256.Sum256([]byte(receipt))
	announce := Announce(Silent)
	var outcome domain.LinkOutcome
	err = s.deps.Store.WithTx(ctx, func(repos repositories.Repositories) error {
		if _, err := consumeFor(ctx, repos, stored, now, domain.AccountUnverified); err != nil {
			return err
		}
		matched, err := repos.Users.ConfirmExternalRegistration(ctx, stored.UserID, hash[:])
		if err != nil {
			return err
		}
		if !matched {
			return errDifferentRegistration
		}
		if err := repos.Users.ConfirmExternalSignUpConsent(ctx, stored.UserID); err != nil {
			return err
		}
		confirmed, err := repos.Users.ConfirmEmail(ctx, stored.UserID, now)
		if err != nil {
			return err
		}
		if !confirmed {
			return ErrTokenInvalid
		}
		if err := closeEmailRequests(ctx, repos, stored.UserID); err != nil {
			return err
		}
		outcome, announce, err = s.deps.Tutoring.OnEmailConfirmed(ctx, repos, stored.UserID, false, now)
		return err
	})
	if errors.Is(err, errDifferentRegistration) {
		return Confirmation{}, false, nil
	}
	if err != nil {
		return Confirmation{}, false, err
	}
	announce(ctx)
	s.deps.Logger.LogAttrs(ctx, slog.LevelInfo, "auth.email.confirmed", userAttribute(stored.UserID), slog.String("path", "external"))
	return Confirmation{Outcome: reported(outcome)}, true, nil
}
