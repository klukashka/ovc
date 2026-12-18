-- name: ClearTutorSuccessors :execrows
UPDATE relationships SET successor_id = NULL WHERE tutor_id = @tutor_id AND successor_id IS NOT NULL;

-- name: SetFinancePurge :exec
SELECT set_config('ovc.finance_purge', 'tutor', true);

-- name: PurgeTutorLedgerEntries :execrows
DELETE FROM ledger_entries AS entry
WHERE entry.tutor_id = @tutor_id AND entry.ledger_id IN (
    SELECT DISTINCT e.ledger_id FROM ledger_entries AS e
    WHERE e.tutor_id = @tutor_id ORDER BY e.ledger_id LIMIT @batch_size
);

-- name: PurgeTutorAttendance :execrows
DELETE FROM lesson_attendance AS a WHERE (a.lesson_id, a.relationship_id) IN (
    SELECT b.lesson_id, b.relationship_id FROM lesson_attendance AS b
    WHERE b.tutor_id = @tutor_id ORDER BY b.lesson_id, b.relationship_id LIMIT @batch_size
);

-- name: PurgeTutorLedgers :execrows
DELETE FROM ledgers AS l WHERE l.id IN (
    SELECT b.id FROM ledgers AS b WHERE b.tutor_id = @tutor_id ORDER BY b.id LIMIT @batch_size
);

-- name: PurgeTutorFinanceSettings :execrows
DELETE FROM relationship_finance AS f WHERE f.relationship_id IN (
    SELECT b.relationship_id FROM relationship_finance AS b
    WHERE b.tutor_id = @tutor_id ORDER BY b.relationship_id LIMIT @batch_size
);

-- name: EnsureFinanceSettings :exec
INSERT INTO relationship_finance (relationship_id, tutor_id) VALUES (@relationship_id, @tutor_id)
ON CONFLICT (relationship_id) DO NOTHING;

-- name: OpenLedger :exec
INSERT INTO ledgers (id, tutor_id, kind, origin_relationship_id, attached_relationship_id, opened_at)
VALUES (@id, @tutor_id, @kind, @origin_id, @origin_id, @opened_at)
ON CONFLICT (origin_relationship_id, kind) DO NOTHING;

-- name: SetFinanceSuccessor :execrows
UPDATE relationships AS source SET successor_id = target.id
FROM relationships AS target
WHERE source.tutor_id = @tutor_id AND source.id = @source_id AND source.state = 'discarded'
  AND source.successor_id IS NULL AND target.id = @target_id
  AND target.tutor_id = source.tutor_id AND target.state <> 'discarded';

-- name: LockFinanceSettingsPair :many
SELECT relationship_id, default_price, low_balance_threshold FROM relationship_finance
WHERE tutor_id = @tutor_id AND (relationship_id = @source_id OR relationship_id = @target_id)
ORDER BY relationship_id FOR UPDATE;

-- name: CopyFinanceSettings :exec
UPDATE relationship_finance AS dest
SET default_price = source.default_price, low_balance_threshold = source.low_balance_threshold
FROM relationship_finance AS source
WHERE dest.tutor_id = @tutor_id AND dest.relationship_id = @target_id
  AND source.tutor_id = dest.tutor_id AND source.relationship_id = @source_id;

-- name: PreserveMovedPrices :exec
UPDATE lessons SET price_override = @price
WHERE tutor_id = @tutor_id AND relationship_id = @target_id AND id = ANY(@lesson_ids::uuid[])
  AND NOT free AND price_override IS NULL;

-- name: AttachPrivateLedgers :many
WITH locked AS (
    SELECT l.id FROM ledgers AS l WHERE l.tutor_id = @tutor_id AND l.attached_relationship_id = @source_id
    ORDER BY l.id FOR UPDATE
)
UPDATE ledgers SET attached_relationship_id = @target_id WHERE id IN (SELECT id FROM locked) RETURNING id;

-- name: LedgerBalances :many
SELECT l.id, l.kind, l.origin_relationship_id, l.opened_at, origin.discard_reason,
    COALESCE(sum(CASE
        WHEN e.kind = 'reversal' THEN CASE
            WHEN original.kind IN ('charge', 'fine', 'transfer_out') OR original.direction = 'down'
                THEN original.amount ELSE -original.amount END
        WHEN e.kind IN ('charge', 'fine', 'transfer_out') OR e.direction = 'down' THEN -e.amount
        ELSE e.amount END), 0)::bigint AS balance
FROM ledgers AS l
JOIN relationships origin ON origin.id = l.origin_relationship_id AND origin.tutor_id = l.tutor_id
LEFT JOIN ledger_entries AS e ON e.ledger_id = l.id
LEFT JOIN ledger_entries AS original ON original.id = e.reversed_entry_id AND original.ledger_id = l.id
WHERE l.tutor_id = @tutor_id AND l.attached_relationship_id = @relationship_id
GROUP BY l.id, origin.discard_reason ORDER BY l.id;
