-- +goose Up
UPDATE channel_members
SET suspended_since = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
FROM channels
JOIN relationships ON relationships.id = channels.relationship_id
WHERE channel_members.channel_id = channels.id AND channel_members.user_id = relationships.student_id
    AND channels.discarded_at IS NULL AND relationships.state = 'provisional'
    AND channel_members.suspended_since IS NULL;

UPDATE outbox
SET status = 'done', done_reason = 'obsolete', done_at = CURRENT_TIMESTAMP,
    lease_token = NULL, lease_expires_at = NULL
WHERE lane = 'email' AND kind = 'messages.digest' AND status IN ('pending', 'in_progress')
    AND payload->>'recipient' IN (
        SELECT encode(uuid_send(student_id), 'hex') FROM relationships WHERE state = 'provisional'
    );

-- +goose Down
UPDATE channel_members
SET suspended_since = NULL, updated_at = CURRENT_TIMESTAMP
FROM channels
JOIN relationships ON relationships.id = channels.relationship_id
WHERE channel_members.channel_id = channels.id AND channel_members.user_id = relationships.student_id
    AND channels.discarded_at IS NULL AND relationships.state = 'provisional'
    AND channel_members.suspended_since IS NOT NULL;
