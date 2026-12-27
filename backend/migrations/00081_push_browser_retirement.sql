-- +goose Up
ALTER TABLE sessions
    ADD COLUMN push_browser_retired boolean NOT NULL DEFAULT false,
    ADD COLUMN previous_push_refresh_hash bytea CHECK (octet_length(previous_push_refresh_hash) = 32);

-- +goose Down
ALTER TABLE sessions
    DROP COLUMN previous_push_refresh_hash,
    DROP COLUMN push_browser_retired;
