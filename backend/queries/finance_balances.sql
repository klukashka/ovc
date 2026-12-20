-- name: ReadBalanceCursor :one
SELECT lower(COALESCE(display_name, ''))::text AS sort_name, discarded_at
FROM relationships
WHERE tutor_id = @tutor_id AND id = @id AND (state = 'discarded') = @former::boolean;

-- name: SearchFinanceBalances :many
WITH ledger_totals AS (
    SELECT l.attached_relationship_id, l.id,
        sum(CASE WHEN e.kind IN ('charge', 'fine', 'transfer_out') OR e.direction = 'down'
            THEN -e.amount ELSE e.amount END)::bigint AS balance,
        max(e.payment_date) AS last_payment
    FROM ledgers l
    JOIN ledger_entries e ON e.ledger_id = l.id AND e.tutor_id = l.tutor_id
    WHERE l.tutor_id = @tutor_id AND e.kind <> 'reversal'
        AND NOT EXISTS (SELECT FROM ledger_entries rev WHERE rev.reversed_entry_id = e.id AND rev.ledger_id = l.id)
    GROUP BY l.id
), totals AS (
    SELECT r.id, r.display_name, r.state, r.discard_reason, r.discarded_at, f.default_price,
        COALESCE(sum(t.balance), 0)::bigint AS balance,
        COALESCE(to_char(max(t.last_payment), 'YYYY-MM-DD'), '')::text AS last_payment_date
    FROM relationships r
    LEFT JOIN ledger_totals t ON t.attached_relationship_id = r.id
    LEFT JOIN relationship_finance f ON f.relationship_id = r.id AND f.tutor_id = r.tutor_id
    WHERE r.tutor_id = @tutor_id
    GROUP BY r.id, f.default_price
    HAVING r.state <> 'discarded' OR bool_or(t.balance <> 0)
), summary AS (
    SELECT COALESCE(-sum(balance) FILTER (WHERE discarded_at IS NULL AND balance < 0), 0)::bigint AS debt_total,
        count(*) FILTER (WHERE discarded_at IS NULL AND balance < 0) AS debtor_count,
        COALESCE(sum(balance) FILTER (WHERE discarded_at IS NULL AND balance > 0), 0)::bigint AS prepaid_total,
        COALESCE(-sum(balance) FILTER (WHERE discarded_at IS NOT NULL AND balance < 0), 0)::bigint AS former_debt_total
    FROM totals WHERE @first_page::boolean
), page AS (
    SELECT t.*, CASE WHEN t.discarded_at IS NULL THEN lower(t.display_name) ELSE '' END AS sort_name
    FROM totals t
    WHERE (NOT @debt::boolean OR t.balance < 0)
        AND (@search::text = '' OR (t.discarded_at IS NULL AND strpos(lower(t.display_name), lower(@search::text)) > 0))
        AND (@first_page::boolean OR CASE WHEN @former::boolean
            THEN (t.discarded_at, t.id) > (@after_time::timestamptz, @after_id::uuid)
            ELSE t.discarded_at IS NOT NULL OR (lower(t.display_name), t.id) > (@after_name::text, @after_id::uuid) END)
    ORDER BY t.discarded_at NULLS FIRST, sort_name, t.id
    LIMIT @page_size
)
SELECT s.debt_total, s.debtor_count, s.prepaid_total, s.former_debt_total,
    COALESCE(p.id::text, '')::text AS relationship_id, p.display_name, p.discard_reason, p.default_price,
    COALESCE(p.state, '')::text AS state, COALESCE(p.balance, 0)::bigint AS balance,
    (SELECT count(*) FROM payment_marks m
     WHERE m.tutor_id = @tutor_id AND m.relationship_id = p.id AND m.state = 'pending') AS pending_marks,
    COALESCE(p.last_payment_date, '')::text AS last_payment_date
FROM summary s LEFT JOIN page p ON true
ORDER BY p.discarded_at NULLS FIRST, p.sort_name, p.id;
