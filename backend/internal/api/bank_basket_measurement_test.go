//go:build bank_basket_measurement

package api_test

import (
	"fmt"
	"os"
	"regexp"
	"strconv"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"ovc/backend/internal/domain"
)

const (
	basketMeasuredSharedTasks = 20_000
	basketMeasuredTopics      = 50
	basketMeasuredLines       = 20
	basketMeasuredOwnerTasks  = 10_000
	basketMeasuredOtherTutors = 10
	basketMeasuredBlocks      = `[{"id":"0b6f4f2e-3c1a-4d5b-8e9f-0a1b2c3d4e5f","type":"instruction","text":"Read"}]`
	seedBasketMeasuredTopics  = `INSERT INTO bank_nodes (id, kind, parent_id, exam_id, slug, name_ru, name_en, position, updated_at)
SELECT gen_random_uuid(), 'topic', $1::uuid, NULL, 'measured-topic-' || n, 'Тема ' || n, 'Topic ' || n, 10 + n, now()
FROM generate_series(1, $2::int) AS n`
	basketMeasuredTopicOf    = `(SELECT id FROM bank_nodes WHERE slug = 'measured-topic-' || (1 + n % $1::int))`
	seedBasketMeasuredShared = `INSERT INTO shared_tasks (id, source_key, source_name, subject_id, section_id, topic_id, exam_id, part, line, blocks,
    schema_version, source_order, state, published_at, updated_at)
SELECT gen_random_uuid(), 'measured:' || n, 'Measured source', $3::uuid, $4::uuid, ` + basketMeasuredTopicOf + `, $5::uuid, 1, 1 + n % $2::int,
    $6::jsonb, 1, n, CASE WHEN n % 20 = 0 THEN 'unlisted' ELSE 'listed' END, now(), now()
FROM generate_series(1, $7::int) AS n`
	seedBasketMeasuredOwn = `INSERT INTO bank_tasks (id, tutor_id, folder_id, title, normalised_title, subject_id, section_id, topic_id, exam_id, part, line,
    blocks, schema_version, version, question_count, max_points, ready, blocks_bytes, deleted_at, created_at, updated_at)
SELECT gen_random_uuid(), $7::uuid, NULL, 'Measured task ' || n, 'measured task ' || n, $3::uuid, $4::uuid, ` + basketMeasuredTopicOf + `,
    $5::uuid, 1, 1 + n % $2::int, CASE WHEN n % 20 = 0 THEN '[]'::jsonb ELSE $6::jsonb END, 1, 1, 0, 0, true,
    CASE WHEN n % 20 = 0 THEN 0 ELSE 80 END, CASE WHEN n % 20 = 0 THEN now() END, now(), now()
FROM generate_series(1, $8::int) AS n`
	seedBasketMeasuredEntries = `WITH shared AS (
    SELECT id, row_number() OVER (ORDER BY id) AS position FROM shared_tasks ORDER BY id OFFSET $2::int LIMIT $3::int
), own AS (
    SELECT id, $3::int + row_number() OVER (ORDER BY id) AS position FROM bank_tasks WHERE tutor_id = $1::uuid ORDER BY id LIMIT $4::int
)
INSERT INTO bank_basket_entries (id, tutor_id, position, shared_task_id, bank_task_id, created_at)
SELECT gen_random_uuid(), $1::uuid, position, id, NULL, now() FROM shared
UNION ALL
SELECT gen_random_uuid(), $1::uuid, position, NULL, id, now() FROM own`
)

var basketMeasuredParameter = regexp.MustCompile(`sqlc\.n?arg\((\w+)\)|@(\w+)`)

