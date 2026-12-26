#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
revision=$(git rev-parse HEAD)
test -z "$(git status --porcelain --untracked-files=all)"
out=${1:?supply a new absolute directory outside the checkout}
case "$out" in /*) ;; *) exit 2 ;; esac
mkdir -m 700 "$out"
out=$(cd "$out" && pwd -P)
case "$out/" in "$(pwd -P)/"*) exit 2 ;; esac
bash rehearsal/check-profile.sh
test ! -L frontend/dist
for file in frontend/pnpm-workspace.yaml tools/docs/pnpm-workspace.yaml; do
  grep -qx "minimumReleaseAge: 20160" "$file"
done
test "$(node -v)" = "v$(cat frontend/.node-version)"
(cd frontend && pnpm install --frozen-lockfile && node scripts/check-release-age.ts && pnpm build)
test -z "$(find frontend/dist ! -type d ! -type f -print)"
test -z "$(find frontend/dist -type f ! \( -path frontend/dist/manifest.webmanifest -o -name '*.html' -o -name '*.css' -o -name '*.js' -o -name '*.svg' -o -name '*.woff' -o -name '*.woff2' -o -name '*.png' -o -name '*.webp' \) -print)"
test -f frontend/dist/index.html
cp -R frontend/dist "$out/web"
chmod -R a+rX "$out/web"
for cmd in api worker; do
  (cd backend && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -mod=readonly -trimpath -buildvcs=false -o "$out/$cmd" "./cmd/$cmd")
done
chmod 755 "$out/api" "$out/worker"
cp rehearsal/{compose.yaml,nginx.conf,init.sh,stand.sh} "$out/"
chmod 755 "$out/init.sh" "$out/stand.sh"
chmod 644 "$out/nginx.conf"
test "$(git rev-parse HEAD)" = "$revision"
test -z "$(git status --porcelain --untracked-files=all)"
printf '%s\n' "$revision" > "$out/revision"
