package repositories

import (
	"context"
	"time"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type IdentityAttempt = dbgen.CreateExternalLoginAttemptParams
type IdentityAttemptUse = dbgen.ConsumeExternalLoginAttemptParams
type IdentityLink = dbgen.LinkExternalIdentityParams

func (r Users) CreateIdentityAttempt(ctx context.Context, attempt IdentityAttempt) error {
	return done(r.queries.CreateExternalLoginAttempt(ctx, attempt), "create external sign-in attempt")
}

func (r Users) ConsumeIdentityAttempt(ctx context.Context, use IdentityAttemptUse) (bool, error) {
	count, err := r.queries.ConsumeExternalLoginAttempt(ctx, use)
	return applied(count, err, "consume external sign-in attempt")
}

func (r Users) PurgeIdentityAttempts(ctx context.Context, now time.Time) error {
	if err := r.queries.PurgeExpiredIdentityReceipts(ctx, now); err != nil {
		return done(err, "purge expired external identity receipts")
	}
	return done(r.queries.PurgeExpiredExternalLoginAttempts(ctx, now), "purge expired external sign-in attempts")
}

func (r Users) IdentityOwner(ctx context.Context, provider, subject string) (domain.UserID, error) {
	id, err := r.queries.ExternalIdentityUser(ctx, dbgen.ExternalIdentityUserParams{Provider: provider, Subject: subject})
	return one(id, err, "external identity owner")
}

func (r Users) LinkIdentity(ctx context.Context, link IdentityLink) (bool, error) {
	count, err := r.queries.LinkExternalIdentity(ctx, link)
	return applied(count, err, "link external identity")
}

func (r Users) DeleteIdentities(ctx context.Context, user domain.UserID) error {
	return done(r.queries.DeleteExternalIdentities(ctx, user), "remove external sign-in identities")
}

type IdentityReceipt = dbgen.UseIdentityReceiptRow
type NewIdentityReceipt = dbgen.CreateIdentityReceiptParams

func (r Users) RequireInitialPasswordSetup(ctx context.Context, user domain.UserID) error {
	return done(r.queries.RequireInitialPasswordSetup(ctx, user), "mark external registration for password setup")
}

func (r Users) StoreIdentityReceipt(ctx context.Context, receipt NewIdentityReceipt) error {
	return done(r.queries.CreateIdentityReceipt(ctx, receipt), "store external identity receipt")
}

func (r Users) ConsumeIdentityReceipt(ctx context.Context, hash []byte, now time.Time) (IdentityReceipt, error) {
	proof, err := r.queries.UseIdentityReceipt(ctx, dbgen.UseIdentityReceiptParams{TicketHash: hash, Now: now})
	return one(proof, err, "consume external identity receipt")
}

func (r Users) ConfirmExternalRegistration(ctx context.Context, user domain.UserID, hash []byte) (bool, error) {
	count, err := r.queries.ConfirmExternalRegistration(ctx, dbgen.ConfirmExternalRegistrationParams{UserID: user, VerificationHash: hash})
	return applied(count, err, "confirm external registration")
}

func (r Users) AcceptExternalConsent(ctx context.Context, user domain.UserID, now time.Time) error {
	return done(r.queries.AcceptExternalConsent(ctx, dbgen.AcceptExternalConsentParams{ID: user, Version: string(domain.CurrentConsentVersion), Now: now}), "record consent to external sign-in")
}

func (r Users) ConfirmExternalSignUpConsent(ctx context.Context, user domain.UserID) error {
	return done(r.queries.ConfirmExternalSignUpConsent(ctx, user), "record verified external sign-up consent")
}
