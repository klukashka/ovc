-- name: ReadGroupPrice :one
SELECT default_price FROM groups WHERE tutor_id = @tutor_id AND id = @id;

-- name: ReadLessonPrice :one
SELECT price_override, free, status FROM lessons WHERE tutor_id = @tutor_id AND id = @id;

-- name: ReadLessonAttendance :many
SELECT sqlc.embed(a), r.display_name, COALESCE(charge.id::text, '')::text AS charge_entry_id,
    EXISTS (SELECT FROM lesson_participants p WHERE p.lesson_id = a.lesson_id AND p.account_id = r.student_id) AS joined_video
FROM lesson_attendance a
JOIN relationships r ON r.id = a.relationship_id AND r.tutor_id = a.tutor_id
LEFT JOIN ledger_entries charge ON charge.tutor_id = a.tutor_id AND charge.lesson_id = a.lesson_id
    AND charge.participant_relationship_id = a.relationship_id AND charge.kind = 'charge'
    AND NOT EXISTS (SELECT FROM ledger_entries rev WHERE rev.reversed_entry_id = charge.id)
WHERE a.lesson_id = @lesson_id AND a.tutor_id = @tutor_id
ORDER BY lower(r.display_name), a.relationship_id;

-- name: FineableLessons :many
SELECT l.id, l.title, l.starts_at, l.group_id, l.price_override, l.free,
    r.id AS participant, r.display_name, f.default_price, g.default_price AS group_price,
    COALESCE((
        SELECT sum(e.amount) FROM ledger_entries e
        WHERE e.tutor_id = l.tutor_id AND e.lesson_id = l.id AND e.participant_relationship_id = r.id
            AND e.kind = 'fine' AND NOT EXISTS (SELECT FROM ledger_entries rev WHERE rev.reversed_entry_id = e.id)
    ), 0)::bigint AS outstanding
FROM lessons l
LEFT JOIN lesson_attendance a ON a.lesson_id = l.id AND a.tutor_id = l.tutor_id AND l.group_id IS NOT NULL
JOIN relationships r ON r.id = COALESCE(l.relationship_id, a.relationship_id) AND r.tutor_id = l.tutor_id
JOIN relationship_finance f ON f.relationship_id = r.id AND f.tutor_id = r.tutor_id
LEFT JOIN groups g ON g.id = l.group_id AND g.tutor_id = l.tutor_id
WHERE l.tutor_id = @tutor_id AND l.status = 'cancelled' AND l.cancel_cause <> 'tutor_deleted'
    AND (CASE WHEN @by_lesson::boolean THEN l.id = @lesson_id ELSE r.id = @card_id END)
ORDER BY l.starts_at DESC, l.id DESC, lower(r.display_name), r.id;

-- name: FinanceCursorTime :one
SELECT e.created_at FROM ledger_entries e
JOIN ledgers b ON b.id = e.ledger_id AND b.tutor_id = e.tutor_id
WHERE e.id = @entry_id AND e.tutor_id = @tutor_id AND b.attached_relationship_id = @card_id;

-- name: ReadCardEntries :many
SELECT sqlc.embed(e), b.kind AS ledger_kind, l.title AS lesson_title,
    rev.created_at AS reversal_time, undo.created_at AS undo_time,
    CASE
        WHEN e.kind = 'reversal' THEN CASE
            WHEN original.kind IN ('charge', 'fine') OR original.direction = 'down' THEN e.amount ELSE -e.amount END
        WHEN e.kind IN ('charge', 'fine', 'transfer_out') OR e.direction = 'down' THEN -e.amount
        ELSE e.amount END::bigint AS signed_amount
FROM ledgers b
JOIN ledger_entries e ON e.ledger_id = b.id AND e.tutor_id = b.tutor_id
LEFT JOIN lessons l ON l.id = e.lesson_id AND l.tutor_id = e.tutor_id
LEFT JOIN ledger_entries original ON original.id = e.reversed_entry_id AND original.ledger_id = e.ledger_id
LEFT JOIN ledger_entries rev ON rev.reversed_entry_id = e.id AND rev.ledger_id = e.ledger_id
LEFT JOIN ledger_entries undo ON undo.undoes_transfer_id = e.transfer_id AND undo.tutor_id = e.tutor_id
WHERE b.tutor_id = @tutor_id AND b.attached_relationship_id = @card_id
    AND (@first_page::boolean OR (e.created_at, e.id) < (@before_time, @before_id::uuid))
ORDER BY e.created_at DESC, e.id DESC
LIMIT @page_size;
