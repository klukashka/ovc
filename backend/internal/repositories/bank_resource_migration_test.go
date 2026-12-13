package repositories_test

import (
	"testing"

	"ovc/backend/internal/testdb"
)

const stagedExamFile = `INSERT INTO bank_import_pictures
(id,run_id,shared_task_id,position,bytes,media_type,size_bytes,sha256,state,created_at,updated_at)
VALUES (md5($1)::uuid,md5('run')::uuid,md5('shared')::uuid,$3,NULL,$1,$2,sha256('file'::bytea),'moved',now(),now())`

func TestBankResourceMigration(t *testing.T) {
	t.Parallel()
	db := testdb.NewMigratedTo(t, 57)
	for _, stmt := range []string{insertBankNodes, insertSharedTask, insertBankImportRun} {
		if _, err := db.Pool.Exec(t.Context(), stmt); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.Pool.Exec(t.Context(), stagedExamFile, "image/png", 5000000, 1); err != nil {
		t.Fatal(err)
	}
	if err := db.MigrateUpTo(t.Context(), 58); err != nil {
		t.Fatal(err)
	}
	if err := db.MigrateDownTo(t.Context(), 57); err != nil {
		t.Fatal(err)
	}
	if err := db.MigrateUpTo(t.Context(), 58); err != nil {
		t.Fatal(err)
	}

	_, imageErr := db.Pool.Exec(t.Context(), stagedExamFile, "image/jpeg", 5000001, 2)
	_, typeErr := db.Pool.Exec(t.Context(), stagedExamFile, "application/zip", 1, 3)
	_, largeErr := db.Pool.Exec(t.Context(), stagedExamFile, "text/plain", 26214401, 4)
	_, lowErr := db.Pool.Exec(t.Context(), stagedExamFile, "application/pdf", 1, 0)
	_, highErr := db.Pool.Exec(t.Context(), stagedExamFile, "audio/wav", 1, 31)
	_, audioErr := db.Pool.Exec(t.Context(), stagedExamFile, "audio/mpeg", 26214400, 30)
	rollbackErr := db.MigrateDownTo(t.Context(), 57)

	if lowErr == nil || highErr == nil {
		t.Fatal("accepted position outside 1..30")
	}
	if imageErr == nil || typeErr == nil || largeErr == nil || audioErr != nil || rollbackErr == nil {
		t.Fatalf("invalid resource constraints: image %v, archive %v, size %v, audio %v, rollback %v", imageErr, typeErr, largeErr, audioErr, rollbackErr)
	}
	if !scalar(t, db, `SELECT count(*)=2 FROM bank_import_pictures WHERE media_type IN ('image/png','audio/mpeg')`) {
		t.Fatal("rollback lost an imported file")
	}
}

func TestBankResourceStagedPayload(t *testing.T) {
	t.Parallel()
	db := testdb.NewMigratedTo(t, 58)
	for _, stmt := range []string{insertBankNodes, insertSharedTask, insertBankImportRun} {
		if _, err := db.Pool.Exec(t.Context(), stmt); err != nil {
			t.Fatal(err)
		}
	}
	const insert = `INSERT INTO bank_import_pictures
(id,run_id,shared_task_id,position,bytes,media_type,size_bytes,sha256,width,height,state,created_at,updated_at)
VALUES (md5($1)::uuid,md5('run')::uuid,md5('shared')::uuid,1,'text'::bytea,'text/plain',$2,sha256('text'::bytea),$3,$3,'staged',now(),now())`

	_, wrongLength := db.Pool.Exec(t.Context(), insert, "length", 3, nil)
	_, dimensions := db.Pool.Exec(t.Context(), insert, "width", 4, 1)
	_, valid := db.Pool.Exec(t.Context(), insert, "valid", 4, nil)

	if wrongLength == nil || dimensions == nil || valid != nil {
		t.Fatalf("payload length %v, dimensions %v, valid %v", wrongLength, dimensions, valid)
	}
	if !scalar(t, db, `SELECT count(*)=1 FROM bank_import_pictures WHERE state='staged' AND bytes='text'::bytea`) {
		t.Fatal("missing staged resource")
	}
}
