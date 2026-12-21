-- +goose Up
ALTER TABLE email_preferences DROP CONSTRAINT email_preferences_email_group_check;
ALTER TABLE email_preferences ADD CONSTRAINT email_preferences_email_group_check CHECK (
    email_group IN ('lesson_reminders', 'lesson_changes', 'homework', 'results', 'submissions', 'message_digest', 'low_balance', 'payment_marks', 'morning_summary')
);

CREATE TABLE morning_summaries (
    tutor_id uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    last_local_date date NOT NULL,
    last_marked_at timestamptz NOT NULL
);

-- +goose Down
DROP TABLE morning_summaries;
DELETE FROM email_preferences WHERE email_group = 'morning_summary';
ALTER TABLE email_preferences DROP CONSTRAINT email_preferences_email_group_check;
ALTER TABLE email_preferences ADD CONSTRAINT email_preferences_email_group_check CHECK (
    email_group IN ('lesson_reminders', 'lesson_changes', 'homework', 'results', 'submissions', 'message_digest', 'low_balance', 'payment_marks')
);
