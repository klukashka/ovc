-- name: ListBankNodes :many
SELECT id, kind, parent_id, exam_id, name_ru, name_en, position, retired_at FROM bank_nodes ORDER BY position, id;

-- name: ListSharedBankFilters :many
SELECT DISTINCT task.subject_id, task.exam_id, task.part, task.line
FROM shared_tasks AS task
JOIN bank_nodes AS subject ON subject.id = task.subject_id AND subject.retired_at IS NULL
JOIN bank_nodes AS exam ON exam.id = task.exam_id AND exam.retired_at IS NULL
JOIN bank_nodes AS section ON section.id = task.section_id AND section.retired_at IS NULL
JOIN bank_nodes AS topic ON topic.id = task.topic_id AND topic.retired_at IS NULL
WHERE task.state = 'listed'
ORDER BY task.subject_id, task.exam_id, task.part, task.line;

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
SELECT id, folder_id, subject_id, section_id, topic_id, exam_id, part, line, version, last_save_id, deleted_at, bookmark_source FROM bank_tasks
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
SELECT id, source_name, subject_id, section_id, topic_id, exam_id, part, line, blocks, source_order, collection_priority::integer AS collection_priority
FROM shared_tasks
CROSS JOIN LATERAL (
    SELECT CASE
        WHEN source_key LIKE 'fipi-demo-%' OR source_key LIKE 'fipi-bank-%' THEN 'fipi'
        WHEN source_key LIKE 'ovc-model-%' THEN 'ovc'
        ELSE 'pending'
    END AS origin_kind
) AS provenance
CROSS JOIN LATERAL (
    SELECT CASE
        WHEN sqlc.narg(first_collection)::text IS NULL OR origin_kind = sqlc.narg(first_collection)::text THEN 0
        WHEN origin_kind = 'pending' THEN 2
        ELSE 1
    END::integer AS collection_priority
) AS ordering_group
WHERE state = 'listed'
    AND (sqlc.narg(collection)::text IS NULL OR origin_kind = sqlc.narg(collection)::text)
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
    AND (sqlc.narg(after_order)::bigint IS NULL OR (collection_priority, source_order, id) > (sqlc.narg(after_priority)::integer, sqlc.narg(after_order)::bigint, sqlc.narg(after_id)::uuid))
ORDER BY collection_priority, source_order, id
LIMIT sqlc.arg(row_limit);

-- name: CountSharedTasks :one
SELECT count(id) AS total
FROM shared_tasks
CROSS JOIN LATERAL (
    SELECT CASE
        WHEN source_key LIKE 'fipi-demo-%' OR source_key LIKE 'fipi-bank-%' THEN 'fipi'
        WHEN source_key LIKE 'ovc-model-%' THEN 'ovc'
        ELSE 'pending'
    END AS origin_kind
) AS provenance
WHERE state = 'listed'
    AND (sqlc.narg(collection)::text IS NULL OR origin_kind = sqlc.narg(collection)::text)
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
    AND attachments.context = 'bank_import'
    AND (
        (attachments.media_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/gif')
         AND shared_tasks.blocks @> jsonb_build_array(jsonb_build_object('image_ids', jsonb_build_array(attachments.id::text))))
        OR (attachments.width IS NULL
            AND shared_tasks.blocks @> jsonb_build_array(jsonb_build_object('resource_ids', jsonb_build_array(attachments.id::text))))
    )
ORDER BY shared_tasks.id;

-- name: GetServableSharedTaskFile :one
SELECT attachments.storage_key, attachments.media_type::text AS media_type, attachments.size_bytes::bigint AS size_bytes,
    attachments.filename, attachments.width, attachments.context
FROM attachments
JOIN attachment_references
    ON attachment_references.attachment_id = attachments.id AND attachment_references.ref_kind = 'shared_task'
        AND attachment_references.ref_id = sqlc.arg(shared_task_id)::uuid
JOIN shared_tasks ON shared_tasks.id = attachment_references.ref_id AND shared_tasks.state = 'listed'
WHERE attachments.id = @id AND attachments.state = 'bound'
    AND attachments.context = 'bank_import'
    AND (
        (attachments.media_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/gif')
         AND shared_tasks.blocks @> jsonb_build_array(jsonb_build_object('image_ids', jsonb_build_array(attachments.id::text))))
        OR (attachments.width IS NULL
            AND shared_tasks.blocks @> jsonb_build_array(jsonb_build_object('resource_ids', jsonb_build_array(attachments.id::text))))
    );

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

