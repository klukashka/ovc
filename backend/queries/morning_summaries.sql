-- name: MorningZones :many
SELECT DISTINCT u.timezone FROM users u
JOIN email_preferences p ON p.user_id = u.id
WHERE p.email_group = 'morning_summary' AND p.enabled
    AND u.role = 'tutor' AND u.state = 'active' AND u.email_verified_at IS NOT NULL
ORDER BY u.timezone;

-- name: MorningTutors :many
SELECT u.id FROM users u
JOIN email_preferences p ON p.user_id = u.id
LEFT JOIN morning_summaries m ON m.tutor_id = u.id
WHERE u.timezone = sqlc.arg(timezone) AND u.id > sqlc.arg(after_id)
    AND p.email_group = 'morning_summary' AND p.enabled
    AND u.role = 'tutor' AND u.state = 'active' AND u.email_verified_at IS NOT NULL
    AND (m.tutor_id IS NULL OR (m.last_local_date < sqlc.arg(day_text)::text::date AND m.last_marked_at < sqlc.arg(cutoff)::timestamptz))
ORDER BY u.id LIMIT 200;

-- name: ClaimMorning :execrows
INSERT INTO morning_summaries (tutor_id, last_local_date, last_marked_at)
SELECT u.id, sqlc.arg(day_text)::text::date, sqlc.arg(marked_at)::timestamptz FROM users u
JOIN email_preferences p ON p.user_id = u.id
WHERE u.id = sqlc.arg(tutor_id) AND u.timezone = sqlc.arg(timezone)
    AND p.email_group = 'morning_summary' AND p.enabled
    AND u.role = 'tutor' AND u.state = 'active' AND u.email_verified_at IS NOT NULL
ON CONFLICT (tutor_id) DO UPDATE SET
    last_local_date = excluded.last_local_date, last_marked_at = excluded.last_marked_at
WHERE morning_summaries.last_local_date < excluded.last_local_date
    AND morning_summaries.last_marked_at < sqlc.arg(cutoff)::timestamptz;

-- name: MorningLessonTimes :many
SELECT starts_at FROM lessons
WHERE tutor_id = sqlc.arg(tutor_id) AND status <> 'cancelled'
    AND starts_at >= sqlc.arg(day_start)::timestamptz AND starts_at < sqlc.arg(day_end)::timestamptz
ORDER BY starts_at, id;

-- name: MorningBelowThreshold :one
SELECT count(*) FROM (
    SELECT r.id FROM relationships r
    JOIN relationship_finance f ON f.relationship_id = r.id AND f.tutor_id = r.tutor_id
    LEFT JOIN ledgers l ON l.attached_relationship_id = r.id AND l.tutor_id = r.tutor_id
    LEFT JOIN ledger_entries e ON e.ledger_id = l.id AND e.tutor_id = l.tutor_id
        AND e.kind <> 'reversal'
        AND NOT EXISTS (SELECT FROM ledger_entries rev WHERE rev.reversed_entry_id = e.id AND rev.ledger_id = l.id)
    WHERE r.tutor_id = sqlc.arg(tutor_id) AND r.state <> 'discarded' AND f.low_balance_threshold IS NOT NULL
    GROUP BY r.id, f.low_balance_threshold
    HAVING COALESCE(sum(CASE WHEN e.kind IN ('charge', 'fine', 'transfer_out') OR e.direction = 'down'
        THEN -e.amount ELSE e.amount END), 0) < f.low_balance_threshold
) AS below;
