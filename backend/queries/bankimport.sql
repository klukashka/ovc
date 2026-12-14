-- name: CreateBankImportRun :exec
INSERT INTO bank_import_runs (
    id, operator, started_at, lines_done, imported, updated, unchanged, skipped, skipped_by_reason, pictures_staged, file_digest
)
VALUES (@id, @operator, @now, 0, 0, 0, 0, 0, '{}'::jsonb, 0, sqlc.arg(file_digest)::bytea);

-- name: LockBankImportRun :one
SELECT id, lines_done, imported, updated, unchanged, skipped, skipped_by_reason, pictures_staged, finished_at, file_digest
FROM bank_import_runs WHERE id = @id FOR UPDATE;

-- name: SaveBankImportRunProgress :exec
UPDATE bank_import_runs
SET lines_done = @lines_done, imported = @imported, updated = @updated, unchanged = @unchanged, skipped = @skipped,
    skipped_by_reason = @skipped_by_reason, pictures_staged = @pictures_staged
WHERE id = @id;

-- name: FinishBankImportRun :exec
UPDATE bank_import_runs SET finished_at = sqlc.arg(now)::timestamptz WHERE id = @id;

-- name: ListBankImportNodes :many
SELECT id, kind, parent_id, exam_id, slug, name_ru, name_en, position, retired_at FROM bank_nodes ORDER BY kind, position, id;

-- name: LockBankImportNodes :many
SELECT id, kind, parent_id, exam_id, slug, name_ru, name_en, position, retired_at FROM bank_nodes
WHERE id = ANY (sqlc.arg(ids)::uuid[])
ORDER BY id
FOR SHARE;

-- name: LockBankNodeForChange :one
SELECT id, kind, parent_id, exam_id, slug, name_ru, name_en, position, retired_at FROM bank_nodes WHERE id = @id FOR UPDATE;

-- name: NextBankNodePosition :one
SELECT (coalesce(max(position), -1) + 1)::integer AS position FROM bank_nodes
WHERE kind = sqlc.arg(kind)::text AND parent_id IS NOT DISTINCT FROM sqlc.narg(parent_id)::uuid;

-- name: RenameBankNode :execrows
UPDATE bank_nodes SET name_ru = @name_ru, name_en = @name_en, updated_at = @now WHERE id = @id;

-- name: RetireBankNode :execrows
UPDATE bank_nodes SET retired_at = coalesce(retired_at, sqlc.arg(now)::timestamptz), updated_at = sqlc.arg(now)::timestamptz WHERE id = @id;

-- name: DeleteBankExamStructure :execrows
DELETE FROM bank_exam_structures WHERE exam_id = @exam_id AND subject_id = @subject_id;

-- name: CreateBankExamStructureLine :exec
INSERT INTO bank_exam_structures (exam_id, subject_id, line, part, count, topic_ids, updated_at)
VALUES (@exam_id, @subject_id, @line, @part, @count, sqlc.arg(topic_ids)::uuid[], @now);

-- name: LockBankStorageBound :exec
SELECT pg_advisory_xact_lock(sqlc.arg(namespace)::int4, sqlc.arg(lock_key)::int4);

-- name: BankStoredBytes :one
SELECT (
    coalesce((SELECT sum(size_bytes) FROM attachments WHERE context = 'bank_import' AND state IN ('pending', 'bound')), 0)
    + coalesce((SELECT sum(size_bytes) FROM bank_import_pictures WHERE state = 'staged'), 0)
)::bigint AS stored_bytes;

-- name: IsBankSourceKeyTombstoned :one
SELECT EXISTS (
    SELECT 1 FROM bank_tombstones WHERE source_key = @source_key AND restored_at IS NULL
) AS tombstoned;

-- name: TombstonedBankSourceKeys :many
SELECT source_key FROM bank_tombstones WHERE source_key = ANY (sqlc.arg(source_keys)::text[]) AND restored_at IS NULL ORDER BY source_key;

