-- name: StudentFinanceBalances :many
SELECT r.id AS relationship_id, r.tutor_id, s.timezone, b.id AS ledger_id,
    COALESCE(sum(CASE
        WHEN e.kind = 'reversal' THEN CASE
            WHEN original.kind IN ('charge', 'fine') OR original.direction = 'down' THEN e.amount ELSE -e.amount END
        WHEN e.kind IN ('charge', 'fine', 'transfer_out') OR e.direction = 'down' THEN -e.amount
        ELSE e.amount END), 0)::bigint AS balance
FROM relationships r
JOIN users s ON s.id = r.student_id
JOIN ledgers b ON b.attached_relationship_id = r.id AND b.tutor_id = r.tutor_id AND b.kind = 'shared'
LEFT JOIN ledger_entries e ON e.ledger_id = b.id AND e.tutor_id = b.tutor_id
LEFT JOIN ledger_entries original ON original.id = e.reversed_entry_id AND original.ledger_id = b.id
WHERE s.id = @student_id AND r.state = 'active' AND (@all_tutors::boolean OR r.tutor_id = @tutor_id)
GROUP BY r.id, s.id, b.id ORDER BY r.tutor_id;

-- name: StudentFinanceCursor :one
SELECT created_at FROM ledger_entries
WHERE ledger_id = @ledger_id AND id = @entry_id AND created_at >= @range_start AND created_at < @range_end;

-- name: StudentFinanceEntries :many
SELECT e.id, e.created_at, e.kind, e.amount, e.reversed_entry_id,
    CASE
        WHEN e.kind = 'reversal' THEN CASE
            WHEN original.kind IN ('charge', 'fine') OR original.direction = 'down' THEN e.amount ELSE -e.amount END
        WHEN e.kind IN ('charge', 'fine', 'transfer_out') OR e.direction = 'down' THEN -e.amount
        ELSE e.amount END::bigint AS signed_amount,
    l.title, l.starts_at, (l.group_id IS NOT NULL)::boolean AS is_group, a.mark,
    COALESCE(CASE WHEN l.relationship_id = b.attached_relationship_id THEN
        CASE WHEN e.kind = 'charge' THEN a.reason WHEN e.kind = 'fine' THEN e.reason END END, '')::text AS reason,
    COALESCE(CASE WHEN e.kind = 'correction' AND e.note_visible THEN e.note END, '')::text AS shared_note,
    COALESCE(m.id::text, '')::text AS mark_id
FROM ledgers b
JOIN ledger_entries e ON e.ledger_id = b.id AND e.tutor_id = b.tutor_id
LEFT JOIN ledger_entries original ON original.id = e.reversed_entry_id AND original.ledger_id = b.id
LEFT JOIN lessons l ON l.id = e.lesson_id AND l.tutor_id = b.tutor_id
    AND e.participant_relationship_id = b.attached_relationship_id
LEFT JOIN lesson_attendance a ON a.lesson_id = l.id AND a.tutor_id = b.tutor_id
    AND a.relationship_id = b.attached_relationship_id AND e.kind = 'charge'
LEFT JOIN payment_marks m ON m.payment_entry_id = e.id AND m.tutor_id = b.tutor_id
    AND m.relationship_id = b.attached_relationship_id AND m.student_id = @student_id
WHERE b.id = @ledger_id AND b.kind = 'shared'
    AND e.created_at >= @range_start AND e.created_at < @range_end
    AND (@first_page::boolean OR (e.created_at, e.id) < (@before_time, @before_id::uuid))
ORDER BY e.created_at DESC, e.id DESC
LIMIT @page_size;

-- name: StudentPaymentMarks :many
SELECT * FROM payment_marks
WHERE relationship_id = @relationship_id AND student_id = @student_id AND tutor_id = @tutor_id
    AND paid_on BETWEEN @first_day AND @last_day
ORDER BY created_at DESC, id DESC;

-- name: TutorPaymentMarks :many
SELECT * FROM payment_marks
WHERE relationship_id = @relationship_id AND tutor_id = @tutor_id AND (@all_states::boolean OR state = @state)
ORDER BY created_at DESC, id DESC;
