-- +goose Up
ALTER TABLE email_preferences DROP CONSTRAINT email_preferences_email_group_check;
ALTER TABLE email_preferences ADD CONSTRAINT email_preferences_email_group_check CHECK (
    email_group IN ('lesson_reminders', 'lesson_changes', 'homework', 'results', 'submissions', 'message_digest', 'low_balance', 'payment_marks')
);
ALTER TABLE notifications DROP CONSTRAINT notifications_event_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_event_check CHECK (
    event IN ('invitation.accepted', 'join_request.accepted', 'join_request.declined', 'relationship.ended',
        'group.archived', 'issue.withdrawn', 'export.ready', 'export.failed', 'low_balance', 'payment_marked')
);

-- +goose Down
DELETE FROM email_preferences WHERE email_group IN ('low_balance', 'payment_marks');
DELETE FROM notifications WHERE event IN ('low_balance', 'payment_marked');
ALTER TABLE email_preferences DROP CONSTRAINT email_preferences_email_group_check;
ALTER TABLE email_preferences ADD CONSTRAINT email_preferences_email_group_check CHECK (
    email_group IN ('lesson_reminders', 'lesson_changes', 'homework', 'results', 'submissions', 'message_digest')
);
ALTER TABLE notifications DROP CONSTRAINT notifications_event_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_event_check CHECK (
    event IN ('invitation.accepted', 'join_request.accepted', 'join_request.declined', 'relationship.ended',
        'group.archived', 'issue.withdrawn', 'export.ready', 'export.failed')
);
