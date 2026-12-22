-- name: ReportEntries :one
WITH revenue AS (
    SELECT e.kind, e.amount, e.direction
    FROM lessons l JOIN ledger_entries e ON e.lesson_id=l.id AND e.tutor_id=l.tutor_id
    WHERE l.tutor_id = @tutor_id AND l.starts_at >= @since AND l.starts_at < @until
        AND e.kind='charge' AND NOT EXISTS (SELECT FROM ledger_entries rev WHERE rev.reversed_entry_id=e.id)
    UNION ALL
    SELECT e.kind, e.amount, e.direction FROM ledger_entries e
    WHERE e.tutor_id = @tutor_id AND e.created_at >= @since AND e.created_at < @until
        AND e.kind='fine' AND NOT EXISTS (SELECT FROM ledger_entries rev WHERE rev.reversed_entry_id=e.id)
    UNION ALL
    SELECT COALESCE(original.kind,e.kind),
        CASE WHEN e.kind='reversal' THEN -e.amount ELSE e.amount END,
        COALESCE(original.direction,e.direction)
    FROM ledger_entries e
    LEFT JOIN ledger_entries original ON original.id=e.reversed_entry_id AND original.tutor_id=e.tutor_id
    WHERE e.tutor_id = @tutor_id AND e.created_at >= @since AND e.created_at < @until
        AND COALESCE(original.kind,e.kind) IN ('payment','correction')
)
SELECT COALESCE(sum(amount) FILTER (WHERE kind IN ('charge','fine')),0)::bigint AS earned,
    COALESCE(sum(amount) FILTER (WHERE kind='payment'),0)::bigint AS received,
    COALESCE(sum(amount) FILTER (WHERE kind='correction' AND direction='up'),0)::bigint AS corrections_up,
    COALESCE(sum(amount) FILTER (WHERE kind='correction' AND direction='down'),0)::bigint AS corrections_down
FROM revenue;

-- name: ReportRecords :one
SELECT COALESCE(sum(amount) FILTER (WHERE kind='income'),0)::bigint AS other_income,
    COALESCE(sum(amount) FILTER (WHERE kind='expense'),0)::bigint AS expenses
FROM finance_records
WHERE tutor_id = @tutor_id AND occurred_on >= @first_day AND occurred_on < @next_month;

-- name: ReportLessons :one
WITH classified AS (
    SELECT l.status, l.duration_minutes, l.status='ended' AND NOT EXISTS (
        SELECT FROM lesson_attendance a WHERE a.lesson_id=l.id AND a.mark='not_held'
    ) AS held
    FROM lessons l WHERE l.tutor_id = @tutor_id AND l.starts_at >= @since AND l.starts_at < @until
)
SELECT count(*) FILTER (WHERE held) AS held, count(*) FILTER (WHERE status='cancelled') AS cancelled,
    COALESCE(sum(duration_minutes) FILTER (WHERE held),0)::bigint AS load_minutes
FROM classified;

-- name: ReportForecast :many
SELECT l.status, l.free, l.price_override, l.group_id, g.default_price AS group_price,
    f.default_price AS card_price, participants.billable::bigint AS billable
FROM lessons l
LEFT JOIN groups g ON g.id=l.group_id AND g.tutor_id=l.tutor_id
LEFT JOIN relationship_finance f ON f.relationship_id=l.relationship_id AND f.tutor_id=l.tutor_id
JOIN LATERAL (
    SELECT count(*) FILTER (WHERE mark IN ('present','absent_charged')) AS billable
    FROM (
        SELECT a.mark FROM lesson_attendance a
        WHERE l.attendance_written AND a.lesson_id=l.id AND a.handled_at IS NULL
        UNION ALL
        SELECT 'present' WHERE NOT l.attendance_written AND l.relationship_id IS NOT NULL
        UNION ALL
        SELECT 'present' FROM group_members m
        JOIN relationships r ON r.id=m.relationship_id AND r.tutor_id=m.tutor_id
        WHERE NOT l.attendance_written AND m.group_id=l.group_id AND m.tutor_id=l.tutor_id
            AND r.state<>'discarded'
    ) pending
    HAVING count(*)>0
) participants ON true
WHERE l.tutor_id = @tutor_id AND l.starts_at >= @since AND l.starts_at < @until
    AND NOT l.attendance_exempt
    AND (l.status='scheduled' OR (l.status IN ('live','ended') AND l.attendance_written));