-- name: ListBankItemLinks :many
SELECT block_id, shared_task_id, removed_at FROM bank_source_links
WHERE item_kind = @item_kind AND item_id = @item_id
ORDER BY block_id;

-- name: MarkBankLinksRemoved :execrows
UPDATE bank_source_links SET removed_at = sqlc.arg(now)::timestamptz
WHERE item_kind = @item_kind AND item_id = @item_id AND removed_at IS NULL AND block_id <> ALL (sqlc.arg(kept_block_ids)::uuid[]);

-- name: RestoreBankLinks :execrows
UPDATE bank_source_links SET removed_at = NULL
WHERE item_kind = @item_kind AND item_id = @item_id AND removed_at >= sqlc.arg(window_start)::timestamptz
    AND block_id = ANY (sqlc.arg(kept_block_ids)::uuid[]);

-- name: CreateBankLinks :exec
INSERT INTO bank_source_links (item_kind, item_id, block_id, tutor_id, shared_task_id, removed_at, created_at)
SELECT sqlc.arg(item_kind)::text, sqlc.arg(item_id)::uuid, link.block_id, sqlc.arg(tutor_id)::uuid, link.shared_task_id, NULL,
    sqlc.arg(now)::timestamptz
FROM (SELECT unnest(sqlc.arg(block_ids)::uuid[]) AS block_id, unnest(sqlc.arg(shared_task_ids)::uuid[]) AS shared_task_id) AS link;

-- name: CreateBankCopyKeys :exec
INSERT INTO bank_copy_keys (item_kind, item_id, block_id, key, fingerprint)
SELECT sqlc.arg(item_kind)::text, sqlc.arg(item_id)::uuid, copied.block_id, copied.key, copied.fingerprint
FROM (
    SELECT unnest(sqlc.arg(block_ids)::uuid[]) AS block_id, unnest(sqlc.arg(keys)::jsonb[]) AS key,
        unnest(sqlc.arg(fingerprints)::bytea[]) AS fingerprint
) AS copied;

-- name: CopyBankLinksWithinItem :execrows
INSERT INTO bank_source_links (item_kind, item_id, block_id, tutor_id, shared_task_id, removed_at, created_at)
SELECT source.item_kind, source.item_id, pair.block_id, source.tutor_id, source.shared_task_id, NULL, sqlc.arg(now)::timestamptz
FROM (SELECT unnest(sqlc.arg(block_ids)::uuid[]) AS block_id, unnest(sqlc.arg(from_block_ids)::uuid[]) AS from_block_id) AS pair
JOIN bank_source_links AS source
    ON source.item_kind = sqlc.arg(item_kind)::text AND source.item_id = sqlc.arg(item_id)::uuid AND source.block_id = pair.from_block_id;

-- name: ListBankCopyKeysOfBlocks :many
SELECT block_id, key FROM bank_copy_keys
WHERE item_kind = @item_kind AND item_id = @item_id AND block_id = ANY (sqlc.arg(block_ids)::uuid[])
ORDER BY block_id;

-- name: DuplicateBankLinks :exec
INSERT INTO bank_source_links (item_kind, item_id, block_id, tutor_id, shared_task_id, removed_at, created_at)
SELECT sqlc.arg(target_kind)::text, sqlc.arg(target_id)::uuid, block_id, tutor_id, shared_task_id, removed_at, sqlc.arg(now)::timestamptz
FROM bank_source_links
WHERE item_kind = sqlc.arg(source_kind)::text AND item_id = sqlc.arg(source_id)::uuid;

-- name: DuplicateBankCopyKeys :exec
INSERT INTO bank_copy_keys (item_kind, item_id, block_id, key, fingerprint)
SELECT sqlc.arg(target_kind)::text, sqlc.arg(target_id)::uuid, block_id, key, fingerprint
FROM bank_copy_keys
WHERE item_kind = sqlc.arg(source_kind)::text AND item_id = sqlc.arg(source_id)::uuid;

-- name: ListBankItemCopyKeys :many
SELECT link.block_id, link.shared_task_id, copied.key, copied.fingerprint
FROM bank_source_links AS link
JOIN bank_copy_keys AS copied ON copied.item_kind = link.item_kind AND copied.item_id = link.item_id AND copied.block_id = link.block_id
WHERE link.item_kind = @item_kind AND link.item_id = @item_id AND link.removed_at IS NULL
ORDER BY link.block_id;

