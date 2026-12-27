-- name: CreateWhiteboard :exec
INSERT INTO whiteboards (attachment_id, tutor_id, source_lesson_id, title, created_at)
VALUES (@attachment_id, @tutor_id, @source_lesson_id, @title, @created_at);

-- name: ListTutorWhiteboards :many
SELECT whiteboards.attachment_id, whiteboards.title, whiteboards.created_at
FROM whiteboards
JOIN attachments ON attachments.id = whiteboards.attachment_id
WHERE whiteboards.tutor_id = @tutor_id AND attachments.state = 'bound' AND attachments.context = 'whiteboard'
ORDER BY whiteboards.created_at DESC, whiteboards.attachment_id DESC
LIMIT 100;

-- name: CountTutorWhiteboards :one
SELECT count(attachment_id) FROM whiteboards WHERE tutor_id = @tutor_id;

-- name: GetTutorWhiteboardObject :one
SELECT attachments.storage_key, attachments.sha256, attachments.size_bytes
FROM whiteboards
JOIN attachments ON attachments.id = whiteboards.attachment_id
WHERE whiteboards.tutor_id = @tutor_id AND whiteboards.attachment_id = @attachment_id
    AND attachments.state = 'bound' AND attachments.context = 'whiteboard';

-- name: BindWhiteboardSession :exec
INSERT INTO whiteboard_room_sessions (meeting_id, session_id, participant_id, browser_proof_digest)
VALUES (@meeting_id, @session_id, @participant_id, @browser_proof_digest)
ON CONFLICT (meeting_id, session_id) DO UPDATE SET browser_proof_digest = EXCLUDED.browser_proof_digest;

-- name: GetWhiteboardSessionParticipant :one
SELECT participant_id, browser_proof_digest FROM whiteboard_room_sessions WHERE meeting_id = @meeting_id AND session_id = @session_id;

-- name: ResolveWhiteboardSession :one
SELECT sessions.user_id, whiteboard_room_sessions.session_id, meetings.lesson_id
FROM whiteboard_room_sessions
JOIN sessions ON sessions.id = whiteboard_room_sessions.session_id
JOIN meetings ON meetings.id = whiteboard_room_sessions.meeting_id
WHERE meetings.provider_meeting_id = @provider_meeting_id AND meetings.create_time = @create_time
    AND whiteboard_room_sessions.participant_id = @participant_id;

-- name: PurgeWhiteboardsBatch :many
DELETE FROM whiteboards
WHERE whiteboards.tutor_id = sqlc.arg(tutor_id) AND whiteboards.attachment_id IN (
    SELECT candidate.attachment_id
    FROM whiteboards AS candidate
    WHERE candidate.tutor_id = sqlc.arg(tutor_id)
    ORDER BY candidate.attachment_id
    LIMIT sqlc.arg(batch_size)
)
RETURNING attachment_id;

-- name: RemoveWhiteboardReferences :exec
DELETE FROM attachment_references
WHERE ref_kind = 'whiteboard' AND attachment_id = ANY (sqlc.arg(attachment_ids)::uuid[]);
