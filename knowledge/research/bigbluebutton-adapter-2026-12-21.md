# Partial remote provider check, 2026-12-21

Scope approved by the owner for up to five sequential synthetic rooms. Three created. This record covers the adapter from ad5fdfd9, BigBlueButton 4.0.8 and LiveKit 1.13.10. No production selection, rollout, capacity or embedding approval follows. See [ADR-0004](../../docs/decisions/0004-bigbluebutton-primary-provider.md), the [slice plan](../plans/slice-7.md) and the [activation checklist](../plans/slice-7-remote-activation-checklist.md).

An ephemeral Linux amd64 probe ran on the video host as a dynamic user with no home access. The provider secret went through stdin on the host. The client used system roots, SHA-256, a reserved invalid public callback origin, synthetic participants and no presentation. No live credentials, meeting identifiers or signed URLs are part of this record.

For one synthetic lesson, generate a fresh random room and routing key per cycle. Create through the existing adapter with recording off, inspect the generation, require stale create time to fail locally in JoinLink for each role, then request each current signed link without following redirects. Require HTTPS and the same host with a client path. Time EndMeeting, then independently inspect for the adapter's absent state before starting the next cycle.

| Cycle | Moderator | Viewer | End duration (ms) | Absence confirmed from start of End (ms) |
| --- | --- | --- | --- | --- |
| 1 | 302 | 302 | 113 | 133 |
| 2 | 302 | 302 | 78 | 96 |
| 3 | 302 | 302 | 106 | 140 |

All three passed the five-second target in this sample. No media client followed these redirects. A redirect does not establish in-room permissions. The repeated create/end sequence is not a full scheduled-lesson restart through OVC. Callback delivery, provider-side stale-link rejection and disconnect behavior remain unverified.

Separate Chromium runs using direct provider links and fake devices demonstrated video decoded on both ends (139 and 317 frames) and increasing received audio bytes and energy on both ends over twelve seconds. The owner reported zero recordings from these runs. This does not establish deletion of raw events. The isolated startup and adapter checks passed with race instrumentation on a synthetic database and local object storage. The startup test invokes the cleanup handler directly. It does not exercise worker scheduling, durable acknowledgement or process startup with BBB. The initial startup test setup lacked object storage settings and was repeated with disposable storage.

Keep provider selection disabled. Complete the remaining slice checks, including real device and browser tests, simultaneous lessons, admission limits, restart and callback behavior, external destinations and retention checks before enabling the provider.

## Local restart check on e3ceebfc

The isolated startup test uses PostgreSQL and an in-process HTTPS provider. Both the tutor and student enter a scheduled lesson through the lifecycle service. Restart changes the provider ID and creation time. The simulator rejects both previous tickets and accepts both replacements with their original roles. The test verifies generation handling against this simulator only. It does not verify the real provider's admission policy, signature validation or browser reconnection. The separate cleanup test calls the worker handler directly. The ordinary API and worker still refuse provider selection.
