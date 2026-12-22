# Meet event storage and OVC reconnect measurements, 2026-12-22

Scope of the [slice 7 probe](../plans/slice-7.md) at OVC base `75b0d31245589a1d8b6b5f407b413fef09133705`. This is local operator evidence. Separate change checks cover [8c89d7da](https://github.com/klukashka/ovc/actions/runs/51126834130) and [458a6dac](https://github.com/klukashka/ovc/actions/runs/51126845727). Neither candidate was the API tested here.

## Network recovery

An isolated Mac API harness used disposable PostgreSQL, synthetic sessions and a TLS HTTP/2 test relay through a loopback-only SSH round trip to the main host. No production API or production database traffic was generated. Shared transport means the results cannot predict 2,000 independent internet TCP connections or production capacity.

The browser probe exercised the OVC realtime client with controlled interruptions, including locally withheld upgrade and ready responses. The ten-second deadline covers socket creation through authenticated ready. Elapsed times include backoff with the browser random source fixed to 0.5.

| Browser | Ordinary reconnect | Stalled upgrade to next attempt | Missing ready to next authenticated socket |
| --- | ---: | ---: | ---: |
| Chromium | 550 ms | 12,009 ms | 14,090 ms |
| Firefox | 551 ms | 12,375 ms | 14,078 ms |

Safari remains deferred. The browser test and the bulk test were separate.

The initial bulk runs failed during admission. Reducing concurrent attempts alone did not resolve this. One diagnostic generator run had an invalid pool index and another failed to compile before measurement. With 14 simultaneous handshakes and one start per 6 ms, PostgreSQL samples showed all four pool connections idle in transactions after LockPresenceSummaries. AnnouncePresence reads the clock while holding a transaction. The shared test clock needs a separate pool acquisition. Changing only the chat test fixture to the ordinary system clock via a temporary Go overlay removed the contention in the next run. The application and its limits stayed unchanged.

All three measured storms used 2,000 distinct signed synthetic sessions, four client transport pools, a 14-attempt concurrency ceiling and 6 ms pacing. After all sockets reached ready, the test terminated the disposable database listener. For each storm, each Go client required a 1012 close, waited 1 s plus deterministic jitter below 1 s and allowed up to three attempts. Elapsed time starts before listener termination.

| Workload | Recovered | Median | p95 | Last ready | [Target](../analysis/slice-4-review-measurements-2026-10-26.md) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Socket only | 2,000 / 2,000 | 7.083 s | 12.464 s | 13.051 s | under 15 s |
| With profile refresh | 2,000 / 2,000 | 9.601 s | 33.202 s | 33.972 s | under 15 s |
| Profile refresh repeat | 2,000 / 2,000 | 7.110 s | 33.643 s | 41.748 s | under 15 s |

The [historical workload](../analysis/slice-4-review-measurements-2026-10-26.md) also fetched notifications after each ready. An attempted reproduction failed before the listener interruption with 2,000 unsuccessful initial reads. A diagnostic GET returned the expected 404 for the removed route (TestTheNotificationRoutesAreGone). A separate run used GET /api/v1/users/me after each ready to represent one authenticated refresh. All 2,000 initial reads succeeded. Of 2,000 recovery reads, 1,979 completed with HTTP 200 and a successful body read. The other 21 were not classified individually. The probe allowed eight seconds per read.

**Open.** The socket-only run met the time threshold. Both runs with refresh failed the time and read criteria. In the diagnostic repeat, all initial reads succeeded. After interruption, 1,977 profile reads succeeded and 23 returned Go URL errors without a usable HTTP response or an expired request context at inspection. The harness also counted 78 failed WebSocket dial attempts before eventual recovery. These are attempt counts. The underlying transport cause remains unknown. Times measure ready, excluding each client's subsequent read. Shared SSH transport, the smaller four-connection database pool and the client generator remain possible contributors. Isolate transport and read failures before attributing the result to the application. Repeatability under independent transports remains unknown. The disposable containers and volumes were removed and the remote forwarding listener was confirmed absent.

## Meet observations

The first synthetic meeting used two roles and fake capture devices. The server disabled recording by default, automatic recording, recording controls, full-duration media recording and breakout recording. Both roles received audio and video, with two WebSockets per role. Both left. The room and recording counts were zero after termination.

| Probe scoped to the synthetic internal meeting identifier | During | First post-end sample | Approximately 143 s after first post-end sample |
| --- | ---: | ---: | ---: |
| Matching Redis keys | 2 without TTL | 0 | 0 |
| Dashboard files | 1 | 1 | 0 |
| Converted presentation files | 10 | 10 | 10 |
| Files in events, recording and published per-room paths | 0 | 0 | 0 |

The dashboard file was still present 105 s after the first post-end sample. Its disappearance is consistent with a configured two-minute cleanup delay. The daily presentation job selects directories with `-mtime +5`, so deletion may occur after six full days and the next daily run. Actual expiry was not observed. The log cleanup variable defaults to 28 days. No overrides were found in the daily job's defaults file. No content was inspected. During initial inventory, opaque directory identifiers appeared in local command output and are omitted here.

Redis key removal does not prove erasure from persistence snapshots. Redis had snapshot rules enabled and append-only persistence disabled. Other stores, log rotation, crash cleanup, snapshot contents and full retention compliance remain unverified.

## Destinations and unresolved checks

Only the meet hostname appeared in the browser request and WebSocket host set. The probe blocked other HTTP hosts. The final selected WebRTC paths used UDP with server-reflexive local candidates and the meet server as the reported remote destination. The configured TURN destinations referenced meet. The first meeting did not force a relay. A server TCP snapshot covering remote ports 80, 443 and 3478 showed four internal connections on 3478 and no public connection on those ports. Selected service overrides showed meet references. This is a sample and cannot exclude transient outbound connections, other ports, UDP or other client configurations.

The effective Nginx configuration showed an exact Create location and disabled upstream retries. This inspection alone cannot establish end-to-end single execution under faults. The temporary stop inhibition was released and the controller, rescue timer and monitoring timer were active. No activation decision follows from this report.

### Forced relay follow-up (second meeting)

A second synthetic two-role Chromium meeting requested relay-only ICE on construction and reconfiguration. Both roles exchanged audio and video, received 214 and 240 video frames respectively by the last sample, and each saw two WebSockets. The only observed browser hostname was meet. A separate inspection of active entries in the server’s spring/turn-stun-servers.xml showed TURN on port 3478 and TURN over TLS on 443, both for the meet host. The browser probe grouped these entries together. Across samples at 0, 10 and 20 seconds, three of four selected paths reported relay candidates and one reported a peer-reflexive candidate. All four reported UDP relay protocol. This supports UDP relay operation. The peer-reflexive classification prevents a claim of four explicitly relay-labelled paths. A restrictive network forcing TLS relay on 443 was not tested.

During the second meeting the two matching Redis keys were hashes without expiry. Both keys disappeared by the first post-end check and room and recording counts were zero. The last Redis snapshot timestamp at that check predated the meeting. The dashboard file remained 64 s after the first post-end check and was absent by 139 s. Ten converted slide files remained at both checks. The Redis snapshot timestamp did not change during these observations. The daily cleanup job was executable and cron active.

At the end of the second meeting the remaining checks were to verify event persistence across scheduled cleanup and abnormal termination, review destination coverage including TLS relay, and make a separate decision on presentation retention. Safari evidence remains outstanding.

## Follow-up, 2026-12-22

The following operator measurements still use the isolated API at 75b0d312. The newer video candidates target d46b2bd2 and were not used as the load server. Each complete run used the same four-connection database fixture with the chat system-clock overlay, paced synthetic WebSocket clients and a profile GET following each authenticated ready. The threshold applies to the last ready independently of the Go test exit status.

| Transport | Median | p95 | Last ready | Profile reads | Result |
| --- | ---: | ---: | ---: | ---: | --- |
| Local TCP, separate client pools | 7.006 s | 12.405 s | 13.006 s | 4,000/4,000 | Within threshold |
| Shared SSH relay, separate client pools | 7.127 s | 14.969 s | 15.275 s | 4,000/4,000 | Late |
| Same, upstream diagnostics | 7.142 s | 15.410 s | 15.896 s | 4,000/4,000 | Late |
| Same, timeout diagnostics | 7.126 s | 12.469 s | 13.060 s | 4,000/4,000 | Within threshold |
| Timeout diagnostic repeat | — | — | — | Incomplete | Initial admission failed before interruption |
| SSH with Go pipe at API boundary | 7.064 s | 12.542 s | 13.098 s | 4,000/4,000 | Within threshold |
| Same, repeat | 7.121 s | 12.444 s | 13.042 s | 4,000/4,000 | Within threshold |

The profile reader received a separate HTTP transport with up to 16 idle connections per host. The previous shared transport used its default idle limit. The improvement cannot be attributed to either adjustment alone. In the second late run 14 WebSocket dial failures coincided with 14 HTTP 503 responses generated by the measurement relay when opening local TCP connections to the disposable API. The later admission failure showed 14 such local dial timeouts, before listener termination. The producer's synthetic 503s are distinct from OVC application responses.

For the final two runs the existing test pipe listener served the same API handler behind the same SSH round trip. This removes the extra local TCP dial, while retaining the network leg. Relay diagnostics identified local TCP dial failures in two runs. Both pipe runs met the threshold. The contribution of local TCP to total delay was not measured separately. It does not establish the cause of each previous URL error or guarantee the same result on production ingress. No application limits were relaxed. Temporary forwarding and disposable containers were removed.

### TURN over TLS

In a third synthetic room, Chromium was restricted to relay-only ICE with only the meet turns endpoint on TCP port 443 retained in the test configuration. Both roles sent and received audio and video. At 20 s the two roles had decoded 229 and 228 frames. All four selected local candidates reported TLS relay protocol and the required turns URL. Two were classified as relay and two as peer-reflexive. The remote candidate UDP field describes the other leg. Both participants exited, the room and recording counts returned to zero and the scoped dashboard file disappeared. This verifies this Chromium path, without establishing compatibility with every restrictive network or Safari.

### Presentation policy

The operator approved 24 hours for temporary converted presentations. A new hourly systemd timer on meet tracks individual presentation directories from the first successful empty-room observation. Any change in the tracked metadata restarts the interval. The timer checks again before deletion. It skips active meetings, unknown trees, links and unsafe entries, and stops on API failure. It removes recognized derivatives before the PDF. Source objects in OVC are outside the task. The existing daily provider cleanup remains independent.

The initial service run tracked 92 presentations and deleted zero. The timer was active and the stop inhibition was removed. The deadline is an eligibility threshold. Power-off, active rooms, the hourly interval and retries may extend physical retention. Synthetic tests exercised the deadline, API failure, intervening activity, changed files, neighboring trees, symlink rejection, interrupted deletion and retry. The first real expiry still needs observation.

## Follow-up at 63d75b47, 2026-12-22 UTC

### Reconnect evidence

The two final network tests above ran against 75b0d312. A path comparison through 63d75b47 found no changes to the gateway in backend/internal/realtime, the realtime browser client or the API realtime harness. The newer authentication timer assertion is test-only. This review rechecked the saved measurements, without running a new load on either host.

The generator starts timing before listener termination. Each client checks close code 1012, applies the initial delay and records elapsed time at authenticated ready. Failed initial or recovery profile reads fail the test. The last-ready threshold is evaluated separately. The two summaries report 2,000 ready and 4,000 successful reads with zero failed reads in each run. The final times were 13,098 and 13,042 ms. This passes the bounded shared-channel scenario. It does not measure independent client routes through public Nginx, browser-wide reloads, media recovery or a sustained workload. Retain the earlier failing results when interpreting the scope.

| Local evidence | SHA-256 |
| --- | --- |
| First pipe run | `02a6b8bd79d14a905a8072225e7721ed24a5be853ca89376cc401923c9327cd2` |
| Second pipe run | `7aa35274ef8efe8b822b65eaeb7d4375e7d678af334d68ca150f43ba0bbb3ea4` |
| Generator inspected during this review | `f3e71a50878bf64487616b595d4a5225585ad43ea7cf91ec6807866526411c38` |

### Redis restart experiment

The host reported Redis 7.0.15 with append-only persistence disabled and snapshot rules of 1 change in 3,600 seconds, 100 in 300 seconds or 10,000 in 60 seconds. A disposable 7.0.15 process on the Mac used those rules, a Unix socket, no network and temporary memory-backed storage. The initial fixture could not write its log. After correcting the temporary directory permissions, the experiment completed.

1. Create two synthetic hashes without expiry. Force a snapshot while both exist.
2. Delete both. Confirm zero keys. Terminate only the disposable Redis process abruptly and restart on its snapshot.
3. Observe two restored hashes, each with TTL -1. Delete both again, force a clean snapshot and repeat the abrupt restart. Observe zero keys.

This isolates Redis persistence. The forced snapshot models a possible ordering. It does not establish that the provider retained raw events or that its startup routine leaves restored keys intact. The test used no host snapshot, user content or provider credentials. It cannot establish what the two live hashes contain. Before activation, determine which provider services and data classes use this Redis instance and verify clean recovery at the provider level. Avoid changing persistence globally without that inventory.

### Live follow-up on 2026-12-22 UTC

After a controlled wake, a fresh synthetic meeting on meet used two independent Chromium clients with artificial devices. Both connected audio on their first attempt. At 30 seconds the two clients had decoded 328 and 331 frames and received 308,244 and 342,393 audio bytes. Both had two WebSockets and selected UDP routes to meet. Both left. The provider reported zero rooms and zero recordings. This single pass does not resolve the earlier intermittent first-participant microphone retry.

| Seconds from creation | Matching Redis keys | Dashboard files | Converted files | Event, recording and published files |
| --- | ---: | ---: | ---: | ---: |
| 15 and 38 | 2 without expiry | 1 | 10 | 0 |
| 66, 104 and 133 | 0 | 1 | 10 | 0 |
| 166 and 365 | 0 | 0 | 10 | 0 |

The snapshot timestamp changed from 162 seconds before creation to 139 seconds after creation. Neither snapshot was read. Counts cover only paths and keys matched to the synthetic room. The samples establish normal cleanup of the observed keys and dashboard file. They cannot exclude other copies or establish crash recovery.

On wake the slide cleanup service exited with status 1 at 23:11:03 UTC, nine seconds after the web service became active. The cause is unresolved. A dry run at 23:11:36 counted 92 tracked presentations. A later dry run counted 93. Both reported zero skipped, eligible and deleted. No 24-hour expiry was observed. Verify a successful scheduled run after a cold start and actual expiry before claiming the policy works end to end.

The browser reported only meet for the observed destinations and ICE configuration. A separate 165-second sample of outbound IPv4 metadata on the host counted 5,394 UDP packets from media ports to two public destinations and 119 from the TURN port. No public outbound TCP connection start was reported. Two outbound UDP packets to destination port 19302 and one to 3478 need attribution. The first sample did not preserve their destination addresses. A 155-second idle follow-up for these ports and port 123 saw only one packet to port 123. Port numbers alone do not identify the service or country. There was no default IPv6 route. These samples cannot rule out other flows, established connections or traffic outside the observation windows.

The operator removed the temporary room identifiers and the test-specific stop inhibition. The controller, rescue timer and monitoring timer were active afterwards. No provider configuration was changed in this follow-up.

### Interpretation for activation

The bulk generator stops counting each client at its first recovered ready. Later closes are not checked at a common barrier. The two successful runs therefore do not prove that all 2,000 sockets remained registered simultaneously as in the historical workload.

The [video specification](../specs/realtime-and-video.md) and [threat T-11](../../docs/threat-model.md) describe converted copies in terms of the meeting lifetime. The observed files persisted after the meeting ended. Reconcile those descriptions with the 24-hour eligibility rule and its possible delays before activation. Converted slides, dashboard artifacts and raw meeting events require separate evidence. This report does not authorize provider selection.

### Additional host check on 2026-12-22 UTC

A second synthetic room exercised the same live host. The first browser harness rejected its obsolete expected room identifier before navigation. After correcting that identifier, both clients joined the same room and each decoded 333 frames at 30 seconds with two WebSockets. Both exited. The end check showed zero meetings and recordings. The temporary identifier and power hold were removed.

The matching Redis hashes used the agent dispatch and room participant namespaces. Their names alone do not establish contents. The snapshot timestamp advanced during this meeting. The keys were absent at ages 96 and 161 seconds, with one dashboard file and ten converted files still present. The host Redis instance also had connections from several services. Do not change its global persistence policy based on the synthetic experiment.

A separate 115-second outbound IPv4 sample filtered to UDP destination ports 123, 3478 and 19302 observed two packets to a destination matching the host's subsequent Google STUN DNS lookup and one to a different public cloud destination on 3478. A subsequent lookup of the Twilio STUN name returned a different address. The installed LiveKit binary includes external STUN names. Socket polling did not identify the sending process. Neither payload nor the identity of the second service is established. Resolve external discovery before activation.

The slide cleaner reported URLError and exited about 28 ms before HAProxy reported active on the same boot. The unit orders startup after network availability alone. This supports a startup race but does not establish the exact transport error. Require bounded retries with a readiness check and retain the refusal to delete when room state is uncertain.
