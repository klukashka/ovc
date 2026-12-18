-- +goose Up
ALTER TABLE lessons ADD COLUMN attendance_exempt boolean NOT NULL DEFAULT false;
UPDATE lessons SET attendance_exempt = true
WHERE status = 'scheduled' AND EXISTS (SELECT FROM lesson_roster r WHERE r.lesson_id = lessons.id);

CREATE INDEX lesson_attendance_pending_idx ON lesson_attendance (lesson_id, relationship_id) WHERE handled_at IS NULL;

CREATE TABLE finance_requests (
    caller_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    route text NOT NULL,
    key text NOT NULL CHECK (key COLLATE "C" ~ '^[!-~]{1,200}$'),
    request_sha256 bytea NOT NULL CHECK (octet_length(request_sha256) = 32),
    result_ids uuid[] NOT NULL,
    created_at timestamptz NOT NULL,
    PRIMARY KEY (caller_id, route, key)
);

CREATE INDEX finance_requests_created_at ON finance_requests (created_at);

-- +goose Down
DROP TABLE finance_requests;
DROP INDEX lesson_attendance_pending_idx;
ALTER TABLE lessons DROP COLUMN attendance_exempt;
