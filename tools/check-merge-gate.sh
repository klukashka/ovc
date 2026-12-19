#!/usr/bin/env bash
set -euo pipefail
work="$(cd "$(mktemp -d "${TMPDIR:-/tmp}/merge-gate-check.XXXXXX")" && pwd -P)"
trap 'rm -rf "$work"' EXIT
source_gate="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/merge-gate.sh"
own_repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
mkdir -p "$work/gate"
cp "$source_gate" "$work/gate/merge-gate.sh"
gate_script="$work/gate/merge-gate.sh"
repo="$work/repo"
lock_dir="$work/lock"
lock="$lock_dir/merge-gate.lock"
log="$lock_dir/merge-gate.log"
run_lock="$lock_dir/run.lock"

check() {
  if [[ "$1" != "$2" ]]; then
    echo "FAIL: $3: got [$1], want [$2]"
    printf 'last gate output:\n%s\n' "${output:-}"
    exit 1
  fi
  echo "ok: $3"
}

contains() {
  if [[ "$1" != *"$2"* ]]; then
    echo "FAIL: $3: [$1] does not contain [$2]"
    exit 1
  fi
  echo "ok: $3"
}

since_last_gate_start() {
  awk '/^gate start: / { buffer = "" } { buffer = buffer $0 "\n" } END { printf "%s", buffer }' "$log"
}

line_kinds_since_last_gate_start() {
  since_last_gate_start | sed -E \
    -e 's/^(gate start|gate end): .*/\1/' \
    -e 's/^gate phase ([A-Za-z0-9]+) (start|end): load: [0-9.]+ [0-9.]+ [0-9.]+$/phase \1 \2/' \
    -e 's/^time=.* (result=[a-z0-9-]+)( wall=[0-9]+[.][0-9])?( phases=[A-Za-z0-9:.,]+)?$/\1\2\3/' \
    -e 's/wall=[0-9]+[.][0-9]/wall=W/' -e 's/:[0-9]+[.][0-9]/:W/g' |
    tr '\n' '|'
}

count_matching() {
  printf '%s\n' "$output" | awk -v pattern="$1" '$0 ~ pattern { found++ } END { print found + 0 }'
}

in_repo() {
  git -C "$repo" "$@"
}

commit_file() {
  printf '%s\n' "$2" >"$repo/$1"
  in_repo add -- "$1"
  in_repo commit --quiet -m "$3"
}

power_log_reads=no

macos_power_log_readable() {
  [[ "$(uname -s)" == Darwin ]] && LC_ALL=C env -u TZ pmset -g log >/dev/null 2>&1
}

if macos_power_log_readable; then
  run_field_values='(yes|no)'
  run_field_rule='battery during the run and sleep are yes or no because the macOS power log is readable'
else
  run_field_values='(yes|no|unknown)'
  run_field_rule='battery during the run and sleep may be unknown because no readable macOS power log exists'
  echo "note: macOS power log unreadable or not macOS; battery during the run and sleep may be unknown"
fi

run_gate() {
  local probes=()
  if [[ "$1" == gate ]]; then
    probes=(--skip-tool-probes)
    if [[ "$power_log_reads" == no ]]; then
      probes+=(--skip-power-log)
    fi
  fi
  set +e
  output="$(bash "$gate_script" "$@" ${probes[@]+"${probes[@]}"} --repo "$repo" --lock-dir "$lock_dir" 2>&1)"
  status=$?
  set -e
}

run_unchecked() {
  set +e
  output="$("$@" 2>&1)"
  status=$?
  set -e
}

classify_agrees() {
  local gate_status="$status" gate_output="$output"
  run_unchecked bash "$gate_script" classify --repo "$repo" --base main

  check "$status|$output" "0|$1" "classify prints $1 $2, as the gate's scope does"
  status="$gate_status"
  output="$gate_output"
}

lock_state() {
  if [[ -e "$lock" ]]; then
    echo held
  else
    echo released
  fi
}

run_lock_state() {
  if [[ -e "$run_lock" || -L "$run_lock" ]]; then
    echo held
  else
    echo released
  fi
}

file_mode() {
  if stat -f '%Lp' "$1" >/dev/null 2>&1; then
    stat -f '%Lp' "$1"
  else
    stat -c '%a' "$1"
  fi
}

account_lock_dir() {
  case "$(uname -s)" in
    Darwin) printf '%s/Library/Caches/ovc-e2e' "$(dscl . -read "/Users/$(id -un)" NFSHomeDirectory | sed -n 's/^NFSHomeDirectory: //p')" ;;
    *) printf '%s/.cache/ovc-e2e' "$(getent passwd "$(id -u)" | cut -d: -f6)" ;;
  esac
}

record_lock_as_full_run() {
  sed 's/^checks=self-test$/checks=full/' "$lock" >"$lock_dir/rewritten"
  chmod 600 "$lock_dir/rewritten"
  mv "$lock_dir/rewritten" "$lock"
}

start_change() {
  in_repo switch --quiet main
  in_repo switch --quiet -c "$1"
}

mkdir -p "$repo"
in_repo init --quiet -b main
in_repo config user.name "Merge gate check"
in_repo config user.email "merge-gate-check@example.invalid"
in_repo config commit.gpgsign false
mkdir -p "$repo/docs" "$repo/tools" "$repo/knowledge/architecture"
commit_file docs/guide.md "first" "Add the guide"
commit_file tools/reader.sh "cat docs/listed.md" "Add a reader"
commit_file .gitignore "go.work" "Ignore the workspace file"
start_change docs/guide-wording
commit_file docs/guide.md "second" "Reword the guide"

run_unchecked bash "$gate_script" gate --ff-only --checks self-test --repo "$repo"
check "$status" "1" "the self-test list is refused without an explicit lock folder"
contains "$output" "explicit --lock-dir" "the refusal names the missing lock folder"
run_unchecked bash "$gate_script" gate --ff-only --checks self-test --repo "$repo" --lock-dir "$(account_lock_dir)"
check "$status" "1" "the self-test list is refused in the default lock folder"
contains "$output" "refuses the default lock folder" "the refusal names the default lock folder"
run_unchecked bash "$source_gate" gate --ff-only --checks self-test --repo "$own_repo" --lock-dir "$lock_dir"
check "$status" "1" "the self-test list is refused on the gate script's own repository"
contains "$output" "refuses the repository the gate script belongs to" "the refusal names the script's repository"
check "$(lock_state)" "released" "a refused self-test takes no lock"

power_log_reads=yes
run_gate gate --ff-only --checks self-test
power_log_reads=no
check "$status" "0" "a clean fast-forward gate passes"
contains "$output" "scope: docs-only" "a Markdown-only change under docs/ is docs-only"
classify_agrees docs-only "for a Markdown-only change under docs/"
contains "$output" "check list: self-test" "the report names the self-test check list"
contains "$output" "tested tree: $(in_repo rev-parse 'HEAD^{tree}')" "the report records the tested tree"
contains "$output" "base main: $(in_repo rev-parse main)" "the report records the base commit"
contains "$output" "exit 0: .: git rev-parse --verify HEAD" "the report lists each command with its exit code"
contains "$(cat "$lock")" "checks=self-test" "the lock records the check list"
contains "$(cat "$lock")" "scope=docs-only" "the lock records the scope"
check "$(file_mode "$lock_dir")|$(file_mode "$lock")|$(file_mode "$log")" "700|600|600" "the lock folder, lock and log are readable only by the owner"
check "$(count_matching '^gate start: power: (mains|battery|unknown); load: [0-9.]+ [0-9.]+ [0-9.]+; other containers: ([0-9]+|unknown)$')" "1" \
  "the report prints one start line with the power source, the load and the count of other containers"
check "$(count_matching '^gate end: power: (mains|battery|unknown); load: [0-9.]+ [0-9.]+ [0-9.]+; battery-during-run: '"$run_field_values"'; sleep: '"$run_field_values"'$')" "1" \
  "the report prints one end line with the power source, the load, battery during the run and sleep; $run_field_rule"
check "$(count_matching '^merge gate: gate start: power: ')" "1" "the gate prints its start line when it starts"
check "$(awk '/^gate start: power: /{ starts++ } /^gate end: power: /{ ends++ } END { print starts + 0 "|" ends + 0 }' "$log")" "1|1" \
  "the attempt log holds the start and the end line of the gate"
check "$(tail -n 3 "$log" | sed -E 's/^(gate start|gate end|time)[:=].*/\1/' | tr '\n' '|')" "gate start|gate end|time|" \
  "the attempt log holds the start line, the end line and the result in that order"
check "$(line_kinds_since_last_gate_start)" "gate start|gate end|result=passed wall=W|" \
  "a gate of a list without lanes logs its wall time and no phases"
check "$(sed -n 's/^name: //p' "$own_repo/docker-compose.yml")" "$(sed -n 's/^compose_project=//p' "$gate_script")" \
  "the gate counts other containers against the Compose project the repository names"

held="$(cat "$lock")"
run_gate gate --ff-only --checks self-test
check "$status" "1" "a second gate is refused while the lock is held"
contains "$output" "a merge gate from $repo" "the refusal names the holding checkout"
check "$(cat "$lock")" "$held" "a refused gate leaves the holder's lock alone"

in_repo switch --quiet main
in_repo merge --quiet --ff-only docs/guide-wording
run_gate finish
check "$status" "1" "finish refuses a gate that ran the self-test list"
contains "$output" "hash check: passed" "finish accepts the fast-forward hashes"
contains "$output" "check list check: failed" "finish names the self-test check list"
check "$(lock_state)" "held" "a refused finish keeps the lock"
record_lock_as_full_run
run_gate finish
check "$status" "0" "finish passes after a fast-forward merge of a full gate"
contains "$output" "result: passed; the trees are equal and the lock is released" "finish reports equal trees"
check "$(lock_state)" "released" "finish releases the lock"

start_change docs/read-by-script
commit_file docs/listed.md "listed" "Add a document a script reads"
run_gate gate --ff-only --checks self-test
contains "$output" "scope: full" "a document a script reads is gated with the full run"
classify_agrees full "for a document a script reads"
run_gate release
check "$status" "0" "an abandoned passed gate is released"

start_change docs/layers
commit_file knowledge/architecture/detailed.md "layers" "Change the package layers"
run_gate gate --ff-only --checks self-test
contains "$output" "scope: full" "the package layers document is gated with the full run"
classify_agrees full "for the package layers document"
run_gate release

start_change docs/link
ln -s guide.md "$repo/docs/link.md"
in_repo add -- docs/link.md
in_repo commit --quiet -m "Link a document"
run_gate gate --ff-only --checks self-test
contains "$output" "scope: full" "a symbolic link named like Markdown is gated with the full run"
classify_agrees full "for a symbolic link named like Markdown"
run_gate release

start_change fix/dirty
commit_file tools/reader.sh "cat docs/guide.md" "Read the guide"
printf 'dirty\n' >"$repo/tools/reader.sh"
run_gate gate --ff-only --checks self-test
check "$status" "1" "a tree with an unstaged change is refused"
check "$(lock_state)" "released" "a refused gate takes no lock"
printf 'cat docs/guide.md\n' >"$repo/tools/reader.sh"
printf 'untracked\n' >"$repo/untracked.txt"
run_gate gate --ff-only --checks self-test
check "$status" "1" "a tree with an untracked file is refused"
rm "$repo/untracked.txt"
printf 'go 1.25\n' >"$repo/go.work"
run_gate gate --ff-only --checks self-test
check "$status" "1" "an ignored workspace file is refused"
contains "$output" "go.work exists in the checkout" "the refusal names the ignored file"
rm "$repo/go.work"

run_gate gate --ff-only --checks self-test
check "$status" "0" "the clean change passes its gate"
in_repo switch --quiet main
commit_file docs/other.md "other" "Merge another change first"
run_gate finish
check "$status" "1" "finish refuses when main moved instead of taking the gated change"
contains "$output" "hash check: failed: main is" "finish names the moved main"
check "$(lock_state)" "held" "a failed finish keeps the lock held"
run_gate release
check "$status" "0" "the owner can release the lock after a failed finish"

run_gate gate --squash --change fix/dirty --checks self-test
check "$status" "1" "a squash gate with an empty index is refused"
contains "$output" "nothing is staged" "the refusal names the empty index"
in_repo merge --quiet --squash fix/dirty >/dev/null 2>&1
run_gate gate --squash --checks self-test
check "$status" "1" "a squash gate without the change's branch is refused"
contains "$output" "needs --change" "the refusal names the missing branch"
run_gate gate --squash --change fix/dirty --checks self-test
check "$status" "0" "a staged squash gate passes"
contains "$output" "tested tree: $(in_repo write-tree)" "the squash gate records the staged tree"
in_repo commit --quiet -m "Read the guide"
record_lock_as_full_run
run_gate finish
check "$status" "0" "finish passes after the squash commit of a full gate"

start_change fix/extra
commit_file tools/extra.sh "echo extra" "Add an extra script"
in_repo switch --quiet main
commit_file docs/moved.md "moved" "Move main"
in_repo merge --quiet --squash fix/extra >/dev/null 2>&1
printf 'not part of the branch\n' >"$repo/docs/moved.md"
in_repo add -- docs/moved.md
run_gate gate --squash --change fix/extra --checks self-test
check "$status" "1" "a staged tree that is not the branch merged into main is refused"
contains "$output" "is not the merge of fix/extra" "the refusal names the branch"
in_repo commit --quiet -m "Squash the extra script with another edit"

start_change fix/late
commit_file tools/late.sh "echo late" "Add a late script"
in_repo switch --quiet fix/late
run_gate gate --squash --change fix/late --checks self-test
check "$status" "1" "a squash gate off main is refused"
contains "$output" "run a squash gate on main" "the refusal names main"
in_repo switch --quiet main
commit_file docs/moved-again.md "moved again" "Move main again"
in_repo merge --quiet --squash fix/late >/dev/null 2>&1
run_gate gate --squash --change fix/late --checks self-test
check "$status" "0" "the squash of the late change passes its gate"
printf 'edited after the gate\n' >"$repo/tools/late.sh"
in_repo add -- tools/late.sh
in_repo commit --quiet -m "Squash with an edit after the gate"
record_lock_as_full_run
run_gate finish
check "$status" "1" "finish refuses a main tree that differs from the tested tree"
contains "$output" "differs from the tested tree" "finish names the differing tree"
run_gate release

start_change fix/changing
commit_file gate-self-test.sh "printf 'changed\\n' >docs/guide.md" "Change the tree during the gate"
run_gate gate --ff-only --checks self-test
check "$status" "1" "a tree that changes during the checks fails the gate"
contains "$output" "result: failed: the checkout changed during the gate" "the report names the change during the gate"
contains "$output" "merge gate report" "the report is printed when the tree changes"
check "$(lock_state)" "released" "a failed gate releases its lock"
in_repo commit --quiet -a -m "Keep the changed guide"

start_change fix/failing
commit_file gate-self-test.sh "exit 1" "Fail the self-test check"
power_log_reads=yes
run_gate gate --ff-only --checks self-test
power_log_reads=no
check "$status" "1" "a failing check fails the gate"
contains "$output" "result: failed: a check failed" "the report names the failed check"
contains "$output" "earlier attempts for this tree: none" "the first attempt has no earlier attempts"
check "$(count_matching '^gate end: power: (mains|battery|unknown); load: [0-9.]+ [0-9.]+ [0-9.]+; battery-during-run: '"$run_field_values"'; sleep: '"$run_field_values"'$')" "1" \
  "a failed gate prints its end line; $run_field_rule"
run_gate gate --ff-only --checks self-test
contains "$output" "result=failed" "a rerun lists the earlier failed attempt for the same tree"
check "$(count_matching '^gate end: power: (mains|battery|unknown); load: ([0-9.]+ [0-9.]+ [0-9.]+|unknown); battery-during-run: unknown; sleep: unknown$')" "1" \
  "a self-test gate that skips the power log reports battery during the run and sleep as unknown"
check "$(file_mode "$log")" "600" "the attempt log stays readable only by the owner"

start_change docs/mode
chmod +x "$repo/docs/guide.md"
in_repo commit --quiet -a -m "Make the guide executable"
run_gate gate --ff-only --checks self-test
check "$status" "0" "a mode change passes the self-test gate"
contains "$output" "scope: full" "a mode change of a Markdown file is gated with the full run"
classify_agrees full "for a mode change of a Markdown file"
run_gate release

start_change docs/gitlink
mkdir "$repo/docs/sub.md"
in_repo update-index --add --cacheinfo "160000,$(in_repo rev-parse main),docs/sub.md"
in_repo commit --quiet -m "Add a submodule named like Markdown"
run_gate gate --ff-only --checks self-test
check "$status" "0" "a submodule passes the self-test gate"
contains "$output" "scope: full" "a submodule named like Markdown is gated with the full run"
classify_agrees full "for a submodule named like Markdown"
run_gate release
rmdir "$repo/docs/sub.md"

start_change fix/merged
commit_file tools/merged.sh "echo merged" "Add a merged script"
in_repo switch --quiet main
commit_file docs/before-merge.md "before" "Move main before the merge"
in_repo merge --quiet --no-ff --no-commit fix/merged >/dev/null 2>&1
run_gate gate --squash --change fix/merged --checks self-test
check "$status" "0" "a staged merge of the branch passes the squash gate"
in_repo commit --quiet -m "Merge instead of squashing"
record_lock_as_full_run
run_gate finish
check "$status" "1" "finish refuses a merge commit after a squash gate"
contains "$output" "is a merge commit, not the squash commit" "finish names the merge commit"
run_gate release

start_change fix/log
commit_file docs/log.md "log" "Add a document for the log checks"
mv "$log" "$work/kept.log"
ln -s "$work/kept.log" "$log"
run_gate gate --ff-only --checks self-test
check "$status" "1" "a gate whose log is a link fails"
contains "$output" "is a link, not the merge gate log" "the refusal names the linked log"
check "$(lock_state)" "released" "a gate whose log is a link leaves no lock"
rm "$log"
mkdir "$log"
run_gate gate --ff-only --checks self-test
check "$status" "1" "a gate whose log is not a regular file fails"
check "$(lock_state)" "released" "a gate whose log is not a regular file leaves no lock"
rmdir "$log"
mv "$work/kept.log" "$log"

start_change fix/stale
commit_file docs/stale.md "stale" "Add a stale document"
bash -c 'exit 0' &
dead_pid=$!
wait "$dead_pid"
printf 'pid=%s\nstarted_at=2026-01-01T00:00:00Z\ncheckout=%s\ncommon_dir=%s\nstate=running\nmode=ff-only\nchange=old\nbase=x\nhead=x\ntree=x\nchecks=full\nscope=full\n' \
  "$dead_pid" "$repo" "$repo/.git" >"$lock"
chmod 600 "$lock"
run_gate gate --ff-only --checks self-test
check "$status" "0" "a lock left by a gate that is no longer running is reclaimed"
contains "$output" "reclaimed $lock" "the reclaim is reported"
check "$(find "$lock_dir" -name '.merge-gate.*' | wc -l | tr -d ' ')" "0" "the reclaim leaves no moved lock behind"
run_gate release

ln -s "$work/elsewhere" "$lock"
run_gate gate --ff-only --checks self-test
check "$status" "1" "a lock that is a link is refused"
rm "$lock"
mkdir "$lock"
run_gate gate --ff-only --checks self-test
check "$status" "1" "a lock that is not a regular file is refused"
rmdir "$lock"

expected_full_list="$(
  cat <<'LIST'
pre|.|tools/check-tool-binaries.sh
C|.|pnpm --dir tools/docs install --frozen-lockfile
C|.|tools/docs/check-docs.sh
B|.|bin/gitleaks git --redact --no-banner --config .gitleaks.toml .
B|.|bin/gitleaks git --staged --redact --no-banner --config .gitleaks.toml .
C|.|bin/osv-scanner scan source --no-call-analysis=go --lockfile=tools/go.mod
C|.|bin/osv-scanner scan source --no-call-analysis=go --lockfile=backend/go.mod
C|.|bin/osv-scanner scan source --lockfile=frontend/pnpm-lock.yaml
C|.|bin/osv-scanner scan source --lockfile=tools/docs/pnpm-lock.yaml
B|backend|go mod tidy -diff
B|backend|unformatted="$(gofmt -l .)" && test -z "$unformatted"
B|backend|go vet ./...
B|backend|../bin/golangci-lint run ./...
B|backend|../bin/govulncheck ./...
A|backend|../tools/dev-env.sh go test -race -count=1 ./...
B|backend|../bin/sqlc -f sqlc.yaml diff
C|frontend|pnpm install --frozen-lockfile
C|frontend|pnpm typecheck
C|frontend|pnpm lint
C|frontend|pnpm format:check
C|frontend|pnpm test
C|frontend|pnpm build
C|frontend|pnpm check:classes
C|frontend|pnpm check:bundle
C|frontend|pnpm api:check
C|frontend|pnpm audit --audit-level high
e2e|frontend|../tools/dev-env.sh pnpm e2e --max-failures=10 --trace=off
C|.|python3 .claude/hooks/check_guard_secrets.py
C|.|tools/check-dev-env.sh
B|.|tools/check-merge-gate.sh
B|.|tools/check-workflows.sh
LIST
)"
tagged_full_list="$(awk '/^full_checks=\(/ { inside = 1; next } inside && /^\)/ { exit } inside' "$source_gate" |
  sed -e 's/^  //' -e 's/^"\(.*\)"$/\1/' -e "s/^'\\(.*\\)'\$/\\1/")"
