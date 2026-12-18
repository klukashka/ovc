-- name: PostMoney :one
INSERT INTO ledger_entries (
    id, tutor_id, ledger_id, kind, amount, direction, lesson_id, participant_relationship_id,
    reversed_entry_id, transfer_id, undoes_transfer_id, payment_date, reason, note, note_visible, author_id, created_at
) VALUES (
    @id, @tutor_id, @ledger_id, @kind, @amount, sqlc.narg(direction), sqlc.narg(lesson_id), sqlc.narg(participant_relationship_id),
    sqlc.narg(reversed_entry_id), sqlc.narg(transfer_id), sqlc.narg(undoes_transfer_id), sqlc.narg(payment_date),
    sqlc.narg(reason), sqlc.narg(note), @note_visible, @author_id, @created_at
) RETURNING *;

-- name: MoneyEntry :one
SELECT * FROM ledger_entries WHERE tutor_id = @tutor_id AND id = @id;

-- name: TransferPair :many
SELECT * FROM ledger_entries WHERE tutor_id = @tutor_id AND transfer_id = @transfer_id
ORDER BY kind DESC;

-- name: EntryReversed :one
SELECT EXISTS (SELECT FROM ledger_entries WHERE tutor_id = @tutor_id AND reversed_entry_id = @entry_id);

-- name: TransferUndone :one
SELECT EXISTS (SELECT FROM ledger_entries WHERE tutor_id = @tutor_id AND undoes_transfer_id = @transfer_id);

-- name: LockFineLesson :one
SELECT relationship_id, cancelled_at, cancel_cause FROM lessons
WHERE tutor_id = @tutor_id AND id = @id FOR UPDATE;

-- name: FineLedgerInScope :one
SELECT EXISTS (
    SELECT FROM ledgers WHERE id = @id AND tutor_id = @tutor_id
    AND origin_relationship_id = @origin AND attached_relationship_id = @attachment
);
