-- name: ExportFinanceLedgers :many
SELECT l.id, l.kind, l.origin_relationship_id, l.opened_at, origin.discard_reason AS origin_reason,
    l.attached_relationship_id, card.student_id, card.display_name, card.discard_reason, card.state,
    COALESCE(sum(CASE
        WHEN e.kind = 'reversal' THEN CASE
            WHEN original.kind IN ('charge', 'fine', 'transfer_out') OR original.direction = 'down'
                THEN original.amount ELSE -original.amount END
        WHEN e.kind IN ('charge', 'fine', 'transfer_out') OR e.direction = 'down' THEN -e.amount
        ELSE e.amount END), 0)::bigint AS balance
FROM ledgers AS l
JOIN relationships card ON card.id = l.attached_relationship_id AND card.tutor_id = l.tutor_id
JOIN relationships origin ON origin.id = l.origin_relationship_id AND origin.tutor_id = l.tutor_id
LEFT JOIN ledger_entries AS e ON e.ledger_id = l.id
LEFT JOIN ledger_entries AS original ON original.id = e.reversed_entry_id AND original.ledger_id = l.id
WHERE l.tutor_id = @tutor_id
GROUP BY l.id, card.id, origin.discard_reason ORDER BY l.id;

-- name: ExportFinanceEntries :many
SELECT sqlc.embed(e), b.kind AS ledger_kind, l.title AS lesson_title, l.starts_at,
    card.student_id, card.state, card.display_name, card.discard_reason,
    (linked.name IS NOT NULL AND linked.email IS NOT NULL)::boolean AS has_recipient,
    COALESCE(m.id::text, '')::text AS mark_id,
    rev.created_at AS reversal_time, undo.created_at AS undo_time,
    CASE
        WHEN e.kind = 'reversal' THEN CASE
            WHEN original.kind IN ('charge', 'fine') OR original.direction = 'down' THEN e.amount ELSE -e.amount END
        WHEN e.kind IN ('charge', 'fine', 'transfer_out') OR e.direction = 'down' THEN -e.amount
        ELSE e.amount END::bigint AS signed_amount
FROM ledgers b
JOIN ledger_entries e ON e.ledger_id = b.id AND e.tutor_id = b.tutor_id
JOIN relationships card ON card.id = b.attached_relationship_id AND card.tutor_id = b.tutor_id
LEFT JOIN users linked ON linked.id = card.student_id AND linked.state <> 'deleted' AND card.state IN ('active', 'ended')
LEFT JOIN payment_marks m ON m.payment_entry_id = e.id AND m.tutor_id = b.tutor_id AND card.state <> 'discarded'
LEFT JOIN lessons l ON l.id = e.lesson_id AND l.tutor_id = e.tutor_id
LEFT JOIN ledger_entries original ON original.id = e.reversed_entry_id AND original.ledger_id = e.ledger_id
LEFT JOIN ledger_entries rev ON rev.reversed_entry_id = e.id AND rev.ledger_id = e.ledger_id
LEFT JOIN ledger_entries undo ON undo.undoes_transfer_id = e.transfer_id AND undo.tutor_id = e.tutor_id
WHERE b.tutor_id = @tutor_id
    AND (@first_page::boolean OR (e.created_at, e.id) < (@before_time, @before_id::uuid))
ORDER BY e.created_at DESC, e.id DESC
LIMIT @page_size;

-- name: ExportTutorMarks :many
SELECT sqlc.embed(m), card.display_name
FROM payment_marks m
JOIN relationships card ON card.id = m.relationship_id AND card.tutor_id = m.tutor_id
WHERE m.tutor_id = @tutor_id AND card.state <> 'discarded'
    AND (@first_page::boolean OR (m.created_at, m.id) < (@before_time, @before_id::uuid))
ORDER BY m.created_at DESC, m.id DESC
LIMIT @page_size;

-- name: ExportStudentMarks :many
SELECT * FROM payment_marks
WHERE relationship_id = @relationship_id AND student_id = @student_id AND tutor_id = @tutor_id
    AND (@first_page::boolean OR (created_at, id) < (@before_time, @before_id::uuid))
ORDER BY created_at DESC, id DESC
LIMIT @page_size;

-- name: ExportFinanceRecords :many
SELECT * FROM finance_records
WHERE tutor_id = @tutor_id
    AND (@first_page::boolean OR (created_at, id) < (@before_time, @before_id::uuid))
ORDER BY created_at DESC, id DESC
LIMIT @page_size;
