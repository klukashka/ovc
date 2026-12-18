-- +goose Up
ALTER TABLE relationships
    ADD COLUMN successor_id uuid,
    ADD CONSTRAINT relationships_successor_fkey FOREIGN KEY (successor_id, tutor_id)
        REFERENCES relationships (id, tutor_id),
    ADD CONSTRAINT relationships_successor_check CHECK (
        successor_id IS NULL OR (state = 'discarded' AND successor_id <> id)
    );

CREATE INDEX relationships_successor_idx ON relationships (successor_id) WHERE successor_id IS NOT NULL;

ALTER TABLE groups ADD COLUMN default_price bigint CHECK (default_price BETWEEN 1 AND 100000000);

ALTER TABLE lessons
    ADD COLUMN price_override bigint CHECK (price_override BETWEEN 1 AND 100000000),
    ADD COLUMN free boolean NOT NULL DEFAULT false,
    ADD COLUMN attendance_written boolean NOT NULL DEFAULT false,
    ADD CONSTRAINT lessons_free_price_check CHECK (NOT free OR price_override IS NULL);

CREATE TABLE relationship_finance (
    relationship_id uuid PRIMARY KEY,
    tutor_id uuid NOT NULL,
    default_price bigint CHECK (default_price BETWEEN 1 AND 100000000),
    low_balance_threshold bigint CHECK (low_balance_threshold >= 0),
    tutor_crossed_at timestamptz,
    student_crossed_at timestamptz,
    FOREIGN KEY (relationship_id, tutor_id) REFERENCES relationships (id, tutor_id)
);

CREATE INDEX relationship_finance_tutor_idx ON relationship_finance (tutor_id, relationship_id);

INSERT INTO relationship_finance (relationship_id, tutor_id)
SELECT id, tutor_id FROM relationships;

CREATE TABLE ledgers (
    id uuid PRIMARY KEY,
    tutor_id uuid NOT NULL,
    kind text NOT NULL CHECK (kind IN ('tutor_only', 'shared')),
    origin_relationship_id uuid NOT NULL,
    attached_relationship_id uuid NOT NULL,
    opened_at timestamptz NOT NULL,
    UNIQUE (id, tutor_id),
    UNIQUE (origin_relationship_id, kind),
    FOREIGN KEY (origin_relationship_id, tutor_id) REFERENCES relationships (id, tutor_id),
    FOREIGN KEY (attached_relationship_id, tutor_id) REFERENCES relationships (id, tutor_id),
    CHECK (kind <> 'shared' OR origin_relationship_id = attached_relationship_id)
);

CREATE INDEX ledgers_attachment_idx ON ledgers (attached_relationship_id, id);
CREATE INDEX ledgers_tutor_idx ON ledgers (tutor_id, id);

INSERT INTO ledgers (id, tutor_id, kind, origin_relationship_id, attached_relationship_id, opened_at)
SELECT gen_random_uuid(), r.tutor_id, CASE WHEN r.state = 'invited' THEN 'tutor_only' ELSE 'shared' END,
       r.id, r.id, now()
FROM relationships r
WHERE r.state IN ('active', 'ended')
   OR (r.state = 'invited' AND EXISTS (SELECT FROM lessons l WHERE l.relationship_id = r.id));

