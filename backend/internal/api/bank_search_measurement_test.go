//go:build bank_search_measurement

package api_test

import (
	"fmt"
	"os"
	"regexp"
	"strconv"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"

	"ovc/backend/internal/domain"
)

const (
	searchMeasuredShared       = 50_000
	searchMeasuredListedEvery  = 10
	searchMeasuredTopics       = 200
	searchMeasuredOwnerTasks   = 10_000
	searchMeasuredOwnerFolders = 1_000
	searchMeasuredOtherTutors  = 10
	searchMeasuredOtherTasks   = 2_000
	searchMeasuredFrequentWord = "решите"
	searchMeasuredRareWord     = "редкоеслово"
	seedSearchMeasuredNodes    = `INSERT INTO bank_nodes (id, kind, parent_id, exam_id, slug, name_ru, name_en, position, updated_at)
SELECT ('00000000-5555-4555-8555-' || lpad(to_hex(n), 12, '0'))::uuid, 'subject', NULL::uuid, NULL::uuid, 'measured-subject-' || n,
    'Предмет ' || n, 'Subject ' || n, n, $1::timestamptz
FROM generate_series(1, 3) AS n
UNION ALL
SELECT ('00000000-5555-4555-8555-' || lpad(to_hex(10 + n), 12, '0'))::uuid, 'exam', NULL::uuid, NULL::uuid, 'measured-exam-' || n,
    'Экзамен ' || n, 'Exam ' || n, n, $1::timestamptz
FROM generate_series(1, 2) AS n
UNION ALL
SELECT ('00000000-5555-4555-8555-' || lpad(to_hex(20 + n), 12, '0'))::uuid, 'section',
    ('00000000-5555-4555-8555-' || lpad(to_hex(n), 12, '0'))::uuid, NULL::uuid, 'measured-section-' || n, 'Раздел ' || n, 'Section ' || n, n,
    $1::timestamptz
FROM generate_series(1, 3) AS n`
	seedSearchMeasuredTopics = `INSERT INTO bank_nodes (id, kind, parent_id, exam_id, slug, name_ru, name_en, position, updated_at)
SELECT ('00000000-5555-4555-8555-' || lpad(to_hex(1000 + n), 12, '0'))::uuid, 'topic',
    ('00000000-5555-4555-8555-' || lpad(to_hex(21 + n % 3), 12, '0'))::uuid, NULL, 'measured-topic-' || n, 'Тема ' || n, 'Topic ' || n, n,
    $1::timestamptz
FROM generate_series(0, $2::int - 1) AS n`
	searchMeasuredPrompt = `'Решите задачу номер ' || n || ' про ' || (ARRAY['уравнения', 'дроби', 'треугольники', 'проценты', 'функции'])[1 + n % 5]
    || ' и объясните ход решения подробно, указав каждое преобразование'
    || CASE WHEN n % 1000 = 0 THEN ' ` + searchMeasuredRareWord + `' ELSE '' END`
	searchMeasuredBlocks = `jsonb_build_array(
    jsonb_build_object('id', gen_random_uuid()::text, 'type', 'short_text', 'prompt', ` + searchMeasuredPrompt + `,
        'accepted_answers', jsonb_build_array('ответ ' || n), 'points', 1, 'explanation', 'Разбор ' || n),
    jsonb_build_object('id', gen_random_uuid()::text, 'type', 'single_choice', 'prompt', 'Выберите верное утверждение ' || n,
        'options', jsonb_build_array(
            jsonb_build_object('id', gen_random_uuid()::text, 'text', 'Первое утверждение', 'correct', true),
            jsonb_build_object('id', gen_random_uuid()::text, 'text', 'Второе утверждение', 'correct', false)),
        'points', 1))`
	seedSearchMeasuredShared = `INSERT INTO shared_tasks (id, source_key, source_name, subject_id, section_id, topic_id, exam_id, part, line, blocks,
    schema_version, source_order, state, taken_down_kind, published_at, taken_down_at, updated_at)
SELECT gen_random_uuid(), 'measured:' || n, 'Сборник ' || (n % 7),
    ('00000000-5555-4555-8555-' || lpad(to_hex(1 + (n % $2::int) % 3), 12, '0'))::uuid,
    ('00000000-5555-4555-8555-' || lpad(to_hex(21 + (n % $2::int) % 3), 12, '0'))::uuid,
    ('00000000-5555-4555-8555-' || lpad(to_hex(1000 + n % $2::int), 12, '0'))::uuid,
    CASE WHEN n % 2 = 0 THEN ('00000000-5555-4555-8555-' || lpad(to_hex(11 + n % 4 / 2), 12, '0'))::uuid END,
    CASE WHEN n % 2 = 0 THEN 1 + n % 3 END, CASE WHEN n % 2 = 0 THEN 1 + n % 20 END,
    ` + searchMeasuredBlocks + `, 1, n,
    CASE WHEN n % $3::int = 0 THEN 'unlisted' ELSE 'listed' END, NULL, $4::timestamptz, NULL, $4::timestamptz
FROM generate_series(1, $1::int) AS n`
	seedSearchMeasuredFolders = `INSERT INTO folders (id, tutor_id, name, normalised_name, created_at, updated_at)
SELECT gen_random_uuid(), $1::uuid, 'Measured folder ' || n, 'measured folder ' || n, $3::timestamptz, $3::timestamptz
FROM generate_series(1, $2::int) AS n`
	seedSearchMeasuredOwn = `WITH folder_ids AS (SELECT array_agg(id ORDER BY id) AS ids FROM folders WHERE tutor_id = $1::uuid)
INSERT INTO bank_tasks (id, tutor_id, folder_id, title, normalised_title, subject_id, section_id, topic_id, exam_id, part, line, blocks,
    schema_version, version, question_count, max_points, ready, blocks_bytes, deleted_at, created_at, updated_at)
SELECT gen_random_uuid(), $1::uuid,
    CASE WHEN folder_ids.ids IS NULL OR n % 20 = 0 THEN NULL ELSE folder_ids.ids[1 + n % cardinality(folder_ids.ids)] END,
    'Measured task ' || n, 'measured task ' || n,
    ('00000000-5555-4555-8555-' || lpad(to_hex(1 + n % 3), 12, '0'))::uuid,
    ('00000000-5555-4555-8555-' || lpad(to_hex(21 + n % 3), 12, '0'))::uuid,
    ('00000000-5555-4555-8555-' || lpad(to_hex(1000 + n % 3), 12, '0'))::uuid,
    CASE WHEN n % 2 = 0 THEN '00000000-5555-4555-8555-00000000000b'::uuid END, CASE WHEN n % 2 = 0 THEN 1 END,
    CASE WHEN n % 2 = 0 THEN 1 + n % 20 END,
    CASE WHEN n % 20 = 0 THEN '[]'::jsonb ELSE ` + searchMeasuredBlocks + ` END, 1, 1, 2, 2, true,
    CASE WHEN n % 20 = 0 THEN 0 ELSE 600 END, CASE WHEN n % 20 = 0 THEN $3::timestamptz END, $3::timestamptz, $3::timestamptz
FROM folder_ids, generate_series(1, $2::int) AS n`
	seedSearchMeasuredStructure = `INSERT INTO bank_exam_structures (exam_id, subject_id, line, part, count, topic_ids, updated_at)
SELECT '00000000-5555-4555-8555-00000000000b'::uuid, '00000000-5555-4555-8555-000000000001'::uuid, n, 1 + n % 3, 1,
    ARRAY[('00000000-5555-4555-8555-' || lpad(to_hex(1000 + n), 12, '0'))::uuid], $1::timestamptz
FROM generate_series(1, 20) AS n`
	searchMeasuredSubject = "00000000-5555-4555-8555-000000000001"
	searchMeasuredExam    = "00000000-5555-4555-8555-00000000000b"
	searchMeasuredTopic   = "00000000-5555-4555-8555-0000000003f2"
)

