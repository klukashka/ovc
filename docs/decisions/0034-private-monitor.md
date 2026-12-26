# ADR-0034: Private aggregate monitoring

- Status: owner decision, 2026-12-26, wording pending owner review
- Reviewed: scope approved by the owner, final text pending
- Decider: project owner
- Related: [ADR-0008](0008-hosting-and-data-residency.md), [proposal 0014](../proposals/0014-private-monitor.md)

## Context

Repeated live queries from dashboards can slow down lessons. The command line remains the sole operator control plane.

## Decision

Permit one independent HTTPS viewer of allowlisted aggregate health measures. Its listener and peer are explicit private addresses on a dedicated network; loopback is for isolated tests. Require a dedicated client CA and an exact owner certificate on every connection. No public ingress, credentials shared with the product, account access, operation endpoints, database access or live provider calls. A timer reads one bounded local snapshot independently of visitors. Fail closed on missing or stale observations. No live activation is authorized by this record.

## Alternatives considered

Public origin reuse expands exposure. Polling live dependencies per tab multiplies production work. A desktop-only file prevents direct access on a private network.

## Consequences

Private networking, certificate rotation and loss of the device require an operator outside the viewer. Rotate by replacing the pinned certificate and restarting the viewer, terminating existing connections. Set a resource budget independent of the API before enabling a live instance.

## Where it is applied

[FR-16](../requirements/functional.md#fr-16-operator-administration), [monitor contract](../../knowledge/specs/admin-monitor.md), [threat model](../threat-model.md#private-monitor-pending-owner-review) and the repository security rules.

## First implementation boundary

The owner approved a separate executable in the existing Go module on 2026-12-26. Only Overview and Monitoring are in the first implementation. Approval of the interactive design does not authorize a privileged API, an additional operator device or production deployment. Further capabilities require a new decision before implementation. Wording pending owner review.

## Host observations

The owner approved implementing a separate Linux host collector and rehearsing it on an isolated stand. It publishes bounded host observations to the viewer's local input file under a separate operating system identity. Metrics whose sources are unavailable remain explicitly unknown. The collector makes no product database or provider calls. See the [deployment runbook](../../admin/README.md) for limits and activation checks. Approval to provision production networking, issue keys or deploy remains separate. Wording pending owner review.
