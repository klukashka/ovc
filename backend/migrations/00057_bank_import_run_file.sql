-- +goose Up
ALTER TABLE bank_import_runs ADD COLUMN file_digest bytea CHECK (octet_length(file_digest) = 32);
CREATE INDEX bank_source_links_task_tutor_idx ON bank_source_links (shared_task_id, tutor_id);

-- +goose Down
DROP INDEX bank_source_links_task_tutor_idx;
ALTER TABLE bank_import_runs DROP COLUMN file_digest;