var searchMeasuredParameter = regexp.MustCompile(`sqlc\.n?arg\((\w+)\)|@(\w+)`)

func searchMeasuredStatement(t *testing.T, name string, literals map[string]string) string {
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
	statement := searchMeasuredParameter.ReplaceAllStringFunc(body, func(match string) string {
		parts := searchMeasuredParameter.FindStringSubmatch(match)
		parameter := parts[1] + parts[2]
		literal, found := literals[parameter]
		if !found {
			t.Fatalf("no value for the parameter %s of %s", parameter, name)
		}
		return literal
	})
	return strings.TrimSuffix(strings.TrimSpace(statement), ";")
}

func searchQuoted(value string) string {
	return "'" + strings.ReplaceAll(value, "'", "''") + "'"
}

func (h *authHarness) explainSearchMeasured(t *testing.T, label string, statement string) {
	t.Helper()
	transaction, err := h.database.Pool.BeginTx(t.Context(), pgx.TxOptions{})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := transaction.Exec(t.Context(), "SELECT set_config('plan_cache_mode', 'force_custom_plan', true)"); err != nil {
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
		t.Logf("event=measurement.bank_search_plan statement=%s line=%s", label, line)
	}
}

func (h *authHarness) seedSearchMeasuredNodes(t *testing.T) int64 {
	t.Helper()
	nodes, err := h.database.Pool.Exec(t.Context(), seedSearchMeasuredNodes, authStart)
	if err != nil {
		t.Fatal(err)
	}
	topics, err := h.database.Pool.Exec(t.Context(), seedSearchMeasuredTopics, authStart, searchMeasuredTopics)
	if err != nil {
		t.Fatal(err)
	}
	structure, err := h.database.Pool.Exec(t.Context(), seedSearchMeasuredStructure, authStart)
	if err != nil {
		t.Fatal(err)
	}
	return nodes.RowsAffected() + topics.RowsAffected() + structure.RowsAffected()
}

