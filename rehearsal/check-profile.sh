#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
pins=$(sed -n '/^  sha256sum -c - /,/^PROFILE$/p' stand.sh | sed '1d;$d')
test "$(printf '%s\n' "$pins" | awk '{print $2}' | xargs)" = "compose.yaml init.sh nginx.conf"
printf '%s\n' "$pins" | shasum -a 256 -c -
test "$(grep -c 'ports:' compose.yaml)" = 1
for value in '127.0.0.1:18443:8443' 'OVC_HTTP_ADDR: 127.0.0.1:8000' 'OVC_TEST_CONTROL: "0"' 'OVC_MAIL_BACKEND: sink' 'OVC_MEETING_PROVIDER: fake' 'POSTGRES_DB: ovc_rehearsal_test' '/ovc_rehearsal_test?sslmode=disable'; do
  grep -Fq "$value" compose.yaml
done