func basketMeasuredStatement(t *testing.T, name string, literals map[string]string) string {
	t.Helper()
	text, err := os.ReadFile("../../queries/bank.sql")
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
	statement := basketMeasuredParameter.ReplaceAllStringFunc(body, func(match string) string {
		parts := basketMeasuredParameter.FindStringSubmatch(match)
		parameter := parts[1] + parts[2]
		literal, found := literals[parameter]
		if !found {
			t.Fatalf("no value for the parameter %s of %s", parameter, name)
		}
		return literal
	})
	return strings.TrimSuffix(strings.TrimSpace(statement), ";")
}

func basketQuoted(value string) string {
	return "'" + strings.ReplaceAll(value, "'", "''") + "'"
}

func basketArray(values []string) string {
	return "'{" + strings.Join(values, ",") + "}'"
}

type basketMeasured struct {
	label     string
	statement string
}

func (h *authHarness) explainBasketMeasured(t *testing.T, measured basketMeasured) {
	t.Helper()
	transaction, err := h.database.Pool.BeginTx(t.Context(), pgx.TxOptions{})
	if err != nil {
		t.Fatal(err)
	}
	lines, explainErr := basketExplainedLines(t, transaction, measured.statement)
	if err := transaction.Rollback(t.Context()); err != nil {
		t.Fatal(err)
	}
	if explainErr != nil {
		t.Fatalf("statement=%s: %v", measured.label, explainErr)
	}
	for _, line := range lines {
		t.Logf("event=measurement.bank_basket_plan statement=%s line=%s", measured.label, line)
	}
}

func basketExplainedLines(t *testing.T, transaction pgx.Tx, statement string) ([]string, error) {
	t.Helper()
	rows, err := transaction.Query(t.Context(), "EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT) "+statement)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var lines []string
	for rows.Next() {
		var line string
		if err := rows.Scan(&line); err != nil {
			return nil, err
		}
		lines = append(lines, line)
	}
	return lines, rows.Err()
}

func basketMeasuredAffected(t *testing.T, tag pgconn.CommandTag, err error) int64 {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
	return tag.RowsAffected()
}

func (h *authHarness) basketMeasuredIDs(t *testing.T, query string, tutor domain.UserID) []string {
	t.Helper()
	var ids []string
	if err := h.database.Pool.QueryRow(t.Context(), query, tutor.String()).Scan(&ids); err != nil {
		t.Fatal(err)
	}
	return ids
}