func (h *authHarness) seedSearchMeasuredShared(t *testing.T) int64 {
	t.Helper()
	tag, err := h.database.Pool.Exec(t.Context(), seedSearchMeasuredShared, searchMeasuredShared, searchMeasuredTopics, searchMeasuredListedEvery, authStart)
	if err != nil {
		t.Fatal(err)
	}
	return tag.RowsAffected()
}

func (h *authHarness) seedSearchMeasuredOwn(t *testing.T, tutor domain.UserID, folders int, tasks int) int64 {
	t.Helper()
	if folders > 0 {
		if _, err := h.database.Pool.Exec(t.Context(), seedSearchMeasuredFolders, tutor.String(), folders, authStart); err != nil {
			t.Fatal(err)
		}
	}
	tag, err := h.database.Pool.Exec(t.Context(), seedSearchMeasuredOwn, tutor.String(), tasks, authStart)
	if err != nil {
		t.Fatal(err)
	}
	return tag.RowsAffected()
}

func (h *authHarness) searchMeasuredFolder(t *testing.T, tutor domain.UserID) string {
	t.Helper()
	var folder string
	if err := h.database.Pool.QueryRow(t.Context(), `SELECT folder_id::text FROM bank_tasks
WHERE tutor_id = $1::uuid AND deleted_at IS NULL AND folder_id IS NOT NULL ORDER BY id LIMIT 1`, tutor.String()).Scan(&folder); err != nil {
		t.Fatal(err)
	}
	return folder
}

func sharedSearchLiterals(topic string, q string) map[string]string {
	literals := map[string]string{
		"subject_id": "NULL", "exam_id": "NULL", "section_id": "NULL", "topic_id": "NULL", "part": "NULL", "line": "NULL", "block_type": "NULL",
		"q": "NULL", "after_order": "NULL", "after_id": "NULL", "row_limit": strconv.Itoa(domain.BankSearchPage + 1),
	}
	if topic != "" {
		literals["topic_id"] = searchQuoted(topic)
	}
	if q != "" {
		literals["q"] = searchQuoted(q)
	}
	return literals
}

