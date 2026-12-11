# Go tools module release evidence, 2026-12-11

Checked on 2026-12-11 Moscow time. Both official records, [GO-2026-7051](https://api.osv.dev/v1/vulns/GO-2026-7051) and [GO-2026-7052](https://api.osv.dev/v1/vulns/GO-2026-7052), list x/net v0.64.0 as the first fixed module version. The records separately identify Go 1.27.5 and 1.26.12 as fixed standard-library releases.

| Selected module | Go proxy UTC timestamp | Official metadata |
| --- | --- | --- |
| x/net v0.64.0 | 2026-12-08 21:49:24 | [tag metadata](https://proxy.golang.org/golang.org/x/net/@v/v0.64.0.info) |
| x/crypto v0.60.0 | 2026-12-04 22:11:39 | [tag metadata](https://proxy.golang.org/golang.org/x/crypto/@v/v0.60.0.info) |
| x/mod v0.42.0 | 2026-10-09 20:24:17 | [tag metadata](https://proxy.golang.org/golang.org/x/mod/@v/v0.42.0.info) |
| x/sync v0.25.0 | 2026-10-15 16:17:03 | [tag metadata](https://proxy.golang.org/golang.org/x/sync/@v/v0.25.0.info) |
| x/sys v0.50.0 | 2026-11-06 19:57:40 | [tag metadata](https://proxy.golang.org/golang.org/x/sys/@v/v0.50.0.info) |
| x/telemetry v0.0.0-20261009151841-97e8ea77aa2a | 2026-10-09 15:18:41 | [revision metadata](https://proxy.golang.org/golang.org/x/telemetry/@v/v0.0.0-20261009151841-97e8ea77aa2a.info) |
| x/term v0.48.0 | 2026-11-09 16:29:12 | [tag metadata](https://proxy.golang.org/golang.org/x/term/@v/v0.48.0.info) |
| x/text v0.44.0 | 2026-11-09 16:29:39 | [tag metadata](https://proxy.golang.org/golang.org/x/text/@v/v0.44.0.info) |
| x/tools v0.52.0 | 2026-10-10 19:29:17 | [tag metadata](https://proxy.golang.org/golang.org/x/tools/@v/v0.52.0.info) |

The resolution ran on Go 1.27.4 with sum.golang.org enabled. The `go mod graph` output connects x/net to x/crypto, x/sys, x/term and x/text. It connects the selected x/text to x/tools, x/mod and x/sync, and the selected x/tools to the telemetry revision. Every transitive selection exceeds 72 hours. The x/net threshold is 2026-12-11 21:49:24 UTC. The [owner decision](../../docs/decisions/0017-dependency-release-age.md#one-time-tools-module-exception) records the exception.

The full gate's `govulncheck` output identified standard-library findings GO-2026-7052, GO-2026-7051, GO-2026-7049, GO-2026-7039, GO-2026-7038 and GO-2026-7037. The [official release feed](https://go.dev/dl/) lists Go 1.27.5 as stable. Its [Go toolchain proxy metadata](https://proxy.golang.org/golang.org/toolchain/@v/v0.0.1-go1.27.5.linux-amd64.info) records 2026-12-04 21:51:27 UTC, beyond the required three days at adoption.
