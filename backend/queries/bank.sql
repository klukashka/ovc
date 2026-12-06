-- name: ListBankNodes :many
SELECT id, kind, parent_id, exam_id, name_ru, name_en, position, retired_at FROM bank_nodes ORDER BY position, id;

-- name: ListBankNodesByID :many
SELECT id, kind, parent_id, exam_id, name_ru, name_en, position, retired_at FROM bank_nodes
WHERE id = ANY (sqlc.arg(ids)::uuid[])
ORDER BY id;

-- name: CreateBankNode :exec
INSERT INTO bank_nodes (id, kind, parent_id, exam_id, slug, name_ru, name_en, position, retired_at, updated_at)
VALUES (
    @id, @kind, sqlc.narg(parent_id)::uuid, sqlc.narg(exam_id)::uuid, @slug, @name_ru, @name_en, @position, sqlc.narg(retired_at)::timestamptz,
    @now
);

-- name: CountBankTasksOfTutor :one
SELECT count(id) FILTER (WHERE deleted_at IS NULL) AS live, count(id) AS total FROM bank_tasks WHERE tutor_id = @tutor_id;

-- name: BankTaskBlockBytesOfTutor :one
SELECT COALESCE(sum(blocks_bytes), 0)::bigint AS used FROM bank_tasks
WHERE tutor_id = @tutor_id AND deleted_at IS NULL AND id <> sqlc.arg(excluded_id)::uuid;

-- name: GetBankTaskByCreateKey :one
SELECT id, deleted_at FROM bank_tasks WHERE tutor_id = @tutor_id AND create_key = sqlc.arg(create_key)::text;

-- name: CreateBankTask :exec
INSERT INTO bank_tasks (
    id, tutor_id, folder_id, title, normalised_title, subject_id, section_id, topic_id, exam_id, part, line, blocks, schema_version, version,
    last_save_id, create_key, question_count, max_points, ready, blocks_bytes, created_at, updated_at
)
VALUES (
    @id, @tutor_id, sqlc.narg(folder_id)::uuid, @title, sqlc.arg(normalised_title)::text, @subject_id, @section_id, @topic_id,
    sqlc.narg(exam_id)::uuid, sqlc.narg(part)::integer, sqlc.narg(line)::integer, @blocks, @schema_version, 1, NULL, sqlc.narg(create_key)::text,
    @question_count, @max_points, @ready, @blocks_bytes, @now, @now
);

-- name: GetLiveBankTask :one
SELECT id, folder_id, title, normalised_title, subject_id, section_id, topic_id, exam_id, part, line, blocks, version, last_save_id,
    question_count, max_points, ready, blocks_bytes, created_at, updated_at
FROM bank_tasks
WHERE id = @id AND tutor_id = @tutor_id AND deleted_at IS NULL;

-- name: LockBankTaskState :one
SELECT id, folder_id, subject_id, section_id, topic_id, exam_id, part, line, version, last_save_id, deleted_at FROM bank_tasks
WHERE id = @id AND tutor_id = @tutor_id
FOR UPDATE;

-- name: GetBankTaskLastSave :one
SELECT last_save_id FROM bank_tasks WHERE id = @id AND tutor_id = @tutor_id AND deleted_at IS NULL;

-- name: SaveBankTask :execrows
UPDATE bank_tasks
SET folder_id = sqlc.narg(folder_id)::uuid, title = @title, normalised_title = sqlc.arg(normalised_title)::text, subject_id = @subject_id, section_id = @section_id,
    topic_id = @topic_id, exam_id = sqlc.narg(exam_id)::uuid, part = sqlc.narg(part)::integer, line = sqlc.narg(line)::integer,
    blocks = @blocks, version = version + 1, last_save_id = sqlc.arg(save_id)::uuid, question_count = @question_count,
    max_points = @max_points, ready = @ready, blocks_bytes = @blocks_bytes, updated_at = @now
