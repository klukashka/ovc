-- +goose Up
CREATE INDEX lessons_relationship_open_idx ON lessons (relationship_id, starts_at, id)
WHERE status IN ('scheduled', 'live');

-- +goose Down
DROP INDEX lessons_relationship_open_idx;
