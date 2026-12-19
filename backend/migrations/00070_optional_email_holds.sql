-- +goose Up
CREATE TABLE optional_email_holds (
    user_id uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE
);

-- +goose Down
DROP TABLE optional_email_holds;
