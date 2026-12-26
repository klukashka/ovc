# Proposal 0014: A private view of service health

- Status: accepted in scope, wording pending owner review
- Reviewed: scope approved by the owner on 2026-12-26
- Author: OVC engineering
- Date: 2026-12-26
- Related: [FR-16](../requirements/functional.md#fr-16-operator-administration)

## Motivation

The owner needs an overview on desktop and phone without each browser querying the production service.

## Proposal

Display one bounded aggregate snapshot in a standalone process with no access to account data. Keep all interventions in the existing command line tool.

## Alternatives

An authenticated page in the public product would couple failures and privileges. A local file would require a separate update workflow per device.

## Plan

First validate the private viewer against synthetic snapshots, including expired data, rejected peers and the cost of concurrent readers. Provisioning the private network, a producer, owner devices and production capacity is a separate step.

## Risks and open questions

The collector must be isolated and costed before deployment. A shared host cannot monitor its own total outage. Keep external availability alerts independent.

## Decision

On 2026-12-26 the owner approved the private read-only scope of [ADR-0034](../decisions/0034-private-monitor.md). See the [monitor specification](../../knowledge/specs/admin-monitor.md).

## Delivery plan after the monitor

Design approved for prototyping on 2026-12-26. Proposed contracts only, pending owner review. None of these operations belongs in the monitor binary. Authorize each capability independently in a separate management service before exposing a control. Keep the public router and its user sessions out of this network. Resolve the operator identity on the server. Require reauthentication, an explicit affected target, expected revision, fresh authorization, an idempotency key and an audit receipt for each mutation. Reject stale or conflicting actions before dispatch. Never blindly retry a provider call with an unknown outcome.

| Stage and area | Candidate private contract | Boundary and acceptance check |
|---|---|---|
| 1. Overview and monitoring | GET /snapshot | Only bounded aggregates. A missing, expired or invalid file exposes no counters. All readers share the same sample. |
| 2. Users | GET /accounts by exact reference or bounded search, POST /accounts/{id}/block or /unblock | Separate lookup and suspension permissions. Redact contacts, never expose messages or impersonate an account. A repeated command produces one audited transition. |
| 2. Security | GET /audit with bounded pagination, POST /alerts/{id}/acknowledge | Separate audit reader and incident responder. Acknowledgement cannot erase history or grant access. |
| 2. Storage | GET /quotas, POST /accounts/{id}/quota | Allow usage totals only, no file links. Recheck usage and refuse a quota below it. |
| 3. Video | GET /rooms, POST /rooms/{id}/end, POST /power/intents | Distinct permissions for roster, termination and power. Existing admission and controller interlocks remain authoritative. Refuse a stop during a booking, live room or ambiguous state. |
| 3. Backups | GET /recovery-points, POST /restore-checks | Separate verifier in isolation. Return an outcome only. Neither downloads nor production restore through this interface. |
| 4. Support | GET /tickets, POST /tickets/{id}/replies or /resolve | Scope to assigned tickets. No access to private teaching conversations. Test redaction, text rendering and duplicate delivery. |
| 4. Finance | GET /payments, POST /payments/{id}/refund-intents | A separate billing decision must precede payment controls. Verify the refundable balance, require confirmation, reconcile pending operations and test duplicate provider callbacks. |
| 5. Settings | GET /settings, POST /settings/{key}/revisions | Only named, typed settings for registration, default quota, future pricing and automatic start. Test rollback, existing contracts and a concurrent edit. No raw configuration or secrets. |

Each stage needs a new owner decision, a threat-model update, tests of role separation and denial, independent and security reviews and a gate. Start with isolated identities and synthetic data. Never use a browser to execute shell commands. A service failure must not delay a lesson, user request or worker job. Keep all unimplemented controls absent. Production credentials and network provisioning require separate approval.