-- name: ListBankLinkSources :many
SELECT link.block_id, shared.source_name, shared.topic_id, shared.state
FROM bank_source_links AS link
JOIN shared_tasks AS shared ON shared.id = link.shared_task_id
WHERE link.item_kind = @item_kind AND link.item_id = @item_id AND link.removed_at IS NULL
ORDER BY link.block_id;

-- name: ListBankLinkSourcesOfItems :many
SELECT link.item_id, link.block_id, shared.source_name
FROM bank_source_links AS link
JOIN shared_tasks AS shared ON shared.id = link.shared_task_id
WHERE link.item_kind = @item_kind AND link.item_id = ANY (sqlc.arg(item_ids)::uuid[]) AND link.removed_at IS NULL
ORDER BY link.item_id, link.block_id;

-- name: LockSharedTaskStates :many
SELECT id, state, taken_down_kind FROM shared_tasks WHERE id = ANY (sqlc.arg(ids)::uuid[]) ORDER BY id FOR SHARE;

-- name: LockSharedTasksForCopy :many
SELECT id, source_name, subject_id, section_id, topic_id, exam_id, part, line, blocks, state
FROM shared_tasks
WHERE id = ANY (sqlc.arg(ids)::uuid[])
ORDER BY id
FOR SHARE;

-- name: DeleteExpiredBankLinks :execrows
DELETE FROM bank_source_links
WHERE (item_kind, item_id, block_id) IN (
    SELECT expired.item_kind, expired.item_id, expired.block_id FROM bank_source_links AS expired
    WHERE expired.removed_at < sqlc.arg(removed_before)::timestamptz
    ORDER BY expired.removed_at
    LIMIT sqlc.arg(batch_size)
) AND removed_at < sqlc.arg(removed_before)::timestamptz;

-- name: DeleteTutorBankLinksBatch :execrows
DELETE FROM bank_source_links
WHERE (item_kind, item_id, block_id) IN (
    SELECT candidate.item_kind, candidate.item_id, candidate.block_id FROM bank_source_links AS candidate
    WHERE candidate.tutor_id = @tutor_id
    LIMIT sqlc.arg(batch_size)
) AND tutor_id = @tutor_id;

-- name: ListBankBasketEntries :many
SELECT id, position, shared_task_id, bank_task_id FROM bank_basket_entries WHERE tutor_id = @tutor_id ORDER BY position;

-- name: DeleteDroppedBankBasketEntries :many
DELETE FROM bank_basket_entries AS entry
WHERE entry.tutor_id = @tutor_id AND (
    EXISTS (SELECT 1 FROM shared_tasks AS shared WHERE shared.id = entry.shared_task_id AND shared.state <> 'listed')
    OR EXISTS (SELECT 1 FROM bank_tasks AS own WHERE own.id = entry.bank_task_id AND own.deleted_at IS NOT NULL)
)
RETURNING entry.id;

-- name: GetBankBasketEntryOfTask :one
SELECT id, position, shared_task_id, bank_task_id FROM bank_basket_entries
WHERE tutor_id = @tutor_id AND (shared_task_id = sqlc.narg(shared_task_id)::uuid OR bank_task_id = sqlc.narg(bank_task_id)::uuid);

-- name: CountBankBasketEntries :one
SELECT count(id) AS entries, COALESCE(max(position), 0)::integer AS last_position FROM bank_basket_entries WHERE tutor_id = @tutor_id;

-- name: CreateBankBasketEntry :exec
INSERT INTO bank_basket_entries (id, tutor_id, position, shared_task_id, bank_task_id, created_at)
VALUES (@id, @tutor_id, @position, sqlc.narg(shared_task_id)::uuid, sqlc.narg(bank_task_id)::uuid, @now);

-- name: DeleteBankBasketEntry :execrows
DELETE FROM bank_basket_entries WHERE tutor_id = @tutor_id AND id = @id;

-- name: ClearBankBasket :execrows
DELETE FROM bank_basket_entries WHERE tutor_id = @tutor_id;

-- name: ReorderBankBasket :execrows
UPDATE bank_basket_entries AS entry
SET position = ordered.position
FROM (SELECT unnest(sqlc.arg(ids)::uuid[]) AS id, unnest(sqlc.arg(positions)::integer[]) AS position) AS ordered
WHERE entry.tutor_id = @tutor_id AND entry.id = ordered.id;

