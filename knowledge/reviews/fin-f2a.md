# FIN F2a provisional access review

Independent reviews and the selective visual review are complete. Change checks and the full gate are pending. The [F2a plan](../plans/fin-f2a-unverified-gate.md) defines the 25 acceptance criteria. The owner accepted the unresolved local BANK run with ten failures for the order FC, F2a, F2. That decision authorizes no repeat of BANK. The candidate was rebuilt on FC commit `41449391`. Before this report update, the original and rebuilt patches had the same stable zero-context patch ID (`b3884b735b5b9fa191a04e5d68a370e498b9b21c`).

## Scope

Standard verification with the separate security profile covers account state, route authorization, roster and relationship visibility, audience selection, chat membership, file access and T-44. The controls operate on existing links as well as new invitations.

- Routes and lists use separate rules for the tutor list and the filter on Home. The student can still leave. The download cases include the program and an existing issued resource address.
- Lesson tests cover scheduling, frozen rosters, changes to materials and tutor deletion. The deletion tests vary whether the student was present when the roster froze. They exercise real sockets in both cases.
- Homework issuance keeps the submission and the tutor's signals. The student gets no submission identifier or mail before activation. Removal has its own frame test. Race cases that require successful writes use active relationships. Separate tests cover denial.
- Migration 64, the startup sweep and membership synchronization suspend only the student. The reclaim boundary is recorded once even when the row was suspended already. Tutor notification still applies on that transition. Historical fixtures such as `TestErasedNameLabels` admit a write before restoring the provisional state and testing removal.
- The [limitations](slice-10-known-limitations.md) include the residual exposure of old signed URLs and pages already open at deployment.

## Rendered-screen review

The owner approved a selective review with local Playwright Chromium and a manual design checklist in place of the built-in browser and design skill. The isolated stack used synthetic accounts, the embedded worker tick and no S3. The Russian student interface was reviewed in light and dark themes at 360 × 780, 800 × 900 and 1280 × 900. Home showed the confirmation prompt, tutor list and recent events. The phone bar centred two 72 × 56 controls. The reviewer opened More, My tutors and the Stop studying dialog without removing the link. All 36 visits to restricted addresses led to `/verify-email` with focus on the heading. After confirmation and Continue, the next lesson and full navigation appeared. No horizontal overflow or visual defect was found in the sample. The reviewer selected frames from 72 private captures. Other roles, students without a link, English, other browsers, widths and remaining states were outside this review.

## Verification

Standard review found two minor issues. Removed a Go comment and separated the email confirmation focus assertion from Continue. The cost of the roster lookup per current individual lesson at tutor deletion remains unmeasured.

Security review identified three major findings at the authorization and email boundaries. The owner required an offline migration and rollback to prevent concurrent confirmation and loss of the reclaim marker under mixed versions. Migration also retires pre-existing provisional digest email jobs. `TestGateMigrationRetiresOnlyOutstandingProvisionalDigests` covers pending and leased rows, preservation of other recipients and message kinds and no requeue on rollback. `TestOrdinaryConfirmationDigestsOnlyNewMessages` exercises the subsequent delivery path.

The scoped review found a major issue at the same email boundary. Digest payloads use lowercase hex without UUID separators. Both the migration and test now use the producer's encoding. An additional independent standard and security review ran because the missed match would allow historical emails to be sent. It found no remaining issue in the fix. Migration and delivery are covered separately. The change checks and full gate remain pending. Local file generation and formatting provide no CI evidence.

## Integration on FT

[Change checks on 694ea1c0](https://github.com/klukashka/ovc/actions/runs/50130333674) passed all twelve browser shards. Backend shard 1 failed in `TestFrameRecipientsAreReadUnderTheRelationshipLock` and the removal case of `TestARemovedOrDroppedStudentReceivesNothingMoreAboutTheRelationship`. Both expected a channel signal for a suspended member. Each now requires exactly the original relationship signal. The dropped reclaim case, later silence and competing requests retain their assertions.

Scoped review blocked an intermediate active removal scenario because the route refuses it before locking. The owner approved retaining the existing 409 test and the separate active recipient test on tutor deletion. A fresh standard and security recheck found no remaining issue. This correction changes no production boundary. The corrected patch transferred to FT commit `4ba4da67` with the same stable zero-context patch ID before this note. The earlier results do not certify the rebuilt tree.
