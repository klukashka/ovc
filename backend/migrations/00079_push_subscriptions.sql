-- +goose Up
ALTER TABLE sessions ADD CONSTRAINT sessions_id_user_id_unique UNIQUE (id, user_id);

CREATE TABLE push_subscriptions (
    id uuid PRIMARY KEY,
    session_id uuid NOT NULL UNIQUE,
    user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    endpoint_hash bytea NOT NULL UNIQUE CHECK (octet_length(endpoint_hash) = 32),
    endpoint bytea NOT NULL,
    p256dh bytea NOT NULL,
    auth bytea NOT NULL,
    push_service text NOT NULL CHECK (push_service IN ('google', 'mozilla', 'apple', 'microsoft')),
    vapid_key_id bytea NOT NULL CHECK (octet_length(vapid_key_id) = 32),
    created_at timestamptz NOT NULL,
    FOREIGN KEY (session_id, user_id) REFERENCES sessions (id, user_id) ON DELETE CASCADE
);

CREATE INDEX push_subscriptions_user_id_idx ON push_subscriptions (user_id);

-- +goose StatementBegin
CREATE FUNCTION delete_push_subscription_for_revoked_session() RETURNS trigger AS $$
BEGIN
    DELETE FROM push_subscriptions WHERE session_id = NEW.id;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION delete_push_subscriptions_for_ended_user() RETURNS trigger AS $$
BEGIN
    DELETE FROM push_subscriptions WHERE user_id = NEW.id;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;
-- +goose StatementEnd

CREATE TRIGGER sessions_revoked_push_subscriptions
    AFTER UPDATE OF revoked_at ON sessions
    FOR EACH ROW
    WHEN (OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL)
    EXECUTE FUNCTION delete_push_subscription_for_revoked_session();

CREATE TRIGGER users_ended_push_subscriptions
    AFTER UPDATE OF state ON users
    FOR EACH ROW
    WHEN (NEW.state IN ('blocked', 'deleted') AND OLD.state IS DISTINCT FROM NEW.state)
    EXECUTE FUNCTION delete_push_subscriptions_for_ended_user();

-- +goose Down
DROP TRIGGER users_ended_push_subscriptions ON users;
DROP TRIGGER sessions_revoked_push_subscriptions ON sessions;
DROP FUNCTION delete_push_subscriptions_for_ended_user();
DROP FUNCTION delete_push_subscription_for_revoked_session();
DROP TABLE push_subscriptions;
ALTER TABLE sessions DROP CONSTRAINT sessions_id_user_id_unique;