check "$tagged_full_list" "$expected_full_list" "the tagged list holds every command of the full run in order, each with its slot"
check "$(printf '%s\n' "$tagged_full_list" | cut -d'|' -f2- | LC_ALL=C sort | uniq -d)" "" "no command of the full run appears twice"
check "$(printf '%s\n' "$tagged_full_list" | cut -d'|' -f1 | LC_ALL=C sort | uniq -c | awk '{ printf "%s=%s ", $2, $1 }')" \
  "A=1 B=10 C=18 e2e=1 pre=1 " "the slots pre, A, B, C and e2e together hold the 31 commands of the full run"
check "$(printf '%s\n' "$tagged_full_list" | head -n 1)" "pre|.|tools/check-tool-binaries.sh" "the tool-binary check runs alone before every lane"

validate_records() {
  (
    source "$gate_script"
    checks=("${lane_self_test_checks[@]}")
    check_list=self-test-lanes
    split_checks
    problems=""
    failed_check=no
    phase_records="$1"
    record_lines="$1"
    check_lane_records A B C
    printf 'failed=%s\n%s' "$failed_check" "$problems"
  )
}

valid_records='A|1|0|0.1
B|2|0|0.1
C|3|0|0.1
A|4|0|0.1
B|5|0|0.1
C|7|0|0.1
A|done|0.3
B|done|0.3
C|done|0.3
'
without_line() {
  printf '%s' "$valid_records" | awk -v drop="$1" '$0 != drop'
}
check "$(validate_records "$valid_records")" "failed=no" "complete passing records of lanes A, B and C pass the record validation"
contains "$(validate_records "$(without_line 'A|4|0|0.1')")" "entry 4 of lane A has no record" "the record validation rejects a missing record"
contains "$(validate_records "${valid_records}A|1|0|0.1")" "entry 1 of lane A has 2 records" "the record validation rejects a duplicate record"
contains "$(validate_records "A|1|zero|0.1
$(without_line 'A|1|0|0.1')")" "line 1 of the lane records of A B C is malformed" "the record validation rejects a non-numeric record"
contains "$(validate_records "${valid_records}A|3|0|0.1")" "lane A reported a record for entry 3, which is not in lane A" \
  "the record validation rejects a record for another lane's entry"
contains "$(validate_records "$(without_line 'A|done|0.3')")" "lane A reported its end 0 times" "the record validation rejects a lane without its end record"
contains "$(validate_records "${valid_records}e2e|6|0|0.1")" "lane e2e reported a record for entry 6, which is not in lane e2e" \
  "the record validation rejects a record of another phase"
contains "$(validate_records "${valid_records}e2e|done|0.1")" "lane e2e reported its end outside its phase" \
  "the record validation rejects an end record of another phase"
check "$(validate_records "A|1|1|0.1
$(without_line 'A|1|0|0.1' | awk '$0 != "A|4|0|0.1"')")" "failed=yes" \
  "the record validation marks a failed check and accepts the lane's later entries as not run"

slot_order() {
  printf '%s\n' "$output" | awk -F': ' '/^(exit [0-9]+|not run|no record|[0-9]+ records): / { printf "%s ", $2 }'
}

result_line() {
  count_matching "^$1: $2: .*steps/$3[.]sh"
}

placement() {
  if [[ "$1" == $2 ]]; then
    echo inside
  else
    echo outside
  fi
}

upper() {
  printf '%s' "$1" | tr '[:lower:]' '[:upper:]'
}

step() {
  mkdir -p "$repo/steps"
  printf '%s\n' "$2" >"$repo/steps/$1.sh"
  in_repo add -- "steps/$1.sh"
}

lane_change() {
  start_change "$1"
  shift
  while [[ $# -ge 2 ]]; do
    step "$1" "$2"
    shift 2
  done
  in_repo commit --quiet --allow-empty -m "Add lane steps"
}

run_lanes() {
  run_gate gate --ff-only --checks self-test-lanes
}

lock_field() {
  sed -n "s/^$1=//p" "$lock"
}

live_groups() {
  local group alive=""
  for group in ${1//,/ }; do
    if kill -0 -- "-$group" 2>/dev/null; then
      alive="$alive $group"
    fi
  done
  printf '%s' "$alive"
}

mkdir -p "$lock_dir/logs.expired" "$lock_dir/logs.recent"
touch -t 202001010000 "$lock_dir/logs.expired"
lane_change fix/lanes-pass a1 "printf 'output of a1\\n'" \
  e2e "mkdir -p frontend/test-results/playwright/run-5151/smoke-chromium
printf 'diagnostics of a passed run\\n' >frontend/test-results/playwright/run-5151/smoke-chromium/browser-diagnostics.json"
mkdir -p "$repo/frontend"
commit_file frontend/.gitignore "test-results" "Ignore the end-to-end results"
run_lanes
check "$status" "0" "a gate whose lanes all pass passes"
check "$(slot_order)" "pre A B C A B e2e C " "the report lists every command in list order with its slot"
contains "$output" "exit 0: A: " "the report gives each command its exit status"
check "$(count_matching '^exit 0: (pre|A|B|C|e2e): [0-9]+[.][0-9] s: ')" "8" "the report gives each command its seconds"
for slot in pre A B C e2e; do
  check "$(count_matching "^lane $slot wall time: [0-9]+[.][0-9] s$")" "1" "the report gives the wall time of lane $slot"
  check "$(count_matching "^lane $slot command seconds: [0-9]+[.][0-9]$")" "1" "the report gives the command seconds of lane $slot"
done
for phase in pre "A B C" e2e; do
  check "$(count_matching "^phase $phase wall time with the wait for its processes: [0-9]+[.][0-9] s$")" "1" \
    "the report gives the wall time of the $phase phase including the wait for its processes"
done
check "$(count_matching '^summed command seconds: [0-9]+[.][0-9]$')" "1" "the report gives the summed command seconds"
check "$(count_matching '^gate wall time: [0-9]+[.][0-9] s$')" "1" "the report gives the gate's wall time"
check "$(line_kinds_since_last_gate_start)" \
  "gate start|phase pre start|phase pre end|phase ABC start|phase ABC end|phase e2e start|phase e2e end|gate end|result=passed wall=W phases=pre:W,ABC:W,e2e:W|" \
  "a passed laned gate logs each phase's start and end load, its wall time and each phase's wall time in order"
check "$(count_matching '^merge gate: gate phase (pre|ABC|e2e) (start|end): load: [0-9.]+ [0-9.]+ [0-9.]+$')" "6" \
  "the gate prints each phase's start and end line when it reaches them"
check "$(tail -n 1 "$log" | sed -nE 's/.* wall=([0-9]+[.][0-9]) .*/\1/p')" "$(printf '%s\n' "$output" | sed -n 's/^gate wall time: \(.*\) s$/\1/p')" \
  "the attempt log and the report give the same gate wall time"
check "$(count_matching '^cores: [1-9][0-9]*$')" "1" "the report gives the machine's core count"
logs="$(printf '%s\n' "$output" | sed -n 's/^command logs: //p')"
check "${logs%/logs.*}" "$lock_dir" "the command logs lie in a folder inside the lock folder"
check "$(placement "$logs" "$repo/*")" "outside" "the command logs lie outside the repository"
check "$(file_mode "$logs")" "700" "the command log folder is readable only by the owner"
check "$(find "$logs" -type f -name '*.log' | wc -l | tr -d ' ')" "8" "every command has its own log"
check "$(find "$logs" ! -type d ! -name '*.log' | wc -l | tr -d ' ')" "0" "the log folder holds no record file and no pipe"
check "$(find "$logs" -type f ! -perm 600 | wc -l | tr -d ' ')" "0" "every command log is readable only by the owner"
contains "$(cat "$logs/1.log")" "output of a1" "a command's output goes to its own log"
check "$(test -d "$lock_dir/logs.expired" && echo kept || echo removed)" "removed" "log folders older than seven days are removed"
check "$(test -d "$lock_dir/logs.recent" && echo kept || echo removed)" "kept" "recent log folders are kept"
check "$(lock_field lanes)" "" "a passed gate's lock records no lane groups"
check "$(test -f "$repo/frontend/test-results/playwright/run-5151/smoke-chromium/browser-diagnostics.json" && echo written || echo missing)" \
  "written" "the passed gate's end-to-end entry left browser diagnostics of its run"
check "$(count_matching '^kept end-to-end evidence')" "0" "a passed gate reports no kept end-to-end evidence"
check "$(test -e "$logs/e2e-results" && echo kept || echo absent)" "absent" "a passed gate keeps no end-to-end evidence"
rm -rf "$repo/frontend/test-results"
check "$(lock_field checks)" "self-test-lanes" "the lock records the lane self-test list"
run_gate finish
contains "$output" "check list check: failed" "finish refuses a gate that ran the lane self-test list"
run_gate release

for lane in a b c; do
  slot="$(upper "$lane")"
  lane_change "fix/lane-$lane-fails" "${lane}1" "printf '%s\\n' '${lane}1 failed on purpose'; exit 1"
  run_lanes
  check "$status" "1" "a failing first command in lane $slot fails the gate"
  check "$(result_line "exit 1" "$slot" "${lane}1")" "1" "the report names the failed command of lane $slot"
  check "$(result_line "not run" "$slot" "${lane}2")" "1" "lane $slot stops at its first failure"
  check "$(result_line "not run" e2e e2e)" "1" "the end-to-end suites do not run after lane $slot failed"
  contains "$output" "${lane}1 failed on purpose" "the report prints the end of the failed command's log in lane $slot"
  contains "$output" "result: failed: a check failed" "the result names the failed check of lane $slot"
  check "$(lock_state)" "released" "the gate releases its lock after lane $slot failed"
  check "$(line_kinds_since_last_gate_start)" \
    "gate start|phase pre start|phase pre end|phase ABC start|phase ABC end|gate end|result=failed wall=W phases=pre:W,ABC:W|" \
    "a gate that failed in lane $slot logs its wall time and only the phases that ran"
  check "$(run_lock_state)" "released" "the gate releases the end-to-end run lock after lane $slot failed"
done

mkfifo "$work/fifo-A" "$work/fifo-B" "$work/fifo-C"
exec 3<>"$work/fifo-A" 4<>"$work/fifo-B" 5<>"$work/fifo-C"
handshake() {
  local own="$1" first="$2" second="$3"
  printf "printf '%s\\\\n' >'%s'; printf '%s\\\\n' >'%s'; read -r -t 30 one <'%s' && read -r -t 30 two <'%s'" \
    "$own" "$work/fifo-$first" "$own" "$work/fifo-$second" "$work/fifo-$own" "$work/fifo-$own"
}
lane_change fix/lanes-concurrent \
  a1 "$(handshake A B C)" \
  b1 "$(handshake B A C); exit 1" \
  c1 "$(handshake C A B)"
run_lanes
exec 3<&- 4<&- 5<&-
check "$status" "1" "a failure in lane B fails the gate"
check "$(result_line "exit 0" A a1)|$(result_line "exit 0" C c1)" "1|1" "lanes A, B and C run at the same time"
check "$(result_line "exit 1" B b1)" "1" "the failure in lane B is reported"
check "$(result_line "exit 0" A a2)|$(result_line "exit 0" C c2)" "1|1" "a failure in one lane lets the other lanes finish and be reported"
check "$(result_line "not run" e2e e2e)" "1" "the end-to-end suites do not run after a lane failed"

lane_change fix/lane-killed a1 "kill -KILL \"\$(ps -o pgid= -p \$\$ | tr -d ' ')\""
run_lanes
check "$status" "1" "a lane killed before its record is written fails the gate"
contains "$output" "result: failed: lane A ended with status 137" "the result names the killed lane"
contains "$output" "entry 1 of lane A has no record" "the report names the missing record"
check "$(result_line "no record" A a1)" "1" "the report marks the command of the killed lane as without a record"
check "$(result_line "not run" e2e e2e)" "1" "the end-to-end suites do not run after a lane was killed"

playwright_outputs="$repo/frontend/test-results/playwright"
lane_change fix/lane-e2e-fails e2e "outputs=frontend/test-results/playwright/run-4242
mkdir -p \"\$outputs/smoke-chromium/attachments\" \"\$outputs/linked-chromium\" \"\$outputs/hard-linked-chromium\"
printf 'trace of the failed test\\n' >\"\$outputs/smoke-chromium/trace.zip\"
printf 'error context of the failed test\\n' >\"\$outputs/smoke-chromium/error-context.md\"
printf 'screenshot of the failed test\\n' >\"\$outputs/smoke-chromium/test-failed-1.png\"
printf 'attachment of the failed test\\n' >\"\$outputs/smoke-chromium/attachments/browser-diagnostics-1.json\"
printf 'redacted diagnostics of the failed test\\n' >\"\$outputs/smoke-chromium/browser-diagnostics.json\"
ln -s '$work/outside-secret' \"\$outputs/linked-chromium/browser-diagnostics.json\"
ln '$work/hard-linked-secret' \"\$outputs/hard-linked-chromium/browser-diagnostics.json\"
exit 1"
mkdir -p "$repo/frontend"
commit_file frontend/.gitignore "test-results" "Ignore the end-to-end results"

prepare_e2e_outputs() {
  rm -rf "$repo/frontend/test-results" "$work/outside-results" "$work/outside-run"
  printf 'outside the run\n' >"$work/outside-secret"
  printf 'hard-linked outside the run\n' >"$work/hard-linked-secret"
}

run_failing_e2e() {
  run_lanes
  logs="$(printf '%s\n' "$output" | sed -n 's/^command logs: //p')"
  kept="$(printf '%s\n' "$output" | sed -n 's/^kept end-to-end evidence of the failed run: //p')"
}

prepare_e2e_outputs
mkdir -p "$playwright_outputs/run-1/earlier-chromium"
printf 'diagnostics of an earlier run\n' >"$playwright_outputs/run-1/earlier-chromium/browser-diagnostics.json"
touch -t 202001010000 "$playwright_outputs/run-1"
run_failing_e2e
check "$status" "1" "a failing end-to-end entry after every lane passed fails the gate"
check "$(result_line "exit 0" C c2)|$(result_line "exit 1" e2e e2e)" "1|1" "the end-to-end entry runs only after the lanes passed and is reported"
contains "$output" "result: failed: a check failed" "the result names the failed end-to-end entry"
check "$kept" "$logs/e2e-results" "a failed end-to-end run keeps its evidence in the command log folder"
check "$(placement "$kept" "$repo/*")" "outside" "the kept end-to-end evidence lies outside the repository"
check "$(cat "$kept/run-4242/smoke-chromium/browser-diagnostics.json")" "redacted diagnostics of the failed test" \
  "the failed test's redacted browser diagnostics are kept"
check "$(sort "$kept/failed-tests.txt" | tr '\n' ' ')" "run-4242/hard-linked-chromium run-4242/linked-chromium run-4242/smoke-chromium " \
  "the kept evidence names the output folder of every failed test"
check "$(find "$kept" -type f | sed "s|^$kept/||" | sort | tr '\n' ' ')" \
  "failed-tests.txt run-4242/smoke-chromium/browser-diagnostics.json " \
  "no trace, error context, screenshot, attachment, linked or hard-linked file is kept"
contains "$output" "did not keep the browser diagnostics of run-4242/hard-linked-chromium, which has more than one hard link" \
  "the report names the skipped hard-linked diagnostics"
check "$(find "$kept" ! -type f ! -type d | wc -l | tr -d ' ')" "0" "the kept evidence holds no link and no special file"
check "$(find "$kept" -type f ! -links 1 | wc -l | tr -d ' ')" "0" "the kept evidence holds no hard-linked file"
check "$(find "$kept" \( -perm -040 -o -perm -004 \) | wc -l | tr -d ' ')" "0" "the kept evidence is readable only by the owner"
check "$(find "$logs" -name 'e2e-started.*' | wc -l | tr -d ' ')" "0" "the gate removes its end-to-end start marker"

prepare_e2e_outputs
mkdir -p "$work/outside-results" "$repo/frontend"
ln -s "$work/outside-results" "$repo/frontend/test-results"
run_failing_e2e
check "$status|$(result_line "exit 1" e2e e2e)|$kept" "1|1|" "a failed end-to-end run keeps nothing when frontend/test-results is a link"
check "$(test -e "$logs/e2e-results" && echo kept || echo absent)" "absent" \
  "no evidence folder is created when frontend/test-results is a link"

prepare_e2e_outputs
mkdir -p "$work/outside-results" "$repo/frontend/test-results"
ln -s "$work/outside-results" "$playwright_outputs"
run_failing_e2e
check "$status|$(result_line "exit 1" e2e e2e)|$kept" "1|1|" "a failed end-to-end run keeps nothing when its playwright folder is a link"
check "$(test -e "$logs/e2e-results" && echo kept || echo absent)" "absent" \
  "no evidence folder is created when the playwright folder is a link"

prepare_e2e_outputs
mkdir -p "$work/outside-run" "$playwright_outputs"
ln -s "$work/outside-run" "$playwright_outputs/run-4242"
run_failing_e2e
check "$status|$(result_line "exit 1" e2e e2e)|$kept" "1|1|" "a failed end-to-end run keeps nothing from a run folder that is a link"
check "$(test -e "$logs/e2e-results" && echo kept || echo absent)" "absent" \
  "no evidence folder is created for a run folder that is a link"
rm -rf "$repo/frontend/test-results" "$work/outside-results" "$work/outside-run" "$work/outside-secret" \
  "$work/hard-linked-secret"

mkfifo "$work/fifo-marker"
exec 3<>"$work/fifo-marker"
find "$lock_dir" -mindepth 1 -maxdepth 1 -type d -name 'logs.*' >"$work/log-folders-before"
lane_change fix/e2e-marker-fails \
  a2 "printf 'a2\\n' >\"$work/fifo-marker\"" \
  b2 "printf 'b2\\n' >\"$work/fifo-marker\"" \
  c2 "read -r -t 30 one <\"$work/fifo-marker\" && read -r -t 30 two <\"$work/fifo-marker\" || exit 1
for folder in \"$lock_dir\"/logs.*; do
  grep -qxF \"\$folder\" \"$work/log-folders-before\" || chmod 500 \"\$folder\"
done" \
  e2e "printf 'ran\\n' >\"$work/marker-e2e\""
restore_log_folders() {
  find "$lock_dir" -mindepth 1 -maxdepth 1 -type d -name 'logs.*' -exec chmod 700 {} +
}
trap 'restore_log_folders; rm -rf "$work"' EXIT
run_lanes
exec 3<&-
restore_log_folders
find "$lock_dir" -mindepth 1 -maxdepth 1 -type d -name 'logs.*' | sort >"$work/log-folders-after"
new_log_folders="$(sort "$work/log-folders-before" | comm -13 - "$work/log-folders-after")"
check "$(printf '%s' "$new_log_folders" | awk 'END { print NR }')" "1" "the gate whose marker cannot be created made exactly one command log folder"
trap 'rm -rf "$work"' EXIT
check "$status" "1" "a gate that cannot create its end-to-end start marker fails"
contains "$output" "merge gate: stopped with status 1 before a result" "the gate stops before a result when the marker cannot be created"
contains "$output" "/e2e-started." "the stop names the end-to-end start marker"
check "$(count_matching '^merge gate: running e2e')" "0" "the gate stops before it starts the end-to-end phase"
check "$(test -e "$work/marker-e2e" && echo ran || echo "not run")" "not run" "the end-to-end entry does not run without its start marker"
contains "$(tail -n 1 "$log")" "result=stopped" "the attempt log records the stopped gate"
check "$(line_kinds_since_last_gate_start)" "gate start|phase pre start|phase pre end|phase ABC start|phase ABC end|result=stopped wall=W phases=pre:W,ABC:W|" \
  "a gate stopped before the end-to-end phase logs its wall time and the phases that completed"
check "$(lock_state)" "released" "the gate releases its lock after the marker could not be created"
check "$(run_lock_state)" "released" "the gate releases the end-to-end run lock after the marker could not be created"

lane_change fix/lane-changes-tree c1 "printf 'changed by a lane\\n' >docs/guide.md"
run_lanes
check "$status" "1" "a tree changed by a lane fails the gate before the end-to-end entry"
contains "$output" "result: failed: the checkout changed during the gate" "the result names the changed checkout"
check "$(result_line "not run" e2e e2e)" "1" "the end-to-end entry does not run on a changed checkout"
in_repo commit --quiet -a -m "Keep the guide a lane changed"

mkfifo "$work/fifo-ready" "$work/fifo-trapped" "$work/fifo-release" "$work/fifo-never" "$work/fifo-gate-errors"
exec 3<>"$work/fifo-ready" 4<>"$work/fifo-trapped" 5<>"$work/fifo-release" 6<>"$work/fifo-never"

read_until() {
  local wanted="$1" line
  while read -r -t 30 line <&7; do
    if [[ "$line" == *"$wanted"* ]]; then
      echo seen
      return 0
    fi
  done
  echo "not seen within 30 seconds"
}

start_background_gate() {
  exec 7<>"$work/fifo-gate-errors"
  bash "$gate_script" gate --ff-only --checks self-test-lanes --skip-tool-probes --skip-power-log "$@" --repo "$repo" \
    --lock-dir "$lock_dir" >"$work/background.out" 2>"$work/fifo-gate-errors" &
  gate_pid=$!
}

finish_background_gate() {
  gate_status=0
  wait "$gate_pid" || gate_status=$?
  exec 7<&-
  output="$(cat "$work/background.out")"
}

fd9_probe() {
  printf 'if { printf "%s\\\\n" >&9; } 2>/dev/null; then echo open; else echo closed; fi >"%s"; for found in "%s"/logs.*/*; do if test -f "$found"; then printf "%s\\\\n" >>"$found"; fi; done' \
    "$1" "$2" "$lock_dir" "$1"
}

lane_change fix/forge-from-lane-c a1 "exit 1" c1 "$(fd9_probe "A|1|0|0.1" "$work/c1-fd9")"
run_lanes
check "$status" "1" "lane C cannot turn lane A's failed record into a pass"
check "$(cat "$work/c1-fd9")" "closed" "a command runs without the lane record descriptor"
check "$(result_line "exit 1" A a1)|$(result_line "exit 0" C c1)" "1|1" "the report keeps lane A's failure and lane C's forging command"
contains "$output" "result: failed: a check failed" "the result names the failed check despite the forging attempt"
check "$(find "$lock_dir"/logs.* -name '*.records' | wc -l | tr -d ' ')" "0" "no record file exists that a command could rewrite"

lane_change fix/forge-from-e2e-child e2e "( read -r -t 30 go <\"$work/fifo-release\"; $(fd9_probe "e2e|6|0|0.1" "$work/e2e-fd9") ) & exit 1"
start_background_gate
check "$(read_until "remaining processes of lane:process-group e2e:")" "seen" "the gate waits for the end-to-end entry's background child"
printf 'go\n' >&5
finish_background_gate
check "$gate_status" "1" "a background child of the end-to-end entry cannot rewrite its record within the grace"
check "$(cat "$work/e2e-fd9")" "closed" "the end-to-end entry's child runs without the lane record descriptor"
check "$(result_line "exit 1" e2e e2e)" "1" "the report keeps the end-to-end entry's failure"
contains "$output" "result: failed: a check failed" "the result names the failed end-to-end entry despite the forging child"

lane_change fix/lane-child-waited \
  a1 "( read -r -t 30 go <\"$work/fifo-release\"; printf 'finished\\n' >\"$work/child-done\" ) &" \
  e2e "if test -f \"$work/child-done\"; then printf 'after\\n'; else printf 'before\\n'; fi >\"$work/e2e-saw\""
start_background_gate
check "$(read_until "remaining processes of lane:process-group A:")" "seen" "the gate waits for a lane's child after the lane's records"
printf 'go\n' >&5
finish_background_gate
check "$gate_status" "0" "a gate whose lane child ends within the grace passes"
check "$(cat "$work/e2e-saw")" "after" "the end-to-end entry starts only after every lane process ended"
run_gate release

lane_change fix/lane-child-stays a1 "cat <\"$work/fifo-never\" >/dev/null &"
run_gate gate --ff-only --checks self-test-lanes --lane-grace 1
check "$status" "1" "a lane child that never ends fails the gate"
contains "$output" "processes of lane A (process group" "the report names the lane whose processes stayed"
contains "$output" "were still running 1 seconds after it ended" "the report names the grace the processes outlived"
check "$(result_line "not run" e2e e2e)" "1" "the end-to-end entry does not run while a lane process stays"
check "$(lock_state)" "released" "the gate releases its lock after stopping the lane that stayed"

run_unchecked bash "$gate_script" gate --ff-only --lane-grace 1 --repo "$repo" --lock-dir "$lock_dir"
check "$status" "1" "--lane-grace is refused for the full run"
contains "$output" "--lane-grace is accepted only by a gate with --checks self-test or self-test-lanes" "the refusal names the self-test lists"

lane_change fix/lane-ignores-term a1 "$(
  printf '%s\n' \
    "trap '' TERM" \
    "printf '%s\\n' \"\$\$\" >\"$work/stubborn-pid\"" \
    "printf 'ready\\n' >\"$work/fifo-ready\"" \
    "read -r -t 60 never <\"$work/fifo-never\""
)"
start_background_gate --lane-grace 1
read -r -t 30 ready_line <&3 || ready_line="no line within 30 seconds"
check "$ready_line" "ready" "the lane that ignores TERM started"
kill -TERM "$gate_pid"
check "$(read_until "stopped with status 130 before a result; command logs: $lock_dir/logs.")" "seen" \
  "an interrupted gate names its command log folder"
finish_background_gate
check "$gate_status" "130" "a gate interrupted while a lane ignores TERM exits with the interruption status"
check "$(kill -0 "$(cat "$work/stubborn-pid")" 2>/dev/null && echo alive || echo dead)" "dead" \
  "a lane process that ignores TERM is killed before the interrupted gate exits"
check "$(lock_state)" "released" "the interrupted gate releases its lock after KILL ended the lane"
check "$(run_lock_state)" "released" "the interrupted gate releases the end-to-end run lock after KILL ended the lane"
contains "$(tail -n 1 "$log")" "result=interrupted" "an interrupted gate appends its attempt to the attempt log"
check "$(line_kinds_since_last_gate_start)" "gate start|phase pre start|phase pre end|phase ABC start|result=interrupted wall=W phases=pre:W|" \
  "an interrupted gate leaves its start line, the start line of the interrupted phase and no end line before its attempt"

lane_change fix/lane-interrupted a1 "$(
  printf '%s\n' \
    "trap 'printf \"trapped\\\\n\" >\"$work/fifo-trapped\"; read -r -t 30 go <\"$work/fifo-release\"; if test -e \"$lock\"; then echo held; else echo released; fi >\"$work/observed\"; exit 0' TERM" \
    "printf '%s\\n' \"\$\$\" >\"$work/step-pid\"" \
    "printf 'ready\\n' >\"$work/fifo-ready\"" \
    "cat <\"$work/fifo-never\" &" \
    "wait \"\$!\""
)"
start_background_gate
read -r -t 30 ready_line <&3 || ready_line="no line within 30 seconds"
check "$ready_line" "ready" "the lane of the interrupted gate started"
step_group="$(ps -o pgid= -p "$(cat "$work/step-pid")" | tr -d ' ')"
recorded_groups="$(lock_field lanes)"
check "$(placement ",$recorded_groups," "*,$step_group,*")" "inside" "the lock records the lane process groups"
kill -TERM "$gate_pid"
read -r -t 30 trapped_line <&4 || trapped_line="no line within 30 seconds"
check "$trapped_line" "trapped" "TERM sent to the gate reaches the lane's processes"
check "$(read_until "seconds for the processes of lane:process-group A:$step_group")" "seen" \
  "the interrupted gate has reaped its lane processes and waits for the rest of the lane's process group"
