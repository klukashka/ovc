# Frontend js-yaml advisory, 2026-12-30

Checked 2026-12-30. [OSV GHSA-2xrw-5p2q-h55j](https://api.osv.dev/v1/vulns/GHSA-2xrw-5p2q-h55j) reports uncontrolled resource consumption in the 4.x line before 4.3.3. The frontend pinned 4.3.2 directly. Updating only the direct dependency left another 4.3.2 resolution because Redocly pinned that version exactly.

The [js-yaml registry record](https://registry.npmjs.org/js-yaml) dates 4.3.3 to 2026-12-06. The [Redocly registry record](https://registry.npmjs.org/@redocly%2fopenapi-core) dates 1.34.25 to 2026-12-08. This patch is within the existing openapi-typescript range of ^1.34.6. The only change in the declared runtime dependencies from 1.34.20 to 1.34.25 is the exact js-yaml pin. Both releases meet the 14-day age policy. The registry tarballs match the SHA-512 values in the frontend lockfile. No scanner or release-age exception is needed.

## Documentation tools

Checked 2026-12-31. The documentation scanner reported [GHSA-rx28-c24h-x234](https://api.osv.dev/v1/vulns/GHSA-rx28-c24h-x234) and [GHSA-w7p6-25gg-jppr](https://api.osv.dev/v1/vulns/GHSA-w7p6-25gg-jppr) for ws 8.23.1. Both advisories identify 8.23.2 as the fixed release on the 8.x line. The [npm registry](https://registry.npmjs.org/ws) dates 8.23.3 to 2026-12-16 10:50 UTC. It satisfies the existing ^8.21.3 range in puppeteer-core 25.13.0 and the 14-day age policy. Its archive matched the SHA-512 integrity in the documentation lockfile. No other documentation dependency changed.