-- name: LockSharedTaskBySourceKey :one
SELECT id, state, blocks, import_digest FROM shared_tasks WHERE source_key = @source_key FOR UPDATE;

-- name: CreateImportedSharedTask :exec
INSERT INTO shared_tasks (
    id, source_key, source_name, subject_id, section_id, topic_id, exam_id, part, line, blocks, schema_version, source_order, state, import_digest,
    updated_at
)
VALUES (
    @id, @source_key, @source_name, @subject_id, @section_id, @topic_id, sqlc.narg(exam_id)::uuid, sqlc.narg(part)::integer,
    sqlc.narg(line)::integer, @blocks, 1, nextval('bank_source_order_seq'), 'unlisted', sqlc.arg(import_digest)::bytea, @now
);

-- name: UpdateImportedSharedTask :exec
UPDATE shared_tasks
SET source_name = @source_name, subject_id = @subject_id, section_id = @section_id, topic_id = @topic_id, exam_id = sqlc.narg(exam_id)::uuid,
    part = sqlc.narg(part)::integer, line = sqlc.narg(line)::integer, blocks = @blocks, import_digest = sqlc.arg(import_digest)::bytea,
    updated_at = @now
WHERE id = @id;

-- name: LockBankImportUpdate :one
SELECT shared_task_id, run_id, source_name, subject_id, section_id, topic_id, exam_id, part, line, blocks, digest
FROM bank_import_updates WHERE shared_task_id = @shared_task_id FOR UPDATE;

-- name: SaveBankImportUpdate :exec
INSERT INTO bank_import_updates (
    shared_task_id, run_id, source_name, subject_id, section_id, topic_id, exam_id, part, line, blocks, digest, created_at
)
VALUES (
    @shared_task_id, @run_id, @source_name, @subject_id, @section_id, @topic_id, sqlc.narg(exam_id)::uuid, sqlc.narg(part)::integer,
    sqlc.narg(line)::integer, @blocks, @digest, @now
)
ON CONFLICT (shared_task_id) DO UPDATE
SET run_id = excluded.run_id, source_name = excluded.source_name, subject_id = excluded.subject_id, section_id = excluded.section_id,
    topic_id = excluded.topic_id, exam_id = excluded.exam_id, part = excluded.part, line = excluded.line, blocks = excluded.blocks,
    digest = excluded.digest, created_at = excluded.created_at;

-- name: DeleteBankImportUpdate :execrows
DELETE FROM bank_import_updates WHERE shared_task_id = @shared_task_id;

-- name: ListSharedTaskBoundPictures :many
SELECT attachments.id, attachments.sha256, attachments.media_type, attachments.size_bytes,
       EXISTS (
           SELECT 1 FROM bank_import_pictures AS imported
           WHERE imported.id = attachments.id AND imported.shared_task_id = attachment_references.ref_id
             AND imported.state = 'moved' AND imported.media_type = attachments.media_type
             AND imported.size_bytes = attachments.size_bytes AND imported.sha256 = attachments.sha256
       ) AS moved_here
FROM attachment_references
JOIN attachments ON attachments.id = attachment_references.attachment_id AND attachments.state = 'bound' AND attachments.context = 'bank_import'
WHERE attachment_references.ref_kind = 'shared_task' AND attachment_references.ref_id = sqlc.arg(shared_task_id)::uuid
ORDER BY attachments.id;

-- name: ListSharedTaskStagedPictures :many
SELECT id, sha256 FROM bank_import_pictures WHERE shared_task_id = @shared_task_id AND state = 'staged' ORDER BY id;

-- name: ListBankImportPictureStates :many
SELECT id, state FROM bank_import_pictures WHERE shared_task_id = @shared_task_id AND id = ANY (sqlc.arg(ids)::uuid[]) ORDER BY id;

-- name: CreateBankImportPicture :exec
INSERT INTO bank_import_pictures (
    id, run_id, shared_task_id, position, bytes, media_type, size_bytes, sha256, width, height, state, created_at, updated_at
)
VALUES (
    @id, @run_id, @shared_task_id, @position, sqlc.arg(bytes)::bytea, @media_type, @size_bytes, @sha256, sqlc.narg(width)::integer,
    sqlc.narg(height)::integer, 'staged', @now, @now
);

