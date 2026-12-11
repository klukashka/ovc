# The task bank stage of slice 10

Status: revision 5 (2026-12-04), approved by the owner on 2026-12-04 with his answers to section 4, revised the same day by B1 as the changelog records (pending owner review of the wording), written against `main` at `8eff3e04` ("Place the gate speed-up in the task bank stage's scope in ADR-0018") and rebased without change of substance onto `c3a32783` ("Record the interface rework stage's first slice review"). It plans the task bank stage (`BANK`) that D63 of the [slice 10 plan](slice-10.md) names, from [proposal 0009](../../docs/proposals/0009-task-bank.md), the task bank, which the owner decided in principle on 2026-12-01. The stage was inserted between the interface rework stage (`UI`) and the finance stage (`FIN`) by the [stage insertion](bank-stage-insertion.md), merged as `3010657f`. Its implementation starts only after the interface rework stage closes with its supplementary slice review, row RX of the [interface rework plan](ui-rework.md). The finance stage starts after this stage closes ([finance plan](fin.md), status line).

## 1. Problem, outcome and scope

**Problem.** A tutor builds every assignment by hand in the builder. The library offers folders and a title search only ([library](../specs/homework.md#library)). So a tutor who teaches one subject to many students retypes or copies tasks between templates and cannot find a task by topic. FR-6 covers none of this.

**Outcome.** End to end locally, through the real API, worker, PostgreSQL, the local S3-compatible server, `ovc-admin` and the production frontend build:

- **The shared bank:** the operator imports, publishes and takes down tasks through `ovc-admin`. Every active tutor with a confirmed email filters and searches the listed tasks by subject, exam, section, topic, part, line, block type and text, checks an answer, opens a solution, and copies a task into their own bank or basket.
- **The own bank:** a tutor writes tasks in the same taxonomy, saves blocks from the builder to the bank, and keeps copies of shared tasks. Each bank is private to its tutor.
- **The basket and variants:** a tutor collects up to 100 tasks and builds a template from them, from a draw per line or topic, or as a full exam variant. They then edit and issue it as any template.
- **Source links and takedown:** every copy OVC makes keeps a server-side link to its shared task. A legal takedown removes those copies, and the Issue page warns about copied blocks whose key a bank reader would find.
- **The builder entry:** «Из банка заданий» in the builder's add-block bar copies picked tasks into the template.

Students meet bank tasks only as issued work. ADR-0009's visibility and score rules do not change, and OVC stays a free service ([ADR-0024](../../docs/decisions/0024-legal-documents-and-student-data.md) item 4).

**In scope.**

| Part | Content | Changes |
|---|---|---|
| Decisions and threats | The decision record, the ADR-0009 item 1 and `AGENTS.md` amendments, the new and amended threats, FR-6, the user agreement's bank section as a draft for the lawyer | B1 |
| Specifications | The homework, files, data model, API, observability, purge and `ovc-admin` specifications, and the design of every bank screen | B2 |
| Reference studies | One per new screen (section 7) | BR1 to BR4 |
| The own bank | The task item kind, the taxonomy as data, `bank_task` references and downloads, export and purge | B3a |
| The shared bank | Listing and search with bounds, Check and Solution, `shared_task` references and downloads | B3b |
| Copies | Source links and their survival, the basket, variant building, the Issue warning's key and fingerprint | B3c-a, B3c-b |
| Operator tooling | Import, publication, taxonomy and exam-structure commands, ordinary and legal takedown, tombstones and restore | B4-a, B4-b |
| Interface | The bank pages and cards; the basket, variant dialog, "Save to bank" and the Issue warning; the builder entry | B5a, B5b, B6 |
| Content | The import of the institute's tasks, an operator action | B7 |

**Not in scope.**

| Item | Where it goes |
|---|---|
| Tutors publishing their tasks to the shared bank | Later, under the owner's decisions of 2026-12-01 ([proposal 0009](../../docs/proposals/0009-task-bank.md) section 11) |
| New block types (sequence, matching, placing terms) | Each its own specification change; the import skips them |
| A math renderer, HTML, MathML or SVG in tasks | Its own specification change; the import passes none |
| Any paid feature, including those of section 4's monetisation questions | Not in this stage; section 4 asks only whether to record them for later |
| The phone design of the bank pages | The phone stage (`PHONE`); this stage keeps them usable in one column |
| Any live connection to, or scraping of, an outside bank | Never ([ADR-0008](../../docs/decisions/0008-hosting-and-data-residency.md), proposal 0009 "Alternatives") |

## 2. Verification tier and security trigger

- **This plan meets the security trigger.** It plans:
  - a new audience for answer keys: every confirmed tutor (T-9, a new threat entry);
  - authorization across tutors for the first time: every tutor reads the shared bank, never another tutor's own bank (T-5, ADR-0005, the `AGENTS.md` authorization bullet);
  - two new download reference kinds (ADR-0009 item 1 and the "Credentials in URLs" bullet of `AGENTS.md`, which is agent configuration, T-41);
  - untrusted imported text and pictures (T-13, T-14, a new threat entry);
  - new `ovc-admin` subcommands with audit, and possibly storage access (T-22);
  - full-text search bounds (T-18, T-20), purge (T-34), quota (T-35) and export (T-48).

  Until the pre-release period ends, no plan gets a security-profile planning review ([ovc-verify](../../.claude/skills/ovc-verify/SKILL.md#until-the-pre-release-period-ends)). So this plan gets one fresh standard reviewer before the owner approves it, as a slice plan does under `AGENTS.md`. Proposal 0009 asked for a security-profile planning reviewer as well; the pre-release rule is the later and narrower one, so this plan follows it (section 5). The security review of the stage's content is not lost: every change of section 7 whose trigger names a pre-release family gets a security-profile reviewer, and BX's security reviewer covers the whole stage.

- **Each change** runs at the standard tier, with its change checks and one fresh standard reviewer. A security-profile reviewer runs where section 7's trigger column names a pre-release family. Every change that alters a rendered page gets a rendered-screen review. Every new page, dialog or sheet cites its reference study (BR1 to BR4).
- **Each row gets its own task plan,** approved by the owner before its code. This plan fixes scope, order and decisions. A task plan that needs a decision changed says so.
- **The stage's list.** Under `AGENTS.md` and D63 it holds:
  - RX's record, the first `UI` review's record (row R), the follow-ups of both reviews that merge after those reviews started, and the commits RX's record sends to `BANK`;
  - among the commits RX's record sends to `BANK`, the gate speed-up `f1d6df5`, which merged before RX's start and which ADR-0018 places in this stage's scope as a commit in no list (amended by `8eff3e04`); BX maps it once, as sent by RX's record;
  - every commit on `main` after RX's start commit that is in no other list;
  - this plan's commit and rows B1 to B7.

  The stage's slice review, row BX, writes the closing record. That record lists the commits RX's record sent to `BANK`, and maps every commit on `main` after RX's start commit up to its own start commit to exactly one sub-slice's list. BX's record and the follow-ups of its review go to the finance stage's list. The stage's known limitations go under `BANK` in `knowledge/reviews/slice-10-known-limitations.md`.

- **The stage insertion's two `BANK` rows** in that file are resolved by BX: the ADR-0018 row by `8eff3e04`, which already placed `f1d6df5` in this stage's scope and which BX's record names as closing that row although the row ties its resolution to RX, and the `fin.md` row by the rewording of section 2 of `knowledge/plans/fin.md` that the [stage insertion](bank-stage-insertion.md) names as a follow-up, which must merge before BX starts (section 7).

## 3. Decisions the plan proposes

The owner's decisions of 2026-12-01 in proposal 0009 stand. These follow from them and land in B1 and B2.

- **D1. One shared bank and one own bank per tutor.** A shared task holds 1 to 10 blocks of `instruction` and the six question types, with no `material` block. An own-bank task is a new library item kind with a title, a taxonomy place and 1 to 10 blocks of the existing types. It lives in the library's folders and counts against the library's caps and block JSON budget.
- **D2. Readers.** Any active tutor with a confirmed email reads listed shared tasks. Refusals follow the API conventions: `401 unauthenticated`, `404 not_found` for a student, `403 email_not_verified` for an unconfirmed tutor. Every own-bank identifier resolves within the caller's library and answers `404` otherwise (T-5).
- **D3. Keys.** The listing carries no keys. «Решение» returns one task's keys and explanation on request. «Проверить» scores an answer to an automatically scored block with the existing scoring rules, answers only "correct" or "incorrect", and stores nothing. Both are rate limited per user. Every response that carries keys sends `Cache-Control: no-store`.
- **D4. Source links on the tutor's side only.**
  - Every copy OVC makes of a shared task's block keeps a link to that task. The server keeps links by block identifier.
  - A save cannot drop the link of a block it keeps, and cannot add a link to a shared task the item does not already link. A new block may carry a link the item already holds, as the builder's per-block Duplicate does.
  - A removed block's link is kept for a bounded window the specification fixes, and a block re-added under the same identifier gets its link back.
  - Issuing drops every link, and no student schema has a field for one.
- **D5. The Issue warning.** For each copied automatically scored block, the server keeps the shared task's key and a fingerprint taken at copy time, and never sends them to the client. The warning shows while that key, scored against the block, still earns points. A duplicated linked block inherits the key and fingerprint on the server.
- **D6. The basket and variants.**
  - Each tutor has one server-side basket of up to 100 tasks from either bank.
  - «Создать вариант» builds a template from the basket, from a draw per line or topic, or as a full variant following the operator's exam structure. Draws use an injected random source.
  - A build or a builder pick beyond the template limits answers `422 validation_failed` and creates nothing. That is not the `413` a save answers, because the copy is server-side.
  - Entries whose task is no longer listed, or was deleted, are dropped, and the tutor is told.
- **D7. Files.**
  - **Reference kinds.** `bank_task` for the owning tutor while the task exists; `shared_task` for every reader while the task is listed, re-checked when the address is served. Each bound of ADR-0009 item 1 stays.
  - **Binding.** An item gains a reference to an operator file only through a server-side copy. A save that names an operator file the item does not already reference answers `404`.
  - **Names and quota.** Operator files carry generated names `image-<n>.<ext>` in every response, download, copy, snapshot built from a copy and export entry. They count against no tutor's quota, and the bank's total storage is bounded by an operator setting.
  - **Retention.** A picture stays in storage while any bank task, copy or snapshot references it, so removing the last reference of one template does not queue its deletion as it does for a tutor's upload today ([library](../specs/homework.md#library)).
  - **Referrer policy.** Every bank page, the builder's bank sheet and every other page that carries a `bank_task` or `shared_task` signed address sends `Referrer-Policy: no-referrer` (`AGENTS.md`, Security).
- **D8. Search.**
  - **Scope.** One bank per request.
  - **Query.** The taxonomy and block type filters, and a full-text query over prompts and option texts through a Russian plus `simple` configuration, a stored `tsvector` and a GIN index. No new dependency.
  - **Transport and parsing.** The query travels in the request body, has 1 to 200 code points, and is parsed only by `websearch_to_tsquery` or `plainto_tsquery`.
  - **Bounds.** As chat search's: a statement timeout answering `503` with `Retry-After`, a concurrency limit per instance, and a per-user rate limit answering `429`. B2 fixes the numbers.
  - **Paging.** The listing is keyset paginated without ranking, and the total uses the same predicate and timeout.
- **D9. Import and takedown.** These are `ovc-admin` actions only, each audited with the operator's identity and counts, never task text.
  - **Import.** From a local file in a format B2 defines. It is idempotent and resumable by source key. Imported tasks start unlisted, and publishing is a separate step.
  - **Ordinary takedown.** It removes the task from the bank and leaves copies.
  - **Legal takedown.** It also removes every linked copy from own banks, templates and baskets, leaves a notice in its place, tombstones the source key, and withdraws the affected exports. Snapshots never change.
  - **Restore.** Only an audited restore lifts a tombstone.
  - **Snapshots.** Whether a lawful demand can require erasing a shared task from issued snapshots is a question for the lawyer. B1's decision record names the fallback: an audited `ovc-admin` command that erases the task's blocks from named issues.
- **D10. The builder entry and "Save to bank".**
  - The add-block bar gains «Из банка заданий». It opens both banks in a side sheet on wide screens and a full-screen sheet on phones. The server copies picked tasks into the template and returns a new template version.
  - "Save to bank" copies a block from the builder into a new own-bank task, keeping its link.

## 4. Owner questions

Each has a recommended option.

| # | Question | Options |
|---|---|---|
| Q1 | How does `ovc-admin` store imported pictures? | **A (recommended):** it stages them in PostgreSQL, bounded by the bank's storage setting, and the worker moves them to storage; `ovc-admin` keeps no storage credentials, and T-22 only gains the staging rows. B: `ovc-admin` writes to storage itself with its own credentials (wider reach of a compromised operator machine, T-22). |
| Q2 | How do the search-bound tests make a statement wait? | **A (recommended):** B1 extends ADR-0009 item 14 and the Testing bullet of `AGENTS.md` that names `chat_search_test.go` and `LOCK TABLE messages` to the bank's search test and the bank's search tables, with the same lock pattern as chat search. B: B3b ships the bounds with their configuration, and their deterministic tests are recorded as a known limitation carried to a named later sub-slice. |
| Q3 | How long does the server keep a removed block's source link? | **A (recommended):** 30 days, then a worker job drops it in bounded batches. B: until the item is deleted. C: 7 days. |
| Q4 | Which target times for takedown does B1 propose to the lawyer? | **A (recommended):** one working day for an authority's notice, three working days otherwise, both `[verify]` (proposal 0009 section 7). B: leave them blank until the lawyer answers. |
| Q5 | Are the bank pages designed for phones in this stage? | **A (recommended):** no; they stay usable in one column, and their phone design goes to the phone stage with the other pages. B: yes, in B5a and B5b. |

### Monetisation questions (not decided scope)

OVC is a free service today: ADR-0024 item 4 makes the user agreement a public offer of a free service, proposal 0009 keeps it so, and the finance stage moves no money through OVC. Neither option below is part of this stage. The owner only decides whether to record it for later, and nothing in B1 to B7 builds for it.

| # | Question | Options |
|---|---|---|
| M1 | Paid premium task sets: the operator sells access to curated sets of shared tasks. | **A (recommended):** record it as a later proposal after the pilot. It would need a paid user agreement amending ADR-0024, acquiring and online-cash-register receipts ([taxes and payments research](../research/taxes-payments-legal-2026-11-23.md) sections 4 and 5), consumer-law terms for digital content, the operator's commercial right to each set's content (the lawyer's questions in proposal 0009 cover free use only), and access control per set. B: a proposal now, built after the pilot. C: not pursued. |
| M2 | Tutors sell their banks to other tutors, and OVC keeps a share of the revenue. | **A (recommended):** record it as a later proposal, after tutor contributions (proposal 0009 section 11) exist. It would need everything M1 needs, plus: an agency or marketplace contract and payouts to tutors; tax facts for both sides (agency income is excluded from the professional income tax regime, 422-FZ article 4 part 2 item 5, `[verify]` for OVC's own regime); licences from sellers, moderation, reports and refunds; personal-data checks of published tasks; and a decision record amending ADR-0005, since one tutor's content would reach another tutor's account. B: a proposal now, built after the pilot. C: not pursued. |

**Owner's answers of 2026-12-04**, relayed by the coordinating session, by multiple-choice questions; each is the recommended option:

- **Q1:** A. `ovc-admin` stages imported pictures in PostgreSQL, bounded by the bank's storage setting, and the worker moves them to storage; `ovc-admin` keeps no storage credentials.
- **Q2:** A. B1 extends ADR-0009 item 14 and the `AGENTS.md` Testing bullet to the bank's search test and tables, with the same lock pattern as chat search.
- **Q3:** A. A removed block's source link is kept for 30 days, then a worker job drops it in bounded batches.
- **Q4:** A. B1 proposes to the lawyer one working day for an authority's notice and three working days otherwise, both `[verify]`.
- **Q5:** A. The bank pages are not designed for phones in this stage; they stay usable in one column, and their phone design goes to the phone stage.
- **M1:** A. Paid premium task sets are recorded as a later proposal after the pilot; nothing in this stage builds for them.
- **M2:** A. Tutors selling their banks with a revenue share is recorded as a later proposal after tutor contributions exist; nothing in this stage builds for it.

The owner approved this plan on 2026-12-04 with these answers (pending owner review of the wording).

## 5. Conflicts and silences

- **Planning review.** Proposal 0009 asks for a standard and a security-profile planning reviewer, but ovc-verify's pre-release rule allows no security-profile planning review. This plan follows ovc-verify, which is the rule in force for every plan until the pre-release period ends; the security-profile reviewers of the changes and of BX cover the boundaries instead (section 2).
- **Per-change security reviewers.** Proposal 0009 gives every change a security-profile reviewer. Under the same pre-release rule a change gets one only when it touches a listed family, so section 7 names the family per row, and B0, B6 and the reference studies get the standard reviewer alone. The standard reviewer reports a blocker if they find a family touched that the row does not name, and BX's security reviewer covers the whole stage.
- **Numbers.** The finance plan names ADR-0027 to ADR-0029, T-50, T-51 and FR-19, which this stage's B1 may take first. The owner already decided this on 2026-12-01 in the [F1a task plan](fin-f1a-contracts.md) (its D1 and Q1): B1 takes the next free numbers when its branch is cut, and F1a, if those numbers are taken, uses the next free ones and replaces the references in `fin.md` in its own commit. No question here.
- **Narrower checks are not intended.** Section 8 keeps every test that proposal 0009's change list names; a task plan that drops one says so and gets the owner's approval.
- **Proposal 0009's B3.** It names one backend change. This plan splits it into B3a, B3b and B3c because the three parts cross different boundaries: B3a is authorization within one tutor's library, B3b opens answer keys to every confirmed tutor, and B3c carries source links into templates and snapshots. One change would put all three under one reviewer and one diff of several thousand lines, and a finding in one part would hold back the other two. Each part depends only on the one before it.
- **Proposal 0009's B0 row.** This plan is B0. Its rows start at B1, and BR1 to BR4, B3a to B3c, B5a and B5b are new labels of this plan. The proposal names one study, `ui-reference-task-bank-<date>.md`; this plan splits it into one study per new screen, as the UI rule requires, and BR1 keeps the proposal's name with a `-page` suffix.
- **Proposal 0009's B7, the import.** The proposal makes it an operator action after the lawyer's opinion, not a code change, and this plan keeps it so: the import runs through B4's audited `ovc-admin` command, because operator actions exist only in `ovc-admin` and there is no administrative HTTP surface (`AGENTS.md`, Security), and because its timing depends on the lawyer, not on a merge. Its evidence is a record under `knowledge/reviews/`. Until then the bank is empty or holds the operator's own tasks. The stage can close with an empty shared bank, and the B7 row is then carried to a named later sub-slice.
- **The builder on phones.** Proposal 0009 places the entry in a full-screen sheet on phones. Whether the builder itself is offered on phones is left to the builder's specification ([builder](../design/web/pages.md#builder)), and B6's task plan reads it.
- **The existing study.** The [task bank reference study](../research/task-bank-reference-2026-12-01.md) is a product and licensing study, not a study under the UI rule. BR1 may seed from it but must meet the rule's format.

## 6. Contracts, observability, threat model and legal record

Every new or changed statement in `docs/` is marked pending owner review.

- **Requirements (B1):** FR-6 gains the shared bank, the own bank, the basket and variants, and the builder entry (FR-6.4 to FR-6.7). FR-14 covers the operator files' quota exemption. FR-18 covers the bank's export contents. Proposal 0009's status becomes `accepted` in B2, the change after which both B1's and B2's documents exist to link from it.
- **Decision record (B1):** one record for the operator-curated task bank. It covers readers and keys, import and tombstones, the taxonomy, notices and takedown, no attribution of persons, and the later tutor-contribution rules. It refines ADR-0005, amends ADR-0024 with the user agreement's bank section and the notice channel, as drafts for the lawyer, and names the snapshot erasure fallback of D9.
- **Agent configuration (B1):** the "Credentials in URLs" bullet of `AGENTS.md` and ADR-0009 item 1 gain the `bank_task` and `shared_task` kinds. The authorization bullet gains "a tutor reaches the shared bank, never another tutor's own bank". All of this needs the owner's approval in B1 (T-41). Under Q2 A, ADR-0009 item 14 and the `AGENTS.md` Testing bullet that names `chat_search_test.go` and `LOCK TABLE messages` gain the bank's search test and tables in B2, where `data-model.md` names those tables (revision 5).
- **Threat model (B1):**
  - **A new entry for keys readable by every tutor.** Controls: no keys in listings, per-task Solution, rate limits, the Issue warning, no source link in snapshots. Residual, accepted by the owner on 2026-12-01: a student with a tutor account finds the key of a shared task issued unchanged, and a shared picture's identifier, generated name and metadata mark a task as from the bank.
  - **A new entry for imported content.** It covers rights, untrusted text and pictures, notices, takedown, tombstones and operator tooling. Residuals: a legal takedown also removes copies a tutor edited, and it cannot reach copies retyped or pasted by hand.
  - **Amended:** T-5, T-9, T-13, T-14, T-18, T-20, T-22, T-27, T-30, T-34, T-35 and T-48, as proposal 0009's plan lists them.
- **Specifications (B2):**
  - `homework.md`: the bank section, the extended template references rule, and no image undo for bank pictures;
  - `files.md`: the two kinds, generated names, binding, retention while any bank task, copy or snapshot references a picture, `Referrer-Policy: no-referrer` on pages carrying bank addresses, the imported-picture context, uploader, quota and ADR-0022's cleanup intent, the export row and the invalidation row;
  - `data-model.md`: the tables, the `tsvector` and index, and purge;
  - `api.md`: routes, refusals, `no-store`, and the `422` of server-side builds;
  - `observability.md`;
  - the `ovc-admin` import format and subcommands;
  - `detailed.md`: the module map only. The package layers rows for a new bank service and the import are added by the changes that create those packages (B3a, B3b, B4), because `AGENTS.md` (Code, "Layers are explicit") puts a new package into the table in the change that creates it and the architecture test parses that table;
  - the web design of the bank page, own bank, basket, variant dialog, Issue warning and builder entry.
- **Legal record (B1),** each item `[verify]` for the lawyer before the bank ships: the six questions of proposal 0009's "Questions for the lawyer", and the user agreement's bank section and notice channel. OVC remains the only operator. No new processor, and no service outside Russia.
- **Observability:** search, Check and Solution log the bank, the outcome, the duration and the refusal kind, never the query, the answer or task text (T-18). Import, publication, takedown and restore log and audit counts and identifiers only. Untrusted text that `ovc-admin` prints is escaped.

## 7. Changes in order

Trigger "met (family)" names the pre-release family that brings a security-profile reviewer. Plain "met" gets the standard reviewer only, who reports a blocker if they find a family touched. A note after the parentheses names a further boundary the standard reviewer checks that is not a pre-release family, such as the rendering of untrusted text (T-14).

| Change | Branch | Content | Trigger | Depends on |
|---|---|---|---|---|
| B0 | `docs/bank-plan` | This plan, with the owner's answers to section 4 | met: plans every boundary of section 2 | none |
| B1 | `docs/bank-decisions` | Section 6's requirements, decision record, agent configuration, threat entries and legal record | met (agent configuration and the threat model; authorization; answer-key visibility) | B0; RX merged |
| BR1 | `docs/bank-reference-page` | `knowledge/research/ui-reference-task-bank-page-<date>.md`: the bank page with filters above a single column of task cards, Check and Solution on a card, the own bank's list | not met | B0 |
| BR2 | `docs/bank-reference-basket` | `knowledge/research/ui-reference-task-basket-<date>.md`: the basket and the variant dialog (from the basket, a draw, a full variant) | not met | B0 |
| BR3 | `docs/bank-reference-task-editor` | `knowledge/research/ui-reference-bank-task-editor-<date>.md`: the own-bank task editor with its taxonomy fields, and "Save to bank" from the builder | not met | B0 |
| BR4 | `docs/bank-reference-builder-sheet` | `knowledge/research/ui-reference-builder-bank-sheet-<date>.md`: picking tasks from a bank inside an editor, in a side sheet and a full-screen sheet, and the Issue page's warning about copied keys | not met | B0 |
| B2 | `docs/bank-specs` | Section 6's specifications, the design of every bank screen citing BR1 to BR4, the ADR-0009 item 14 and `AGENTS.md` test-double extension of Q2 A, and proposal 0009's status `accepted` | met (agent configuration; authorization; answer-key visibility; uploads and downloads; `ovc-admin`) | B1, BR1 to BR4 |
| B3a | `feat/bank-own-tasks` | D1, D2 and D7 for the own bank: the task item kind, the taxonomy tables, `bank_task` references and downloads, the library's caps, export and purge batches | met (authorization; uploads and downloads) | B2 |
| B3b | `feat/bank-shared-read` | D2, D3, D7 and D8 for the shared bank: listing, search and its bounds, Check, Solution, `no-store`, `shared_task` references and downloads | met (answer-key visibility; uploads and downloads) | B3a |
| B3c-a | `feat/bank-copies` | D4, D5 and D7's binding and retention: source links and copy keys and their survival through autosave, removal and duplication, `link_from`, copies into templates and the own bank («В мой банк», "Save to bank") with their operator files, the Issue warning, `bank.link_expiry` and the links' purge | met (answer-key visibility; authorization; uploads and downloads) | B3b |
| B3c-b | `feat/bank-basket` | D6: the basket, variant building from the basket, by draw and as a full variant through B3c-a's copier, the Basket export and the basket's purge | met (answer-key visibility; authorization; uploads and downloads) | B3c-a |
| B4-a | `feat/bank-import` | D9's import with validation, staged pictures and their move, publication, taxonomy and exam-structure commands, status, audit and escaped output | met (`ovc-admin`; uploads; staged pictures under Q1 A) | B3b |
| B4-b | `feat/bank-takedown` | D9's ordinary and legal takedown, tombstones and restore, and the withdrawal of affected exports | met (`ovc-admin`; authorization and scope: a legal takedown rewrites every tutor's copies; uploads: retention) | B3c-b, B4-a |
| B5a | `feat/bank-pages` | The shared and own bank pages, cards, Check and Solution, the own-bank task editor, with a rendered-screen review | met (uploads and downloads: pages carrying signed addresses); rendering of untrusted text (T-14) | B3b, BR1, BR3 |
| B5b | `feat/bank-basket-ui` | The card actions «В мой банк» and «В подборку», the basket, the variant dialog, "Save to bank", the Issue page's warning, with a rendered-screen review | met (answer-key visibility; uploads and downloads: task pictures in the basket and variant dialog); rendering of untrusted text (T-14) | B3c-b, B5a, BR2, BR3, BR4 |
| B5c | `feat/bank-library-rows` | The Library's own-bank task rows: `GET /library` items of kind `task`, the rows with Open, Duplicate, Move and Delete on the own-task routes and the Library's focus rules, and the editor's "Back to the library" | met (authorization and relationship scope: the Library lists only the caller's tasks) | B5a |
| B6 | `feat/builder-bank-entry` | D10's builder entry, with focus tests and a test that the per-block Duplicate of a linked block keeps its link | met (uploads and downloads: the bank sheet carries signed addresses); rendering of untrusted text (T-14) | B5b, BR4 |
| B7 | none (operator action) | The import of the institute's tasks, with its own record, only after the lawyer's opinion | not a code change | B4-a, B4-b; the lawyer's opinion |
| BX | `docs/bank-slice-review` | The stage's slice review and closing record, with backend, frontend, security (authorization and scope, files and downloads, operator tooling, agent policy) and development tooling reviewers; it resolves the stage insertion's two `BANK` known-limitations rows | met | every row above except B7 merged; the rewording of section 2 of `fin.md` (a stage insertion follow-up) merged |

At most three changes run at once (slice 10 plan, D4). BR1 to BR4 may run beside B1. B5a may run beside B3c-a, B3c-b, B4-a and B4-b, and B4-a beside B3c-a when their files are disjoint. B1 waits for RX because it is the stage's first contract change, while the reference studies BR1 to BR4 are research documents that may merge before RX; neither starts implementation, which waits for RX as the status line says.

## 8. Acceptance criteria

1. Section 7 holds 16 rows: `grep -c '^| B' knowledge/plans/task-bank.md` prints 16. Every row's task plan names this plan: for each merged task plan of a row, `grep -l 'task-bank.md' knowledge/plans/<task plan>.md` prints its file.
2. **B1:**
   - `docs/requirements/functional.md` holds `FR-6.4` to `FR-6.7`;
   - `docs/decisions/` holds the bank's decision record, pending owner review;
   - `docs/threat-model.md` holds both new entries, the key-lookup residual stated as accepted by the owner;
   - the "Credentials in URLs" bullet of `AGENTS.md` and ADR-0009 item 1 name `bank_task` and `shared_task`;
   - the authorization bullet of `AGENTS.md` names the shared bank;
   - ADR-0024's header links ADR-0027, whose decision 10 holds the bank section of the user agreement and the notice channel, pending owner review;
   - the bank's decision record names the snapshot erasure fallback;
   - the legal record lists proposal 0009's lawyer questions, each `[verify]`;
   - neither ADR-0009 item 14 nor the `AGENTS.md` Testing bullet names the bank's search yet (revision 5).
3. **BR1 to BR4:** each study file exists with at least three products, each with its source and check date, and says what OVC adopts or why it differs.
4. **B2:** `knowledge/specs/homework.md` holds a "Task bank" section, `files.md` names both kinds, the retention rule and `no-referrer`, every bank screen's design entry cites its study, proposal 0009's status line reads `accepted`, and ADR-0009 item 14 and the `AGENTS.md` Testing bullet name the bank's search test and tables (Q2 A, revision 5).
5. **B3a:**
   - one tutor's own-bank task, folder entry, download mint and export entry answer `404` to another tutor (T-5);
   - a task with 0 or 11 blocks, or without subject, section or topic, answers `422`;
   - a tutor's purge removes their own bank's tasks, basket and `bank_task` references.
6. **B3b:**
   - a bank route answers `401` without a token, `404` to a student and `403 email_not_verified` to an unconfirmed tutor;
   - no listing response carries a key field, and every response carrying keys has `Cache-Control: no-store`;
   - Check and Solution answer `429` past their rate limits, and Check stores nothing;
   - a `shared_task` mint and serve are refused for an unpublished task and after a takedown;
   - an unlisted shared task's identifier, and a listing cursor outside the caller's scope, answer `404` with the same body as a random identifier;
   - every bank route that returns a signed address sends `Referrer-Policy: no-referrer`;
   - generated names appear in responses and downloads;
   - a search past its statement timeout answers `503` with `Retry-After`, and one past the concurrency limit is refused, proven deterministically under Q2's option A, or recorded as a known limitation carried to a named later sub-slice under option B;
   - a query that normalises to nothing answers `422`, and no log record carries the query.
7. **B3c-a and B3c-b** (the basket and variant items are B3c-b's, the rest B3c-a's):
   - a save dropping a kept block's link keeps it;
   - a save adding a link the item does not hold is refused;
   - a block removed and re-added under its identifier gets its link back;
   - a save naming an operator file the item does not reference answers `404`, while resending an already referenced one succeeds;
   - generated names appear in copies, in snapshots built from copies, in students' downloads and in export entries;
   - removing a template's last reference to a bank picture queues no storage deletion while a bank task, copy or snapshot references it;
   - basket entries whose task is unlisted or deleted are dropped, and the response tells the tutor how many;
   - a variant build beyond 100 blocks, or whose save body would exceed 1 MiB, answers `422` and creates nothing;
   - the Issue warning ends only when the shared task's key no longer earns points, for each automatically scored type including `short_number`, and a duplicated linked block inherits the key and fingerprint;
   - snapshots and student schemas carry no source link or bank mark other than a shared picture's identifier, generated name and metadata, and the answer-key contract test's student key sets are unchanged.
8. **B4-a and B4-b** (the takedown items are B4-b's, the import items B4-a's):
   - an import refuses or skips and counts a disguised picture, a text with HTML, MathML or SVG, and an unsupported answer type;
   - imported tasks stay unlisted until published;
   - a re-import is idempotent, and a re-import skips and counts a tombstoned key until an audited restore;
   - a table test over every copy path (to the own bank, basket to variant, the builder entry, "Save to bank", template and task duplicates, the per-block Duplicate, an edited copy) proves that a legal takedown removes the copied block, and that a snapshot issued from it carries no link;
   - a legal takedown removes basket entries, keeps snapshots and withdraws the affected exports;
   - `ovc-admin` output escapes C0 and C1 controls, ESC and Unicode format characters in task text.
9. **B5a, B5b and B6:** each has Playwright tests of its focus moves (`toBeFocused`) and a rendered-screen review section in its readiness report. B6 also has a builder test that the per-block Duplicate of a linked block sends its link and the saved copy keeps it.
10. **B7:** a record under `knowledge/reviews/` names the lawyer's opinion, the import's counts and the operator's audit rows, or the row is carried to a named later sub-slice.
11. **Logging:** a test of B3b and B4 proves that no diagnostic record carries task text, an answer sent to Check, or a search query.
12. **BX:** the stage's record lists the commits RX's record sent to `BANK`, and maps every commit on `main` after RX's start commit up to its own start commit to exactly one sub-slice's list.

## 9. Risks

- **Key lookup by students with a tutor account** is accepted by the owner. The Issue warning and the per-task Solution raise its cost but do not remove it.
- **A source link lost by a path the specification misses** would leave a copy outside a legal takedown. B4's table test over every copy path guards against it.
- **Untrusted imported content** could pass active content or a disguised file through a validation defect (T-13, T-14). The import passes only block JSON, restricted Markdown and allowlisted pictures.
- **The lawyer's opinion gates the content.** Until it arrives, the bank is empty or holds the operator's own tasks, and the stage may close that way.
- **Search cost.** The GIN index and the bound tests add CI time. Each change stays within ADR-0026's CI budget, consolidating rather than dropping coverage.
- **The stage delays the finance stage and the pilot,** as the owner accepted on 2026-12-01.

## Changelog

- **Revision 1, 2026-12-04:** the first draft, from proposal 0009 and the owner's decisions of 2026-12-01, with owner questions Q1 to Q6 and monetisation questions M1 and M2.
- **Revision 2, 2026-12-04:** the file takes the name proposal 0009 gives it; the reasons for the pre-release planning review, the B3 split and B7 as an `ovc-admin` action are stated; the gate speed-up `f1d6df5` joins the stage's list.
- **Revision 3, 2026-12-04, after the standard planning review:** the numbering question is dropped because the F1a task plan's owner-approved D1 decides it, and the later questions are renumbered Q3 to Q5; Q2 offers a real alternative and names the `AGENTS.md` Testing bullet; package layers rows move to the changes that create the packages; BX depends on the `fin.md` rewording and resolves the stage insertion's two rows; D7 gains retention and the referrer policy, D9 the snapshot erasure fallback; B3c, B5a and B5b name their families; the card actions go to B5b; B2 sets the proposal's status; criteria restore the proposal's tests and check B1's amendments; section 5 records the per-change security reviewers and the study names. After the scoped re-review, B5b and B6 name uploads and downloads, the trigger convention explains notes after the parentheses, and BX records that `8eff3e04` closes the ADR-0018 row.
- **Revision 4, 2026-12-04:** records the owner's answers of 2026-12-04 under section 4, each the recommended option, and his approval of the plan.
- **Revision 5, 2026-12-04, with B1:** by the owner's answer Q1 B to B1's [task plan](bank-b1-decisions.md) of 2026-12-04, the extension of ADR-0009 item 14 and of the `AGENTS.md` test-double bullet to the bank's search (Q2 A) moves from B1 to B2, where `data-model.md` names the tables it locks; B2's trigger already names `ovc-admin` and authorization and now also agent configuration for it, and the item 14 criterion moves from B1 to B2. B1's criterion on ADR-0024 reads as its header link to ADR-0027, whose decision 10 holds the user agreement's bank section, as B1's task plan D4 approved. Issuing has been a page since change U2 of the interface rework plan, so "Issue dialog" reads "Issue page" (pending owner review).
- **B3a, 2026-12-05:** by the owner's answers to B3a's [task plan](bank-b3a-own-tasks.md) of 2026-12-05, criterion 5's purge of the basket is proved by B3c (B3c-b since the split below) with the basket's table, and `GET /library` lists the item kind `task` from B5a, with the Library's task rows, instead of from B3a; the `search` column and GIN index of `bank_tasks` come with B3b's search routes (pending owner review).
- **B3c split, 2026-12-05:** by the owner's answer Q1 A to B3c's [task plan](bank-b3c-copies.md) of 2026-12-05, the B3c row splits into B3c-a (`feat/bank-copies`: links, copy keys, copies into templates and the own bank, the Issue warning, operator-file binding and retention, link expiry and purge) and B3c-b (`feat/bank-basket`: the basket, builds, the Basket export and the basket's purge), each with its own reviews and gate; B4 and B5b depend on B3c-b, and criterion 7 is shared between them (pending owner review).
- **B4 split, 2026-12-05:** by the owner's answer Q1 A to B4's [task plan](bank-b4-operator-tooling.md) of 2026-12-05, the B4 row splits into B4-a (`feat/bank-import`, after B3b: import, staged pictures and their move, publication, taxonomy and structure commands, status, audit and escaped output) and B4-b (`feat/bank-takedown`, after B3c-b and B4-a: takedown, tombstones, restore and export withdrawal), each with its own reviews and gate; B7 depends on both, and criterion 8 is shared between them (pending owner review).
- **B3b, 2026-12-05:** by the owner's answer Q2 A to B3b's [task plan](bank-b3b-shared-read.md) of 2026-12-05, criterion 6's cursor clause reads: a malformed, cross-bank or cross-filter cursor answers `422` at `body.cursor` as `api.md` says, with T-5 proven by own-bank search returning only the caller's tasks whatever the cursor (pending owner review).
- **B5a, 2026-12-07:** by the owner's answer Q4 A to B5a's [task plan](bank-b5a-pages.md) of 2026-12-07, the Library's task rows and `GET /library`'s item kind `task`, which the B3a entry above placed in B5a, move to the new row B5c after B5a, so B5a changes no backend code (pending owner review).

- **Picture recovery follow-up, 2026-12-10:** the owner approved [same-address picture recovery](bank-picture-retry.md) after rendered review found that metadata Retry could leave an image failed. The follow-up includes bounded image recovery, real native-offline browser regressions, standard/security reviews and a new gate; it does not accept the defect or replace the existing screenshot exception.