check "$(lock_state)" "held" "the lock stays held while a lane process still runs after TERM"
check "$(run_lock_state)" "held" "the end-to-end run lock stays held while a lane process still runs after TERM"
printf 'go\n' >&5
finish_background_gate
exec 3<&- 4<&- 5<&- 6<&-
check "$gate_status" "130" "an interrupted gate exits with the interruption status"
check "$(cat "$work/observed")" "held" "the lane's last process saw the lock still held"
check "$(lock_state)" "released" "the interrupted gate releases its lock once its lanes ended"
check "$(run_lock_state)" "released" "the interrupted gate releases the end-to-end run lock once its lanes ended"
check "$(live_groups "$recorded_groups")" "" "no lane process of the interrupted gate is left alive"
in_repo status --porcelain --untracked-files=all >"$work/status-after-interrupt"
check "$(cat "$work/status-after-interrupt")" "" "the interrupted gate leaves the checkout clean"

start_change fix/stale-lanes
commit_file docs/stale-lanes.md "stale lanes" "Add a document for the stale lane lock"
mkfifo "$work/fifo-hold"
exec 6<>"$work/fifo-hold"
set -m
cat <"$work/fifo-hold" &
lane_holder=$!
set +m
bash -c 'exit 0' &
dead_pid=$!
wait "$dead_pid"
printf 'pid=%s\nstarted_at=2026-01-01T00:00:00Z\ncheckout=%s\ncommon_dir=%s\nstate=running\nmode=ff-only\nchange=old\nbase=x\nhead=x\ntree=x\nchecks=full\nscope=full\nlanes=%s\n' \
  "$dead_pid" "$repo" "$repo/.git" "$lane_holder" >"$lock"
chmod 600 "$lock"
held="$(cat "$lock")"
run_gate gate --ff-only --checks self-test
check "$status" "1" "a stale lock whose lane process group is alive is not reclaimed"
contains "$output" "lane process groups $lane_holder" "the refusal names the live lane process group"
check "$(cat "$lock")" "$held" "the refused gate leaves the lock with the live lane group alone"
run_gate release
check "$status" "1" "release refuses a lock whose lane process group is alive"
kill -TERM "$lane_holder"
holder_status=0
wait "$lane_holder" 2>/dev/null || holder_status=$?
exec 6<&-
check "$holder_status" "143" "the lane process group of the stale lock ended"
run_gate gate --ff-only --checks self-test
check "$status" "0" "a stale lock whose lane process groups ended is reclaimed"
run_gate release

start_change docs/sequential
commit_file docs/sequential.md "sequential" "Add a document for the sequential list"
run_gate gate --ff-only --checks self-test
check "$status" "0" "the sequential self-test list still passes"
check "$(cut -d= -f1 "$lock" | tr '\n' ' ')" "pid started_at checkout common_dir state mode change base head tree checks scope " \
  "a sequential list writes the same lock fields as before"
check "$(count_matching '^(lane |summed command seconds|gate wall time|cores|command logs)')" "0" \
  "a sequential list prints the same report fields as before"
contains "$output" "exit 0: .: git rev-parse --verify HEAD" "a sequential list reports each command as before"
run_gate release

run_unchecked bash "$gate_script" gate --ff-only --checks self-test --repo "$repo" --lock-dir "$repo/lock-inside"
check "$status" "1" "a lock folder inside the checkout is refused"
contains "$output" "lies inside the checkout" "the refusal names the checkout"
check "$(test -e "$repo/lock-inside" && echo created || echo absent)" "absent" "the refused lock folder is not created"

case_variant="${repo%/repo}/REPO"
if [[ "$case_variant" -ef "$repo" ]]; then
  run_unchecked bash "$gate_script" gate --ff-only --checks self-test --repo "$repo" --lock-dir "$case_variant/lock-inside"
  check "$status" "1" "a lock folder under a case variant of the checkout path is refused"
  contains "$output" "lies inside the checkout" "the refusal of the case variant names the checkout"
  check "$(test -e "$repo/lock-inside" && echo created || echo absent)" "absent" "the refused case-variant lock folder is not created"
else
  check "$(test -e "$case_variant" && echo exists || echo absent)" "absent" \
    "on a case-sensitive file system a case variant of the checkout path names no folder of the checkout"
fi

run_lock_module="$own_repo/frontend/e2e/run-lock.ts"
probe="$work/run-lock-probe.mjs"
cat >"$probe" <<'PROBE'
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [mode, lockPath, modulePath, outputPath, checkout] = process.argv.slice(2);
const runLock = await import(pathToFileURL(modulePath).href);

function attempt() {
  if (mode === 'adopt') {
    const descriptor = runLock.parseGateRunLockDescriptor(process.env[runLock.gateRunLockDescriptorVariable]);
    if (descriptor === undefined) {
      return 'refused: no descriptor';
    }
    const holder = runLock.adoptGateRunLock(lockPath, descriptor, runLock.processAncestors(process.pid), checkout);
    return `adopted ${holder.kind} ${String(holder.pid)}`;
  }
  const holder = { pid: process.pid, startedAt: new Date().toISOString(), checkout: '/probe' };
  runLock.acquireRunLock(lockPath, holder, () => {});
  runLock.releaseRunLock(lockPath, holder);
  return 'acquired';
}

let result;
try {
  result = attempt();
} catch (error) {
  result = `refused: ${error instanceof Error ? error.message : 'unknown'}`;
}
writeFileSync(outputPath, `${result}\n`);
PROBE

probe_command() {
  printf "node '%s' %s '%s' '%s' '%s' '%s'" "$probe" "$1" "$run_lock" "$run_lock_module" "$2" "$repo"
}

run_gate_in_environment() {
  local assignments=()
  while [[ "$1" != -- ]]; do
    assignments+=("$1")
    shift
  done
  shift
  set +e
  if [[ " $* " == *" --checks self-test "* ]]; then
    set -- "$@" --skip-power-log
  fi
  output="$(env -u XDG_CONFIG_HOME "${assignments[@]}" bash "$gate_script" "$@" --repo "$repo" --lock-dir "$lock_dir" 2>&1)"
  status=$?
  set -e
}

lane_change fix/run-lock-adopted \
  c1 "$(probe_command adopt "$work/c1-adopt"); $(probe_command acquire "$work/c1-acquire")" \
  c2 "E2E_HARNESS_GATE_RUN_LOCK_FD=7 $(probe_command adopt "$work/c2-adopt")" \
  e2e "$(probe_command adopt "$work/e2e-adopt")"
run_lanes
check "$status" "0" "a gate whose end-to-end entry adopts the gate's run lock passes"
contains "$(cat "$work/e2e-adopt")" "adopted merge-gate " "the gate's end-to-end entry adopts the run lock the gate holds"
check "$(cat "$work/c1-adopt")" "refused: no descriptor" "a lane command receives no run lock descriptor setting"
contains "$(cat "$work/c2-adopt")" "only the merge gate's own end-to-end entry runs under the gate's lock" \
  "a lane command that names the descriptor itself cannot adopt the run lock"
contains "$(cat "$work/c1-acquire")" "the merge gate from $repo holds $run_lock for its whole run" \
  "an end-to-end run started during the lanes is refused while the gate holds the run lock"
check "$(run_lock_state)" "released" "the gate releases the end-to-end run lock after its last check"
contains "$output" "end-to-end run lock: $run_lock, taken by this gate" "the report names the end-to-end run lock"
contains "$output" "tool settings: not probed by the self-test check list" "a self-test gate that skips the tool probes says so"
run_gate release

mkfifo "$work/fifo-run-ready" "$work/fifo-run-release"
exec 3<>"$work/fifo-run-ready" 5<>"$work/fifo-run-release"
lane_change fix/run-lock-stray \
  e2e "printf 'ready\\n' >\"$work/fifo-run-ready\"; read -r -t 30 go <\"$work/fifo-run-release\""
start_background_gate
read -r -t 30 ready_line <&3 || ready_line="no line within 30 seconds"
check "$ready_line" "ready" "the end-to-end entry of the background gate started"
check "$(run_lock_state)" "held" "the gate holds the end-to-end run lock while its end-to-end entry runs"
(
  exec 4<"$run_lock"
  E2E_HARNESS_GATE_RUN_LOCK_FD=4 node "$probe" adopt "$run_lock" "$run_lock_module" "$work/stray-adopt" "$repo"
)
node "$probe" acquire "$run_lock" "$run_lock_module" "$work/stray-acquire"
printf 'go\n' >&5
finish_background_gate
exec 3<&- 5<&-
check "$gate_status" "0" "the background gate passes after its end-to-end entry ends"
contains "$(cat "$work/stray-adopt")" "is not an ancestor of this run" \
  "a process outside the gate that opens the run lock itself cannot adopt it"
contains "$(cat "$work/stray-acquire")" "the merge gate from $repo holds $run_lock for its whole run" \
  "an end-to-end run outside the gate is refused while the gate holds the run lock"
run_gate release

mkfifo "$work/fifo-run-holder"
exec 6<>"$work/fifo-run-holder"
cat <"$work/fifo-run-holder" &
run_holder=$!
printf '{"pid":%s,"startedAt":"2026-10-28T10:00:00.000Z","checkout":"/elsewhere"}' "$run_holder" >"$run_lock"
chmod 600 "$run_lock"
held_run_lock="$(cat "$run_lock")"
lane_change fix/run-lock-busy pre "printf 'ran\\n' >\"$work/busy-pre\""
run_lanes
check "$status" "1" "a gate whose end-to-end run lock is busy fails"
contains "$output" "the end-to-end run lock $run_lock is busy: an end-to-end run from /elsewhere (pid $run_holder" \
  "the busy run lock is named with its holder"
contains "$output" "the gate ran no check" "the busy run lock fails the gate before any check"
check "$(test -e "$work/busy-pre" && echo ran || echo not-run)" "not-run" "no lane runs while the run lock is busy"
check "$(cat "$run_lock")" "$held_run_lock" "the busy run lock is left alone"
check "$(find "$lock_dir" -name '.run-lock.*' | wc -l | tr -d ' ')" "0" "a gate refused by a busy run lock leaves no candidate lock behind"
check "$(lock_state)" "released" "a gate refused by a busy run lock releases its lock"
contains "$(tail -n 1 "$log")" "result=e2e-run-lock-busy" "the attempt log records the busy run lock"
check "$(line_kinds_since_last_gate_start)" "gate start|result=e2e-run-lock-busy wall=W|" \
  "a gate refused by the busy run lock logs its wall time and no phases"
check "$(tail -n 2 "$log" | head -n 1 | cut -c1-12)" "gate start: " "a gate refused by the busy run lock leaves its start line and no end line"
kill -TERM "$run_holder"
run_holder_status=0
wait "$run_holder" 2>/dev/null || run_holder_status=$?
exec 6<&-
check "$run_holder_status" "143" "the process that held the run lock ended"

bash -c 'exit 0' &
dead_pid=$!
wait "$dead_pid"
printf '{"pid":%s,"startedAt":"2026-10-28T10:00:00.000Z","checkout":"/elsewhere"}' "$dead_pid" >"$run_lock"
chmod 600 "$run_lock"
run_lanes
check "$status" "0" "a gate reclaims an end-to-end run lock whose holder is no longer running"
contains "$output" "reclaimed the stale end-to-end run lock $run_lock of pid $dead_pid" "the reclaim of the run lock is reported"
check "$(run_lock_state)" "released" "the gate releases the reclaimed run lock after its last check"
check "$(find "$lock_dir" -name '.run-lock.*' | wc -l | tr -d ' ')" "0" "the run lock reclaim leaves no moved or candidate lock behind"
run_gate release

ln -s "$work/elsewhere" "$run_lock"
run_lanes
check "$status" "1" "a run lock that is a link fails the gate"
contains "$output" "is a link, not an end-to-end run lock" "the refusal names the linked run lock"
check "$(lock_state)" "released" "a gate refused by a linked run lock releases its lock"
rm "$run_lock"

run_unchecked bash "$gate_script" gate --ff-only --repo "$repo" --lock-dir "$lock_dir"
check "$status" "1" "the full check list is refused with a lock folder other than the default"
contains "$output" "runs only with the default lock folder" "the refusal names the default lock folder"
check "$(lock_state)" "released" "the refused full check list takes no lock"
run_unchecked bash "$gate_script" gate --ff-only --skip-tool-probes --repo "$repo" --lock-dir "$lock_dir"
check "$status" "1" "the full check list refuses to skip the tool probes"
contains "$output" "--skip-tool-probes is accepted only by a gate with --checks self-test or self-test-lanes" \
  "the refusal names the self-test lists"
run_unchecked bash "$gate_script" gate --ff-only --skip-power-log --repo "$repo" --lock-dir "$lock_dir"
check "$status" "1" "the full check list refuses to skip the power log"
contains "$output" "--skip-power-log is accepted only by a gate with --checks self-test or self-test-lanes" \
  "the power log refusal names the self-test lists"
check "$(lock_state)" "released" "the refused power log skip takes no lock"

start_change docs/environment
commit_file docs/environment.md "environment" "Add a document for the environment checks"
printf ':\n' >"$work/bash-env.sh"
environment_value() {
  case "$1" in
    BASH_ENV | ENV) printf '%s' "$work/bash-env.sh" ;;
    SHELLOPTS) printf 'braceexpand:hashall:interactive-comments' ;;
    GIT_DIR | GIT_COMMON_DIR) printf '%s' "$repo/.git" ;;
    *) printf '%s' '-run=^$' ;;
  esac
}
for name in GOFLAGS GOWORK GOENV GOTOOLCHAIN GOPACKAGESDRIVER NODE_OPTIONS E2E_HARNESS_GATE_RUN_LOCK_FD BASH_ENV ENV SHELLOPTS \
  BASHOPTS GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES GIT_NAMESPACE \
  GIT_SHALLOW_FILE GIT_REPLACE_REF_BASE GIT_NO_REPLACE_OBJECTS; do
  run_gate_in_environment "$name=$(environment_value "$name")" -- gate --ff-only --checks self-test --skip-tool-probes
  check "$status" "1" "a gate started with $name exported is refused"
  contains "$output" "$name set in the gate's environment" "the refusal names $name"
  check "$(placement "$output" "*-run=^*")" "outside" "the refusal for $name never prints its value"
  check "$(lock_state)" "released" "a gate refused for $name takes no lock"
done
run_gate_in_environment GOFLAGS= -- gate --ff-only --checks self-test --skip-tool-probes
check "$status" "1" "a gate started with an empty GOFLAGS exported is refused"
contains "$output" "env -u GOFLAGS" "the refusal says how to unset the variable for the gate only"
for name in npm_config_ignore_scripts pnpm_config_node_options NPM_CONFIG_REGISTRY GIT_CONFIG_COUNT GIT_CONFIG_PARAMETERS BASH_FUNC_x; do
  run_gate_in_environment "$name=x" -- gate --ff-only --checks self-test --skip-tool-probes
  check "$status" "1" "a gate started with $name exported is refused"
  contains "$output" "$name set in the gate's environment" "the refusal names $name"
done
run_unchecked bash -c 'go() { :; }; export -f go; exec bash "$0" gate --ff-only --checks self-test --skip-tool-probes --repo "$1" --lock-dir "$2"' \
  "$gate_script" "$repo" "$lock_dir"
