-- +goose Up
CREATE TABLE registration_acceptances (
    user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    terms_version text NOT NULL CHECK (length(terms_version) BETWEEN 1 AND 32),
    accepted_at timestamptz NOT NULL
);

-- +goose Down
DROP TABLE registration_acceptances;
