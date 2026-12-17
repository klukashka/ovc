# FIN F2 — lessons on cards without an account

The [F2 plan](../plans/fin-f2-cards-without-account-lessons.md) sets the acceptance criteria. Base `5724fe2e` includes F2a. Standard verification with a separate security review applies to the relationship locks, invitations, visibility, purge, lesson signals and threat model. Both reviewers found one major issue at the authorization boundary. A series split can include a started occurrence on the old card. The fix checks the locked relationship per occurrence before sending student frames. The regression test moves the second occurrence to today, merges after it starts and edits the series, checking both recipients and the student’s denied read. The scoped standard and security review confirmed the fix. Its minor finding about a source comment was resolved by removing the comment. [Change checks on 299ffe6b](https://github.com/klukashka/ovc/actions/runs/50152501816) passed 16 of 17 jobs. TestDroppingAReclaimedLinkLocksJoinRequestsThenChannelsThenLessons still looked for a cancelled lesson on the old card and returned “no rows in result set”. The owner approved checking both original lesson IDs on the replacement card while retaining the lock order and request assertions. The revised candidate requires fresh CI.

## Behaviour and checks

- Scheduling, the horizon, room access and reminders distinguish an eligible card from a student allowed to see a lesson. The job tests cover a concurrent merge and retry against the locked audience.
- Signed-in merges and discards share the transaction that splits weekly series, copies material references and moves future scheduled lessons. Tests retain historical lessons and already sent reminder marks, exercise later edits and verify signal recipients.
- The previous cancellation tests now check hand-over on removal, reclaim and cleanup. Tutor deletion still checks cancellation. The previous purge race checks a stale version conflict. A separate cancellation uses the new version. Stop studying returns 204 on removal. The tutor profile serializes it with tutor deletion.
- Migration 65 adds the card withdrawal cause. A temporary PostgreSQL database confirmed the generated constraint name from the original column definition. The migration test covers upgrade and the loss of cause detail on rollback.
- Scheduling from the interface remains F3. No ledger, payments or balance transfer is included.

## Rendered-screen review

The owner approved a selective review in local Playwright Chromium with a manual design checklist. An isolated stack used synthetic accounts, a local mail sink and a controlled clock. The Russian interface was examined in both themes at 360, 800 and 1280 pixels. The tutor calendar, Today, lesson details, student list, card overview and history showed neutral unlinked lessons and marked cancellations. The three tutor dialogs covered withdrawal, provisional removal and reclaim. The student saw Stop studying and its empty result. The merged calendar showed the kept relationship colour.

The reviewer sampled 110 private captures. There was no horizontal overflow, all 24 dialog openings focused Cancel and phone buttons measured 44 pixels high. No change was required in the sample. Other languages, engines and unobserved states were outside this review.
