-- name: FinanceReceiptLinks :many
SELECT r.ref_id, r.attachment_id
FROM attachment_references r
JOIN attachments a ON a.id = r.attachment_id
WHERE r.ref_kind = @ref_kind AND r.ref_id = ANY(sqlc.arg(items)::uuid[])
    AND a.context = 'receipt' AND a.state = 'bound';

-- name: StudentMarkReceiptTutor :one
SELECT m.tutor_id FROM payment_marks m
JOIN attachment_references r ON r.ref_kind = 'payment_mark' AND r.ref_id = m.id
WHERE m.id = @id AND m.student_id = @student_id;

-- name: RemoveMarkReceipts :many
DELETE FROM attachment_references
WHERE ref_kind = 'payment_mark' AND ref_id = ANY(sqlc.arg(marks)::uuid[])
RETURNING attachment_id;

-- name: StudentReceiptBatch :many
SELECT a.id, t.user_id
FROM attachments a JOIN tutor_profiles t ON t.user_id = a.quota_tutor_id
WHERE a.context = 'receipt' AND a.uploader_id = @uploader_id AND a.state = 'bound'
ORDER BY a.id LIMIT @batch_size;

-- name: TutorReceiptBatch :many
SELECT a.id FROM attachments a
WHERE a.context = 'receipt' AND a.quota_tutor_id = @quota_tutor_id AND a.state = 'bound'
ORDER BY a.id LIMIT @batch_size;

-- name: RemoveFinanceReceiptLinks :many
DELETE FROM attachment_references
WHERE ref_kind = @ref_kind AND attachment_id = ANY(sqlc.arg(uploads)::uuid[])
RETURNING attachment_id;
