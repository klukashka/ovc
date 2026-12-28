-- name: CreateWhiteboard :exec
INSERT INTO whiteboards (id, attachment_id, tutor_id, source_lesson_id, title, created_at)
VALUES (@id, @attachment_id, @tutor_id, @source_lesson_id, @title, @created_at);

-- name: ListTutorWhiteboards :many
SELECT whiteboards.id, whiteboards.title, whiteboards.created_at, whiteboards.is_copy
FROM whiteboards
JOIN attachments ON attachments.id = whiteboards.attachment_id
WHERE whiteboards.tutor_id = @tutor_id AND attachments.state = 'bound' AND attachments.context = 'whiteboard'
ORDER BY whiteboards.created_at DESC, whiteboards.id DESC
LIMIT 200;

-- name: CountTutorWhiteboards :one
SELECT
    count(id) FILTER (WHERE NOT is_copy) AS originals,
    count(id) FILTER (WHERE is_copy) AS copies
FROM whiteboards WHERE tutor_id = @tutor_id;

-- name: GetTutorWhiteboardObject :one
SELECT attachments.storage_key, attachments.sha256, attachments.size_bytes, whiteboards.attachment_id, whiteboards.revision, whiteboards.title, whiteboards.source_lesson_id, whiteboards.is_copy
FROM whiteboards
JOIN attachments ON attachments.id = whiteboards.attachment_id
WHERE whiteboards.tutor_id = @tutor_id AND whiteboards.id = @id
    AND attachments.state = 'bound' AND attachments.context = 'whiteboard';

-- name: GetWhiteboardLessonCopy :one
SELECT id FROM whiteboards
WHERE tutor_id = @tutor_id AND source_lesson_id = @source_lesson_id AND copied_from_id = @copied_from_id;

-- name: CopyWhiteboardToLesson :exec
INSERT INTO whiteboards (id, attachment_id, tutor_id, source_lesson_id, copied_from_id, is_copy, title, created_at)
VALUES (@id, @attachment_id, @tutor_id, @source_lesson_id, @copied_from_id, true, @title, @created_at);

-- name: ReplaceWhiteboardRevision :execrows
UPDATE whiteboards
SET attachment_id = @attachment_id, title = @title, revision = revision + 1
WHERE tutor_id = @tutor_id AND id = @id AND revision = @revision;

-- name: WhiteboardReplacementCredit :one
SELECT COALESCE((
    SELECT quota_charges.size_bytes
    FROM whiteboards
    JOIN quota_charges ON quota_charges.attachment_id = whiteboards.attachment_id
        AND quota_charges.tutor_id = whiteboards.tutor_id
    WHERE whiteboards.tutor_id = @tutor_id AND whiteboards.id = @id AND whiteboards.revision = @revision
        AND EXISTS (
            SELECT 1 FROM attachment_references
            WHERE attachment_id = whiteboards.attachment_id AND ref_kind = 'whiteboard' AND ref_id = whiteboards.id
        )
        AND NOT EXISTS (
            SELECT 1 FROM attachment_references
            WHERE attachment_id = whiteboards.attachment_id AND (ref_kind <> 'whiteboard' OR ref_id <> whiteboards.id)
        )
), 0)::bigint;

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
WHERE whiteboards.tutor_id = sqlc.arg(tutor_id) AND whiteboards.id IN (
    SELECT candidate.id
    FROM whiteboards AS candidate
    WHERE candidate.tutor_id = sqlc.arg(tutor_id)
    ORDER BY candidate.id
    LIMIT sqlc.arg(batch_size)
)
RETURNING id, attachment_id;

-- name: DeleteTutorWhiteboardCopy :one
DELETE FROM whiteboards
WHERE tutor_id = @tutor_id AND id = @id AND is_copy
RETURNING attachment_id;

-- name: RemoveWhiteboardReference :exec
DELETE FROM attachment_references
WHERE ref_kind = 'whiteboard' AND ref_id = @ref_id AND attachment_id = @attachment_id;
