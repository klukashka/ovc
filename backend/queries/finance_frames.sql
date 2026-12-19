-- name: ActiveLedgerReaders :many
SELECT l.id, r.student_id
FROM ledgers l JOIN relationships r ON r.id = l.origin_relationship_id AND r.tutor_id = l.tutor_id
WHERE l.tutor_id = @tutor_id AND l.kind = 'shared' AND l.id = ANY(@ledger_ids::uuid[])
  AND r.state = 'active' AND r.student_id IS NOT NULL;

-- name: ActiveMarkReader :one
SELECT student_id FROM relationships
WHERE tutor_id = @tutor_id AND id = @id AND state = 'active' AND student_id IS NOT NULL;

-- name: HasVisibleAttendance :one
SELECT EXISTS (
    SELECT 1 FROM ledger_entries e
    JOIN lessons l ON l.id = e.lesson_id AND l.tutor_id = e.tutor_id
    WHERE e.tutor_id = @tutor_id AND e.ledger_id = @ledger_id AND e.kind = 'charge'
      AND e.lesson_id = @lesson_id AND e.participant_relationship_id = @participant_relationship_id
      AND (@mark_changed::boolean OR l.relationship_id = e.participant_relationship_id)
);
