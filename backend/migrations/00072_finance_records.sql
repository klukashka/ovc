-- +goose Up
CREATE TABLE finance_records (
    id uuid PRIMARY KEY,
    tutor_id uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    kind text NOT NULL CHECK (kind IN ('income', 'expense')),
    amount bigint NOT NULL CHECK (amount BETWEEN 1 AND 100000000),
    occurred_on date NOT NULL,
    category text NOT NULL CHECK (category = btrim(category) AND char_length(category) BETWEEN 1 AND 500),
    note text CHECK (char_length(note) <= 500),
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL
);

CREATE INDEX finance_records_month_idx ON finance_records (tutor_id, occurred_on, id);
CREATE INDEX ledger_entries_report_time_idx ON ledger_entries (tutor_id, created_at);
CREATE INDEX ledger_entries_report_lesson_idx ON ledger_entries (tutor_id, lesson_id) WHERE lesson_id IS NOT NULL;

ALTER TABLE attachment_references DROP CONSTRAINT attachment_references_ref_kind_check;
ALTER TABLE attachment_references ADD CONSTRAINT attachment_references_ref_kind_check CHECK (
    ref_kind IN ('message', 'answer', 'review_item', 'material', 'template', 'issue_snapshot', 'lesson', 'series', 'avatar', 'bank_task', 'shared_task', 'payment_mark', 'ledger_entry', 'finance_record')
);
CREATE UNIQUE INDEX attachment_references_finance_record_idx ON attachment_references (ref_id) WHERE ref_kind = 'finance_record';

-- +goose Down
DROP INDEX attachment_references_finance_record_idx;
ALTER TABLE attachment_references DROP CONSTRAINT attachment_references_ref_kind_check;
ALTER TABLE attachment_references ADD CONSTRAINT attachment_references_ref_kind_check CHECK (
    ref_kind IN ('message', 'answer', 'review_item', 'material', 'template', 'issue_snapshot', 'lesson', 'series', 'avatar', 'bank_task', 'shared_task', 'payment_mark', 'ledger_entry')
);
DROP INDEX ledger_entries_report_lesson_idx;
DROP INDEX ledger_entries_report_time_idx;
DROP TABLE finance_records;
