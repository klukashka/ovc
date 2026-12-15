-- +goose Up
CREATE TABLE programs (
    id uuid PRIMARY KEY,
    tutor_id uuid NOT NULL REFERENCES tutor_profiles (user_id) ON DELETE CASCADE,
    relationship_id uuid,
    group_id uuid,
    version bigint NOT NULL DEFAULT 1 CHECK (version >= 1),
    CONSTRAINT programs_one_target CHECK (num_nonnulls(relationship_id, group_id) = 1),
    CONSTRAINT programs_relationship_key UNIQUE (relationship_id),
    CONSTRAINT programs_group_key UNIQUE (group_id),
    CONSTRAINT programs_id_tutor_key UNIQUE (id, tutor_id),
    CONSTRAINT programs_relationship_fkey FOREIGN KEY (relationship_id, tutor_id)
        REFERENCES relationships (id, tutor_id) ON DELETE CASCADE,
    CONSTRAINT programs_group_fkey FOREIGN KEY (group_id, tutor_id)
        REFERENCES groups (id, tutor_id) ON DELETE CASCADE
);

CREATE TABLE program_lessons (
    id uuid NOT NULL,
    program_id uuid NOT NULL,
    tutor_id uuid NOT NULL,
    position integer NOT NULL CHECK (position >= 1),
    title text NOT NULL CHECK (char_length(btrim(title)) >= 1 AND char_length(title) <= 200),
    body text NOT NULL CHECK (char_length(body) <= 10000),
    version bigint NOT NULL DEFAULT 1 CHECK (version >= 1),
    PRIMARY KEY (program_id, id),
    CONSTRAINT program_lessons_position_key UNIQUE (program_id, position) DEFERRABLE INITIALLY IMMEDIATE,
    CONSTRAINT program_lessons_program_fkey FOREIGN KEY (program_id, tutor_id)
        REFERENCES programs (id, tutor_id) ON DELETE CASCADE
);

CREATE TABLE program_publications (
    program_id uuid NOT NULL,
    lesson_id uuid NOT NULL,
    source_version bigint NOT NULL CHECK (source_version >= 1),
    title text NOT NULL CHECK (char_length(btrim(title)) >= 1 AND char_length(title) <= 200),
    body text NOT NULL CHECK (char_length(body) <= 10000),
    published_at timestamptz NOT NULL,
    PRIMARY KEY (program_id, lesson_id),
    CONSTRAINT program_publications_lesson_fkey FOREIGN KEY (program_id, lesson_id)
        REFERENCES program_lessons (program_id, id) ON DELETE CASCADE
);

CREATE TABLE program_readers (
    program_id uuid NOT NULL,
    lesson_id uuid NOT NULL,
    tutor_id uuid NOT NULL,
    relationship_id uuid NOT NULL,
    student_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    group_id uuid,
    PRIMARY KEY (program_id, lesson_id, relationship_id),
    FOREIGN KEY (program_id, lesson_id) REFERENCES program_publications (program_id, lesson_id) ON DELETE CASCADE,
    FOREIGN KEY (program_id, tutor_id) REFERENCES programs (id, tutor_id) ON DELETE CASCADE,
    FOREIGN KEY (relationship_id, tutor_id) REFERENCES relationships (id, tutor_id) ON DELETE CASCADE,
    FOREIGN KEY (group_id, relationship_id) REFERENCES group_members (group_id, relationship_id) ON DELETE CASCADE
);

CREATE INDEX programs_tutor_idx ON programs (tutor_id);
CREATE INDEX program_readers_relationship_idx ON program_readers (relationship_id,tutor_id);
CREATE INDEX program_readers_group_idx ON program_readers (group_id,relationship_id);
CREATE INDEX program_readers_student_idx ON program_readers (student_id, relationship_id, program_id);

CREATE VIEW readable_program_lessons AS
SELECT pr.student_id, pr.relationship_id, owner.name AS tutor_name, l.position, pub.lesson_id, pub.title, pub.body, p.id AS program_id, COALESCE(g.name,'')::text AS group_name
FROM program_readers pr
JOIN program_publications pub ON pub.program_id = pr.program_id AND pub.lesson_id = pr.lesson_id
JOIN program_lessons l ON l.program_id = pub.program_id AND l.id = pub.lesson_id
JOIN programs p ON p.id = pr.program_id AND p.tutor_id = pr.tutor_id
JOIN users owner ON owner.id = p.tutor_id AND owner.state = 'active'
JOIN relationships r ON r.id = pr.relationship_id AND r.student_id = pr.student_id AND r.state = 'active'
LEFT JOIN groups g ON g.id = p.group_id
WHERE ((p.relationship_id = r.id AND pr.group_id IS NULL) OR (
    pr.group_id = p.group_id AND g.archived_at IS NULL AND EXISTS (
      SELECT 1 FROM group_members gm WHERE gm.group_id = p.group_id AND gm.relationship_id = r.id
    )));

-- +goose Down
DROP VIEW readable_program_lessons;
ALTER TABLE programs ADD CONSTRAINT programs_empty_before_rollback CHECK (false);
DROP TABLE program_readers;
DROP TABLE program_publications;
DROP TABLE program_lessons;
DROP TABLE programs;
