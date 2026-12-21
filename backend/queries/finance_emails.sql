-- name: LowBalanceForEmail :one
SELECT r.tutor_id, r.display_name, tutor.name AS tutor_name, tutor.state AS tutor_state
FROM relationships r
JOIN users tutor ON tutor.id = r.tutor_id
JOIN relationship_finance f ON f.relationship_id = r.id AND f.tutor_id = r.tutor_id
JOIN ledgers l ON l.attached_relationship_id = r.id AND l.tutor_id = r.tutor_id
LEFT JOIN ledger_entries e ON e.ledger_id = l.id AND e.tutor_id = l.tutor_id
LEFT JOIN ledger_entries original ON original.id = e.reversed_entry_id AND original.ledger_id = l.id
WHERE r.id = @relationship_id AND r.state <> 'discarded'
    AND (r.tutor_id = @recipient OR
        (@student_enabled::boolean AND r.state = 'active' AND r.student_id = @recipient AND l.kind = 'shared'))
GROUP BY r.id, tutor.id, f.low_balance_threshold
HAVING COALESCE(sum(CASE
    WHEN e.kind = 'reversal' THEN CASE
        WHEN original.kind IN ('charge', 'fine') OR original.direction = 'down'
            THEN original.amount ELSE -original.amount END
    WHEN e.kind IN ('charge', 'fine', 'transfer_out') OR e.direction = 'down' THEN -e.amount
    ELSE e.amount END), 0) < f.low_balance_threshold;

-- name: PaymentMarkForEmail :one
SELECT r.id AS relationship_id, r.tutor_id, r.display_name
FROM payment_marks m
JOIN relationships r ON r.id = m.relationship_id AND r.tutor_id = m.tutor_id
WHERE m.id = @mark_id AND m.state = 'pending' AND r.state <> 'discarded' AND r.display_name IS NOT NULL;
