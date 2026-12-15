-- name: CreateExternalLoginAttempt :exec
INSERT INTO external_login_attempts (state_hash, browser_hash, provider, expires_at)
VALUES ($1, $2, $3, $4);

-- name: ConsumeExternalLoginAttempt :execrows
DELETE FROM external_login_attempts
WHERE state_hash = $1 AND browser_hash = $2 AND provider = $3 AND expires_at > sqlc.arg(now);

-- name: PurgeExpiredExternalLoginAttempts :exec
DELETE FROM external_login_attempts WHERE expires_at <= sqlc.arg(now);

-- name: ExternalIdentityUser :one
SELECT user_id FROM external_identities WHERE provider = $1 AND subject = $2 AND verification_hash IS NULL;

-- name: LinkExternalIdentity :execrows
INSERT INTO external_identities (provider, subject, user_id, created_at, verification_hash) VALUES ($1, $2, $3, $4, $5)
ON CONFLICT DO NOTHING;

-- name: DeleteExternalIdentities :exec
DELETE FROM external_identities WHERE user_id = $1;

-- name: CreateIdentityReceipt :exec
INSERT INTO external_identity_receipts (ticket_hash, provider, subject, expires_at)
VALUES ($1, $2, $3, $4)
ON CONFLICT (provider, subject) DO UPDATE SET ticket_hash = EXCLUDED.ticket_hash, expires_at = EXCLUDED.expires_at;

-- name: UseIdentityReceipt :one
DELETE FROM external_identity_receipts WHERE ticket_hash = $1 AND expires_at > sqlc.arg(now)
RETURNING provider, subject;

-- name: PurgeExpiredIdentityReceipts :exec
DELETE FROM external_identity_receipts WHERE expires_at <= sqlc.arg(now);

-- name: ConfirmExternalRegistration :execrows
WITH pending AS (
    DELETE FROM external_identities AS e WHERE e.user_id = $1 AND e.verification_hash = $2
    RETURNING e.provider, e.subject, e.user_id, e.created_at
)
INSERT INTO external_identities (provider, subject, user_id, created_at)
SELECT provider, subject, user_id, created_at FROM pending
ON CONFLICT DO NOTHING;

-- name: RequireInitialPasswordSetup :exec
UPDATE users SET password_setup_required = true WHERE id = $1;

-- name: AcceptExternalConsent :exec
UPDATE users SET external_consent_version = @version, external_consent_at = sqlc.arg(now)::timestamptz
WHERE id = @id;

-- name: ConfirmExternalSignUpConsent :exec
UPDATE users SET external_consent_version = consent_version, external_consent_at = consent_at WHERE id = @id;