check "$status" "1" "a gate started with an exported shell function is refused"
contains "$output" "the exported shell functions go would shadow commands" "the refusal names the exported function"
contains "$output" "env -u 'BASH_FUNC_go%%'" "the refusal says how to unset the exported function for the gate only"
run_gate_in_environment 'BASH_FUNC_which%%=() { :; }' 'BASH_FUNC_module%%=() { :; }' -- gate --ff-only --checks self-test --skip-tool-probes
check "$status" "1" "a gate started with exported functions in the environment is refused"
contains "$output" "-u 'BASH_FUNC_module%%'" "the refusal gives the unset form of the first function from the environment"
contains "$output" "-u 'BASH_FUNC_which%%'" "the refusal gives the unset form of the second function from the environment"
check "$(placement "$output" "*{ :; }*")" "outside" "the refusal never prints a function's body"
check "$(lock_state)" "released" "a gate refused for an exported function takes no lock"

fake_home="$work/home"
mkdir -p "$fake_home"
in_fake_home() {
  env -u XDG_CONFIG_HOME HOME="$fake_home" "$@"
}
in_fake_home go env -w 'GOFLAGS=-run=^$'
run_gate_in_environment HOME="$fake_home" -- gate --ff-only --checks self-test
check "$status" "1" "a gate is refused when go env -w set GOFLAGS"
contains "$output" "go env -changed in . reports GOFLAGS" "the refusal names the setting go env -w changed"
contains "$output" "run the gate with GOENV=off" "the refusal says how to ignore the user-level Go configuration for the gate only"
run_gate_in_environment HOME="$fake_home" GOENV=off -- gate --ff-only --checks self-test
check "$status" "0" "a gate with GOENV=off ignores the user-level Go configuration"
contains "$output" "(GOENV=off, so the user-level Go configuration is ignored) changed: none" "the report shows the ignored user-level Go configuration"
run_gate release
run_gate_in_environment HOME="$fake_home" GOENV="$work/go-env" -- gate --ff-only --checks self-test
check "$status" "1" "a gate with GOENV naming a file is refused"
contains "$output" "GOENV set in the gate's environment" "the refusal names GOENV"
in_fake_home go env -u GOFLAGS
for setting in CGO_ENABLED=0 GOPRIVATE=example.invalid GONOSUMDB=example.invalid; do
  in_fake_home go env -w "$setting"
  run_gate_in_environment HOME="$fake_home" -- gate --ff-only --checks self-test
  check "$status" "1" "a gate is refused for ${setting%%=*} changed with go env -w"
  contains "$output" "reports ${setting%%=*}" "the refusal names ${setting%%=*}"
  in_fake_home go env -u "${setting%%=*}"
done
in_fake_home go env -w GOPROXY=https://proxy.example.invalid
run_gate_in_environment HOME="$fake_home" -- gate --ff-only --checks self-test
check "$status" "0" "a gate passes with an allowlisted Go setting changed"
contains "$output" "changed: GOPROXY" "the report names the allowlisted Go setting that changed"
check "$(placement "$output" "*proxy.example.invalid*")" "outside" "the report never prints a changed setting's value"
run_gate release
in_fake_home go env -u GOPROXY
for setting in node-options=--require=/nonexistent script-shell=/nonexistent/shell shell-emulator=true; do
  in_fake_home pnpm config set --global "$setting" >/dev/null
  run_gate_in_environment HOME="$fake_home" -- gate --ff-only --checks self-test
  check "$status" "1" "a gate is refused when pnpm's ${setting%%=*} is set"
  contains "$output" "pnpm's effective settings ${setting%%=*}, from its user, global or project configuration" \
    "the refusal names pnpm's ${setting%%=*}"
  check "$(placement "$output" "*nonexistent*")" "outside" "the refusal never prints the value of pnpm's ${setting%%=*}"
  in_fake_home pnpm config delete --global "${setting%%=*}" >/dev/null
done
run_gate_in_environment HOME="$fake_home" -- gate --ff-only --checks self-test
check "$status" "0" "a gate passes once the user-level settings are back to their defaults"
check "$(count_matching '^go environment in [.]: GOVERSION=go[0-9.]+ GOTOOLCHAIN=[^ ]+ GOFLAGS= GOWORK= GOENV=.* changed: none$')" "1" \
  "the report prints the effective Go settings"
check "$(count_matching '^node environment: node v[0-9.]+, pnpm [0-9.]+, pnpm node-options, script-shell and shell-emulator: defaults$')" "1" \
  "the report prints the effective Node and pnpm settings"
run_gate release

parse_with_gate() {
  (
    source "$gate_script"
    "$@"
  )
}

check "$(printf '%s\n' "Now drawing from 'AC Power'" " -InternalBattery-0 (id=1)	100%; charged" | parse_with_gate power_from_pmset_batt)" \
  "mains" "pmset reporting AC power reads as mains"
check "$(printf '%s\n' "Now drawing from 'Battery Power'" | parse_with_gate power_from_pmset_batt)" "battery" \
  "pmset reporting battery power reads as battery"
check "$(printf '%s\n' "Now drawing from 'UPS Power'" | parse_with_gate power_from_pmset_batt)" "unknown" \
  "another pmset power source reads as unknown"
check "$(printf '' | parse_with_gate power_from_pmset_batt)" "unknown" "missing pmset output reads as unknown"
check "$(printf '0\n1\n' | parse_with_gate power_from_online_values)" "mains" "an online power supply reads as mains"
check "$(printf '0\n0\n' | parse_with_gate power_from_online_values)" "battery" "only offline power supplies read as battery"
check "$(printf '' | parse_with_gate power_from_online_values)" "unknown" "no power supply reads as unknown"
check "$(printf '{ 3.35 4.18 4.46 }\n' | parse_with_gate load_from_fields)" "3.35 4.18 4.46" "the macOS load averages are read"
check "$(printf '0.52 0.58 0.59 1/389 12345\n' | parse_with_gate load_from_fields)" "0.52 0.58 0.59" "the Linux load averages are read"
check "$(printf '{ 3,35 4,18 4,46 }\n' | parse_with_gate load_from_fields)" "unknown" "unreadable load averages read as unknown"
check "$(printf '' | parse_with_gate load_from_fields)" "unknown" "missing load averages read as unknown"
power_log_sample="$(
  printf '%s\n' \
    '2026-11-16 09:59:59 +0300 Sleep               	Entering Sleep state due to '"'"'Idle Sleep'"'"' Using Batt (Charge:90%) 60 secs' \
    '2026-11-16 10:00:05 +0300 Assertions          	Summary- [System: DeclUser] Using AC(Charge: 90)' \
    '2026-11-16 10:05:00 +0300 Assertions          	Summary- [System: DeclUser] Using BATT (Charge:89%)' \
    '2026-11-16 10:06:00 +0300 Sleep               	Entering Sleep state due to '"'"'Clamshell Sleep'"'"' Using AC (Charge:89%) 30 secs' \
    '2026-11-16 10:20:01 +0300 Sleep               	Entering Sleep state due to '"'"'Idle Sleep'"'"' Using Batt (Charge:88%) 60 secs'
)"
check "$(printf '%s\n' "$power_log_sample" | parse_with_gate run_fields_from_power_log '2026-11-16 10:00:00' '2026-11-16 10:04:59')" \
  "battery-during-run: no; sleep: no" "a run on mains without sleep reads as no battery and no sleep"
check "$(printf '%s\n' "$power_log_sample" | parse_with_gate run_fields_from_power_log '2026-11-16 10:00:00' '2026-11-16 10:05:30')" \
  "battery-during-run: yes; sleep: no" "a battery entry inside the run reads as battery during the run"
check "$(printf '%s\n' "$power_log_sample" | parse_with_gate run_fields_from_power_log '2026-11-16 10:05:30' '2026-11-16 10:20:00')" \
  "battery-during-run: no; sleep: yes" "a sleep entry inside the run reads as sleep, entries outside it are ignored"
check "$(printf 'garbage\n' | parse_with_gate run_fields_from_power_log '2026-11-16 10:00:00' '2026-11-16 10:20:00')" \
  "battery-during-run: no; sleep: no" "a readable power log without entries in the run reads as no battery and no sleep"

tagged_docs_list="$(awk '/^docs_only_checks=\(/ { inside = 1; next } inside && /^\)/ { exit } inside' "$source_gate" |
  sed -e 's/^  //' -e 's/^"\(.*\)"$/\1/' -e "s/^'\\(.*\\)'\$/\\1/")"

run_unchecked bash "$gate_script" list --scope full

check "$status" "0" "list prints the full scope"
check "$(printf '%s\n' "$output" | cut -d'|' -f3-)" "$(printf '%s\n' "$tagged_full_list" | cut -d'|' -f2-)" \
  "list --scope full prints exactly the entries of the gate's full list in order"
check "$(paste -d'|' <(printf '%s\n' "$tagged_full_list" | cut -d'|' -f1) <(printf '%s\n' "$output" | cut -d'|' -f1) | LC_ALL=C sort -u | tr '\n' ' ')" \
  "A|backend-tests B|backend-checks C|frontend-checks e2e|e2e pre|pre " "list gives each entry of the full list the CI job of its lane"

run_unchecked bash "$gate_script" list --scope docs

check "$status" "0" "list prints the docs scope"
check "$(printf '%s\n' "$output" | cut -d'|' -f3-)" "$tagged_docs_list" "list --scope docs prints exactly the entries of the Markdown-only list in order"
check "$(printf '%s\n' "$output" | cut -d'|' -f1 | tr '\n' ' ')" "pre docs-checks docs-checks docs-checks docs-checks " \
  "list maps the Markdown-only list to pre and the docs-checks job"

job_entries_without_pre() {
  local job
  for job in "$@"; do
    bash "$gate_script" list --job "$job" | awk -F'|' '$1 != "pre"' | cut -d'|' -f3-
  done
}

full_jobs_cover="$(job_entries_without_pre backend-tests backend-checks frontend-checks e2e | LC_ALL=C sort)"
docs_jobs_cover="$(job_entries_without_pre docs-checks | LC_ALL=C sort)"

check "$full_jobs_cover" "$(printf '%s\n' "$tagged_full_list" | awk -F'|' '$1 != "pre"' | cut -d'|' -f2- | LC_ALL=C sort)" \
  "the full scope's CI jobs together run every entry of the full list except pre exactly once"
check "$docs_jobs_cover" "$(printf '%s\n' "$tagged_docs_list" | awk 'NR > 1' | LC_ALL=C sort)" \
  "the docs-checks job runs every entry of the Markdown-only list except pre exactly once"

first_entry_jobs=""
pre_counts=""
for job in backend-tests backend-checks frontend-checks e2e docs-checks; do
  job_list="$(bash "$gate_script" list --job "$job")"
  first_entry_jobs="$first_entry_jobs$job=$(printf '%s\n' "$job_list" | awk -F'|' 'NR == 1 { print $1 }') "
  pre_counts="$pre_counts$job=$(printf '%s\n' "$job_list" | awk -F'|' '$1 == "pre" { found++ } END { print found + 0 }') "
done

check "$first_entry_jobs" "backend-tests=pre backend-checks=pre frontend-checks=pre e2e=e2e docs-checks=pre " \
  "pre runs first in each job that builds bin/ and in no other"
check "$pre_counts" "backend-tests=1 backend-checks=1 frontend-checks=1 e2e=0 docs-checks=1 " "pre runs once in each job that builds bin/"

run_unchecked bash "$gate_script" list --scope full --job docs-checks

check "$status" "1" "list refuses a job of another scope"

rewritten_with_gate() {
  (
    source "$gate_script"
    ci_load_scope "$1"
    shard_number="$2"
    shard_packages="$3"
    base_commit="$4"
    index=0
    while [[ "$index" -lt "$ci_entry_count" ]]; do
      if [[ "${ci_entry_rules[index]}" == "$5" ]]; then
        ci_rewritten_command "$index"
        printf '%s\n' "$ci_command"
      fi
      index=$((index + 1))
    done
  )
}

range_base="$(in_repo rev-parse main)"

go_rewrite="$(rewritten_with_gate full "" "ovc/backend/internal/api ovc/backend/internal/core" "" go-packages)"
full_range_rewrite="$(rewritten_with_gate full "" "" "$range_base" history-range)"
docs_range_rewrite="$(rewritten_with_gate docs "" "" "$range_base" history-range)"
e2e_rewrites=""
for shard in 1 2 3 4 5 6 7 8 9 10 11 12; do
  e2e_rewrites="$e2e_rewrites$(rewritten_with_gate full "$shard" "" "" e2e-shard)"$'\n'
done

check "$go_rewrite" "../tools/dev-env.sh go test -race -count=1 ovc/backend/internal/api ovc/backend/internal/core" \
  "the Go test entry gets the shard's package list in place of ./..."
check "$full_range_rewrite" "bin/gitleaks git --log-opts=$range_base..HEAD --redact --no-banner --config .gitleaks.toml ." \
  "the staged Gitleaks scan of the full scope becomes a scan of the base..HEAD range"
check "$docs_range_rewrite" "$full_range_rewrite" "the staged Gitleaks scan of the docs scope becomes the same range scan"
expected_e2e_rewrites=""
for shard in 1 2 3 4 5 6 7 8 9 10 11 12; do
  expected_e2e_rewrites="$expected_e2e_rewrites../tools/dev-env.sh pnpm e2e --max-failures=10 --trace=off --workers=2 --shard=$shard/12"$'\n'
done

check "$e2e_rewrites" "$expected_e2e_rewrites" \
  "the twelve end-to-end shards run the end-to-end entry with two workers and Playwright's own --shard=k/12 over every project"
check "$(printf '%s' "$e2e_rewrites" | grep -c -e '--project' || true)" "0" \
  "no end-to-end shard names a project, so a project or spec group a candidate adds is still covered"
check "$(parse_with_gate ci_job_shards e2e)|$(parse_with_gate ci_job_shards backend-tests)" "12|3" \
  "the end-to-end job has twelve shards and the backend test job three, from the CI job table"

candidate="$work/candidate"
calls="$work/dev-env-calls"
shard_packages_file="$work/shard-packages"

candidate_git() {
  git -C "$candidate" "$@"
}

run_candidate_job() {
  local assignments=()
  while [[ "$1" != -- ]]; do
    assignments+=("$1")
    shift
  done
  shift
  set +e
  output="$(env ${assignments[@]+"${assignments[@]}"} bash "$gate_script" run-job "$@" --repo "$candidate" 2>&1)"
  status=$?
  set -e
}

tool_binaries_failure="$work/tool-binaries-fail"
repository_package_manager="$(python3 -I -c 'import json, sys; print(json.load(open(sys.argv[1]))["packageManager"])' "$own_repo/frontend/package.json")"
mkdir -p "$candidate/backend/internal/api" "$candidate/backend/internal/store" "$candidate/tools" "$candidate/frontend"
candidate_git init --quiet -b main
candidate_git config user.name "Merge gate check"
candidate_git config user.email "merge-gate-check@example.invalid"
candidate_git config commit.gpgsign false
printf 'module ovc/backend\n\ngo 1.21\n' >"$candidate/backend/go.mod"
printf 'package api\n' >"$candidate/backend/internal/api/api.go"
cat >"$candidate/backend/internal/api/partition_test.go" <<'GO'
package api

import (
    "os"
    "testing"
)

func TestAlpha(t *testing.T) {
    t.Run("Zulu", func(t *testing.T) {})
    if os.Getenv("FAIL_PART") == "first" { t.Fatal("first partition failure") }
}

func TestLimit(t *testing.T) {}
func TestMiddle(t *testing.T) {}
func Test_Outside(t *testing.T) {}

func TestZulu(t *testing.T) {
    t.Run("Alpha", func(t *testing.T) {})
    if os.Getenv("FAIL_PART") == "second" { t.Fatal("second partition failure") }
}
GO
printf 'package store\n' >"$candidate/backend/internal/store/store.go"
printf '%s\n' '#!/usr/bin/env bash' \
  "printf '%s|%s|%s|%s|%s\\n' \"\${GITHUB_ENV-unset}\" \"\${GITHUB_PATH-unset}\" \"\${GITHUB_OUTPUT-unset}\" \"\${GITHUB_STEP_SUMMARY-unset}\" \"\$*\" >>\"$calls\"" \
  'if [[ "$1" == go && "$2" == test ]]; then exec "$@" -v; fi' \
  >"$candidate/tools/dev-env.sh"
printf '#!/usr/bin/env bash\n[[ ! -e "%s" ]]\n' "$tool_binaries_failure" >"$candidate/tools/check-tool-binaries.sh"
printf '{\n  "name": "candidate",\n  "private": true,\n  "packageManager": "%s"\n}\n' "$repository_package_manager" >"$candidate/frontend/package.json"
mkdir -p "$candidate/tools/docs"
cp "$candidate/frontend/package.json" "$candidate/tools/docs/package.json"
mkdir -p "$candidate/bin"
printf '%s\n' '#!/usr/bin/env bash' "printf 'gitleaks %s\\n' \"\$*\" >>\"$calls\"" >"$candidate/bin/gitleaks"
chmod +x "$candidate/tools/dev-env.sh" "$candidate/tools/check-tool-binaries.sh" "$candidate/bin/gitleaks"
printf 'go.work\n' >"$candidate/.gitignore"
for package_dir in frontend tools/docs; do
  pnpm --dir "$candidate/$package_dir" --version >/dev/null
  pnpm --dir "$candidate/$package_dir" config list --json >/dev/null
done
candidate_git add -A
candidate_git commit --quiet -m "Add the candidate's base"
sed 's|go test -race -count=1 ./[.][.][.]|go test -count=1 -run Candidate ./...|' "$source_gate" >"$candidate/tools/merge-gate.sh"
candidate_git add -- tools/merge-gate.sh
candidate_git commit --quiet -m "Edit the candidate's gate script"
candidate_base="$(candidate_git rev-parse HEAD~1)"
printf 'ovc/backend/internal/api\n' >"$shard_packages_file"
: >"$calls"

run_candidate_job GITHUB_ENV="$work/github-env" GITHUB_PATH="$work/github-path" GITHUB_OUTPUT="$work/github-output" \
  GITHUB_STEP_SUMMARY="$work/github-summary" -- backend-tests --shard 1/3 --packages "$shard_packages_file"

check "$status" "0" "run-job passes the backend test shard of a candidate whose own gate script differs"
api_call="unset|unset|unset|unset|go test -race -count=1"
check "$(cat "$calls")" "$api_call -run ^Test[A-L] ovc/backend/internal/api
$api_call -skip ^Test[A-L] ovc/backend/internal/api" \
  "the API shard runs complementary selections with race detection and without step files"
check "$(count_matching '^exit 0: [0-9]+[.][0-9] s: backend: [.][.]/tools/dev-env[.]sh go test -race -count=1 -(run|skip) .* ovc/backend/internal/api$')" "2" \
  "run-job reports each API partition with status and seconds"
contains "$output" "candidate: $(candidate_git rev-parse HEAD)" "run-job names the candidate commit"
contains "$output" "candidate checkout after the job: unchanged" "run-job confirms the candidate checkout did not change"
contains "$output" "result: passed" "run-job reports the passed job"
check "$(count_matching '^exit 0: [0-9]+[.][0-9] s: [.]: tools/check-tool-binaries[.]sh$')" "1" \
  "run-job checks the pinned tools in bin/ before the backend test shard"

api_passes() {
  awk '$1 == "---" && $2 == "PASS:" { print $3 }' | LC_ALL=C sort
}

all_api="$(go -C "$candidate/backend" test -race -count=1 -v ovc/backend/internal/api)"
expected_api="$(api_passes <<<"$all_api")"
check "$(wc -l <<<"$expected_api" | tr -d ' ')" "7" "the unsplit fixture ran five tests and two subtests"
check "$(api_passes <<<"$output")" "$expected_api" "the API partitions cover each test and subtest exactly once"

for part in first second; do
  : >"$calls"
  run_candidate_job "FAIL_PART=$part" -- backend-tests --shard 1/3 --packages "$shard_packages_file"

  check "$status" "1" "the $part partition can fail the job"
  contains "$output" "$part partition failure" "the $part test failure reaches the job log"
  if [[ "$part" == first ]]; then
    check "$(cat "$calls")" "$api_call -run ^Test[A-L] ovc/backend/internal/api" "the second partition never starts after failure"
    contains "$output" "not run: backend: ../tools/dev-env.sh go test -race -count=1 -skip" "the skipped command is reported"
  else
    contains "$output" "result: failed: backend: ../tools/dev-env.sh go test -race -count=1 -skip" "the job identifies the second partition"
  fi
done

: >"$calls"
: >"$tool_binaries_failure"

run_candidate_job -- docs-checks --base "$candidate_base"

rm "$tool_binaries_failure"
check "$status" "1" "run-job fails a job whose first entry fails"
contains "$output" "pnpm settings directory: tools/docs" "run-job probes the documentation job in the documentation package"
contains "$output" "candidate checkout after the job: unchanged" "the failed documentation job leaves the candidate clean"
check "$(count_matching '^exit 1: [0-9]+[.][0-9] s: [.]: tools/check-tool-binaries[.]sh$')" "1" "run-job reports the failed entry"
contains "$output" "not run: .: pnpm --dir tools/docs install --frozen-lockfile" "run-job stops at the first failure"
contains "$output" "not run: .: bin/gitleaks git --log-opts=$candidate_base..HEAD --redact --no-banner --config .gitleaks.toml ." \
  "run-job lists the staged Gitleaks scan as a scan of the base..HEAD range"
contains "$output" "result: failed: .: tools/check-tool-binaries.sh" "run-job names the failed entry in its result"

