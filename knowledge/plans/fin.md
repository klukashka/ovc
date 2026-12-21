# The finance stage of slice 10

Status: revision 13 (2026-12-09); revision 11 approved by the owner on 2026-12-01, revision 12's rewording of the predecessor stage pending owner review, and revision 13's rows from the task bank stage's slice review pending owner review. Written against `main` at `903593e3` and rebased without change of substance onto `b9930aa9` ("Keep BigBlueButton live captions off so no participant's speech reaches a cloud speech recognition service"). It plans the finance stage (`FIN`) that D63 of the [slice 10 plan](slice-10.md) names, from part 4 of [proposal 0007](../../docs/proposals/0007-tutor-crm-scope.md), which absorbed [proposal 0001](../../docs/proposals/0001-payment-ledger.md). The owner answered section 4 and approved revision 11 on 2026-12-01; the wording of its decisions stays pending owner review where it lands in `docs/`. On 2026-12-01 the owner decided to insert the task bank stage (`BANK`, the [task bank plan](task-bank.md)) between the interface rework stage (`UI`) and this one, and `AGENTS.md` now orders the sub-slices that way. This stage's predecessor is therefore the task bank stage: the stage's implementation starts only after `BANK` closes with its slice review, row BX of the task bank plan, and section 2's list takes BX's closing record and the follow-ups of its review (pending owner review).

## Preparation decision, 2026-12-14

The owner accepted part 4 of proposal 0007 within this plan and authorised drafting F1a and analysing CI in parallel with the remaining BANK checks. This overrides the preparation order only. Merging FIN still needs a separate owner decision and the BANK closing evidence. No repeat of the failed local BANK run is authorised. FC remains a prerequisite of feature changes. ADR-0027 and threats T-50 and T-51 now belong to BANK. The finance records therefore use ADR-0028 to ADR-0030 and T-52 and T-53.

