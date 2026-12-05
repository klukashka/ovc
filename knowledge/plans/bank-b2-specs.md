# Task plan: B2, the task bank stage's specifications and screen design (`docs/bank-specs`)

Status: approved by the owner on 2026-12-05 with the answers under Owner decisions. Written against `main` at `842da43a` ("Record the task bank decision, its requirements and threats, and the bank's signed-address and authorization rules") and implemented on `main` at `b3752491`, rebuilt on `35fd9941`. Every statement this change adds to `docs/` and `AGENTS.md` stays pending owner review.

- **Plan row:** B2 of the [task bank stage plan](task-bank.md#7-changes-in-order), revision 5. Its trigger is "met (agent configuration; authorization; answer-key visibility; uploads and downloads; `ovc-admin`)". It depends on B1 and on BR1 to BR4, all merged (B1 at `842da43a`). See also the stage plan's acceptance criterion 4 and section 6.
- **Line references** are at `842da43a`, the commit the plan was written against.

## Sources

- **Stage plan** `knowledge/plans/task-bank.md`, revision 5: decisions D1 to D10 (section 3), the owner's answers Q1 to Q5 (section 4), the specification list (section 6), the rows (section 7) and the criteria (section 8).
- **Decision record** ADR-0027, accepted 2026-12-05 (pending owner review). Its "Where it is applied" names B2 for the specifications and for the extension of ADR-0009 item 14.
- **Proposal** `docs/proposals/0009-task-bank.md`:
  - sections 3 and 5 to 10 describe what B2 fixes;
  - its Plan item 3 is the B2 row;
  - line 152 says the status becomes `accepted` once B1 and B2 link from it.
- **Reference studies** under `knowledge/research/`:
  - BR1 `ui-reference-task-bank-page-2026-12-04.md`;
  - BR2 `ui-reference-task-basket-2026-12-04.md`;
  - BR3 `ui-reference-bank-task-editor-2026-12-04.md`;
  - BR4 `ui-reference-builder-bank-sheet-2026-12-04.md`.

  Each has options and open points. This plan decides them (D9 to D14), except the two that need the owner (Q1, Q2).
- **Format** follows the approved task plan `knowledge/plans/bank-b1-decisions.md`.

## Problem

ADR-0027 and FR-6.4 to FR-6.7 decide the bank, but no specification says how it works, and no screen design exists:

- no table, route, refusal or bound;
- no reference kind, file rule or log event;
- no operator command.

B3a to B6 cannot be planned against a decision record alone. Every later row's acceptance criteria name a specification section, and `AGENTS.md` (Documentation) requires code and specification to change together.

The search-bound tests that B3b needs would also break a rule today. ADR-0009 item 14 and the `AGENTS.md` test-double bullet allow a table lock only on `messages` in `chat_search_test.go`. The owner decided on 2026-12-04 (stage plan Q2 A, moved to B2 by B1's Q1 B) that B2 extends both to the bank's search tables, once `data-model.md` names those tables.

## Outcome

One documentation commit that:

1. specifies the bank in the homework, files, data model, API, observability and accounts (`ovc-admin`) specifications, and adds the module map rows;
2. designs every bank screen in `knowledge/design/web/`, each citing its study;
3. extends ADR-0009 item 14 and the `AGENTS.md` test-double bullet to `bank_search_test.go` and the bank's two task tables (T-41);
4. sets proposal 0009's status to `accepted`, linking ADR-0027 and the specifications;
5. links the specification from FR-6's closing line;
6. corrects one sentence of the rerun row that B1's last gate added to `knowledge/reviews/slice-10-known-limitations.md` (D16).

No code, migration, test or rendered page changes.

## Scope

**In B2:** the files listed under "Files and order of work".

**Not in B2:**

- the package-layers rows of `detailed.md` (B3a, B3b and B4 add them with their packages, stage plan section 6);
- any implementation (B3a to B6);
- the phone design of the bank pages (the phone stage, stage plan Q5 A); B2 states only the one-column fallback;
- the snapshot erasure command (ADR-0027 decision 8: built only after the lawyer's answer);
- the user agreement's bank section, which B1 drafted in ADR-0027 decision 10 (the legal outline keeps the `[verify]` items).

## Facts the plan relies on (checked at `842da43a`)

- **Fact 1. The library.**
  - `homework.md:5-51` holds Folders, Listing and search, Materials and Templates.
  - `LibraryItem` is `{kind: material | template, …}` (`:31`).
  - The caps (`:12`) are 1,000 folders, 10,000 materials and 2,000 templates, with 50,000 rows in all. The block budget is 64 MiB, the sum of stored `blocks_bytes`. All of these are constructor settings.
  - A template holds at most 100 blocks (`:55`, `:104`). The 1 MiB limit is the API's request-body limit (`api.md:214`), which a save over it answers with `413` (`homework.md:50`).
- **Fact 2. Blocks.** The eight types are listed at `homework.md:57-66`. The per-block Duplicate gives fresh block and option identifiers (`:98`).
- **Fact 3. Template references** (`homework.md:126-130`):
  - pictures of the `prompt_image` context the template already references, or the caller's own `pending` uploads;
  - a removed prompt image is released at once, and the builder re-uploads it on undo.
- **Fact 4. Files.**
  - **Contexts:** the context table is at `files.md:7-14`; `prompt_image` allows JPEG, PNG, WebP and GIF, 5 MB, 3 per prompt.
  - **Reference kinds:** a bullet list at `:173`. The enum is at `data-model.md:654`.
  - **Download tokens:** version 2 has fixed kind bytes `1` to `6` (`files.md:213`). Each kind lands "in the change that creates its table" (`:214`). Mint rules are at `:215-219`, serving at `:230`.
  - **Policies:** ADR-0022 cleanup is at `:87` and `:146`, quotas at `:237-252`. The export layout is `files/<kind>/<attachment id>-<name>` (`:306`), and export invalidation is a table at `:337-346`.
- **Fact 5. The data model.**
  - Table names are plural in the migrations (`folders`, `materials`, `templates`, `messages`). The specification writes a `### Name` and a `| Column | Notes |` table, then an "Indexes:" line (`data-model.md:467-511`).
  - Purge is at `:739-791`, with per-slice "adds" bullets and a `| Table | Student purge | Tutor purge |` table.
  - No `tsvector` or GIN index exists yet. Chat search is a `lower()` substring match (`realtime-and-video.md:101`).
- **Fact 6. Chat search bounds** (`realtime-and-video.md:96-105`):
  - at most 30 searches a minute per user, per instance, `429` with `Retry-After`;
  - a `statement_timeout` of 2 s, then `503` with `Retry-After: 5` and `chat.search_timed_out`;
  - 4 at once per instance, waiting at most 1 s, then `503` and `chat.search_busy`;
  - the query travels in the body.
- **Fact 7. The API.**
  - Error codes are at `api.md:37-52`.
  - Keyset pagination uses `?limit=&cursor=`, default 30, maximum 100 (`:57`).
  - Any status of 400 or more sends `no-store` (`:70`), and library routes send `no-store` (`:216`).
  - Routes are tabled as `| Method | Path | Who | Request | Success | Refusals |` (library at `:218-234`).
- **Fact 8. `ovc-admin`.** It is specified in `accounts.md:406-431`:
  - subcommands, settings (`OVC_DATABASE_URL` and logging only), output and exit codes;
  - every command audits `admin.command` with the operator's system user name.

  Output escaping is not specified there yet. ADR-0027 decision 8 requires it.
- **Fact 9. Observability.** `observability.md:47-68` lists what is never logged; the library item is at `:66`. Component rows are at `:91-118`, and the `admin.command` audit at `:173`.
- **Fact 10. Design tokens.** `tokens.md:8` says "Hairline rules instead of cards", and `border` is for rules between rows (`:55`). The builder already shows each block "as a section under a hairline rule" (`pages.md:355`). The proposal and ADR-0027's sources say "task cards" (proposal lines 27 and 156).
- **Fact 11. The lock exception.**
  - ADR-0009 item 14 is `0009-owner-approved-exceptions-and-visibility.md:50` and is cited at `:99`.
  - The `AGENTS.md` bullet is `:107`, which names `backend/internal/api/chat_search_test.go` and `LOCK TABLE messages IN ACCESS EXCLUSIVE MODE`.
- **Fact 12. The gate is not documentation-only.** `AGENTS.md` lies outside `docs/` and `knowledge/`, so the merge gate is a `full` run, as for B1.

## Decisions

Numbers marked "constructor setting" let tests use small values, as the library caps do.

### Data and contracts

- **D1. Tables** (`data-model.md`, a new "Task bank" section under Homework, linked from the overview):
  - **`bank_nodes`:** the taxonomy tree. Each node is one of `subject`, `exam`, `section` or `topic`.
    - **Columns:** a parent, a `slug` unique among siblings, and localised names (`name_ru`, `name_en`). An exam is only `oge` or `ege` in this stage, as data. There is also `retired_at`.
    - **Shape:** a section hangs under a subject, optionally scoped to one exam. A topic hangs under a section. A task carries its subject, its section and topic, and optionally its exam, `part` (1 to 3) and `line` (1 to 40).
    - **Retiring:** a node is never deleted while a task is filed under it. Retiring it hides it from the filters and from new filings, and tasks keep showing its name.
  - **`bank_exam_structures`:** per exam and subject, the ordered lines with part, line number, topic set and count. The full variant follows it.
  - **`shared_tasks`:**
    - `source_key` is unique, and `source_name` is the collection.
    - It holds the taxonomy columns and `blocks` (JSON, 1 to 10 blocks of `instruction` and the six question types, schema version 1).
    - `state` is `unlisted`, `listed` or `taken_down`, with `taken_down_kind` `ordinary` or `legal`, plus `published_at` and `taken_down_at`.
    - `search` is a stored generated `tsvector`.
  - **`bank_tasks`:** the own bank, a library item.
    - The task's tutor and folder, and its title with its normalised form.
    - The taxonomy columns.
    - `blocks`, 1 to 10 of the existing eight types, with `blocks_bytes` counted in the library's 64 MiB budget.
    - `version`, `last_save_id`, `create_key`, `deleted_at`, and `search`.
  - **`bank_source_links`:**
    - It holds the item kind (`template` or `bank_task`), the item, the block identifier, the shared task, `removed_at` and `created_at`.
    - The primary key is (item kind, item, block identifier).
    - Links are kept 30 days after removal (Q3 A).
  - **`bank_copy_keys`:** per linked automatically scored block, the shared task's key and a fingerprint (SHA-256 over the canonical key JSON). It is never sent to a client (D5).
  - **`bank_basket_entries`:**
    - the tutor, a position and the bank (`shared` or `own`);
    - the task, held in two nullable columns with an xor check, because the two task tables cannot share one foreign key.
  - **`bank_tombstones`:** the source key, `created_at` and `restored_at`.
  - **`bank_import_runs`** and **`bank_import_pictures`:** the staging of Q1 A. A staged picture holds its bytes in `bytea`, at most 5 MB as `prompt_image` allows, with its detected type, size, dimensions and state. The worker moves it to storage and then deletes the bytes.

  Indexes:
  - keyset indexes for listing per bank;
  - a GIN index on each `search` column;
  - `(shared_task_id)` on links and copy keys for takedown;
  - `(tutor_id, position)` on basket entries.

  The search configuration is a stored column built from the prompts and option texts with `to_tsvector('russian', …) || to_tsvector('simple', …)`. It needs no new dependency, so the stack table is unchanged.

- **D2. Library and homework** (`homework.md`):
  - `LibraryItem.kind` gains `task`. The caps gain "10,000 own-bank tasks", within the 50,000 rows, and tasks count in the 64 MiB block budget.
  - A new `## Task bank` section goes after "The one-page task" and before "Issued work". It has these subsections:
    - Taxonomy;
    - The shared bank (readers, listing, search, Check, Solution);
    - The own bank (task rules, save and conflict, as templates);
    - Source links (D4 of the stage plan, with the survival rules through autosave, removal within 30 days and re-adding, and the per-block Duplicate under the same-item rule);
    - The Issue warning (the key and fingerprint, inheritance by a duplicated block);
    - The basket and variants;
    - Copies ("Save to bank", template and task duplication, the builder entry, with fresh identifiers);
    - Takedown effects;
    - Limits (`422` for server-side builds, where a save answers `413`).
  - "Template references" is extended. A picture of the `bank_import` context (D3) the item already references may be re-sent, but a save never binds a new one (`404`). The image undo does not apply to bank pictures: removing one releases its reference, and undo is not offered.
  - Issuing drops every source link, and the answer-key contract test's student key sets are unchanged.
- **D3. Files** (`files.md`):
  - **Upload context:** a new `bank_import` context, uploaded only by `ovc-admin` staging, never through the API. It allows JPEG, PNG, WebP and GIF, at most 5 MB, through the same detection and metadata filter.
  - **Reference kinds:** `bank_task` (token kind byte `7`) and `shared_task` (`8`). Both mint rules and the serving re-check are as ADR-0027 decision 9 states.
  - **Generated names:** `image-<n>.<ext>`, numbered per task in block order, in every response, download, copy, snapshot built from a copy, and export entry.
  - **Uploader and quota:** an operator file has no uploader and no charge. The bank's total stored bytes are bounded by `OVC_BANK_STORAGE_BYTES`, default 10 GiB, an operator setting read into the settings object, which both the staging and the worker check.
  - **Retention:** a bank picture's last-reference removal queues `storage_delete` only when no `shared_task`, `bank_task`, `template` or `issue_snapshot` reference remains. ADR-0022's intent applies unchanged to the staged-to-stored move.
  - **Exports:** a `files/bank/` entry and a `bank.json` for the own bank and the basket list. A new invalidation row, "a legal takedown removed a copy from the tutor's bank, templates or basket", withdraws that tutor's exports.
  - **Referrer policy:** `Referrer-Policy: no-referrer` on every bank page and route that carries a bank address.
- **D4. API** (`api.md`, a new `## Task bank` section after Homework):
  - **Routes** under `/api/v1/bank/`:
    - `POST shared/search` and `POST own/search`, with filters and `q` in the body;
    - `GET shared/tasks/{id}`;
    - `POST shared/tasks/{id}/check`;
    - `GET shared/tasks/{id}/solution`;
    - `GET/POST/PATCH/DELETE own/tasks…`, which saves with `version` and `save_id` as templates do;
    - `GET nodes` and `GET exam-structures`;
    - `GET/POST/DELETE/PATCH basket…` (add, remove, reorder, clear);
    - `POST basket/build` (modes `basket`, `draw` and `full`);
    - `POST templates/{id}/bank-picks`, which copies into a template and returns its new version;
    - `POST templates/{id}/blocks/{block id}/save-to-bank`;
    - `GET templates/{id}/bank-warning`, which lists the affected block identifiers for the Issuing page, never keys.
  - **Who:** confirmed tutors only. Refusals come in the order `401`, then `404` for a student, then `403 email_not_verified`, then the scope check (`404`, the same body as a random identifier).
  - **No keys:** search and task reads carry no key fields.
  - **Caching:** Solution sends `Cache-Control: no-store`, and so do all bank routes, as library routes do.
  - **Server-side copies:** a build or pick beyond 100 blocks, beyond a 1 MiB block JSON, or beyond the library budget answers `422 validation_failed` and creates nothing.
  - **Paging:** search pages are 20 tasks, keyset by `(source order, id)` for shared and `(normalised title, id)` for own, with no ranking. The total is counted with the same predicate under the same timeout.
- **D5. Bounds** (constructor settings):
  - **Search:** 30 a minute per user, 2 s `statement_timeout`, 4 at once per instance with a 1 s wait, `503` with `Retry-After: 5`, and `q` of 1 to 200 code points through `websearch_to_tsquery` only. A query that normalises to nothing answers `422` at `body.q`. These are chat search's numbers, so one test pattern proves both.
  - **Check:** 60 a minute per user.
  - **Solution:** 30 a minute per user.
  - **Basket:** at most 100 entries; a 101st answers `422 too_many`.
  - **Picks:** at most 20 tasks per request.
- **D6. Observability** (`observability.md`):
  - **Events:** `bank.searched` (DEBUG, the bank, the result count and the duration), `bank.search_timed_out`, `bank.search_busy`, `bank.checked` (the outcome only), `bank.solution_read`, `bank.copied` (counts), `bank.basket_built` (mode and count), and `bank.picture_moved` from the worker, plus `bank.import`, `bank.publish`, `bank.takedown` and `bank.restore` as `admin.command` audits with counts and identifiers.
  - **Never logged:** the list gains the search query, the answer sent to Check, task text, solutions and keys, source names, and import file paths.
  - **Component row:** "Task bank".
- **D7. `ovc-admin`** (`accounts.md`, "Administration command"). New subcommands:
  - `bank import <file> [--run <uuid>]`, idempotent and resumable by source key;
  - `bank publish <source-key>…` and `bank unpublish`;
  - `bank takedown <source-key> --ordinary|--legal`;
  - `bank restore <source-key>`;
  - `bank nodes list|add|rename|retire`;
  - `bank structures set <exam> <subject> <file>`;
  - `bank status`.

  Output escapes C0 and C1 controls, ESC and Unicode format characters in any text it prints. It prints counts, keys and identifiers, never task text. The command needs `OVC_BANK_STORAGE_BYTES` in addition to the database settings, and no storage settings (Q1 A).
  - **Import format:** one JSON Lines file with one task per line: `source_key`, the taxonomy path by slugs, `source_name`, `blocks` in OVC's block JSON with picture placeholders, `solution`, and `explanation` (text only). Pictures sit in a folder beside it, named per line.
  - **Validation:** the shared task's block rules. No HTML, MathML or SVG. Every skipped item is counted by reason.

### Screen design (`knowledge/design/web/pages.md`, citing BR1 to BR4)

- **D8. The bank page** at `/bank`:
  - **Navigation:** it is reached from the Homework area's navigation and is a `fluid` page like the Library.
  - **Bank switch:** a "Shared bank" / "My bank" segmented control (BR1 option D). My bank's tasks also show in the Library as kind `task` (fact 1), so a tutor reaches them from both places.
  - **Filters:** above the list come the cascading selects subject → exam → section → topic, then part and line, which appear once an exam is chosen. Choosing a parent resets its children. Then the block type select and the search field.
  - **Active filters:** a muted path line above the list ("Biology › OGE › …") with a quiet "Reset filters" button.
  - **Paging:** "Show more" after the last task moves focus to the first new task.
  - **States:** no results shows "Nothing found" with "Reset filters". The empty own bank shows one next step.
- **D9. A task on the bank page:**
  - **Metadata:** one muted line of words: number, line, topic and source.
  - **Prompt:** the prompt with its pictures through the restricted Markdown renderer.
  - **Check:** an answer field and «Проверить» for automatically scored blocks only. The result is a word with the state dot in a polite live region, and focus stays on the button. A `429` or `503` shows inline with its wait.
  - **Solution:** «Решение» is a disclosure button that fetches on first open.
  - **Collect actions:** «В мой банк» and «В подборку» are quiet buttons. «В подборку» toggles to a pressed "В подборке" state, which removes on a second press. At 100 entries it is `aria-disabled` with a description.

  The container is a section under a hairline rule, as the builder's blocks are (Q1 A).
- **D10. Filter application** (Q2 B): an explicit «Показать» button applies the filters as one search, and Enter in the search field also submits. While the shown list does not match the filters, «Показать» is the page's one `accent` action, and the result count is announced in a polite live region. The builder's bank sheet uses the same rule.
- **D11. The own-bank task editor** at `/bank/tasks/{id}` and `/bank/tasks/new`:
  - **Layout:** a "Place in the bank" fieldset under the title (BR3 option A). Then the builder's block list, block menu and add bar with the bank's types, `aria-disabled` at 10 blocks.
  - **Saving:** an explicit "Save" with an error summary that takes focus, not autosave, because every save must hold the required taxonomy and 1 to 10 blocks (stage plan criterion 5).
  - **Material blocks:** allowed, as ADR-0027 decision 1 says "the existing types".
  - **Copies:** a copy of a shared task shows its source collection on a muted line and nothing else of the link.
- **D12. "Save to bank"** is an entry in the builder's per-block menu, after Duplicate (BR3 option D):
  - **Dialog:** the taxonomy fields, prefilled with this tutor's last choice in the visit, and a title prefilled from the prompt. One sentence says the copy is independent of the assignment.
  - **After saving:** focus returns to the block's menu button, and the action notice "Saved to your bank: {title}" with "Open" is announced.
- **D13. The basket and variants:**
  - **The basket page:** `/bank/basket` is a page (BR2 option A). The bank header shows "Подборка, {n}".
  - **Entries:** reorder and remove use the builder's controls. "Clear the selection" asks for confirmation.
  - **Dropped entries:** a one-time notice reads "{n} tasks were removed because they are no longer available".
  - **The variant dialog:** three modes in a radio group. Draw rows have a stepper and an available count per line or topic. The running total sits on the primary button. A full variant lists its structure read-only.
  - **Server refusals:** a `422` shows as an alert that takes focus and creates nothing. Entries that vanish during a build refuse it with the "This changed elsewhere" pattern.
  - **After a build:** the variant goes to the library root as "Вариант от {date}" and opens in the builder, with focus on its `h1` and the notice "Variant created from {n} tasks". The basket is kept.
- **D14. The builder sheet and the Issuing warning** (BR4):
  - **The sheet:** a modal side sheet, 520 px wide, with the bank switch, compact filters and the list.
  - **Picking:** multi-select with a sticky "Add {n} tasks" button that shows the remaining capacity (option A). The filters are kept while the page stays open.
  - **On success:** the sheet closes, focus moves to the first inserted block's heading, and "{n} tasks added" is announced.
  - **On Close:** focus returns to «Из банка заданий».
  - **The warning:** a non-blocking `warning` notice above "Issue" on the Issuing page, listing the affected blocks by position, each a link that opens the builder at that block. The builder shows no tag on linked blocks, so nothing on screen reveals a link to the tutor's students over a shared screen.
  - **Phones:** a full-height sheet in one column, deferred in design to the phone stage (Q5 A).

### Agent configuration and records

- **D15. ADR-0009 item 14 and `AGENTS.md:107`** (T-41) gain one clause each. Both are marked "(task bank stage, decided by the owner on 2026-12-04, pending owner review)":
  - The wording: "From the task bank stage, a test in `backend/internal/api/bank_search_test.go` may likewise hold `LOCK TABLE shared_tasks IN ACCESS EXCLUSIVE MODE` or `LOCK TABLE bank_tasks IN ACCESS EXCLUSIVE MODE`, under every other condition of this item, only to prove the bank search's `503` after its statement timeout, the refusal past its concurrency limit, and a quiet end on abort."
  - Item 14's "Where it is applied" line (`:99`) names the new test file.
  - Nothing else in either file changes.
- **D16. The rerun row correction.** Replace the sentence "Suspected flaky: entered in `knowledge/reviews/suspected-flaky.md` from the entry line of this rerun's claim." in the 2026-12-05 `BANK` row of `slice-10-known-limitations.md` with: "Suspected flaky: no entry was made in `knowledge/reviews/suspected-flaky.md`, because `tools/merge-gate.sh claim` refused `--rerun-of` for a candidate whose diff had gained this row, so the next gate ran as a plain gate covered by this row; the sentence was corrected by change B2."
- **D17. Proposal and requirements:**
  - proposal 0009's status reads "accepted, 2026-<merge date>, with ADR-0027 and the specifications of change B2 (pending owner review)";
  - FR-6's closing line gains the link to `homework.md#task-bank`;
  - ADR-0027's "From change B2" bullet loses "(pending)" and names the sections.
- **D18. The module map** (`detailed.md:40-115`) gains rows:
  - backend: `internal/services/bank` (the own and shared banks, copies, basket), `internal/services/bankimport` (`ovc-admin` import and takedown), and the worker's `bank.picture_move` and `bank.link_expiry` jobs;
  - frontend: `features/bank`, plus the builder sheet in `features/builder`.

  Each row is marked "From the task bank stage (specified by B2, pending owner review)".

## Components, contracts and documents

The change touches:

- six specifications;
- the module map;
- `pages.md` (`tokens.md` stays unchanged, by Q1 A);
- ADR-0009, `AGENTS.md` and ADR-0027;
- the proposal and FR-6;
- the threat model's T-41 and T-50 lines, which gain the specification links;
- the known-limitations row.

No component's behaviour changes.

## Verification tier and security trigger

**Standard tier, security trigger met.** The families are:

- agent configuration (ADR-0009 item 14, `AGENTS.md`, T-41);
- authorization (D4's readers and scope);
- answer-key visibility (D4, D5, D14's warning);
- uploads and downloads (D3);
- `ovc-admin` (D7).

Under the pre-release rule of ovc-verify, this task plan gets no security-profile planning review. Before readiness, one fresh standard reviewer and one fresh security-profile reviewer review the complete diff, checking each statement against the stage plan, ADR-0027 and proposal 0009. The diff changes no rendered page. The design entries are reviewed as text, and the rendered-screen reviews belong to B5a, B5b and B6.

## Threat mapping

| Threat | Effect | Criteria |
|---|---|---|
| T-41 | Affected: D15 changes `AGENTS.md` and ADR-0009 item 14 | 6 |
| T-50 | Specified: no keys in listings, Solution with `no-store`, rate limits, the warning route that carries no keys (D4, D5, D14) | 3, 4 |
| T-51, T-13, T-14, T-22 | Specified: the import format, validation, staging without storage credentials, escaped output (D3, D7) | 5 |
| T-5 | Specified: the refusal order and scope `404`s (D4) | 3 |
| T-18, T-20 | Specified: query in the body, never logged; bounds (D5, D6) | 4, 7 |
| T-27, T-34, T-35, T-48 | Specified: the reference kinds, the purge, the bank storage bound, the export row and invalidation (D1, D3) | 2, 5 |

Each threat line B1 worded "specified, pending implementation in B<n>" gets its specification link. B2 claims no control as implemented.

## Observability

No code. D6 writes the logging contract of ADR-0027 decision 12 into `observability.md`, which B3b and B4 implement and test (stage plan criterion 11).

## Acceptance criteria

1. **Homework:**
   - `grep -n "^## Task bank" knowledge/specs/homework.md` prints one line;
   - `grep -c "kind: material | template | task" knowledge/specs/homework.md` prints at least 1;
   - the "Template references" section names `bank_import`, and states that no image undo applies to bank pictures.
2. **Files:**
   - `grep -c "bank_task\|shared_task" knowledge/specs/files.md` prints at least 4;
   - the file names kind bytes `7` and `8`, `image-<n>.<ext>`, `OVC_BANK_STORAGE_BYTES` and the retention rule;
   - `grep -c "no-referrer" knowledge/specs/files.md` grows by at least 1;
   - the export invalidation table has a legal-takedown row.
3. **API:**
   - `grep -n "^## Task bank" knowledge/specs/api.md` prints one line;
   - its table rows each name the `Who` column "confirmed tutor", with refusals `401`, `403 email_not_verified` and `404`;
   - the section names `no-store`, the `422` of server-side builds, and the 20-per-page keyset paging.
4. **Bounds:** `api.md` or `homework.md` states the numbers of D5. `grep -n "websearch_to_tsquery" knowledge/specs/` prints at least 1, and `grep -n "to_tsquery(" knowledge/specs/` matches only inside the words `websearch_to_tsquery` or `plainto_tsquery`.
5. **Data model and `ovc-admin`:**
   - `data-model.md` has a third-level heading per D1 table;
   - its purge table has rows for `bank_tasks`, `bank_basket_entries`, `bank_source_links` and `bank_copy_keys`;
   - `accounts.md` lists every D7 subcommand and the escaping rule.
6. **Agent configuration:**
   - `grep -c "bank_search_test.go" AGENTS.md docs/decisions/0009-owner-approved-exceptions-and-visibility.md` prints at least 1 for each file;
   - `git diff -U0 main -- AGENTS.md` shows hunks only in the line of the "Fakes are the only test doubles" bullet.
7. **Observability:** `observability.md` names every D6 event, and its never-logged list names the search query, the Check answer and task text.
8. **Design:**
   - `pages.md` has a section for the bank page, the own-bank task editor, the basket, the variant dialog, the builder sheet and the Issuing warning;
   - each section links its study: `grep -c "ui-reference-task-bank-page-2026-12-04\|ui-reference-task-basket-2026-12-04\|ui-reference-bank-task-editor-2026-12-04\|ui-reference-builder-bank-sheet-2026-12-04" knowledge/design/web/pages.md` prints at least 4;
   - the bank page's section states the owner's Q1 and Q2 answers.
9. **Records:**
   - `grep -n "^- Status: accepted" docs/proposals/0009-task-bank.md` prints one line;
   - FR-6's closing line links `homework.md#task-bank`;
   - `grep -c "entry line of this rerun's claim" knowledge/reviews/slice-10-known-limitations.md` prints 0.
10. `git diff --name-only main` lists only the files under "Files and order of work". No file under `backend/`, `frontend/`, `.claude/` or `.github/` changes.
11. The merge gate's `full` run passes (fact 12).

## Files and order of work

1. `knowledge/specs/data-model.md` (D1), because every other file names its tables.
2. `knowledge/specs/homework.md` (D2) and `knowledge/specs/files.md` (D3).
3. `knowledge/specs/api.md` (D4, D5).
4. `knowledge/specs/observability.md` (D6) and `knowledge/specs/accounts.md` (D7).
5. `knowledge/architecture/detailed.md` (D18).
6. `knowledge/design/web/pages.md` (D8 to D14).
7. `docs/decisions/0009-owner-approved-exceptions-and-visibility.md` and `AGENTS.md` (D15).
8. Records:
   - `docs/proposals/0009-task-bank.md` and its index row in `docs/proposals/README.md`, `docs/requirements/functional.md` and `docs/decisions/0027-operator-curated-task-bank.md` (D17);
   - `docs/threat-model.md`, for the specification links;
   - `knowledge/reviews/slice-10-known-limitations.md` (D16);
   - this task plan as `knowledge/plans/bank-b2-specs.md`.

The owner's answers change no stage decision, so `knowledge/plans/task-bank.md` stays unchanged.

## Change checks

- Gitleaks over staged changes.
- The documentation checks over every Markdown file.
- The full check list, because `AGENTS.md` lies outside the documentation folders: a `change` dispatch of all five CI jobs, and a `full` merge gate.

Markdown is edited by hand and checked by hand before pushing for MD032, MD029, MD007, MD038 and MD056. No formatter runs on it.

## Rendered-screen review

Not applicable: no rendered page changes. B5a, B5b and B6 carry the reviews of the screens designed here.

## Known limitations

None expected. Between B2 and the rows that implement them, the specification sections say "from the task bank stage (B3a, B3b, B3c, B4, B5a, B5b or B6), pending implementation".

## Risks

- **Size.** About 1,000 added lines across 17 files. Splitting is possible: specifications, then design. But the design entries cite the API's refusals and bounds, and the item 14 extension needs `data-model.md` in the same commit (B1's Q1 B). So it stays one change. The reviewers may subdivide their scope.
- **Numbers fixed before measurement.** D5 copies chat search's bounds, and B3b may measure and propose other values under its own task plan. The full-text index and its test add CI time (stage plan risk "Search cost").
- **Collision with the finance stage's F1a**, which also edits `files.md`'s kind bytes and `AGENTS.md`. `BANK` precedes `FIN`, so F1a takes the kind bytes after `8`. F1a's task plan already says it merges into the bullets the bank reworded.
- **Fidelity drift** from ADR-0027 and the stage plan. Both reviewers check each statement against them.

## Owner decisions

The owner answered both questions on 2026-12-05: Q1 A and Q2 B, as multiple-choice questions.

- **Q1. How does a task look on the bank page and in the builder's bank sheet?** The proposal and the compared services say "task cards", but the redesign's tokens say "Hairline rules instead of cards", with one bordered `surface` panel per page (`tokens.md:8`).
  - **A (recommended, chosen):** each task is a section under a hairline rule, as the builder's blocks already are (`pages.md:355`). The metadata line, prompt and actions sit inside the section, and the tokens stay unchanged. "Card" in the proposal then names behaviour, not a bordered box.
  - **B:** bordered cards on the bank page and in the sheet, recorded in `tokens.md` as a named exception with its reason, the way the standout panel is.
- **Q2. When do the bank's filters apply?** Every applied change is one search, counted against the per-user limit of 30 a minute and run under a 2-second statement timeout (D5).
  - **A:** at once. Each select applies on change, and the text after the Library's 300 ms pause. This matches the Library, but setting subject, exam, section and topic in turn sends four searches.
  - **B (recommended, chosen):** an explicit «Показать» (Show) button. The tutor sets several filters and sends one search, and Enter in the search field also submits. While the shown list does not match the filters, «Показать» stays the page's one `accent` action, and the result count is announced in a polite live region. The builder's bank sheet uses the same rule.
  - **C:** a mix. The selects apply at once, and the text applies only on Enter or Show.
