# Task plan: F1a, the finance stage's contracts (`docs/fin-contracts`)

Status: approved by the owner on 2026-12-01 with the answers under Owner decisions; implemented when the finance stage's turn comes. Written against `main` at `5c32b828` ("Add the redesign rows R12 to R17 from the owner's review of the local demo"). Statements that this change adds to `docs/` and `AGENTS.md` stay pending owner review.

- Plan row: F1a of the [finance stage plan](fin.md#7-changes-in-order) (`knowledge/plans/fin.md:421`, trigger "met: agent configuration, authorization, personal data, uploads", depends on F0, the previous stage closed, and the owner's acceptance of proposal 0007's part 4), its acceptance criterion 2 (`fin.md:442`) and its section 6 (`fin.md:360-415`).
- Line references are at `5c32b828` and are rechecked on the `main` the branch is cut from.

## Sources

- **Finance stage plan** `knowledge/plans/fin.md`, revision 11, approved by the owner on 2026-12-01 (`fin.md:3`): decisions D1 to D19 (section 3), the owner's answers (section 4), conflicts (section 5), the contract list (section 6), the rows (section 7) and the criteria (section 8).
- **Proposals** `docs/proposals/0001-payment-ledger.md` (deferred, absorbed) and `docs/proposals/0007-tutor-crm-scope.md` (part 4, finances).
- **Decision records** ADR-0005, ADR-0008, ADR-0009, ADR-0014, ADR-0019 with its adoptions ADR-0022, ADR-0023 and ADR-0025, and ADR-0024.
- **Format** follows the merged task plan `knowledge/plans/r9-lesson-lobby.md`.

## Problem

The finance stage's decisions exist only in an agent-written plan, and `knowledge/README.md` says plans record how a slice is built and are not decisions. Requirements, decision records, specifications, the threat model, the signed-address list of `AGENTS.md` and ADR-0009, and the legal record still describe a product without money, where an `invited` card holds no lessons and a `provisional` student sees their tutor's one-to-one lessons, chat and homework. Every later row (F2a to F12) needs these contracts to implement against.

## Outcome

One documentation commit that lands section 6 of the finance stage plan: FR-19 and the requirement amendments, three decision records, a new `knowledge/specs/finance.md` with the amendments of eleven specification and design files, T-50, T-51 and the threat amendments, the legal questions marked `[verify]`, the receipt reference kinds in `AGENTS.md` and ADR-0009, `docs/product.md` and the two proposals' statuses. No code, migration, test or rendered page changes.

## Scope

**In F1a:** the files listed under "Files and order of work".

**Not in F1a:** any code, migration, route, frame or page; F1b's reference study; the package layers row for `internal/services/finance`, which F4 adds with the package, because the architecture test parses that table; the finance pages' design entries (decision 7, question Q3); the task-bank stage's contracts; pilot scenario changes (`fin.md` D19).

## Facts the plan relies on (checked at `5c32b828`)

- **Fact 1. Free identifiers.** The last decision record is `docs/decisions/0026-github-hosting-and-ci.md`; the last threat is T-49 (`docs/threat-model.md:97`); the last requirement group is FR-18 (`docs/requirements/functional.md:180`). `git grep` finds `T-50` and `FR-19` only in `knowledge/plans/fin.md`, and no commit on any branch adds `docs/decisions/0027*`.
- **Fact 2. The task-bank stage is not inserted yet.** `AGENTS.md` names no task-bank stage. The unmerged branches `docs/task-bank-proposal-r2` (`b121f233`, adds `docs/proposals/0009-task-bank.md`) and `chore/bank-stage-insertion` (`f74dd9b3`, work in progress) exist. Proposal 0009 adds the reference kinds `bank_task` and `shared_task` to the same signed-address list (`0009-task-bank.md:69`), and the task-bank stage runs before `FIN` (`fin.md:3`), so its contracts change may take ADR-0027 and T-50 and edit the same `AGENTS.md` bullet first.
- **Fact 3. F1a's preconditions are not met today.** It depends on the previous stage closing (the task bank stage, `BANK`, with its slice review BX; reworded 2026-12-07 after the stage insertion merged, pending owner review) and on the owner accepting proposal 0007's part 4 (`fin.md:421`); proposal 0007 is `proposed` (`docs/proposals/0007-tutor-crm-scope.md:3`, `docs/proposals/README.md:31`).
- **Fact 4. Requirements to amend.** FR-2.1 cards (`functional.md:22`), FR-2.5 the card (`:26`), FR-4 schedule (`:42-50`), FR-13.2 emails (`:135`), FR-13.3 preferences (`:146`), FR-14.1 contexts (`:153`), FR-14.2 quota (`:154`), FR-18.2 export contents (`:185`). `docs/product.md:69` lists payments and balances as not in the first release. Proposal 0001 is `deferred` (`0001-payment-ledger.md:3`, `docs/proposals/README.md:25`).
- **Fact 5. Rules the change reverses.** An `invited` relationship answers `409 audience_not_active` (`knowledge/specs/schedule.md:85`); withdrawal and merge move nothing to another card (`knowledge/specs/accounts.md:150`, ADR-0024 item 8 at `0024-legal-documents-and-student-data.md:22`); a provisional link's discard cancels its future lessons with `provisional_removed` (`accounts.md:214`, `schedule.md:30`); an unconfirmed student gets a provisional link's lessons, work and tutor (`knowledge/specs/api.md:319`); an unconfirmed student's bottom bar shows Schedule, Homework and Chats (`knowledge/design/web/navigation.md:37`, also `:110`, `pages.md:61`).
- **Fact 6. Signed addresses.** `AGENTS.md:74` and ADR-0009 item 1 (`0009-owner-approved-exceptions-and-visibility.md:17-26`) list the referencing items of OVC-signed download addresses: a message, from slice 8 a material, template or lesson, from slice 9 an issue's snapshot, answers or a review revision. Receipts are not among them.
- **Fact 7. Threat assets.** The assets list (`threat-model.md:7-15`) has no financial records. T-41 covers agent configuration (`:88`), T-44 the unconfirmed account's reach (`:92`), T-48 the export (`:96`).
- **Fact 8. Upload adoption precedent.** Every new upload context needs its own adoption of ADR-0019's journal; ADR-0022, ADR-0023 and ADR-0025 are the precedents (`0025-export-upload-cleanup-adoption.md:3-8`).
- **Fact 9. The legal record has no single file.** `[verify]` items live in ADR-0024, proposals 0006 and 0007 and `knowledge/analysis/legal-documents-outline-2026-11-23.md`, whose last section lists facts the policy still needs (`:100-114`).
- **Fact 10. The gate is not documentation-only.** `tools/merge-gate.sh` `docs_only_change` (`:995-1012`) accepts only `docs/*.md` and `knowledge/*.md`, excludes `knowledge/architecture/detailed.md`, and refuses any file whose basename a non-Markdown file contains (`read_by_test_or_script`, `:977-989`): `README.md` appears in `.claude/hooks/check_guard_secrets.py:294`, and `navigation.md`, `pages.md` and `states.md` in `knowledge/design/web/prototype/phone.html`. `AGENTS.md` is outside both folders. `knowledge/architecture/detailed.md` is parsed by `backend/internal/conventions/architecture_test.go:17`, so it has its own change-check row (`docs/development.md:183`).

## Decisions

- **D1. Identifiers are allocated at the branch cut** (Q1). If ADR-0027 to ADR-0029, T-50, T-51 and FR-19 are still free on the `main` the branch is cut from, F1a uses them. Otherwise it takes the next free numbers and replaces every reference to the old numbers in `knowledge/plans/fin.md` in the same commit, with a changelog line there.
- **D2. FR-19 "Finances"** (pending owner review), sub-items as `fin.md` section 6 fixes them, one sentence each:
  - FR-19.1 a tutor sets a price per student and per group, may override it per lesson, and each held lesson debits its participants automatically;
  - FR-19.2 a tutor records payments, cancellation fines and corrections, and reverses any of them once;
  - FR-19.3 a tutor sees balances per card and in total and marks attendance; a card without an account keeps its lessons and money, and the balance reaches the student only when the tutor carries it over;
  - FR-19.4 an `active` student sees their own balance and entries with each tutor and may mark a payment with a receipt picture for the tutor to confirm or reject;
  - FR-19.5 a tutor records other income and expenses and sees a monthly report.

  A closing sentence states that no money moves through OVC and links `finance.md`.
- **D3. Requirement amendments**, each marked "(finance stage, pending owner review)": FR-2.1, an `invited` card may hold one-to-one lessons; FR-2.5, the card shows its balance; FR-4.1, a lesson may carry a price override and a tutor-private note; FR-13.2, low balance, payment marked and the morning summary; FR-13.3, their groups; FR-14.1, the `receipt` context; FR-14.2, the per-student receipt allowance; FR-18.2, the finance sheets. `docs/product.md:69` drops payments and balances from the list and a sentence under the product's scope names finances without moving money. Proposal 0001 becomes "superseded by proposal 0007 part 4 and ADR-0028"; proposal 0007's status records part 4 as accepted on the owner's acceptance date; both index rows change.
- **D4. Three decision records**, each "accepted" on the merge date, "decided by the project owner on 2026-12-01 with the finance stage plan, wording pending owner review", with Context, Decision, Alternatives, Consequences and Where it is applied:
  - ADR-0027, cards without an account, their lessons, the provisional gate and the hand-over (`fin.md` D1 to D4); "Amends: ADR-0014 (what a provisional student sees) and ADR-0024 item 8 (merge and discard move future lessons and ledgers)". Its Decision states that it narrows ADR-0014's partial supersession of ADR-0005 (`0014-students-join-through-their-tutor.md:7`): a `provisional` relationship stays in scope, but only an `active` relationship gives a student its content, as ADR-0005 had it. ADR-0014 and ADR-0024 each gain the header line `- Amended by: [ADR-0027](0027-….md), … (pending owner review)`, in the form ADR-0006 and ADR-0008 use (`0008-hosting-and-data-residency.md:6-8`);
  - ADR-0028, the ledger (D5 to D10 and D12): minor units, append-only entries, single reversals, transfers only for a carry-over, idempotency keys, the lock order, charging at `ended`;
  - ADR-0029, the adoption of ADR-0019's journal for `receipt` upload intents with their capacity class (D13), modelled on ADR-0023.
- **D5. `knowledge/specs/finance.md`** sections: Scope and terms; Ledgers and finance settings; Entries and their ledger; Prices and charging; Attendance marks; Cancellation fines; Payments, corrections and reversals; Carry-over and hand-over; Balances and visibility; Payment marks and receipts; Income, expenses and reports; Reminders; Integrity (lock order, idempotency, scope); Limits; Retention and purge; Frames; Export; Observability. It holds each rule once; other specifications link it. The Limits section names every bound of `fin.md` D3, D5, D12, D14 and D16: 1,000,000.00 ₽ per price, fine, payment or correction; 100,000,000.00 ₽ per transfer; 1 to 100,000 ₽ per payment mark; at most 5 pending marks per relationship and 10 marks per student per day; 500 characters for a mark note and a rejection reason; 2,000 characters for a lesson's notes and plan; the bound on correction notes and income or expense categories and notes, which the plan does not fix, F1a sets at 500 characters (pending owner review).
- **D6. Specification amendments**, each statement prefixed "From the finance stage" with the row that implements it, as "from slice 5" statements are today:
  A statement that a later row replaces keeps its old wording only inside a sentence that starts "Before the finance stage" and names that row.
  - `schedule.md`:
    - `invited` leaves the `409 audience_not_active` list (`:85`); an `invited` card's lessons have no audience account and freeze an empty roster;
    - the student lesson rule loses its `provisional` branch, and each copy says so by name: `/calendar`, the lesson view and `current_link`, the lesson emails' audience check, the join rule (the join route answers `403 email_not_verified` before identifier resolution, as `api.md` states) and materials visibility; lessons that left `scheduled` while `provisional` stay tutor-only after activation;
    - student-schema nulls: the price override, the "free" flag, other participants' attendance and, in group lessons, the student's own attendance reason;
    - the private note (null in every student answer and frame); the charge at `ended`; `card_withdrawn`;
    - the discard hand-over replaces `provisional_removed` in the discard rule (`:30`) and in the cause list (`:18`); the note on the email copy's `provisional` branch is removed;
  - `accounts.md`: the provisional gate and what stays in scope (My tutors, "Stop studying", Home with the banner); merge moves future lessons, series and ledgers (`:150` rewritten); join requests; discard hand-over (`:214`); withdrawal; the lock order of D9;
  - `data-model.md`: `ledgers`, `ledger_entries`, finance settings, `lesson_attendance`, payment marks, income and expenses, the lesson note, `suspended_since` widened to the provisional suspension, successors, purge and relabelling;
  - `api.md`:
    - finance routes with idempotency, audience and denial tables;
    - every route the gate changes, with its answer to an `unverified` student: the shared list routes `/calendar`, `/channels`, `/channels/unread` and `GET /home` answer without the relationship's content (empty lists, a `null` channel on My tutors and Home); every identifier route of a lesson, series, material, channel, message, issue, submission, ledger or mark answers `403 email_not_verified` before identifier resolution; `:319` rewritten; Home's `tutor` filter no longer accepts `provisional`;
    - the student-schema nulls listed under `schedule.md`, in every student answer and calendar item;
  - `realtime-and-video.md`:
    - D18's frames, identifiers only, to the `active` student only for their shared ledger and own marks;
    - the final `entity.changed submission` frame that a removal sends goes to no `unverified` account;
    - the student's direct-chat member row is created suspended at linking and lifted in the confirmation transaction under the channel's `FOR UPDATE` lock; a reclaim of a link whose row is suspended keeps the suspension and still sets `provisional_through_seq`; the lift keeps `last_read_seq`, sets `digested_through_seq` to the channel's `last_seq` and leaves `shared_read_seq` frozen until the next report;
    - the single active-member predicate treats a suspended row as no member for chat routes, unread counts, search, the read marker, read ticks, reactions, the pinned frame, downloads, frame recipients, presence, typing and the digest;
  - `homework.md`: `ReadableStudentSubmission` and the write rule drop `provisional`;
  - `notifications.md`:
    - the homework-row predicate of Recent updates drops `provisional`;
    - kinds, groups, one-byte codes, the cap and the daily per-timezone job of D15;
    - each kind's dispatch-time audience check: a student email only while the relationship is `active` and only for a crossing on its shared ledger; no email to an `invited` card; a low-balance email at most once per relationship, recipient and day;
  - `files.md`:
    - the `receipt` context: JPEG, PNG or WebP, at most 5 MB, with the picture metadata filter; 25 MB per student per relationship inside the tutor's quota;
    - the three reference kinds, their mint rules (D9) and their invalidation;
    - the gate's effect on existing mints: no lesson-material, chat-attachment, issue-snapshot, answer or review-revision address is minted for an `unverified` account;
    - the export sheets, receipt files excluded, and the invalidation table's hand-over, carry-over, withdrawal and purge effects;
  - `observability.md`: the charge job's and daily job's count and duration events, entry and mark writes at INFO with kind and identifiers only;
  - `knowledge/architecture/detailed.md`: the module map rows only; the package layers row lands with F4 (Scope);
  - `knowledge/README.md`: a "Prices, ledgers, payments, reports" row pointing at `finance.md` and ADR-0028.
- **D7. Design files** (Q3): F1a changes only the unconfirmed student's navigation, which the gate changes (`navigation.md:37`, `:110`, `pages.md:61`, the matching `states.md` state): Home with the banner, My tutors and Settings, and Home's reworded unconfirmed copy. That restores the unconfirmed navigation's shape from before slice 5, which already existed and was reviewed, so it is no new page, dialog or layout and needs no reference study; F2a implements it and holds its rendered review. The finance pages' entries land with F3, F5, F7 and F8, whose task plans cite F1b's study as `AGENTS.md` requires.
- **D8. Threat model**: the assets list gains "Financial records: prices, entries, payment marks, receipts, income and expenses"; T-50 and T-51 as `fin.md:392-393` words them, with controls and residuals; T-5, T-6, T-7, T-13, T-17, T-18, T-20, T-21, T-23, T-29, T-31, T-34, T-35, T-41 and T-48 amended as `fin.md:394-403` lists; T-44 rewritten "as specified, pending implementation in F2a", keeping every residual the gate removes (an unconfirmed account sending its tutor links, the tutor's messages and files reaching it, the frontend opening those pages, `sent_before_reclaim` for new data) marked "until F2a", so the threat model never claims a control the code lacks; T-14 amended for the new untrusted texts rendered to another party: mark notes, rejection reasons, correction notes visible to the student, income and expense categories, and lessons' notes and plans; the status line records the change.
- **D9. Signed addresses.** `AGENTS.md:74` and ADR-0009 item 1 gain: "from the finance stage a payment mark, a ledger entry or a finance record (reference kinds `payment_mark`, `ledger_entry`, `finance_record`); the tutor mints within their own ledgers and records; a student only while the relationship is `active`, and only for their own mark that is not rejected or for a receipt on a payment of their shared ledger; nobody once the reference, mark or item is removed" (pending owner review), keeping the 10-minute bound and the binding to attachment, kind, item and disposition. The `AGENTS.md` diff touches only the "Credentials in URLs" bullet. If the task-bank contracts reword the same bullet first, F1a merges both sets of kinds and shows the owner the merged bullet before its merge.
- **D10. Legal record** (Q4): ADR-0027's and ADR-0028's Consequences each list their `[verify]` questions from `fin.md:404-411`, without the birthday item, which `fin.md` Q7 A struck, and the legal outline's last section gains one bullet per question linking the record, so the lawyer's review finds them in one place.

## Components, contracts and documents

Requirements, product overview, two proposals and their index, three decision records and their index, ADR-0009, ADR-0014, ADR-0024, `AGENTS.md`, the threat model, one new and nine amended specifications, the architecture map, the knowledge index, three design files and the legal outline. No component's behaviour changes until its row merges.

## Verification tier and security trigger

**Standard tier; security trigger met**: agent configuration (`AGENTS.md`, ADR-0009, T-41), authorization and relationship scope, personal data and retention, uploads and downloads, and the threat model itself. This plan gets a security-profile reviewer before approval (`AGENTS.md:46`). Before readiness: one fresh standard reviewer and one fresh security-profile reviewer over the complete diff, each given `fin.md` as the approved source to check fidelity against.

## Threat mapping

- **T-41** affected: D9 changes `AGENTS.md` and ADR-0009; criterion 6.
- **T-44, T-51** affected: the gate and hand-over contracts, every producer named (D6); criteria 5, 8, 13, 14.
- **T-50** new; criteria 5, 15.
- **T-14** affected: new untrusted texts rendered to the other party (D8); criterion 5.
- **T-5, T-6, T-7, T-13, T-17, T-18, T-20, T-21, T-23, T-29, T-31, T-34, T-35, T-48** amended in text only; criteria 5, 13, 14.
- **ADR-0014, ADR-0024** amended by ADR-0027 (D4); criterion 3.

## Observability

No code, so no event changes in F1a. The contracts it writes (D6, `observability.md`) bind F4, F6 and F9.

## Acceptance criteria

Numbers follow D1; if D1 shifts them, each criterion uses the allocated numbers.

1. `grep -c "FR-19\.[1-5]" docs/requirements/functional.md` prints at least 5, and `grep -n "FR-19" docs/requirements/functional.md` shows "pending owner review" on the heading's line or the line under it.
2. `grep -c "finance stage, pending owner review" docs/requirements/functional.md` prints at least 8 (FR-2.1, FR-2.5, FR-4.1, FR-13.2, FR-13.3, FR-14.1, FR-14.2, FR-18.2).
3. `ls docs/decisions/0027-*.md docs/decisions/0028-*.md docs/decisions/0029-*.md` lists three files; `grep -l "pending owner review" docs/decisions/002[789]-*.md` lists all three; `grep -c "^- Amends:" docs/decisions/0027-*.md` prints 1 and that line names ADR-0014 and ADR-0024; `docs/decisions/README.md` has a row for each; `grep -c "^- Amended by: \[ADR-0027\]" docs/decisions/0014-students-join-through-their-tutor.md docs/decisions/0024-legal-documents-and-student-data.md` prints 1 for each file, and each such line contains "pending owner review"; `grep -n "ADR-0005" docs/decisions/0027-*.md` shows the sentence that narrows ADR-0014's partial supersession.
4. `test -f knowledge/specs/finance.md` succeeds and `grep -c "^## " knowledge/specs/finance.md` prints at least 18 (D5).
5. `grep -c "^| T-50 \|^| T-51 " docs/threat-model.md` prints 2; `grep -n "Financial records" docs/threat-model.md` shows the assets line; `grep -n "^| T-44 " docs/threat-model.md` contains "pending implementation" and "until F2a"; `grep -n "^| T-14 " docs/threat-model.md` contains "mark notes" and "rejection reasons".
6. `grep -c "payment_mark" AGENTS.md`, `grep -c "ledger_entry" AGENTS.md` and `grep -c "finance_record" AGENTS.md` each print at least 1, and the same three greps on `docs/decisions/0009-owner-approved-exceptions-and-visibility.md` each print at least 1; `grep -c "a student only while the relationship is \`active\`, and only for their own mark" AGENTS.md docs/decisions/0009-owner-approved-exceptions-and-visibility.md` prints 1 for each file; `git diff -U0 main -- AGENTS.md` shows hunks only inside the "Credentials in URLs" bullet (one changed line, `AGENTS.md:74` or its current number).
7. In `knowledge/specs/schedule.md`, `grep -n "audience_not_active"` shows no line listing `invited` among the refused relationships outside a sentence starting "Before the finance stage"; every line `grep -n "provisional_removed" knowledge/specs/accounts.md knowledge/specs/schedule.md` prints also contains "Before the finance stage", the discard rule (`schedule.md:30` at `5c32b828`) among them.
8. `grep -c "finance.md" knowledge/specs/{schedule,accounts,data-model,api,realtime-and-video,homework,notifications,files,observability}.md` prints at least 1 per file.
9. `grep -n "Payments and lesson balances" docs/product.md` prints nothing; `grep -n "^- Status:" docs/proposals/0001-payment-ledger.md` contains "superseded".
10. `grep -c "\[verify\]" docs/decisions/0027-*.md docs/decisions/0028-*.md` prints at least 6 in total, and `knowledge/analysis/legal-documents-outline-2026-11-23.md` links both records.
11. `git diff --name-only main` lists only the files under "Files and order of work", `docs/decisions/0014-students-join-through-their-tutor.md` and `docs/decisions/0024-legal-documents-and-student-data.md` among them; no file under `backend/`, `frontend/`, `.claude/` or `.github/`.
12. The change checks below pass in a `change` dispatch, and the merge gate passes.
13. Gate producers, one grep each: `knowledge/specs/schedule.md` names "lesson emails", "join" and "materials" in the finance-stage sentence on the student lesson rule; `knowledge/specs/realtime-and-video.md` contains `provisional_through_seq`, `digested_through_seq`, `shared_read_seq` and the phrase "no `unverified` account" for the removal's submission frame; `knowledge/specs/notifications.md` contains "at most once per relationship, recipient and day" and a homework-row sentence without `provisional`; `knowledge/specs/files.md` contains "5 MB", "WebP", "25 MB" and the sentence on mints for an `unverified` account; `knowledge/specs/homework.md` contains `ReadableStudentSubmission` in a finance-stage sentence.
14. `knowledge/specs/api.md` contains `403 email_not_verified` and "`null` channel" in the gate's finance-stage sentences, and names `/calendar`, `/channels`, `/channels/unread` and `GET /home` there; `grep -c "null in every student answer" knowledge/specs/api.md knowledge/specs/schedule.md` prints at least 1 for each file, on the sentence that names the price override, the "free" flag and other participants' attendance.
15. `grep -c "1,000,000.00\|100,000,000.00\|100,000 ₽\|5 pending\|10 marks\|500 characters\|2,000 characters" knowledge/specs/finance.md` prints at least 7, all under its Limits section.

## Files and order of work

1. `docs/decisions/0027-*.md`, `0028-*.md`, `0029-*.md`, `docs/decisions/README.md`, and the "Amended by" lines of `docs/decisions/0014-students-join-through-their-tutor.md` and `docs/decisions/0024-legal-documents-and-student-data.md` (D1, D4, D10).
2. `knowledge/specs/finance.md` (D5).
3. `knowledge/specs/schedule.md`, `accounts.md`, `data-model.md`, `api.md`, `realtime-and-video.md`, `homework.md`, `notifications.md`, `files.md`, `observability.md`, `knowledge/architecture/detailed.md`, `knowledge/README.md` (D6).
4. `knowledge/design/web/navigation.md`, `pages.md`, `states.md` (D7).
5. `docs/threat-model.md` (D8).
6. `AGENTS.md`, `docs/decisions/0009-owner-approved-exceptions-and-visibility.md` (D9).
7. `docs/requirements/functional.md`, `docs/product.md`, `docs/proposals/0001-payment-ledger.md`, `docs/proposals/0007-tutor-crm-scope.md`, `docs/proposals/README.md` (D2, D3).
8. `knowledge/analysis/legal-documents-outline-2026-11-23.md` (D10); `knowledge/plans/fin.md` only if D1 renumbers.

Decision records come first so specifications cite them; the threat model follows the specifications whose controls it names.

## Change checks

From `docs/development.md:179-183`: Gitleaks over staged changes and `tools/docs/check-docs.sh` (every Markdown file), and, because `knowledge/architecture/detailed.md` changes, the `internal/conventions` tests. The `change` dispatch runs the CI jobs `backend-checks` (Gitleaks), `frontend-checks` (the documentation checks) and all three `backend-tests` shards (`internal/conventions`). The merge gate is a `full` run, not a documentation run (fact 10). Markdown is edited by hand; no formatter runs on it.

## Rendered-screen review

Not applicable: no rendered page changes. The design files change in text only, and the prototype `phone.html` is untouched. F2a's readiness report holds the rendered review of the unconfirmed navigation.

## Known limitations

None expected. Between F1a and F2a, F2 and F4, the specifications describe behaviour the code does not have; each such statement carries its "from the finance stage" row, which is the repository's existing convention, not a limitation.

## Risks

- **Identifier and text collisions with the task-bank contracts** (fact 2): both edit `AGENTS.md:74`, ADR-0009 item 1 and the threat model. D1 and a rebuild on `main`'s tip resolve them; the reviewer checks that neither change's kinds are lost, and the owner sees the merged bullet again before the merge (D9).
- **A missed gate producer** would leave content reaching an `unverified` account after F2a. D6 names each producer under its own specification and criteria 13 and 14 check them; F2a's tests per surface (`fin.md` criterion 4) are the second line.
- **Fidelity drift from `fin.md`**: a large diff can restate a decision differently. Both reviewers check each statement against the cited `fin.md` decision.
- **Over-specifying ahead of code**: `api.md` route tables may need changes when F4 is planned; F4's task plan amends them under the "documents and code change together" rule.
- **Review cost**: the diff spans about 30 files; the order of work keeps related files adjacent for the reviewers.

## Owner questions

- **Q1. How are decision, threat and requirement numbers allocated if the task-bank contracts merge first?** **A (recommended):** the next free numbers at F1a's branch cut, replacing the references in `fin.md` in the same commit (D1). B: reserve ADR-0027 to ADR-0029, T-50, T-51 and FR-19 for the finance stage now, and the task-bank contracts take later numbers. C: take the next free numbers and leave `fin.md`'s references as they are, with a note.
- **Q2. When does the signed-address amendment of `AGENTS.md` and ADR-0009 land?** **A (recommended):** in F1a, as `fin.md` section 6 and criterion 2 state, worded "from the finance stage" (D9). B: in F6, with the code that mints the addresses; F1a's criterion 2 changes accordingly.
- **Q3. Which design files does F1a change?** **A (recommended):** only the unconfirmed student's navigation that the gate changes, restoring its shape from before slice 5, so no reference study is needed; the finance pages' design entries land with F3, F5, F7 and F8 after F1b's reference study (D7), which narrows `fin.md` section 6's last specification bullet. B: no design file; F2a writes the unconfirmed navigation's design text with its code, and the finance pages' entries land as in A. C: F1a waits for F1b and writes every finance page's design entry as well.
- **Q4. Where is the legal record kept?** **A (recommended):** in ADR-0027's and ADR-0028's Consequences, each item `[verify]`, with one linking bullet per item in the legal outline's last section (D10). B: a new `knowledge/analysis/legal-finance-<date>.md` cited from both records. C: only in the legal outline.
- **Q5. When may F1a merge?** **A (recommended):** as `fin.md:421` orders, after the previous stage closes and the owner accepts proposal 0007's part 4; this plan may be approved before then. B: as soon as this plan is approved, its commit joining the list of the earliest sub-slice whose slice review has not started.
- **Q6. What bound do the texts that the finance stage plan leaves open get (correction notes, income and expense categories and notes)?** **A (recommended):** 500 characters each, the bound of mark notes and rejection reasons (D5). B: 2,000 characters, the bound of a lesson's notes and plan. C: leave them to F4's and F8's task plans.

## Owner decisions

The owner answered every question A and approved this plan on 2026-12-01:

- **Q1:** the next free numbers at F1a's branch cut, replacing the references in `fin.md` in the same commit.
- **Q2:** the signed receipt address wording of `AGENTS.md` and ADR-0009 lands in F1a, worded "from the finance stage".
- **Q3:** F1a changes only the unconfirmed student's navigation, restoring its shape from before slice 5.
- **Q4:** the `[verify]` legal items go in ADR-0027's and ADR-0028's Consequences, linked from the legal outline.
- **Q5:** F1a merges as `fin.md` orders, after the previous stage closes and part 4 of proposal 0007 is accepted; the plan is approved now.
- **Q6:** correction notes and income and expense categories and notes are bounded at 500 characters.

A later decision affects criterion 7. The owner's answer Q2 A to [F2's task plan](fin-f2-cards-without-account-lessons.md#owner-decisions), given on 2026-12-01, keeps `provisional_removed` current for the tutor's own deletion. So at F1a's branch cut, criterion 7 exempts the lines that state that cause for that path: `accounts.md:344`, the cause list in `schedule.md:18`, and `data-model.md:252` at `5c32b828`. F1a's wording keeps those lines current.
