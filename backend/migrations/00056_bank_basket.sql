-- +goose Up
CREATE TABLE bank_basket_entries (
    id uuid PRIMARY KEY,
    tutor_id uuid NOT NULL REFERENCES tutor_profiles (user_id) ON DELETE RESTRICT,
    position integer NOT NULL CHECK (position >= 1),
    shared_task_id uuid REFERENCES shared_tasks (id) ON DELETE CASCADE,
    bank_task_id uuid,
    created_at timestamptz NOT NULL,
    CONSTRAINT bank_basket_entries_one_task CHECK ((shared_task_id IS NULL) <> (bank_task_id IS NULL)),
    CONSTRAINT bank_basket_entries_position_key UNIQUE (tutor_id, position) DEFERRABLE INITIALLY IMMEDIATE,
    CONSTRAINT bank_basket_entries_bank_task_fkey FOREIGN KEY (bank_task_id, tutor_id)
        REFERENCES bank_tasks (id, tutor_id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX bank_basket_entries_shared_key ON bank_basket_entries (tutor_id, shared_task_id) WHERE shared_task_id IS NOT NULL;
CREATE UNIQUE INDEX bank_basket_entries_own_key ON bank_basket_entries (tutor_id, bank_task_id) WHERE bank_task_id IS NOT NULL;
CREATE INDEX bank_basket_entries_shared_task_idx ON bank_basket_entries (shared_task_id);
CREATE INDEX bank_basket_entries_bank_task_idx ON bank_basket_entries (bank_task_id);
CREATE INDEX shared_tasks_draw_topic_idx ON shared_tasks (state, topic_id, id);
CREATE INDEX shared_tasks_draw_line_idx ON shared_tasks (state, exam_id, subject_id, line, id);
CREATE INDEX bank_tasks_draw_topic_idx ON bank_tasks (tutor_id, topic_id, id) WHERE deleted_at IS NULL;
CREATE INDEX bank_tasks_draw_line_idx ON bank_tasks (tutor_id, exam_id, subject_id, line, id) WHERE deleted_at IS NULL;

-- +goose Down
ALTER TABLE bank_basket_entries ADD CONSTRAINT bank_basket_entries_empty_before_rollback CHECK (false);
ALTER TABLE bank_basket_entries DROP CONSTRAINT bank_basket_entries_empty_before_rollback;
DROP INDEX bank_tasks_draw_line_idx;
DROP INDEX bank_tasks_draw_topic_idx;
DROP INDEX shared_tasks_draw_line_idx;
DROP INDEX shared_tasks_draw_topic_idx;
DROP TABLE bank_basket_entries;
