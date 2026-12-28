-- +goose Up
ALTER TABLE whiteboards ADD COLUMN id uuid, ADD COLUMN revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0);
UPDATE whiteboards SET id = attachment_id;
ALTER TABLE whiteboards
    ALTER COLUMN id SET NOT NULL,
    DROP CONSTRAINT whiteboards_pkey,
    ADD PRIMARY KEY (id),
    ADD COLUMN is_copy boolean NOT NULL DEFAULT false,
    ADD COLUMN copied_from_id uuid REFERENCES whiteboards (id) ON DELETE SET NULL,
    ADD CONSTRAINT whiteboards_copy_source_check CHECK (is_copy OR copied_from_id IS NULL),
    ADD UNIQUE (source_lesson_id, copied_from_id);
CREATE INDEX whiteboards_attachment_idx ON whiteboards (attachment_id);
CREATE INDEX whiteboards_copied_from_idx ON whiteboards (copied_from_id);
DROP INDEX whiteboards_tutor_recent_idx;
CREATE INDEX whiteboards_tutor_recent_idx ON whiteboards (tutor_id, created_at DESC, id DESC);

-- +goose Down
ALTER TABLE whiteboards ADD CONSTRAINT whiteboards_original_attachment_before_rollback CHECK (id = attachment_id AND revision = 1 AND NOT is_copy);
DROP INDEX whiteboards_tutor_recent_idx;
DROP INDEX whiteboards_copied_from_idx;
DROP INDEX whiteboards_attachment_idx;
ALTER TABLE whiteboards
    DROP CONSTRAINT whiteboards_original_attachment_before_rollback,
    DROP CONSTRAINT whiteboards_pkey,
    DROP CONSTRAINT whiteboards_source_lesson_id_copied_from_id_key,
    DROP CONSTRAINT whiteboards_copy_source_check,
    DROP COLUMN copied_from_id,
    DROP COLUMN is_copy,
    ADD PRIMARY KEY (attachment_id),
    DROP COLUMN id,
    DROP COLUMN revision;
CREATE INDEX whiteboards_tutor_recent_idx ON whiteboards (tutor_id, created_at DESC, attachment_id DESC);
