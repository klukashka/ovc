# ADR-0033: Free public beta operating exceptions

- Status: owner decision, 2026-12-20, wording pending owner review
- Reviewed: scope approved by the owner on 2026-12-20, final text pending
- Decider: project owner
- Related: [data residency](0008-hosting-and-data-residency.md), [pilot deployment](0013-pilot-deployment.md), [registration](0032-public-beta-eligibility.md), [release criteria](../roadmap.md#before-the-pilot)

## Context

The free beta run by an individual uses an existing installation. The pilot design assumes a different infrastructure, an empty initial database and a longer recovery window. Recreating a test account could discard genuine acceptance history. This record specifies the transition and its limits. Public activation is a separate owner decision.

## Decision

These exceptions are confined to this free beta. Review them at a change of operator, provider, data scope or recovery design. They expire when the free beta ends or the individual entrepreneur takes over, whichever comes first. The owner must close or replace each exception before relying on it beyond that boundary.

### Existing account

Allow one existing verified tutor controlled by the owner to continue as an ordinary tutor under [ADR-0032](0032-public-beta-eligibility.md). Immediately before opening registration, repeat the [aggregate checks](../../knowledge/reviews/free-beta-readiness-47db979b.md#account-transition). Require the same owner-controlled account, current separate consent and agreement records with valid timestamps, ordinary quotas, no additional privileges and no live test or student data. Leave historical deletion markers to the normal cleanup process. Preserve existing acceptance records without copying, backdating or inferring consent. If any condition fails, keep registration closed and prepare a clean database or obtain a separate transition decision. Do not delete or promote an account as part of the check.

### Hosting, backups and recovery

For this installation only, amend the hosting and backup choices of ADR-0008 and ADR-0013. Use VK Cloud for the application, private object storage and a separate private backup bucket. Use daily encrypted PostgreSQL base backups, native WAL archiving and hourly encrypted file checkpoints. Retain seven days plus the base and segments needed at the start of the window. Check archive backlog and free space. Keep recovery access outside the VM. Explicitly accept the common provider failure risk.

Accept a clean, network-isolated restore on a separate Mac in place of the new-VM drill for this beta. Verify a non-empty file against its database reference and original digest. Use a common recovery point for files and database. The WAL timeout alone cannot bound combined data loss. Before reopening after a restore, reconcile later deletions and access changes, verify integrity and obtain an operator decision. Do not claim a full seven-day window until the oldest required point and its chain have been verified.

### SSH access

For the free beta only, the owner accepts SSH from changing source addresses instead of the named source addresses in ADR-0013. The operator has no fixed address. Keep public-key authentication, refuse root, password and keyboard-interactive login, and keep host firewall rate limiting on IPv4 and IPv6. This exception authorises no new accounts, keys, ports or agent access. It grants no public database access.

The operator verifies these controls at cutover and after access changes. If a control fails or a key is suspected compromised, use the provider console to restrict access and revoke affected keys before resuming remote administration. Before this exception expires, test a private management path or named sources and emergency console access before removing the existing route.

### Whiteboard service SSH channel

Owner decision, 2027-01-02, wording pending owner review. For the free beta, permit one dedicated SSH service identity from the conferencing VM's fixed egress address to the application host's existing SSH listener. Permit local forwarding to one exact IPv4 loopback destination for the whiteboard bridge. Restrict both the account and the key to that destination. Refuse shell, exec, subsystems, remote forwards, stream-local forwards, agent and X11 forwarding, TTYs and tunnel devices. Pin the application host's SSH host key on the conferencing VM. Keep the operator's existing access controls and the owner-monitor network independent.

The forwarding process on the conferencing VM listens only on loopback. The application host's loopback relay reaches only the API listener in its existing container network namespace. That listener requires TLS 1.3 and the dedicated BBB client certificate. Keep the SSH and TLS identities independent. Issue the client and server identities for this service and keep signing and private keys out of the repository, browser and logs. Verify access restrictions, certificate expiry monitoring and recovery after the tunnel and API restart before activation. The operator can revoke the channel independently of the ordinary video API. See [whiteboard activation](../../knowledge/specs/whiteboard-beta-operations.md).

### Mail and logs

Allow Timeweb SMTP with manual handling of authenticated permanent bounces and complaints in place of automated intake. The owner checks delivery failures and support reports daily, confirms source, event time and affected account, and applies the [operator procedure](../../knowledge/specs/accounts.md) once. Reject stale or duplicate reports. Never use a complaint to block login. If reliable receipt or suppression fails, suspend optional mail until resolved. Confirm the reporting channel and provider terms before launch. Domain authentication and delivery checks still apply.

Defer final operational evidence of host journal retention and provider log rotation until the commercial transition. Before activation, confirm that the mail contract meets the 30-day cap in [ADR-0024](0024-legal-documents-and-student-data.md). Keep existing minimisation, disclosure and retention obligations. This grants no extension of any retention limit. Resolve conflicting contract terms or an observed overrun before processing affected data. Keep credentials, message bodies and private records out of audit evidence.

### Release process and disabled features

Defer removal of the pre-release tooling until the commercial transition. This scheduling exception does not grant permission to use stacked gates, relaxed reruns or reduced review after the first real user. Apply the stricter rules of [ADR-0011](0011-tiered-verification.md) and [ADR-0018](0018-targeted-checks-and-merge-gate.md) at that boundary. Keep the full security review, change checks, exact-tree gate and explicit owner approval for merging. Keep recording, web push and external sign-in disabled pending their own decisions. The [private rehearsal](0031-private-rehearsal.md) remains isolated.

### Video lessons in the free beta

Owner decision, 2026-12-20, wording pending owner review. Include BigBlueButton lessons without recording in the beta launch criteria. A local exercise of the adapter with synthetic participants does not authorize a release. Keep process selection disabled until the [remote probe](0004-bigbluebutton-primary-provider.md) passes. Before enabling video, review the results and the exact provider configuration in a separate change. Keep opening in a new tab available and leave embedding off pending browser evidence. Do not open registration on the assumption that a successful local exercise proves media or capacity.

For this free beta only, the owner defers physical iPhone Safari testing, including camera and microphone permissions under [slice 7](../../knowledge/plans/slice-7.md#remote-prerequisites-and-probe-before-live-provider-acceptance) and the new-tab check in the [activation checklist](../../knowledge/plans/slice-7-remote-activation-checklist.md). A slow join may leave a blank tab on iPhone. Keep the new-tab path, leave embedding disabled, and do not claim verified iPhone support. Test on a real iPhone before claiming support or leaving the free beta, whichever comes first. The iPhone exception covers only that device.

For the free beta the owner also defers manual video verification on macOS Safari. A schedule join, media permissions or reconnect may fail in this browser. Keep embedding disabled and open the lesson in a new tab. Do not advertise verified Safari support. Follow the [manual Safari procedure](../../knowledge/research/meet-activation-75b0d312.md) before claiming support or leaving the free beta, whichever comes first. Both deferrals concern browser verification only. All other provider activation conditions still apply.

Owner decision, 2026-12-23, wording pending owner review. For the free beta accept the lack of live reproduction of two [cleanup interleavings](../../knowledge/plans/slice-7-remote-activation-checklist.md), an unchanged generation after a refused End and a revocation conflict. Recreating an identifier outside OVC or replaying Create could invalidate generation checks and leave a room open or affect a replacement. Require exclusive creation by OVC, one dispatch per identifier, a single upstream without retries and refusal on uncertain revocation. Retain refusal tests. Suspend new admissions on evidence of replay or external recreation. Recheck on proxy or provider changes and resolve both cases before the free beta ends.

## Alternatives considered

A fresh database remains the fallback if eligibility changes. The original pilot infrastructure remains an option for the next release. Automatic provider feedback would reduce operator workload but requires a verified event source.

## Consequences

The owner tracks the [open checks](../../knowledge/reviews/free-beta-readiness-47db979b.md#activation-checklist) before switching traffic. If a condition ceases to hold, stop the affected operation, preserve evidence and reassess the exception. These decisions do not authorise unrestricted rollout or replace review of the final texts.

## Where it is applied

The [roadmap](../roadmap.md#before-the-pilot) identifies the beta scope. This decision changes neither runtime configuration nor verification permissions.
