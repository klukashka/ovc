-- +goose Up
ALTER TABLE attachments DROP CONSTRAINT attachments_context_check;
ALTER TABLE attachments ADD CONSTRAINT attachments_context_check CHECK (
    context IN ('avatar', 'prompt_image', 'library', 'chat', 'answer', 'corrected', 'bank_import', 'receipt', 'whiteboard')
);
ALTER TABLE attachment_references DROP CONSTRAINT attachment_references_ref_kind_check;
ALTER TABLE attachment_references ADD CONSTRAINT attachment_references_ref_kind_check CHECK (
    ref_kind IN ('message', 'answer', 'review_item', 'material', 'template', 'issue_snapshot', 'lesson', 'series', 'avatar', 'bank_task', 'shared_task', 'payment_mark', 'ledger_entry', 'finance_record', 'whiteboard')
);

CREATE TABLE whiteboards (
    attachment_id uuid PRIMARY KEY REFERENCES attachments (id) ON DELETE CASCADE,
    tutor_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    source_lesson_id uuid REFERENCES lessons (id) ON DELETE SET NULL,
    title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
    created_at timestamptz NOT NULL
);

CREATE INDEX whiteboards_tutor_recent_idx ON whiteboards (tutor_id, created_at DESC, attachment_id DESC);
CREATE INDEX whiteboards_source_lesson_idx ON whiteboards (source_lesson_id);

CREATE TABLE whiteboard_room_sessions (
    meeting_id uuid NOT NULL REFERENCES meetings (id) ON DELETE CASCADE,
    session_id uuid NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
    participant_id uuid NOT NULL UNIQUE,
    browser_proof_digest bytea NOT NULL CHECK (octet_length(browser_proof_digest) = 32),
    PRIMARY KEY (meeting_id, session_id)
);

CREATE INDEX whiteboard_room_sessions_by_session_idx ON whiteboard_room_sessions (session_id);

-- +goose Down
DROP TABLE whiteboard_room_sessions;
ALTER TABLE whiteboards ADD CONSTRAINT whiteboards_empty_before_rollback CHECK (false);
ALTER TABLE attachment_references ADD CONSTRAINT attachment_references_no_whiteboard_kind CHECK (ref_kind <> 'whiteboard');
ALTER TABLE attachments ADD CONSTRAINT attachments_no_whiteboard_context CHECK (context <> 'whiteboard');
DROP TABLE whiteboards;
ALTER TABLE attachment_references DROP CONSTRAINT attachment_references_ref_kind_check;
ALTER TABLE attachment_references ADD CONSTRAINT attachment_references_ref_kind_check CHECK (
    ref_kind IN ('message', 'answer', 'review_item', 'material', 'template', 'issue_snapshot', 'lesson', 'series', 'avatar', 'bank_task', 'shared_task', 'payment_mark', 'ledger_entry', 'finance_record')
);
ALTER TABLE attachment_references DROP CONSTRAINT attachment_references_no_whiteboard_kind;
ALTER TABLE attachments DROP CONSTRAINT attachments_context_check;
ALTER TABLE attachments ADD CONSTRAINT attachments_context_check CHECK (
    context IN ('avatar', 'prompt_image', 'library', 'chat', 'answer', 'corrected', 'bank_import', 'receipt')
);
ALTER TABLE attachments DROP CONSTRAINT attachments_no_whiteboard_context;
