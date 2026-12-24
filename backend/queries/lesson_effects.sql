-- name: EndLessonSeriesOfTutorForEffect :many
UPDATE lesson_series SET
    end_date = (sqlc.arg(now)::timestamptz AT TIME ZONE lesson_series.timezone)::date, count = NULL,
    ended_at = CASE
        WHEN NOT EXISTS (
            SELECT 1 FROM lessons
            WHERE lessons.series_id = lesson_series.id
                AND lessons.occurrence_date <= (sqlc.arg(now)::timestamptz AT TIME ZONE lesson_series.timezone)::date
        ) THEN sqlc.arg(now)::timestamptz
    END,
    updated_at = sqlc.arg(now)::timestamptz
FROM (
    SELECT locked.id FROM lesson_series AS locked
    WHERE locked.tutor_id = sqlc.arg(tutor_id)::uuid AND locked.ended_at IS NULL
        AND (locked.end_date IS NULL OR locked.end_date > (sqlc.arg(now)::timestamptz AT TIME ZONE locked.timezone)::date)
    ORDER BY locked.id
    FOR UPDATE
) AS ending
WHERE lesson_series.id = ending.id
RETURNING lesson_series.id;

-- name: EndLessonSeriesOfRelationshipsForEffect :many
UPDATE lesson_series SET
    end_date = (sqlc.arg(now)::timestamptz AT TIME ZONE lesson_series.timezone)::date, count = NULL,
    ended_at = CASE
        WHEN NOT EXISTS (
            SELECT 1 FROM lessons
            WHERE lessons.series_id = lesson_series.id
                AND lessons.occurrence_date <= (sqlc.arg(now)::timestamptz AT TIME ZONE lesson_series.timezone)::date
        ) THEN sqlc.arg(now)::timestamptz
    END,
    updated_at = sqlc.arg(now)::timestamptz
FROM (
    SELECT locked.id FROM lesson_series AS locked
    WHERE locked.relationship_id = ANY (sqlc.arg(relationship_ids)::uuid[]) AND locked.tutor_id = sqlc.arg(tutor_id)::uuid AND locked.ended_at IS NULL
        AND (locked.end_date IS NULL OR locked.end_date > (sqlc.arg(now)::timestamptz AT TIME ZONE locked.timezone)::date)
    ORDER BY locked.id
    FOR UPDATE
) AS ending
WHERE lesson_series.id = ending.id
RETURNING lesson_series.id;

-- name: EndLessonSeriesOfGroupsForEffect :many
UPDATE lesson_series SET
    end_date = (sqlc.arg(now)::timestamptz AT TIME ZONE lesson_series.timezone)::date, count = NULL,
    ended_at = CASE
        WHEN NOT EXISTS (
            SELECT 1 FROM lessons
            WHERE lessons.series_id = lesson_series.id
                AND lessons.occurrence_date <= (sqlc.arg(now)::timestamptz AT TIME ZONE lesson_series.timezone)::date
        ) THEN sqlc.arg(now)::timestamptz
    END,
    updated_at = sqlc.arg(now)::timestamptz
FROM (
    SELECT locked.id FROM lesson_series AS locked
    WHERE locked.group_id = ANY (sqlc.arg(group_ids)::uuid[]) AND locked.tutor_id = sqlc.arg(tutor_id)::uuid AND locked.ended_at IS NULL
        AND (locked.end_date IS NULL OR locked.end_date > (sqlc.arg(now)::timestamptz AT TIME ZONE locked.timezone)::date)
    ORDER BY locked.id
    FOR UPDATE
) AS ending
WHERE lesson_series.id = ending.id
RETURNING lesson_series.id;

-- name: CancelLessonsOfTutorForEffect :many
UPDATE lessons SET
    status = 'cancelled', cancelled_at = sqlc.arg(cancelled_at)::timestamptz, cancel_cause = sqlc.arg(cancel_cause)::text,
    version = version + 1, updated_at = sqlc.arg(cancelled_at)::timestamptz