WHERE id = @id AND tutor_id = @tutor_id AND deleted_at IS NULL;

-- name: MoveBankTask :execrows
UPDATE bank_tasks SET folder_id = sqlc.narg(folder_id)::uuid, version = version + 1, updated_at = @now
WHERE id = @id AND tutor_id = @tutor_id AND deleted_at IS NULL;

-- name: SoftDeleteBankTask :execrows
UPDATE bank_tasks
SET deleted_at = sqlc.arg(now)::timestamptz, folder_id = NULL, blocks = '[]'::jsonb, blocks_bytes = 0, updated_at = sqlc.arg(now)::timestamptz
WHERE id = @id AND tutor_id = @tutor_id AND deleted_at IS NULL;

-- name: ListBankTaskReferences :many
SELECT attachment_id FROM attachment_references WHERE ref_kind = 'bank_task' AND ref_id = sqlc.arg(bank_task_id)::uuid ORDER BY attachment_id;

-- name: AddBankTaskReferences :exec
INSERT INTO attachment_references (attachment_id, ref_kind, ref_id, question_id, created_at)
SELECT attachment_id, 'bank_task', sqlc.arg(bank_task_id)::uuid, NULL, sqlc.arg(now)::timestamptz
FROM unnest(sqlc.arg(attachment_ids)::uuid[]) AS attachment_id;

-- name: RemoveBankTaskReferences :many
DELETE FROM attachment_references
WHERE ref_kind = 'bank_task' AND ref_id = sqlc.arg(bank_task_id)::uuid AND attachment_id = ANY (sqlc.arg(attachment_ids)::uuid[])
RETURNING attachment_id;

-- name: RemoveAllBankTaskReferences :many
DELETE FROM attachment_references WHERE ref_kind = 'bank_task' AND ref_id = sqlc.arg(bank_task_id)::uuid RETURNING attachment_id;

-- name: VisibleBankTaskReferences :many
SELECT bank_tasks.id, attachments.width
FROM attachment_references
JOIN bank_tasks
    ON bank_tasks.id = attachment_references.ref_id AND bank_tasks.tutor_id = sqlc.arg(viewer)::uuid AND bank_tasks.deleted_at IS NULL
JOIN attachments ON attachments.id = attachment_references.attachment_id AND attachments.state = 'bound'
WHERE attachment_references.attachment_id = @attachment_id AND attachment_references.ref_kind = 'bank_task'
ORDER BY bank_tasks.id;

-- name: GetServableBankTaskFile :one
SELECT attachments.storage_key, attachments.media_type::text AS media_type, attachments.size_bytes::bigint AS size_bytes,
    attachments.filename, attachments.width, attachments.context
FROM attachments
JOIN attachment_references
    ON attachment_references.attachment_id = attachments.id AND attachment_references.ref_kind = 'bank_task'
        AND attachment_references.ref_id = sqlc.arg(bank_task_id)::uuid
JOIN bank_tasks ON bank_tasks.id = attachment_references.ref_id AND bank_tasks.deleted_at IS NULL
WHERE attachments.id = @id AND attachments.state = 'bound';

-- name: ListTutorBankTaskReferencesBatch :many
SELECT attachment_references.attachment_id
FROM attachment_references
JOIN bank_tasks ON bank_tasks.id = attachment_references.ref_id
WHERE attachment_references.ref_kind = 'bank_task' AND bank_tasks.tutor_id = @tutor_id
ORDER BY attachment_references.attachment_id
LIMIT sqlc.arg(batch_size);

-- name: RemoveTutorBankTaskReferences :many
DELETE FROM attachment_references
USING bank_tasks
WHERE attachment_references.ref_kind = 'bank_task' AND attachment_references.ref_id = bank_tasks.id AND bank_tasks.tutor_id = @tutor_id
    AND attachment_references.attachment_id = ANY (sqlc.arg(attachment_ids)::uuid[])
RETURNING attachment_references.attachment_id;

