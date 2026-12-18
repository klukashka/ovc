package conventions_test

import (
	"io/fs"
	"os"
	"regexp"
	"strings"
	"testing"
)

const (
	customPlans      = "SELECT set_config('plan_cache_mode', 'force_custom_plan', true)"
	statementTimeout = "SELECT set_config('statement_timeout', sqlc.arg(timeout)::text, true)"
	purgeSwitch      = "SELECT set_config('ovc.finance_purge', 'tutor', true)"
	purgeEntries     = `DELETE FROM ledger_entries AS entry
WHERE entry.tutor_id = @tutor_id AND entry.ledger_id IN (
    SELECT DISTINCT e.ledger_id FROM ledger_entries AS e
    WHERE e.tutor_id = @tutor_id ORDER BY e.ledger_id LIMIT @batch_size
)`
)

var (
	ledgerSQLText  = strings.NewReplacer(`\"`, "", `"`, "", "`", "", `\n`, " ", `\t`, " ", `\r`, " ")
	ledgerMutation = regexp.MustCompile(`(?is)\b(?:(?:update|delete\s+from|merge\s+into)\s+|truncate\s+(?:table\s+)?(?:[^;]*?,\s*)?)(?:only\s+)?(?:[\w$]+\s*\.\s*)?ledger_entries\b`)
	purgeConfig    = regexp.MustCompile(`(?i)\b(?:ovc\s*\.\s*finance_purge\b|set_config\b)`)
)

func ledgerGuardViolation(path, source string) bool {
	switch path {
	case "internal/api/bank_search_measurement_test.go":
		source = strings.Replace(source, `"`+customPlans+`"`, "", 1)
	case "queries/bank.sql", "internal/dbgen/bank.sql.go":
		source = removeLedgerException(path, source, "SetLocalCustomPlans :exec", customPlans)
	case "queries/messages.sql", "internal/dbgen/messages.sql.go":
		source = removeLedgerException(path, source, "SetLocalStatementTimeout :exec", statementTimeout)
	case "queries/finance.sql", "internal/dbgen/finance.sql.go":
		source = removeLedgerException(path, source, "SetFinancePurge :exec", purgeSwitch)
		source = removeLedgerException(path, source, "PurgeTutorLedgerEntries :execrows", purgeEntries)
	}
	text := ledgerSQLText.Replace(source)
	return purgeConfig.MatchString(text) || ledgerMutation.MatchString(text)
}

func removeLedgerException(path, source, name, body string) string {
	header := "-- name: " + name + "\n"
	if strings.HasSuffix(path, ".go") {
		body = strings.NewReplacer("sqlc.arg(timeout)", "$1", "@tutor_id", "$1", "@batch_size", "$2").Replace(body)
		return strings.Replace(source, "`"+header+body+"\n`", "", 1)
	}
	return strings.Replace(source, header+body+";", "", 1)
}

func TestLedgerEntriesRemainAppendOnly(t *testing.T) {
	root := os.DirFS(backendRoot)
	var problems []string

	for _, dir := range []string{"queries", "migrations", "internal"} {
		err := fs.WalkDir(root, dir, func(path string, entry fs.DirEntry, err error) error {
			if err != nil {
				return err
			}
			if entry.IsDir() || path == "internal/conventions/finance_test.go" {
				return nil
			}
			if path == "migrations/00066_finance_ledgers.sql" {
				return nil
			}
			if (dir == "internal" && !strings.HasSuffix(path, ".go")) || (dir != "internal" && !strings.HasSuffix(path, ".sql")) {
				return nil
			}
			data, err := fs.ReadFile(root, path)
			if err != nil {
				return err
			}
			if ledgerGuardViolation(path, string(data)) {
				problems = append(problems, path)
			}
			return nil
		})
		if err != nil {
			t.Fatal(err)
		}
	}

	if len(problems) > 0 {
		t.Fatalf("unauthorized ledger mutation or configuration in %v", problems)
	}
}

func TestLedgerGuardRefusesMutationsAndUnapprovedSettings(t *testing.T) {
	for _, statement := range []string{
		`WITH changed AS (UpDaTe "public" . "ledger_entries" AS e SET amount=1 RETURNING *) SELECT * FROM changed`,
		"DELETE\nFROM ONLY public.ledger_entries AS x",
		"TRUNCATE TABLE other,ledger_entries",
		"MERGE INTO ledger_entries AS e",
		"SET LOCAL ovc.finance_purge='tutor'",
		"SELECT pg_catalog.set_config ($1,'tutor',true)",
		"-- name: SetFinancePurge :exec\nSELECT set_config('ovc.finance_purge','tutor',false);",
		"-- name: PurgeTutorLedgerEntries :execrows\nDELETE FROM ledger_entries;",
		customPlans,
	} {
		found := ledgerGuardViolation("queries/finance.sql", statement)

		if !found {
			t.Errorf("ledger guard allowed %q", statement)
		}
	}
}