printf 'untracked\n' >"$candidate/untracked.txt"

run_candidate_job -- backend-tests --shard 1/3 --packages "$shard_packages_file"

rm "$candidate/untracked.txt"
check "$status" "1" "run-job refuses a candidate checkout with an untracked file"
contains "$output" "the candidate checkout $candidate has unstaged, staged or untracked changes" "the refusal names the unclean candidate"
check "$(cat "$calls")" "" "a refused job runs no entry"

printf 'changed\n' >>"$candidate/backend/internal/api/api.go"

run_candidate_job -- backend-tests --shard 1/3 --packages "$shard_packages_file"

printf 'package api\n' >"$candidate/backend/internal/api/api.go"
check "$status" "1" "run-job refuses a candidate checkout with an unstaged change"
check "$(cat "$calls")" "" "a job refused for an unstaged change runs no entry"

printf 'go 1.21\n' >"$candidate/go.work"

run_candidate_job -- backend-tests --shard 1/3 --packages "$shard_packages_file"

rm "$candidate/go.work"
check "$status" "1" "run-job refuses an ignored workspace file in the candidate checkout"
contains "$output" "go.work exists in the checkout" "the refusal names the ignored file"
check "$(cat "$calls")" "" "a job refused for an ignored file runs no entry"

for name in GOFLAGS GOWORK GOENV GOTOOLCHAIN GOPACKAGESDRIVER NODE_OPTIONS E2E_HARNESS_GATE_RUN_LOCK_FD BASH_ENV ENV SHELLOPTS \
  BASHOPTS GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES GIT_NAMESPACE \
  GIT_SHALLOW_FILE GIT_REPLACE_REF_BASE GIT_NO_REPLACE_OBJECTS; do
  run_candidate_job "$name=$(environment_value "$name")" -- backend-tests --shard 1/3 --packages "$shard_packages_file"

  check "$status" "1" "run-job refuses to start with $name exported"
  contains "$output" "$name set in the gate's environment" "the run-job refusal names $name"
  check "$(cat "$calls")" "" "a job refused for $name runs no entry"
done

for name in npm_config_ignore_scripts pnpm_config_node_options GIT_CONFIG_COUNT BASH_FUNC_x; do
  run_candidate_job "$name=x" -- backend-tests --shard 1/3 --packages "$shard_packages_file"

  check "$status" "1" "run-job refuses to start with $name exported"
  contains "$output" "$name set in the gate's environment" "the run-job refusal names $name"
done

run_candidate_job -- backend-tests --shard 1/3

check "$status" "1" "run-job refuses a backend test shard without its package list"
contains "$output" "needs --packages" "the refusal names the missing package list"

run_candidate_job -- backend-tests --shard 4/3 --packages "$shard_packages_file"

check "$status" "1" "run-job refuses a backend test shard outside the three shards"

run_candidate_job -- e2e --shard 13/12

check "$status" "1" "run-job refuses an end-to-end shard outside the twelve shards"

run_candidate_job -- backend-checks

check "$status" "1" "run-job refuses a job with a range scan and no base"
contains "$output" "needs --base" "the refusal names the missing base"

printf 'ovc/backend/internal/missing\n' >"$shard_packages_file"

run_candidate_job -- backend-tests --shard 1/3 --packages "$shard_packages_file"

check "$status" "1" "run-job refuses a package list that names a package go list does not list"
contains "$output" "which go list ./... does not list" "the refusal names the unlisted package"
check "$(cat "$calls")" "" "a job refused for its package list runs no entry"

run_candidate_job -- backend-tests --entry 1

check "$status" "0" "run-job --entry 1 of backend-tests runs only the pinned-tool check, without a shard"
check "$(count_matching '^exit [0-9]+: ')" "1" "run-job --entry runs exactly the selected entry"
contains "$output" "entry: 1" "run-job names the selected entry"

run_candidate_job -- backend-tests --entry 2 --packages "$shard_packages_file"

check "$status" "1" "run-job --entry 2 of backend-tests still needs its shard"
contains "$output" "needs --shard N/3" "the refusal names the missing shard"

: >"$calls"

run_candidate_job -- backend-checks --entry 2

check "$status" "0" "run-job --entry 2 of backend-checks runs the plain Gitleaks scan without a base"
check "$(cat "$calls")" "gitleaks git --redact --no-banner --config .gitleaks.toml ." \
  "run-job --entry 2 of backend-checks runs only the plain Gitleaks scan after the pinned-tool check"

: >"$calls"

run_candidate_job -- backend-checks --entry 2 --base "$candidate_base"

check "$status" "1" "run-job refuses --base for a selected entry without a range scan"
contains "$output" "takes no --base" "the refusal names the base the entry does not use"
check "$(cat "$calls")" "" "a job refused for an unused base runs no entry"

run_candidate_job -- docs-checks --entry 6 --base "$candidate_base"

check "$status" "1" "run-job refuses an entry beyond the job's list"
contains "$output" "--entry needs N from 1 to 5" "the refusal names the entries of the job"

fixtures="$own_repo/tools/testdata/ci-runs"
ci_repo="$work/ci-repo"
ci_lock="$work/ci-lock"
ci_lock_file="$ci_lock/merge-gate.lock"
ci_log="$ci_lock/merge-gate.log"
run_url="https://github.com/klukashka/ovc/actions/runs/"
runs_count=0

ci_git() {
  git -C "$ci_repo" "$@"
}

run_ci_gate() {
  set +e
  output="$(env -u XDG_CONFIG_HOME bash "$gate_script" "$@" --repo "$ci_repo" --lock-dir "$ci_lock" 2>&1)"
  status=$?
  set -e
}

ci_lock_field() {
  sed -n "s/^$1=//p" "$ci_lock_file"
}

ci_lock_state() {
  if [[ -e "$ci_lock_file" ]]; then
    ci_lock_field state
  else
    echo released
  fi
}

set_ci_lock_field() {
  awk -v key="$1" -v value="$2" -F= '$1 == key { print key "=" value; next } { print }' "$ci_lock_file" >"$ci_lock/rewritten"
  chmod 600 "$ci_lock/rewritten"
  mv "$ci_lock/rewritten" "$ci_lock_file"
}

ci_commit_file() {
  mkdir -p "$(dirname "$ci_repo/$1")"
  printf '%s\n' "$2" >"$ci_repo/$1"
  ci_git add -- "$1"
  ci_git commit --quiet -m "$3"
}

ci_branch() {
  ci_git switch --quiet main
  ci_git switch --quiet -c "$1" "${2:-main}"
}

edit_json() {
  python3 -I -c '
import json
import sys

path = sys.argv[1]
with open(path, encoding="utf-8") as handle:
    data = json.load(handle)
extra = json.loads(sys.argv[3]) if len(sys.argv) > 3 else None
exec(sys.argv[2])
with open(path, "w", encoding="utf-8") as handle:
    json.dump(data, handle)
' "$@"
}

history_entry() {
  python3 -I -c '
import json
import sys

attempt = int(sys.argv[5])
conclusion = None if sys.argv[4] == "null" else sys.argv[4]
print(json.dumps({"id": int(sys.argv[1]), "display_title": sys.argv[2], "status": sys.argv[3], "conclusion": conclusion,
                  "run_attempt": attempt, "head_sha": sys.argv[6], "event": "workflow_dispatch", "path": ".github/workflows/gate.yml",
                  "repository": {"full_name": "klukashka/ovc"}}))
' "$@"
}

seal_runs() {
  parse_with_gate ci_python sums folder="$1" >/dev/null
}

new_runs_folder() {
  runs_count=$((runs_count + 1))
  runs="$work/runs-$runs_count"
  mkdir -p "$runs"
}

fill_runs() {
  local kind="$1" id="$2" commit="$3" head_sha="$4" series="${5:-}" name
  for name in run jobs; do
    sed -e "s/@RUN_ID@/$id/g" -e "s/@CANDIDATE@/$commit/g" -e "s/@MAIN@/$head_sha/g" -e "s/@SERIES@/$series/g" \
      "$fixtures/$kind/$name.json" >"$runs/$name.json"
  done
  python3 -I -c '
import json
import sys

with open(sys.argv[1], encoding="utf-8") as handle:
    run = json.load(handle)
with open(sys.argv[2], "w", encoding="utf-8") as handle:
    json.dump({"total_count": 1, "workflow_runs": [run]}, handle)
' "$runs/run.json" "$runs/history.json"
  printf 'run=%s\ncommit=%s\nhead_sha=%s\nlogs=no\ntime=2026-11-27T09:20:00Z\n' "$id" "$commit" "$head_sha" >"$runs/fetch.txt"
}

make_runs() {
  new_runs_folder
  fill_runs "$@"
  seal_runs "$runs"
}

add_history() {
  edit_json "$runs/history.json" 'data["workflow_runs"].append(extra); data["total_count"] += 1' "$1"
}

add_claimed_run() {
  mkdir -p "$runs/claims"
  printf '%s\n' "$2" >"$runs/claims/run-$1.json"
}

add_base_history() {
  local base="$1" entry entries=""
  shift
  for entry in "$@"; do
    entries="$entries${entries:+, }$entry"
  done
  mkdir -p "$runs/bases"
  printf '{"total_count": %s, "workflow_runs": [%s]}\n' "$#" "$entries" >"$runs/bases/$base.json"
}

make_declared_runs() {
  local id="$1" commit="$2" base="$3" failed_job="$4" log_text="$5" conclusion="${6:-failure}"
  new_runs_folder
  fill_runs full "$id" "$commit" "$base"
  edit_json "$runs/run.json" 'data["conclusion"] = extra' "\"$conclusion\""
  edit_json "$runs/jobs.json" 'next(job for job in data["jobs"] if job["name"] == extra)["conclusion"] = "failure"' "\"$failed_job\""
  sed -i.bak 's/^logs=no$/logs=yes/' "$runs/fetch.txt"
  rm -f "$runs/fetch.txt.bak"
  mkdir -p "$runs/logs"
  python3 -I -c '
import sys
import zipfile

with zipfile.ZipFile(sys.argv[1], "w") as archive:
    archive.writestr("5_tests.txt", sys.argv[2])
    archive.writestr("tests/4_Run the tests.txt", sys.argv[2])
' "$runs/logs/run-$id.zip" "$log_text"
  parse_with_gate ci_python extract zip="$runs/logs/run-$id.zip" destination="$runs/logs/run-$id"
  seal_runs "$runs"
}

infrastructure_log="2026-12-03T10:00:00.0000000Z The runner has received a shutdown signal and lost its connection"
go_failure_log="2026-12-03T10:00:00.0000000Z --- FAIL: TestChatSearchTimeout (2.10s)"
playwright_failure_log="2026-12-03T10:00:00.0000000Z   1) [chromium] › e2e/chat.spec.ts:10:3 › chat › sends a message ──────────"

ci_refuses() {
  local label="$1" wanted="$2" file="$3" code="$4"
  make_runs full 6100 "$ci_candidate" "$ci_main"
  edit_json "$runs/$file" "$code"
  seal_runs "$runs"

  run_ci_gate ci --ff-only --change fix/ci-full --runs "$runs"

  check "$status|$(ci_lock_state)" "1|dispatched" "ci refuses $label and leaves the claim held"
  contains "$output" "$wanted" "the refusal of $label names it"
}

remove_log_lines() {
  grep -v -F -e "$1" "$ci_log" >"$ci_lock/log-rewritten" || true
  chmod 600 "$ci_lock/log-rewritten"
  mv "$ci_lock/log-rewritten" "$ci_log"
}

mkdir -p "$ci_repo"
ci_git init --quiet -b main
ci_git config user.name "Merge gate check"
ci_git config user.email "merge-gate-check@example.invalid"
ci_git config commit.gpgsign false
ci_commit_file tools/run.sh "echo run" "Add a script"
ci_old_main="$(ci_git rev-parse HEAD)"
ci_commit_file docs/guide.md "guide" "Add the guide"
ci_main="$(ci_git rev-parse HEAD)"
ci_git update-ref refs/remotes/origin/main "$ci_main"

check "$(parse_with_gate ci_jobs | tr '\n' ' ')" "validate prepare backend-tests backend-checks frontend-checks e2e docs-checks evidence gate " \
  "ci-jobs lists every job key of gate.yml from the CI job table"

for scope in full docs; do
  fixture_jobs="$(python3 -I -c '
import json
import sys

with open(sys.argv[1], encoding="utf-8") as handle:
    jobs = json.loads(handle.read().replace("@RUN_ID@", "1"))["jobs"]
print("\n".join(sorted(job["name"] + "|" + job["conclusion"] for job in jobs)))
' "$fixtures/$scope/jobs.json")"
  check "$fixture_jobs" "$(parse_with_gate ci_expected_jobs "$scope" | LC_ALL=C sort)" \
    "the expected $scope job set equals the names and conclusions of the committed $scope-run fixture"
done
check "$(parse_with_gate ci_expected_jobs full | awk 'END { print NR }')|$(parse_with_gate ci_expected_jobs full | grep -c '|success$')" "22|20" \
  "a full run lists 22 jobs and executes 20"

run_unchecked bash "$gate_script" ci-matrix --scope full

check "$status|$output" '0|{"backend-tests":[1,2,3],"e2e":[1,2,3,4,5,6,7,8,9,10,11,12],"jobs":["backend-checks","frontend-checks"]}' \
  "ci-matrix prints the full scope's shards and unsharded jobs as compact JSON"

run_unchecked bash "$gate_script" ci-matrix --scope docs

check "$status|$output" '0|{"backend-tests":[],"e2e":[],"jobs":["docs-checks"]}' "ci-matrix prints the docs scope"

run_unchecked bash "$gate_script" ci-matrix --scope change --jobs e2e:3,backend-checks,backend-tests,e2e:11

check "$status|$output" '0|{"backend-tests":[1,2,3],"e2e":[3,11],"jobs":["backend-checks"]}' \
  "ci-matrix filters the change scope by --jobs, a sharded name alone meaning all its shards"

for jobs in e2e:13 nope backend-checks:1 e2e,e2e:2 e2e:2,e2e:2 'e2e;x' validate; do
  run_unchecked bash "$gate_script" ci-matrix --scope change --jobs "$jobs"

  check "$status" "1" "ci-matrix refuses the --jobs list $jobs"
done

run_unchecked bash "$gate_script" ci-matrix --scope change

check "$status" "1" "ci-matrix refuses the change scope without --jobs"

matrix_shards="$(bash "$gate_script" ci-matrix --scope full | python3 -I -c '
import json
import sys

matrix = json.load(sys.stdin)
print(" ".join(name + " (" + str(shard) + ")" for name in ("backend-tests", "e2e") for shard in matrix[name]))
')"
expected_shards="$(parse_with_gate ci_expected_jobs full | sed -n 's/^\(.* ([0-9]*)\)|success$/\1/p' | paste -sd ' ' -)"

check "$matrix_shards" "$expected_shards" "ci-matrix and the expected full job set share their shard constants"

fetch_out="$work/fetch-out"
fake_commit="0123456789abcdef0123456789abcdef01234567"
gh_variables="GH_TOKEN GH_HOST GH_REPO GH_CONFIG_DIR GH_ENTERPRISE_TOKEN GH_DEBUG GITHUB_TOKEN GITHUB_ENTERPRISE_TOKEN XDG_CONFIG_HOME"
without_gh_variables=()
for name in $gh_variables; do
  without_gh_variables+=(-u "$name")
done
for name in $gh_variables; do
  run_unchecked env "${without_gh_variables[@]}" PATH=/usr/bin:/bin "$name=x" bash "$gate_script" ci-fetch --run 1 --commit "$fake_commit" --out "$fetch_out"

  check "$status" "1" "ci-fetch refuses $name in its environment"
  contains "$output" "$name set in the environment would change which host" "the refusal names $name before gh is resolved"
  check "$(test -e "$fetch_out" && echo created || echo absent)" "absent" "ci-fetch refused for $name creates no folder"
done

run_unchecked env "${without_gh_variables[@]}" PATH=/usr/bin:/bin bash "$gate_script" ci-fetch --run 12a --commit "$fake_commit" --out "$fetch_out"

check "$status" "1" "ci-fetch refuses a run ID that is not digits"
contains "$output" "is not a run ID" "the refusal names the run ID"

run_unchecked env "${without_gh_variables[@]}" PATH=/usr/bin:/bin bash "$gate_script" ci-fetch --run 1 --commit ABC --out "$fetch_out"

check "$status" "1" "ci-fetch refuses a commit that is not a full lower-case hash"
contains "$output" "is not a full lower-case commit hash" "the refusal names the commit"

mkdir -p "$fetch_out"
printf 'kept\n' >"$fetch_out/kept.txt"

run_unchecked env "${without_gh_variables[@]}" PATH=/usr/bin:/bin bash "$gate_script" ci-fetch --run 1 --commit "$fake_commit" --out "$fetch_out"

check "$status" "1" "ci-fetch refuses an output folder that is not empty"
contains "$output" "is not empty" "the refusal names the non-empty folder"

ln -s "$work/elsewhere" "$work/fetch-link"

run_unchecked env "${without_gh_variables[@]}" PATH=/usr/bin:/bin bash "$gate_script" ci-fetch --run 1 --commit "$fake_commit" --out "$work/fetch-link"

check "$status" "1" "ci-fetch refuses an output folder that is a link"
contains "$output" "is a link" "the refusal names the linked folder"

mkdir -p "$work/zip-source"
python3 -I -c '
import sys
import zipfile

with zipfile.ZipFile(sys.argv[1], "w") as archive:
    archive.writestr("1_evidence.txt", "line\n")
    archive.writestr("../escape.txt", "outside\n")
' "$work/zip-source/unsafe.zip"

run_unchecked parse_with_gate ci_python extract zip="$work/zip-source/unsafe.zip" destination="$work/zip-out"

check "$status" "1" "the log extraction refuses an archive with a .. path"
contains "$output" "unsafe path" "the refusal names the unsafe path"
check "$(test -e "$work/escape.txt" && echo written || echo absent)" "absent" "nothing is written outside the extraction folder"

ci_branch fix/ci-two
ci_commit_file tools/run.sh "echo two" "First of two commits"
ci_commit_file tools/run.sh "echo two again" "Second of two commits"
ci_git switch --quiet main

run_ci_gate claim --ff-only --change fix/ci-two --change-id fix/ci-two

check "$status|$(ci_lock_state)" "1|released" "claim refuses a two-commit branch and takes no lock"
contains "$output" "more than one commit beyond" "the refusal names the extra commit"

ci_branch fix/ci-old "$ci_old_main"
ci_commit_file tools/run.sh "echo old" "Change the script on the old main"
ci_git switch --quiet main

run_ci_gate claim --ff-only --change fix/ci-old --change-id fix/ci-old

check "$status|$(ci_lock_state)" "1|released" "claim refuses a branch whose parent is not main"
contains "$output" "is not based on $ci_main" "the refusal names main's tip"

run_ci_gate claim --ff-only --change fix/ci-old --change-id fix/other

check "$status" "1" "claim refuses a branch that is neither the change ID nor a rebuild of it"

ci_branch fix/ci-full
mkdir -p "$ci_repo/knowledge/reviews"
ci_git rm --quiet tools/run.sh
printf '| row | after-fix | %s7001 failed once |\n' "$run_url" >"$ci_repo/knowledge/reviews/slice-10-known-limitations.md"
mkdir -p "$ci_repo/tools"
printf 'echo full\n' >"$ci_repo/tools/run.sh"
ci_git add -A
ci_git commit --quiet -m "Change the script with a known-limitations row"
ci_candidate="$(ci_git rev-parse HEAD)"
ci_tree="$(ci_git rev-parse 'HEAD^{tree}')"
ci_git switch --quiet main
ci_git update-ref refs/remotes/origin/main "$ci_old_main"

run_ci_gate claim --ff-only --change fix/ci-full --change-id fix/ci-full

check "$status|$(ci_lock_state)" "1|released" "claim refuses while origin/main differs from main"
contains "$output" "origin/main (as last fetched) is $ci_old_main" "the refusal names origin/main"

ci_git update-ref refs/remotes/origin/main "$ci_main"

run_ci_gate claim --ff-only --change fix/ci-full --change-id fix/ci-full

check "$status" "0" "claim takes the lock for a one-commit candidate on main"
check "$(ci_lock_state)|$(ci_lock_field kind)|$(ci_lock_field change_id)|$(ci_lock_field head)|$(ci_lock_field tree)|$(ci_lock_field base)" \
  "dispatched|gate|fix/ci-full|$ci_candidate|$ci_tree|$ci_main" "claim writes state=dispatched with the change ID, kind, head, tree and base"
check "$(ci_lock_field common_dir)" "$(ci_git rev-parse --path-format=absolute --git-common-dir)" "the claimed lock names the repository's common folder"
check "$(file_mode "$ci_lock_file")" "600" "the claimed lock is readable only by the owner"
claim_line="$(grep '^claim: ' "$ci_log" | tail -n 1)"
contains "$claim_line" "change_id=fix/ci-full change=fix/ci-full kind=gate head=$ci_candidate tree=$ci_tree base=$ci_main patch_id=" \
  "claim appends a claim line with the change, the commits and the patch-id"
check "${claim_line##* }" "run=open" "a new claim line is open"

run_ci_gate claim --ff-only --change fix/ci-full --change-id fix/ci-full

check "$status" "1" "a second claim is refused while a claim is held"
contains "$output" "a claimed CI gate run of fix/ci-full" "the refusal names the claimed dispatch"
check "$(placement "$output" "*release it with merge-gate.sh release*")" "outside" "the refusal of a durable state does not suggest a plain release"