FROM (
    SELECT locked.id FROM lessons AS locked
    WHERE locked.tutor_id = sqlc.arg(tutor_id)::uuid AND locked.status = 'scheduled' AND locked.starts_at > sqlc.arg(cancelled_at)::timestamptz
    ORDER BY locked.id
    FOR UPDATE
) AS cancelling
WHERE lessons.id = cancelling.id
RETURNING lessons.id, lessons.relationship_id, lessons.group_id;

-- name: CancelLessonsOfRelationshipsForEffect :many
UPDATE lessons SET
    status = 'cancelled', cancelled_at = sqlc.arg(cancelled_at)::timestamptz, cancel_cause = sqlc.arg(cancel_cause)::text,
    version = version + 1, updated_at = sqlc.arg(cancelled_at)::timestamptz
FROM (
    SELECT locked.id FROM lessons AS locked
    WHERE locked.relationship_id = ANY (sqlc.arg(relationship_ids)::uuid[]) AND locked.tutor_id = sqlc.arg(tutor_id)::uuid AND locked.status = 'scheduled' AND locked.starts_at > sqlc.arg(cancelled_at)::timestamptz
    ORDER BY locked.id
    FOR UPDATE
) AS cancelling
WHERE lessons.id = cancelling.id
RETURNING lessons.id, lessons.relationship_id, lessons.group_id;

-- name: CancelLessonsOfGroupsForEffect :many
UPDATE lessons SET
    status = 'cancelled', cancelled_at = sqlc.arg(cancelled_at)::timestamptz, cancel_cause = sqlc.arg(cancel_cause)::text,
    version = version + 1, updated_at = sqlc.arg(cancelled_at)::timestamptz
FROM (
    SELECT locked.id FROM lessons AS locked
    WHERE locked.group_id = ANY (sqlc.arg(group_ids)::uuid[]) AND locked.tutor_id = sqlc.arg(tutor_id)::uuid AND locked.status = 'scheduled' AND locked.starts_at > sqlc.arg(cancelled_at)::timestamptz
    ORDER BY locked.id
    FOR UPDATE
) AS cancelling
WHERE lessons.id = cancelling.id
RETURNING lessons.id, lessons.relationship_id, lessons.group_id;

-- name: ListUnderWayLessonsOfTutor :many
SELECT id, relationship_id, group_id FROM lessons
WHERE tutor_id = @tutor_id AND status = 'scheduled' AND starts_at <= sqlc.arg(at)::timestamptz
ORDER BY id;

-- name: FreezeEffectRosters :execrows
WITH frozen AS (
    UPDATE lessons SET attendance_written = NOT lessons.attendance_exempt
    FROM (
        SELECT locked.id FROM lessons AS locked
        WHERE locked.id = ANY(sqlc.arg(freeze_ids)::uuid[])
        ORDER BY locked.id
        FOR UPDATE
    ) AS selected
    WHERE lessons.id = selected.id
    RETURNING lessons.id, lessons.tutor_id, lessons.relationship_id, lessons.group_id, lessons.starts_at, lessons.attendance_written
), members AS (
    SELECT unnest(sqlc.arg(lesson_ids)::uuid[]) AS lesson_id, unnest(sqlc.arg(student_ids)::uuid[]) AS student_id
), participants AS (
    SELECT frozen.id AS lesson_id, frozen.relationship_id, frozen.tutor_id,
        NOT EXISTS (SELECT 1 FROM members WHERE members.lesson_id = frozen.id)
            AND NOT EXISTS (SELECT 1 FROM lesson_roster WHERE lesson_roster.lesson_id = frozen.id) AS tutor_only
    FROM frozen
    WHERE frozen.attendance_written AND frozen.relationship_id IS NOT NULL
    UNION ALL
    SELECT frozen.id, card.id, frozen.tutor_id, false
    FROM frozen
    JOIN members ON members.lesson_id = frozen.id
    JOIN relationships AS card ON card.tutor_id = frozen.tutor_id AND card.student_id = members.student_id
    WHERE frozen.attendance_written AND frozen.group_id IS NOT NULL AND card.state <> 'discarded'
), attendance AS (
    INSERT INTO lesson_attendance (lesson_id, relationship_id, tutor_id, tutor_only_at_freeze)
    SELECT lesson_id, relationship_id, tutor_id, tutor_only FROM participants
    ORDER BY lesson_id, relationship_id
    ON CONFLICT (lesson_id, relationship_id) DO NOTHING
)
INSERT INTO lesson_roster (lesson_id, student_id, lesson_starts_at, added_at)
SELECT frozen.id, members.student_id, frozen.starts_at, sqlc.arg(now)::timestamptz
FROM frozen
JOIN members ON members.lesson_id = frozen.id
ON CONFLICT (lesson_id, student_id) DO NOTHING;

