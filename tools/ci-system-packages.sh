#!/usr/bin/env bash
set -euo pipefail

primary_host=azure.archive.ubuntu.com
primary_pattern='azure\.archive\.ubuntu\.com'
fallback_host=archive.ubuntu.com
runner_sources=/etc/apt/sources.list.d/ubuntu.sources
sources="$runner_sources"
first_bound=180
second_bound=300
lock_wait=30
grace=15
dpkg_journal=/var/lib/dpkg/updates
apt_methods=/usr/lib/apt/methods/
running_group=

usage() {
  echo "usage: tools/ci-system-packages.sh [--sources FILE] [--first SECONDS] [--second SECONDS] -- COMMAND [ARGUMENT...]" >&2
  exit 2
}

positive_seconds() {
  [[ "$1" =~ ^[1-9][0-9]{0,3}$ ]] || usage
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --sources)
      [[ $# -ge 2 && -n "$2" ]] || usage
      sources="$2"
      shift 2
      ;;
    --first)
      [[ $# -ge 2 ]] || usage
      positive_seconds "$2"
      first_bound="$2"
      shift 2
      ;;
    --second)
      [[ $# -ge 2 ]] || usage
      positive_seconds "$2"
      second_bound="$2"
      shift 2
      ;;
    --)
      shift
      break
      ;;
    *) usage ;;
  esac
done
[[ $# -gt 0 ]] || usage
[[ -f "$sources" ]] || {
  echo "ci_system_packages_sources_missing: $sources" >&2
  exit 1
}
if [[ "$sources" == "$runner_sources" ]]; then
  on_runner=yes
else
  on_runner=no
fi

as_root() {
  if [[ "$on_runner" == yes ]]; then
    sudo -n "$@"
  fi
}

package_manager_running() {
  [[ "$on_runner" == yes ]] && { pgrep -x apt-get >/dev/null || pgrep -x dpkg >/dev/null || pgrep -f "^$apt_methods" >/dev/null; }
}

still_stopping() {
  kill -0 -- "-$1" 2>/dev/null && return 0
  [[ "$on_runner" == yes ]] && pgrep -x apt-get >/dev/null
}

stop_group() {
  local group="$1" waited=0
  kill -TERM -- "-$group" 2>/dev/null || true
  as_root pkill -TERM -x apt-get || true
  as_root pkill -TERM -f "^$apt_methods" || true
  while still_stopping "$group" && [[ "$waited" -lt "$grace" ]]; do
    sleep 1
    waited=$((waited + 1))
  done
  kill -KILL -- "-$group" 2>/dev/null || true
  as_root pkill -KILL -x apt-get || true
  as_root pkill -KILL -f "^$apt_methods" || true
}

stop_running_group() {
  if [[ -n "$running_group" ]]; then
    stop_group "$running_group"
  fi
  exit 143
}

attempt() {
  local bound="$1"
  shift
  local started child status=0
  started="$SECONDS"
  ran_out=no
  set -m
  "$@" &
  child=$!
  set +m
  running_group="$child"
  while kill -0 "$child" 2>/dev/null; do
    if [[ $((SECONDS - started)) -gt "$bound" ]]; then
      stop_group "$child"
      wait "$child" 2>/dev/null || true
      running_group=
      elapsed=$((SECONDS - started))
      ran_out=yes
      return 1
    fi
    sleep 1
  done
  wait "$child" || status=$?
  running_group=
  elapsed=$((SECONDS - started))
  return "$status"
}

timed_out() {
  [[ "$ran_out" == yes ]]
}

names_primary() {
  grep -qE "mirror\+file:|//$primary_pattern/" "$1"
}

point_sources_at_fallback() {
  local rewritten
  if ! names_primary "$sources"; then
    echo "ci_system_packages_primary_absent: $sources names neither a mirror list nor $primary_host" >&2
    exit 1
  fi
  rewritten="$(sed -E "s#mirror\+file:[^[:space:]]+#http://$fallback_host/ubuntu/#g; s#//$primary_pattern/#//$fallback_host/#g" "$sources")"
  if [[ "$on_runner" == yes && ! -w "$sources" ]]; then
    printf '%s\n' "$rewritten" | as_root tee "$sources" >/dev/null
  else
    printf '%s\n' "$rewritten" >"$sources" 2>/dev/null || true
  fi
  if names_primary "$sources"; then
    echo "ci_system_packages_rewrite_failed: $sources still names the primary mirror" >&2
    exit 1
  fi
}

repair_interrupted_install() {
  if [[ "$on_runner" == yes && -d "$dpkg_journal" && -n "$(ls -A "$dpkg_journal")" ]]; then
    echo "system packages: completing the installation the bound interrupted"
    as_root dpkg --configure -a || {
      echo "ci_system_packages_repair_failed: dpkg --configure -a did not complete" >&2
      exit 1
    }
  fi
}

wait_for_package_manager_exit() {
  local waited=0
  while package_manager_running; do
    if [[ "$waited" -ge "$lock_wait" ]]; then
      echo "ci_system_packages_manager_still_running after ${lock_wait}s" >&2
      exit 1
    fi
    sleep 1
    waited=$((waited + 1))
  done
}

trap stop_running_group TERM INT
elapsed=0
ran_out=no
status=0
attempt "$first_bound" "$@" || status=$?
if [[ "$status" -eq 0 ]]; then
  echo "system packages: installed through the runner's mirror list or $primary_host in ${elapsed}s"
  exit 0
fi
if ! timed_out; then
  echo "ci_system_packages_failed: exit $status from $primary_host after ${elapsed}s" >&2
  exit "$status"
fi

echo "system packages: the runner's mirror list or $primary_host did not finish within ${first_bound}s; retrying from $fallback_host"
wait_for_package_manager_exit
repair_interrupted_install
point_sources_at_fallback
status=0
attempt "$second_bound" "$@" || status=$?
if [[ "$status" -eq 0 ]]; then
  echo "system packages: installed from $fallback_host in ${elapsed}s after the fallback"
  exit 0
fi
if timed_out; then
  echo "ci_system_packages_download_timed_out: neither $primary_host within ${first_bound}s nor $fallback_host within ${second_bound}s" >&2
  exit 1
fi
echo "ci_system_packages_fallback_failed: exit $status from $fallback_host after ${elapsed}s, after $primary_host ran past ${first_bound}s" >&2
exit 1
