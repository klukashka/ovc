-- name: AttachProgramMaterial :execrows
INSERT INTO program_materials(program_id,lesson_id,material_id,attachment_id,title,position,published)
SELECT p.id,l.id,m.id,m.attachment_id,m.title,l.version,false
FROM programs p JOIN program_lessons l ON l.program_id=p.id
JOIN materials m ON m.tutor_id=p.tutor_id AND m.deleted_at IS NULL
JOIN attachments a ON a.id=m.attachment_id AND a.state='bound'
WHERE p.id = sqlc.arg(program_id) AND l.id = sqlc.arg(lesson_id) AND m.id = sqlc.arg(material_id)
  AND a.media_type IN ('application/pdf','application/vnd.openxmlformats-officedocument.presentationml.presentation','application/vnd.oasis.opendocument.presentation','video/mp4')
  AND (SELECT count(*) FROM program_materials pm WHERE pm.program_id=p.id AND pm.lesson_id=l.id AND NOT pm.published)<50
ON CONFLICT DO NOTHING;

-- name: DetachProgramMaterial :execrows
DELETE FROM program_materials WHERE program_id=$1 AND lesson_id=$2 AND material_id=$3 AND NOT published;

-- name: ClearPublishedProgramMaterials :exec
DELETE FROM program_materials WHERE program_id=$1 AND lesson_id=$2 AND published;

-- name: PublishProgramMaterials :exec
INSERT INTO program_materials(program_id,lesson_id,material_id,attachment_id,title,position,published)
SELECT program_id,lesson_id,material_id,attachment_id,title,position,true FROM program_materials
WHERE program_materials.program_id=$1 AND program_materials.lesson_id=$2 AND NOT program_materials.published;

-- name: ReadProgramMaterials :many
SELECT m.id,pm.title,a.filename,a.id AS attachment_id,a.media_type::text AS media_type,
       a.size_bytes::bigint AS size_bytes,a.storage_key
FROM program_materials pm JOIN programs p ON p.id=pm.program_id
JOIN materials m ON m.id=pm.material_id AND m.tutor_id=p.tutor_id AND m.deleted_at IS NULL
JOIN attachments a ON a.id=pm.attachment_id AND a.state='bound' AND a.id=m.attachment_id
LEFT JOIN relationships r ON r.id=p.relationship_id
LEFT JOIN groups g ON g.id=p.group_id
WHERE pm.program_id = sqlc.arg(program_id) AND pm.lesson_id = sqlc.arg(lesson_id) AND
((NOT pm.published AND p.tutor_id = sqlc.arg(viewer) AND (r.state='active' OR (g.id IS NOT NULL AND g.archived_at IS NULL)))
OR (pm.published AND EXISTS (SELECT 1 FROM readable_program_lessons v WHERE v.program_id=p.id
      AND v.lesson_id=pm.lesson_id AND v.student_id = sqlc.arg(viewer))))
ORDER BY pm.position,m.id;

-- name: VisibleProgramMaterialLesson :one
SELECT l.id
FROM program_lessons l JOIN programs p ON p.id=l.program_id
LEFT JOIN relationships r ON r.id=p.relationship_id
LEFT JOIN groups g ON g.id=p.group_id
WHERE l.program_id=sqlc.arg(program_id) AND l.id=sqlc.arg(lesson_id)
  AND ((p.tutor_id=sqlc.arg(viewer) AND (r.state='active' OR (g.id IS NOT NULL AND g.archived_at IS NULL)))
    OR EXISTS (SELECT 1 FROM readable_program_lessons v WHERE v.program_id=p.id
      AND v.lesson_id=l.id AND v.student_id=sqlc.arg(viewer)));

-- name: LockProgramMaterialDraft :one
SELECT l.version
FROM program_lessons l JOIN materials m ON m.tutor_id=l.tutor_id AND m.deleted_at IS NULL
WHERE l.program_id=sqlc.arg(program_id) AND l.id=sqlc.arg(lesson_id) AND m.id=sqlc.arg(material_id)
  AND (sqlc.arg(attach)::boolean OR EXISTS (
    SELECT 1 FROM program_materials pm WHERE pm.program_id=l.program_id AND pm.lesson_id=l.id
      AND pm.material_id=m.id AND NOT pm.published))
FOR UPDATE OF l, m;
