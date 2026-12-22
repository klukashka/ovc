# Proposal 0013: Power management for a dedicated video host

- Status: draft, wording pending owner review
- Date: 2026-12-21
- Related: [FR-4.6 and FR-5.1](../requirements/functional.md), [video](../../knowledge/specs/realtime-and-video.md), [ADR-0004](../decisions/0004-bigbluebutton-primary-provider.md), [ADR-0033](../decisions/0033-free-beta-exceptions.md), [threat model](../threat-model.md)

## Motivation

A dedicated host can spend most of the day waiting for lessons. The tutor can enter ten minutes before a lesson. Starting the host at that point would make the tutor wait for boot. Losing a live lesson is more costly than keeping an idle machine running.

## Proposal

An always-on controller outside the video VM owns one serialized policy instance per configured host. The first change implements only the decision logic in `backend/internal/services/videohost`. No application process uses it yet. It grants no access to a room and does not enable the real provider.

- Poll every 30 seconds. Take a complete snapshot of all relevant scheduled and live lessons across tutors, including the next warm-up horizon and lessons still in their grace period. Include no names, contact details or lesson content. Use a common clock. Timestamp the oldest required observation. Discard the idle interval on missed samples over one minute, repeated samples, clock regression, a relevant revision change or controller restart.
- Request start on a confirmed powered-off VM from 20 minutes before the scheduled start until 30 minutes after the planned end, exclusive. Keep a live lesson protected until its state changes. Ignore ended and cancelled lessons. Recompute on schedule edits. Manual start and certificate maintenance request power. A stop override alone only keeps a running host on.
- A running VM must also pass authenticated provider readiness checks. The controller must preserve OVC's role, membership, lesson window and room limits. Availability is a host signal only. An unknown state, stale or incomplete observations and readiness failures prohibit shutdown. A failed start or readiness deadline must raise one incident on the existing support channel, followed by one recovery notice.
- Begin draining only after 15 continuous minutes of confirmed idleness. Require no protected lesson, open provider room, pending admission, creation, uncertain cleanup, maintenance or override. An empty room still counts as a room. The nonzero revision must change on relevant activity between polls, including admission and override changes, even if the final state looks identical. Do not advance it for unrelated edits or for the controller's own fence.
- Serialize the drain with every admission, schedule mutation and manual command. Block new admissions, settle outstanding requests and obtain a fresh snapshot after acquiring the exclusive fence. Confirm within one minute of the last idle sample. Any conflicting request invalidates the drain. A stop decision is single-use and valid only while the caller still holds that fence. The future integration must atomically persist the stopping state before dispatch, keep admissions blocked until reconciliation, and cancel on loss of ownership. No shared mutable policy across goroutines. No cloud call inside a database transaction.
- While off, the host cannot renew its own certificate. An external maintenance schedule must wake it, preserve the hold through renewal and verify HTTPS and TURN before releasing it. Disable automatic stops until renewal and monitoring have an independent path.

## Alternatives

Keeping the VM running is the fallback. A fixed evening schedule misses rescheduled lessons. Counting only connected participants misses pending joins, reconnects and active classrooms.

## Plan

1. Exercise the pure policy with synthetic timestamps and state transitions, including a join between drain and confirmation, changed revisions and stale observations.
2. Add aggregate database queries, a durable admission fence and a single controller with a read-only observation mode. Prove concurrency against PostgreSQL and a local provider. Verify shutdown is impossible when any path can admit a participant outside the fence.
3. Validate scoped cloud credentials and the exact VM identifier separately. Permit only inspection, start and stop for that VM. Persist command intent, reconcile asynchronous transitions before retries and bound boot time. Add owner controls, audit events, maintenance and deduplicated support alerts. Exercise failure and recovery without touching the live VM.
4. Obtain separate approval for live trials. Measure cold boot to real audio and video, confirm address retention, cost, certificate renewal and two overlapping lessons. Activate only after the remote checks and operator review. Roll back by disabling automation and leaving the VM on.

## Risks and open questions

Measure the warm-up margin and review the provider's billing for disks and addresses. Confirm that non-OVC clients cannot create rooms during a drain. Resolve the outstanding two-way media check before using a healthy API response as evidence of video readiness. A snapshot alone cannot prove that no competing request was admitted.

## Controller stage (pending owner review)

The [controller](../../knowledge/specs/realtime-and-video.md#video-host-controller) now implements aggregate observation and durable intent transitions. No production process starts it. An operator must confirm exclusive ingress, database permissions, command authorization and independent maintenance before activation.

## Compute adapter stage (pending owner review)

The video host monitor supports a single [Compute API](https://docs.openstack.org/api-ref/compute/) server, inspection and asynchronous power actions. Its caller must supply a short-lived token. A local identifier check alone cannot limit the authority of a stolen token. Verify the provider role, endpoint and scope before connecting a scheduler. The monitor remains disconnected from production.