-- name: DeleteTutorBankTasksBatch :execrows
DELETE FROM bank_tasks
WHERE id IN (SELECT candidate.id FROM bank_tasks AS candidate WHERE candidate.tutor_id = @tutor_id ORDER BY candidate.id LIMIT sqlc.arg(batch_size));

-- name: ListExportableBankTaskIDs :many
SELECT id FROM bank_tasks
WHERE tutor_id = @tutor_id AND deleted_at IS NULL AND id > sqlc.arg(after)::uuid
ORDER BY id
LIMIT sqlc.arg(batch_size);

-- name: SetLocalCustomPlans :exec
SELECT set_config('plan_cache_mode', 'force_custom_plan', true);

-- name: CountBankQueryNodes :one
SELECT numnode(websearch_to_tsquery('russian'::regconfig, sqlc.arg(q)::text) || websearch_to_tsquery('simple'::regconfig, sqlc.arg(q)::text))::integer
    AS nodes;

-- name: SearchSharedTasks :many
SELECT id, source_name, subject_id, section_id, topic_id, exam_id, part, line, blocks, source_order
FROM shared_tasks
WHERE state = 'listed'
    AND (sqlc.narg(subject_id)::uuid IS NULL OR subject_id = sqlc.narg(subject_id)::uuid)
    AND (sqlc.narg(exam_id)::uuid IS NULL OR exam_id = sqlc.narg(exam_id)::uuid)
    AND (sqlc.narg(section_id)::uuid IS NULL OR section_id = sqlc.narg(section_id)::uuid)
    AND (sqlc.narg(topic_id)::uuid IS NULL OR topic_id = sqlc.narg(topic_id)::uuid)
    AND (sqlc.narg(part)::integer IS NULL OR part = sqlc.narg(part)::integer)
    AND (sqlc.narg(line)::integer IS NULL OR line = sqlc.narg(line)::integer)
    AND (sqlc.narg(block_type)::text IS NULL OR blocks @> jsonb_build_array(jsonb_build_object('type', sqlc.narg(block_type)::text)))
    AND (
        sqlc.narg(q)::text IS NULL
        OR search @@ (websearch_to_tsquery('russian'::regconfig, sqlc.narg(q)::text) || websearch_to_tsquery('simple'::regconfig, sqlc.narg(q)::text))
    )
    AND (sqlc.narg(after_order)::bigint IS NULL OR (source_order, id) > (sqlc.narg(after_order)::bigint, sqlc.narg(after_id)::uuid))
ORDER BY source_order, id
LIMIT sqlc.arg(row_limit);

-- name: CountSharedTasks :one
SELECT count(id) AS total
FROM shared_tasks
WHERE state = 'listed'
    AND (sqlc.narg(subject_id)::uuid IS NULL OR subject_id = sqlc.narg(subject_id)::uuid)
    AND (sqlc.narg(exam_id)::uuid IS NULL OR exam_id = sqlc.narg(exam_id)::uuid)
    AND (sqlc.narg(section_id)::uuid IS NULL OR section_id = sqlc.narg(section_id)::uuid)
    AND (sqlc.narg(topic_id)::uuid IS NULL OR topic_id = sqlc.narg(topic_id)::uuid)
    AND (sqlc.narg(part)::integer IS NULL OR part = sqlc.narg(part)::integer)
    AND (sqlc.narg(line)::integer IS NULL OR line = sqlc.narg(line)::integer)
    AND (sqlc.narg(block_type)::text IS NULL OR blocks @> jsonb_build_array(jsonb_build_object('type', sqlc.narg(block_type)::text)))
    AND (
        sqlc.narg(q)::text IS NULL
        OR search @@ (websearch_to_tsquery('russian'::regconfig, sqlc.narg(q)::text) || websearch_to_tsquery('simple'::regconfig, sqlc.narg(q)::text))
    );

-- name: SearchOwnBankTasks :many
SELECT id, folder_id, title, normalised_title, subject_id, section_id, topic_id, exam_id, part, line, blocks, version, question_count, max_points,
    ready, created_at, updated_at
