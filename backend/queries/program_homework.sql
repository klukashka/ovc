-- name: ProgramHomeworkChoices :many
SELECT i.id, CASE WHEN i.erase_pending_since IS NULL THEN i.title ELSE '' END::text AS title, EXISTS (SELECT 1 FROM program_homework h WHERE h.program_id = p.id
    AND h.lesson_id = l.id AND NOT h.published AND h.issue_id = i.id) AS attached
FROM programs p JOIN program_lessons l ON l.program_id = p.id
JOIN issues i ON i.tutor_id = p.tutor_id AND i.relationship_id IS NOT DISTINCT FROM p.relationship_id
    AND i.group_id IS NOT DISTINCT FROM p.group_id
WHERE p.id = sqlc.arg(program_id) AND l.id = sqlc.arg(lesson_id)
    AND (NOT sqlc.arg(attached_only)::boolean OR EXISTS (SELECT 1 FROM program_homework h
      WHERE h.program_id=p.id AND h.lesson_id=l.id AND NOT h.published AND h.issue_id=i.id))
    AND (sqlc.narg(after_id)::uuid IS NULL OR i.id > sqlc.narg(after_id)::uuid)
    AND (program_issue_matches(p.id,l.id,i.id) OR EXISTS (SELECT 1 FROM program_homework h
        WHERE h.program_id = p.id AND h.lesson_id = l.id AND NOT h.published AND h.issue_id = i.id))
ORDER BY i.id LIMIT 51;

-- name: ProgramHomeworkAttach :execrows
INSERT INTO program_homework (program_id, lesson_id, issue_id, published)
SELECT p.id, l.id, i.id, false FROM programs p JOIN program_lessons l ON l.program_id = p.id
JOIN issues i ON i.tutor_id = p.tutor_id
WHERE p.id = sqlc.arg(program_id) AND l.id = sqlc.arg(lesson_id) AND i.id = sqlc.arg(issue_id)
  AND program_issue_matches(p.id,l.id,i.id)
ON CONFLICT DO NOTHING;

-- name: ProgramHomeworkDetach :execrows
DELETE FROM program_homework WHERE program_id = $1 AND lesson_id = $2 AND issue_id = $3 AND NOT published;

-- name: ProgramHomeworkBump :execrows
UPDATE program_lessons SET version = version + 1 WHERE program_id = $1 AND id = $2 AND version = $3;

-- name: ProgramHomeworkCanPublish :one
SELECT NOT EXISTS (SELECT 1 FROM program_homework h WHERE h.program_id = $1 AND h.lesson_id = $2 AND NOT h.published
    AND NOT program_issue_matches(h.program_id,h.lesson_id,h.issue_id));

-- name: ClearReleasedProgramHomework :exec
DELETE FROM program_homework WHERE program_id = $1 AND lesson_id = $2 AND published;

-- name: ReleaseProgramHomework :exec
INSERT INTO program_homework(program_id,lesson_id,issue_id,published)
SELECT h.program_id,h.lesson_id,h.issue_id,true FROM program_homework h
WHERE h.program_id = sqlc.arg(program_id) AND h.lesson_id = sqlc.arg(lesson_id) AND NOT h.published;

-- name: StudentProgramHomework :many
SELECT v.program_id, v.lesson_id, v.title AS lesson_title, i.title, s.id AS submission_id
FROM readable_program_lessons v
JOIN program_homework h ON h.program_id = v.program_id AND h.lesson_id = v.lesson_id AND h.published
JOIN issues i ON i.id = h.issue_id AND i.status = 'active' AND i.erase_pending_since IS NULL
JOIN submissions s ON s.issue_id = i.id AND s.student_id = v.student_id AND s.relationship_id = v.relationship_id
WHERE v.student_id = sqlc.arg(student_id)
 AND (sqlc.narg(program_id)::uuid IS NULL OR v.program_id = sqlc.narg(program_id)::uuid)
 AND (sqlc.narg(submission_id)::uuid IS NULL OR s.id = sqlc.narg(submission_id)::uuid)
ORDER BY v.program_id,v.position,i.issued_at,i.id;

-- name: TutorProgramLessonsOfIssue :many
SELECT DISTINCT l.id,l.title,l.position FROM program_homework h
JOIN program_lessons l ON l.program_id=h.program_id AND l.id=h.lesson_id
JOIN programs p ON p.id=l.program_id
LEFT JOIN relationships r ON r.id=p.relationship_id
LEFT JOIN groups g ON g.id=p.group_id
WHERE h.issue_id=$1 AND p.tutor_id=$2 AND (r.state='active' OR (g.id IS NOT NULL AND g.archived_at IS NULL))
ORDER BY l.position,l.id;

-- name: ProgramGroupNewReaders :many
SELECT r.id,COALESCE(r.display_name,u.name)::text AS display_name FROM programs p
JOIN program_publications pub ON pub.program_id=p.id AND pub.lesson_id=sqlc.arg(lesson_id)
JOIN group_members gm ON gm.group_id=p.group_id
JOIN relationships r ON r.id=gm.relationship_id AND r.state='active'
JOIN users u ON u.id=r.student_id AND u.state='active'
WHERE p.id=sqlc.arg(program_id) AND NOT EXISTS (
    SELECT 1 FROM program_readers pr WHERE pr.program_id=p.id AND pr.lesson_id=pub.lesson_id AND pr.relationship_id=r.id)
ORDER BY r.display_name,r.id;

-- name: GrantGroupProgramReader :execrows
INSERT INTO program_readers(program_id,lesson_id,tutor_id,relationship_id,student_id,group_id)
SELECT p.id,pub.lesson_id,p.tutor_id,r.id,r.student_id,p.group_id FROM programs p
JOIN program_publications pub ON pub.program_id=p.id AND pub.lesson_id=sqlc.arg(lesson_id)
JOIN group_members gm ON gm.group_id=p.group_id AND gm.relationship_id=sqlc.arg(relationship_id)
JOIN relationships r ON r.id=gm.relationship_id AND r.state='active'
JOIN users u ON u.id=r.student_id AND u.state='active'
WHERE p.id=sqlc.arg(program_id) AND pub.source_version=sqlc.arg(published_version)
ON CONFLICT DO NOTHING;

-- name: AllProgramHomeworkMatches :one
SELECT NOT EXISTS (SELECT 1 FROM program_homework h WHERE h.program_id=$1 AND h.lesson_id=$2
 AND NOT program_issue_matches(h.program_id,h.lesson_id,h.issue_id));