func ownSearchLiterals(tutor domain.UserID, folder string, q string) map[string]string {
	literals := sharedSearchLiterals("", q)
	delete(literals, "after_order")
	literals["tutor_id"] = searchQuoted(tutor.String())
	literals["folder_id"] = "NULL"
	literals["after_title"] = "NULL"
	if folder != "" {
		literals["folder_id"] = searchQuoted(folder)
	}
	return literals
}

func TestBankSearchMeasurement(t *testing.T) {
	h := newFlowHarness(t)
	nodes := h.seedSearchMeasuredNodes(t)
	owner, _ := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	shared := h.seedSearchMeasuredShared(t)
	owned := h.seedSearchMeasuredOwn(t, owner, searchMeasuredOwnerFolders, searchMeasuredOwnerTasks)
	var others int64
	for index := range searchMeasuredOtherTutors {
		other, _ := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, byte(20+index), fmt.Sprintf("measured-tutor-%d@example.org", index))
		others += h.seedSearchMeasuredOwn(t, other, 0, searchMeasuredOtherTasks)
	}
	if _, err := h.database.Pool.Exec(t.Context(), "VACUUM (ANALYZE) shared_tasks, bank_tasks, bank_nodes, bank_exam_structures, folders"); err != nil {
		t.Fatal(err)
	}
	folder := h.searchMeasuredFolder(t, owner)
	statements := []struct {
		label     string
		statement string
	}{
		{"shared_listing", searchMeasuredStatement(t, "SearchSharedTasks", sharedSearchLiterals("", ""))},
		{"shared_total", searchMeasuredStatement(t, "CountSharedTasks", withoutPaging(sharedSearchLiterals("", "")))},
		{"shared_listing_topic", searchMeasuredStatement(t, "SearchSharedTasks", sharedSearchLiterals(searchMeasuredTopic, ""))},
		{"shared_total_topic", searchMeasuredStatement(t, "CountSharedTasks", withoutPaging(sharedSearchLiterals(searchMeasuredTopic, "")))},
		{"shared_listing_frequent_q", searchMeasuredStatement(t, "SearchSharedTasks", sharedSearchLiterals("", searchMeasuredFrequentWord))},
		{"shared_total_frequent_q", searchMeasuredStatement(t, "CountSharedTasks", withoutPaging(sharedSearchLiterals("", searchMeasuredFrequentWord)))},
		{"shared_listing_rare_q", searchMeasuredStatement(t, "SearchSharedTasks", sharedSearchLiterals("", searchMeasuredRareWord))},
		{"shared_total_rare_q", searchMeasuredStatement(t, "CountSharedTasks", withoutPaging(sharedSearchLiterals("", searchMeasuredRareWord)))},
		{"own_listing_folder", searchMeasuredStatement(t, "SearchOwnBankTasks", ownSearchLiterals(owner, folder, ""))},
		{"own_total_folder", searchMeasuredStatement(t, "CountOwnBankTasks", withoutPaging(ownSearchLiterals(owner, folder, "")))},
		{"own_listing_q", searchMeasuredStatement(t, "SearchOwnBankTasks", ownSearchLiterals(owner, "", searchMeasuredFrequentWord))},
		{"own_total_q", searchMeasuredStatement(t, "CountOwnBankTasks", withoutPaging(ownSearchLiterals(owner, "", searchMeasuredFrequentWord)))},
		{"exam_structure_availability", searchMeasuredStatement(t, "ListBankExamStructureLines", map[string]string{
			"tutor_id": searchQuoted(owner.String()), "exam_id": searchQuoted(searchMeasuredExam), "subject_id": searchQuoted(searchMeasuredSubject),
		})},
	}

	t.Logf("event=measurement.bank_search_setup nodes=%d shared_tasks=%d owner_tasks=%d other_tutors=%d other_tasks=%d",
		nodes, shared, owned, searchMeasuredOtherTutors, others)
	for _, measured := range statements {
		h.explainSearchMeasured(t, measured.label, measured.statement)
	}
}

func withoutPaging(literals map[string]string) map[string]string {
	for _, paging := range []string{"after_order", "after_id", "after_title", "row_limit"} {
		delete(literals, paging)
	}
	return literals
}