FROM bank_tasks
WHERE tutor_id = @tutor_id AND deleted_at IS NULL
    AND (sqlc.narg(folder_id)::uuid IS NULL OR folder_id = sqlc.narg(folder_id)::uuid)
    AND (sqlc.narg(subject_id)::uuid IS NULL OR subject_id = sqlc.narg(subject_id)::uuid)
    AND (sqlc.narg(exam_id)::uuid IS NULL OR exam_id = sqlc.narg(exam_id)::uuid)
    AND (sqlc.narg(section_id)::uuid IS NULL OR section_id = sqlc.narg(section_id)::uuid)
    AND (sqlc.narg(topic_id)::uuid IS NULL OR topic_id = sqlc.narg(topic_id)::uuid)
    AND (sqlc.narg(part)::integer IS NULL OR part = sqlc.narg(part)::integer)
    AND (sqlc.narg(line)::integer IS NULL OR line = sqlc.narg(line)::integer)
    AND (sqlc.narg(block_type)::text IS NULL OR blocks @> jsonb_build_array(jsonb_build_object('type', sqlc.narg(block_type)::text)))
    AND (
        sqlc.narg(q)::text IS NULL
        OR search @@ (websearch_to_tsquery('russian'::regconfig, sqlc.narg(q)::text) || websearch_to_tsquery('simple'::regconfig, sqlc.narg(q)::text))
    )
    AND (sqlc.narg(after_title)::text IS NULL OR (normalised_title, id) > (sqlc.narg(after_title)::text, sqlc.narg(after_id)::uuid))
ORDER BY normalised_title, id
LIMIT sqlc.arg(row_limit);

-- name: CountOwnBankTasks :one
SELECT count(id) AS total
FROM bank_tasks
WHERE tutor_id = @tutor_id AND deleted_at IS NULL
    AND (sqlc.narg(folder_id)::uuid IS NULL OR folder_id = sqlc.narg(folder_id)::uuid)
    AND (sqlc.narg(subject_id)::uuid IS NULL OR subject_id = sqlc.narg(subject_id)::uuid)
    AND (sqlc.narg(exam_id)::uuid IS NULL OR exam_id = sqlc.narg(exam_id)::uuid)
    AND (sqlc.narg(section_id)::uuid IS NULL OR section_id = sqlc.narg(section_id)::uuid)
    AND (sqlc.narg(topic_id)::uuid IS NULL OR topic_id = sqlc.narg(topic_id)::uuid)
    AND (sqlc.narg(part)::integer IS NULL OR part = sqlc.narg(part)::integer)
    AND (sqlc.narg(line)::integer IS NULL OR line = sqlc.narg(line)::integer)
    AND (sqlc.narg(block_type)::text IS NULL OR blocks @> jsonb_build_array(jsonb_build_object('type', sqlc.narg(block_type)::text)))
    AND (
        sqlc.narg(q)::text IS NULL
        OR search @@ (websearch_to_tsquery('russian'::regconfig, sqlc.narg(q)::text) || websearch_to_tsquery('simple'::regconfig, sqlc.narg(q)::text))
    );

-- name: GetListedSharedTask :one
SELECT id, source_name, subject_id, section_id, topic_id, exam_id, part, line, blocks FROM shared_tasks WHERE id = @id AND state = 'listed';

-- name: ListBankExamStructureLines :many
WITH shared_counts AS (
    SELECT shared.line, count(shared.id) AS listed FROM shared_tasks AS shared
    WHERE shared.state = 'listed' AND shared.exam_id = sqlc.arg(exam_id)::uuid AND shared.subject_id = sqlc.arg(subject_id)::uuid
        AND shared.line IS NOT NULL
    GROUP BY shared.line
), own_counts AS (
    SELECT own.line, count(own.id) AS owned FROM bank_tasks AS own
    WHERE own.tutor_id = sqlc.arg(tutor_id)::uuid AND own.deleted_at IS NULL AND own.exam_id = sqlc.arg(exam_id)::uuid
        AND own.subject_id = sqlc.arg(subject_id)::uuid AND own.line IS NOT NULL
    GROUP BY own.line
)
SELECT structure.line, structure.part, structure.count, structure.topic_ids,
    (COALESCE(shared_counts.listed, 0) + COALESCE(own_counts.owned, 0))::integer AS available
