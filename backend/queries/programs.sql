-- name: FindTutorProgram :one
SELECT * FROM programs
WHERE tutor_id = $1
  AND relationship_id IS NOT DISTINCT FROM sqlc.narg(relationship_id)::uuid
  AND group_id IS NOT DISTINCT FROM sqlc.narg(group_id)::uuid;

-- name: CreateTutorProgram :one
INSERT INTO programs (id, tutor_id, relationship_id, group_id)
VALUES ($1, $2, $3, $4)
RETURNING *;

-- name: TutorProgramLessons :many
SELECT l.id, l.program_id, l.position, l.title, l.body, l.version, COALESCE(pub.source_version, 0)::bigint AS published_version
FROM program_lessons l LEFT JOIN program_publications pub ON pub.program_id = l.program_id AND pub.lesson_id = l.id
WHERE l.program_id = $1 AND l.tutor_id = $2 ORDER BY l.position;

-- name: InsertProgramDraft :one
INSERT INTO program_lessons (id, program_id, tutor_id, position, title, body)
SELECT sqlc.arg(id), p.id, p.tutor_id, COALESCE(max(l.position), 0) + 1, sqlc.arg(title), sqlc.arg(body)
FROM programs p LEFT JOIN program_lessons l ON l.program_id = p.id
WHERE p.id = sqlc.arg(program_id) AND p.tutor_id = sqlc.arg(tutor_id)
GROUP BY p.id
HAVING count(l.id) < 100
ON CONFLICT (program_id, id) DO NOTHING
RETURNING id;

-- name: UpdateProgramDraft :execrows
UPDATE program_lessons SET title = $1, body = $2, version = version + 1
WHERE program_id = $3 AND tutor_id = $4 AND id = $5 AND version = $6;

-- name: ProgramDraftMatches :one
SELECT EXISTS (
    SELECT 1 FROM program_lessons WHERE program_id = $1 AND tutor_id = $2 AND id = $3
    AND version = $4 AND title = $5 AND body = $6
);

-- name: PublishProgramDraft :execrows
INSERT INTO program_publications (program_id, lesson_id, source_version, title, body, published_at)
SELECT l.program_id, l.id, l.version, l.title, l.body, sqlc.arg(published_at) FROM program_lessons l
WHERE l.program_id = sqlc.arg(program_id) AND l.tutor_id = sqlc.arg(tutor_id)
  AND l.id = sqlc.arg(lesson_id) AND l.version = sqlc.arg(version)
ON CONFLICT (program_id, lesson_id) DO UPDATE
SET source_version = EXCLUDED.source_version, title = EXCLUDED.title, body = EXCLUDED.body, published_at = EXCLUDED.published_at;

-- name: HasProgramPublication :one
SELECT EXISTS (
    SELECT 1 FROM program_publications WHERE program_id = $1 AND lesson_id = $2
);

-- name: AddCurrentProgramReaders :exec
INSERT INTO program_readers (program_id, lesson_id, tutor_id, relationship_id, student_id, group_id)
SELECT p.id, sqlc.arg(lesson_id), p.tutor_id, r.id, r.student_id, p.group_id
FROM programs p JOIN relationships r ON r.tutor_id = p.tutor_id AND r.state = 'active'
JOIN users u ON u.id = r.student_id AND u.state = 'active'
WHERE p.id = sqlc.arg(program_id) AND p.tutor_id = sqlc.arg(tutor_id)
  AND (p.relationship_id = r.id OR EXISTS (
      SELECT 1 FROM group_members gm WHERE gm.group_id = p.group_id AND gm.relationship_id = r.id
  ))
ON CONFLICT (program_id, lesson_id, relationship_id) DO NOTHING;

-- name: CountCurrentProgramReaders :one
SELECT count(*) FROM program_readers pr JOIN relationships r ON r.id = pr.relationship_id
JOIN users u ON u.id = pr.student_id AND u.state = 'active'
WHERE pr.program_id = $1 AND pr.lesson_id = $2 AND r.state = 'active' AND r.student_id = pr.student_id;

-- name: ReadStudentProgram :many
SELECT lesson_id, title, body, program_id, group_name FROM readable_program_lessons
WHERE student_id = $1 AND relationship_id = $2
ORDER BY group_name, program_id, position;

-- name: StudentPrograms :many
SELECT DISTINCT program_id, relationship_id, tutor_name, group_name FROM readable_program_lessons
WHERE student_id = $1 ORDER BY tutor_name, group_name, program_id;
