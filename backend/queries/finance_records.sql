-- name: InsertFinanceRecord :one
INSERT INTO finance_records (id, tutor_id, kind, amount, occurred_on, category, note, created_at, updated_at)
VALUES (@id, @tutor_id, @kind, @amount, @occurred_on, @category, @note, @created_at, @created_at)
RETURNING *;

-- name: LockFinanceRecord :one
SELECT * FROM finance_records WHERE tutor_id = @tutor_id AND id = @id FOR UPDATE;

-- name: UpdateFinanceRecord :one
UPDATE finance_records SET kind = @kind, amount = @amount, occurred_on = @occurred_on,
    category = @category, note = @note, updated_at = @updated_at, version = version + 1
WHERE tutor_id = @tutor_id AND id = @id
RETURNING *;

-- name: DeleteFinanceRecord :exec
DELETE FROM finance_records WHERE tutor_id = @tutor_id AND id = @id;

-- name: RemoveFinanceRecordReceipt :many
DELETE FROM attachment_references WHERE ref_kind = 'finance_record' AND ref_id = @ref_id
RETURNING attachment_id;

-- name: FinanceRecordPage :many
SELECT * FROM finance_records
WHERE tutor_id = @tutor_id AND occurred_on >= @month_start::date AND occurred_on < @month_end::date
    AND (@kind::text = '' OR kind = @kind)
    AND (occurred_on, id) < (@before_date::date, @before_id::uuid)
ORDER BY occurred_on DESC, id DESC LIMIT @page_size;

-- name: FinanceRecordCategories :many
SELECT category FROM finance_records WHERE tutor_id = @tutor_id
GROUP BY category ORDER BY count(*) DESC, category LIMIT 50;

-- name: FinanceRecordCursor :one
SELECT * FROM finance_records WHERE tutor_id = @tutor_id AND id = @id;
