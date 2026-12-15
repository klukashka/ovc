-- name: StudentExportProgramLessons :many
SELECT p.id AS program_id, l.id AS lesson_id, p.tutor_id, v.title, v.body, v.position
FROM readable_program_lessons v
JOIN programs p ON p.id = v.program_id
JOIN program_lessons l ON l.program_id = p.id AND l.id = v.lesson_id
WHERE v.student_id = sqlc.arg(student_id)
  AND (p.id, l.id) > (sqlc.arg(after_program)::uuid, sqlc.arg(after_lesson)::uuid)
ORDER BY p.id, l.id LIMIT sqlc.arg(page_size)::int;

-- name: TutorExportProgramLessons :many
SELECT p.id AS program_id, l.id AS lesson_id, l.title, l.body, l.position, l.version,
       COALESCE(pub.source_version, 0)::bigint AS published_version
FROM programs p
JOIN program_lessons l ON l.program_id = p.id
LEFT JOIN relationships r ON r.id = p.relationship_id
LEFT JOIN groups g ON g.id = p.group_id
LEFT JOIN program_publications pub ON pub.program_id = p.id AND pub.lesson_id = l.id
WHERE p.tutor_id = sqlc.arg(tutor_id)
  AND (r.state = 'active' OR (g.id IS NOT NULL AND g.archived_at IS NULL))
  AND (p.id, l.id) > (sqlc.arg(after_program)::uuid, sqlc.arg(after_lesson)::uuid)
ORDER BY p.id, l.id LIMIT sqlc.arg(page_size)::int;
