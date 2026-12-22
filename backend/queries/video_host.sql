-- name: VideoHostObservation :one
SELECT pg_sequence_last_value('video_activity'::regclass)::bigint AS revision, phase, changed_at,
    EXISTS (SELECT 1 FROM lessons WHERE status = 'live' OR
        (status = 'scheduled' AND starts_at <= sqlc.arg(horizon)::timestamptz
        AND starts_at + duration_minutes * interval '1 minute' > sqlc.arg(cutoff)::timestamptz)) AS needed,
    (NOT EXISTS (SELECT 1 FROM meetings WHERE state <> 'closed')
        AND EXISTS (SELECT 1 FROM meeting_recovery_capacity WHERE singleton AND unsettled = 0)
        AND NOT EXISTS (SELECT 1 FROM meeting_recovery WHERE settled_at IS NULL)) AS idle
FROM video_host WHERE singleton;

-- name: TransitionVideoHost :execrows
UPDATE video_host SET phase = @target::text, changed_at = sqlc.arg(now)::timestamptz
WHERE singleton AND phase = @expected::text;

-- name: LockVideoHost :one
SELECT phase FROM video_host WHERE singleton FOR UPDATE NOWAIT;
