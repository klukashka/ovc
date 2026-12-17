-- +goose Up
ALTER TABLE lessons DROP CONSTRAINT lessons_cancel_cause_check;
ALTER TABLE lessons ADD CONSTRAINT lessons_cancel_cause_check CHECK (
    cancel_cause IN ('tutor', 'relationship_ended', 'provisional_removed', 'group_archived', 'tutor_deleted', 'card_withdrawn')
);

-- +goose Down
UPDATE lessons SET cancel_cause = 'tutor' WHERE cancel_cause = 'card_withdrawn';
ALTER TABLE lessons DROP CONSTRAINT lessons_cancel_cause_check;
ALTER TABLE lessons ADD CONSTRAINT lessons_cancel_cause_check CHECK (
    cancel_cause IN ('tutor', 'relationship_ended', 'provisional_removed', 'group_archived', 'tutor_deleted')
);