-- name: DeleteRosterRowsOfLinks :execrows
DELETE FROM lesson_roster
USING lessons, (
    SELECT unnest(sqlc.arg(relationship_ids)::uuid[]) AS relationship_id, unnest(sqlc.arg(student_ids)::uuid[]) AS student_id
) AS links
WHERE lesson_roster.lesson_id = lessons.id AND lessons.relationship_id = links.relationship_id
    AND lesson_roster.student_id = links.student_id;

-- name: ListActiveAudienceOfTutor :many
SELECT id, student_id FROM relationships
WHERE tutor_id = @tutor_id AND state = 'active' AND student_id IS NOT NULL
ORDER BY id;

-- name: ListGroupMemberStudentsOfTutor :many
SELECT group_members.group_id, relationships.student_id
FROM groups
JOIN group_members ON group_members.group_id = groups.id AND group_members.tutor_id = groups.tutor_id
JOIN relationships ON relationships.id = group_members.relationship_id AND relationships.tutor_id = groups.tutor_id
WHERE groups.tutor_id = @tutor_id AND relationships.student_id IS NOT NULL
ORDER BY group_members.group_id, relationships.student_id;

-- name: ListLessonsCancelledOfLink :many
SELECT lessons.id, lessons.title, lessons.starts_at, lessons.timezone, count(lessons.id) OVER () AS total
FROM lessons
WHERE lessons.relationship_id = sqlc.arg(relationship_id)::uuid AND lessons.starts_at > sqlc.arg(cancelled_at)::timestamptz
    AND lessons.tutor_id = sqlc.arg(tutor_id)::uuid AND lessons.cancel_cause = sqlc.arg(cancel_cause)::text
    AND lessons.cancelled_at = sqlc.arg(cancelled_at)::timestamptz
ORDER BY lessons.starts_at, lessons.id
LIMIT sqlc.arg(row_limit)::int;

-- name: ListLessonsCancelledOnRoster :many
SELECT cancelled.id, cancelled.title, cancelled.starts_at, cancelled.timezone, count(cancelled.id) OVER () AS total
FROM lesson_roster
CROSS JOIN LATERAL (
    SELECT lessons.id, lessons.title, lessons.starts_at, lessons.timezone FROM lessons
    WHERE lessons.id = lesson_roster.lesson_id AND lessons.tutor_id = sqlc.arg(tutor_id)::uuid
        AND lessons.cancel_cause = sqlc.arg(cancel_cause)::text AND lessons.cancelled_at = sqlc.arg(cancelled_at)::timestamptz
    LIMIT 1
) AS cancelled
WHERE lesson_roster.student_id = sqlc.arg(student_id)::uuid AND lesson_roster.lesson_starts_at > sqlc.arg(cancelled_at)::timestamptz
ORDER BY cancelled.starts_at, cancelled.id
LIMIT sqlc.arg(row_limit)::int;

