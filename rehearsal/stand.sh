#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
test "$(id -u)" = 0
test -f revision
verify_profile() {
  sha256sum -c - <<'PROFILE'
fbf5cfd4260fe1cf9e0bc4a8b5fe3556136b0e2194cbe4023d1c84abb35a4a55  compose.yaml
fdb1e55e7b5896a471580fff16ec4f49d3be51165bfa57090cc25c50127eb086  init.sh
ec522672a32a89ff7a550cfcd994ba9dd0970a2980aecc8f46bd42d5b4176aa7  nginx.conf
PROFILE
}
case "${1:-}" in
  init|up|check|restore|snapshot) verify_profile ;;
esac
exec 9>.stand.lock
flock -n 9
project="ovc-private-$(pwd -P | sha256sum | cut -c1-16)"
keys=(DB_PASSWORD APP_PASSWORD STORE_USER STORE_KEY JWT_KEY FIELD_KEY UNSUBSCRIBE_KEY)
if [[ ${1:-} == init ]]; then
  mkdir state
  mkdir state/{keys,tls,postgres,storage}
  chown 999:999 state/postgres
  for key in "${keys[@]}"; do
    case "$key" in
      FIELD_KEY|UNSUBSCRIBE_KEY) openssl rand -base64 32 ;;
      STORE_USER) openssl rand -hex 8 ;;
      *) openssl rand -hex 32 ;;
    esac > "state/keys/$key"
  done
  openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 30 -subj /CN=127.0.0.1 -addext basicConstraints=critical,CA:FALSE -addext extendedKeyUsage=serverAuth -addext subjectAltName=IP:127.0.0.1 -keyout state/tls/stand.key -out state/tls/stand.crt
  chown -R 65532:65532 state/tls
  exit
fi
source_dir=state
case "${1:-}" in
  restore)
    source_dir=snapshot
    test -s snapshot/postgres/18/docker/PG_VERSION
    test -d snapshot/storage
    test -s snapshot/tls/stand.key
    test -s snapshot/tls/stand.crt ;;
  stop)
    verify_profile
    if [[ -d snapshot/keys ]]; then source_dir=snapshot; fi ;;
esac
for key in "${keys[@]}"; do
  value=$(cat "$source_dir/keys/$key")
  export "$key=$value"
  test -n "${!key}"
done
compose() {
  docker compose --env-file /dev/null -f compose.yaml -p "$project" "$@"
}
check() {
  local url=https://127.0.0.1:18443
  curl --retry 12 --retry-delay 2 --retry-connrefused --max-time 5 -fsS --cacert state/tls/stand.crt "$url/api/v1/health/ready" >/dev/null
  curl -fsS --cacert state/tls/stand.crt "$url/" | grep -qi '<!doctype html'
  test "$(curl -sS --cacert state/tls/stand.crt -o /dev/null -w '%{http_code}' "$url/__test__/accounts")" = 404
  test "$(compose ps --status running --services | sort | xargs)" = "api db storage web worker"
  test "$(compose port db 8443)" = "127.0.0.1:18443"
  local pid
  pid=$(docker inspect -f '{{.State.Pid}}' "$(compose ps -q api)")
  test "$pid" -gt 1
  test "$(nsenter -t "$pid" -n curl --noproxy '*' --max-time 5 -sS -X POST -o /dev/null -w '%{http_code}' http://127.0.0.1:8000/__test__/accounts)" = 404
  echo "HTTPS, API readiness, web, worker process and loopback binding OK"
}
case "${1:-}" in
  up)
    compose config -q
    test -z "$(compose ps -aq)" || { echo "Stop this stand before starting it again" >&2; exit 1; }
    compose up -d --wait --wait-timeout 120 db storage
    compose run --rm --no-deps -T api migrate
    compose run --rm --no-deps -T api ensure-bucket
    compose up -d --wait --wait-timeout 120
    check ;;
  check) check ;;
  stop) compose down --volumes --timeout 55 ;;
  snapshot)
    test ! -e snapshot
    test ! -e snapshot.partial
    compose down --volumes --timeout 55
    cp -a state snapshot.partial
    mv -T snapshot.partial snapshot ;;
  restore)
    test -d snapshot/keys
    test ! -e previous
    test ! -e restored
    compose down --volumes --timeout 55
    cp -a snapshot restored
    if [[ -e state ]]; then mv -T state previous; fi
    mv -T restored state || { if [[ -d previous ]]; then mv -T previous state; fi; exit 1; } ;;
  *) echo 'init | up | check | stop | snapshot | restore' >&2; exit 2 ;;
esac
