//go:build bank_copies_measurement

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
	"github.com/jackc/pgx/v5/pgconn"

	"ovc/backend/internal/domain"
)

const (
	copiesMeasuredSharedTasks     = 20_000
	copiesMeasuredOwnerTemplates  = 2_000
	copiesMeasuredOwnerTasks      = 10_000
	copiesMeasuredLinksPerItem    = 10
	copiesMeasuredOtherTutors     = 10
	copiesMeasuredOtherTemplates  = 200
	copiesMeasuredBlocks          = `[{"id":"0b6f4f2e-3c1a-4d5b-8e9f-0a1b2c3d4e5f","type":"instruction","text":"Read"}]`
	seedCopiesMeasuredSharedTasks = `INSERT INTO shared_tasks (id, source_key, source_name, subject_id, section_id, topic_id, blocks, schema_version,
    source_order, state, published_at, updated_at)
SELECT gen_random_uuid(), 'measured:' || n, 'Measured source', $2::uuid, $3::uuid, $4::uuid, $5::jsonb, 1, n, 'listed', $6::timestamptz,
    $6::timestamptz
FROM generate_series(1, $1::int) AS n`
	seedCopiesMeasuredTemplates = `INSERT INTO templates (id, tutor_id, folder_id, title, normalised_title, blocks, schema_version, version,
    question_count, max_points, ready, blocks_bytes, created_at, updated_at)
SELECT gen_random_uuid(), $1::uuid, NULL, 'Measured template ' || n, 'measured template ' || n, $3::jsonb, 1, 1, 0, 0, true, 80,
    $4::timestamptz, $4::timestamptz
FROM generate_series(1, $2::int) AS n`
	seedCopiesMeasuredTasks = `INSERT INTO bank_tasks (id, tutor_id, folder_id, title, normalised_title, subject_id, section_id, topic_id, blocks,
    schema_version, version, question_count, max_points, ready, blocks_bytes, created_at, updated_at)
SELECT gen_random_uuid(), $1::uuid, NULL, 'Measured task ' || n, 'measured task ' || n, $3::uuid, $4::uuid, $5::uuid, $6::jsonb, 1, 1, 0, 0,
    true, 80, $7::timestamptz, $7::timestamptz
FROM generate_series(1, $2::int) AS n`
	seedCopiesMeasuredLinks = `WITH items AS (
    SELECT id, row_number() OVER (ORDER BY id) AS position FROM templates WHERE tutor_id = $1::uuid
), shared AS (
    SELECT id, row_number() OVER (ORDER BY id) AS position FROM shared_tasks
)
INSERT INTO bank_source_links (item_kind, item_id, block_id, tutor_id, shared_task_id, removed_at, created_at)
SELECT 'template', items.id, gen_random_uuid(), $1::uuid, shared.id,
    CASE WHEN slot % 10 = 0 THEN $3::timestamptz - interval '40 days' END, $3::timestamptz
FROM items CROSS JOIN generate_series(1, $2::int) AS slot
JOIN shared ON shared.position = 1 + ((items.position * $2::int + slot) % $4::int)`
	seedCopiesMeasuredKeys = `INSERT INTO bank_copy_keys (item_kind, item_id, block_id, key, fingerprint)
SELECT item_kind, item_id, block_id, '{"accepted_answers":["x"]}'::jsonb, sha256(block_id::text::bytea)
FROM bank_source_links WHERE tutor_id = $1::uuid`
)

var copiesMeasuredParameter = regexp.MustCompile(`sqlc\.n?arg\((\w+)\)|@(\w+)`)

func copiesMeasuredStatement(t *testing.T, name string, literals map[string]string) string {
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
	statement := copiesMeasuredParameter.ReplaceAllStringFunc(body, func(match string) string {
		parts := copiesMeasuredParameter.FindStringSubmatch(match)
		parameter := parts[1] + parts[2]
		literal, found := literals[parameter]
		if !found {
			t.Fatalf("no value for the parameter %s of %s", parameter, name)
		}
		return literal
	})
	return strings.TrimSuffix(strings.TrimSpace(statement), ";")
}

func copiesQuoted(value string) string {
	return "'" + strings.ReplaceAll(value, "'", "''") + "'"
}

func copiesArray(values []string) string {
	return "'{" + strings.Join(values, ",") + "}'"
}

