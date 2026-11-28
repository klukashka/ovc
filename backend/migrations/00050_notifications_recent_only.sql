-- +goose Up
DELETE FROM notifications WHERE event NOT IN (
    'invitation.accepted', 'join_request.accepted', 'join_request.declined', 'relationship.ended',
    'group.archived', 'issue.withdrawn', 'export.ready', 'export.failed'
);
DELETE FROM notifications WHERE created_at < now() - interval '14 days';
DROP INDEX notifications_user_unread;
ALTER TABLE notifications DROP COLUMN read_at;
ALTER TABLE notifications DROP CONSTRAINT notifications_event_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_event_check CHECK (
    event IN (
        'invitation.accepted', 'join_request.accepted', 'join_request.declined', 'relationship.ended',
        'group.archived', 'issue.withdrawn', 'export.ready', 'export.failed'
    )
);

-- +goose Down
ALTER TABLE notifications ADD COLUMN read_at timestamptz;
CREATE INDEX notifications_user_unread ON notifications (user_id) WHERE read_at IS NULL;
ALTER TABLE notifications DROP CONSTRAINT notifications_event_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_event_check CHECK (
    event IN (
        'invitation.accepted', 'join_request.created', 'join_request.accepted', 'join_request.declined', 'relationship.ended',
        'lesson.reminder_1h', 'lesson.moved', 'lesson.cancelled', 'lesson.series_changed', 'group.archived',
        'issue.created', 'issue.withdrawn', 'submission.submitted', 'submission.checked', 'submission.returned',
        'submission.review_updated', 'export.ready', 'export.failed'
    )
);
