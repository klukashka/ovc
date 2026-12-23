# Beta video activation checks

Base 75b0d312. The owner deferred physical iPhone Safari evidence for the free beta only.
Keep the phone new-tab fallback. Do not claim iOS support on emulator evidence.
Restore the device gate before the commercial transition. Desktop Safari remains in scope.

## Protocol approved before execution

Use at most six synthetic meetings on the pinned host, never more than two at once.
Stop for unrelated meetings. Hold automatic shutdown for at most 58 minutes.
Use no recording, real devices, production accounts, or external media.
Keep signing on the meeting host. Use only ephemeral HTTPS and SSH forwarding for the
synthetic PDF and ended hints. Never record links, credentials, identities or bodies.
Count attempts, including failures. Do not replace inconclusive results.

- Observe an unjoined meeting for up to 15 minutes, expecting expiry after 10 minutes.
- Leave a viewer without the moderator and observe the configured 15-minute timeout
  for up to 20 minutes. Keep interactive media tests under three minutes per pair.
- Verify the presentation from the provider create request, page count and two-way
  page navigation as observed by the student. Check microphone-specific failure state
  and increasing audio counters and energy in both directions without automatic retry.
- Check replacement and final termination within five seconds of End. Follow stale
  joins of both roles only on the pinned origin, checking rejection and no admission.
- Count hints and timing separately from local application verification of duplicates,
  missing hints, worker cleanup, lesson deadlines and access checks. A private tunnel
  cannot establish public routing. A direct API exercise cannot establish UI integration.
- Verify no remaining test meetings or recordings and remove temporary resources.
  Missing evidence stays open under ADR-0004 and the remote activation checklist.

## Observations on 2026-12-22

Five meetings were created in six attempts. One launch failed before the executable
could run on a no-exec filesystem. The host showed no new meeting. The last attempt
used a verified executable in a private executable directory without changing mount
policy. The first four meetings used a protocol harness. The last used the OVC Go
adapter built from the base revision. Only the latter proves the real adapter request.

| Scenario | Observation |
| --- | --- |
| No participant | Present after 580 seconds, absent by 607 seconds. The receiver saw the ended GET at 606 seconds. |
| Chromium, tutor audio first | Both participants connected on their first attempt. Received audio increased by 56,108 and 56,986 bytes with increasing energy. End to observed absence took 189 ms. |
| Firefox, student audio first | Both connected on their first attempt. Received audio increased by 35,774 and 35,163 bytes with increasing energy. End to observed absence took 74 ms. |
| Viewer remains after tutor departure | One viewer and no moderator remained. The toolbar disappeared 905 seconds after departure observation began. The hint arrived 915 seconds after creation. The room was absent at 938 seconds. |
| Go adapter | Create with a PDF succeeded. The Chromium tutor reached the toolbar. The mobile WebKit viewer timed out during startup. Adapter End confirmed absence in 22 ms. |

The three explicit End samples met the five-second window. The harness timings include
a presence check. Only one sample measured the Go End path. The WebKit startup timeout
leaves that viewer's interaction unverified. It does not diagnose a Safari defect.

The generic Russian Retry label matched the moderator's whiteboard redo control in
both desktop runs. The microphone-specific helpRetryMicBtn was absent, the microphone
control appeared and no retry was clicked. An earlier generic label match alone cannot
establish a microphone failure. These observations do not exclude intermittent failures.

The receiver served a synthetic three-page PDF over HTTPS. Two fetches occurred per
meeting with a document. A separate preflight fetch preceded the empty meeting.
The tutor switched from page 1 to 2 and back in both desktop runs. Firefox viewer
screenshots confirmed the corresponding page content. The Chromium viewer text probe
was inconclusive. Production storage delivery and interactive upload through the
materials menu were outside this probe.

After replacement, both original role links led to a same-origin error redirect
without a client or session, then off the meeting origin. The replacement had zero
participants before its own joins. After explicit End, all four links and later the
two Go adapter links produced the error redirect followed by the application root
without a query. No external redirect was followed. This covers stale links only.

The first private receiver incorrectly rejected query-bearing requests. After it
was corrected to route by path, the first meeting's hint was observed about 90 seconds
after End. The original delivery time and retry mechanism are unknown. The second
hint arrived in the same second as End. The adapter hint reached the private receiver
on the application host. Only event labels, query presence and times were retained
for comparison. A separate isolated future ingress check passed 23 cases with a
loopback source substitution. Neither exercise establishes public delivery to OVC.