-- name: ListGroupLessonsCancelledOnRoster :many
SELECT cancelled.id, cancelled.title, cancelled.starts_at, cancelled.timezone, count(cancelled.id) OVER () AS total
FROM lesson_roster
CROSS JOIN LATERAL (
    SELECT lessons.id, lessons.title, lessons.starts_at, lessons.timezone FROM lessons
    WHERE lessons.id = lesson_roster.lesson_id AND lessons.group_id = sqlc.arg(group_id)::uuid AND lessons.tutor_id = sqlc.arg(tutor_id)::uuid
        AND lessons.cancel_cause = sqlc.arg(cancel_cause)::text AND lessons.cancelled_at = sqlc.arg(cancelled_at)::timestamptz
    LIMIT 1
) AS cancelled
WHERE lesson_roster.student_id = sqlc.arg(student_id)::uuid AND lesson_roster.lesson_starts_at > sqlc.arg(cancelled_at)::timestamptz
ORDER BY cancelled.starts_at, cancelled.id
LIMIT sqlc.arg(row_limit)::int;

-- name: GetGroupForArchivedEmail :one
SELECT groups.id, groups.tutor_id, groups.name, groups.archived_at, tutor.state AS tutor_state, tutor.name AS tutor_name
FROM groups
JOIN users AS tutor ON tutor.id = groups.tutor_id
WHERE groups.id = @id;

-- name: ListNotificationGroups :many
SELECT groups.id, groups.tutor_id, groups.name, EXISTS (
    SELECT 1 FROM group_members
    JOIN relationships ON relationships.id = group_members.relationship_id
    WHERE group_members.group_id = groups.id AND relationships.student_id = sqlc.arg(student_id)::uuid
) AS member
FROM groups
WHERE groups.id = ANY (sqlc.arg(ids)::uuid[]);

-- name: LockSeriesForHandOver :many
SELECT id, weekdays, interval_weeks, cycle_origin, local_start, duration_minutes, timezone, first_date, end_date, count, title, description, materialised_until, ended_at
FROM lesson_series AS series
WHERE series.tutor_id = @tutor_id AND series.relationship_id = sqlc.arg(source_id)::uuid
    AND (
        (series.ended_at IS NULL AND series.count IS NULL AND (series.end_date IS NULL OR (series.end_date > series.materialised_until
            AND series.end_date >= (sqlc.arg(at_time)::timestamptz AT TIME ZONE series.timezone)::date)))
        OR EXISTS (
            SELECT 1 FROM lessons AS lesson
            WHERE lesson.series_id = series.id AND lesson.relationship_id = sqlc.arg(source_id)::uuid
                AND lesson.status = 'scheduled' AND lesson.starts_at > sqlc.arg(at_time)::timestamptz
        )
    )
ORDER BY series.id
FOR UPDATE;

-- name: LockLessonsForHandOver :many
SELECT id, series_id, occurrence_date, relationship_id, status, starts_at
FROM lessons
WHERE tutor_id = @tutor_id AND (
    series_id = ANY(sqlc.arg(series_ids)::uuid[]) OR relationship_id = sqlc.arg(source_id)::uuid
)
ORDER BY id
FOR UPDATE;

-- name: HandOverLessons :execrows
UPDATE lessons SET relationship_id = sqlc.arg(target_id)::uuid, version = version + 1, updated_at = sqlc.arg(at_time)::timestamptz
WHERE tutor_id = @tutor_id AND relationship_id = sqlc.arg(source_id)::uuid
    AND id = ANY(sqlc.arg(ids)::uuid[]) AND status = 'scheduled' AND starts_at > sqlc.arg(at_time)::timestamptz;

-- name: EraseLeftBehindNotes :exec
UPDATE lessons SET private_note = ''
FROM (
    SELECT locked.id FROM lessons AS locked
    WHERE locked.tutor_id = @tutor_id AND locked.relationship_id = sqlc.arg(source_id)::uuid
        AND locked.private_note <> ''
    ORDER BY locked.id
    FOR UPDATE
) AS erased
WHERE lessons.id = erased.id;

-- name: ErasePurgedStudentNotes :exec
UPDATE lessons SET private_note = ''
FROM (
    SELECT locked.id FROM lessons AS locked
    JOIN relationships AS card ON card.id = locked.relationship_id AND card.tutor_id = locked.tutor_id
    WHERE card.student_id = sqlc.arg(student_id)::uuid AND locked.private_note <> ''
    ORDER BY locked.id
    FOR UPDATE OF locked
) AS erased
WHERE lessons.id = erased.id;