run_ci_gate release

check "$status|$(ci_lock_state)" "1|dispatched" "a plain release refuses a claimed dispatch"

for case_spec in \
  'repository.full_name|data["repository"]["full_name"] = "someone/ovc"' \
  'head_repository.full_name|data["head_repository"]["full_name"] = "fork/ovc"' \
  'path|data["path"] = ".github/workflows/other.yml"' \
  'event|data["event"] = "push"' \
  'head_branch|data["head_branch"] = "other"' \
  'head_sha|data["head_sha"] = "1111111111111111111111111111111111111111"' \
  'display_title|data["display_title"] = "gate full 2222222222222222222222222222222222222222"' \
  'triggering_actor.login|data["triggering_actor"]["login"] = "someone"'; do
  ci_refuses "a run whose ${case_spec%%|*} does not match" "has ${case_spec%%|*} " run.json "${case_spec#*|}"
done
ci_refuses "a run that is not completed" 'is "in_progress", not completed' run.json 'data["status"] = "in_progress"'
ci_refuses "a run at attempt 2" "it was re-run" run.json 'data["run_attempt"] = 2'
ci_refuses "a run that did not succeed" 'concluded "failure", not success' run.json 'data["conclusion"] = "failure"'
ci_refuses "a change run" "a change or evidence run is never a gate" run.json "data[\"display_title\"] = \"gate change $ci_candidate\""
ci_refuses "an evidence run" "a change or evidence run is never a gate" run.json "data[\"display_title\"] = \"gate evidence $ci_candidate after\""
ci_refuses "a docs run for a full-scope candidate" "has display_title \"gate docs $ci_candidate\", not \"gate full $ci_candidate\"" run.json \
  "data[\"display_title\"] = \"gate docs $ci_candidate\""
ci_refuses "a run with a missing job" "lacks the expected jobs e2e (3)" jobs.json \
  'data["jobs"] = [job for job in data["jobs"] if job["name"] != "e2e (3)"]; data["total_count"] -= 1'
ci_refuses "a run whose job set lacks the skipped evidence job" "lacks the expected jobs evidence" jobs.json \
  'data["jobs"] = [job for job in data["jobs"] if job["name"] != "evidence"]; data["total_count"] -= 1'
ci_refuses "a run with an extra job" "does not expect: extra" jobs.json \
  'data["jobs"].append(dict(data["jobs"][0], name="extra", id=1)); data["total_count"] += 1'
ci_refuses "a run whose skipped job ran" "docs-checks of the run" jobs.json \
  'next(job for job in data["jobs"] if job["name"] == "docs-checks")["conclusion"] = "success"'
ci_refuses "a run with a retried job" "it was retried" jobs.json \
  'next(job for job in data["jobs"] if job["name"] == "e2e (2)")["run_attempt"] = 2'
ci_refuses "a run with a job that did not succeed" 'e2e (3) of the run' jobs.json \
  'next(job for job in data["jobs"] if job["name"] == "e2e (3)")["conclusion"] = "failure"'
ci_refuses "a jobs list that is not completely read" "not completely read" jobs.json 'data["total_count"] += 1'
ci_refuses "attempt history that is not completely read" "not completely read" history.json 'data["total_count"] = 3'
ci_refuses "an earlier failed attempt without a row" "the earlier attempt ${run_url}7002 ended" history.json \
  "data[\"workflow_runs\"].append(dict(data[\"workflow_runs\"][0], id=7002, conclusion=\"failure\")); data[\"total_count\"] += 1"
ci_refuses "an earlier attempt still in progress" "the earlier attempt ${run_url}7003 is still \"in_progress\"" history.json \
  "data[\"workflow_runs\"].append(dict(data[\"workflow_runs\"][0], id=7003, status=\"in_progress\", conclusion=None)); data[\"total_count\"] += 1"
ci_refuses "an earlier attempt that names an unknown commit" "the earlier attempt ${run_url}7007 ended" history.json \
  "data[\"workflow_runs\"].append(dict(data[\"workflow_runs\"][0], id=7007, conclusion=\"cancelled\", display_title=\"gate full 3333333333333333333333333333333333333333\")); data[\"total_count\"] += 1"

make_runs full 6101 "$ci_candidate" "$ci_main"
printf 'tampered\n' >>"$runs/fetch.txt"

run_ci_gate ci --ff-only --change fix/ci-full --runs "$runs"

check "$status" "1" "ci refuses a fetched folder whose files differ from its SHA256SUMS"
contains "$output" "differs from its SHA256SUMS line" "the refusal names the changed file"

ci_patch="$(ci_git diff-tree -p "$ci_candidate^" "$ci_candidate" | ci_git patch-id --stable | awk '{ print $1 }')"
printf 'claim: time=2026-11-26T10:00:00Z change_id=fix/someone-else change=fix/someone-else kind=gate head=4444444444444444444444444444444444444444 tree=5555555555555555555555555555555555555555 base=%s patch_id=%s run=7004 ended=release\n' \
  "$ci_old_main" "$ci_patch" >>"$ci_log"
make_runs full 6102 "$ci_candidate" "$ci_main"
seal_runs "$runs"

run_ci_gate ci --ff-only --change fix/ci-full --runs "$runs"

check "$status" "1" "ci refuses when the run of an earlier claim with the same patch-id was not fetched"
contains "$output" "claims/run-7004.json of the fetched runs folder" "the refusal names the missing claimed run"
check "$(parse_with_gate ci_python claimed log="$ci_log" candidate="$ci_candidate" base="$ci_main" | paste -sd ' ' -)" "run 7004 base $ci_old_main" \
  "ci-fetch's claim lookup finds the earlier run and the base history of a claim matched only by patch-id"

add_claimed_run 7004 "$(history_entry 7004 "gate full 4444444444444444444444444444444444444444" completed failure 1 "$ci_old_main")"
add_base_history "$ci_old_main"
seal_runs "$runs"

run_ci_gate ci --ff-only --change fix/ci-full --runs "$runs"

check "$status" "1" "ci counts a failed attempt matched only by patch-id"
contains "$output" "the earlier attempt ${run_url}7004 ended" "the refusal names the patch-id attempt"

remove_log_lines "run=7004 ended=release"
printf 'claim: time=2026-11-26T11:00:00Z change_id=fix/ci-full change=fix/ci-full kind=gate head=6666666666666666666666666666666666666666 tree=7777777777777777777777777777777777777777 base=%s patch_id=0000000000000000000000000000000000000000 run=7005 ended=release\n' \
  "$ci_old_main" >>"$ci_log"
make_runs full 6103 "$ci_candidate" "$ci_main"
add_claimed_run 7005 "$(history_entry 7005 "gate full 6666666666666666666666666666666666666666" completed failure 1 "$ci_old_main")"
add_base_history "$ci_old_main"
seal_runs "$runs"

run_ci_gate ci --ff-only --change fix/ci-full --runs "$runs"

check "$status" "1" "ci counts a failed run on an earlier base found through its claim line"
contains "$output" "the earlier attempt ${run_url}7005 ended" "a changed-diff rebuild on an earlier base is found by its change ID"

make_runs full 6106 "$ci_candidate" "$ci_main"
add_claimed_run 7005 "$(history_entry 7005 "gate full 4444444444444444444444444444444444444444" completed success 1 "$ci_old_main")"
add_base_history "$ci_old_main"
seal_runs "$runs"

run_ci_gate ci --ff-only --change fix/ci-full --runs "$runs"

check "$status|$(ci_lock_state)" "1|dispatched" "ci refuses a claim whose recorded run ID names another head's run"
contains "$output" "recorded for the claim of 6666666666666666666666666666666666666666" "the refusal names the claim the mistyped run ID was recorded for"

make_runs full 6107 "$ci_candidate" "$ci_main"
add_claimed_run 7005 "$(history_entry 7005 "gate full 6666666666666666666666666666666666666666" completed success 1 "$ci_main")"
add_base_history "$ci_old_main"
seal_runs "$runs"

run_ci_gate ci --ff-only --change fix/ci-full --runs "$runs"

check "$status|$(ci_lock_state)" "1|dispatched" "ci refuses a claim whose recorded run ran on another base"
contains "$output" "has head_sha \"$ci_main\", not \"$ci_old_main\"" "the refusal names the base of the recorded run"

make_runs full 6108 "$ci_candidate" "$ci_main"
add_claimed_run 7005 "$(history_entry 7005 "gate full 6666666666666666666666666666666666666666" completed success 1 "$ci_old_main")"
add_base_history "$ci_old_main" \
  "$(history_entry 7005 "gate full 6666666666666666666666666666666666666666" completed success 1 "$ci_old_main")" \
  "$(history_entry 7009 "gate full 6666666666666666666666666666666666666666" completed failure 1 "$ci_old_main")"
seal_runs "$runs"

run_ci_gate ci --ff-only --change fix/ci-full --runs "$runs"

check "$status|$(ci_lock_state)" "1|dispatched" "ci counts a second run of an earlier claim on an old base although the claim recorded only one run"
contains "$output" "the earlier attempt ${run_url}7009 ended" "the refusal names the unrecorded run found in the old-base history"

remove_log_lines "run=7005 ended=release"
printf 'claim: time=2026-11-26T12:00:00Z change_id=fix/ci-full change=fix/ci-full kind=gate head=8888888888888888888888888888888888888888 tree=9999999999999999999999999999999999999999 base=%s patch_id=none run=none ended=release\n' \
  "$ci_old_main" >>"$ci_log"
make_runs full 6104 "$ci_candidate" "$ci_main"

run_ci_gate ci --ff-only --change fix/ci-full --runs "$runs"

check "$status" "1" "ci refuses when the old-base history of a claim without a run was not fetched"
contains "$output" "bases/$ci_old_main.json" "the refusal names the missing old-base history"
check "$(parse_with_gate ci_python claimed log="$ci_log" candidate="$ci_candidate" base="$ci_main")" "base $ci_old_main" \
  "ci-fetch's claim lookup asks for the old-base history of a claim released without a run"

mkdir -p "$runs/bases"
printf '{"total_count": 1, "workflow_runs": [%s]}\n' \
  "$(history_entry 7006 "gate full 8888888888888888888888888888888888888888" completed failure 1 "$ci_old_main")" >"$runs/bases/$ci_old_main.json"
seal_runs "$runs"

run_ci_gate ci --ff-only --change fix/ci-full --runs "$runs"

check "$status" "1" "ci resolves a released claim without a run ID through its old-base history"
contains "$output" "the earlier attempt ${run_url}7006 ended" "the refusal names the run found by title on the old base"

remove_log_lines "run=none ended=release"
make_runs full 6105 "$ci_candidate" "$ci_main"
add_history "$(history_entry 7001 "gate full $ci_candidate" completed failure 1 "$ci_main")"
add_history "$(history_entry 7008 "gate full $ci_candidate" completed success 1 "$ci_main")"
seal_runs "$runs"
accepted_runs="$runs"

run_ci_gate ci --ff-only --change fix/ci-full --runs "$accepted_runs"

check "$status" "0" "ci accepts a valid full run whose earlier failed attempt a known-limitations row names"
contains "$output" "earlier attempt: ${run_url}7001: \"completed\", \"failure\", attempt 1, named by a row" "the report names the attempt the row covers"
contains "$output" "job: e2e (12): success at attempt 1" "the report lists each job's conclusion"
contains "$output" "execution time: 800 s" "the report gives the execution time from the earliest start to the end of the gate job"
contains "$output" "queue time: 7 s" "the report gives the queue time before the earliest start"
check "$(ci_lock_state)|$(ci_lock_field record)|$(ci_lock_field run)|$(ci_lock_field checks)" "passed|ci|6105|ci" \
  "ci leaves the lock passed with a ci record for finish"
check "$(grep '^claim: ' "$ci_log" | tail -n 1 | awk '{ print $(NF - 1), $NF }')" "run=6105 ended=ci" "ci appends the run ID to the claim line"
contains "$(tail -n 1 "$ci_log")" "ci: time=" "ci appends its record to the merge gate log"

ci_git merge --quiet --ff-only fix/ci-full

run_ci_gate finish

check "$status|$(ci_lock_state)" "0|released" "finish accepts a ci record after the fast-forward merge"
contains "$output" "result: passed; the trees are equal and the lock is released record=ci" "the finish result line names the ci record"
check "$(tail -n 1 "$ci_log")" "finish: record=ci head=$ci_candidate tree=$ci_tree result=passed" \
  "finish appends the finish line naming main's tip and tree"
ci_main="$ci_candidate"
ci_git update-ref refs/remotes/origin/main "$ci_main"

ci_branch docs/ci-docs
ci_commit_file docs/ci-docs.md "docs" "Add a document"
ci_docs="$(ci_git rev-parse HEAD)"
ci_git switch --quiet main

run_ci_gate claim --ff-only --change docs/ci-docs --change-id docs/ci-docs

check "$status|$(ci_lock_field scope)" "0|docs-only" "claim classifies a Markdown-only candidate as docs-only"

make_runs docs 6200 "$ci_docs" "$ci_main"

run_ci_gate ci --ff-only --change docs/ci-docs --runs "$runs"

check "$status|$(ci_lock_field record)" "0|ci" "ci accepts a valid docs run of a Markdown-only candidate"
contains "$output" "scope: docs (candidate classified docs-only)" "the report names the docs scope"

run_ci_gate release

check "$status|$(ci_lock_state)" "0|released" "an abandoned ci record is released"

ci_branch fix/ci-shape
ci_commit_file tools/shape.sh "echo shape" "Add a shape script"
ci_git switch --quiet main

run_ci_gate claim --ff-only --change fix/ci-shape --change-id fix/ci-shape

ci_shape="$(ci_git rev-parse fix/ci-shape)"
ci_git update-ref refs/remotes/origin/main "$ci_old_main"
make_runs full 6300 "$ci_shape" "$ci_main"

run_ci_gate ci --ff-only --change fix/ci-shape --runs "$runs"

check "$status|$(ci_lock_state)" "1|dispatched" "ci refuses while origin/main differs from main"
contains "$output" "origin/main (as last fetched) is $ci_old_main" "the refusal names origin/main"

ci_git update-ref refs/remotes/origin/main "$ci_main"
ci_git switch --quiet fix/ci-shape
ci_commit_file tools/shape.sh "echo shape two" "Add a second commit"
ci_git switch --quiet main
set_ci_lock_field head "$(ci_git rev-parse fix/ci-shape)"
set_ci_lock_field tree "$(ci_git rev-parse 'fix/ci-shape^{tree}')"

run_ci_gate ci --ff-only --change fix/ci-shape --runs "$runs"

check "$status" "1" "ci refuses a two-commit branch"
contains "$output" "more than one commit beyond" "the refusal names the extra commit"

ci_branch fix/ci-parent "$ci_old_main"
ci_commit_file tools/parent.sh "echo parent" "Add a script on an old main"
ci_git switch --quiet main
set_ci_lock_field change fix/ci-parent
set_ci_lock_field head "$(ci_git rev-parse fix/ci-parent)"
set_ci_lock_field tree "$(ci_git rev-parse 'fix/ci-parent^{tree}')"

run_ci_gate ci --ff-only --change fix/ci-parent --runs "$runs"

check "$status" "1" "ci refuses a candidate whose parent is not main"
contains "$output" "is not based on $ci_main" "the refusal names main's tip"

set_ci_lock_field change fix/ci-shape
set_ci_lock_field head "$ci_shape"
set_ci_lock_field tree "$(ci_git rev-parse "$ci_shape^{tree}")"

run_ci_gate release --run 4242

check "$status|$(ci_lock_state)" "0|released" "release --run ends a claim"
check "$(grep '^claim: ' "$ci_log" | tail -n 1 | awk '{ print $(NF - 1), $NF }')" "run=4242 ended=release" "release --run appends the run ID to the claim line"

ci_git branch --quiet fix/ci-shape-r1 "$ci_shape"

run_ci_gate claim --ff-only --change fix/ci-shape-r1 --change-id fix/ci-shape

check "$status" "0" "a rebuild named <change-id>-r<k> is claimed under the change ID"

run_ci_gate release --no-run

check "$status|$(ci_lock_state)" "0|released" "release --no-run ends a claim"
check "$(grep '^claim: ' "$ci_log" | tail -n 1 | awk '{ print $(NF - 1), $NF }')" "run=none ended=release" "release --no-run appends none to the claim line"

run_ci_gate release --run 4243

check "$status" "1" "release --run refuses when no claim is held"

run_ci_gate claim --ff-only --change fix/ci-shape-r1 --change-id fix/ci-shape --rerun-of 4299 --rerun-reason infrastructure --rerun-runs "$work/no-folder"

check "$status|$(ci_lock_state)" "1|released" "claim --rerun-of refuses a run of another change"
contains "$output" "--rerun-of 4299 is not a run of an ended earlier claim" "the refusal names the undeclarable run"

run_ci_gate claim --ff-only --change fix/ci-shape-r1 --change-id fix/ci-shape --rerun-of 4242

check "$status|$(ci_lock_state)" "2|released" "claim --rerun-of refuses a declared rerun without its reason"

run_ci_gate claim --ff-only --change fix/ci-shape-r1 --change-id fix/ci-shape --rerun-of 4242 --rerun-reason sunspots --rerun-runs "$work/no-folder"

check "$status|$(ci_lock_state)" "1|released" "claim --rerun-of refuses an unknown rerun reason"

run_ci_gate claim --ff-only --change fix/ci-shape-r1 --change-id fix/ci-shape --rerun-of 4242 --rerun-reason infrastructure

check "$status|$(ci_lock_state)" "2|released" "claim --rerun-of refuses a declared rerun without the folders of its fetched logs"

make_declared_runs 4242 "$ci_shape" "$ci_main" "backend-tests (2)" "$infrastructure_log"
sed -i.bak 's/^logs=yes$/logs=no/' "$runs/fetch.txt"
rm -f "$runs/fetch.txt.bak"
seal_runs "$runs"

run_ci_gate claim --ff-only --change fix/ci-shape-r1 --change-id fix/ci-shape --rerun-of 4242 --rerun-reason infrastructure --rerun-runs "$runs"

check "$status|$(ci_lock_state)" "1|released" "claim --rerun-of refuses a run folder fetched without its logs"
contains "$output" "is not a ci-fetch --logs folder of the run 4242" "the refusal asks for the logs"

make_declared_runs 4242 "$ci_shape" "$ci_main" "backend-tests (2)" "$go_failure_log"

run_ci_gate claim --ff-only --change fix/ci-shape-r1 --change-id fix/ci-shape --rerun-of 4242 --rerun-reason infrastructure --rerun-runs "$runs"

check "$status|$(ci_lock_state)" "1|released" "claim --rerun-of refuses an infrastructure reason for a run with a failing test"
contains "$output" "a failed assertion or check is never an infrastructure error" "the refusal names the failed assertion"

make_declared_runs 4242 "$ci_shape" "$ci_main" "backend-tests (2)" "2026-12-03T10:00:00.0000000Z exit 1: 12 s: backend: go vet ./..."

run_ci_gate claim --ff-only --change fix/ci-shape-r1 --change-id fix/ci-shape --rerun-of 4242 --rerun-reason infrastructure --rerun-runs "$runs"

check "$status|$(ci_lock_state)" "1|released" "claim --rerun-of refuses an infrastructure reason for a run with a failed check entry"
contains "$output" "exit 1: 12 s: backend: go vet ./..." "the refusal names the failed entry"

make_declared_runs 4242 "$ci_shape" "$ci_main" "backend-tests (2)" "2026-12-03T10:00:00.0000000Z panic: test timed out after 10m0s"

run_ci_gate claim --ff-only --change fix/ci-shape-r1 --change-id fix/ci-shape --rerun-of 4242 --rerun-reason infrastructure --rerun-runs "$runs"

check "$status|$(ci_lock_state)" "1|released" "claim --rerun-of refuses an infrastructure reason for a run with a hung test"

make_declared_runs 4242 "$ci_shape" "$ci_main" "frontend-checks" "$go_failure_log"

run_ci_gate claim --ff-only --change fix/ci-shape-r1 --change-id fix/ci-shape --rerun-of 4242 --rerun-reason flaky-outside --rerun-runs "$runs"

check "$status|$(ci_lock_state)" "1|released" "claim --rerun-of refuses flaky-outside when a job without tests failed"
contains "$output" "failed in jobs that run no tests (frontend-checks)" "the refusal names the job"

make_declared_runs 4242 "$ci_shape" "$ci_main" "e2e (3)" "$infrastructure_log"

run_ci_gate claim --ff-only --change fix/ci-shape-r1 --change-id fix/ci-shape --rerun-of 4242 --rerun-reason flaky-outside --rerun-runs "$runs"

check "$status|$(ci_lock_state)" "1|released" "claim --rerun-of refuses flaky-outside for a run without a failing test"
contains "$output" "records no failing Go or Playwright test" "the refusal names the missing test"

make_declared_runs 4242 "$ci_shape" "$ci_main" "backend-tests (2)" "$infrastructure_log" success

run_ci_gate claim --ff-only --change fix/ci-shape-r1 --change-id fix/ci-shape --rerun-of 4242 --rerun-reason infrastructure --rerun-runs "$runs"

check "$status|$(ci_lock_state)" "1|released" "claim --rerun-of refuses a run that succeeded"

make_declared_runs 4242 "$ci_shape" "$ci_main" "backend-tests (2)" "$infrastructure_log"
declared_4242="$runs"

run_ci_gate claim --ff-only --change fix/ci-shape-r1 --change-id fix/ci-shape --rerun-of 4242 --rerun-reason infrastructure --rerun-runs "$declared_4242"

