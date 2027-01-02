# ADR-0034: Private aggregate monitoring

- Status: owner decision, 2026-12-26, wording pending owner review
- Reviewed: scope approved by the owner, final text pending
- Decider: project owner
- Related: [ADR-0008](0008-hosting-and-data-residency.md), [ADR-0033](0033-free-beta-exceptions.md#ssh-access), [proposal 0014](../proposals/0014-private-monitor.md)

## Context

Repeated live queries from dashboards can slow down lessons. The command line remains the sole operator control plane.

## Decision

Permit one independent HTTPS viewer of allowlisted aggregate health measures. Its listener and peer are explicit private addresses on a dedicated network; loopback is for isolated tests. Authenticate the owner Mac at the WireGuard boundary. Browsers validate the HTTPS server certificate for the private listener address. No public ingress, credentials shared with the product, account access, operation endpoints, database access or live provider calls. A timer reads one bounded local snapshot independently of visitors. Fail closed on missing or stale observations. No live activation is authorized by this record.

## Alternatives considered

Public origin reuse expands exposure. Polling live dependencies per tab multiplies production work. A desktop-only file prevents direct access on a private network.

## Consequences

Private networking, server certificate rotation and loss of the device require an operator outside the viewer. Revoke a lost Mac by closing the viewer ingress, removing its WireGuard peer and restarting or stopping the viewer to terminate existing connections. Set a resource budget independent of the API before enabling a live instance.

## Where it is applied

[FR-16](../requirements/functional.md#fr-16-operator-administration), [monitor contract](../../knowledge/specs/admin-monitor.md), [threat model](../threat-model.md#private-monitor-pending-owner-review) and the repository security rules.

## First implementation boundary

The owner approved a separate executable in the existing Go module on 2026-12-26. Only Overview and Monitoring are in the first implementation. Approval of the interactive design does not authorize a privileged API, an additional operator device or production deployment. Further capabilities require a new decision before implementation. Wording pending owner review.

## Host observations

The owner approved implementing a separate Linux host collector and rehearsing it on an isolated stand. It publishes bounded host observations to the viewer's local input file under a separate operating system identity. Metrics whose sources are unavailable remain explicitly unknown. The collector makes no product database or provider calls. See the [deployment runbook](../../admin/README.md) for limits and activation checks. Approval to provision production networking, issue keys or deploy remains separate. Wording pending owner review.

The owner approved adding the site and API status from the existing host check and verifying it on an isolated stand. An independent one-shot publisher exports only the result level and the original measurement time. The panel treats absent, invalid or expired results as unknown. Reuse the current check cadence and leave its alert handling in place. The publisher shares the private monitor's resource budget and makes no network calls. Production installation requires separate approval. Wording pending owner review.

The owner approved separate p95 readings for successful API reads and writes and verification of their accuracy and cost on an isolated stand. Use the last 24 completed hours when the class has at least 20 eligible requests in that interval, otherwise use the last seven days of completed hours. Show the window, count and partial history. If the longer window has fewer than 20 eligible requests, show the latest eligible duration when available, including a reading from the current hour. Reuse existing access timing. Persist only bounded hourly counters and the latest duration of each class per hour in an API-only directory, and publish a bounded local projection without request labels or identifiers. Production activation requires separate approval. Wording pending owner review.

## WireGuard and the production readiness trial

The owner approved a dedicated WireGuard tunnel for one owner Mac on 2026-12-26, wording pending owner review. Once separately authorized for provisioning, the application host may accept one public IPv4 UDP listener for WireGuard. This is a scoped network exception alongside [ADR-0033](0033-free-beta-exceptions.md#ssh-access). The private HTTPS listener accepts only the Mac's tunnel address on the tunnel interface. The peers route only the opposite tunnel address. The deployment disables forwarding, preserves the IP address pair and keeps the site's existing routes, ingress and SSH access. The port-only exception follows below. Restrict the public UDP source range where the Mac's connectivity permits. A new VPN peer or an unrestricted UDP source range needs a separate decision.

The owner approved removing browser client certificates for the read-only monitor on 2026-12-26, wording pending owner review. This supersedes the original mTLS requirement. A process on the enrolled Mac that can use the tunnel can read the aggregate. A disclosed WireGuard key can grant the same access until it is revoked. Retain the exact WireGuard peer, per-interface firewall and address checks, and verify the HTTPS server identity in Chrome and Safari.

The owner approved the private name `admin.ovcplatform.ru` and the standard HTTPS port on 2026-12-26, wording pending owner review. Resolve the name to `10.203.83.1` locally on the owner Mac. The firewall may translate destination TCP port `443` to `8443` on that same address only for packets entering `wg-ovc` from `10.203.83.2` to `10.203.83.1`. This port-only exception preserves the source and destination addresses, leaves forwarding disabled and keeps nginx out of the viewer path. The HTTPS listener continues to bind to `10.203.83.1:8443`. Its certificate includes the private IP and DNS name as exact SANs. The viewer accepts the configured DNS authority with an implicit or explicit port `443`, alongside the existing private IP authority. Keep the public site's listeners and routes unchanged.

The isolated container rehearsal is preliminary evidence for the collector and HTTPS boundary. With no spare Linux VM, verify the effective systemd controls and impact in a separately approved, time-limited trial on the application host. Use the combined limit of 5% of one core and 96 MiB. Compare p95 over two comparable windows of ordinary API traffic, with the monitor stopped and running. Use a temporary, bounded nginx timing log written only for selected API traffic. Its fields are a fixed read or write class, response status and duration. Keep the existing log policy and remove the temporary log at the end of the trial.

The trial passes only with adequate samples, p95 at most 105% of baseline and within the applicable latency target, no new `5xx`, failed lesson joins or OOM events, and an independent availability signal. Stop the trial on a budget or availability breach. If observations are insufficient at the deadline, record the result as unverified and stop the monitor. The [runbook](../../admin/README.md) defines the checks and rollback. Approval of this decision does not authorize provisioning the network, changing nginx, issuing credentials, or installing or starting the service on the working VM.

## BBB host readings and 30-day history

Owner-approved extension, wording pending owner review. Allow one isolated sender on the video host to call only the local `getMeetings` operation every 30 seconds, using a precomputed operation-specific checksum. The raw reply is sensitive. Process it in memory on that host and discard it. Only numeric totals and host counters may leave over a dedicated mutually authenticated TLS connection from BBB to one private receiver on the application host. Keep the viewer, product API, worker and lesson clients outside that collection path. This exception grants no control operation, provider credential to the viewer, public listener or additional Mac peer.

Allow the receiver to keep up to 30 days of five-minute peaks for both hosts in one local bounded file. Keep live readings in volatile storage. Use separate service accounts, resource ceilings and dedicated machine identities. Gaps carry no readings. An unavailable sender does not establish that the server is asleep. The recorded room count has no effect on admission limits. Browser WebRTC statistics, per-room history, raw logs and user identifiers are outside this decision. Deployment, new credentials and network changes require separate approval.

## Optional server-side WebRTC aggregates

Owner-approved scope, wording pending review. Extend the BBB exception to one fixed loopback GET of the SFU core metrics every 30 seconds. Use the existing sender, mutually authenticated channel and private viewer. Keep the extension off by default. No browser instrumentation, new public endpoint, provider credentials, per-room series, participant identifiers, raw exposition storage or access from the product API. Enabling the exporter or deploying changes on either production host requires separate approval.

Allow counts of active WebRTC producers and consumers, ICE completion and failure events, DTLS failure events and the fraction of low RTP score events by direction and media kind. Suppress sparse score windows on BBB as specified in [admin-monitor](../../knowledge/specs/admin-monitor.md). The scores are an event diagnostic. They cannot establish packet loss, user experience or capacity. Keep a separate bounded 30-day series of five-minute maxima. Leave the existing history and inactive sender wire format unchanged.
