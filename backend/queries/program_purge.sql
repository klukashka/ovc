-- name: PurgeProgramReadersOfTutor :execrows
DELETE FROM program_readers WHERE ctid IN (
    SELECT rows.ctid FROM program_readers rows JOIN programs p ON p.id=rows.program_id
    WHERE p.tutor_id = sqlc.arg(tutor_id) LIMIT sqlc.arg(batch_size)::int
);

-- name: PurgeProgramMaterialsOfTutor :execrows
DELETE FROM program_materials WHERE ctid IN (
    SELECT rows.ctid FROM program_materials rows JOIN programs p ON p.id=rows.program_id
    WHERE p.tutor_id = sqlc.arg(tutor_id) LIMIT sqlc.arg(batch_size)::int
);

-- name: PurgeProgramHomeworkOfTutor :execrows
DELETE FROM program_homework WHERE ctid IN (
    SELECT rows.ctid FROM program_homework rows JOIN programs p ON p.id=rows.program_id
    WHERE p.tutor_id = sqlc.arg(tutor_id) LIMIT sqlc.arg(batch_size)::int
);

-- name: PurgeProgramPublicationsOfTutor :execrows
DELETE FROM program_publications WHERE ctid IN (
    SELECT rows.ctid FROM program_publications rows JOIN programs p ON p.id=rows.program_id
    WHERE p.tutor_id = sqlc.arg(tutor_id) LIMIT sqlc.arg(batch_size)::int
);

-- name: PurgeProgramLessonsOfTutor :execrows
DELETE FROM program_lessons WHERE ctid IN (
    SELECT rows.ctid FROM program_lessons rows JOIN programs p ON p.id=rows.program_id
    WHERE p.tutor_id = sqlc.arg(tutor_id) LIMIT sqlc.arg(batch_size)::int
);

-- name: PurgeProgramsOfTutor :execrows
DELETE FROM programs WHERE ctid IN (
    SELECT rows.ctid FROM programs rows
    WHERE rows.tutor_id = sqlc.arg(tutor_id) LIMIT sqlc.arg(batch_size)::int
);

-- name: PurgeProgramReadersOfStudent :execrows
DELETE FROM program_readers WHERE ctid IN (
    SELECT rows.ctid FROM program_readers rows WHERE rows.student_id = sqlc.arg(student_id)
    LIMIT sqlc.arg(batch_size)::int
);
