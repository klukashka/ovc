-- +goose Up
ALTER TABLE bank_tasks ADD COLUMN bookmark_source uuid REFERENCES shared_tasks(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX bank_tasks_bookmark_idx ON bank_tasks(tutor_id, bookmark_source)
    WHERE deleted_at IS NULL AND bookmark_source IS NOT NULL;
CREATE INDEX bank_tasks_bookmark_source_idx ON bank_tasks(bookmark_source) WHERE bookmark_source IS NOT NULL;

-- +goose Down
ALTER TABLE bank_tasks DROP COLUMN bookmark_source;