All five created rooms produced ended hints. A final check found no remaining
rooms or recordings. Both tunnels exited. Temporary services, credentials and
remote fixtures were removed. The shutdown hold expired automatically. The
controller, rescue timer and monitor timer were active after cleanup.

## Local checks

The final race-enabled Go run passed 61 top-level tests with disposable PostgreSQL
and object storage. The selection covered the meeting adapter, API and process
composition. The meetings service package had no direct tests. The isolated network used initially
and on the first post-review attempt did not expose the fixture ports to the runner. The working setup used
loopback ports. A missing time import and an expired fixture session after moving
the clock were corrected before the final run.

- TestBigBlueButtonCreateSendsPresentation checks the expiry policy and callback
  for the room generation alongside the PDF request.
- TestBBBMissingHintAtLessonDeadline advances the clock past the lesson grace
  period after provider disappearance without a hint. Worker ticks settle the
  lesson.
- TestBBBLateHintsAfterSettlement verifies that two late hints leave no pending
  work before the next tick and no extra meeting afterwards.
- TestBBBDelayedHintAfterRestart, TestBBBLocalLessonAndWorker and
  TestBBBRestartReplacesBothTickets exercise replacement and cleanup locally.
  No live application schedule was modified. The remote timeout and local worker
  tests are separate evidence.

## Activation decision

Keep normal process selection and embedding disabled. The [remote checklist](../plans/slice-7-remote-activation-checklist.md)
and [beta exception](../../docs/decisions/0033-free-beta-exceptions.md) still apply.
Review the exact deployment before enabling. Confirm public ingress and operator
signals, the single-upstream no-replay policy including a failed upstream request,
capacity and admission limits, cleanup edge cases and real-network reconnect evidence.
The private exercise and an earlier short capacity run do not close these items.
Check the remaining [slice 7 prerequisites](../plans/slice-7.md#remote-prerequisites-and-probe-before-live-provider-acceptance),
including raw event retention, external destinations, duplicate identifiers,
permission and redirect behavior, and the separately bounded socket test.
The INFO signal for declined hints exists in the base source. Its visibility to
operators still needs verification in the deployed configuration.

Desktop Safari automation was unavailable and the owner chose a later manual check.
No browser preferences were changed. For that check use a fresh synthetic lesson
and two authorized test sessions. Open from the schedule in Safari on macOS and
confirm navigation in the new tab, role controls, first audio connection, two-way
sound and camera, chat, synchronized pages, reconnect and exit. End the lesson and
verify both old joins are refused. Record only outcomes and timings. Manual testing
does not require enabling remote automation. Physical iPhone testing remains deferred.

## Free beta follow-up on 2026-12-23

Read the earlier observations together with the [server checks](meet-server-75b0d312.md), [network checks](meet-network-75b0d312.md) and [temporary exceptions](../../docs/decisions/0033-free-beta-exceptions.md). This update follows the checks while the repository baseline was 539f40fc and the deployed API was still on 5c33f560 and precedes the release exercise.

The host uses a dedicated volatile Redis for LiveKit and SIP. The recording service was masked. A synthetic two-party call delivered 319 and 332 frames with no recording. In 365 seconds none of 5,891 observed UDP sends targeted ports 19302 or 3478. This sample cannot rule out all external traffic. The controller and presentation cleanup signals were healthy after the hold was released.

The ended-hint edge allowed the conference host and returned 403 to the external test with a forged forwarding header. A 200 from the older API confirms routing only. Verify actual consumption and the operator signal on the candidate. Preserve the admission limit of four individual lessons or one group lesson alone.

In one additional meeting both signed joins followed an HTTPS redirect on the same origin and reached the room with one moderator and one viewer. A separate session-token request for the same student returned a same-origin client address, but the third browser did not show controls within 90 seconds. The test combined duplicate identity and a different join mechanism. It establishes neither the reason nor a reliable duplicate-session exclusion. Keep the signed join path. The meeting ended with zero rooms and recordings.

Before public access exercise signed re-entry from the release schedule, media, presentation, termination, stale links and callback handling. Verify monitoring on the deployed configuration. The Safari and cleanup exceptions expire with the free beta.
