-- name: LockSharedTaskForTakedown :one
SELECT id, state, taken_down_kind FROM shared_tasks WHERE source_key = @source_key FOR UPDATE;

-- name: TakeDownSharedTask :exec
UPDATE shared_tasks
SET state = 'taken_down', taken_down_kind = sqlc.arg(taken_down_kind)::text, taken_down_at = sqlc.arg(now)::timestamptz,
    updated_at = sqlc.arg(now)::timestamptz
WHERE id = @id;

-- name: RestoreTakenDownSharedTask :exec
UPDATE shared_tasks
SET state = 'unlisted', taken_down_kind = NULL, published_at = NULL, taken_down_at = NULL, updated_at = @now
WHERE id = @id;

-- name: TombstoneBankSourceKey :exec
INSERT INTO bank_tombstones (source_key, created_at, restored_at) VALUES (@source_key, @now, NULL)
ON CONFLICT (source_key) DO UPDATE SET created_at = EXCLUDED.created_at, restored_at = NULL;

-- name: RestoreBankTombstone :execrows
UPDATE bank_tombstones SET restored_at = @now WHERE source_key = @source_key AND restored_at IS NULL;

-- name: ListBankTakedownTutors :many
SELECT tutor_id FROM bank_source_links WHERE bank_source_links.shared_task_id = sqlc.arg(shared_task_id)::uuid
    AND bank_source_links.tutor_id > sqlc.arg(after)::uuid
UNION
SELECT tutor_id FROM bank_basket_entries WHERE bank_basket_entries.shared_task_id = sqlc.arg(shared_task_id)::uuid
    AND bank_basket_entries.tutor_id > sqlc.arg(after)::uuid
ORDER BY tutor_id
LIMIT sqlc.arg(page_size)::integer;

-- name: LockBankTakedownTutor :one
SELECT language FROM users WHERE id = @id FOR NO KEY UPDATE;

-- name: ListBankTakedownLinks :many
SELECT item_kind, item_id, block_id FROM bank_source_links
WHERE shared_task_id = sqlc.arg(shared_task_id)::uuid AND tutor_id = sqlc.arg(tutor_id)::uuid
ORDER BY item_id, item_kind, block_id
LIMIT sqlc.arg(batch_size)::integer;

-- name: DeleteBankTakedownLinks :execrows
DELETE FROM bank_source_links AS link
USING (
    SELECT unnest(sqlc.arg(item_kinds)::text[]) AS item_kind, unnest(sqlc.arg(item_ids)::uuid[]) AS item_id,
        unnest(sqlc.arg(block_ids)::uuid[]) AS block_id
) AS chosen
WHERE link.item_kind = chosen.item_kind AND link.item_id = chosen.item_id AND link.block_id = chosen.block_id
    AND link.shared_task_id = sqlc.arg(shared_task_id)::uuid AND link.tutor_id = sqlc.arg(tutor_id)::uuid;

-- name: DeleteBankTakedownBasketEntries :execrows
DELETE FROM bank_basket_entries WHERE tutor_id = sqlc.arg(tutor_id)::uuid AND shared_task_id = sqlc.arg(shared_task_id)::uuid;

-- name: TakeDownTemplateBlocks :execrows
UPDATE templates
SET blocks = @blocks, version = version + 1, question_count = @question_count, max_points = @max_points, ready = @ready,
    blocks_bytes = @blocks_bytes, updated_at = @now
WHERE id = @id AND tutor_id = @tutor_id AND deleted_at IS NULL;

-- name: TakeDownBankTaskBlocks :execrows
UPDATE bank_tasks
SET blocks = @blocks, version = version + 1, question_count = @question_count, max_points = @max_points, ready = @ready,
    blocks_bytes = @blocks_bytes, updated_at = @now
WHERE id = @id AND tutor_id = @tutor_id AND deleted_at IS NULL;