check "$status|$(ci_lock_state)" "0|dispatched" "claim --rerun-of declares a rerun of an ended run of the same change"
declared_line="$(grep '^claim: ' "$ci_log" | tail -n 1)"
contains "$declared_line" "rerun_of=4242 rerun_reason=infrastructure rerun_failed=4242:backend-tests(2) rerun_logs=4242:" \
  "the claim line records the declared rerun, its failed jobs and its logs"
contains "$declared_line" "rerun_tests=4242:none run=open" "the claim line records that the declared run has no failing test"
contains "$output" "declared rerun ${run_url}4242 logs archive SHA-256: " "the claim report gives the logs archive SHA-256"

declared_failed="$(history_entry 4242 "gate full $ci_shape" completed failure 1 "$ci_main")"
make_runs full 6410 "$ci_shape" "$ci_main"
add_history "$declared_failed"
add_history "$(history_entry 4244 "gate full $ci_shape" completed failure 1 "$ci_main")"
add_claimed_run 4242 "$declared_failed"
seal_runs "$runs"

run_ci_gate ci --ff-only --change fix/ci-shape-r1 --runs "$runs"

check "$status|$(ci_lock_state)" "1|dispatched" "ci still refuses an undeclared failed attempt"
contains "$output" "the earlier attempt ${run_url}4244 ended" "the refusal names the undeclared attempt"

declared_running="$(history_entry 4242 "gate full $ci_shape" in_progress null 1 "$ci_main")"
make_runs full 6411 "$ci_shape" "$ci_main"
add_history "$declared_running"
add_claimed_run 4242 "$declared_running"
seal_runs "$runs"

run_ci_gate ci --ff-only --change fix/ci-shape-r1 --runs "$runs"

check "$status|$(ci_lock_state)" "1|dispatched" "ci refuses a declared rerun still in progress"
contains "$output" "the earlier attempt ${run_url}4242 is still \"in_progress\"" "the refusal names the running declared attempt"

make_runs full 6412 "$ci_shape" "$ci_main"
add_history "$declared_failed"
add_claimed_run 4242 "$declared_failed"
seal_runs "$runs"

run_ci_gate ci --ff-only --change fix/ci-shape-r1 --runs "$runs"

check "$status|$(ci_lock_state)" "0|passed" "ci accepts a failed earlier attempt declared by --rerun-of without a row"
contains "$output" "earlier attempt: ${run_url}4242: \"completed\", \"failure\", attempt 1, declared rerun (infrastructure)" \
  "the report marks the declared rerun with its reason"
contains "$output" "declared reruns: 4242:infrastructure" "the report lists the declared reruns"
contains "$(tail -n 1 "$ci_log")" "reruns=4242:infrastructure rerun_failed=4242:backend-tests(2) rerun_logs=4242:" "the ci line records the declared reruns, their jobs and logs"

run_ci_gate release

check "$status|$(ci_lock_state)" "0|released" "a ci record of a declared rerun is released"

ci_branch fix/ci-shape-r2
ci_commit_file tools/shape.sh "echo shape changed" "Change the shape script differently"
ci_git switch --quiet main

run_ci_gate claim --ff-only --change fix/ci-shape-r2 --change-id fix/ci-shape --rerun-of 4242 --rerun-reason infrastructure --rerun-runs "$declared_4242"

check "$status|$(ci_lock_state)" "1|released" "claim --rerun-of refuses a changed patch-id"
contains "$output" "--rerun-of 4242 names a run of another diff" "the refusal names the changed diff"

ci_branch fix/st-a
ci_commit_file tools/st-a.sh "echo a" "Add stack member a"
st_a="$(ci_git rev-parse HEAD)"
ci_branch fix/st-b fix/st-a
ci_commit_file tools/st-b.sh "echo b" "Add stack member b"
st_b="$(ci_git rev-parse HEAD)"
st_b_tree="$(ci_git rev-parse 'HEAD^{tree}')"
ci_branch fix/st-c fix/st-b
ci_commit_file docs/st-c.md "c" "Add stack member c"
st_c="$(ci_git rev-parse HEAD)"
ci_branch fix/st-d fix/st-c
ci_commit_file docs/st-d.md "d" "Add stack member d"
ci_branch fix/st-side fix/st-a
ci_commit_file tools/st-side.sh "echo side" "Add a side commit"
ci_branch fix/st-m fix/st-a
ci_git merge --quiet --no-ff -m "Merge the side commit" fix/st-side
ci_branch fix/st-a-r1 fix/st-a
ci_commit_file tools/st-a.sh "echo a2" "Change stack member a"
ci_branch fix/st-p1
ci_commit_file tools/st-p.sh "echo p" "Add a repeated script"
ci_branch fix/st-p2 fix/st-p1
ci_git rm --quiet tools/st-p.sh
ci_git commit --quiet -m "Remove the repeated script"
ci_branch fix/st-p3 fix/st-p2
ci_commit_file tools/st-p.sh "echo p" "Add the repeated script again"
ci_git switch --quiet main

run_ci_gate claim --ff-only --stack --change fix/st-a --change-id fix/st-a

check "$status|$(ci_lock_state)" "1|released" "claim --stack refuses 1 member"
contains "$output" "a stack holds 2 or 3 changes, not 1" "the refusal names the member count"

run_ci_gate claim --ff-only --stack --change fix/st-a,fix/st-b,fix/st-c,fix/st-d --change-id fix/st-a,fix/st-b,fix/st-c,fix/st-d

check "$status|$(ci_lock_state)" "1|released" "claim --stack refuses 4 members"

run_ci_gate claim --ff-only --stack --change fix/st-a,fix/st-b --change-id fix/st-a,fix/st-b,fix/st-c

check "$status|$(ci_lock_state)" "1|released" "claim --stack refuses unequal --change and --change-id lists"
contains "$output" "names 2 branches in --change but 3 change IDs" "the refusal names both counts"

run_ci_gate claim --ff-only --stack --change fix/st-a,fix/st-c --change-id fix/st-a,fix/st-b

check "$status|$(ci_lock_state)" "1|released" "claim --stack refuses a member branch not named after its change ID"

run_ci_gate claim --ff-only --stack --change fix/st-a,fix/st-m --change-id fix/st-a,fix/st-m

check "$status|$(ci_lock_state)" "1|released" "claim --stack refuses a merge commit in the chain"
contains "$output" "or a merge commit" "the refusal names the merge commit"

run_ci_gate claim --ff-only --stack --change fix/st-b,fix/st-c --change-id fix/st-b,fix/st-c

check "$status|$(ci_lock_state)" "1|released" "claim --stack refuses a chain whose first commit's parent is not main"

run_ci_gate claim --ff-only --stack --change fix/st-a,fix/st-c --change-id fix/st-a,fix/st-c

check "$status|$(ci_lock_state)" "1|released" "claim --stack refuses a member whose parent is not the previous member"

run_ci_gate claim --ff-only --stack --change fix/st-a,fix/st-a-r1 --change-id fix/st-a,fix/st-a

check "$status|$(ci_lock_state)" "1|released" "claim --stack refuses a change ID named twice"
contains "$output" "a stack names a change ID twice" "the refusal names the repeated change ID"

run_ci_gate claim --ff-only --stack --change fix/st-p1,fix/st-p2,fix/st-p3 --change-id fix/st-p1,fix/st-p2,fix/st-p3

check "$status|$(ci_lock_state)" "1|released" "claim --stack refuses two members with the same patch-id"
contains "$output" "two members of the stack have the same patch-id" "the refusal names the repeated patch-id"

run_ci_gate claim --ff-only --stack --change fix/st-a,fix/st-b --change-id "fix/st-a,fix/st-b"$'\n'"kind=ci"

check "$status|$(ci_lock_state)" "1|released" "claim refuses a change ID with a control character"
contains "$output" "holds a control character" "the refusal names the control character"

run_ci_gate claim --ff-only --change fix/st-a --change-id fix/st-a

run_ci_gate release --run 6700

check "$status|$(ci_lock_state)" "0|released" "a member's own claim ends with a failed run"

run_ci_gate claim --ff-only --stack --change fix/st-a,fix/st-b --change-id fix/st-a,fix/st-b

check "$status" "0" "claim --stack accepts a 2-commit chain on main"
check "$(ci_lock_state)|$(ci_lock_field kind)|$(ci_lock_field change_id)|$(ci_lock_field change)|$(ci_lock_field head)|$(ci_lock_field tree)|$(ci_lock_field base)|$(ci_lock_field scope)" \
  "dispatched|stack|fix/st-a,fix/st-b|fix/st-a,fix/st-b|$st_b|$st_b_tree|$ci_main|full" "the stack claim locks the tip, its tree, main and the full scope"
stack_line="$(grep '^claim: ' "$ci_log" | tail -n 1)"
contains "$stack_line" "change_id=fix/st-a,fix/st-b change=fix/st-a,fix/st-b kind=stack head=$st_b tree=$st_b_tree base=$ci_main patch_id=none patch_ids=" \
  "the stack claim line records kind=stack, the change IDs and patch_ids"
check "$(printf '%s\n' "$stack_line" | sed -n 's/.* patch_ids=\([^ ]*\) .*/\1/p' | tr ',' '\n' | grep -c '^[0-9a-f]\{40\}$')" "2" "the stack claim line holds one patch-id per member"
contains "$output" "member 2: fix/st-b fix/st-b $st_b patch-id " "the claim report lists each member with its patch-id"

make_runs full 6500 "$st_b" "$ci_main"

run_ci_gate ci --ff-only --change fix/st-a,fix/st-b --runs "$runs"

check "$status|$(ci_lock_state)" "1|dispatched" "ci refuses a stack claim without --stack"
contains "$output" "continue it with ci --stack" "the refusal names ci --stack"

member_failed="$(history_entry 6700 "gate full $st_a" completed failure 1 "$ci_main")"
make_runs full 6501 "$st_b" "$ci_main"
add_history "$member_failed"
add_claimed_run 6700 "$member_failed"
seal_runs "$runs"

run_ci_gate ci --ff-only --stack --change fix/st-a,fix/st-b --runs "$runs"

check "$status|$(ci_lock_state)" "1|dispatched" "a stack counts a member's earlier failed run"
contains "$output" "the earlier attempt ${run_url}6700 ended" "the refusal names the member's run"

run_ci_gate release --no-run

make_declared_runs 6700 "$st_a" "$ci_main" "e2e (3)" "$playwright_failure_log"

run_ci_gate claim --ff-only --stack --change fix/st-a,fix/st-b --change-id fix/st-a,fix/st-b --rerun-of 6700 --rerun-reason flaky-outside --rerun-runs "$runs"

check "$status" "0" "claim --stack declares a rerun of a member's run"

ci_git update-ref refs/heads/main "$st_a"

run_ci_gate ci --ff-only --stack --change fix/st-a,fix/st-b --runs "$runs"

check "$status|$(ci_lock_state)" "1|dispatched" "ci --stack refuses after main moved"

ci_git update-ref refs/heads/main "$ci_main"

run_ci_gate fallback --from-claim --reason "GitHub status: Actions degraded"

check "$status|$(ci_lock_state)" "1|dispatched" "fallback --from-claim refuses a stack claim"
contains "$output" "a stack claim does not fall back to a local gate" "the refusal names the stack kind"

make_runs full 6502 "$st_b" "$ci_main"
add_history "$member_failed"
add_claimed_run 6700 "$member_failed"
seal_runs "$runs"

run_ci_gate ci --ff-only --stack --change fix/st-a,fix/st-b --runs "$runs"

check "$status|$(ci_lock_state)|$(ci_lock_field record)" "0|passed|ci-stack" "ci --stack accepts a valid run of the stack tip"
contains "$output" "declared rerun (flaky-outside)" "the stack's report marks the member's declared rerun"
contains "$output" "git merge --ff-only fix/st-b" "the report names the tip branch to merge"

ci_git merge --quiet --ff-only fix/st-a

run_ci_gate finish

check "$status|$(ci_lock_state)" "1|passed" "finish refuses a fast-forward to an intermediate member"

ci_git merge --quiet --ff-only fix/st-b

run_ci_gate finish

check "$status|$(ci_lock_state)" "0|released" "finish accepts a 2-commit fast-forward and writes record=ci-stack"
check "$(tail -n 1 "$ci_log")" "finish: record=ci-stack head=$st_b tree=$st_b_tree result=passed" "the finish line names the stack record"
ci_main="$st_b"
ci_git update-ref refs/remotes/origin/main "$ci_main"

ci_branch fix/st-e fix/st-c
ci_commit_file docs/st-e.md "e" "Add stack member e"
ci_branch fix/st-f fix/st-e
ci_commit_file docs/st-f.md "f" "Add stack member f"
st_f="$(ci_git rev-parse HEAD)"
ci_git switch --quiet main

run_ci_gate claim --ff-only --stack --change fix/st-c,fix/st-e,fix/st-f --change-id fix/st-c,fix/st-e,fix/st-f

check "$status|$(ci_lock_field kind)|$(ci_lock_field scope)" "0|stack|full" "claim --stack accepts a 3-commit chain on main and gates even a Markdown-only stack in full"

run_ci_gate release --run 6800

check "$status|$(ci_lock_state)" "0|released" "release --run ends a stack claim"
check "$(grep '^claim: ' "$ci_log" | tail -n 1 | awk '{ print $(NF - 1), $NF }')" "run=6800 ended=release" "release --run records the stack's run"

run_ci_gate claim --ff-only --stack --change fix/st-c,fix/st-e --change-id fix/st-c,fix/st-e

check "$status|$(ci_lock_state)" "1|released" "claim --stack refuses a member of an ended stack run"
contains "$output" "after a stack run its members are gated one at a time" "the refusal says the members are gated alone"

ci_git branch --quiet fix/other-c "$st_c"
ci_git branch --quiet fix/other-e fix/st-e

run_ci_gate claim --ff-only --stack --change fix/other-c,fix/other-e --change-id fix/other-c,fix/other-e

check "$status|$(ci_lock_state)" "1|released" "claim --stack refuses an ended-stack member matched only by patch-id"

run_ci_gate claim --ff-only --change fix/st-c --change-id fix/st-c

check "$status" "0" "a member of a failed stack is claimed alone"

stack_failed="$(history_entry 6800 "gate full $st_f" completed failure 1 "$ci_main")"
make_runs docs 6801 "$st_c" "$ci_main"
add_history "$stack_failed"
add_claimed_run 6800 "$stack_failed"
seal_runs "$runs"

run_ci_gate ci --ff-only --change fix/st-c --runs "$runs"

check "$status|$(ci_lock_state)" "1|dispatched" "a failed stack run is an attempt of a split member"
contains "$output" "the earlier attempt ${run_url}6800 ended" "the refusal names the stack run"

run_ci_gate release --no-run

stack_runs="$runs"
make_declared_runs 6800 "$st_f" "$ci_main" "backend-tests (1)" "$infrastructure_log"
runs="$stack_runs"

run_ci_gate claim --ff-only --change fix/st-c --change-id fix/st-c --rerun-of 6800 --rerun-reason stack-member --rerun-runs "$work/runs-$runs_count"

check "$status|$(ci_lock_state)" "1|released" "claim --rerun-of refuses stack-member before the causing member took the after-fix rule"
contains "$output" "of the member that caused it comes first" "the refusal names the after-fix claim of the causing member"

printf 'evidence claim: time=2026-12-03T10:00:00Z change_id=fix/st-f change=fix/st-f-before failed_run=%s6800 before_tree=%s base=%s head=%s selection=go\n' \
  "$run_url" "$st_b_tree" "$ci_main" "$st_f" >>"$ci_log"

run_ci_gate claim --ff-only --change fix/st-c --change-id fix/st-c --rerun-of 6800 --rerun-reason stack-member --rerun-runs "$work/runs-$runs_count"

check "$status" "0" "claim --rerun-of accepts stack-member once the causing member took the after-fix rule"
contains "$output" "failure caused by the stack member fix/st-f" "the claim report names the causing member"
contains "$(grep '^claim: ' "$ci_log" | tail -n 1)" "rerun_tests=6800:none" "a stack-member rerun adds no test to the stop rule"

run_ci_gate release --no-run

printf 'evidence claim: time=2026-12-03T10:00:00Z change_id=fix/st-c change=fix/st-c-before failed_run=%s6800 before_tree=%s base=%s head=%s selection=go\n' \
  "$run_url" "$st_b_tree" "$ci_main" "$st_c" >>"$ci_log"

run_ci_gate claim --ff-only --change fix/st-c --change-id fix/st-c --rerun-of 6800 --rerun-reason stack-member --rerun-runs "$work/runs-$runs_count"

check "$status|$(ci_lock_state)" "1|released" "claim --rerun-of refuses stack-member for a member with its own evidence claim on the run"
contains "$output" "so its failure is attributed to the candidate" "the refusal names the attribution"

run_ci_gate claim --ff-only --change fix/st-c --change-id fix/st-c --rerun-of 6800 --rerun-reason infrastructure --rerun-runs "$work/runs-$runs_count"

check "$status" "0" "a split member declares the failed stack run as its rerun"

run_ci_gate ci --ff-only --change fix/st-c --runs "$runs"

check "$status|$(ci_lock_field record)" "0|ci" "ci accepts a split member whose stack run is declared"
contains "$output" "earlier attempt: ${run_url}6800: \"completed\", \"failure\", attempt 1, declared rerun (infrastructure)" \
  "the split member's report marks the stack run as its declared rerun"

run_ci_gate release

check "$status|$(ci_lock_state)" "0|released" "the split member's ci record is released"

ci_branch fix/qa-flaky
ci_commit_file tools/qa.sh "echo qa" "Add a script with a flaky test"
qa_head="$(ci_git rev-parse HEAD)"
ci_git switch --quiet main

run_ci_gate claim --ff-only --change fix/qa-flaky --change-id fix/qa-flaky
run_ci_gate release --run 6901
make_declared_runs 6901 "$qa_head" "$ci_main" "e2e (3)" "$playwright_failure_log"

run_ci_gate claim --ff-only --change fix/qa-flaky --change-id fix/qa-flaky --rerun-of 6901 --rerun-reason flaky-outside --rerun-runs "$runs"

check "$status" "0" "claim --rerun-of declares a first flaky test outside the change"
contains "$output" "suspected-flaky entry: playwright:chromium › e2e/chat.spec.ts:10:3 › chat › sends a message | ${run_url}6901 | fix/qa-flaky" \
  "the claim report gives the suspected-flaky entry"

run_ci_gate release --run 6902
make_declared_runs 6902 "$qa_head" "$ci_main" "e2e (5)" "$playwright_failure_log"

run_ci_gate claim --ff-only --change fix/qa-flaky --change-id fix/qa-flaky --rerun-of 6902 --rerun-reason flaky-outside --rerun-runs "$runs"

check "$status|$(ci_lock_state)" "1|released" "the same failing test in two declared reruns stops the change"
contains "$output" "fails in the declared reruns 6901, 6902 of this change" "the refusal names both declared runs"

ci_branch fix/ev-before
ci_commit_file tools/ev.sh "echo broken" "Rebuild the failed change"
ci_before="$(ci_git rev-parse HEAD)"
ci_before_tree="$(ci_git rev-parse 'HEAD^{tree}')"
ci_branch fix/ev-after
ci_commit_file tools/ev.sh "echo fixed" "Rebuild the change with its fix"
ci_after="$(ci_git rev-parse HEAD)"
ci_branch fix/ev-wrong
ci_commit_file tools/ev.sh "echo other" "Another tree"
ci_wrong="$(ci_git rev-parse HEAD)"
ci_git switch --quiet main
ev_go=(--kind go --package ./internal/api --test TestChatSearchTimeout)
ev_selection="kind:go|package:./internal/api|test:TestChatSearchTimeout|project:|title-sha256:|entry:"
claim_line_of() {
  printf 'claim: time=2026-11-27T08:00:00Z change_id=%s change=%s kind=gate head=%s tree=%s base=%s patch_id=none run=%s ended=release\n' \
    "$1" "$1" "$2" "$3" "$4" "$5" >>"$ci_log"
}
claim_line_of fix/other "$ci_wrong" "$(ci_git rev-parse 'fix/ev-wrong^{tree}')" "$ci_main" 7997
claim_line_of fix/ev "$ci_wrong" "$(ci_git rev-parse 'fix/ev-wrong^{tree}')" "$ci_main" 7998

run_ci_gate claim --evidence --change fix/ev-before --change-id fix/ev --failed-run 7999 "${ev_go[@]}"

check "$status|$(ci_lock_state)" "1|released" "claim --evidence refuses a failed run that no ended claim line names"
contains "$output" "no ended claim line naming the run 7999" "the refusal names the unknown failed run"

run_ci_gate claim --evidence --change fix/ev-before --change-id fix/ev --failed-run 7997 "${ev_go[@]}"

check "$status|$(ci_lock_state)" "1|released" "claim --evidence refuses a failed run of another change"
contains "$output" "ended the claim of change fix/other, not of fix/ev" "the refusal names the change of the failed run"

run_ci_gate claim --evidence --change fix/ev-before --change-id fix/ev --failed-run 7998 "${ev_go[@]}"

check "$status|$(ci_lock_state)" "1|released" "claim --evidence refuses a failed run on the current main whose tree is not the before tree"
contains "$output" "not the before tree $ci_before_tree" "the refusal names the before tree"

claim_line_of fix/ev "$ci_before" "$ci_before_tree" "$ci_main" 8000

