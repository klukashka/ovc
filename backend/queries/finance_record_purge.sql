-- name: PurgeTutorFinanceRecords :execrows
DELETE FROM finance_records WHERE id IN (
    SELECT r.id FROM finance_records r WHERE r.tutor_id = @tutor_id ORDER BY r.id LIMIT @batch_size FOR UPDATE
);