func TestBankBasketMeasurement(t *testing.T) {
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	owner, _ := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	tag, err := h.database.Pool.Exec(t.Context(), seedBasketMeasuredTopics, bankSection, basketMeasuredTopics)
	topics := basketMeasuredAffected(t, tag, err)
	tag, err = h.database.Pool.Exec(t.Context(), seedBasketMeasuredShared, basketMeasuredTopics, basketMeasuredLines, bankSubject, bankSection,
		bankExam, basketMeasuredBlocks, basketMeasuredSharedTasks)
	shared := basketMeasuredAffected(t, tag, err)
	tag, err = h.database.Pool.Exec(t.Context(), seedBasketMeasuredOwn, basketMeasuredTopics, basketMeasuredLines, bankSubject, bankSection,
		bankExam, basketMeasuredBlocks, owner.String(), basketMeasuredOwnerTasks)
	ownTasks := basketMeasuredAffected(t, tag, err)
	tag, err = h.database.Pool.Exec(t.Context(), seedBasketMeasuredEntries, owner.String(), 0, domain.BankBasketMaxEntries/2, domain.BankBasketMaxEntries/2)
	entries := basketMeasuredAffected(t, tag, err)
	for index := range basketMeasuredOtherTutors {
		other, _ := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, byte(20+index), fmt.Sprintf("measured-tutor-%d@example.org", index))
		tag, err = h.database.Pool.Exec(t.Context(), seedBasketMeasuredEntries, other.String(), (index+1)*domain.BankBasketMaxEntries,
			domain.BankBasketMaxEntries, 0)
		entries += basketMeasuredAffected(t, tag, err)
	}
	if _, err := h.database.Pool.Exec(t.Context(), "VACUUM (ANALYZE) shared_tasks, bank_tasks, bank_nodes, bank_basket_entries"); err != nil {
		t.Fatal(err)
	}
	var topic string
	if err := h.database.Pool.QueryRow(t.Context(), "SELECT id::text FROM bank_nodes WHERE slug = 'measured-topic-7'").Scan(&topic); err != nil {
		t.Fatal(err)
	}
	basketShared := h.basketMeasuredIDs(t, `SELECT array_agg(shared_task_id::text ORDER BY position) FROM bank_basket_entries
WHERE tutor_id = $1::uuid AND shared_task_id IS NOT NULL`, owner)
	basketOwn := h.basketMeasuredIDs(t, `SELECT array_agg(bank_task_id::text ORDER BY position) FROM bank_basket_entries
WHERE tutor_id = $1::uuid AND bank_task_id IS NOT NULL`, owner)
	order := h.basketMeasuredIDs(t, "SELECT array_agg(id::text ORDER BY position DESC) FROM bank_basket_entries WHERE tutor_id = $1::uuid", owner)
	positions := make([]string, 0, len(order))
	for index := range order {
		positions = append(positions, strconv.Itoa(index+1))
	}
	tutor := basketQuoted(owner.String())
	ofTutor := map[string]string{"tutor_id": tutor}
	limit := strconv.Itoa(domain.BankDrawCandidates)
	statements := []basketMeasured{
		{"basket_drop", basketMeasuredStatement(t, "DeleteDroppedBankBasketEntries", ofTutor)},
		{"basket_read", basketMeasuredStatement(t, "ListBankBasketEntries", ofTutor)},
		{"basket_count", basketMeasuredStatement(t, "CountBankBasketEntries", ofTutor)},
		{"basket_entry_of_task", basketMeasuredStatement(t, "GetBankBasketEntryOfTask", map[string]string{
			"tutor_id": tutor, "shared_task_id": basketQuoted(basketShared[0]), "bank_task_id": "NULL",
		})},
		{"basket_reorder", basketMeasuredStatement(t, "ReorderBankBasket", map[string]string{
			"tutor_id": tutor, "ids": basketArray(order), "positions": basketArray(positions),
		})},
		{"basket_shared_tasks", basketMeasuredStatement(t, "ListListedSharedTasksByID", map[string]string{"ids": basketArray(basketShared)})},
		{"basket_own_tasks", basketMeasuredStatement(t, "ListLiveBankTasksByID", map[string]string{"tutor_id": tutor, "ids": basketArray(basketOwn)})},
		{"draw_topic", basketMeasuredStatement(t, "ListBankDrawCandidatesOfTopic", map[string]string{
			"topic_id": basketQuoted(topic), "row_limit": limit, "tutor_id": tutor,
		})},
		{"draw_line", basketMeasuredStatement(t, "ListBankDrawCandidatesOfLine", map[string]string{
			"exam_id": basketQuoted(bankExam), "subject_id": basketQuoted(bankSubject), "line": "7", "row_limit": limit, "tutor_id": tutor,
		})},
		{"draw_structure", basketMeasuredStatement(t, "ListBankExamStructureDraws", map[string]string{
			"exam_id": basketQuoted(bankExam), "subject_id": basketQuoted(bankSubject),
		})},
		{"export_basket", basketMeasuredStatement(t, "ListExportableBankBasket", ofTutor)},
		{"purge_basket_batch", basketMeasuredStatement(t, "DeleteTutorBankBasketBatch", map[string]string{
			"tutor_id": tutor, "batch_size": strconv.Itoa(domain.BankLinkExpiryBatch),
		})},
	}

	t.Logf("event=measurement.bank_basket_setup topics=%d shared_tasks=%d owner_tasks=%d basket_entries=%d other_tutors=%d",
		topics, shared, ownTasks, entries, basketMeasuredOtherTutors)
	for _, measured := range statements {
		h.explainBasketMeasured(t, measured)
	}
}
