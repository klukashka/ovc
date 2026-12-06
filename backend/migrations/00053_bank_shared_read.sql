-- +goose Up
CREATE TABLE shared_tasks (
    id uuid PRIMARY KEY,
    source_key text NOT NULL CHECK (source_key ~ '^[A-Za-z0-9._:-]{1,200}$'),
    source_name text NOT NULL CHECK (char_length(source_name) BETWEEN 1 AND 200),
    subject_id uuid NOT NULL REFERENCES bank_nodes (id) ON DELETE RESTRICT,
    section_id uuid NOT NULL REFERENCES bank_nodes (id) ON DELETE RESTRICT,
    topic_id uuid NOT NULL REFERENCES bank_nodes (id) ON DELETE RESTRICT,
    exam_id uuid REFERENCES bank_nodes (id) ON DELETE RESTRICT,
    part integer CHECK (part BETWEEN 1 AND 3),
    line integer CHECK (line BETWEEN 1 AND 40),
    blocks jsonb NOT NULL CHECK (jsonb_typeof(blocks) = 'array'),
    schema_version integer NOT NULL CHECK (schema_version = 1),
    source_order bigint NOT NULL,
    state text NOT NULL CHECK (state IN ('unlisted', 'listed', 'taken_down')),
    taken_down_kind text CHECK (taken_down_kind IN ('ordinary', 'legal')),
    published_at timestamptz,
    taken_down_at timestamptz,
    search tsvector GENERATED ALWAYS AS (
        jsonb_to_tsvector(
            'russian'::regconfig,
            jsonb_path_query_array(blocks, '$[*].prompt') || jsonb_path_query_array(blocks, '$[*].text')
                || jsonb_path_query_array(blocks, '$[*].options[*].text'),
            '["string"]'::jsonb
        ) || jsonb_to_tsvector(
            'simple'::regconfig,
            jsonb_path_query_array(blocks, '$[*].prompt') || jsonb_path_query_array(blocks, '$[*].text')
                || jsonb_path_query_array(blocks, '$[*].options[*].text'),
            '["string"]'::jsonb
        )
    ) STORED,
    updated_at timestamptz NOT NULL,
    CONSTRAINT shared_tasks_source_key_key UNIQUE (source_key),
    CONSTRAINT shared_tasks_block_count CHECK (jsonb_array_length(blocks) BETWEEN 1 AND 10),
    CONSTRAINT shared_tasks_exam_fields CHECK (exam_id IS NOT NULL OR (part IS NULL AND line IS NULL)),
    CONSTRAINT shared_tasks_taken_down_kind CHECK ((state = 'taken_down') = (taken_down_kind IS NOT NULL))
);

CREATE INDEX shared_tasks_listing_place_idx ON shared_tasks (state, subject_id, exam_id, section_id, topic_id, source_order, id);
CREATE INDEX shared_tasks_listing_idx ON shared_tasks (state, source_order, id);
CREATE INDEX shared_tasks_search_gin_idx ON shared_tasks USING gin (search);
CREATE INDEX shared_tasks_structure_line_idx ON shared_tasks (state, exam_id, subject_id, line);
CREATE INDEX shared_tasks_subject_idx ON shared_tasks (subject_id);
CREATE INDEX shared_tasks_section_idx ON shared_tasks (section_id);
CREATE INDEX shared_tasks_topic_idx ON shared_tasks (topic_id);
CREATE INDEX shared_tasks_exam_idx ON shared_tasks (exam_id);

ALTER TABLE bank_tasks ADD COLUMN search tsvector GENERATED ALWAYS AS (
    jsonb_to_tsvector(
        'russian'::regconfig,
        jsonb_path_query_array(blocks, '$[*].prompt') || jsonb_path_query_array(blocks, '$[*].text')
            || jsonb_path_query_array(blocks, '$[*].options[*].text'),
        '["string"]'::jsonb
    ) || jsonb_to_tsvector(
        'simple'::regconfig,
        jsonb_path_query_array(blocks, '$[*].prompt') || jsonb_path_query_array(blocks, '$[*].text')
            || jsonb_path_query_array(blocks, '$[*].options[*].text'),
        '["string"]'::jsonb
    )
) STORED;

CREATE INDEX bank_tasks_search_gin_idx ON bank_tasks USING gin (search);
CREATE INDEX bank_tasks_structure_line_idx ON bank_tasks (tutor_id, exam_id, subject_id, line) WHERE deleted_at IS NULL;

ALTER TABLE attachment_references DROP CONSTRAINT attachment_references_ref_kind_check;
ALTER TABLE attachment_references ADD CONSTRAINT attachment_references_ref_kind_check CHECK (
    ref_kind IN (
        'message', 'answer', 'review_item', 'material', 'template', 'issue_snapshot', 'lesson', 'series', 'avatar', 'bank_task', 'shared_task'
    )
);

ALTER TABLE attachments DROP CONSTRAINT attachments_context_check;
ALTER TABLE attachments ADD CONSTRAINT attachments_context_check CHECK (
    context IN ('avatar', 'prompt_image', 'library', 'chat', 'answer', 'corrected', 'bank_import')
);
ALTER TABLE attachments DROP CONSTRAINT attachments_retained_uploader;
ALTER TABLE attachments ADD CONSTRAINT attachments_retained_uploader CHECK (
    uploader_id IS NOT NULL OR (context = 'answer' AND state IN ('bound', 'deleted')) OR context = 'bank_import'
);
ALTER TABLE attachments ADD CONSTRAINT attachments_bank_import_without_uploader CHECK (
    context <> 'bank_import' OR (uploader_id IS NULL AND quota_tutor_id IS NULL)
);

-- +goose Down
ALTER TABLE attachment_references ADD CONSTRAINT attachment_references_no_shared_task_kind CHECK (ref_kind <> 'shared_task');
ALTER TABLE attachment_references DROP CONSTRAINT attachment_references_no_shared_task_kind;
ALTER TABLE shared_tasks ADD CONSTRAINT shared_tasks_empty_before_rollback CHECK (false);
ALTER TABLE shared_tasks DROP CONSTRAINT shared_tasks_empty_before_rollback;
ALTER TABLE attachments ADD CONSTRAINT attachments_no_bank_import_context CHECK (context <> 'bank_import');
ALTER TABLE attachments DROP CONSTRAINT attachments_no_bank_import_context;
ALTER TABLE attachments DROP CONSTRAINT attachments_bank_import_without_uploader;
ALTER TABLE attachments DROP CONSTRAINT attachments_retained_uploader;
ALTER TABLE attachments ADD CONSTRAINT attachments_retained_uploader CHECK (
    uploader_id IS NOT NULL OR (context = 'answer' AND state IN ('bound', 'deleted'))
);
ALTER TABLE attachments DROP CONSTRAINT attachments_context_check;
ALTER TABLE attachments ADD CONSTRAINT attachments_context_check CHECK (
    context IN ('avatar', 'prompt_image', 'library', 'chat', 'answer', 'corrected')
);
DROP INDEX bank_tasks_structure_line_idx;
DROP INDEX bank_tasks_search_gin_idx;
ALTER TABLE bank_tasks DROP COLUMN search;
DROP TABLE shared_tasks;
ALTER TABLE attachment_references DROP CONSTRAINT attachment_references_ref_kind_check;
ALTER TABLE attachment_references ADD CONSTRAINT attachment_references_ref_kind_check CHECK (
    ref_kind IN ('message', 'answer', 'review_item', 'material', 'template', 'issue_snapshot', 'lesson', 'series', 'avatar', 'bank_task')
);