CREATE TABLE ledger_entries (
    id uuid PRIMARY KEY,
    ledger_id uuid NOT NULL,
    tutor_id uuid NOT NULL,
    kind text NOT NULL CHECK (kind IN ('charge', 'fine', 'payment', 'correction', 'transfer_out', 'transfer_in', 'reversal')),
    amount bigint NOT NULL,
    direction text CHECK (direction IN ('up', 'down')),
    lesson_id uuid,
    participant_relationship_id uuid,
    reversed_entry_id uuid UNIQUE,
    transfer_id uuid,
    undoes_transfer_id uuid UNIQUE,
    payment_date date,
    reason text CHECK (reason IN ('tutor', 'illness', 'student_skip', 'holiday')),
    note text CHECK (char_length(note) <= 500),
    note_visible boolean NOT NULL DEFAULT false,
    author_id uuid REFERENCES users (id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL,
    UNIQUE (id, ledger_id),
    UNIQUE (transfer_id, kind),
    FOREIGN KEY (ledger_id, tutor_id) REFERENCES ledgers (id, tutor_id),
    FOREIGN KEY (lesson_id, tutor_id) REFERENCES lessons (id, tutor_id),
    FOREIGN KEY (participant_relationship_id, tutor_id) REFERENCES relationships (id, tutor_id),
    FOREIGN KEY (reversed_entry_id, ledger_id) REFERENCES ledger_entries (id, ledger_id),
    CHECK (amount BETWEEN 1 AND CASE WHEN kind IN ('transfer_out', 'transfer_in') THEN 10000000000 ELSE 100000000 END),
    CHECK ((kind = 'correction') = (direction IS NOT NULL)),
    CHECK (kind <> 'correction' OR (note IS NOT NULL AND char_length(note) > 0)),
    CHECK (NOT note_visible OR kind = 'correction'),
    CHECK ((kind IN ('charge', 'fine')) = (lesson_id IS NOT NULL)),
    CHECK ((kind IN ('charge', 'fine')) = (participant_relationship_id IS NOT NULL)),
    CHECK (kind <> 'fine' OR reason IS NOT NULL),
    CHECK ((kind = 'payment') = (payment_date IS NOT NULL)),
    CHECK ((kind = 'reversal') = (reversed_entry_id IS NOT NULL)),
    CHECK (reversed_entry_id <> id),
    CHECK ((kind IN ('transfer_out', 'transfer_in')) = (transfer_id IS NOT NULL)),
    CHECK (undoes_transfer_id IS NULL OR (kind = 'transfer_out' AND undoes_transfer_id <> transfer_id))
);

CREATE INDEX ledger_entries_ledger_idx ON ledger_entries (ledger_id, created_at DESC, id DESC);
CREATE INDEX ledger_entries_tutor_idx ON ledger_entries (tutor_id, ledger_id);
CREATE INDEX ledger_entries_lesson_idx ON ledger_entries (lesson_id, participant_relationship_id) WHERE lesson_id IS NOT NULL;
CREATE INDEX ledger_entries_participant_idx ON ledger_entries (participant_relationship_id) WHERE participant_relationship_id IS NOT NULL;
CREATE INDEX ledger_entries_author_idx ON ledger_entries (author_id) WHERE author_id IS NOT NULL;

-- +goose StatementBegin
CREATE FUNCTION protect_ledger_entries() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' AND current_setting('ovc.finance_purge', true) = 'tutor' THEN
        RETURN OLD;
    END IF;
    IF TG_OP = 'UPDATE' THEN
        IF OLD.author_id IS NOT NULL AND NEW.author_id IS NULL THEN
            OLD.author_id := NULL;
            IF NEW IS NOT DISTINCT FROM OLD THEN
                RETURN NEW;
            END IF;
        END IF;
    END IF;
    RAISE EXCEPTION 'ledger entries are append-only' USING ERRCODE = '23514';
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER ledger_entries_append_only BEFORE UPDATE OR DELETE ON ledger_entries
    FOR EACH ROW EXECUTE FUNCTION protect_ledger_entries();

CREATE TRIGGER ledger_entries_no_truncate BEFORE TRUNCATE ON ledger_entries
    FOR EACH STATEMENT EXECUTE FUNCTION protect_ledger_entries();

CREATE TABLE lesson_attendance (
    lesson_id uuid NOT NULL,
    relationship_id uuid NOT NULL,
    tutor_id uuid NOT NULL,
    mark text NOT NULL DEFAULT 'present' CHECK (mark IN ('present', 'absent_free', 'absent_charged', 'not_held')),
    reason text CHECK (reason IN ('tutor', 'illness', 'student_skip', 'holiday')),
    handled_at timestamptz,
    handled_price bigint CHECK (handled_price BETWEEN 1 AND 100000000),
    handled_free boolean NOT NULL DEFAULT false,
    tutor_only_at_freeze boolean NOT NULL,
    PRIMARY KEY (lesson_id, relationship_id),
    FOREIGN KEY (lesson_id, tutor_id) REFERENCES lessons (id, tutor_id),
    FOREIGN KEY (relationship_id, tutor_id) REFERENCES relationships (id, tutor_id),
    CHECK (NOT handled_free OR handled_price IS NULL)
);

CREATE INDEX lesson_attendance_relationship_idx ON lesson_attendance (relationship_id);
CREATE INDEX lesson_attendance_tutor_idx ON lesson_attendance (tutor_id, lesson_id, relationship_id);

-- +goose StatementBegin
CREATE FUNCTION protect_attendance_origin() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'attendance privacy is frozen' USING ERRCODE = '23514';
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER lesson_attendance_origin BEFORE UPDATE ON lesson_attendance
    FOR EACH ROW WHEN (OLD.tutor_only_at_freeze IS DISTINCT FROM NEW.tutor_only_at_freeze)
    EXECUTE FUNCTION protect_attendance_origin();

-- +goose Down
DROP TABLE lesson_attendance;
DROP FUNCTION protect_attendance_origin();
DROP TABLE ledger_entries;
DROP FUNCTION protect_ledger_entries();
DROP TABLE ledgers;
DROP TABLE relationship_finance;
ALTER TABLE lessons DROP COLUMN attendance_written, DROP COLUMN free, DROP COLUMN price_override;
ALTER TABLE groups DROP COLUMN default_price;
ALTER TABLE relationships DROP COLUMN successor_id;