-- name: FailStagedPicturesOutside :execrows
UPDATE bank_import_pictures SET state = 'failed', bytes = NULL, updated_at = @now
WHERE shared_task_id = @shared_task_id AND state = 'staged' AND NOT (id = ANY (sqlc.arg(kept)::uuid[]));

-- name: ListSharedTaskReferences :many
SELECT attachment_id FROM attachment_references
WHERE ref_kind = 'shared_task' AND ref_id = sqlc.arg(shared_task_id)::uuid
ORDER BY attachment_id;

-- name: RemoveSharedTaskReferences :many
DELETE FROM attachment_references
WHERE ref_kind = 'shared_task' AND ref_id = sqlc.arg(shared_task_id)::uuid AND attachment_id = ANY (sqlc.arg(attachment_ids)::uuid[])
RETURNING attachment_id;

-- name: LockSharedTasksBySourceKeys :many
SELECT id, source_key, state, blocks FROM shared_tasks WHERE source_key = ANY (sqlc.arg(source_keys)::text[]) ORDER BY id FOR UPDATE;

-- name: SharedTaskImportBlocks :one
SELECT blocks FROM shared_tasks WHERE id = @id;

-- name: LockSharedTaskForPicture :one
SELECT id, state FROM shared_tasks WHERE id = @id FOR NO KEY UPDATE;

-- name: NextStagedBankImportPicture :one
SELECT id, shared_task_id FROM bank_import_pictures
WHERE state = 'staged' AND (claimed_at IS NULL OR claimed_at < sqlc.arg(stale_before)::timestamptz)
ORDER BY id
LIMIT 1;

-- name: LockStagedBankImportPicture :one
SELECT id, run_id, shared_task_id, position, bytes, media_type, size_bytes, sha256, width, height, claimed_at FROM bank_import_pictures
WHERE id = @id AND state = 'staged'
FOR UPDATE SKIP LOCKED;

-- name: LockBankImportPicture :one
SELECT id, shared_task_id, state, claimed_at FROM bank_import_pictures WHERE id = @id FOR UPDATE;

-- name: ClaimBankImportPicture :exec
UPDATE bank_import_pictures SET claimed_at = sqlc.arg(now)::timestamptz, updated_at = sqlc.arg(now)::timestamptz WHERE id = @id;

-- name: SettleBankImportPicture :execrows
UPDATE bank_import_pictures SET state = @state, bytes = NULL, updated_at = @now WHERE id = @id AND state = 'staged';

-- name: CreateUploadingBankImportPicture :exec
INSERT INTO attachments (id, uploader_id, context, storage_key, filename, state, reserved_bytes, created_at, updated_at)
VALUES (@id, NULL, 'bank_import', @storage_key, @filename, 'uploading', sqlc.arg(reserved_bytes)::bigint, @now, @now);

-- name: BindBankImportPicture :execrows
UPDATE attachments
SET state = 'bound', media_type = sqlc.arg(media_type)::text, size_bytes = sqlc.arg(size_bytes)::bigint, sha256 = sqlc.arg(sha256)::bytea,
    width = sqlc.narg(width)::integer, height = sqlc.narg(height)::integer, updated_at = @now
WHERE id = @id AND context = 'bank_import' AND state = 'uploading' AND storage_key = @storage_key;

-- name: CountSharedTasksByState :many
SELECT state, count(*)::bigint AS tasks FROM shared_tasks GROUP BY state ORDER BY state;

-- name: CountBankImportPicturesByState :many
SELECT state, count(*)::bigint AS pictures FROM bank_import_pictures GROUP BY state ORDER BY state;

-- name: CountActiveBankTombstones :one
SELECT count(*)::bigint AS tombstones FROM bank_tombstones WHERE restored_at IS NULL;
