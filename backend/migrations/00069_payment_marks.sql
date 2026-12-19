-- +goose Up
ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_id_tutor_unique UNIQUE (id, tutor_id);

CREATE TABLE payment_marks (
    id uuid PRIMARY KEY,
    tutor_id uuid NOT NULL,
    relationship_id uuid NOT NULL,
    student_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    paid_on date NOT NULL,
    amount bigint NOT NULL CHECK (amount BETWEEN 100 AND 10000000),
    note text CHECK (char_length(note) <= 500),
    state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'confirmed', 'rejected')),
    reject_reason text CHECK (char_length(reject_reason) <= 500),
    decided_at timestamptz,
    created_at timestamptz NOT NULL,
    payment_entry_id uuid UNIQUE,
    FOREIGN KEY (relationship_id, tutor_id) REFERENCES relationships (id, tutor_id),
    FOREIGN KEY (payment_entry_id, tutor_id) REFERENCES ledger_entries (id, tutor_id),
    CHECK ((state = 'pending') = (decided_at IS NULL)),
    CHECK ((state = 'confirmed') = (payment_entry_id IS NOT NULL)),
    CHECK (state = 'rejected' OR reject_reason IS NULL)
);

CREATE INDEX payment_marks_card_idx ON payment_marks (tutor_id, relationship_id, paid_on, id);
CREATE INDEX payment_marks_pending_idx ON payment_marks (relationship_id) WHERE state = 'pending';
CREATE INDEX payment_marks_student_idx ON payment_marks (student_id);
CREATE INDEX payment_marks_cleanup_idx ON payment_marks (decided_at, tutor_id) WHERE state = 'rejected';

-- +goose Down
DROP TABLE payment_marks;
ALTER TABLE ledger_entries DROP CONSTRAINT ledger_entries_id_tutor_unique;