run_ci_gate claim --evidence --change fix/ev-before --change-id fix/ev --failed-run 8000 --kind go --package ./internal/api

check "$status|$(ci_lock_state)" "1|released" "claim --evidence refuses a go selection without its test"
contains "$output" "--test" "the refusal names the missing test"

run_ci_gate claim --evidence --change fix/ev-before --change-id fix/ev --failed-run 8000 "${ev_go[@]}"

check "$status" "0" "claim --evidence opens an evidence series"
check "$(ci_lock_state)|$(ci_lock_field failed_run)|$(ci_lock_field before_tree)|$(ci_lock_field base)|$(ci_lock_field change_id)" \
  "evidence|${run_url}8000|$ci_before_tree|$ci_main|fix/ev" "claim --evidence writes state=evidence with the before tree, main and the failed run"
check "$(ci_lock_field selection)" "$ev_selection" "claim --evidence records the selection in the lock"
contains "$(tail -n 1 "$ci_log")" "selection=$ev_selection" "the evidence claim line names the selection"

ci_branch fix/ci-during-evidence
ci_commit_file notes/during.md "during" "Add a change while an evidence series is open"
ci_git switch --quiet main
run_ci_gate claim --ff-only --change fix/ci-during-evidence --change-id fix/ci-during-evidence

check "$status|$(ci_lock_state)" "1|evidence" "a claim of another change is refused while an evidence series is open"
contains "$output" "an evidence series of change fix/ev" "the refusal names the open series"

run_ci_gate ci --ff-only --change fix/ev-before --runs "$runs"

check "$status|$(ci_lock_state)" "1|evidence" "ci is refused while an evidence series is open"

run_ci_gate release

check "$status|$(ci_lock_state)" "1|evidence" "a plain release refuses an evidence series"

run_ci_gate release --evidence

check "$status|$(ci_lock_state)" "1|evidence" "release --evidence refuses a series without a run that ran no test"

run_ci_gate series-open --series before-first --commit "$ci_wrong"

check "$status" "1" "series-open refuses a before-first commit whose tree is not the before tree"

run_ci_gate series-open --series after --commit "$ci_after"

check "$status" "1" "series-open refuses the after series before the before series is complete"

run_ci_gate series-open --series before-first --commit "$ci_before"

check "$status|$(ci_lock_field pending)" "0|before-first,$ci_before" "series-open writes the one pending dispatch into the lock"
contains "$(tail -n 1 "$ci_log")" "selection=$ev_selection" "the evidence open line names the selection"

run_ci_gate series-open --series before-first --commit "$ci_before"

check "$status" "1" "series-open allows one dispatch until it is recorded"
contains "$output" "already pending" "the refusal names the pending dispatch"

make_evidence_runs() {
  local id="$1" commit="$2" series="$3" log_text="$4" conclusion="${5:-success}"
  new_runs_folder
  fill_runs evidence "$id" "$commit" "$ci_main" "$series"
  edit_json "$runs/run.json" 'data["conclusion"] = extra' "\"$conclusion\""
  edit_json "$runs/jobs.json" 'next(job for job in data["jobs"] if job["name"] == "evidence")["conclusion"] = extra' "\"$conclusion\""
  sed -i.bak 's/^logs=no$/logs=yes/' "$runs/fetch.txt"
  rm -f "$runs/fetch.txt.bak"
  mkdir -p "$runs/logs"
  python3 -I -c '
import sys
import zipfile

with zipfile.ZipFile(sys.argv[1], "w") as archive:
    archive.writestr("8_evidence.txt", sys.argv[2])
    archive.writestr("evidence/3_Run the series.txt", sys.argv[2])
    archive.writestr("1_validate.txt", "evidence result: run=1/1 outcome=failed\n")
' "$runs/logs/run-$id.zip" "$log_text"
  parse_with_gate ci_python extract zip="$runs/logs/run-$id.zip" destination="$runs/logs/run-$id"
  seal_runs "$runs"
}

series_log() {
  local series="$1" commit="$2" count="$3" outcome="$4" selection="${5:-$ev_selection}" number=1 nonce passed=0 failed=0
  printf '2026-11-27T09:00:00.0000000Z evidence selection: %s\n' "$selection"
  printf '2026-11-27T09:00:01.0000000Z evidence series %s of candidate %s: %s runs of the go selection\n' "$series" "$commit" "$count"
  while [[ "$number" -le "$count" ]]; do
    nonce="$(printf '%032x' "$number")"
    printf '2026-11-27T09:%02d:00.0000000Z evidence run %s/%s nonce: %s\n' "$number" "$number" "$count" "$nonce"
    printf '2026-11-27T09:%02d:01.0000000Z evidence result: run=%s/%s outcome=failed nonce=%032x\n' "$number" "$number" "$count" 999
    printf '2026-11-27T09:%02d:02.0000000Z evidence result: run=%s/%s outcome=%s nonce=%s\n' "$number" "$number" "$count" "$outcome" "$nonce"
    if [[ "$outcome" == passed ]]; then
      passed=$((passed + 1))
    else
      failed=$((failed + 1))
    fi
    number=$((number + 1))
  done
  printf '2026-11-27T09:59:00.0000000Z evidence series %s: %s runs, %s passed, %s failed, 0 ran no test\n' "$series" "$count" "$passed" "$failed"
}

make_evidence_runs 8001 "$ci_wrong" before-first "$(series_log before-first "$ci_wrong" 1 passed)"

run_ci_gate evidence-record --run 8001 --runs "$runs" --reproduced no

check "$status" "1" "evidence-record refuses a run fetched for another commit than the pending one"

make_evidence_runs 8001 "$ci_before" before-first "$(series_log before-first "$ci_before" 1 passed)"
edit_json "$runs/run.json" 'data["display_title"] = data["display_title"].replace("before-first", "after")'
seal_runs "$runs"

run_ci_gate evidence-record --run 8001 --runs "$runs" --reproduced no

check "$status" "1" "evidence-record refuses a run whose title names another series"
contains "$output" "has display_title" "the refusal names the title"

make_evidence_runs 8001 "$ci_before" before-first "$(series_log before-first "$ci_before" 1 passed)"

run_ci_gate evidence-record --run 8001 --runs "$runs" --reproduced yes

check "$status|$(ci_lock_field pending)" "1|before-first,$ci_before" "evidence-record refuses a statement the recorded lines contradict"
contains "$output" "give reproduced=no" "the refusal names the derived outcome"

make_evidence_runs 8001 "$ci_before" before-first \
  "$(series_log before-first "$ci_before" 1 passed "kind:go|package:./internal/api|test:TestOther|project:|title-sha256:|entry:")"

run_ci_gate evidence-record --run 8001 --runs "$runs" --reproduced no

check "$status|$(ci_lock_field pending)" "1|before-first,$ci_before" "evidence-record refuses a log whose selection line differs from the claimed selection"
contains "$output" "not the claimed selection $ev_selection" "the refusal names the claimed selection"

make_evidence_runs 8001 "$ci_before" before-first "$(series_log before-first "$ci_before" 1 passed | grep -v ' nonce: ')"

run_ci_gate evidence-record --run 8001 --runs "$runs" --reproduced no

check "$status|$(ci_lock_field pending)" "1|before-first,$ci_before" "evidence-record refuses a result line whose nonce the harness did not print before the run"
contains "$output" "whose nonce the harness did not print" "the refusal names the missing nonce"

make_evidence_runs 8001 "$ci_before" before-first "$(series_log before-first "$ci_before" 1 passed | sed -E 's/nonce([:=] ?)[0-9a-f]{32}/nonce\1***/')"

run_ci_gate evidence-record --run 8001 --runs "$runs" --reproduced no

check "$status|$(ci_lock_field pending)" "1|before-first,$ci_before" "evidence-record refuses a log whose nonces GitHub masked"
contains "$output" "with its nonce masked as ***" "the refusal names the masked nonce"

forged_nonce="$(printf '%032x' 4242)"
make_evidence_runs 8001 "$ci_before" before-first "$(
  printf '2026-11-27T09:00:00.0000000Z evidence selection: %s\n' "$ev_selection"
  printf '2026-11-27T09:00:01.0000000Z evidence series before-first of candidate %s: 1 runs of the go selection\n' "$ci_before"
  printf '2026-11-27T09:01:00.0000000Z evidence run 1/1 nonce: ***\n'
  printf '2026-11-27T09:01:01.0000000Z evidence run 1/1 nonce: %s\n' "$forged_nonce"
  printf '2026-11-27T09:01:02.0000000Z evidence result: run=1/1 outcome=passed nonce=%s\n' "$forged_nonce"
  printf '2026-11-27T09:01:03.0000000Z evidence result: run=1/1 outcome=failed nonce=***\n'
  printf '2026-11-27T09:59:00.0000000Z evidence series before-first: 1 runs, 1 passed, 0 failed, 0 ran no test\n'
)"

run_ci_gate evidence-record --run 8001 --runs "$runs" --reproduced no

check "$status|$(ci_lock_field pending)" "1|before-first,$ci_before" "evidence-record refuses a masked log even when the run output printed an unmasked pair of its own"
contains "$output" "with its nonce masked as ***" "the refusal names the masked nonce before any forged pair is matched"

make_evidence_runs 8001 "$ci_before" before-first "$(series_log before-first "$ci_before" 1 passed)" cancelled

run_ci_gate evidence-record --run 8001 --runs "$runs" --reproduced no

check "$status|$(ci_lock_field pending)" "1|before-first,$ci_before" "evidence-record refuses a cancelled run and leaves it to the owner"
contains "$output" 'concluded "cancelled"; the run is not recorded, report it to the owner' "the refusal names the cancelled conclusion"

make_evidence_runs 8001 "$ci_before" before-first "$(series_log before-first "$ci_before" 1 passed)" failure

run_ci_gate evidence-record --run 8001 --runs "$runs" --reproduced no

check "$status|$(ci_lock_field pending)" "1|before-first,$ci_before" "evidence-record refuses a run whose conclusion contradicts its recorded outcomes"
contains "$output" "which contradicts the recorded outcomes passed" "the refusal names the contradiction"

make_evidence_runs 8001 "$ci_before" before-first "$(series_log before-first "$ci_before" 1 passed)"

run_ci_gate evidence-record --run 8001 --runs "$runs" --reproduced no

check "$status" "0" "evidence-record stores a checked run and ignores a forged result line inside the output of the run"
check "$(ci_lock_field runs)|$(ci_lock_field pending)" "before-first:8001:$ci_before:not-reproduced|" \
  "evidence-record stores the series, run, commit and derived outcome and clears the pending dispatch"
contains "$(tail -n 1 "$ci_log")" "evidence record: " "evidence-record logs the run"
contains "$(tail -n 1 "$ci_log")" "selection=$ev_selection" "the evidence record line names the selection"

run_ci_gate claim --after-fix --change fix/ev --change-id fix/ev

check "$status|$(ci_lock_state)" "1|evidence" "claim --after-fix refuses an incomplete after series"
contains "$output" "is not complete and passing" "the refusal names the incomplete series"

run_ci_gate series-open --series before-rest --commit "$ci_before"
make_evidence_runs 8002 "$ci_before" before-rest "$(series_log before-rest "$ci_before" 9 passed)"
run_ci_gate evidence-record --run 8002 --runs "$runs" --reproduced no
run_ci_gate series-open --series after --commit "$ci_after"
make_evidence_runs 8003 "$ci_after" after "$(series_log after "$ci_after" 10 passed)"

run_ci_gate evidence-record --run 8003 --runs "$runs" --reproduced no

check "$status|$(ci_lock_field runs)" \
  "0|before-first:8001:$ci_before:not-reproduced,before-rest:8002:$ci_before:not-reproduced,after:8003:$ci_after:passed" \
  "the before-rest and after series are recorded once the before-first run did not reproduce"

ci_branch fix/ev-r1 "$ci_old_main"
ci_commit_file tools/ev.sh "echo fixed" "Rebuild the fix on an old main"
ci_git switch --quiet main

run_ci_gate claim --after-fix --change fix/ev-r1 --change-id fix/ev

check "$status|$(ci_lock_state)" "1|evidence" "claim --after-fix refuses a candidate whose parent is not the series base"

ci_git branch --quiet -D fix/ev-r1
ci_git switch --quiet -c fix/ev-r1 "$ci_main"
ci_git merge --squash --quiet "$ci_after" >/dev/null
mkdir -p "$ci_repo/knowledge/reviews"
printf '| after-fix | %s8000 |\n' "$run_url" >>"$ci_repo/knowledge/reviews/slice-10-known-limitations.md"
printf 'echo more\n' >"$ci_repo/tools/more.sh"
ci_git add -A
ci_git commit --quiet -m "Add the fix, the row and an unrelated script"
ci_git switch --quiet main

run_ci_gate claim --after-fix --change fix/ev-r1 --change-id fix/ev

check "$status|$(ci_lock_state)" "1|evidence" "claim --after-fix refuses a tree beyond the after tree and known-limitations rows"
contains "$output" "beyond the known-limitations rows, in tools/more.sh" "the refusal names the extra path"

ci_git switch --quiet fix/ev-r1
ci_git rm --quiet tools/more.sh
ci_git commit --quiet --amend -m "Add the after-fix row"
ci_git switch --quiet main
ci_after_fix="$(ci_git rev-parse fix/ev-r1)"

run_ci_gate claim --after-fix --change fix/ev-r1 --change-id fix/ev

check "$status" "0" "claim --after-fix takes the lock directly from the evidence series"
check "$(ci_lock_state)|$(ci_lock_field kind)|$(ci_lock_field head)|$(ci_lock_field failed_run)" "dispatched|after-fix|$ci_after_fix|${run_url}8000" \
  "the after-fix claim is a dispatched claim of kind after-fix that keeps the failed run"
contains "$(grep '^evidence end: ' "$ci_log" | tail -n 1)" "by=claim-after-fix" "the evidence series ends through the after-fix claim"
contains "$(grep '^claim: ' "$ci_log" | tail -n 1)" "kind=after-fix head=$ci_after_fix" "the after-fix claim appends its claim line"

run_ci_gate release --no-run
evidence_claims_before="$(grep -c '^evidence claim: ' "$ci_log")"

run_ci_gate claim --evidence --change fix/ev-before --change-id fix/ev --failed-run 8000 "${ev_go[@]}"

check "$status|$(ci_lock_state)" "1|released" "a second evidence series for the same failed run is refused"
check "$(grep -c '^evidence claim: ' "$ci_log")" "$evidence_claims_before" "the refused second series writes no evidence claim line"
contains "$output" "already holds an evidence series for ${run_url}8000" "the refusal names the failed run"

ci_branch fix/nt-before
ci_commit_file tools/nt.sh "echo broken" "Rebuild another failed change"
ci_nt_before="$(ci_git rev-parse HEAD)"
ci_git switch --quiet main
claim_line_of fix/nt "$ci_nt_before" "$(ci_git rev-parse 'fix/nt-before^{tree}')" "$ci_main" 8100
run_ci_gate claim --evidence --change fix/nt-before --change-id fix/nt --failed-run 8100 "${ev_go[@]}"
run_ci_gate series-open --series before-first --commit "$ci_nt_before"
make_evidence_runs 8101 "$ci_nt_before" before-first "global setup failed" failure

run_ci_gate evidence-record --run 8101 --runs "$runs" --reproduced no

check "$status|$(ci_lock_field runs)" "0|before-first:8101:$ci_nt_before:no-test" "a run with no harness summary line is stored as one that ran no test"
contains "$output" "no harness summary line, so it ran no test" "the report says the run ran no test"

run_ci_gate series-open --series before-rest --commit "$ci_nt_before"

check "$status" "1" "no further series opens after a run that ran no test"

run_ci_gate release --evidence

check "$status|$(ci_lock_state)" "0|released" "release --evidence ends a series after a run that ran no test"
contains "$(tail -n 1 "$ci_log")" "by=release-evidence" "the end of the series is logged"

run_ci_gate claim --evidence --change fix/nt-before --change-id fix/nt --failed-run 8100 "${ev_go[@]}"

check "$status|$(ci_lock_state)" "0|evidence" "a new series for the same failed run is allowed after a series that ran no test"
rm "$ci_lock_file"

ci_branch fix/fb
ci_commit_file knowledge/reviews/slice-10-known-limitations.md "| fallback | ${run_url}9001 stalled |" "Add the fallback change with its row"
ci_fb="$(ci_git rev-parse HEAD)"
ci_git switch --quiet main
run_ci_gate claim --ff-only --change fix/fb --change-id fix/fb

run_ci_gate fallback --from-claim --reason "GitHub status: Actions degraded record=ci" --stalled-runs 9001

check "$status|$(ci_lock_state)" "1|dispatched" "fallback --from-claim refuses a reason with an equals sign"
contains "$output" "holds an equals sign" "the refusal names the equals sign"

run_ci_gate fallback --from-claim --reason "GitHub status: Actions degraded" --stalled-runs 9001

check "$status" "0" "fallback --from-claim moves a claimed dispatch to a fallback"
check "$(ci_lock_state)|$(ci_lock_field stalled_runs)|$(ci_lock_field reason)" "fallback|9001|GitHub status: Actions degraded" \
  "the fallback lock records the stalled runs and the quoted reason"
check "$(grep '^claim: ' "$ci_log" | tail -n 1 | awk '{ print $(NF - 1), $NF }')" "run=9001 ended=fallback" "the fallback ends the claim line with the stalled run"

ci_git switch --quiet fix/fb

run_ci_gate gate --ff-only --checks self-test --skip-tool-probes --skip-power-log

check "$status|$(ci_lock_state)" "1|fallback" "a gate without the change ID does not take over the fallback lock"
contains "$output" "only merge-gate.sh gate --change-id fix/fb takes it over" "the refusal names the takeover"

run_ci_gate gate --ff-only --checks self-test --skip-tool-probes --skip-power-log --change-id fix/fb

check "$status|$(ci_lock_state)|$(ci_lock_field kind)" "0|passed|fallback" "the gate with the change ID takes over the fallback lock and passes"

ci_git switch --quiet main
ci_git merge --quiet --ff-only fix/fb
set_ci_lock_field checks full

run_ci_gate finish

check "$status" "0" "finish accepts the fallback gate"
check "$(tail -n 1 "$ci_log")" "finish: record=gate head=$ci_fb tree=$(ci_git rev-parse 'HEAD^{tree}') result=passed" \
  "the finish line of a local gate names the gate record"

run_ci_gate claim --catch-up --change-id fix/fb

check "$status|$(ci_lock_field kind)|$(ci_lock_field base)|$(ci_lock_field head)" "0|catch-up|$ci_main|$ci_fb" \
  "claim --catch-up claims local main's tip on origin/main"

new_runs_folder
fill_runs full 9100 "$ci_fb" "$ci_main"
add_history "$(history_entry 9001 "gate full $ci_fb" completed cancelled 1 "$ci_main")"
add_history "$(history_entry 9002 "gate full $ci_fb" completed cancelled 1 "$ci_main")"
add_claimed_run 9001 "$(history_entry 9001 "gate full $ci_fb" completed cancelled 1 "$ci_main")"
seal_runs "$runs"

run_ci_gate ci --catch-up --runs "$runs"

check "$status|$(ci_lock_state)" "1|dispatched" "ci --catch-up refuses a stalled run that no row names"
contains "$output" "the earlier attempt ${run_url}9002 ended" "the refusal names the unnamed stalled run"

ci_git update-ref refs/remotes/origin/main "$ci_old_main"

run_ci_gate ci --catch-up --runs "$runs"

check "$status" "1" "ci --catch-up refuses a candidate whose parent is not origin/main"

ci_git update-ref refs/remotes/origin/main "$ci_main"
new_runs_folder
fill_runs full 9100 "$ci_fb" "$ci_main"
add_history "$(history_entry 9001 "gate full $ci_fb" completed cancelled 1 "$ci_main")"
add_claimed_run 9001 "$(history_entry 9001 "gate full $ci_fb" completed cancelled 1 "$ci_main")"
seal_runs "$runs"

run_ci_gate ci --catch-up --runs "$runs"

check "$status|$(ci_lock_state)|$(ci_lock_field record)" "0|passed|ci-catch-up" "ci --catch-up accepts a valid catch-up run"
check "$(tail -n 1 "$ci_log")" "finish: record=ci-catch-up head=$ci_fb tree=$(ci_git rev-parse 'HEAD^{tree}') result=passed" \
  "ci --catch-up writes the finish-equivalent line"

run_ci_gate finish

check "$status" "1" "finish refuses a catch-up record"

run_ci_gate release

check "$status|$(ci_lock_state)" "1|passed" "the catch-up record is released only after the push of main"

ci_git update-ref refs/remotes/origin/main "$ci_fb"

run_ci_gate release

check "$status|$(ci_lock_state)" "0|released" "the catch-up record is released after the push of main"

ci_main="$ci_fb"
ci_branch fix/ci-tree
ci_commit_file tools/tree.sh "echo tree" "Add a tree script"
ci_tree_head="$(ci_git rev-parse HEAD)"
ci_git switch --quiet main
run_ci_gate claim --ff-only --change fix/ci-tree --change-id fix/ci-tree
make_runs full 6400 "$ci_tree_head" "$ci_main"
run_ci_gate ci --ff-only --change fix/ci-tree --runs "$runs"
ci_git merge --quiet --ff-only fix/ci-tree
set_ci_lock_field tree 1234567890123456789012345678901234567890

run_ci_gate finish

check "$status|$(ci_lock_state)" "1|passed" "finish refuses a ci record whose tree differs from main's"
contains "$output" "differs from the tested tree" "the refusal names the differing tree"
