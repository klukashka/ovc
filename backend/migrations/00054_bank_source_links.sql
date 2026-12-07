-- +goose Up
CREATE TABLE bank_source_links (
    item_kind text NOT NULL CHECK (item_kind IN ('template', 'bank_task')),
    item_id uuid NOT NULL,
    block_id uuid NOT NULL,
    tutor_id uuid NOT NULL REFERENCES tutor_profiles (user_id) ON DELETE RESTRICT,
    shared_task_id uuid NOT NULL REFERENCES shared_tasks (id) ON DELETE RESTRICT,
    removed_at timestamptz,
    created_at timestamptz NOT NULL,
    PRIMARY KEY (item_kind, item_id, block_id)
);

CREATE INDEX bank_source_links_shared_task_idx ON bank_source_links (shared_task_id);
CREATE INDEX bank_source_links_tutor_idx ON bank_source_links (tutor_id);
CREATE INDEX bank_source_links_removed_idx ON bank_source_links (removed_at) WHERE removed_at IS NOT NULL;

CREATE TABLE bank_copy_keys (
    item_kind text NOT NULL,
    item_id uuid NOT NULL,
    block_id uuid NOT NULL,
    key jsonb NOT NULL CHECK (jsonb_typeof(key) = 'object'),
    fingerprint bytea NOT NULL CHECK (octet_length(fingerprint) = 32),
    PRIMARY KEY (item_kind, item_id, block_id),
    CONSTRAINT bank_copy_keys_link_fkey FOREIGN KEY (item_kind, item_id, block_id)
        REFERENCES bank_source_links (item_kind, item_id, block_id) ON DELETE CASCADE
);

-- +goose Down
ALTER TABLE bank_source_links ADD CONSTRAINT bank_source_links_empty_before_rollback CHECK (false);
ALTER TABLE bank_source_links DROP CONSTRAINT bank_source_links_empty_before_rollback;
DROP TABLE bank_copy_keys;
DROP TABLE bank_source_links;