On 2026-12-14 the owner approved the F4 routes and transfer conflicts in [the API contract](../specs/api.md), binding payments and corrections to the selected ledger and recipient, private charges for lessons frozen without a student, body-only balance searches, receipt preview checks and the existing authentication responses. These clarifications govern the corresponding implementation rows. The owner subsequently approved [version 3 receipt grants](../specs/files.md#receipt-addresses) for F6b, with the role and the intended account bound by the signature.

On 2026-12-15 the owner lifted the merge hold for F1a alone, subject to fresh standard and security reviews, showing the combined signed-address rule to the owner and passing CI. The [BX closing record](../reviews/bank-slice-review-2026-12-09.md) is on main. This decision does not authorise another local BANK run or feature work.

## Implementation decision, 2026-12-16

The owner accepted the unresolved local BANK result (ten failed end-to-end tests) with BX on main and authorised [FC](../reviews/fin-fc.md), then F2a and F2. This supersedes the preparation-only hold above. The local run remains failed and may not be repeated under this decision. All feature merges still require FC, readiness reviews, CI and the full merge gate.

## 1. Problem, outcome and scope

**Problem.** OVC records no money at all.

- `docs/product.md` lists payments and balances as outside the first release.
- No table, route or page holds a price, payment or balance.
- A student card that has no account (`invited`) cannot hold lessons: scheduling answers `409 audience_not_active` ([schedule](../specs/schedule.md), [accounts](../specs/accounts.md)).

A tutor moving from a tutor CRM therefore loses their balances, payments and the students who never sign in, which is the core of such a tool (proposal 0007). On 2026-11-23 the owner chose to build finances as a stage before the pilot, with no money moving through OVC ([proposal 0007](../../docs/proposals/0007-tutor-crm-scope.md#decision)).

**Outcome.** End to end locally, through the real API, worker, PostgreSQL, the local S3-compatible server and the production frontend build:

- **Cards without an account:** a tutor can keep lessons and a ledger for a student who has no account. When that student's account becomes `active`, the lessons scheduled from then on are theirs, and they see the balance only if the tutor carries it over (D3).
- **Prices and charges:** a tutor sets a price per student and per group, and may override it per lesson. Each held lesson debits its participants automatically. A cancelled lesson debits nothing unless the tutor applies a cancellation fine.
- **Records and reports:** a tutor records payments, corrections, other income and expenses. They see balances, prepaid and owed totals, attendance and a monthly report with the figures of D11.
- **Student view:** a student sees their own balance and entries with each tutor. They may mark a payment, with a receipt picture, for the tutor to confirm or reject (Q6).
- **Reminders:** low-balance and payment reminders and a tutor's morning summary arrive through OVC's own channels (Q7).
- **Export:** the export holds the finance sheets.

No money moves through OVC: no online payments, no acquiring, no invoices, no fiscal receipts.

**In scope.**

| Part | Content | Changes |
|---|---|---|
| Students without an account | Lessons on an `invited` card; their fate at acceptance, merge, removal and withdrawal | F1a, F2, F3 |
| Ledger | Ledgers, prices, charges, cancellation fines, payments, corrections, reversals, attendance marks, balances, the hand-over of ledgers | F1a, F4, F5 |
| Student view | A student's own entries; payments the student marks, with a receipt picture | F6, F7 |
| Income, expenses and reports | Other income and expenses; the monthly report | F8 |
| Reminders | Low balance, payment marked, the tutor's morning summary, the birthday reminder (Q7) | F9 |
| Schedule additions | Tutor-private lesson notes and plans; personal events (Q8) | F10 |
| Export | The finance sheets, `format_version` 2 | F11 |
| Journeys | An end-to-end finance journey | F12 |

**Not in scope.**

| Item | Where it goes |
|---|---|
| Online payments, acquiring, invoices, fiscal receipts, tax documents | Never in this stage; proposal 0007 keeps them out |
| Attendance from conferencing provider join events | Deferred: BigBlueButton sends OVC no join events, and its adapter stays inactive until the remote probe of slice 7 ([video](../specs/realtime-and-video.md#configuration)) |
| Students without an account in groups | Later, under Q4 A |
| Parents' access | Out of the product (proposal 0007) |
| Online booking | The booking stage (`BOOK`) |
| The phone design of the finance pages | The phone stage (`PHONE`), after beta launch ([owner decision, 2026-12-10](phone-after-beta.md)) |
| Web push for finance reminders | Sub-slice 10.4, under ADR-0015's rule on new kinds |
| Importing balances from another tool | Deferred with the import (proposal 0007) |

## 2. Verification tier and security trigger

- **This plan meets the security trigger.** It plans:
  - a new class of records about people: money owed and paid, with names (T-18, T-34, a new T-52);
  - lessons and money records for people without an account, and what reaches the account that accepts the card's invitation (T-7, T-23, T-44, a new T-53);
  - authorization of every route and WebSocket frame that carries lessons, attendance or ledger data (T-5, T-6, T-21, T-29);
  - a new upload context and three download reference kinds for receipts (T-13, T-20, T-35, and the signed-address list of `AGENTS.md` and ADR-0009, which is agent configuration, T-41);
  - new email kinds and a per-timezone daily job (T-17, T-20, T-31);
  - new personal data in receipts and the birthday field (Q7), retention and purge of money records (T-34), and the export's new sheets (T-48).

  So it gets one fresh standard reviewer and one security-profile reviewer before the owner approves it ([ovc-verify](../../.claude/skills/ovc-verify/SKILL.md)). Later revisions resolve their findings and the scoped reviews the owner chose (section 4, Q14, Q15, Q17 and later).
- **Each change** runs at the standard tier, with its change checks and one fresh standard reviewer, plus a security-profile reviewer where section 7's trigger column says "met".
  - Every change that alters a rendered page gets a rendered-screen review.
  - Every new page, dialog or layout change cites F1b's reference study, as `AGENTS.md` requires; FB2 cites a reference study of its own when it changes the bank sheet's layout (pending owner review).
- **Each row gets its own task plan,** approved by the owner before its code, as the interface rework stage's rows did. This plan fixes scope, order and decisions; a task plan that needs a decision changed says so.
- **The stage's list.** Under `AGENTS.md` and D63 it holds:
  - BX's record, the task bank stage's closing record, and the follow-ups of its review that merge after that review started (pending owner review);
  - the commits BX's record sends to `FIN` and every commit on `main` after BX's start commit that is in no other list (pending owner review);
  - this plan's commit and rows F1a to F12;
  - rows FC, FT and FB1 to FB3, added by revision 13 from the owner's answers to the task bank stage's slice review (pending owner review).

  The stage's slice review, row FX, writes the closing record. That record lists the commits BX's record sent to `FIN`, and maps every commit on `main` after BX's start commit up to its own start commit to exactly one sub-slice's list (pending owner review). FX's record and the follow-ups of its review go to the booking stage's list. The stage's known limitations go under `FIN` in `knowledge/reviews/slice-10-known-limitations.md`.

## 3. Decisions the plan proposes

### Students without an account (F2, F3)

- **D1. An `invited` card may hold one-to-one lessons.**
  - Only the tutor sees them and retains both reminder emails and room access. No student joins, receives a message or appears on the roster.
  - Scheduling no longer answers `409 audience_not_active` for `invited`.
  - **The provisional gate** (owner's decisions of 2026-12-01, Q19 and Q21). An `unverified` student account receives no content of its relationships.
    - A `provisional` relationship is held only by an `unverified` account, and such an account holds no other relationship (`accounts.md`). So the gate is: until the account confirms its email and the relationship becomes `active`, the account receives nothing of the relationship's content:
      - lessons, series and their materials;
      - the direct chat;
      - homework issued to it;
      - its ledger;
      - any frame, email, Recent updates row or download address about them.
    - **What stays.** The relationship itself stays in scope: My tutors lists the link, "Stop studying" works on it, and Home shows the tutor with the confirmation banner.
    - **Routes.** For routes, the gate rests on the account state that every request already resolves.
    - Shared list routes that unconfirmed tutors also use (`/calendar`, `/channels`, `/channels/unread`, `GET /home`) answer an `unverified` student without the relationship's content: empty lists, and a `null` channel on My tutors and Home.
    - Identifier routes answer `403 email_not_verified`, the existing refusal, which comes before identifier resolution and so leaks nothing.
    - F1a lists every route that changes and its answer in `api.md`.
    - **Other producers.** Frames, emails and mints have no single check, so each producer changes by name. F1a lists them and F2a implements them:
      - every copy of the student lesson rule (`/calendar`, the lesson view and `current_link`, the lesson emails' audience check, the join rule, materials visibility) loses its `provisional` branch, and `TestTheStudentVisibilityCopiesAgree` extends to the new rule;
      - the student's direct chat member row is created suspended at linking and lifted in the confirmation transaction under the channel's `FOR UPDATE` lock. Confirmation already changes membership in that lock order.
        - A reclaim of a link whose row is already suspended keeps the suspension and still sets `provisional_through_seq`.
        - The lift keeps `last_read_seq`, so the provisional period's messages count as unread. It sets `digested_through_seq` to the channel's `last_seq` and leaves `shared_read_seq` frozen until the next report.
        - F2a's migration suspends the member rows of every provisional link that exists at deployment.
        - `data-model.md`'s definition of `suspended_since` widens to cover it. The single active-member predicate treats a suspended row as no member, for chat routes, unread counts, search, the read marker and read ticks, reactions, the pinned frame, downloads, frame recipients, presence, typing and the digest;
      - the homework predicates (`ReadableStudentSubmission`, the write rule) and the notifications homework-row predicate drop `provisional`;
      - the final `entity.changed submission` frame that a removal sends goes to no `unverified` account.
    - **Frontend.** The frontend no longer opens Schedule, the lesson page, Messages or Homework to an unconfirmed student. It shows Home with the banner, My tutors and Settings, so sign-out, the language switch, password change and account deletion stay reachable.
    - Home's unconfirmed copy, which promises group lessons and chats only after confirmation, is reworded.
    - F2a's task plan says whether hiding the sections needs a reference study; it restores the shape before slice 5.
    - **Lessons and roster.** While the relationship is `provisional`, its lessons have no current audience account: joining is refused, and a roster freezing then is empty for that relationship. The lessons themselves, their ledger and their attendance rows (D8) are unchanged.
    - **At activation.** The content opens when the relationship becomes `active`, with one exception. A student who confirms during a live lesson cannot join it, because its roster froze empty when it went live. More generally, lessons that left `scheduled` (went live, ended or were cancelled) while it was `provisional` froze an empty roster. They stay tutor-only, with their materials, and homework linked to them shows the student no lesson. That matches D6's routing of their charges to the tutor-only ledger.
    - **Scope of the change.** This replaces today's rule that a `provisional` student sees their one-to-one lessons, materials, chat and homework, for every provisional link. ADR-0028 amends ADR-0014. F1a amends `schedule.md`, `accounts.md`, `realtime-and-video.md`, `homework.md`, `api.md`, `notifications.md`, `files.md`, `data-model.md` and the design files of the unconfirmed navigation (`navigation.md`, `pages.md`, `states.md`). It also removes `schedule.md`'s note on the email copy's `provisional` branch and `api.md`'s statements that an unconfirmed student gets a provisional link's lessons and work, and that Home's `tutor` filter accepts `provisional`.
    - An `invited` card's lessons have no audience account and freeze an empty roster.
  - The tutor's calendar shows them in a neutral tutor-side colour. The CHECK `relationships_invited_unlinked` keeps its null colour, and linking picks the student-facing colour as today.
  - ADR-0028 records this, amending ADR-0014. ADR-0005's group rule is unchanged under Q4 A.
- **D2. What happens to an `invited` card's lessons.**
  - **Plain acceptance:** the card's own row becomes `provisional` or `active`, so its lessons stay on it, and the student reaches them once the relationship is `active` (D1's provisional gate).
  - **Merge** (the accepting account already has a card with this tutor): the `invited` card's future lessons and series move to the kept card in the merge transaction. Its past lessons stay on the discarded row, and the tutor reaches them through the ledger's lesson references (D4). A series that moves is split at the merge's time, as "this and following" splits one, so its past occurrences stay on the discarded row. The split is exempt from the per-tutor series cap, and it follows the charge lock order, with the tutor's profile first, because it removes series material references.
  - **Join requests:** accepting a join request never merges.
    - With an ended relationship, it reactivates that relationship with its history and its shared ledger.
    - Otherwise it links the `invited` card that carries the student's confirmed email (`invited` to `active`), which is a plain acceptance.
    - Both follow `accounts.md`.
  - **Discard of a provisional link other than by the tutor's deletion** (the tutor's removal, "Stop studying", the 7-day cleanup of an unconfirmed account, the immediate purge of a deleted unconfirmed account, the student's deletion, a dropped or expired reclaim). Today these cancel the link's future one-to-one lessons (`provisional_removed`) and end its series.
    - Under Q12 A, every such discard hands the link's future one-to-one lessons and series to the tutor's new `invited` card instead, whether they were scheduled before or after acceptance. So an account that accepts an unbound link and never confirms cannot cancel the tutor's schedule. Moved series split at the discard's time. The same split rules apply.
    - The horizon extension also extends series of `invited` cards, so series created on or moved to a card without an account do not stop at 12 weeks.
  - **These change rules the owner decided.** ADR-0028 also amends ADR-0024 item 8 and `accounts.md`, which today move nothing from a merged card to the kept card.
- **D3. What the accepting account sees of the past.**
  - A student sees only the shared ledger of D6, and only while their relationship is `active`. Every entry from before the shared ledger opened stays on tutor-only ledgers, which no student answer, frame, email or export reaches.
  - The balance from before reaches the student only if the tutor carries it over. The carry-over is an explicit action on the card ("Show the balance to this student"). It names the linked account's display name and email, and is refused while the card shows no account (a deleted account).
    - The carry-over is refused while the relationship has no shared ledger (`provisional`).
    - The tutor picks one tutor-only ledger of the relationship as its source, and sees that ledger's balance.
    - The request carries that balance as the expected amount, and answers `409` if it no longer matches.
    - It writes a `transfer` pair whose direction follows the balance's sign: a credit moves to the shared ledger, and a debt moves the other way round. The amount is positive. Transfers are bounded at 100,000,000.00 ₽, above D5's per-entry bound, so a large balance can be carried over in one pair; a balance above it is refused in full by F4 as specified in [F5](fin-f5-ledger-tutor-ui.md). No partial carry-over is available.
    - It carries no lesson titles or history.
  - The tutor may carry over again when later entries change the tutor-only balance.
  - **Undoing a carry-over** writes the opposite pair for the same amount, once per carry-over, referencing it and enforced by a unique reference. It is refused with `409` if the shared ledger's entries since then make the student's balance differ from what the tutor saw, using the same expected-amount rule.
  - Until the tutor acts, the student's balance starts at zero. This protects a forwarded link, an unbound link and a mistyped email (T-7, T-23, T-44): becoming `active` needs only the account's own email confirmation, never the tutor.
  - **Residual,** as T-44 already records, with T-53:
    - whoever holds an unbound or forwarded link and confirms their own email sees the card's lessons still `scheduled`, and every entry the tutor writes to the shared ledger from then on;
    - after a merge through such a link, the card's future lessons move onto the acceptor's existing relationship and are charged to the acceptor's shared ledger at the card's price.

    The payment and carry-over dialogs therefore show the linked account's display name and email.
- **D4. Withdrawal and retention.**
  - Withdrawing an `invited` card is allowed whatever its balance. It discards the card and erases its name, email and notes as today (ADR-0024 item 8). Its future lessons are cancelled with a new cause, `card_withdrawn`, and its series end.
  - The card's ledger and past lessons stay with the tutor under the fixed label `withdrawn_student`, so amounts survive in reports and export without the person's name.
  - A student purge relabels the ledger `former_student` as rows are relabelled today. It deletes the receipt pictures and mark notes that student uploaded or wrote, nulls the author reference of their entries as `attachments.uploader` is nulled, and keeps the amounts.
  - A tutor purge deletes the tutor's ledgers, entries, marks, receipts, income and expenses with their lessons.
  - Rejected payment marks and their receipt pictures are deleted 30 days after rejection; the tutor keeps access to them until then, to settle a disputed payment.
  - Tutor-private lesson notes live and die with their lesson.
  - Whether a tutor must keep money records longer for their own tax duties is a lawyer question recorded `[verify]` (section 6). No row is kept for it by default.

### Ledger (F4, F5)

- **D5. Money is an integer number of minor units in one currency** (Q2 recommends roubles only, in kopecks).
  - No floating point, no conversion and no rate service, so there is no outbound call (ADR-0008).
  - Amounts are `bigint` with CHECKs. A price, fine, payment or correction is greater than zero and at most 1,000,000.00 ₽; a correction carries a direction. A lesson override may also be "free", which writes no charge.
  - The bound is a guard against typing errors. Student payment marks are bounded at 100,000.00 ₽ (D12).
- **D6. Ledgers and entries.**
  - **Ledgers.** A `ledgers` row belongs to one tutor and is either `tutor_only` or `shared`. It records the relationship it was opened for (its origin) and the relationship it is attached to now, which differs only after a hand-over.
    - A relationship's default price, low-balance threshold and labels live on its finance settings row, not on a ledger. Every relationship has one, created with it and by F4's migration for existing relationships.
    - A relationship has at most one `tutor_only` ledger whose origin it is, enforced by a unique (origin, kind) key. Further tutor-only ledgers attached to it come from hand-overs.
    - An `invited` card gets its `tutor_only` ledger with its first lesson or entry. Any other relationship gets one when it first needs one.
    - **Shared ledgers at deployment:** F4's migration opens a `shared` ledger for every relationship that is `active` or `ended` at deployment, with the migration's time as its opening time. That is safe because no money entries exist before this stage. Reactivation opens one if it is missing.
    - **Successors:** every discarded relationship records the relationship that succeeded it at a merge or removal. A ledger created later for one of its lessons attaches to the last relationship of that chain.
    - A `shared` ledger is opened the first time a relationship becomes `active`. It stays the same ledger when that relationship ends and is later reactivated, through a merge, a join request or a new invitation, because the account is the same one.
  - **Entries.** `ledger_entries` rows belong to one ledger and are append-only. Each records its author (the tutor's or the student's account), its creation time and its kind:
    - `charge`: one participant of a held lesson, with the lesson's identifier and the price copied at charging;
    - `fine`: a cancellation fine, with the lesson's identifier;
    - `payment`: recorded by the tutor, or a confirmed mark;
    - `correction`: a manual change, with a direction and a note;
    - `transfer_out` and `transfer_in`: a pair between two ledgers of the same tutor, written together, used only by a carry-over or its undoing;
    - `reversal`: cancels exactly one earlier `charge`, `fine`, `payment` or `correction` of the same ledger.
  - **Which ledger an entry goes to.**
    - A `charge` goes to a ledger of the participant's relationship (D8): the `shared` ledger if it was open when the lesson was scheduled to start and the immutable attendance flag `tutor_only_at_freeze` is false (true only for an individual lesson frozen with no student), otherwise the `tutor_only` ledger whose origin is the lesson's relationship, reached through the successor chain.
    - A `fine` goes to the `shared` ledger only if the lesson was cancelled after the shared ledger opened, otherwise to that tutor-only ledger. A lesson cancelled while the card was `invited` and fined later never reaches the student.
    - A lesson that started before the shared ledger opened is therefore charged to the tutor-only ledger even if it ends later.
    - A reversal goes to its entry's ledger.
    - The payment and correction dialogs default to the `shared` ledger when one exists, unless the tutor chooses one of the relationship's tutor-only ledgers by name. Without a shared ledger, it goes to the tutor-only ledger whose origin is the relationship unless the tutor names another. Bind the displayed destination and recipient on submission under [the finance contract](../specs/finance.md#payments-corrections-and-reversals). A confirmed mark goes to the `shared` ledger.
  - **Hand-over without editing entries.** A hand-over moves a `tutor_only` ledger's attachment to another relationship and never touches an entry:
    - **Merge:** every ledger attached to the `invited` card attaches to the kept relationship as a further tutor-only ledger.
    - **Removal of a provisional link:** every ledger attached to the link attaches to the new `invited` card. A provisional link has no `shared` ledger.
    - **Finance settings:** at a removal, the settings copy to the new card. At a merge, the kept relationship's settings stay, and future lessons that move keep the card's price as a per-lesson override where it differs. When a merge or removal locks two settings rows, it locks them in identifier order.
    - **Later entries:** they still follow the lesson's relationship to the ledger, now attached elsewhere, so nothing is stranded on a discarded row.
  - **Balances.** Each ledger's balance is the signed sum of its entries, read in one query. Charges, fines, downward corrections and `transfer_out` lower it; payments, upward corrections and `transfer_in` raise it; a reversal negates its entry.
    - The tutor sees each ledger's balance and the relationship's total over all its ledgers.
    - The student's balance is the `shared` ledger's balance.
    - A carry-over moves money between two ledgers of the same relationship and leaves the total unchanged, so nothing is counted twice.
  - **Reversals.** Each entry can be reversed at most once, enforced by a unique reversed-entry reference. Transfers and reversals cannot be reversed: a carry-over is undone by D3's opposite pair, and a re-charge writes a new `charge`.
  - **Visibility.** A student sees every entry of their `shared` ledger and nothing else, so their history always adds up to their balance.
    - A correction's note is visible only if the tutor ticks "visible to the student".
    - For a one-to-one lesson, a fine shows its reason from D8's list.
    - For a group lesson, a fine shows as "fine" with its amount, with no reason and no attendance detail, as in the tutor CRM the owner named (Q6a).
    - `transfer_in` and `transfer_out` show as "balance carried over".
  - **Student schemas.** In every student answer, calendar item and frame, these are null:
    - the lesson's price override and "free" flag;
    - other participants' attendance;
    - in group lessons, the student's own attendance reason.

    A student sees a price only on their own charge entries, and an attendance mark only for themselves, for lessons whose charges are on their shared ledger.
- **D7. Prices.**
  - A relationship's finance settings hold its default price, and a group has a default price per participant. A lesson may override the price for all its participants.
  - The charge copies the price, so later price changes never rewrite history.
  - A lesson with no price writes no entry and is listed to the tutor as "no price". Setting a price later charges nothing retroactively. The tutor may record that lesson's charge by hand as a correction.
- **D8. Charging** (Q1).
  - **When a lesson is held.** Recommended (Q1 A): a lesson is charged once it reaches `ended`, through the status job 30 minutes after its scheduled end or through the tutor's End. Cancelled lessons are never charged, and lessons that ended without the video room count as held ("held, not in video"), because tutors also teach in person.
  - **Participants.** When a lesson's roster freezes, F4 writes one `lesson_attendance` row per participant: the lesson's relationship for a one-to-one lesson, or each roster member's relationship with the tutor for a group lesson. The row carries the relationship's identifier and the mark, never the account.
    - A student purge deletes roster rows but not these, so the charge and later mark changes still find the participant.
    - A group member added to the roster by a live join after the freeze gets an attendance row at that join, unless the lesson's roster froze before F4's deployment.
    - Lessons whose roster froze before F4's deployment have no attendance rows and are never charged.
    - Marks set before the job runs are applied by it.
  - **Attendance marks.** These are the tutor's own (Q9): `present` by default, or `absent_free` or `absent_charged` per participant, plus `not_held` for the whole lesson. An absence and a cancellation carry a reason from a fixed list (the tutor, illness, the student's own skip, a holiday), as in the tutor CRM the owner named (Q6a). A video join request (`lesson_participants`) shows only as a hint.
  - **Changing a mark** locks the participant's `lesson_attendance` row.
    - It reverses the participant's current charge and, when the new mark charges, writes a new one at the price stored on that row when the lesson was handled. That price may be none or "free", so a mark change never charges retroactively.
    - The attendance row's lock and the unique reversed-entry reference keep at most one unreversed charge per participant and lesson; no partial index is used.
  - **The charge job** runs in the worker's minute loop after the lesson status job.
    - It locks each participant's `lesson_attendance` row, which holds the handled marker. It writes the marker even when nothing is charged (`absent_free`, `not_held`, "free" or no price), so a later run never charges it. A mark change and the job therefore never interleave. It stores the lesson's price at handling (an amount, none or "free") on that row.
    - Mark changes after the marker use the request's `Idempotency-Key`.
- **D9. Integrity under concurrency and retries** (T-52).
  - **Lock order:**
    - `lesson_attendance` rows (ordered by lesson, then relationship) come right after lessons.
    - Finance settings, ledgers (ordered by identifier) and then payment marks come directly after review revisions and before attachments and upload intents.
    - All of these take their place in the accounts specification's full order. The charge job, attendance changes, acceptance, merge, removal, withdrawal and purge all follow it. Every entry write (the charge job, payments, fines, corrections, reversals, confirmations and transfers) locks its ledger row `FOR UPDATE`, so the expected-amount checks of D3 hold under concurrency.
    - Tutor finance writes take the tutor's profile lock first, as merge, removal, reclaim and homework's tutor writes do.
    - A mark that binds a receipt follows the existing quota rule and locks the tutor's profile first.
  - **The charge job** re-reads the relationship state and the ledger attachment under the locks. If either changed, it releases them and retries once, then defers to the next run, as the accounts specification's retry rule does.
  - **Tutor writes and student marks** (payments, corrections, fines, reversals, attendance marks, carry-overs) take an `Idempotency-Key`, scoped to the caller and the route. A key repeated with the same body replays the first answer; with a different body it answers `409`. That deliberately departs from `POST /lessons`, which replays whatever the body, because an amount must never be silently replaced. A replayed key re-checks the caller's scope first, so a student whose relationship has since ended gets `404`, not the first answer.
  - **Confirming or rejecting a mark** changes its state once, under its row lock. A unique key allows one payment per mark.
  - **Low balance** is decided under the relationship's finance settings row, locked `FOR UPDATE`, once per downward crossing of the threshold. Hand-overs and carry-overs never count as a crossing. There are two separate crossings:
    - the tutor's on the relationship's total;
    - the student's on the `shared` ledger's balance.

    So debt the tutor has not carried over never emails the student, and concurrent writes notify once.
  - **Identifiers:** every identifier a request names (ledger, entry, mark, lesson) is resolved within the caller's scope, and anything outside it answers `not_found`.
- **D10. Cancellation fine.** When the tutor cancels a lesson, or later on a cancelled lesson, they may apply a fine per participant, defaulting to the lesson's price. Lessons cancelled by other causes (relationship ended, group archived, tutor deleted, card withdrawn) never get one automatically. The tutor may still fine them by hand, except `tutor_deleted`. A fine carries the cancellation's reason from D8's fixed list.

### Student view, income, expenses and reports (F6, F7, F8)

- **D11. Reports.** For a calendar month in the tutor's timezone, the report shows:
  - earned: charges and fines, minus their reversals;
  - received: payments, minus their reversals;
  - other income, expenses, and net (received plus other income minus expenses);
  - lessons held and cancelled, and load (held lesson hours);
  - the previous month for comparison;
  - the forecast: the remaining scheduled lessons times their prices.

  Every figure is computed at read time from entries and lessons, so no figure can disagree with the ledger.
- **D12. A student's view and payment marks** (Q6).
  - **What the student sees** (owner's decision of 2026-12-01, Q6a A: as in the tutor CRM the owner named, with OVC's differences). An `active` student sees, per tutor:
    - their balance on the shared ledger (D3, D6), shown as positive or negative, with no separate debt wording;
    - the payment history with each payment's date and amount, including their own marks, pending or rejected;
    - the charge history, one line per lesson with its date, time, price and a group tag;
    - cancellations and absences with their reason and fine for one-to-one lessons; in group lessons, a fine shows as "fine" with its amount only (D6);
    - a filter of 30, 60 or 90 days or a chosen range.

    They never see other participants' names, attendance or amounts.
  - **Marking a payment.** A student may mark a payment: a date, an amount from 1 to 100,000 ₽, an optional note of at most 500 characters, and an optional receipt picture.
    - The mark stays `pending` until the tutor confirms it, which writes a `payment`, or rejects it, with an optional reason of at most 500 characters.
    - A rejected mark stays visible to the student as «Отклонено», with the reason, until its 30-day deletion (D4). In the tutor CRM it disappears; OVC keeps it so the student knows the outcome.
    - The student may delete their own mark while it is pending.
    - A pending or rejected mark never changes the balance.
  - Limits:
    - at most 5 pending marks per relationship;
    - 10 marks per student per day;
    - receipts count against a per-student allowance of 25 MB per relationship, inside the tutor's quota, as the homework contexts' per-student cap does.
- **D13. Receipt pictures** use a new upload context, `receipt`.
  - JPEG, PNG or WebP, at most 5 MB, with the picture metadata filter. Upload intents get a capacity class adopted from ADR-0019 by ADR-0030.
  - Three reference kinds: `payment_mark` (the student's receipt on a mark), `ledger_entry` (a receipt on a payment: the mark's receipt carried over at confirmation, or the tutor's own receipt, such as one from the tax service's app, attached optionally under Q6b A) and `finance_record` (income or expense). OVC only stores and shows these files; it issues no fiscal document.
  - Downloads are authorized against the referencing item. The OVC-signed download addresses of `AGENTS.md` and ADR-0009 gain these kinds, bound to the attachment, the item and the disposition, at most 10 minutes. Who may mint one:
    - **the tutor**, for any of the three kinds within their own ledgers and records;
    - **a student**, only for their own mark, or for any receipt on a payment of their shared ledger (theirs or the tutor's), only while the relationship is `active` and, for a mark, while it is not rejected;
    - **nobody**, once the reference is removed, the mark is deleted, or a purge removes the item; nor a student once the mark is rejected or the relationship ends or is discarded.
  - Receipt files are excluded from the export's file folder, so only the entries are exported, and receipts are excluded from a student's export.
- **D14. Other income and expenses** are tutor-only records, not tied to a relationship: amount, date, a category (a short text the tutor chooses), an optional note and an optional receipt picture.

### Reminders and schedule additions (F9, F10)

- **D15. Reminders.** In-app rows are informational rows in Recent updates (`notifications.md`), never action rows.
  - **Low balance:** the tutor gets a Recent updates row and an email, also for a card without an account. An `active` student gets an email only for their shared ledger's crossing.
  - **Payment marked:** the tutor gets a Recent updates row and an email.
  - **No email when a payment is recorded or confirmed** (Q6c A, as in the tutor CRM the owner named). The student sees the payment in their history.
  - **Morning summary (Q7):** the tutor gets one email at 08:00 in their timezone, with today's lesson count and times and the number of students below their threshold, linking to OVC rather than listing names and debts. A new daily job walks tutors by timezone, with a job-run marker per tutor and day.
  - **Birthday reminder (Q7 B only):** an optional tutor-only birthday field on the card.
  - **For every kind:**
    - each is a new email preference group with its own one-byte unsubscribe code;
    - each kind gets its own dispatch-time audience check: a student email is dropped unless the relationship is `active` and the crossing was on its shared ledger, and no email goes to an `invited` card;
    - a daily cap of 10 emails per recipient per kind, per UTC day as the existing caps, applies, so one kind cannot starve another; the morning summary is one per tutor and day and outside the cap;
    - low-balance emails go at most once per relationship, recipient and day.
- **D16. Schedule additions** (Q8).
  - A lesson gets one tutor-private "notes and plan" field of at most 2,000 characters. Student lesson detail (`GET /lessons/{id}`) and the student's JSON export return `private_note: null`. Calendar items, lists, frames and the student's XLSX sheet omit the field.
  - F10 follows F2 and may run beside F4. Saving a note emits no lesson event, even for the tutor. F10 includes the tutor-only XLSX column immediately. The student detail keeps a null value and the student workbook omits the column.
  - Personal events (a webinar, time for marking) would be tutor-only calendar items with no audience, ledger or room. Q8 A strikes them.

### Export, frames and journeys (F11, F12)

- **D17. The export.**
  - **Contents:** a tutor's export gains the sheets Ledger, Payments, Income and expenses and Monthly report. A student's export gains, for each `active` tutor, their shared ledger's entries and their own marks, with no receipt files.
  - **Format:** `data.json` moves to `format_version` 2. Cells stay formula-free under the writer's quote prefix (T-48).
  - **Invalidation:** hand-over, withdrawal, merge and account deletion use the existing [invalidation rules](../specs/files.md#retention-and-invalidation). Carry-over and its undo do not withdraw an earlier archive. Neither do mark deletion, rejected mark cleanup or record changes.
- **D18. Live updates.** Ledger, mark and attendance changes reach clients as `entity.changed` frames with identifiers only, sent to the tutor, and to the `active` student only for changes to their shared ledger and their own marks. A change to a tutor-only ledger sends the student no frame. Frames carry no amounts.
- **D19. Journeys.** A supplementary Playwright suite, `frontend/e2e/finance.spec.ts`, drives the main journey with the shared fake clock:
  - a card without an account, its lessons and charges, and a payment;
  - acceptance and the carry-over;
  - a student's mark and its confirmation;
  - the low-balance email in the database mail sink;
  - the monthly report.

  The four pilot scenarios stay as they are. Adding finance steps to them is a pilot scenario change for the owner, not proposed here.

## 4. Owner questions

Each has a recommended option.

| # | Question | Options |
|---|---|---|
| Q1 | When is a lesson charged? | **A (recommended):** when it reaches `ended` (30 minutes after its scheduled end, or the tutor's End) and was not cancelled, whether or not the video room was used; the tutor can mark a participant absent-and-free or the lesson not held. B: only if it took place in the video room (the tutor joined). C: only once the tutor marks attendance. |
| Q2 | Which currency? | **A (recommended):** roubles only, in kopecks. B: one currency per tutor, chosen once, no conversion. C: several currencies per tutor. |
| Q3 | Packages of lessons? | **A (recommended):** no separate packages; a payment of any amount raises the balance and may carry a note such as "for 8 lessons". B: packages of N lessons with their own lesson count. |
| Q4 | May a student without an account be in a group? | **A (recommended):** not in this stage; one-to-one lessons only. B: yes, as record-only members with no roster or join. |
| Q5 | When the accepting account already has a card with this tutor, what happens to the card's lessons and money? | **A (recommended):** future lessons and series move to the kept card, and the card's ledger attaches to it as a tutor-only ledger (D2, D6); the student sees it only through a carry-over. B: acceptance is refused until the tutor merges the cards by hand. C: everything stays on the discarded card, visible to the tutor only. |
| Q6 | What does a student see? | Answered in the owner's own words, then refined as Q6a to Q6c (below). |
| Q7 | Morning summary and birthday reminder? | **A (recommended):** the morning summary yes; the birthday field and reminder struck (a new personal data category for a reminder only). B: both. C: neither. |
| Q8 | Schedule additions? | **A (recommended):** tutor-private lesson notes and plans yes; personal events struck. B: both. C: neither. |
| Q9 | How is attendance recorded? | **A (recommended):** the tutor's own marks, present by default, with a video join request shown as a hint only. B: the tutor's marks only, no hint. C: wait for provider join events (not before the remote probe). |
| Q10 | Which reports? | **A (recommended):** the monthly report with earned, received, net, load, cancellations, the month comparison and the forecast (D11). B: earned and received only. |
| Q11 | What does a student see of the money history from before their account became `active`? | **A (recommended):** nothing: it stays on a tutor-only ledger, and the tutor may carry the balance over to the student's shared ledger with an explicit action that shows the linked account (D3, D6). B: the full history once `active`. C: the balance only, carried over automatically. |
| Q12 | When a provisional link is discarded (removal, Stop studying, the 7-day cleanup, the purge of a deleted unconfirmed account, a dropped or expired reclaim), what happens to its future one-to-one lessons? | **A (recommended):** they move to the tutor's new card without an account, with the ledger. B: they are cancelled as today; only the ledger moves. |
| Q13 | Can a tutor withdraw a card without an account that holds money records? | **A (recommended):** yes, whatever the balance; the name, email and notes are erased as today, and the amounts stay under the label `withdrawn_student` (D4). B: only at a zero balance. C: a new archived state that keeps the card as it is. |
| Q6a | What does the student see about money? | **A (chosen):** as in the tutor CRM the owner named, with OVC's differences (D12). B: as there, with rejected marks disappearing. C: balance and history only, no marks. |
| Q6b | May the tutor attach their own receipt to a payment, visible to the student? | **A (chosen):** yes, optionally; OVC only stores and shows it. B: no. |
| Q6c | Does the student get an email when a payment is recorded or confirmed? | **A (chosen):** no. B: yes. |
| Q14 | After revision 4, review the ledger model again? | **A (chosen):** one fresh reviewer, applying the standard and security checklists, on D3, D6, D9 and criteria 6, 7 and 9. B: no. C: the whole plan again. |
| Q15 | After revision 6, review its changes? | **A (chosen):** one fresh reviewer, applying the standard and security checklists, on revision 6's changes. B: no. |
| Q17 | After revision 7, review its changes? | **A (chosen):** one fresh reviewer, applying the standard and security checklists, on revision 7's changes. B: no. |
| Q18 | How are references to the removed facts fixed? | **A (chosen):** a separate change with its own plan. B: in this plan's commit. C: later, file by file. |
| Q21 | How are the majors of the review of revision 9 fixed? | **A (chosen):** revision 10 as proposed, then one fresh reviewer, applying the standard and security checklists, on the gate and F2a. B: the same without a reviewer. C: drop the gate and keep today's provisional visibility, hiding only money. |
| Q19 | After revision 8, review its changes? | **Answered as a simplification:** a single provisional gate (D1), then one fresh reviewer, applying the standard and security checklists, on the simplified model. |
| Q16 | Keep research facts taken from scripts on pages that the product's `robots.txt` disallows? | **B (chosen):** no; remove them and fetch no disallowed path again. A: keep them with a note on the method. |

**Owner's answers of 2026-11-30**, relayed by the coordinating session, by multiple-choice questions:

- **Q1 to Q5, Q7 to Q13:** A each, as recommended.
- **Q14:** A. After revision 4, one fresh reviewer, applying the standard and security checklists, reviews only the ledger model: D3, D6, D9 and criteria 6, 7 and 9.
- **Q6:** answered in the owner's own words, "сделай как в викифай": what a student sees about money should work as in the tutor CRM the owner named.

**Owner's answers of 2026-12-01**, relayed by the coordinating session:

- **Q15:** A.
- **Q6a, Q6b and Q6c:** A each. They are folded into D8, D10, D12, D13, D15 and D17.
- **Q16:** B. On 2026-12-01 the facts that both product research notes had taken from scripts on disallowed paths were removed. `knowledge/research/weekify-student-money-2026-11-30.md` therefore no longer describes the student's view, and the description behind Q6a to Q6c is the owner's, relayed with the questions. The decisions stand regardless (owner, 2026-12-01). The owner later the same day extended Q16 to the offer and privacy documents, which `robots.txt` also disallows, so the remaining sources are the home page, app store listings and the owner's own description.
- **Q17:** A. One fresh reviewer, applying the standard and security checklists, reviews revision 7's changes.
- **Q21:** A. Revision 10 defines the gate as "an `unverified` account receives no content of its relationships", keeps the relationship itself in scope, lists every producer, and adds F2a before F2. Then one fresh reviewer, applying the standard and security checklists, reviews the gate and F2a only; a blocker or major from it goes back to the owner.
- **Q19:** answered as a simplification. D1's provisional gate replaces the per-lesson narrowing of revision 8. Then one fresh reviewer, applying the standard and security checklists, reviews the simplified model; a blocker or major from it goes back to the owner.
- **Q18:** A. A separate change, merged as `b9930aa9`, removes the disallowed facts from the 2026-11-23 product research and fixes every reference to them, with its own plan; `docs/` edits are marked pending owner review.

## 5. Conflicts and silences

- `docs/product.md` lists payments and balances as outside the first release; F1a amends it, pending owner review.
- `accounts.md` refuses lessons on an `invited` card, and ADR-0024 item 8 with `accounts.md` moves nothing from a merged card to the kept card. ADR-0028 amends ADR-0014 and ADR-0024, and F1a amends `accounts.md` (D1, D2).
- Today a provisional link's discard cancels its future lessons; under Q12 A, F1a amends `schedule.md` and `accounts.md`.
- Today a `provisional` student sees their one-to-one lessons, materials, the direct chat and homework, and the frontend opens those pages to an unconfirmed student (T-44's residual). D1's gate hides all of it until `active` for every provisional link. F2a changes the existing tests that assert the old behaviour, and any pilot scenario step that relies on it, as part of its task plan.
- No analysis exists of whether a tutor's ledger that moves no money has tax or fiscal consequences for the tutor; the tax research covers OVC's own revenue. F1a records the question `[verify]`, and the stage builds nothing that issues or stores fiscal documents.
- Proposal 0007 plans tests "with the fake meeting provider's join events", which do not exist; D8 and Q9 avoid them.
- Proposal 0007 sends "payment received" to the tutor and the student. Under D15 and Q6c, nobody gets an email when a payment is recorded or confirmed, and the tutor is told of a student's mark.
- Q16's removals leave rows of the gap map, proposal 0007, the interface rework plan and several reference studies and analyses citing facts no longer in a research note. That is outside this stage, and the coordinating session decides the follow-up.

## 6. Contracts, observability, threat model and legal record

Every new or changed statement in `docs/` is marked pending owner review.

- **Requirements (F1a):**
  - a new FR-19 "Finances": FR-19.1 prices and charges, FR-19.2 payments, fines and corrections, FR-19.3 balances, attendance and the hand-over, FR-19.4 the student's view and marks, FR-19.5 income, expenses and reports;
  - FR-2 (FR-2.1 cards without an account, FR-2.5 the card's balance) and FR-4 amended;
  - FR-13.2 and FR-13.3 for the reminders;
  - FR-14.1 and FR-14.2 for the receipt context and quota;
  - FR-18.2 for the finance sheets;
  - `docs/product.md`;
  - the statuses of proposals 0001 and 0007.
- **Decision records (F1a):**
  - ADR-0028: cards without an account, their lessons and the hand-over (D1 to D4), amending ADR-0014 and ADR-0024;
  - ADR-0029: the ledger (D5 to D10, D12);
  - ADR-0030: the adoption of ADR-0019 for receipt upload intents (D13).
- **Specifications (F1a):**
  - a new `knowledge/specs/finance.md`;
  - `schedule.md`: the audience rules and the gate, the private note, the charge job, the discard rule;
  - `homework.md` and `api.md`: the gate's predicates and route answers;
  - `accounts.md`: merge, join requests, removal, withdrawal, the lock order;
  - `data-model.md`: the new tables, purge, relabelling;
  - `api.md`: routes, idempotency, audience and denial tables;
  - `realtime-and-video.md`: D18's frames;
  - `notifications.md`: kinds, groups, codes, the cap, the daily job;
  - `files.md`: the receipt context, kinds, mint rules, the per-student allowance, the export sheets and the invalidation table;
  - `observability.md`;
  - `detailed.md`: the module map, and a package layers row for `internal/services/finance` if it imports another service;
  - the design files of the finance pages.
- **Agent configuration (F1a):** the "Credentials in URLs" bullet of `AGENTS.md` and ADR-0009 gain D13's reference kinds and mint rules (T-41). This needs the owner's approval in F1a.
- **Threat model (F1a):**
  - The assets list gains financial records.
  - **New T-52,** "A money record is forged, altered, duplicated or exposed beyond its ledger". Controls: tutor-only writes except marks, append-only entries, single reversals, idempotency keys, the lock order and in-scope resolution of D9, the student's `active`-only visibility, no amounts in logs, URLs or frames. Residual: a tutor can enter any amount, which OVC cannot verify.
  - **New T-53,** "A card's lessons or money history reaches the wrong account". Controls: D1's provisional gate, D3's carry-over, D2's hand-over of future lessons. Residual: T-44's post-acceptance lessons.
  - **Amended:**
    - T-5, T-6, T-21 and T-29: the scope of entries, marks, attendance and frames;
    - T-7 and T-23: no history at acceptance, and the provisional period grants nothing until confirmed;
    - T-44: rewritten by F1a as specified, pending implementation, and completed with evidence by F2a. An `unverified` student account receives no relationship content, and the residuals the gate removes are dropped: an unconfirmed account sending its tutor links, the tutor's messages and files reaching it, the frontend opening those pages, and `sent_before_reclaim` for new data;
    - T-13, T-20 and T-35: receipts and the limits of D12;
    - T-17 and T-31: the new emails, unsubscribe codes and caps;
    - T-18: amounts and names out of diagnostics, the morning summary's minimal content;
    - T-34: D4's retention;
    - T-41: the `AGENTS.md` amendment;
    - T-48: the finance sheets, receipts excluded.
- **Legal record (F1a)**, each item `[verify]` for ADR-0024's lawyer review before first deployment:
  - the basis for keeping lessons and money records of a person who may never be invited, given that ADR-0024's legitimate-interest basis rests on the tutor's warranty about an invitation;
  - the operator notice of 152-FZ article 18 part 3, which a card without an email never receives;
  - receipt pictures, which may show the payer's name, bank and card digits;
  - the birthday field (Q7 B only);
  - whether low-balance reminders fall under the rules on contacting debtors (230-FZ);
  - that the student's payment history must not read as a fiscal receipt;
  - whether tutors need longer retention for their own tax records.

  OVC remains the only operator (ADR-0024 item 2). The money records are personal data OVC processes on the tutor's behalf as a user, not records OVC hands over to the tutor as an operator. No new processor and no service outside Russia: amounts never leave OVC, and emails go through the existing SMTP channel (ADR-0008).
- **Observability:** the charge job and the daily job log counts and durations only. Entry and mark writes log their kind and identifiers at INFO, never amounts, notes or names. Reminders follow the outbox's existing events.

## 7. Changes in order

| Change | Branch | Content | Trigger | Depends on |
|---|---|---|---|---|
| F0 | `docs/fin-plan` | This plan, with the owner's answers to section 4 | met: plans every boundary of section 2 | none |
| F1a | `docs/fin-contracts` | Section 6: FR-19 and the other requirement amendments, ADR-0028 to ADR-0030, the specifications, T-52, T-53 and the amendments, the legal record, the `AGENTS.md` and ADR-0009 amendment, `docs/product.md`, the proposals' statuses | met: agent configuration, authorization, personal data, uploads | F0; the previous stage closed (the task bank stage, `BANK`, with BX; pending owner review); the owner accepts proposal 0007's part 4 |
| F1b | `docs/fin-reference-study` | `knowledge/research/ui-reference-finance-<date>.md`: at least three comparable products' finance page, payment and mark dialogs, student balance, report and lesson notes | not met | F0 |
| FC | `chore/ci-consolidation` | The consolidation of the slowest CI jobs that the task bank stage's slice review put to the owner, because the median of the last three passing full gates (749 s) was above 90 % of ADR-0026's limit of 780 s, without dropping coverage. It merges before every `feat/` row of this stage: F2a, F10 and FB1 to FB3 depend on it directly and the other feature rows through them. Its readiness report records the CI execution time of the last three passing full gates before it; FX's record adds the first three after it (the owner's answer of 2026-12-09, [the review record](../reviews/bank-slice-review-2026-12-09.md#owner-questions), pending owner review) | met: verification policy and the CI harness; the owner pushes it | the previous stage closed (`BANK`, with BX) |
| FT | `chore/ci-workflow-tooling` | The tooling change of the slice 10 known-limitations rows on actionlint and on the CI switch's re-review: re-check whether an actionlint release now builds with the `go.yaml.in/yaml/v4` version the other tools require and, if one does, add it back through `go get -tool` as the lane B check of `.github/workflows/gate.yml`; fix the four findings of the CI switch's re-review (the presence-only install check, pnpm pinned from one tree and run in another, the suffix-matching `-g` selection and the self-test that acts six times) (the owner's answer of 2026-12-09, pending owner review) | met: dependencies and the CI harness; the owner pushes it | the previous stage closed (`BANK`, with BX) |
| F2a | `feat/unverified-content-gate` | D1's provisional gate for every existing provisional link: the route check, each lesson-rule copy, suspended chat membership, the homework and notification predicates, the removal frame, the frontend's unconfirmed navigation, a test per surface, a rendered-screen review, and T-44 rewritten | met: authorization and relationship scope, frames and chat membership (T-6, T-21, T-23, T-29, T-44, T-53) | F1a, FC |
| F2 | `feat/cards-without-account-lessons` | D1 (lessons on `invited` cards) and D2 for lessons: the scheduling rule, the calendar colour, merge and discard hand-over of future lessons, join requests | met: authorization, acceptance (T-7, T-44, T-53) | F2a |
| F3 | `feat/cards-without-account-ui` | Scheduling and the card's lessons for a card without an account | not met unless its task plan finds otherwise | F2, F1b |
| F4a | `feat/ledger-schema` | Settings, prices, ledgers, balances, attachment, hand-over, withdrawal and purge | met: money records (T-52, T-53) | F2 |
| F4b | `feat/ledger-charging` | Attendance, charging, reversals on mark changes, idempotency and locking | met: money records (T-52, T-53) | F4a |
| F4c | `feat/ledger-writes` | Payments, corrections, fines, reversals, carry-over and ledger frames | met: money records (T-52, T-53) | F4b |
| F5a | `feat/ledger-tutor-card` | Tutor card history and operations, lesson attendance and prices, group price and scoped reads | met: server scope, private amounts and names (T-5, T-6, T-14, T-52, T-53) | F4c, F1b |
| F5b | `feat/ledger-tutor-finances` | Tutor balances search, page and navigation | met: server scope and balance disclosure (T-5, T-6, T-14, T-52, T-53) | F5a |
| F6a | `feat/ledger-student-read` | [Student ledger and marks](fin-f6-ledger-student-view.md), decisions, limits, signals, cleanup and purge without files | met: student scope and payment integrity (T-6, T-20, T-52, T-53) | F4c |
| F6b | `feat/receipts` | Receipt admission, binding, minting, exclusion from exports and removal | met: uploads and downloads (T-13, T-35) | F6a |
| F7a | `feat/ledger-student-page` | [Student balances, history and payment marks](fin-f7-ledger-student-ui.md) with receipt uploads and links | met: student scope, text, limits and receipts (T-6, T-13, T-14, T-20, T-27, T-35, T-52) | F6b, F5a, F1b |
| F7b | `feat/ledger-marks-tutor` | Tutor decisions on marks, receipt attachments and pending counts | met: tutor scope, mark notes, receipts and linked accounts (T-5, T-13, T-14, T-27, T-35, T-53) | F7a, F5b |
| F8a | `feat/finance-records-report` | [Records, receipts and monthly report](fin-f8-finance-reports.md), including the record frame contract | met: tutor scope and receipts (T-5, T-13, T-27, T-35, T-52) | F5a, F5b, F6b, F7b |
| F8b | `feat/finance-reports-pages` | [Report and records tabs](fin-f8-finance-reports.md), including the record dialog | met: rendering and receipts (T-13, T-14, T-27) | F8a |
| F9a | `feat/finance-reminders` | D15 low balance and payment marks, settings and Recent updates | met (T-17, T-31) | F4b, F6a |
| F9b | `feat/finance-morning-summary` | D15 opt-in morning summary, local time job and marker | met (T-17, T-31) | F9a |
| F10 | `feat/lesson-private-notes` | D16 as the owner answers Q8 | met: note visibility in student schemas (T-6) | F1a, F1b, FC, F2 |
| F11 | `feat/export-finance-sheets` | D17 | met: export (T-48) | F6b, F8a, F10 |
| F12 | `feat/finance-journey` | D19 | not met | F7b, F8b, F9b |
| FB1 | `feat/bank-save-prefill` | Save to bank prefills the subject, section and topic of a block copied from the shared bank (finding FE-R5 of [the task bank stage's slice review](../reviews/bank-slice-review-2026-12-09.md#frontend-rendered-screens)); the change starts with its specification wording in `knowledge/design/web/` and the task bank specification, approved before code (the owner's answer of 2026-12-09, pending owner review) | not met unless its task plan finds otherwise | the previous stage closed (`BANK`, with BX), FC |
| FB2 | `feat/bank-sheet-results-room` | The builder's bank sheet shows more than about 1.5 results at 1280 × 800, and its selects and the bank page's at 800 px leave no ragged gaps (finding FE-R6 of the same review); the change starts with its specification wording and, if it changes the sheet's layout, with a reference study `knowledge/research/ui-reference-<screen>-<date>.md` as `AGENTS.md` requires (the owner's answer of 2026-12-09, pending owner review) | not met unless its task plan finds otherwise | the previous stage closed (`BANK`, with BX), FC |
| FB3 | `feat/chat-list-sender-is-tutor` | The chat list's last message carries a `sender_is_tutor` flag from the API, and the row's label uses it instead of matching the tutor's display name (finding FE-C4 of [the task bank stage's slice review](../reviews/bank-slice-review-2026-12-09.md#frontend-carried) and its known-limitations row); the change starts with its specification wording in the API and messaging specifications, approved before code (the owner's answer of 2026-12-09, pending owner review) | not met unless its task plan finds otherwise | the previous stage closed (`BANK`, with BX), FC |
| FX | `docs/fin-slice-review` | The stage's slice review and closing record | met | every row above merged |

At most three changes run at once (slice 10 plan, D4). F10 may run beside F4 to F9.

## 8. Acceptance criteria

1. Section 7 holds 27 rows. `grep -c '^| F' knowledge/plans/fin.md` prints 27. Every row's task plan names this plan.
2. **F1a:**
   - `docs/requirements/functional.md` holds `FR-19`;
   - `docs/decisions/` holds ADR-0028, ADR-0029 and ADR-0030, each pending owner review;
   - `docs/threat-model.md` holds `T-52` and `T-53`;
   - the "Credentials in URLs" bullet of `AGENTS.md` names `payment_mark`, `ledger_entry` and `finance_record`.
3. **F1b:** the study file exists with at least three products, each with a source and a check date.
4. **F2a:** for an `unverified` account with a `provisional` relationship, one integration test per surface proves that it receives none of the relationship's content, and a second proves that it receives it once the relationship is `active`. The surfaces:
   - `/calendar`, `GET /home` and the lesson view; join (`not_found`); roster freezing (no roster row);
   - lesson-material, chat-attachment and homework (issue-snapshot, answer and review-revision) download mints;
   - `entity.changed` frames, the lesson frames from the current audience among them, and the final submission frame on removal;
   - the direct chat: messages, unread counts, search, the read marker, read ticks, reactions, the pinned frame, presence, typing and the digest;
   - homework: submissions, writes and Recent updates rows.

   The tests check the gate's predicate directly where the account-state rule already drops the output, such as export and emails. Further tests:
   - My tutors, "Stop studying" and the confirmation banner keep working;
   - a lesson that went live while `provisional` stays tutor-only after activation;
   - `TestTheStudentVisibilityCopiesAgree` covers the new rule and passes;
   - a provisional link that existed before F2a's migration has its member row suspended after it;
   - a reclaim of an already suspended row sets `provisional_through_seq`, and the lift keeps `last_read_seq`;
   - shared list routes answer an unconfirmed tutor as before;
   - Playwright tests prove that the unconfirmed frontend shows Home, My tutors and Settings only;
   - the readiness report has a rendered-screen review section;
   - `docs/threat-model.md` T-44 states the gate as implemented, with F2a's evidence.
5. **F2:**
   - an integration test creates a lesson on an `invited` card and gets `201`;
   - after plain acceptance by a confirmed account (or after the account confirms), the student's `/calendar` holds the card's lessons still `scheduled`;
   - a merge test finds the future lessons on the kept card;
   - a discard test of a provisional link finds its future lessons on the new `invited` card and none cancelled `provisional_removed` (Q12 A);
   - a withdrawal test finds the card's future lessons cancelled `card_withdrawn`.
6. **F3, F5 and F7:** each has Playwright tests of its dialogs' focus moves (`toBeFocused`) and a rendered-screen review section in its readiness report.
7. **F4:** [F4a](fin-f4-ledger-core.md) covers migration, attachment, withdrawal, balances and hand-over. F4b covers charging, later mark changes and their races. F4c covers explicit writes, threshold races, carry-over and the balance across all writes. F6 covers concurrent confirmations of a payment mark.
   - an integration test through the worker's `Tick(now)` past a lesson's end finds exactly one `charge` per participant, and a second `Tick` finds no more;
   - a cancelled lesson has none, and a fine writes one;
   - changing a mark twice leaves one unreversed charge;
   - a second reversal of an entry answers `409`;
   - a merge attaches the card's ledger to the kept relationship with its entries unchanged, and a later mark change on one of its past lessons lands on that ledger;
   - a withdrawn card's ledger reads `withdrawn_student`;
   - concurrent payment requests with one `Idempotency-Key` write one entry, and the same key with a different amount answers `409`;
   - after a removal hand-over, a later mark change on one of the link's lessons lands on the ledger now attached to the new card;
   - a fine on a past lesson of a merged card that had no ledger creates one attached to the kept relationship, through the successor chain;
   - a ledger handed over at removal and then at a merge ends on the kept relationship;
   - `absent_free` set before the job, then two `Tick`s, writes no charge;
   - a group lesson whose participant is purged after the roster froze is still charged to that participant's ledger;
   - race tests wait on explicit row locks for the charge job against merge and removal, the charge job against a mark change, two mark changes, confirm against confirm, and two writes that cross one threshold, as `accounts.md` requires;
   - a fine on a lesson cancelled while the card was `invited`, written after activation, lands on the tutor-only ledger;
   - a carry-over undo is accepted once and a second undo answers `409`;
   - a group member who joins a live lesson after the freeze is charged;
   - after F4's migration, every `active` and `ended` relationship has a shared ledger;
   - after F4's migration, every relationship has a finance settings row;
   - an undo with a stale expected amount answers `409`;
   - a mark change on a lesson handled with no price writes no charge after a price is set;
   - a carry-over whose expected amount is stale answers `409`, and a carry-over of a debt moves it to the shared ledger;
   - an integration test proves each ledger's balance over every kind and that a carry-over and its undoing leave the relationship's total unchanged;
   - a lesson that started before the shared ledger opened and ended after is charged to the tutor-only ledger;
   - any reversal of a transfer answers `409`;
   - a relationship reactivated through a merge, a join request or a new invitation keeps its shared ledger.
8. **F6:**
   - another verified student of the same tutor, a verified student whose relationship is `reclaim_pending` or ended, and another verified tutor each get `404` on a ledger, entry, mark or receipt they do not own;
   - a student gets `404` on recording a payment, writing a reversal or confirming their own mark;
   - a student of an `active` relationship sees only their shared ledger: no entry of a tutor-only ledger in any answer, frame or export, including a reversal written today of a charge on a tutor-only ledger, and only the transfer of a carry-over;
   - an unverified student with a `provisional` link gets `403 email_not_verified` before scope checks on their own ledger route. A verified student with a `reclaim_pending` or ended link gets `404`;
   - a student addressing a tutor-only ledger or entry of their own relationship gets `404`;
   - no student answer, calendar item or frame carries a lesson's price override or another participant's attendance;
   - a rejected mark shows `rejected` with its reason, and a pending mark can be deleted by its student;
   - a student mark above 100,000 ₽ answers `422`;
   - a group-lesson fine shows to the student as "fine" with its amount and no reason, and the student's history adds up to their balance;
   - a student deleting a pending mark races a tutor confirming it, waiting on the mark's row lock; exactly one wins;
   - a mark with a different body under the same `Idempotency-Key` answers `409`;
   - a replayed key from a student whose relationship has ended answers `404`;
   - a payment the tutor records on a tutor-only ledger sends the student no email and no frame;
   - a double confirm writes one payment;
   - a sixth pending mark answers `409`;
   - a receipt outside the allowlist or above 5 MB is refused;
   - a contract test proves that no student answer, frame or export carries another participant's amount, a tutor-only note, income or expenses.
9. **F8:** an integration test seeds a month of entries and lessons and reads the report's figures exactly as D11 defines them.
10. **F9:**
    - the database mail sink holds one low-balance email per downward crossing and per day, and none about an `invited` card;
    - debt on a tutor-only ledger emails the tutor but not the student;
    - a card without an account crossing its threshold emails the tutor;
    - recording or confirming a payment sends the student no email;
    - a fine written while the relationship is `ended` sends the student no email;
    - the eleventh email of one kind to a recipient on one day is not sent, and the morning summary still is;
    - the morning summary email holds no student name.
11. **F10:** a contract test proves a note edit emits no lesson frame, its XLSX column is present for the tutor only and the private note is null in student lesson detail and absent from calendar items, lists and frames. The student JSON export has `private_note: null`.
12. **F11:** the tutor's `tables.xlsx` holds the four finance sheets, `data.json` says `"format_version": 2`, and no receipt file is in the archive.
13. **F12:** `frontend/e2e/finance.spec.ts` passes in CI's `e2e` job.
14. **Logging:** a test of F4 and F6 proves that no diagnostic record carries an amount or a note.
15. **FX:** the stage's record lists the commits BX's record sent to `FIN`, and maps every commit on `main` after BX's start commit up to its own start commit to exactly one sub-slice's list (pending owner review).
16. **FC:** FC's readiness report names the CI execution time and run address of the last three passing full gates before it; FX's record names those of the first three passing full gates after it, and shows that for each `feat/` row of this stage `git merge-base --is-ancestor <FC's commit> <the row's commit>` exits 0 (pending owner review).
17. **FT:** the readiness report quotes the command that builds the latest actionlint release with the pinned `go.yaml.in/yaml/v4` version and its exit result; when it builds, a CI log of `.github/workflows/gate.yml` names the actionlint step as passed; each of the four findings of the CI switch's re-review has a case in `tools/check-workflows-test.sh` or a named check that the readiness report cites (pending owner review).
18. **FB1:** a named test, which the task plan names, proves that Save to bank of a block copied from a shared task opens with that task's subject, section and topic chosen (pending owner review).
19. **FB2:** a Playwright test at 1280 × 800 proves that the builder's bank sheet shows at least two whole results without scrolling, and the readiness report's rendered-screen review covers the sheet and the bank page at 800 px and records no open finding of ragged gaps between their selects (pending owner review).
20. **FB3:** a named contract test, which the task plan names, proves that the chat list's last message carries `sender_is_tutor`, and a named component test, which the task plan names, proves that a co-member named like the tutor is not labelled as the tutor (pending owner review).

## 9. Risks

- **The acceptance hand-over is the largest risk.** Money history on a card that any holder of the link may accept is mitigated by D3's carry-over, D2's lesson hand-over and T-53's tests, with T-44's residual stated.
- **Ledger correctness is trusted by tutors.** Append-only entries, single reversals, idempotency keys, the lock order and read-time reports keep it auditable. Unit tests cover the arithmetic; integration tests cover the job and the concurrency.
- **Charging by the clock** debits a lesson the tutor forgot to cancel. The not-held mark and reversals undo it visibly, and Q1 lets the owner choose otherwise.
- **Abuse:** marks, receipts and finance emails are limited by D12 and D15.
- **The check budget.** The new integration tests and one supplementary suite add run time. Each change stays within ADR-0026's CI budget, consolidating rather than dropping coverage.
- **Legal bases** are open until the lawyer's review. The stage records them `[verify]` and builds nothing that a negative answer could not remove.
- **The stage moves the pilot later,** as the owner accepted on 2026-11-23.

## Changelog

- **Revision 14, 2026-12-17** aligns D1 with the F2 decision to keep tutor reminders and room access under ADR-0028.
- **Revision 13, 2026-12-09:** the owner's answers to the task bank stage's slice review ([record](../reviews/bank-slice-review-2026-12-09.md#owner-questions)) add five rows to section 7: FC, the CI consolidation that merges before every `feat/` row of this stage, so F2a, F10 and FB1 to FB3 depend on it, with the CI execution times of the last three full gates before it in its readiness report and of the first three after it, with the ancestry check of the `feat/` rows, in FX's record; FT, the tooling change of the actionlint and CI-switch rows of the slice 10 known limitations; FB1 and FB2, the Save to bank prefill and the builder's bank sheet; and FB3, the chat list's `sender_is_tutor` flag; FB1 to FB3 each start with its specification wording. Section 2 names the new rows and FB2's own reference study, and section 8 gains criteria 16 to 20 and counts 21 rows (pending owner review).
- **Revision 12, 2026-12-07:** the task bank stage (`BANK`) is now inserted before this stage, so the status line, section 2's list, F1a's dependency and criterion 15 name `BANK` and its slice review BX as the predecessor in place of `UI` and RX, and the conditional wording is dropped (pending owner review). This is the stage insertion's follow-up that row BX of the task bank plan depends on.
- **Revision 11, 2026-12-01:** resolves the minor findings of the review of the gate and F2a (Q21):
  - suspension, reclaim and lift rules for the chat member row, and a migration for existing provisional links;
  - Settings kept in the unconfirmed frontend;
  - the route answers, empty lists for shared list routes and `403 email_not_verified` for identifier routes;
  - the homework mints, the visibility copies test, the lesson frames, reactions and the pinned frame in F2a's criterion;
  - the missing specifications, design files and Home copy;
  - who rewrites T-44;
  - the live-lesson effect stated;
  - "student account".
- **Revision 10, 2026-12-01:** the owner's answer to Q21.
  - The gate is defined as "an `unverified` account receives no content of its relationships", with the relationship itself in scope.
  - Every producer is listed, with suspended chat membership.
  - A new F2a implements the gate before F2.
  - The gate's criteria move to F2a, and F2's criterion is corrected; the criteria are renumbered, so earlier records' criterion numbers refer to revision 9's numbering.
  - Lessons that left `scheduled` while the link was `provisional` stay tutor-only, and the plan says so.
- **Revision 9, 2026-12-01:** the owner's simplification of 2026-12-01 (Q19).
  - One provisional gate in scope resolution replaces `planned_at` and the per-lesson narrowing: a `provisional` account reaches nothing of the card until the relationship is `active`.
  - D1, D2, T-53, section 5 and the criteria follow it.
- **Revision 8, 2026-12-01:** resolves the review of revision 7 (Q17):
  - `planned_at` on series and lessons, so a `provisional` account is excluded from the current audience of earlier plans, including later occurrences, everywhere the audience is used;
  - group-lesson fines shown with their amount but no reason;
  - the price stored at handling for re-charges;
  - ledger row locks on every entry write;
  - split exemptions and the horizon extension for cards without an account;
  - scope re-checks on replay;
  - stale wording after Q6c;
  - criteria.
- **Revision 7, 2026-12-01:** resolves the review of revision 6 (Q15):
  - lessons created while the card was `invited` are hidden from a `provisional` account;
  - attendance rows are locked against the charge job, replacing the partial index;
  - tutor-only ledgers chosen by origin;
  - settings rows for every relationship;
  - student schema nulls;
  - per-kind dispatch audience;
  - carry-over refusal, undo and bound;
  - attendance for late joiners;
  - the join-request and merge wording;
  - the broader residual;
  - series splits;
  - the profile lock for tutor writes;
  - the idempotency departure named.

  It also folds in the owner's answers of 2026-12-01 (Q6a to Q6c, Q16) and removes the plan's citations of facts Q16 removed.
- **Revision 6, 2026-11-30:** resolves the ledger model review the owner chose (Q14):
  - every ledger moves at a hand-over, and a successor chain catches ledgers created later;
  - shared ledgers are opened for existing relationships at deployment;
  - attendance rows survive a student purge;
  - student emails and frames are limited to the shared ledger;
  - carry-over source, direction, expected amount and bounds;
  - crossings decided under the finance settings lock;
  - the handled marker;
  - retry or defer on a changed attachment;
  - a mismatched idempotency body answers `409`;
  - the student-deletion and join-request paths;
  - where prices live and how they move;
  - the tutor's reminder for cards without an account;
  - the broader residual;
  - criteria.
- **Revision 5, 2026-11-30:** records the owner's answers of 2026-11-30 under section 4. Q6 awaits a follow-up question informed by a reference study.
- **Revision 4, 2026-11-30:** replaces the period and anchor arithmetic with tutor-only and shared ledgers.
  - The carry-over is a transfer pair, and reversals cover only charges, fines, payments and corrections.
  - Low-balance crossings are separate for the tutor and the student, and entries follow the lesson's ledger after a hand-over.
  - Smaller fixes: the exact lock slot, the tutor's deletion excluded from discard, manual fines, the free override, the UTC day.
  - These resolve the additional reviewer's findings on revision 3.
- **Revision 3, 2026-11-30:** resolves the scoped re-review of revision 2:
  - the tutor's and the student's balances, the anchor rule and the full kind list (D3, D6);
  - the lock order's place, the roster's relationship, zero prices and the job's key space (D7 to D9);
  - Q12 for every discard path;
  - withdrawal's lessons;
  - per-kind caps;
  - the tutor's access to rejected receipts;
  - F7's criteria and wording.
- **Revision 2, 2026-11-30:** resolves the planning reviews of revision 1:
  - ledgers that move by pointer or transfer pair instead of edited entries;
  - D3's carry-over instead of showing history at `active`;
  - the hand-over of future lessons on discard (Q12);
  - withdrawal with a fixed label instead of a refusal (Q13);
  - charging at `ended`, with frozen participants and toggle-safe marks;
  - D9's concurrency and idempotency rules;
  - receipt reference kinds and mint rules;
  - limits and caps;
  - retention and purge;
  - the ADR-0024 amendment;
  - frames;
  - the stage's list;
  - per-change criteria;
  - the branch prefix, the dependencies and the cheaper minors.
- **Revision 1, 2026-11-30:** first draft, against `main` at `903593e3`.
