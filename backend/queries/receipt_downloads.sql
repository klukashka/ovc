-- name: GetReceiptGrants :many
SELECT ar.ref_kind, ar.ref_id, a.storage_key, a.media_type::text AS media_type, a.size_bytes::bigint AS size_bytes,
    a.filename, a.width, a.context, u.id AS viewer_id, u.role
FROM attachments a
JOIN attachment_references ar ON ar.attachment_id = a.id
LEFT JOIN payment_marks m ON ar.ref_kind = 'payment_mark' AND m.id = ar.ref_id
LEFT JOIN ledger_entries e ON ar.ref_kind = 'ledger_entry' AND e.id = ar.ref_id AND e.kind = 'payment'
LEFT JOIN ledgers l ON l.id = e.ledger_id AND l.tutor_id = e.tutor_id
JOIN relationships r ON r.id = COALESCE(m.relationship_id, l.attached_relationship_id)
    AND r.tutor_id = a.quota_tutor_id
JOIN users u ON u.state = 'active' AND (
    (u.role = 'tutor' AND u.id = r.tutor_id)
    OR (u.role = 'student' AND u.id = r.student_id AND r.state = 'active'
        AND ((m.student_id = u.id AND m.state <> 'rejected') OR l.kind = 'shared'))
)
WHERE a.id = @id AND ar.ref_kind IN ('payment_mark', 'ledger_entry')
    AND a.context = 'receipt' AND a.state = 'bound' AND a.width IS NOT NULL;
