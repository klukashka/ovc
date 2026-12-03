#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
script="$root/tools/ci-system-packages.sh"
work="$(mktemp -d "${TMPDIR:-/tmp}/ci-system-packages-test.XXXXXX")"
trap 'rm -rf "$work"' EXIT
failures=0
cases=0
primary_line='URIs: http://azure.archive.ubuntu.com/ubuntu/'
fallback_line='URIs: http://archive.ubuntu.com/ubuntu/'

check() {
  cases=$((cases + 1))
  if [[ "$1" != "$2" ]]; then
    echo "FAIL: $3: got [$1], want [$2]" >&2
    failures=$((failures + 1))
    return 0
  fi
  echo "ok: $3"
}

contains() {
  if grep -qF -- "$2" "$1"; then
    printf yes
  else
    printf no
  fi
}

new_sources() {
  local file="$work/$1.sources"
  printf 'Types: deb\n%s\nSuites: noble noble-updates\nComponents: main universe\n' "$primary_line" >"$file"
  printf '%s' "$file"
}

write_command() {
  local file="$work/$1.command"
  printf '#!/usr/bin/env bash\n%s\n' "$2" >"$file"
  chmod +x "$file"
  printf '%s' "$file"
}

run_script() {
  status=0
  bash "$script" --sources "$1" --first 1 --second 1 -- "$2" >"$work/stdout" 2>"$work/stderr" || status=$?
}

sources="$(new_sources fast)"
command="$(write_command fast 'exit 0')"
run_script "$sources" "$command"
check "$status" 0 "a command that finishes within the first bound succeeds"
check "$(contains "$sources" "$primary_line")" yes "a command that finishes within the first bound keeps the primary mirror"
check "$(contains "$work/stdout" 'installed through the runner'\''s mirror list')" yes "a command that finishes within the first bound reports the primary mirror"

sources="$(new_sources fallback)"
command="$(write_command fallback "if grep -qF -- 'azure.archive.ubuntu.com' '$sources'; then sleep 30; fi")"
run_script "$sources" "$command"
check "$status" 0 "a command that runs past the first bound succeeds from the fallback mirror"
check "$(contains "$sources" "$fallback_line")" yes "a command that runs past the first bound rewrites the sources to the fallback mirror"
check "$(contains "$sources" 'azure.archive.ubuntu.com')" no "a command that runs past the first bound leaves no primary host in the sources"
check "$(contains "$work/stdout" 'retrying from archive.ubuntu.com')" yes "a command that runs past the first bound reports the retry"

sources="$work/mirror-list.sources"
printf 'Types: deb\nURIs: mirror+file:/etc/apt/apt-mirrors.txt\nSuites: noble noble-updates noble-security\n' >"$sources"
command="$(write_command mirror-list "if grep -qF -- 'mirror+file:' '$sources'; then sleep 30; fi")"
run_script "$sources" "$command"
check "$status" 0 "a runner that reads a mirror list succeeds from the fallback mirror"
check "$(contains "$sources" "$fallback_line")" yes "a runner that reads a mirror list gets the fallback mirror in place of the list"
check "$(contains "$sources" 'mirror+file:')" no "a runner that reads a mirror list keeps no mirror list in the sources"

sources="$work/other-host.sources"
printf 'Types: deb\n%s\n' "$fallback_line" >"$sources"
command="$(write_command other-host 'sleep 30')"
run_script "$sources" "$command"
check "$status" 1 "sources that name neither a mirror list nor the primary mirror are refused at the fallback"
check "$(contains "$work/stderr" 'ci_system_packages_primary_absent')" yes "sources that name neither a mirror list nor the primary mirror name the error"

sources="$(new_sources fallback-failing)"
command="$(write_command fallback-failing "if grep -qF -- 'azure.archive.ubuntu.com' '$sources'; then sleep 30; fi; exit 100")"
run_script "$sources" "$command"
check "$status" 1 "a command that fails after the fallback fails the job"
check "$(contains "$work/stderr" 'ci_system_packages_fallback_failed')" yes "a command that fails after the fallback names the infrastructure error"

sources="$(new_sources stalled)"
grandchild="$work/stalled.grandchild"
command="$(write_command stalled "sleep 30 &
printf '%s' \"\$!\" >'$grandchild'
wait")"
started="$SECONDS"
run_script "$sources" "$command"
check "$status" 1 "a command that runs past both bounds fails"
check "$(contains "$work/stderr" 'ci_system_packages_download_timed_out')" yes "a command that runs past both bounds names the infrastructure error"
check "$([[ $((SECONDS - started)) -lt 25 ]] && printf yes || printf no)" yes "a command that runs past both bounds is stopped instead of waited for"
check "$(kill -0 "$(cat "$grandchild")" 2>/dev/null && printf alive || printf stopped)" stopped "a command that runs past both bounds has its whole process group stopped"

sources="$(new_sources failing)"
marker="$work/failing.attempts"
command="$(write_command failing "printf x >>'$marker'; exit 3")"
run_script "$sources" "$command"
check "$status" 3 "a command that fails within the first bound passes its exit status on"
check "$(wc -c <"$marker" | tr -d ' ')" 1 "a command that fails within the first bound is not retried"
check "$(contains "$sources" "$primary_line")" yes "a command that fails within the first bound keeps the primary mirror"

status=0
bash "$script" --sources "$work/absent.sources" -- true >"$work/stdout" 2>"$work/stderr" || status=$?
check "$status" 1 "a missing sources file is refused"

status=0
bash "$script" --first 0 -- true >"$work/stdout" 2>"$work/stderr" || status=$?
check "$status" 2 "a bound of zero seconds is refused"

echo "$cases cases, $failures failed"
[[ "$failures" -eq 0 ]]
