-- +goose Up
CREATE TABLE program_homework (
    program_id uuid NOT NULL,
    lesson_id uuid NOT NULL,
    issue_id uuid NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
    published boolean NOT NULL,
    PRIMARY KEY (program_id, lesson_id, published, issue_id),
    FOREIGN KEY (program_id, lesson_id) REFERENCES program_lessons(program_id, id) ON DELETE CASCADE
);
CREATE INDEX program_homework_issue_idx ON program_homework(issue_id);

-- +goose StatementBegin
CREATE FUNCTION program_issue_matches(p_program uuid, p_lesson uuid, p_issue uuid)
RETURNS boolean LANGUAGE sql STABLE AS $$
WITH target AS (
    SELECT p.* FROM programs p JOIN program_lessons l ON l.program_id = p.id
    WHERE p.id = p_program AND l.id = p_lesson
), audience AS (
    SELECT r.id, r.student_id FROM target t JOIN relationships r ON r.tutor_id = t.tutor_id
    JOIN users u ON u.id = r.student_id AND u.state = 'active'
    WHERE r.state = 'active'
      AND (r.id = t.relationship_id OR EXISTS (SELECT 1 FROM group_members gm WHERE gm.group_id = t.group_id AND gm.relationship_id = r.id))
      AND (NOT EXISTS (SELECT 1 FROM program_publications pp WHERE pp.program_id = t.id AND pp.lesson_id = p_lesson)
        OR EXISTS (SELECT 1 FROM program_readers pr WHERE pr.program_id = t.id AND pr.lesson_id = p_lesson
                    AND pr.relationship_id = r.id AND pr.student_id = r.student_id))
), issued AS (
    SELECT relationship_id, student_id FROM submissions WHERE issue_id = p_issue
)
SELECT EXISTS (SELECT 1 FROM target t JOIN issues i ON i.tutor_id = t.tutor_id
    WHERE i.id = p_issue AND i.status = 'active' AND i.erase_pending_since IS NULL
      AND i.relationship_id IS NOT DISTINCT FROM t.relationship_id AND i.group_id IS NOT DISTINCT FROM t.group_id)
  AND EXISTS (SELECT 1 FROM audience)
  AND NOT EXISTS (SELECT * FROM audience EXCEPT SELECT * FROM issued)
  AND NOT EXISTS (SELECT * FROM issued EXCEPT SELECT * FROM audience);
$$;
-- +goose StatementEnd

-- +goose Down
ALTER TABLE program_homework ADD CONSTRAINT program_homework_empty_before_rollback CHECK (false);
DROP FUNCTION program_issue_matches(uuid, uuid, uuid);
DROP TABLE program_homework;
