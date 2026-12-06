# Task plan: B3b, the shared bank's reads, search, Check, Solution and `shared_task` downloads (`feat/bank-shared-read`)

Status: revision 1, approved by the owner on 2026-12-05 with Q1 A, Q2 A and Q3 A, and implemented on a branch cut from `main` at `7dec25c8`, the merge of B3a. Every statement this change adds to `docs/` stays pending owner review.

- **Base:** facts checked on `main` at `2846a223`, the merge of B2, and rechecked at the cut from `7dec25c8`, where B3a merged. Its tables, repository, audience, routes file and token mapping are B3a's.
- **Plan row:** B3b of the [task bank stage plan](task-bank.md#7-changes-in-order), revision 5. The row reads: "D2, D3, D7 and D8 for the shared bank: listing, search and its bounds, Check, Solution, `no-store`, `shared_task` references and downloads". Its trigger is "met (answer-key visibility; uploads and downloads)", and it depends on B3a. Its acceptance criteria are criterion 6 of section 8 and criterion 11 for B3b's records.
- **Why B3b and not a frontend row:** every frontend row of section 7 depends on B3b or later. B5a depends on B3b, BR1 and BR3, and B5b and B6 come after B3c. No "bank page shell" row exists. Adding one would be a stage plan revision, and a shell with no data to render would get an empty rendered-screen review.

## Sources

- **Stage plan** `knowledge/plans/task-bank.md`, revision 5:
  - D2, D3, D7 and D8;
  - the B3b row;
  - criteria 6 and 11.
- **ADR-0027** (readers, keys, Check and Solution, files) and **ADR-0009**:
  - item 1, with the `shared_task` kind;
  - item 14, which since B2 lets `backend/internal/api/bank_search_test.go` lock `shared_tasks` or `bank_tasks`.
- **B2's specifications** (on `main` since `2846a223`):
  - `knowledge/specs/homework.md`: "Task bank", namely "The shared bank" and "Taxonomy", plus the student content schema of the builder preview;
  - `knowledge/specs/api.md`: "Task bank", namely the refusal order, the no-keys rule, `no-store`, search bounds, paging, rates, `BankTask`, and the rows for both search routes, the shared task read, Check, Solution and `GET /bank/exam-structures`;
  - `knowledge/specs/data-model.md`: "Task bank", namely the shared task, the search columns and their indexes;
  - `knowledge/specs/files.md`: the `bank_import` context, task bank references, kind byte `8`, minting while `listed` and serving while `listed`;
  - `knowledge/specs/observability.md`: `bank.searched`, `bank.search_timed_out`, `bank.search_busy`, `bank.checked`, `bank.solution_read`, `bank.rate_limited` with `searches`, `checks` and `solutions`, and `TestBankRecordsCarryNoContent`.
- **B3a's task plan,** [`bank-b3a-own-tasks.md`](bank-b3a-own-tasks.md), merged with B3a at `7dec25c8`, whose owner answers Q1 A to Q4 A this plan builds on.

## Problem

After B3a, no shared task can exist and nothing searches either bank. Check and Solution are absent, and an operator picture has no reference kind or download. B3c's copies, B4's import and B5a's pages all need these reads and their bounds.

## Outcome

One commit implements the shared bank's read side and the search of both banks, through the real API and PostgreSQL. It adds no write route for shared tasks: rows come from B4's import, and until then from repository fixtures in tests.

- **Schema.** A migration:
  - creates `shared_tasks`;
  - adds the stored generated `search` columns and GIN indexes to `shared_tasks` and `bank_tasks`;
  - admits the `shared_task` reference kind and the `bank_import` attachment context.
- **Routes.**
  - Shared bank: `POST /bank/shared/search`, `GET /bank/shared/tasks/{id}`, `POST …/check` and `GET …/solution`.
  - Own bank and structures: `POST /bank/own/search` and `GET /bank/exam-structures`.
- **Downloads.** `shared_task` minting and serving, with token version 2 kind byte `8`, and operator pictures under their generated names.
- **Bounds.** Search takes the rate limit, the statement timeout and the concurrency limit, proven under ADR-0009 item 14. Check and Solution take their rate limits.

## Scope

**In B3b:**

- **Tables:**
  - `shared_tasks` exactly as `data-model.md` lists it, with its listing indexes;
  - the `search` column and GIN index on `shared_tasks` and `bank_tasks` (B3a's Q2 A);
  - `shared_task` added to `attachment_references.ref_kind`, and `bank_import` to the attachments' context check.
- **Routes:**
  - `POST /bank/shared/search` and `POST /bank/own/search`;
  - `GET /bank/shared/tasks/{id}`;
  - `POST /bank/shared/tasks/{id}/check`;
  - `GET /bank/shared/tasks/{id}/solution`;
  - `GET /bank/exam-structures`.
- **Downloads:** `ref=shared_task:<id>` minting for confirmed tutors while the task is `listed`, and serving that re-checks `listed`. The names are the attachment rows' generated `image-<n>.<ext>`.
- **Observability:** the events listed above, and `TestBankRecordsCarryNoContent` extended to search, Check and Solution.
- **Status markers:** the "pending implementation in B3b" wording of the specifications and threat entries that B3b implements.

**Not in B3b:**

- **B3c:** source links, copy keys, `link_from`, `bank_linked`, the basket, copies, «В мой банк», "Save to bank", builds, the Issue warning, and the retention rule that keeps an operator picture while a copy references it.
- **B4:**
  - every `ovc-admin bank` command (import, publish, unpublish, takedown, restore, nodes, structures);
  - `bank_import_pictures`, `bank_import_runs` and `bank_tombstones`;
  - the `bank.picture_move` job.

  B3b's tests create shared tasks, their states and their bound pictures through repository fixtures, as B3a's tests seed nodes.
- **B5a:** every page.

## Facts the plan relies on (checked at `2846a223`)

- **Fact 1. Chat search is the pattern.** `internal/services/chat/search.go` does the following, and `internal/api/chat_search_test.go:373`, `:395` and `:452` prove the timeout, the abort and the fifth search under item 14:
  - validates the term;
  - takes a per-user fixed-window limit from `limits.go`, released when the search is refused for scope;
  - waits for a slot with the injected scheduler's `AfterFunc` for `QueueWait`;
  - runs in `WithReadTx` after `repos.Messages.LimitStatements(ctx, timeout)`;
  - maps `repositories.IsStatementTimeout` to `ErrSearchTimedOut`.

  `LimitStatements` and `IsStatementTimeout` live in `internal/repositories/messages.go:242-246`.
- **Fact 2. Scoring exists.** `domain.ScoreAnswerV1(IssueBlock, AnswerValue)` (`internal/domain/submissions.go:119`) scores the four automatically scored types with the scoring rules and `TextNormalisationV1`, and `submissions_test.go:84` covers its refusals of manual types and wrong shapes. Check reuses it unchanged, with "full points" meaning `correct`.
- **Fact 3. Reference authorization is per kind.** `internal/services/files/template_references.go` implements `kind`, `visible` and `servable` for one kind. B3a adds `bank_task_references.go` and `{ReferenceBankTask, 7}` in `download_tokens.go`.
- **Fact 4. Block fields.** Prompts are `prompt`, instruction texts `text`, and option texts `options[*].text` (`homework.md`, block schema). Keys and explanations are `correct`, `accepted_answers`, `value`, `tolerance`, `scoring` and `explanation`, and search must not index them.
- **Fact 5. Item 14 already names the bank.** ADR-0009 item 14 and the `AGENTS.md` test-double bullet allow `LOCK TABLE shared_tasks …` and `LOCK TABLE bank_tasks …` in `backend/internal/api/bank_search_test.go` only. B3b changes neither text.
- **Fact 6. Free numbers.** B3a takes migration `00052`, so B3b takes the next free number at its cut, expected `00053`. Kind byte `8` is reserved for `shared_task` by `files.md`.

## Decisions

- **D1. Migration `000NN_bank_shared_read.sql`.**
  - **`shared_tasks`:**
    - every column, check and index of `data-model.md`, the `state`/`taken_down_kind` pairing check included;
    - node foreign keys `ON DELETE RESTRICT`;
    - `part` and `line` only with an exam.
  - **Search columns** on both tables, `GENERATED ALWAYS AS (…) STORED`. Each is built from `jsonb_path_query_array(blocks, '$[*].prompt')`, `…'$[*].text'` and `…'$[*].options[*].text'`, passed through `jsonb_to_tsvector('russian', …, '["string"]') || jsonb_to_tsvector('simple', …, '["string"]')`.
    - On `bank_tasks` the column is null-safe for the emptied blocks of a deleted task.
    - Each column gets a GIN index.
    - Both functions are immutable in PostgreSQL, so the expression is allowed in a generated column. The change verifies this against the pinned server before writing it. If it is not, the change uses an `IMMUTABLE` SQL function in the migration with a single `SELECT` body, which needs no goose statement markers.
    - Keys and explanations never enter the vector (fact 4).
  - **Reference kinds and contexts:** the `ref_kind` check gains `shared_task`, by drop and re-add as B3a does, and the attachments' context check gains `bank_import`. `uploader_id` is already nullable for the null-uploader rule, rechecked at the cut.
  - **Down** drops the columns, indexes and table, and narrows both checks. The migration test proves it fails while a `shared_task` reference exists.
- **D2. Queries and repository.**
  - **`backend/queries/bank.sql`** gains:
    - the shared listing with the keyset `(source_order, id)` and the own listing with `(normalised_title COLLATE "C", id)`;
    - the optional taxonomy, part, line, block type and folder filters as nullable parameters;
    - the `q` predicate `search @@ websearch_to_tsquery(…)` against both configurations;
    - the matching `total` count;
    - the shared task read, which is `listed` only for readers;
    - the exam structure read with its availability counts;
    - fixture-only inserts for a shared task, its state and a bound `bank_import` picture.
  - **`BankRepo`** gains `LimitStatements`, delegating to the same `SET LOCAL statement_timeout` as `Messages.LimitStatements`. `IsStatementTimeout` is reused as is.
  - **A `q` with no lexeme** is detected in the same read transaction by `numnode(websearch_to_tsquery(…)) = 0` and answers `422` (`body.q`, `required`) before the listing runs. That check counts toward neither the timeout's `503` nor the rate.
- **D3. Search in `internal/services/bank`.** The order is the spec's:
  1. validation of the filters, `q` (1–200 code points after trimming, no control character) and the cursor;
  2. the per-user rate of 30 a minute, counted only after validation;
  3. a slot among 4 per instance, waiting at most 1 s through the injected scheduler;
  4. a read transaction with the 2 s statement timeout;
  5. the listing of 20 plus one, and the total.

  The answer to a timeout or a full queue is `503 service_unavailable` with `Retry-After: 5`.
  - **Settings:** `Bank.Search` constructor settings (`StatementTimeout`, `QueueWait`, `Concurrency`, `RatePerMinute`), with defaults as domain constants beside chat's.
  - **Limiter:** the bank service keeps its own fixed-window limiter and slot channel, with the shape of `chat/limits.go`. Sharing chat's would couple the two services' budgets, and extracting it is out of scope (risk below).
  - **Node filters:** a node that does not exist or is retired answers `404`, as the route table says.
  - **Shared results** carry the student content schema with download addresses. Own results carry the tutor schema with keys.
- **D4. Cursors.** A cursor is the URL-safe base64 of the bank, the keyset values and a SHA-256 of the canonical filters and `q`. One that does not decode, names the other bank or carries another filter hash answers `422 validation_failed` at `body.cursor`, as `api.md` says.
  - **No lookup:** the cursor holds values, never an identifier the server resolves. So a cursor carries no scope: one tutor's own-bank cursor used by another returns only the caller's tasks after that position.
  - **Conflict with criterion 6,** which says "a listing cursor outside the caller's scope answers `404`". See Q2.
- **D5. Shared task read, Check and Solution.**
  - **Read:** the task as `BankTask` in the student content schema, only while `listed`; otherwise `404` with a random identifier's body.
  - **Check:**
    - validates `block_id` and the answer for the block's type;
    - refuses a block that is not automatically scored with `422` (`body.block_id`, `invalid`);
    - scores with `domain.ScoreAnswerV1` on the block converted to an `IssueBlock`;
    - answers `correct` only for full points.

    It runs in `WithReadTx`, a read-only transaction, so PostgreSQL itself refuses any write. Its rate is 60 a minute.
  - **Solution:** the keys and explanations per block, at 30 a minute.
  - **Rates:** both count as search does, in memory per instance, after validation and scope.
- **D6. Exam structures.** `GET /bank/exam-structures` answers the lines with their topics' names in the caller's language. `count` is the structure's count, and `available` counts the listed shared tasks plus the caller's own tasks matching each line. Its `404` covers an unknown exam or subject and a missing structure.
- **D7. Downloads.** `download_tokens.go` gains `{domain.ReferenceSharedTask, 8}`, and `internal/services/files/shared_task_references.go` does the rest.
  - **Visibility:** visible to a confirmed `active` tutor while the task is `listed`.
  - **Serving:** re-checks the reference row, `bound` and `listed`. Every refusal is the same `404`.
  - **Names:** responses and `Content-Disposition` use the attachment row's generated name.
  - **No charge:** a `bank_import` attachment has no uploader, so the quota code skips it.
- **D8. Headers and audience.** Every new route goes in B3a's `bank_routes.go` under B3a's confirmed-tutor audience. Each sends `Cache-Control: no-store` and `Referrer-Policy: no-referrer`, and joins the audience table test. The typed client is regenerated with `pnpm api:generate`; no hand-written frontend file changes.
- **D9. Observability.** The events of the scope list, after the outcome.
  - **Fields:** `tutor_id`, `shared_task_id`, `bank`, `result_count`, `has_more`, `duration_ms`, `outcome` and `limit`.
  - **Never:** the query, its length, the Check answer, task text or a source name.

## Components, contracts and documents

- **Backend:**
  - the migration;
  - `queries/bank.sql` with the regenerated `internal/dbgen`;
  - `internal/domain` (`SharedTaskID`, `SharedTaskState`, `ReferenceSharedTask`, `ContextBankImport`, and the search and rate constants);
  - `internal/repositories/bank.go`;
  - `internal/services/bank` (`search.go`, `shared.go`, `check.go`, `structures.go`, `limits.go`);
  - `internal/services/files` (token kind, `shared_task_references.go`, the quota skip if not already null-safe);
  - `internal/api/bank_routes.go`;
  - `internal/schemas`;
  - `cmd/api` wiring of the settings.
- **Frontend:** the generated `schema.ts` only.
- **Documents:**
  - the "pending implementation in B3b" markers in `knowledge/specs/{homework,api,data-model,files,observability}.md` and the threat entries that name B3b at the cut (T-9 and T-50 are expected), each changed statement in `docs/` marked pending owner review;
  - this plan's committed copy;
  - under Q2 A, one changelog line in `knowledge/plans/task-bank.md` for criterion 6's cursor clause.
- **Contracts that change:**
  - the API: six routes;
  - the reference kinds and kind byte `8`;
  - the attachment contexts;
  - the search bounds as constructor settings.

## Verification tier and security trigger

**Standard tier, security trigger met.** The families are:

- answer-key visibility: no keys in search or the shared read, keys only through Solution, and `no-store`;
- uploads and downloads: `shared_task` minting and serving;
- rate limits and resource bounds (T-20).

Under ovc-verify, one fresh standard reviewer and one fresh security-profile reviewer review the complete diff before readiness. The task plan gets the owner's approval and no security planning review, under the pre-release rule B3a also uses.

## Threat mapping

| Threat | Effect | Criteria |
|---|---|---|
| T-9 | Affected: no key, correctness, explanation or points in search or the shared read; keys only through Solution | 3 |
| T-50 | Examined: the accepted residual stands; Check and Solution are rate limited and `no-store` | 3, 4 |
| T-20 | Affected: search rate, statement timeout and concurrency limit; Check and Solution rates | 4, 5 |
| T-27 | Affected: `shared_task` addresses; `no-referrer` and `no-store` on every bank route | 6 |
| T-18 | Affected: no record carries the query, its length, the Check answer or task text | 8 |
| T-5 | Affected: own-bank search returns only the caller's tasks, whatever the cursor | 2 |
| T-35 | Examined: operator pictures are served under generated names through the existing disposition rules | 6 |

## Observability

Events as in D9, at the levels of `observability.md`: DEBUG for `bank.searched` and `bank.checked`, WARNING for `bank.search_timed_out`, `bank.search_busy` and `bank.rate_limited`, and INFO for `bank.solution_read`. Evidence: `TestBankRecordsCarryNoContent` drives a search with a distinctive query, a Check with a distinctive answer and a Solution read. It asserts that no record holds the query, its length, the answer, a prompt, an option text, an explanation or a source name.

## Measurement needs

Search is the stage's heaviest read, under a 2 s timeout. So B3b carries a measurement test like B3a's.

- **The test.** `backend/internal/api/bank_search_measurement_test.go`, behind the build tag `bank_search_measurement`, with no `any`, binding values as quoted SQL literals.
- **What it seeds:**
  - 50,000 shared tasks (45,000 listed) across 3 subjects, 2 exams and 200 topics, with Russian prompts of realistic length;
  - one tutor with 10,000 own tasks;
  - ten other tutors with 2,000 each.
- **What it explains.** `EXPLAIN (ANALYZE, BUFFERS)` of:
  - the shared listing with no filter, with a topic filter and with a frequent and a rare `q`;
  - each one's total;
  - the own listing with a folder filter and with `q`;
  - the exam structure availability count.
- **Who runs it.** The owner, on the idle laptop through the main checkout's `tools/dev-env.sh`.
- **Where it is recorded.** `knowledge/analysis/bank-search-plans-<date>.md`, verbatim.

**Criterion:**

- a `q` predicate that matches a minority of rows uses the GIN index (`Bitmap Index Scan` on the `search` index);
- the own listing probes per tutor;
- no `Seq Scan` on `bank_tasks`;
- each statement takes under 500 ms, a quarter of the timeout.

A `Seq Scan` on `shared_tasks` is acceptable for any total or listing whose filter matches most rows, such as the unfiltered total or the total of a word in most prompts, as long as every statement stays under 500 ms; the record states each one with its selectivity (decided by the owner on 2026-12-06 after the first measurement showed the planner choosing a `Seq Scan` for a word in 90% of the listed tasks). A failing statement gets an index change before readiness and a new record.

## Acceptance criteria

Named tests live in `backend/internal/api/` unless noted, and pass in the change run and the merge gate.

1. **Audience.** `TestBankRoutesRefuseStudentsAndUnconfirmedTutors`, extended to the six routes, answers `401` without a token, `404` to a student and `403 email_not_verified` to an unconfirmed tutor. The audience table test lists them.
2. **Scope.**
   - `TestUnlistedSharedTasksAnswerLikeRandomIdentifiers`: the read, Check, Solution and a mint of an `unlisted` or `taken_down` task answer `404` with a random identifier's body, and neither search returns it.
   - `TestOwnBankSearchReturnsOnlyTheCallersTasks`: another tutor's cursor, folder and own tasks never appear (T-5).
   - Under Q2 A, a malformed, cross-bank or cross-filter cursor answers `422` at `body.cursor`.
3. **No keys.** `TestSharedBankResponsesCarryNoKeys` walks every block of a search answer and a shared read over all six question types. No `correct`, `accepted_answers`, `value`, `tolerance`, `scoring`, `explanation` or `points` field appears. Solution answers them, and every bank response carries `Cache-Control: no-store` and `Referrer-Policy: no-referrer`.
4. **Check and Solution.**
   - `TestBankCheckScoresWithoutStoring`: `correct` and `incorrect` for each automatically scored type, with `partial` answering `correct` only at full points.
   - A manual block answers `422` (`body.block_id`, `invalid`).
   - No row is written: row counts of every table holding submissions, answers and bank rows are unchanged, and the route runs in a read-only transaction.
   - `TestBankCheckAndSolutionRateLimits`: the 61st Check and the 31st Solution in a minute answer `429` with `Retry-After`, under the fake clock.
5. **Search bounds,** in `bank_search_test.go` under ADR-0009 item 14:
   - `TestABankSearchThatOutlivesItsStatementTimeoutAnswersBusy`, for each bank, holding the lock on its table: `503` with `Retry-After: 5`;
   - `TestAFifthConcurrentBankSearchAnswersBusyAfterItsQueueWait`;
   - `TestABankSearchTheClientAbortsEndsQuietly`;
   - `TestBankSearchRateLimit`: the 31st valid search answers `429`, and refused validations do not count.
6. **Downloads.** `TestSharedTaskPictureDownloads`:
   - a bound `bank_import` picture appears in search and the read under `image-<n>.<ext>` with an address;
   - serving answers that name in `Content-Disposition`;
   - after the task is set `unlisted` or `taken_down`, both mint and serve answer `404`;
   - no tutor's quota changes.

   `download_tokens_internal_test.go` covers kind byte `8`.
7. **Query parsing and paging.** `TestBankSearchQueryAndPaging` covers:
   - Russian word forms;
   - an exact number token;
   - `q` of 0 and 201 code points and a control character answering `422`;
   - a `q` with no lexeme answering `422` (`body.q`, `required`);
   - 20 per page with `next_cursor`, and `total` equal to the matches;
   - filters by node, part, line and block type;
   - a retired node answering `404`.
8. **Records.** `TestBankRecordsCarryNoContent` passes for search, Check and Solution (stage criterion 11 for B3b).
9. **Exam structures.** `TestBankExamStructures` checks the lines with names in both languages, `available` counting only listed shared tasks and the caller's own, and the `404`s.
10. **Migration.** `backend/internal/repositories/bank_shared_read_migration_test.go` proves the following and leaves the database as before:
    - up, then down on an empty bank;
    - down refused while a `shared_task` reference exists.
11. **Measurement.** The record exists and meets its criterion.
12. **Typed client.** `pnpm api:check` passes in CI.
13. **Gate.** The change run of every CI job passes, then the merge gate's `full` run.

## Files and order of work

1. **Schema and data access:**
   - the migration;
   - `queries/bank.sql`;
   - sqlc generate;
   - `internal/domain`;
   - `internal/repositories/bank.go`;
   - the migration test.
2. **Service:** `internal/services/bank/` search, shared read, Check, Solution, structures and limits.
3. **Files:** `download_tokens.go` and `shared_task_references.go`.
4. **Routes:** `bank_routes.go`, schemas and wiring, then `pnpm api:generate`.
5. **Tests:**
   - `bank_shared_read_test.go` (criteria 1–4, 6, 7 and 9);
   - `bank_search_test.go` (criterion 5);
   - the records test;
   - the measurement test.
6. **Documents:**
   - the markers;
   - this plan's committed copy;
   - the stage plan's changelog line;
   - after the owner's run, the measurement record.

`gofmt -w` and sqlc generate run through `tools/dev-env.sh`, and `pnpm api:generate` runs in `frontend/`. Markdown is edited by hand.

## Change checks

These checks run as a `change` dispatch of every CI job:

- backend checks and tests (migration, Go, SQL);
- frontend checks (`api:check`);
- documentation checks;
- Gitleaks.

The merge gate is a `full` run.

## Rendered-screen review

Not applicable: no page changes.

## Dependence on B3a

- **Sequential, not parallel.** B3b edits B3a's `queries/bank.sql`, `repositories/bank.go`, `services/bank`, `bank_routes.go`, `download_tokens.go`, the audience test and the records test. Its branch was cut from `7dec25c8`, after B3a merged, so the two never touched the same files at once.
- **B3a's answers** were each the recommended option, so the `search` column of `bank_tasks` comes with this change, B3a's service and routes stay B3a's, and `GET /bank/exam-structures` stays here.

## Known limitations

None expected when planned. The per-page reads of a search page were accepted at readiness and are recorded in `knowledge/reviews/slice-10-known-limitations.md` (see the implementation notes).

## Risks

- **Generated column immutability.** `jsonb_path_query_array` and `jsonb_to_tsvector` with a constant configuration are immutable, but the pinned PostgreSQL decides. D1's fallback is a one-statement immutable SQL function.
- **Search cost.** A frequent word against 45,000 tasks plus a total count could approach the timeout. The measurement criterion and a narrower total (counted only up to a cap, then `total_capped`) are the remedies. The second changes `api.md` and needs the owner.
- **A duplicated limiter.** The bank keeps a copy of chat's fixed-window limiter and slot pool. Extracting one shared helper would touch chat's tested code and is left out. A reviewer finding on it becomes a follow-up, not scope creep.
- **Fixture-only inserts** of shared tasks before B4. They live in `queries/bank.sql` because B4's import reuses them. No route or command calls them in B3b.
- **CI time.** Two new test files, sharing one harness setup per file, with the lock tests serialised inside their file as chat's are. All within ADR-0026's budget.

## Owner questions

- **Q1. Should B3b include `POST /bank/own/search`?**
  - **A (recommended):** yes. The bounds, the tsvector and the item-14 tests are one mechanism for both banks. B3a's plan already leaves "both search routes" to B3b.
  - **B:** no, the own search moves to B5a with its page. B3b then proves the bounds only on `shared_tasks`, and `bank_tasks` gets its column in B5a.
- **Q2. Criterion 6 says "a listing cursor outside the caller's scope answers `404`", while `api.md` answers `422` for a bad cursor. Which rule wins?**
  - **A (recommended):** follow `api.md`. A cursor holds only keyset values and a filter hash, so it carries no scope, and a bad cursor answers `422` at `body.cursor`. B3b's commit adds one changelog line to `task-bank.md` that rewrites the clause accordingly. T-5 is proven by own search returning only the caller's tasks whatever the cursor.
  - **B:** cursors name a task identifier that the server resolves within the caller's scope, answering `404` outside it. This changes `api.md`'s paging row in B3b and adds a lookup per page.
- **Q3. A `q` with no lexeme: before or after the rate count?**
  - **A (recommended):** before, as validation. It answers `422` and does not count, as `api.md` says ("counts toward the rate only once it passed validation"). It costs one cheap query outside the slot.
  - **B:** after, inside the slot and the timeout. It counts toward the rate, which `api.md` would then have to say.

## Implementation notes

Where the implementation goes beyond or differs from the text above:

- **Uploader rule:** the migration widens `attachments_retained_uploader` so a `bank_import` attachment may have no uploader, and adds `attachments_bank_import_without_uploader`, which keeps both `uploader_id` and `quota_tutor_id` null for that context, so nobody is charged.
- **Plan cache:** `LimitStatements` sets `plan_cache_mode = force_custom_plan` together with the local statement timeout, so the nullable filter predicates still plan against the GIN and B-tree indexes.
- **Response schema:** the shared read and the shared search items use a separate `BankSharedTask` response schema rather than the `BankTask` that D5 names.
- **Required dependencies:** `Scheduler` and `Monotonic` are required dependencies of the bank service; `New` panics without them.
- **Exam structures:** `available` matches a task on the exam, the subject and the line.
- **Uploads:** the upload route answers `404` for the `bank_import` context.
- **Solution:** the answer lists every block of the task, with only `block_id` for a block that is not a question.
- **Request bounds:** the search schema bounds `q` at `maxLength` 1000 before trimming and the code-point validation, and the cursor at `maxLength` 2048.
- **Audience test:** the confirmed-tutor audience criterion is covered by extending B3a's audience test to the new routes.
- **Lock holder:** the item-14 table holder of the bank search tests reuses chat's holder type and polling helpers.
- **Order of the reads:** the lexeme check runs in its own short read transaction before the rate; the node and folder scope checks run in a second read transaction after the rate, which gives the count back on `404`.
- **Cursor title bounds:** an own-bank cursor whose title is empty, longer than 800 bytes, not valid UTF-8 or holding a NUL byte answers `422 validation_failed` at `body.cursor`, matching the 1 to 800 byte check of `normalised_title`.
- **Search settings:** the zero `SearchSettings` means the defaults; any other value with a non-positive field panics at construction, instead of being replaced silently.
- **Per-page reads:** a search page reads node names and image descriptions per task inside the bounded transaction; this is recorded as a known limitation in `knowledge/reviews/slice-10-known-limitations.md`, carried to B5a.

## Owner decisions

Decided by the owner on 2026-12-05:

- **Q1 A:** `POST /bank/own/search` is in B3b, with the `search` column and GIN index of `bank_tasks`.
- **Q2 A:** a bad cursor answers `422 validation_failed` at `body.cursor`, as `api.md` says. B3b's commit adds one changelog line to `knowledge/plans/task-bank.md` that rewrites criterion 6's cursor clause accordingly.
- **Q3 A:** a `q` with no lexeme answers `422` (`body.q`, `required`) at validation, before the rate count.
