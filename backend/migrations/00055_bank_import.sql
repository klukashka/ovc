-- +goose Up
CREATE TABLE bank_tombstones (
    source_key text PRIMARY KEY CHECK (source_key ~ '^[A-Za-z0-9._:-]{1,200}$'),
    created_at timestamptz NOT NULL,
    restored_at timestamptz
);

CREATE TABLE bank_import_runs (
    id uuid PRIMARY KEY,
    operator text NOT NULL CHECK (char_length(operator) BETWEEN 1 AND 256),
    started_at timestamptz NOT NULL,
    finished_at timestamptz,
    lines_done bigint NOT NULL CHECK (lines_done >= 0),
    imported bigint NOT NULL CHECK (imported >= 0),
    updated bigint NOT NULL CHECK (updated >= 0),
    unchanged bigint NOT NULL CHECK (unchanged >= 0),
    skipped bigint NOT NULL CHECK (skipped >= 0),
    skipped_by_reason jsonb NOT NULL CHECK (jsonb_typeof(skipped_by_reason) = 'object'),
    pictures_staged bigint NOT NULL CHECK (pictures_staged >= 0)
);

CREATE SEQUENCE bank_source_order_seq AS bigint;

ALTER TABLE shared_tasks ADD COLUMN import_digest bytea CHECK (octet_length(import_digest) = 32);

CREATE TABLE bank_import_pictures (
    id uuid PRIMARY KEY,
    run_id uuid NOT NULL REFERENCES bank_import_runs (id) ON DELETE RESTRICT,
    shared_task_id uuid NOT NULL REFERENCES shared_tasks (id) ON DELETE RESTRICT,
    position integer NOT NULL CHECK (position BETWEEN 1 AND 30),
    bytes bytea CHECK (octet_length(bytes) BETWEEN 1 AND 5000000),
    media_type text NOT NULL CHECK (media_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/gif')),
    size_bytes bigint NOT NULL CHECK (size_bytes BETWEEN 1 AND 5000000),
    sha256 bytea NOT NULL CHECK (octet_length(sha256) = 32),
    width integer CHECK (width > 0),
    height integer CHECK (height > 0),
    state text NOT NULL CHECK (state IN ('staged', 'moved', 'failed')),
    claimed_at timestamptz,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT bank_import_pictures_staged_bytes CHECK ((state = 'staged') = (bytes IS NOT NULL)),
    CONSTRAINT bank_import_pictures_dimensions_paired CHECK ((width IS NULL) = (height IS NULL))
);

CREATE INDEX bank_import_pictures_staged_idx ON bank_import_pictures (id) WHERE state = 'staged';
CREATE INDEX bank_import_pictures_task_idx ON bank_import_pictures (shared_task_id, state);
CREATE INDEX bank_import_pictures_run_idx ON bank_import_pictures (run_id);

CREATE TABLE bank_import_updates (
    shared_task_id uuid PRIMARY KEY REFERENCES shared_tasks (id) ON DELETE RESTRICT,
    run_id uuid NOT NULL REFERENCES bank_import_runs (id) ON DELETE RESTRICT,
    source_name text NOT NULL CHECK (char_length(source_name) BETWEEN 1 AND 200),
    subject_id uuid NOT NULL REFERENCES bank_nodes (id) ON DELETE RESTRICT,
    section_id uuid NOT NULL REFERENCES bank_nodes (id) ON DELETE RESTRICT,
    topic_id uuid NOT NULL REFERENCES bank_nodes (id) ON DELETE RESTRICT,
    exam_id uuid REFERENCES bank_nodes (id) ON DELETE RESTRICT,
    part integer CHECK (part BETWEEN 1 AND 3),
    line integer CHECK (line BETWEEN 1 AND 40),
    blocks jsonb NOT NULL CHECK (jsonb_typeof(blocks) = 'array'),
    digest bytea NOT NULL CHECK (octet_length(digest) = 32),
    created_at timestamptz NOT NULL,
    CONSTRAINT bank_import_updates_block_count CHECK (jsonb_array_length(blocks) BETWEEN 1 AND 10),
    CONSTRAINT bank_import_updates_exam_fields CHECK (exam_id IS NOT NULL OR (part IS NULL AND line IS NULL))
);

CREATE INDEX bank_import_updates_run_idx ON bank_import_updates (run_id);
CREATE INDEX bank_import_updates_subject_idx ON bank_import_updates (subject_id);
CREATE INDEX bank_import_updates_section_idx ON bank_import_updates (section_id);
CREATE INDEX bank_import_updates_topic_idx ON bank_import_updates (topic_id);
CREATE INDEX bank_import_updates_exam_idx ON bank_import_updates (exam_id);

CREATE INDEX attachments_bank_import_idx ON attachments (state) INCLUDE (size_bytes) WHERE context = 'bank_import';

-- +goose Down
ALTER TABLE bank_import_pictures ADD CONSTRAINT bank_import_pictures_empty_before_rollback CHECK (false);
ALTER TABLE bank_import_pictures DROP CONSTRAINT bank_import_pictures_empty_before_rollback;
ALTER TABLE bank_import_runs ADD CONSTRAINT bank_import_runs_empty_before_rollback CHECK (false);
ALTER TABLE bank_import_runs DROP CONSTRAINT bank_import_runs_empty_before_rollback;
ALTER TABLE bank_tombstones ADD CONSTRAINT bank_tombstones_empty_before_rollback CHECK (false);
ALTER TABLE bank_tombstones DROP CONSTRAINT bank_tombstones_empty_before_rollback;
DROP INDEX attachments_bank_import_idx;
DROP TABLE bank_import_updates;
DROP TABLE bank_import_pictures;
ALTER TABLE shared_tasks DROP COLUMN import_digest;
DROP SEQUENCE bank_source_order_seq;
DROP TABLE bank_import_runs;
DROP TABLE bank_tombstones;
