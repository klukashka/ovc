# The task bank stage of slice 10

Status: revision 2 (2026-12-03), draft for the owner, revised after its standard and security-profile planning reviews, written against `main` at `d5660ebc` ("Give each signed-in page a width type so lists, tables and the schedule fill wide screens while forms keep the reading width"). It plans the task bank stage (`BANK`) that D63 of the [slice 10 plan](slice-10.md) names and that the [stage insertion plan](bank-stage-insertion.md) placed between the interface rework stage (`UI`) and the finance stage (`FIN`). Its scope is [proposal 0009](../../docs/proposals/0009-task-bank.md), decided in principle by the owner on 2026-12-01, and the ambient pet, whose own [task plan](pet.md) the owner approved on 2026-12-01 and placed in this stage; that plan and its [reference study](../research/ui-reference-mascot-2026-12-01.md) merge with this plan. The stage's implementation starts only after the interface rework stage closes with its supplementary slice review, row RX of the [interface rework plan](ui-rework.md). This plan is change B0 of the proposal's plan; the proposal named it `knowledge/plans/task-bank.md`.

## 1. Problem, outcome and scope

**Problem.** A tutor builds every assignment by hand in the builder. The library offers folders and a title search only ([library](../specs/homework.md#library)), so a tutor who teaches one subject to many students retypes or copies tasks between templates and cannot find a task by topic. FR-6 covers none of this. Proposal 0009 records the owner's answer of 2026-12-01: a shared bank the operator fills and every tutor reads, an own bank per tutor, a basket that builds a variant, and an entry from the builder.

**Outcome.** When the stage closes:

- a tutor with a confirmed email opens the shared bank and their own bank, filters by subject, exam, section, topic, part, line and block type, searches the text, checks an answer, opens a solution, copies a task into their own bank, collects tasks in a basket and builds a template from it or from a draw;
- the builder's add-block bar offers «Из банка заданий» (From the task bank), and a block can be saved to the own bank;
- the operator imports, publishes, takes down and restores shared tasks through `ovc-admin`, every step audited;
- a legal takedown reaches every copy OVC made, through source links that clients cannot drop or forge;
- students meet bank tasks only as issued work, and ADR-0009's visibility and score rules are unchanged;
- the pet walks in its lane as its approved plan describes.

**Scope.** Proposal 0009 sections 1 to 10, as its Decision section records them, and the [pet task plan](pet.md). Not in scope:

- tutor contributions to the shared bank (proposal section 11), a later stage;
- new block types for answer types the import skips (sequence, matching, placing terms), each its own specification change later;
- a math renderer (the import passes no HTML, MathML or SVG);
- filling the shared bank with any third party's tasks, which is an operator action after the content question (Q1) is settled and is not a code change.

**Lawyer's gate.** Proposal 0009 says the bank ships only after the lawyer answers its questions. The stage builds and merges the code, but the shared bank, whatever it holds, and the user agreement's bank section are not deployed, and no third party's task is imported, before the lawyer's answer, as the proposal says the bank ships only after that answer; B1 records the notice target times as proposed values marked `[verify]`, and a later amendment of the decision record fixes them after that answer.

## 2. Verification tier and security trigger

- **This plan meets the security trigger.** It plans:
  - a new reader audience for answer keys (every tutor with a confirmed email reads every shared task's keys; ADR-0009 item 6 for students unchanged);
  - authorization and scope of new routes: tutor-only bank routes, own-bank scope (T-5), refusals for students and unconfirmed tutors;
  - two new download reference kinds, `bank_task` and `shared_task`, which amend ADR-0009 item 1 and the `AGENTS.md` bullet on credentials in URLs (agent configuration, T-41);
  - imported untrusted text and pictures, rendering (T-13, T-14), and a new upload context without an uploading user;
  - operator tooling in `ovc-admin`: import, publication, takedown, tombstones, restore, possibly storage access (T-22);
  - search over untrusted queries with bounds (T-18, T-20), keys in responses (`no-store`), exports and purge (T-34, T-48);
  - the legal notice channel and takedown, which touch the user agreement (ADR-0024).

  So it gets one fresh standard reviewer and one fresh security-profile reviewer before the owner approves it ([ovc-verify](../../.claude/skills/ovc-verify/SKILL.md)).
- **Each change** runs at the standard tier with its change checks and one fresh standard reviewer, plus a security-profile reviewer where section 7's trigger column says "met".
  - Each row gets its own task plan, approved by the owner before its code.
  - Every interface row starts from a static preview the owner approves before any code, and cites the reference study of row B1b, as `AGENTS.md` requires for new pages and dialogs.
  - Every change that alters a rendered page gets a rendered-screen review.
- **The stage's list.** Under `AGENTS.md` and D63 it holds:
  - the first `UI` slice review's record (row R), RX's record and the follow-ups of both reviews that merge after those reviews started;
  - the commits RX's record sends to `BANK`: every commit in no list that merged after the first `UI` review started and before RX's start commit, among them the rewording of ADR-0018's sentence on the gate speed-up, which the interface rework plan makes a precondition of RX and the insertion plan tracks as a `BANK` row;
  - every commit on `main` after RX's start commit and before BX's start commit that is in no other list;
  - this plan's commit (B0, with the pet plan, its study and the legal record) and rows B1, B1b, B2, B3a, B3b, B3c, B4, B5a, B5b, B6, P1 and BF.

  Row B7 is an operator action, not a commit. Any record of it is committed as a change of its own and joins the earliest sub-slice whose slice review has not started: `BANK` before BX starts, `FIN` after.

  The stage's slice review, row BX, writes the closing record. It lists the commits RX's record sent to `BANK` and maps every commit on `main` after RX's start commit up to its own start commit to exactly one sub-slice's list. BX's record and the follow-ups of its review go to the finance stage's list. The stage's known limitations go under `BANK` in `knowledge/reviews/slice-10-known-limitations.md`.

## 3. Decisions the plan takes from the proposal

The proposal's sections are the stage's design; this plan does not restate them. It fixes only what the rows need to agree on:

- **D1. Readers and refusals.** Bank routes are tutor-only: `401 unauthenticated` without a valid token, `404 not_found` for a student as for an unknown route, `403 email_not_verified` for an unconfirmed tutor (proposal section 1). Own-bank identifiers resolve within the caller's library, shared ones within listed tasks; anything else answers `404` with the body of a random identifier (T-5). The same audience holds on the general attachment route: minting a `shared_task` address answers `404` with the random-identifier body for a student, an unconfirmed tutor or anyone else outside the bank's readers, and a `bank_task` address for anyone but the owning tutor, although a student holds a shared picture's attachment identifier from snapshot addresses; the refusal's "caller can see some item that holds a live reference" step never counts shared tasks for those callers, and B1's amendment of ADR-0009 item 1 states this audience.
- **D2. Keys.** The listing carries no keys; Solution returns one task's keys on request; Check scores server-side and stores nothing; both are rate-limited and Check takes a task identifier, never a client-supplied key, and stores and logs no answer; every response carrying keys or minted download addresses, the shared listing and search results included, sends `Cache-Control: no-store` (proposal sections 1 and 4, [files](../specs/files.md)). The owner's accepted residual (a student with a tutor account looks keys up) becomes a new threat entry's residual in B1.
- **D3. Source links.** Server-held, kept through every copy path and edit, never sent to a student; a save cannot drop the link of a kept block or add a link to a shared task the item does not already link (proposal section 3). The B4 table test over every copy path is the guard.
- **D4. Operator files.** Imported pictures have neither an uploading user nor a quota owner, get generated names `image-<n>.<ext>` everywhere, and are bound to a tutor's item only by a server-side copy (proposal section 8). B2 defines their context, cleanup and the bank's storage bound.
- **D5. Search.** One bank per request, query in the body, `websearch_to_tsquery` or `plainto_tsquery` only, 1 to 200 code points, keyset pagination without ranking, a statement timeout, a per-instance concurrency limit and a per-user rate limit (proposal section 5). Numbers are fixed in B2.
- **D6. Takedown.** Ordinary takedown removes the task from the bank; legal takedown also removes linked copies from own banks, templates and baskets, leaves a notice, tombstones the source key, keeps issued snapshots and withdraws affected exports (proposal section 7). No copy escapes a concurrent legal takedown: every write that creates or keeps a block with a source link (a copy to the own bank, a variant build, a builder pick, a template or task duplicate, "Save to bank", and every template or task save or autosave that keeps a linked block under the same-item rule) locks each linked shared task `FOR SHARE`, in identifier order and before the item's own row, and checks it is not legally taken down, a missing shared-task row counting as taken down; the takedown locks the task `FOR UPDATE` before it sweeps; a save that resends a block identifier the sweep replaced with the notice is refused, and the sweep also clears the kept links of removed block identifiers that name the task, so a block re-added under such an identifier gets no link back; and a variant build re-checks at build time that every basket entry is still listed or owned. B2 fixes this lock order. The notice left in a removed copy's place is fixed constant text with no rights-holder or notice content; notices and complainants' data stay outside OVC's database.
- **D6a. Write amplification and identifiers.** Copy, "Save to bank", basket writes, variant builds and builder picks have per-user rate limits, because a small request can create up to 1 MiB of blocks (T-20); bank search has its own concurrency pool, so it cannot starve chat search; fresh block and option identifiers on copies come from the existing secure random source (T-9), and only the variant draw uses the injected random source. B2 fixes the numbers.
- **D6b. The operator's import file is untrusted input.** Picture references resolve only inside the import bundle: no `..`, no absolute path and no symbolic link leading outside it, and no filesystem path is built from the file's text otherwise. The bundle, its task count, its pictures' count, size and megapixels are bounded, and the source key, taxonomy path and source name have fixed formats. Under Q2 A the worker repeats the allowlist, content detection and metadata filter on the staged bytes, so a forged staging row gains nothing. Audit records hold task identifiers, source keys, counts and the operator's identity, never task text, tutors' emails or a notice's content.
- **D7. The pet.** As its approved plan: a lane above the page heading at desktop widths, a 24 px pet in the phone header at 360 px, one animal chosen in Settings (cat by default), on by default, `aria-hidden`, no focus, no clicks, reduced motion sits still, never in the lesson room, lobby, public pages, homework answering page or test-taking view. Two account columns (`pet_enabled`, `pet_kind`) through the existing `PATCH /users/me`.
- **D8. Numbering.** The new decision records and threat entries take the next free numbers when B1 is branched (at `d5660ebc`, ADR-0027 and T-50). The finance stage's plans name ADR-0027 to ADR-0029 and T-50 and T-51 for their own records; since `BANK` runs first, those plans renumber in a change of their own (section 5).

## 4. Owner questions

- **Q1. Where do the shared bank's tasks come from?** This revisits the owner's decision of 2026-12-01 recorded in proposal 0009 (the institute's open bank, imported only after a lawyer's opinion), in the light of the legal record below; any answer changes the proposal's Decision section in B1 (`docs/`, pending owner review). It decides what B4's import is used for at launch, not its code.
  - **A (recommended):** the operator's own tasks, written by the operator or by authors under written contracts that transfer or license the rights, from the shared bank's first deployment after the lawyer's answer; and, in parallel, a written request to the state testing institute for a licence to reproduce its open bank, its pictures and answers in OVC. The institute's tasks are imported only under that licence. The [legal record](../research/task-bank-sources-legal-2026-12-01.md) finds no public licence on the institute's sites and a high risk in a bulk import without permission, with the database maker's right as the main risk.
  - **B:** the operator's own tasks only; no request to the institute.
  - **C (not recommended):** import the institute's tasks with a source label after a favourable lawyer's opinion but without a licence, as the decision of 2026-12-01 allows. The legal record finds the database maker's right the main risk, which a label does not answer.

  Links to the institute's site instead of copies, the record's lowest-risk path, would need a link field and outbound-link rendering, so it is not offered here; it would be a change of its own.
- **Q2. How do imported pictures reach storage?**
  - **A (recommended):** `ovc-admin` stages the import, pictures included, in a bounded database staging table; the worker validates the staged bytes again, writes them to storage and cleans the staging up. `ovc-admin` keeps no storage credentials, so T-22 does not widen. (A staging area on the operator's disk would not reach a worker on another machine.)
  - **B:** `ovc-admin` writes pictures to storage itself, with storage credentials on the operator's machine; simpler, but a compromised operator machine then reaches storage, and `ovc-admin`'s reach to the storage adapter needs a change of the package-layer table and its architecture test.
- **Q3. How are the search bounds and the takedown race proven?** Deterministic proof of a statement timeout, a concurrency limit and the race of criterion 5 needs a statement that waits, and `AGENTS.md` and ADR-0009 permit a waiting statement only through item 12's cancellation and item 14's table lock.
  - **A (recommended):** extend ADR-0009 item 14 (the table lock a chat search test may hold) to the bank search integration tests, in B1, naming the bank's table or tables and one test file, with its own test database and the rest of item 14's wording unchanged (never through application code, migrations or the test control surface), the `AGENTS.md` Testing bullet that names `chat_search_test.go` and `LOCK TABLE messages` amended the same way, and a conventions test that confines the lock to that file (T-41); and item 12 and its `AGENTS.md` sentence amended so that the bank's race tests, in named test files, may hold a row lock on a shared task or on the copied item's row through their own connection to make a copy or a takedown wait, without a cancellation, with a conventions test that confines that lock to those files (T-41).
  - **B:** no exception; the bounds are tested only by unit tests of the limiter and a configuration test of the timeout, and the race only by a review of the lock order. That drops the proposal's requirement that the bounds be proven deterministically, and criterion 5's race tests.
- **Q4. Does the stage close with an empty shared bank?**
  - **A (recommended):** yes. The code, the operator tooling and the own banks ship and the stage closes; the shared bank holds the operator's own tasks or is empty until content is ready. Importing content is row B7, an operator action, not a commit.
  - **B:** no. The stage closes only once the shared bank holds a first set of tasks.
- **Q5. When does the pet run?**
  - **A (recommended):** as row P1, in parallel with B1 to B3, since it shares no code or contract with the bank.
  - **B:** after the bank rows, just before the slice review.
- **Q6. How is the banks backend split?**
  - **A (recommended):** three changes (B3a own bank and taxonomy, B3b shared bank reading, B3c copies, links, basket and variants), each reviewable on its own.
  - **B:** one change, as the proposal's B3.

## 5. Conflicts and silences

- **Decision record and threat numbers** (D8): `fin.md`, `fin-f1a-contracts.md`, `fin-f2a-unverified-gate.md`, `fin-f2-cards-without-account-lessons.md`, `fin-f4-ledger-core.md`, `fin-f5-ledger-tutor-ui.md`, `fin-f6-ledger-student-view.md`, `fin-f7-ledger-student-ui.md`, `fin-f8-finance-reports.md` and `fin-f10-lesson-private-notes.md` name ADR-0027 to ADR-0029 and T-50, T-51. `BANK` runs before `FIN`, so B1 takes the next free numbers and row BF renumbers the finance plans.
- **ADR-0009 item 1 and the `AGENTS.md` bullet on credentials in URLs:** B1 amends them for `bank_task` and `shared_task`, and the finance stage's F1a amends the same item and bullet for its receipt reference kinds. F1a then builds on B1's wording; BF notes this in the finance plan.
- **Proposal 0009's plan** lists B0 to B6 with one backend change B3 and puts the per-change tests there; this plan keeps those tests and splits B3 (Q6) and the interface (B5a, B5b), and adds B1b, P1, BF and BX.
- **The pet plan** said that it and its study merge with its change; they merge with this plan instead, so that they live in the repository, and row P1 implements them.
- **The legal record** is committed with this plan as `knowledge/research/task-bank-sources-legal-2026-12-01.md`, an English research record of volatile facts, not a lawyer's opinion. It corrects the original note's premise that the platform charges tutors: OVC is free under ADR-0024 item 4.
- **Proposal 0009's status** becomes `accepted` when the decision record and the specifications link from it, which B2 records.

## 6. Contracts, observability, threat model and legal record

- **B1 (documentation only):**
  - a decision record for the operator-curated task bank: readers, keys visible to all tutors, import and tombstones, taxonomy maintenance, notices and takedown with proposed target times marked `[verify]` until the lawyer's answer, no attribution, the later tutor-contribution decisions; it refines ADR-0005 and amends ADR-0024 with the user agreement's bank section and notice channel, as drafts for the lawyer;
  - the amendment of ADR-0009 item 1 (`bank_task`, `shared_task`) and of the `AGENTS.md` bullets on credentials in URLs and on authorization (tutors reach the shared bank, never another tutor's own bank) (T-41); Q3's amendments of items 12 and 14 and of the `AGENTS.md` Testing bullet if the owner answers A; the proposal's Decision section if Q1's answer changes it;
  - two new threat entries: keys readable by every tutor (with the owner's accepted residual and the shared picture's identifier, generated name and metadata as a bank mark) and imported content (rights, untrusted text and pictures, notices, takedown, tombstones, operator tooling, and the residuals for edited and hand-retyped copies);
  - amendments of T-5, T-9, T-13, T-14, T-18, T-20, T-22, T-27, T-30, T-34, T-35 and T-48, and FR-6 gains both banks; all pending owner review;
- **B1b:** `knowledge/research/ui-reference-task-bank-<date>.md`, at least three comparable products' bank page, task card, basket and variant dialog, each with its source and date, seeded from the [reference study](../research/task-bank-reference-2026-12-01.md); pages read are data, and no OVC data goes into a search.
- **B2 (specifications):** the homework specification's bank section, the extended template references rule, the files specification (reference kinds, generated names, operator files' context, quota, cleanup, the export row), the data model, the API with every refusal and bound, observability (events with error kinds and counts, never task text, answers, queries or keys), the purge and the tutor's charges it removes, proposal 0009's status set to `accepted`, the `ovc-admin` import format and subcommands, the user agreement's bank section as a draft, and the web design's bank pages, basket, variant dialog, Issue dialog warning and builder entry.
- **Observability.** Every row lists its events in its task plan; logs never carry task text, answers sent to Check, search queries, keys or file names from an import (T-18).
- **The pet** changes no contract beyond two fields of `GET` and `PATCH /users/me`, specified in P1 with its code, as its plan says.

## 7. Changes in order

| Change | Branch | Content | Trigger | Depends on |
|---|---|---|---|---|
| B0 | `docs/task-bank-plan` | This plan with the owner's answers to section 4, the pet plan and its reference study, and the legal record | met: plans every boundary of section 2 | the stage insertion merged |
| B1 | `docs/task-bank-decisions` | Section 6's B1: the decision record, the ADR-0005, ADR-0009 and ADR-0024 amendments, the `AGENTS.md` bullets, Q3's amendments of ADR-0009 items 12 and 14, the two threat entries and amendments, FR-6 | met: agent configuration, authorization, keys' audience, files (T-41) | B0; `UI` closed with RX |
| B1b | `docs/task-bank-reference-study` | The interface reference study | not met | B0; `UI` closed with RX |
| B2 | `docs/task-bank-specs` | Section 6's B2 | met: authorization, uploads, operator tooling, search bounds | B1, B1b |
| B3a | `feat/bank-own-tasks` | The task item kind with folders, caps and validation; the taxonomy tables and read API; `bank_task` references and downloads; export entries and purge batches for own tasks | met: scope (T-5), downloads and minting audience (T-27, T-35), purge and export (T-34, T-48) | B2 |
| B3b | `feat/bank-shared-reading` | Shared tasks' storage and listing (listed only), search with its bounds, Check and Solution with rate limits and `no-store`, `shared_task` downloads re-checked when served | met: keys' audience, search (T-18, T-20), downloads (T-27, T-35), and the conventions test confining the table lock (T-41) under Q3 A | B3a |
| B3c | `feat/bank-copies-and-basket` | Copying with source links on every server-side path, the same-item rule for saves, the basket, variant building with draws and the template limits (`422`), the Issue warning's key and fingerprint | met: link forging and scope, operator file binding, the copy and takedown lock order, write amplification (T-5, T-20) | B3b |
| B4 | `feat/bank-operator-tooling` | `ovc-admin` import with validation, staging (Q2), publication, the taxonomy and exam structure commands, ordinary and legal takedown, tombstones and restore, audit and escaped output | met: operator tooling (T-22), untrusted content and the import bundle's paths and bounds (T-13, T-14), audit records (T-18) | B3c |
| B5a | `feat/bank-pages` | The shared and own bank pages, cards, Check and Solution, copying into the own bank, the own bank's editor | met: rendering of imported text (T-14, T-37) | B3c, B4 (the e2e suites seed shared tasks through the `ovc-admin` import, not through a new test control route), B1b, its preview approved |
| B5b | `feat/bank-basket-ui` | The basket, the variant dialog, the Issue dialog's warning | met: rendering (T-14, T-37), keys shown to tutors only | B3c, B5a, its preview approved |
| B6 | `feat/builder-bank-entry` | «Из банка заданий» in the builder's add-block bar, "Save to bank", the per-block Duplicate sending its link | met: client-sent links under the same-item rule; adds the per-block Duplicate to the copy-path table test | B3c, B5a, its preview approved |
| P1 | `feat/interface-pet` | The pet as its approved plan | not met, re-checked against the final diff as its plan says | `UI` closed with RX |
| BF | `docs/fin-list-rule` | The finance plan's section 2 rewording tracked as a `BANK` row, the finance plans' renumbering and the ADR-0009 item 1 note of section 5 | met: the list rule sets slice-review scope (T-41) | B1; before BX starts |
| B7 | none | The first shared content as Q1 decides: an operator action, not a commit | not applicable | B4 merged; Q1 settled; the lawyer's answer |
| BX | `docs/bank-slice-review` | The stage's slice review and closing record, with the backend, frontend, security (authorization and scope, files and downloads, operator tooling, agent policy) and development tooling reviewers | met | every row above merged except B7, which is no commit |

At most three changes run at once (slice 10 plan, D4). P1 may run beside B1 to B3c; B1b beside B1. Every row's task plan names the tests that prove its criteria below.

## 8. Acceptance criteria

The stage is done when BX's record is resolved and these hold, each proven by tests its row's task plan names:

1. **Refusals (B3a, B3b):** each bank route answers `401` without a token, `404` for a student and `403 email_not_verified` for an unconfirmed tutor; one tutor's own bank and basket are unreachable by another; minting a `shared_task` address answers `404` for a student (with an attachment identifier taken from a snapshot), an unconfirmed tutor and an unknown task, and a `bank_task` address for anyone but its owner.
2. **Keys (B3b):** no keys in listing responses; `no-store` on every response that carries keys or minted addresses; Check and Solution refused past their rate limits; Check takes a task identifier, stores nothing and logs no answer text.
3. **Downloads (B3a, B3b, B4):** `shared_task` minting and serving refused for an unpublished task and after a takedown; generated names in responses, downloads, copies, snapshots built from copies, students' downloads and export entries.
4. **Students (B3c):** no source link and no bank mark in snapshots or student schemas beyond the shared picture's attachment identifier, generated name and metadata; the student key sets unchanged.
5. **Links (B3c, B4, B6):** a save cannot drop a kept block's link or add a link to a shared task the item does not link; a block deleted and re-added under the same identifier gets its link back; the table test over every copy path shows a legal takedown removes the copy and that a snapshot from it has no link; B3c owns the table and the builder pick's server route, B6 adds the per-block Duplicate with a builder test that the Duplicate of a linked block sends its link and the saved copy keeps it, and any later copy path adds a row; both race orders are proven deterministically (a copy that waits on the takedown's lock is refused afterwards, and a takedown that waits on a copy's lock sweeps that copy), for a copy to the own bank, a template duplicate and an autosave that keeps a linked block; a save resending a swept block's identifier is refused; a block removed before a legal takedown and re-added afterwards under its identifier carries no link; and a variant build drops a basket entry taken down after it was added. The tests make a statement wait by a row lock on a shared task or on the copied item's row that the test holds through its own connection on the test database created for it, found through `pg_locks`, which the amendment of ADR-0009 item 12 in B1 permits under Q3 A; under Q3 B these race tests are not written and the lock order is reviewed instead.
6. **Limits (B3c):** a variant build beyond 100 blocks or 1 MiB answers `422` and creates nothing; a save adding an operator file the item does not reference answers `404` while a save resending a bank picture the item already references succeeds; a builder pick beyond 100 blocks, 1 MiB or the block JSON budget answers `422` and adds nothing; copy, "Save to bank", basket writes, builder picks and variant builds answer `429` past their rate limits.
7. **Issue warning (B3c, B5b):** it ends for a block only when the shared task's key no longer earns points, for every automatically scored type including `short_number`; a duplicated linked block inherits key and fingerprint server-side.
8. **Search bounds (B3b):** the timeout answers `503` with `Retry-After`, the concurrency limit refuses past its bound and the rate limit answers `429`, proven as Q3 decides.
9. **Operator tooling (B4):** escaped output of untrusted text; HTML, MathML, SVG and unsupported answer types refused or skipped and counted; a picture path with `..`, an absolute path or a symbolic link leading outside the bundle refused, and an oversized bundle refused before any write; audit records carrying identifiers, keys, counts and the operator only, never task text, emails or notice content; imported tasks unlisted until published; re-import idempotent and skipping tombstoned keys until an audited restore; a legal takedown removing tasks from baskets, keeping snapshots and withdrawing affected exports.
10. **Purge and export (B3a, B3c):** a tutor's purge removes their own bank, basket, `bank_task` references and charges in bounded batches; a tutor's export holds their own tasks, own and copied, with keys, taxonomy, source labels and pictures under generated names (B3a), and the basket as a list of identifiers and titles without keys (B3c), but no shared task beyond their copies.
11. **Interface (B5a, B5b, B6):** each page and dialog's specified focus moves have tests asserting the focused element, and each readiness report has its rendered-screen review.
12. **The pet (P1):** its plan's nine acceptance criteria.
13. **Logs (B3a to B4):** a named test per row shows that bank, search, Check and import events carry no task text, query, answer, key or import file name, with the events B2 names.
14. **Not deployed before the lawyer:** BX's record states that the shared bank and the user agreement's bank section are not deployed and no third party's task is imported before the lawyer's answer.
15. **Budgets:** the entry bundle stays within its limit (the bank pages and the builder entry load lazily), and the full check run stays within the CI check budget with the new integration tests.

## 9. Risks

- **Keys readable by every tutor.** Accepted by the owner; the per-task Solution request, rate limits, the Issue warning and the absence of links in snapshots raise the cost only. Recorded as the new threat entry's residual.
- **The lawyer's answer.** Until it arrives the shared bank is not deployed; the target times stay `[verify]`.
- **Content and rights.** The bank may stay empty or small until Q1's path delivers; the stage's value then rests on the own banks, the basket and the builder entry. A launch with third-party tasks without a licence is the main legal risk the note names.
- **Untrusted imported content.** A validation defect could pass active content or a disguised file; B4's refusal tests and the restricted renderer are the guard (T-13, T-14).
- **Missed copy path.** A source link lost by a path the specification misses leaves a copy behind a legal takedown; the table test over every path guards it.
- **Search cost.** A GIN index and full-text queries in integration tests must fit the CI check budget; B3b measures it.
- **Bundle.** The entry bundle is at 184.4 KB of 185.0 KB; every bank page and the builder entry must load lazily, and the pet's inline SVGs are measured in P1.
- **Annoyance from the pet.** Mitigated as its plan says: its own lane, no clicks or speech, one-click opt-out, reduced motion, exclusions.

## Changelog

- **Revision 1 (2026-12-03):** first draft, from proposal 0009, the stage insertion plan, the pet plan and the legal note, for its planning reviews and the owner's answers to section 4.
- **Revision 2 (2026-12-03):** after the standard and security-profile planning reviews: the minting audience of `shared_task` and `bank_task`, the copy and takedown lock order, the import bundle as untrusted input, write amplification limits, `no-store` on addresses, audit and notice contents, export and log criteria; the stage list rule, B7 as no commit, the lawyer's gate, Q1 as a revisit of the decision with the links option replaced, the `AGENTS.md` Testing bullet in Q3, BF's trigger, B5a's dependencies, B1b after RX; the legal record, the pet plan and its study committed with this plan; the pet placement question removed, as the approved pet plan decides it. After a scoped re-review: the takedown lock order covers every write that creates or keeps a linked block, with both race orders tested and the held row lock's basis in Q3; the lawyer's gate covers the shared bank whatever it holds; `fin-f7-ledger-student-ui.md` among the renumbered plans; then, after a last scoped review: Q3 states the item 12 amendment for the race tests in both options, shared tasks are locked first in identifier order, the sweep clears kept links of removed identifiers, and the earlier deployment of the own banks is dropped; the pet plan's wording no longer refers to labels of its gitignored preview or to an earlier state of the work.
