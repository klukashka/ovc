-- +goose Up
CREATE TABLE bank_nodes (
    id uuid PRIMARY KEY,
    kind text NOT NULL CHECK (kind IN ('subject', 'exam', 'section', 'topic')),
    parent_id uuid REFERENCES bank_nodes (id) ON DELETE RESTRICT,
    exam_id uuid REFERENCES bank_nodes (id) ON DELETE RESTRICT,
    slug text NOT NULL CHECK (slug ~ '^[a-z0-9-]{1,64}$'),
    name_ru text NOT NULL CHECK (char_length(name_ru) BETWEEN 1 AND 200),
    name_en text NOT NULL CHECK (char_length(name_en) BETWEEN 1 AND 200),
    position integer NOT NULL CHECK (position >= 0),
    retired_at timestamptz,
    updated_at timestamptz NOT NULL,
    CONSTRAINT bank_nodes_slug_key UNIQUE NULLS NOT DISTINCT (kind, parent_id, slug),
    CONSTRAINT bank_nodes_parent_by_kind CHECK ((kind IN ('subject', 'exam')) = (parent_id IS NULL)),
    CONSTRAINT bank_nodes_exam_scope CHECK (exam_id IS NULL OR kind = 'section')
);

CREATE INDEX bank_nodes_parent_idx ON bank_nodes (parent_id);
CREATE INDEX bank_nodes_exam_idx ON bank_nodes (exam_id);

CREATE TABLE bank_exam_structures (
    exam_id uuid NOT NULL REFERENCES bank_nodes (id) ON DELETE RESTRICT,
    subject_id uuid NOT NULL REFERENCES bank_nodes (id) ON DELETE RESTRICT,
    line integer NOT NULL CHECK (line BETWEEN 1 AND 40),
    part integer NOT NULL CHECK (part BETWEEN 1 AND 3),
    count integer NOT NULL CHECK (count BETWEEN 1 AND 10),
    topic_ids uuid[] NOT NULL CHECK (cardinality(topic_ids) >= 1),
    updated_at timestamptz NOT NULL,
    PRIMARY KEY (exam_id, subject_id, line)
);

CREATE INDEX bank_exam_structures_subject_idx ON bank_exam_structures (subject_id);

CREATE TABLE bank_tasks (
    id uuid PRIMARY KEY,
    tutor_id uuid NOT NULL REFERENCES tutor_profiles (user_id) ON DELETE RESTRICT,
    folder_id uuid,
    title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
    normalised_title text COLLATE "C" NOT NULL CHECK (octet_length(normalised_title) BETWEEN 1 AND 800),
    subject_id uuid NOT NULL REFERENCES bank_nodes (id) ON DELETE RESTRICT,
    section_id uuid NOT NULL REFERENCES bank_nodes (id) ON DELETE RESTRICT,
    topic_id uuid NOT NULL REFERENCES bank_nodes (id) ON DELETE RESTRICT,
    exam_id uuid REFERENCES bank_nodes (id) ON DELETE RESTRICT,
    part integer CHECK (part BETWEEN 1 AND 3),
    line integer CHECK (line BETWEEN 1 AND 40),
    blocks jsonb NOT NULL CHECK (jsonb_typeof(blocks) = 'array'),
    schema_version integer NOT NULL CHECK (schema_version = 1),
    version bigint NOT NULL CHECK (version >= 1),
    last_save_id uuid,
    create_key text CHECK (create_key ~ '^[A-Za-z0-9._-]{1,64}$'),
    question_count integer NOT NULL CHECK (question_count BETWEEN 0 AND 10),
    max_points integer NOT NULL CHECK (max_points BETWEEN 0 AND 1000),
    ready boolean NOT NULL,
    blocks_bytes bigint NOT NULL CHECK (blocks_bytes >= 0),
    deleted_at timestamptz,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT bank_tasks_id_tutor_key UNIQUE (id, tutor_id),
    CONSTRAINT bank_tasks_folder_fkey FOREIGN KEY (folder_id, tutor_id) REFERENCES folders (id, tutor_id) ON DELETE RESTRICT,
    CONSTRAINT bank_tasks_exam_fields CHECK (exam_id IS NOT NULL OR (part IS NULL AND line IS NULL)),
    CONSTRAINT bank_tasks_block_count CHECK (deleted_at IS NOT NULL OR jsonb_array_length(blocks) BETWEEN 1 AND 10),
    CONSTRAINT bank_tasks_deleted_at_root CHECK (deleted_at IS NULL OR (folder_id IS NULL AND blocks_bytes = 0 AND blocks = '[]'::jsonb))
);

CREATE UNIQUE INDEX bank_tasks_create_key_idx ON bank_tasks (tutor_id, create_key) WHERE create_key IS NOT NULL;
CREATE INDEX bank_tasks_folder_listing_idx ON bank_tasks (tutor_id, folder_id, normalised_title, id) WHERE deleted_at IS NULL;
CREATE INDEX bank_tasks_search_idx ON bank_tasks (tutor_id, normalised_title, id) WHERE deleted_at IS NULL;
CREATE INDEX bank_tasks_place_idx ON bank_tasks (tutor_id, subject_id, section_id, topic_id) WHERE deleted_at IS NULL;
CREATE INDEX bank_tasks_tutor_idx ON bank_tasks (tutor_id, id) INCLUDE (deleted_at);
CREATE INDEX bank_tasks_folder_idx ON bank_tasks (folder_id);
CREATE INDEX bank_tasks_budget_idx ON bank_tasks (tutor_id) INCLUDE (blocks_bytes, id) WHERE deleted_at IS NULL;
CREATE INDEX bank_tasks_subject_idx ON bank_tasks (subject_id);
CREATE INDEX bank_tasks_section_idx ON bank_tasks (section_id);
CREATE INDEX bank_tasks_topic_idx ON bank_tasks (topic_id);
CREATE INDEX bank_tasks_exam_idx ON bank_tasks (exam_id);

ALTER TABLE attachment_references DROP CONSTRAINT attachment_references_ref_kind_check;
ALTER TABLE attachment_references ADD CONSTRAINT attachment_references_ref_kind_check CHECK (
    ref_kind IN ('message', 'answer', 'review_item', 'material', 'template', 'issue_snapshot', 'lesson', 'series', 'avatar', 'bank_task')
);

-- +goose Down
ALTER TABLE attachment_references ADD CONSTRAINT attachment_references_no_bank_task_kind CHECK (ref_kind <> 'bank_task');
ALTER TABLE attachment_references DROP CONSTRAINT attachment_references_no_bank_task_kind;
ALTER TABLE bank_tasks ADD CONSTRAINT bank_tasks_empty_before_rollback CHECK (false);
ALTER TABLE bank_tasks DROP CONSTRAINT bank_tasks_empty_before_rollback;
DROP TABLE bank_tasks;
DROP TABLE bank_exam_structures;
DROP TABLE bank_nodes;
ALTER TABLE attachment_references DROP CONSTRAINT attachment_references_ref_kind_check;
ALTER TABLE attachment_references ADD CONSTRAINT attachment_references_ref_kind_check CHECK (
    ref_kind IN ('message', 'answer', 'review_item', 'material', 'template', 'issue_snapshot', 'lesson', 'series', 'avatar')
);
