-- name: ReadFinanceCard :one
SELECT card.state, settings.default_price, settings.low_balance_threshold,
    card.student_id AS recipient_id, linked.name AS recipient_name, linked.email AS recipient_email
FROM relationships AS card
JOIN relationship_finance AS settings ON settings.relationship_id = card.id AND settings.tutor_id = card.tutor_id
LEFT JOIN users AS linked ON linked.id = card.student_id AND linked.state <> 'deleted' AND card.state IN ('active', 'ended')
WHERE card.tutor_id = @tutor_id AND card.id = @id AND card.state <> 'discarded';

-- name: ReadAttachedLedger :one
SELECT ledger.attached_relationship_id
FROM ledgers AS ledger
JOIN relationships AS card ON card.id = ledger.attached_relationship_id AND card.tutor_id = ledger.tutor_id
WHERE ledger.tutor_id = @tutor_id AND ledger.id = @id AND card.state <> 'discarded';

-- name: ListFinanceEntries :many
SELECT * FROM ledger_entries
WHERE tutor_id = @tutor_id AND ledger_id = @ledger_id
ORDER BY created_at DESC, id DESC;

-- name: ChangeFinanceSettings :execrows
UPDATE relationship_finance
SET default_price = sqlc.narg(default_price), low_balance_threshold = sqlc.narg(low_balance_threshold)
WHERE tutor_id = @tutor_id AND relationship_id = @relationship_id
    AND default_price IS NOT DISTINCT FROM sqlc.narg(expected_default_price)::bigint
    AND low_balance_threshold IS NOT DISTINCT FROM sqlc.narg(expected_low_balance_threshold)::bigint;

-- name: ChangeGroupPrice :execrows
UPDATE groups SET default_price = sqlc.narg(default_price)
WHERE tutor_id = @tutor_id AND id = @id
    AND default_price IS NOT DISTINCT FROM sqlc.narg(expected_default_price)::bigint;

-- name: FinanceLessonAudience :one
SELECT relationship_id, group_id FROM lessons WHERE tutor_id = @tutor_id AND id = @id;

-- name: LockLessonPrice :one
SELECT relationship_id, group_id, status FROM lessons WHERE tutor_id = @tutor_id AND id = @id FOR UPDATE;

-- name: ChangeLessonPrice :execrows
UPDATE lessons SET price_override = sqlc.narg(price_override), free = @free
WHERE lessons.tutor_id = @tutor_id AND lessons.id = @id
    AND price_override IS NOT DISTINCT FROM sqlc.narg(expected_price_override)::bigint
    AND free = @expected_free
    AND NOT EXISTS (
        SELECT 1 FROM lesson_attendance
        WHERE lesson_id = lessons.id AND handled_at IS NOT NULL
    );
