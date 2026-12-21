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

## Schedule checks on c1f59425

The isolated branch keeps real provider selection disabled in normal API and worker binaries. `TestBBBJoinThroughTheLessonAPI` uses a loopback TLS peer, ordinary lesson routes and a temporary database. It checks the role, generation, destination, signed query and cache policy for both authorized joins. A linked student before the tutor gets 409. A different student of that tutor gets 404 after the tutor joins. Neither response exposes the meeting origin. `TestBBBRefusesStudentsOutsideTheLesson` checks the service refusals directly.

Two lesson-room scenarios passed in Chromium, Firefox and WebKit with the shared fake provider (six cases). They cover the waiting student's live update without reloading and viewer entry under the student's own name.

### Remote schedule probe

An isolated API harness served a built OVC frontend with synthetic accounts and a disposable database. The real provider adapter ran on the meeting host behind a temporary SSH transport. Its secret stayed on that host. Chromium used synthetic devices, cached client assets and the real meeting service. The callback destination was deliberately invalid. The probe invoked worker ticks explicitly.

On a direct route, `TestRemoteR4` passed in 47.36 seconds. The waiting student received 409 and an unrelated student received 404. Both authorized users entered from the lesson buttons before and after a successful restart. All four OVC WebSocket upgrades returned 101 and all four joins returned 200. Only the tutor saw the presenter slide controls.

The tutor connected audio first in the original room and the student connected audio first in the replacement. All four connections succeeded on the first attempt with automatic retry disabled. Over 18 seconds the tutor and student received 169296 and 171440 audio bytes respectively, then 171673 and 170229 after restart. Sent bytes and received audio energy increased on both sides in both rooms. End returned 200, no cleanup remained pending and the provider reported both meetings stopped with zero recordings.

An earlier direct client script clicked a generic retry button without retaining the error code. The new probe fails on the microphone retry prompt and captures connection states. The earlier cause remains unconfirmed. This exercise does not establish rejection of prior links by the real provider, callback delivery, real device behavior or production readiness. The remote activation checklist remains open.

A repeat over the VPN route passed in 173.93 seconds with the same role order and restart. All four audio connections succeeded on their first attempt. In the two 18-second windows the tutor and student received 110295 and 90265 bytes, then 92924 and 64932 bytes. Outgoing audio and received energy increased in all four samples. End returned 200 with zero pending cleanup actions. The durations include the SSH bridge, browser and provider operations. Two runs cannot isolate the cause of the difference or predict call quality.

## Old links and delivery on the 66f64781 base

Three bounded two-room protocol probes on the conferencing host used synthetic identities, new meeting IDs and routing keys, recording disabled and no browser sessions. These exercised signed API requests directly. The second room models the replacement created by an OVC restart. The schedule probe above covers the OVC route separately. The receiver was a temporary HTTPS listener restricted to loopback, with separate exact callback paths. Only method, slot and response status were counted. No production OVC endpoint was involved.

Each pair exercised four current links and six stale requests. Both roles tried the earlier links while the replacement was active, then both pairs of links after final End. The first two runs confirmed the current redirects but their XML-based refusal checks were inconclusive (4 of 10 each). Stale requests also returned 302, including a diagnostic request with redirect disabled in the second run. The last run classified the destination locally without disclosing it. All four current requests redirected to the client. All six stale requests redirected to the same host with an error indicator, outside the normal client entry, without a detected session marker. The old room remained absent and the replacement creation time and participant and moderator counts were unchanged. All ten redirect classifications matched expectations. The classifier looked for error and session markers in the redirect target. The stale destinations did not match a recognized page path. The precise refusal code and final page remain unverified. This checks reuse of original signed links, not revocation of existing browser sessions.

Confirmed absence took 78, 86, 75, 87, 82 and 98 ms respectively, all within five seconds. Each of the six rooms produced one observed GET on its matching route with a 200 response. All rooms were absent with zero recordings at final inspection. These observations do not prove exactly-once delivery, public ingress or cross-host reachability.

Separately, the API test with the shared fake submits two old hints after restart and a current hint after the minimum age. Only the current hint queues a check. A running replacement stays open. The startup fixture denies both tickets after confirmed worker cleanup. Missing endpoint or callback origin fails adapter construction. The initial local test build missed the conference fixture binding. After correcting it the focused race tests passed.

Keep ordinary API and worker selection disabled under ADR-0004. Before enabling, verify the actual deployment callback route and its limits, observe declined hints and review every remaining item in the [activation checklist](../plans/slice-7-remote-activation-checklist.md) and [slice plan](../plans/slice-7.md). Local composition and this protocol sample do not authorize deployment.
