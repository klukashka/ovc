# Video server admission and notifications

Base 75b0d312, 2026-12-22. Scope limited to server checks for the
[activation checklist](../plans/slice-7-remote-activation-checklist.md).
Normal provider selection, embedding, public registration and user data were out of scope.

## Public notification

With a temporary shutdown hold, the schedule controller started the idle host once.
One synthetic empty meeting with recording disabled was created and explicitly ended.
The provider returned to zero rooms and reported no recording. End to absence took
277 ms in the protocol harness.

A temporary TLS route copied the future ingress GET and source-address checks.
Its upstream was an SSH tunnel bound to loopback and a single-path relay to an OVC
API test instance on a Mac. Only a synthetic routing key matched a disposable lesson.
The shared test clock had advanced beyond the hint minimum age. The local provider
fixture remained independent of the real empty room. No production database or
public application routes were enabled.

The external client received 403. The provider's real notification reached the
application and queued one check. One subsequent GET from the same host returned
200 with no body and no-store. The count remained one. This tests HTTP delivery
and deduplication, not the eventual worker decision on a live lesson. The permanent
application upstream still needs a deployment smoke check. The original configuration
was restored byte for byte, reloaded and checked for 404 both locally and externally.
The SSH listener was removed, as were the disposable database and object store.

## Provider path

The HTTP/1.1 and HTTP/2 HAProxy backends use TCP with one Nginx destination each.
The original Nginx provider location used one local HTTP destination. In an isolated
Nginx instance the exact Create candidate with upstream retries disabled and the
destination replaced by a local failure fixture returned 502. The fixture observed
one synthetic GET and closed the connection before sending a response. No upstream
failure was induced on the running conferencing service.

## Admission decision

The owner selected [four individual lessons or one exclusive group](../specs/realtime-and-video.md)
for the free beta. In the earlier direct-network run with synthetic media, the
eight-pair stage lasted only 33 seconds. Server CPU samples on that stage were
7.5 to 10.5 percent. The highest sampled video loss on that stage was 1.94 percent.
Four is a conservative operating policy, not a demonstrated sustained capacity.
A group can distribute many streams to each client. No concurrent groups are admitted
pending a representative group test. Existing seat limits still apply.

The proposed database admission path assumes one host and a shared database for
all creators. The limit covers OVC lesson rooms. Breakouts, direct administrator
actions and other providers are outside that accounting. Reassess duration, group
traffic, network loss and recovery headroom before increasing the limit.

## Deployment and verification

After the public notification probe, a separate exact-match Nginx location for
the canonical Create path was installed while the host was idle. The installer
held the creation gate, validated the configuration, reloaded it and checked the
effective rule for a single local destination and explicit proxy_next_upstream
off. The gate reopened and the readiness probe reported no rooms. HAProxy was
unchanged. The earlier live meeting predates this configuration. Recheck the rule
after provider upgrades and smoke-test a signed Create before enabling user joins.

The final local Go selection on the branch used disposable fixtures and the race
detector. It passed 118 top-level tests across repositories, the adapter, API
and startup. TestMeetingBetaHostLastPlace exercised contention with independent
connections. TestMeetingBetaHostGroupExclusion checked both directions and release
after settlement. TestMeetingBetaHostGroupRestart verified release only after confirmed restart revocation while the original ledger entry remained unsettled. TestBBBHostGroupReentry observed one Create across three joins.
TestBBBHostUnknownRoomBlocksCreate observed a refusal without a provider call.
TestBigBlueButtonCreateIsNotReplayed exercised the adapter transport locally.
These checks do not constitute a CI result or a sustained load measurement.
