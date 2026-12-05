//go:build bank_own_measurement

package api_test

import (
	"fmt"
	"os"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"ovc/backend/internal/domain"
)

const (
	bankMeasuredOwnerTasks     = 10_000
	bankMeasuredOwnerTemplates = 2_000
	bankMeasuredOwnerFolders   = 1_000
	bankMeasuredOtherTutors    = 10
	bankMeasuredOtherTasks     = 2_000
	bankMeasuredBatch          = 100
	bankMeasuredBlocks         = `[{"id":"0b6f4f2e-3c1a-4d5b-8e9f-0a1b2c3d4e5f","type":"instruction","text":"Read"}]`
	seedBankMeasuredFolders    = `INSERT INTO folders (id, tutor_id, name, normalised_name, created_at, updated_at)
SELECT gen_random_uuid(), $1::uuid, 'Measured folder ' || n, 'measured folder ' || n, $3::timestamptz, $3::timestamptz
FROM generate_series(1, $2::int) AS n`
	seedBankMeasuredTasks = `WITH folder_ids AS (SELECT array_agg(id ORDER BY id) AS ids FROM folders WHERE tutor_id = $1::uuid)
INSERT INTO bank_tasks (id, tutor_id, folder_id, title, normalised_title, subject_id, section_id, topic_id, blocks, schema_version, version,
    question_count, max_points, ready, blocks_bytes, deleted_at, created_at, updated_at)
SELECT gen_random_uuid(), $1::uuid, CASE WHEN n % 20 = 0 THEN NULL ELSE folder_ids.ids[1 + n % cardinality(folder_ids.ids)] END,
    'Measured task ' || n, 'measured task ' || n, $4::uuid, $5::uuid, $6::uuid,
    CASE WHEN n % 20 = 0 THEN '[]'::jsonb ELSE $7::jsonb END, 1, 1, 0, 0, true, CASE WHEN n % 20 = 0 THEN 0 ELSE 80 END,
    CASE WHEN n % 20 = 0 THEN $3::timestamptz END, $3::timestamptz, $3::timestamptz
FROM folder_ids, generate_series(1, $2::int) AS n`
	seedBankMeasuredTemplates = `WITH folder_ids AS (SELECT array_agg(id ORDER BY id) AS ids FROM folders WHERE tutor_id = $1::uuid)
INSERT INTO templates (id, tutor_id, folder_id, title, normalised_title, blocks, schema_version, version, question_count, max_points, ready,
    blocks_bytes, created_at, updated_at)
SELECT gen_random_uuid(), $1::uuid, folder_ids.ids[1 + n % cardinality(folder_ids.ids)], 'Measured template ' || n,
    'measured template ' || n, $4::jsonb, 1, 1, 0, 0, true, 80, $3::timestamptz, $3::timestamptz
FROM folder_ids, generate_series(1, $2::int) AS n`
)

var bankMeasuredParameter = regexp.MustCompile(`sqlc\.n?arg\((\w+)\)|@(\w+)`)

func bankMeasuredStatement(t *testing.T, file string, name string, literals map[string]string) string {
	t.Helper()
	text, err := os.ReadFile("../../queries/" + file)
	if err != nil {
		t.Fatal(err)
	}
	header := "-- name: " + name + " "
	source := string(text)
	start := strings.Index(source, header)
	if start < 0 {
		t.Fatalf("the statement %s is missing", name)
	}
	body := source[start:]
	body = body[strings.Index(body, "\n")+1:]
	if end := strings.Index(body, "-- name:"); end >= 0 {
		body = body[:end]
	}
	statement := bankMeasuredParameter.ReplaceAllStringFunc(body, func(match string) string {
		parts := bankMeasuredParameter.FindStringSubmatch(match)
		parameter := parts[1] + parts[2]
		literal, found := literals[parameter]
		if !found {
			t.Fatalf("no value for the parameter %s of %s", parameter, name)
		}
		return literal
	})
	return strings.TrimSuffix(strings.TrimSpace(statement), ";")
}

func bankQuoted(value string) string {
	return "'" + strings.ReplaceAll(value, "'", "''") + "'"
}

