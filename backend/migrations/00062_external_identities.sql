-- +goose Up
ALTER TABLE users ADD COLUMN password_setup_required boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN external_consent_version text NOT NULL DEFAULT '',
    ADD COLUMN external_consent_at timestamptz,
    ADD CONSTRAINT external_consent_record CHECK ((external_consent_version = '') = (external_consent_at IS NULL));

CREATE TABLE external_identities (
    provider text NOT NULL CHECK (provider IN ('yandex', 'vk')),
    subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 255),
    user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL,
    verification_hash bytea CHECK (octet_length(verification_hash) = 32),
    PRIMARY KEY (user_id, provider)
);

CREATE UNIQUE INDEX external_identity_confirmed_subject ON external_identities (provider, subject) WHERE verification_hash IS NULL;

CREATE TABLE external_login_attempts (
    state_hash bytea PRIMARY KEY CHECK (octet_length(state_hash) = 32),
    browser_hash bytea NOT NULL CHECK (octet_length(browser_hash) = 32),
    provider text NOT NULL CHECK (provider IN ('yandex', 'vk')),
    expires_at timestamptz NOT NULL
);

CREATE INDEX external_login_attempts_expiry ON external_login_attempts (expires_at);

CREATE TABLE external_identity_receipts (
    UNIQUE (provider, subject),
    ticket_hash bytea PRIMARY KEY CHECK (octet_length(ticket_hash) = 32),
    provider text NOT NULL CHECK (provider IN ('yandex', 'vk')),
    subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 255),
    expires_at timestamptz NOT NULL
);

CREATE INDEX external_identity_receipts_expiry ON external_identity_receipts (expires_at);

-- +goose Down
DROP TABLE external_identity_receipts;
DROP TABLE external_login_attempts;
DROP TABLE external_identities;
ALTER TABLE users DROP CONSTRAINT external_consent_record, DROP COLUMN external_consent_version, DROP COLUMN external_consent_at, DROP COLUMN password_setup_required;