FROM bank_exam_structures AS structure
LEFT JOIN shared_counts ON shared_counts.line = structure.line
LEFT JOIN own_counts ON own_counts.line = structure.line
WHERE structure.exam_id = sqlc.arg(exam_id)::uuid AND structure.subject_id = sqlc.arg(subject_id)::uuid
ORDER BY structure.line;

-- name: VisibleSharedTaskReferences :many
SELECT shared_tasks.id, attachments.width
FROM attachment_references
JOIN shared_tasks ON shared_tasks.id = attachment_references.ref_id AND shared_tasks.state = 'listed'
JOIN attachments ON attachments.id = attachment_references.attachment_id AND attachments.state = 'bound'
JOIN users
    ON users.id = sqlc.arg(viewer)::uuid AND users.role = 'tutor' AND users.state = 'active' AND users.email_verified_at IS NOT NULL
WHERE attachment_references.attachment_id = @attachment_id AND attachment_references.ref_kind = 'shared_task'
ORDER BY shared_tasks.id;

-- name: GetServableSharedTaskFile :one
SELECT attachments.storage_key, attachments.media_type::text AS media_type, attachments.size_bytes::bigint AS size_bytes,
    attachments.filename, attachments.width, attachments.context
FROM attachments
JOIN attachment_references
    ON attachment_references.attachment_id = attachments.id AND attachment_references.ref_kind = 'shared_task'
        AND attachment_references.ref_id = sqlc.arg(shared_task_id)::uuid
JOIN shared_tasks ON shared_tasks.id = attachment_references.ref_id AND shared_tasks.state = 'listed'
WHERE attachments.id = @id AND attachments.state = 'bound';

-- name: CreateSharedTask :exec
INSERT INTO shared_tasks (
    id, source_key, source_name, subject_id, section_id, topic_id, exam_id, part, line, blocks, schema_version, source_order, state, taken_down_kind,
    published_at, taken_down_at, updated_at
)
VALUES (
    @id, @source_key, @source_name, @subject_id, @section_id, @topic_id, sqlc.narg(exam_id)::uuid, sqlc.narg(part)::integer,
    sqlc.narg(line)::integer, @blocks, 1, @source_order, @state, sqlc.narg(taken_down_kind), sqlc.narg(published_at)::timestamptz,
    sqlc.narg(taken_down_at)::timestamptz, @now
);

-- name: SetSharedTaskState :execrows
UPDATE shared_tasks
SET state = @state, taken_down_kind = sqlc.narg(taken_down_kind), published_at = sqlc.narg(published_at)::timestamptz,
    taken_down_at = sqlc.narg(taken_down_at)::timestamptz, updated_at = @now
WHERE id = @id;

-- name: CreateBoundBankImportPicture :exec
INSERT INTO attachments (id, uploader_id, context, storage_key, filename, media_type, size_bytes, sha256, state, width, height, created_at, updated_at)
VALUES (
    @id, NULL, 'bank_import', @storage_key, @filename, sqlc.arg(media_type)::text, sqlc.arg(size_bytes)::bigint, sqlc.arg(sha256)::bytea, 'bound',
    sqlc.arg(width)::integer, sqlc.arg(height)::integer, @now, @now
);

-- name: AddSharedTaskReference :exec
INSERT INTO attachment_references (attachment_id, ref_kind, ref_id, question_id, created_at)
VALUES (@attachment_id, 'shared_task', sqlc.arg(shared_task_id)::uuid, NULL, @now);