func (h *authHarness) explainBankMeasured(t *testing.T, label string, statement string) {
	t.Helper()
	transaction, err := h.database.Pool.BeginTx(t.Context(), pgx.TxOptions{})
	if err != nil {
		t.Fatal(err)
	}
	rows, err := transaction.Query(t.Context(), "EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT) "+statement)
	if err != nil {
		t.Fatal(err)
	}
	var lines []string
	for rows.Next() {
		var line string
		if err := rows.Scan(&line); err != nil {
			t.Fatal(err)
		}
		lines = append(lines, line)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	if err := transaction.Rollback(t.Context()); err != nil {
		t.Fatal(err)
	}
	for _, line := range lines {
		t.Logf("event=measurement.bank_own_plan statement=%s line=%s", label, line)
	}
}

func (h *authHarness) seedBankMeasuredFolders(t *testing.T, tutor domain.UserID, count int) int64 {
	t.Helper()
	tag, err := h.database.Pool.Exec(t.Context(), seedBankMeasuredFolders, tutor.String(), count, authStart)
	if err != nil {
		t.Fatal(err)
	}
	return tag.RowsAffected()
}

func (h *authHarness) seedBankMeasuredTasks(t *testing.T, tutor domain.UserID, count int) int64 {
	t.Helper()
	tag, err := h.database.Pool.Exec(t.Context(), seedBankMeasuredTasks, tutor.String(), count, authStart, bankSubject, bankSection, bankTopic,
		bankMeasuredBlocks)
	if err != nil {
		t.Fatal(err)
	}
	return tag.RowsAffected()
}

func (h *authHarness) seedBankMeasuredTemplates(t *testing.T, tutor domain.UserID, count int) int64 {
	t.Helper()
	tag, err := h.database.Pool.Exec(t.Context(), seedBankMeasuredTemplates, tutor.String(), count, authStart, bankMeasuredBlocks)
	if err != nil {
		t.Fatal(err)
	}
	return tag.RowsAffected()
}

func (h *authHarness) bankMeasuredPick(t *testing.T, tutor domain.UserID) (string, string) {
	t.Helper()
	var task, folder string
	if err := h.database.Pool.QueryRow(t.Context(), `SELECT id::text, folder_id::text FROM bank_tasks
WHERE tutor_id = $1::uuid AND deleted_at IS NULL AND folder_id IS NOT NULL ORDER BY id OFFSET $2::int LIMIT 1`,
		tutor.String(), bankMeasuredOwnerTasks/2).Scan(&task, &folder); err != nil {
		t.Fatal(err)
	}
	return task, folder
}

func TestBankOwnTasksMeasurement(t *testing.T) {
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	owner, _ := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	folders := h.seedBankMeasuredFolders(t, owner, bankMeasuredOwnerFolders)
	templates := h.seedBankMeasuredTemplates(t, owner, bankMeasuredOwnerTemplates)
	tasks := h.seedBankMeasuredTasks(t, owner, bankMeasuredOwnerTasks)
	var others int64
	for index := range bankMeasuredOtherTutors {
		other, _ := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, byte(20+index), fmt.Sprintf("measured-tutor-%d@example.org", index))
		others += h.seedBankMeasuredTasks(t, other, bankMeasuredOtherTasks)
	}
	if _, err := h.database.Pool.Exec(t.Context(), "VACUUM (ANALYZE) bank_tasks, templates, folders, attachment_references"); err != nil {
		t.Fatal(err)
	}
	var total int64
	if err := h.database.Pool.QueryRow(t.Context(), "SELECT count(*) FROM bank_tasks").Scan(&total); err != nil {
		t.Fatal(err)
	}
	task, folder := h.bankMeasuredPick(t, owner)
	tutor := bankQuoted(owner.String())
	now := bankQuoted(authStart.Add(time.Hour).Format(time.RFC3339Nano))
	statements := []struct {
		label     string
		statement string
	}{
		{"row_cap_count", bankMeasuredStatement(t, "bank.sql", "CountBankTasksOfTutor", map[string]string{"tutor_id": tutor})},
		{"budget_sum", bankMeasuredStatement(t, "bank.sql", "BankTaskBlockBytesOfTutor", map[string]string{
			"tutor_id": tutor, "excluded_id": bankQuoted(task),
		})},
		{"folder_has_contents", bankMeasuredStatement(t, "library.sql", "FolderHasContents", map[string]string{
			"tutor_id": tutor, "folder_id": bankQuoted(folder),
		})},
		{"own_task_read", bankMeasuredStatement(t, "bank.sql", "GetLiveBankTask", map[string]string{"id": bankQuoted(task), "tutor_id": tutor})},
		{"versioned_save", bankMeasuredStatement(t, "bank.sql", "SaveBankTask", map[string]string{
			"folder_id": bankQuoted(folder), "title": bankQuoted("Measured save"), "normalised_title": bankQuoted("measured save"),
			"subject_id": bankQuoted(bankSubject), "section_id": bankQuoted(bankSection), "topic_id": bankQuoted(bankTopic), "exam_id": "NULL",
			"part": "NULL", "line": "NULL", "blocks": bankQuoted(bankMeasuredBlocks), "save_id": bankQuoted(saveA), "question_count": "0",
			"max_points": "0", "ready": "true", "blocks_bytes": "80", "now": now, "id": bankQuoted(task), "tutor_id": tutor,
		})},
		{"purge_reference_batch", bankMeasuredStatement(t, "bank.sql", "ListTutorBankTaskReferencesBatch", map[string]string{
			"tutor_id": tutor, "batch_size": strconv.Itoa(bankMeasuredBatch),
		})},
		{"purge_task_batch", bankMeasuredStatement(t, "bank.sql", "DeleteTutorBankTasksBatch", map[string]string{
			"tutor_id": tutor, "batch_size": strconv.Itoa(bankMeasuredBatch),
		})},
	}

	t.Logf("event=measurement.bank_own_setup folders=%d templates=%d owner_tasks=%d other_tutors=%d other_tasks=%d bank_tasks=%d",
		folders, templates, tasks, bankMeasuredOtherTutors, others, total)
	for _, measured := range statements {
		h.explainBankMeasured(t, measured.label, measured.statement)
	}
}