type copiesMeasured struct {
	label     string
	prepare   string
	statement string
}

func (h *authHarness) explainCopiesMeasured(t *testing.T, measured copiesMeasured) {
	t.Helper()
	transaction, err := h.database.Pool.BeginTx(t.Context(), pgx.TxOptions{})
	if err != nil {
		t.Fatal(err)
	}
	lines, explainErr := explainedLines(t, transaction, measured)
	if err := transaction.Rollback(t.Context()); err != nil {
		t.Fatal(err)
	}
	if explainErr != nil {
		t.Fatalf("statement=%s: %v", measured.label, explainErr)
	}
	for _, line := range lines {
		t.Logf("event=measurement.bank_copies_plan statement=%s line=%s", measured.label, line)
	}
}

func explainedLines(t *testing.T, transaction pgx.Tx, measured copiesMeasured) ([]string, error) {
	t.Helper()
	if measured.prepare != "" {
		if _, err := transaction.Exec(t.Context(), measured.prepare); err != nil {
			return nil, err
		}
	}
	rows, err := transaction.Query(t.Context(), "EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT) "+measured.statement)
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

func copiesMeasuredAffected(t *testing.T, tag pgconn.CommandTag, err error) int64 {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
	return tag.RowsAffected()
}

func (h *authHarness) seedCopiesMeasuredTutor(t *testing.T, tutor domain.UserID, templates int) int64 {
	t.Helper()
	tag, err := h.database.Pool.Exec(t.Context(), seedCopiesMeasuredTemplates, tutor.String(), templates, copiesMeasuredBlocks, authStart)
	copiesMeasuredAffected(t, tag, err)
	tag, err = h.database.Pool.Exec(t.Context(), seedCopiesMeasuredLinks, tutor.String(), copiesMeasuredLinksPerItem, authStart,
		copiesMeasuredSharedTasks)
	links := copiesMeasuredAffected(t, tag, err)
	tag, err = h.database.Pool.Exec(t.Context(), seedCopiesMeasuredKeys, tutor.String())
	copiesMeasuredAffected(t, tag, err)
	return links
}

func (h *authHarness) copiesMeasuredItem(t *testing.T, tutor domain.UserID) (string, []string) {
	t.Helper()
	var item string
	var blocks []string
	if err := h.database.Pool.QueryRow(t.Context(), `SELECT item_id::text, array_agg(block_id::text ORDER BY block_id) FROM bank_source_links
WHERE tutor_id = $1::uuid AND item_kind = 'template' GROUP BY item_id ORDER BY item_id OFFSET $2::int LIMIT 1`,
		tutor.String(), copiesMeasuredOwnerTemplates/2).Scan(&item, &blocks); err != nil {
		t.Fatal(err)
	}
	return item, blocks
}

func (h *authHarness) copiesMeasuredShared(t *testing.T) []string {
	t.Helper()
	var ids []string
	if err := h.database.Pool.QueryRow(t.Context(), `SELECT array_agg(id::text ORDER BY id) FROM (
    SELECT id FROM shared_tasks ORDER BY id OFFSET $1::int LIMIT $2::int
) AS picked`, copiesMeasuredSharedTasks/2, domain.BankPicksMax).Scan(&ids); err != nil {
		t.Fatal(err)
	}
	return ids
}

func TestBankCopiesMeasurement(t *testing.T) {
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	owner, _ := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	tag, err := h.database.Pool.Exec(t.Context(), seedCopiesMeasuredSharedTasks, copiesMeasuredSharedTasks, bankSubject, bankSection, bankTopic,
		copiesMeasuredBlocks, authStart)
	shared := copiesMeasuredAffected(t, tag, err)
	tag, err = h.database.Pool.Exec(t.Context(), seedCopiesMeasuredTasks, owner.String(), copiesMeasuredOwnerTasks, bankSubject, bankSection,
		bankTopic, copiesMeasuredBlocks, authStart)
	tasks := copiesMeasuredAffected(t, tag, err)
	links := h.seedCopiesMeasuredTutor(t, owner, copiesMeasuredOwnerTemplates)
	var others int64
	for index := range copiesMeasuredOtherTutors {
		other, _ := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, byte(20+index), fmt.Sprintf("measured-tutor-%d@example.org", index))
		others += h.seedCopiesMeasuredTutor(t, other, copiesMeasuredOtherTemplates)
	}
	if _, err := h.database.Pool.Exec(t.Context(), "VACUUM (ANALYZE) shared_tasks, templates, bank_tasks, bank_source_links, bank_copy_keys"); err != nil {
		t.Fatal(err)
	}
	item, blocks := h.copiesMeasuredItem(t, owner)
	picked := h.copiesMeasuredShared(t)
	now := authStart.Add(time.Hour)
	template, target := copiesQuoted(string(domain.BankLinkTemplate)), copiesQuoted(randomCardID)
	itemID, quotedNow := copiesQuoted(item), copiesQuoted(now.Format(time.RFC3339Nano))
	itemOf := map[string]string{"item_kind": template, "item_id": itemID}
	duplicatedLinks := copiesMeasuredStatement(t, "DuplicateBankLinks", map[string]string{
		"target_kind": template, "target_id": target, "now": quotedNow, "source_kind": template, "source_id": itemID,
	})
	statements := []copiesMeasured{
		{"reconcile_read", "", copiesMeasuredStatement(t, "ListBankItemLinks", itemOf)},
		{"reconcile_mark_removed", "", copiesMeasuredStatement(t, "MarkBankLinksRemoved", map[string]string{
			"now": quotedNow, "item_kind": template, "item_id": itemID, "kept_block_ids": copiesArray(blocks[:len(blocks)-1]),
		})},
		{"reconcile_restore", "", copiesMeasuredStatement(t, "RestoreBankLinks", map[string]string{
			"item_kind": template, "item_id": itemID, "window_start": copiesQuoted(now.Add(-domain.BankLinkWindow).Format(time.RFC3339Nano)),
			"kept_block_ids": copiesArray(blocks),
		})},
		{"link_from_copy", "", copiesMeasuredStatement(t, "CopyBankLinksWithinItem", map[string]string{
			"now": quotedNow, "block_ids": copiesArray([]string{randomCardID}), "from_block_ids": copiesArray(blocks[:1]), "item_kind": template,
			"item_id": itemID,
		})},
		{"link_from_key_read", "", copiesMeasuredStatement(t, "ListBankCopyKeysOfBlocks", map[string]string{
			"item_kind": template, "item_id": itemID, "block_ids": copiesArray(blocks[:1]),
		})},
		{"duplicate_links", "", duplicatedLinks},
		{"duplicate_keys", duplicatedLinks, copiesMeasuredStatement(t, "DuplicateBankCopyKeys", map[string]string{
			"target_kind": template, "target_id": target, "source_kind": template, "source_id": itemID,
		})},
		{"warning_read", "", copiesMeasuredStatement(t, "ListBankItemCopyKeys", itemOf)},
		{"source_names_read", "", copiesMeasuredStatement(t, "ListBankLinkSources", itemOf)},
		{"source_names_page", "", copiesMeasuredStatement(t, "ListBankLinkSourcesOfItems", map[string]string{
			"item_kind": template, "item_ids": copiesArray([]string{item, randomCardID}),
		})},
		{"copy_lock_states", "", copiesMeasuredStatement(t, "LockSharedTaskStates", map[string]string{"ids": copiesArray(picked)})},
		{"copy_lock_content", "", copiesMeasuredStatement(t, "LockSharedTasksForCopy", map[string]string{"ids": copiesArray(picked)})},
		{"expiry_batch", "", copiesMeasuredStatement(t, "DeleteExpiredBankLinks", map[string]string{
			"removed_before": copiesQuoted(now.Add(-domain.BankLinkWindow).Format(time.RFC3339Nano)), "batch_size": strconv.Itoa(domain.BankLinkExpiryBatch),
		})},
		{"purge_link_batch", "", copiesMeasuredStatement(t, "DeleteTutorBankLinksBatch", map[string]string{
			"tutor_id": copiesQuoted(owner.String()), "batch_size": strconv.Itoa(domain.BankLinkExpiryBatch),
		})},
	}

	t.Logf("event=measurement.bank_copies_setup shared_tasks=%d owner_tasks=%d owner_links=%d other_tutors=%d other_links=%d",
		shared, tasks, links, copiesMeasuredOtherTutors, others)
	for _, measured := range statements {
		h.explainCopiesMeasured(t, measured)
	}
}