-- name: ListLiveBankTasksByID :many
SELECT id, folder_id, title, normalised_title, subject_id, section_id, topic_id, exam_id, part, line, blocks, version, question_count, max_points,
    ready, created_at, updated_at
FROM bank_tasks
WHERE tutor_id = @tutor_id AND deleted_at IS NULL AND id = ANY (sqlc.arg(ids)::uuid[]);

-- name: ListListedSharedTasksByID :many
SELECT id, source_name, subject_id, section_id, topic_id, exam_id, part, line, blocks FROM shared_tasks
WHERE id = ANY (sqlc.arg(ids)::uuid[]) AND state = 'listed';

-- name: ListBankDrawCandidatesOfTopic :many
SELECT candidate.bank, candidate.id
FROM (
    (
        SELECT 'shared'::text AS bank, shared.id FROM shared_tasks AS shared
        WHERE shared.state = 'listed' AND shared.topic_id = sqlc.arg(topic_id)::uuid
        ORDER BY shared.id
        LIMIT sqlc.arg(row_limit)
    )
    UNION ALL
    (
        SELECT 'own'::text AS bank, own.id FROM bank_tasks AS own
        WHERE own.tutor_id = sqlc.arg(tutor_id)::uuid AND own.deleted_at IS NULL AND own.topic_id = sqlc.arg(topic_id)::uuid
        ORDER BY own.id
        LIMIT sqlc.arg(row_limit)
    )
) AS candidate
ORDER BY candidate.id
LIMIT sqlc.arg(row_limit);

-- name: ListBankDrawCandidatesOfLine :many
SELECT candidate.bank, candidate.id
FROM (
    (
        SELECT 'shared'::text AS bank, shared.id FROM shared_tasks AS shared
        WHERE shared.state = 'listed' AND shared.exam_id = sqlc.arg(exam_id)::uuid AND shared.subject_id = sqlc.arg(subject_id)::uuid
            AND shared.line = sqlc.arg(line)::integer
        ORDER BY shared.id
        LIMIT sqlc.arg(row_limit)
    )
    UNION ALL
    (
        SELECT 'own'::text AS bank, own.id FROM bank_tasks AS own
        WHERE own.tutor_id = sqlc.arg(tutor_id)::uuid AND own.deleted_at IS NULL AND own.exam_id = sqlc.arg(exam_id)::uuid
            AND own.subject_id = sqlc.arg(subject_id)::uuid AND own.line = sqlc.arg(line)::integer
        ORDER BY own.id
        LIMIT sqlc.arg(row_limit)
    )
) AS candidate
ORDER BY candidate.id
LIMIT sqlc.arg(row_limit);

-- name: ListBankExamStructureDraws :many
SELECT line, count FROM bank_exam_structures
WHERE exam_id = sqlc.arg(exam_id)::uuid AND subject_id = sqlc.arg(subject_id)::uuid
ORDER BY line;

-- name: DeleteTutorBankBasketBatch :execrows
DELETE FROM bank_basket_entries
WHERE id IN (
    SELECT candidate.id FROM bank_basket_entries AS candidate WHERE candidate.tutor_id = @tutor_id ORDER BY candidate.position LIMIT sqlc.arg(batch_size)
) AND tutor_id = @tutor_id;

-- name: ListExportableBankBasket :many
SELECT entry.position, entry.shared_task_id, entry.bank_task_id, shared.source_name AS shared_source_name, own.title AS own_title
FROM bank_basket_entries AS entry
LEFT JOIN shared_tasks AS shared ON shared.id = entry.shared_task_id AND shared.state = 'listed'
LEFT JOIN bank_tasks AS own ON own.id = entry.bank_task_id AND own.tutor_id = entry.tutor_id AND own.deleted_at IS NULL
WHERE entry.tutor_id = @tutor_id AND (shared.id IS NOT NULL OR own.id IS NOT NULL)
ORDER BY entry.position;

-- name: ListBankBookmarks :many
SELECT id, version, bookmark_source FROM bank_tasks
WHERE tutor_id = @tutor_id AND bookmark_source = ANY (sqlc.arg(ids)::uuid[]) AND deleted_at IS NULL;

-- name: MarkBankBookmark :execrows
UPDATE bank_tasks SET bookmark_source = sqlc.narg(bookmark_source)::uuid
WHERE tutor_id = @tutor_id AND id = @id AND deleted_at IS NULL AND bookmark_source IS NULL;
