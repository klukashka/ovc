# Task plan: B3a, the own bank's data layer, service and routes (`feat/bank-own-tasks`)

Status: approved by the owner on 2026-12-05 with the answers under Owner decisions, each the recommended option. Written against `main` at `2846a223`, the merge of B2, and implemented on a branch cut from it. Every statement this change adds to `docs/` stays pending owner review.

- **Base:** `main` at `2846a223`, the merge of B2, which is the exact tree the facts below were checked on. Line references are rechecked only if `main` moves before the branch is cut.
- **Plan row:** B3a of the [task bank stage plan](task-bank.md#7-changes-in-order), revision 5. The row reads: "D1, D2 and D7 for the own bank: the task item kind, the taxonomy tables, `bank_task` references and downloads, the library's caps, export and purge batches". Its trigger is "met (authorization; uploads and downloads)", and it depends on B2. Its acceptance criterion is criterion 5 of section 8.

## Sources

- **Stage plan** `knowledge/plans/task-bank.md`, revision 5, approved by the owner on 2026-12-04. The relevant parts are D1, D2 and D7, section 5 ("Proposal 0009's B3"), section 6, the B3a row and criteria 5 and 11.
- **ADR-0027**, decisions on the own bank, readers and files. **ADR-0009** item 1, with the `bank_task` kind from B1.
- **B2's specifications** (on `main` since `2846a223`):
  - `knowledge/specs/data-model.md`: "Task bank" (bank node, exam structure, own-bank task), the attachment reference kinds, the quota charge and same-tutor rule, the purge table and the foreign-key index list. It says "B3a adds the taxonomy tables and `bank_tasks`".
  - `knowledge/specs/homework.md`: library contents and caps, "Taxonomy", "The own bank".
  - `knowledge/specs/api.md`: "Task bank", which covers who may call, the refusal order, `no-store`, rates, `BankTask` and the own-task rows of the route table.
  - `knowledge/specs/files.md`: task bank references, token version 2 kind byte `7`, serving, and the export's Bank tasks sheet and `bank_tasks` array.
  - `knowledge/specs/observability.md`: the `bank.*` events and `TestBankRecordsCarryNoContent`.
  - `knowledge/architecture/detailed.md`: the `internal/services/bank` module row.
- **Format** follows B1's task plan, `knowledge/plans/bank-b1-decisions.md`.

## Problem

B2 specifies the own bank, but nothing implements it:

- no taxonomy rows exist to file a task in;
- the library has no task kind;
- no reference kind lets an own task show a picture;
- the library's caps and block budget count only materials and templates;
- the export and the tutor purge know nothing of bank tasks.

Every later row (B3b, B3c, B4, B5a) builds on these tables and on the own bank's authorization.

## Outcome

One commit implements the own bank end to end through the real API and PostgreSQL:

- **Schema.** A migration creates the taxonomy tables and `bank_tasks`, and admits the `bank_task` reference kind.
- **Data access.** A repository wraps the new queries.
- **Service.** `internal/services/bank` creates, reads, saves, moves, duplicates and deletes own tasks within the caller's library, under the library's caps, block budget and write rate.
- **Routes.**
  - The confirmed-tutor bank routes for own tasks and the taxonomy tree.
  - `bank_task` download addresses: minted for the task's tutor, refused once the task is deleted.
- **Export.** The tutor's export gains the Bank tasks sheet and the `bank_tasks` array.
- **Purge.** The tutor purge removes the own bank in batches.

Shared tasks, search, Check, Solution, source links, copies, the basket, operator tooling and every page are later rows.

## Scope

**In B3a, under Q1 A:**

- **Tables:**
  - `bank_nodes` and `bank_exam_structures` (the latter under Q4 A);
  - `bank_tasks` without its `search` column (Q2 A);
  - `bank_task` added to `attachment_references.ref_kind`.
- **Routes** (all confirmed tutor):
  - `POST /bank/own/tasks` with `Idempotency-Key`;
  - `GET`, `PUT`, `PATCH` and `DELETE /bank/own/tasks/{id}`;
  - `POST /bank/own/tasks/{id}/duplicate`;
  - `GET /bank/nodes`.
- **Pictures:** an own task's prompt pictures are uploads of the `prompt_image` context, bound under the same-tutor rule and charged to the tutor as a `template` reference is.
- **Downloads:** `ref=bank_task:<id>` minting and serving, with token version 2 kind byte `7`.
- **Library limits:** the library's caps (10,000 own tasks, and 50,000 material, template and task rows in all) and the 64 MiB block budget count own tasks. Both stay constructor settings.
- **Folders:** a folder that holds an own task counts as non-empty for folder deletion.
- **Export:** the Bank tasks sheet and the `bank_tasks` array of the tutor's export, with the export invalidation that an own task's change needs under `files.md`.
- **Purge:** batches for `bank_task` references and charges, then `bank_tasks`, run before the library's batches.
- **Observability:** the events `bank.task.created`, `bank.task.saved`, `bank.task.deleted`, `bank.save_conflict`, and `bank.rate_limited` with `limit` `bank_writes`, plus `TestBankRecordsCarryNoContent` for them.
- **Status markers:** the "pending implementation in B3a" markers of the specifications and threat entries that B3a implements are reworded.

**Not in B3a:**

- **B3b:** `shared_tasks`, the `search` columns, GIN indexes and both search routes with their bounds, Check, Solution, `GET /bank/exam-structures`, and `shared_task` references.
- **B3c:** source links, copy keys, `link_from`, `bank_linked`, the basket and its purge batch, copies into templates and the own bank, «В мой банк», "Save to bank", builds and the Issue warning.
- **B4:** the `bank_import` context, staged pictures, tombstones, import runs and every `ovc-admin bank` command, `bank nodes` included.
- **B5a:**
  - the own bank's pages and the task editor;
  - the Library page's rows for tasks, so `GET /library` lists kind `task` only from B5a (Q3 A);
  - every rendered change.

## Facts the plan relies on (checked at `2846a223`)

- **Fact 1. Free numbers.** The last migration on `main` is `backend/migrations/00051_lessons_open_by_card.sql`, so B3a takes `00052` if it is still free at its cut. The last reference kind byte is `6` (`review_item`), so `7` is free, and B2 assigns it to `bank_task` in `files.md`.
- **Fact 2. Reference kinds are a check constraint.**
  - `attachment_references_ref_kind_check` lists the kinds (`00002_accounts.sql:120`), and `00036_lesson_materials.sql:5-7` widens it by drop and re-add.
  - `00038_homework_issues.sql:111` adds a second, narrower constraint for `issue_snapshot`.
  - B3a widens the first in the same way and adds `bank_task`.
- **Fact 3. Services may import services.**
  - `internal/conventions/architecture_test.go` matches the `internal/services` row by prefix (`:68`, `:78`), so `internal/services/bank` falls under that row and may import `internal/services/library`. Only `internal/services/chat` has an extra rule (`:160`).
  - `knowledge/architecture/detailed.md` notes `internal/services/export` the same way (the sentence after the package layers' introduction).
  - So B3a adds no package layers row, only the same one-sentence note for `internal/services/bank`. That meets the stage plan's "package layers rows … added by the changes that create those packages", because the table's existing row covers it.
- **Fact 4. Purge order.** `internal/services/tutoring/deletion.go:559-560` concatenates the homework and library `TutorSteps`, and `internal/services/library/purge.go:20-23` orders the library's steps. B2's purge table puts the bank's batches before the library batches. The `bank_tasks.folder_id` foreign key also needs the tasks gone before `foldersBatch`.
- **Fact 5. Library internals B3a reuses.**
  - `internal/services/library/templates.go` holds `prepareContent` (`:110`), the cap and budget checks (`:473`, `:488`), the image reference planning (`:499-:623`) and the save reservation (`:316`).
  - `library.go` holds `write`, `lockTutor`, `reserveWrite` and `release` (`:104-:228`), and `ReleaseReferences` (`:269`), which homework already calls.
  - `folders.go:161-185` refuses to delete a folder with contents through `repos.Library.FolderHasContents`.
- **Fact 6. Downloads.** `internal/services/files/download_tokens.go:48-56` maps reference kinds to kind bytes and lists the version-2 kinds. Per-kind authorization lives in `*_references.go`, for example `template_references.go`.
- **Fact 7. The typed client is generated.** `pnpm api:generate` rewrites `frontend/src/lib/api/schema.ts` from `go run ./cmd/api openapi`, and `api:check` fails when the committed file differs (`docs/development.md:101`). Today the frontend's `LibraryItem.kind` is `"material" | "template"` (`schema.ts:2149`).
- **Fact 8. Records tests.** Each area has a `Test…RecordsCarryNoContent`, for example `internal/api/templates_test.go:673` and `library_test.go:564`. `observability.md` names `TestBankRecordsCarryNoContent` for the bank.
- **Fact 9. Threat entries naming B3a.** On `main`, T-5, T-27, T-34 and T-48 say "pending implementation in B3a" for parts of their controls (`docs/threat-model.md:54`, `:76`, `:83`, `:97`).

## Decisions

- **D1. One migration, `00052_bank_own_tasks.sql`.**
  - **`bank_nodes`,** exactly as `data-model.md` specifies:
    - checks on `kind`, the slug pattern and the names' lengths;
    - unique `(kind, parent_id, slug)` `NULLS NOT DISTINCT`;
    - `parent_id` and `exam_id` reference `bank_nodes(id)` `ON DELETE RESTRICT`;
    - a check that a subject and an exam have no parent, that a section's parent is a subject and a topic's parent a section, enforced by the service where a check cannot see the parent's kind;
    - an index on `parent_id`.
  - **`bank_exam_structures`** under Q4 A, with primary key `(exam_id, subject_id, line)`, checks on `part` and `count`, and a non-empty `topic_ids`.
  - **`bank_tasks`,** with every column of `data-model.md` except `search` (Q2 A):
    - checks on the title's length, `part` 1–3 and `line` 1–40 only with an exam, and the block count 1–10 while not deleted;
    - unique `(id, tutor_id)` and unique `(tutor_id, create_key)` where not null;
    - composite folder key `(folder_id, tutor_id)` against `folders(id, tutor_id)`, as for materials;
    - node keys `ON DELETE RESTRICT`.
  - **`bank_tasks` indexes:**
    - those of templates where `deleted_at` is null;
    - `(tutor_id, normalised_title, id)`;
    - `(tutor_id, subject_id, section_id, topic_id)`;
    - the budget's partial `(tutor_id) INCLUDE (blocks_bytes)` where `deleted_at` is null;
    - `folder_id`, as the foreign-key index list requires.
  - **Reference kinds:** the `ref_kind` check is widened to `bank_task`, as fact 2 describes.
  - **Down** drops the tables and narrows the check back. It fails while `bank_task` references exist, which the migration test asserts, as the library rollback test does. The migration holds no comment (goose markers only).
- **D2. Queries and repository.**
  - **`backend/queries/bank.sql`** (new) holds:
    - the node tree read and node insert;
    - the task insert, read, save with `version` and `save_id`, move, soft delete, duplicate and replay of a `create_key`;
    - the cap counts and the budget sum;
    - the purge batch selects.
  - **`backend/queries/library.sql`** changes:
    - its row-cap count and budget sum add `bank_tasks`;
    - `FolderHasContents` adds `bank_tasks` that are not deleted.
  - **`BankRepo`** is registered in `repositories.Repositories`. The node insert exists for B4's `ovc-admin bank nodes` and for test fixtures. No route writes nodes.
- **D3. The service, `internal/services/bank`.**
  - **Writes** go through the library service's transaction, profile lock, write reservation and release helpers. Those are exported from `internal/services/library` as needed, with no behaviour change to templates. Saves reserve as template saves do.
  - **Structural rules and completeness** come from the template rules (`prepareContent`, refactored to take the item kind only where its output differs).
  - **Place validation** follows homework.md's "Taxonomy": the section and topic under the subject, an exam-scoped section matching the exam, part and line only with an exam, and a retired node refused for a new filing.
  - **Refusals** are as `api.md` orders them, `404` with the body of a random identifier for any identifier outside the caller's library.
  - Deleting follows homework.md's "Deleting".
- **D4. Routes, schemas and the audience.**
  - **Placement:** `internal/api/bank_routes.go` registers the routes above; the schemas sit in `internal/schemas`.
  - **Audience:** a new authenticated audience "confirmed tutor" answers `404` to a student and `403 email_not_verified` to an unconfirmed tutor, and joins the audience table test.
  - **Headers:** every bank route sends `Cache-Control: no-store` and `Referrer-Policy: no-referrer`.
  - **`BankTask` for an own task** carries `source_names` as an empty list until B3c adds links.
  - **The typed client** is regenerated with `pnpm api:generate`, and no hand-written frontend file changes.
- **D5. Downloads.**
  - **Token and reference:** `download_tokens.go` gains `{domain.ReferenceBankTask, 7}`. A new `internal/services/files/bank_task_references.go` mints for the task's tutor while the task is not deleted. Serving re-checks the reference row and that the task is not deleted, with every refusal the same `404`.
  - **Picture binding:** the same-tutor rule binds only the tutor's own `library` and `prompt_image` uploads. Operator pictures arrive with B3c's copies.
- **D6. Export.** The tutor export's source, tables, data and views gain own tasks that are not deleted: the Bank tasks sheet (title, folder path, place, block count, source names) and `data.json`'s `bank_tasks`.
  - **Files:** task pictures are listed under `files/bank/`.
  - **Basket:** the Basket sheet and `bank_basket` come with B3c's table.
  - **Invalidation:** an own task's change invalidates the tutor's export exactly where a template's change does today.
  - **Conventions:** the export conventions tests (`TestTutorSheetColumnsProjectTutorFields`, `TestTutorExportSchemasEmbedOnlyTheirPinnedRouteSchemas`) cover the new sheet and schema.
- **D7. Purge.** `bank.Purge.TutorSteps` returns:
  - the `bank_task` references batch, which removes references and charges and queues each file's deletion with its last reference through `ReleaseReferences`;
  - then the tasks batch, 500 rows each, locking the tutor's profile first.

  `tutoring/deletion.go` runs these steps before the library's steps.
- **D8. Observability.** The events of the scope list are logged after commit with `tutor_id`, `bank_task_id`, `block_count`, `references_added`, `references_removed` and `limit`, never a title or task text.

## Components, contracts and documents

- **Backend:**
  - one migration;
  - `queries/bank.sql` and `queries/library.sql`, with the regenerated `internal/dbgen`;
  - `internal/domain` (`BankTaskID`, `BankNodeID`, `BankNodeKind`, `ReferenceBankTask`);
  - `internal/repositories`;
  - a new `internal/services/bank`;
  - `internal/services/library` (exported helpers, caps, budget, folder contents);
  - `internal/services/files` (token kind, `bank_task` references);
  - `internal/services/export`;
  - `internal/services/tutoring/deletion.go`;
  - `internal/api` (routes, audience, wiring);
  - `cmd/api` wiring.
- **Frontend:** the generated `schema.ts` only.
- **Documents:**
  - `knowledge/architecture/detailed.md`: the one-sentence package-layers note of fact 3;
  - the specifications' and threat entries' "pending implementation in B3a" markers for what B3a implements, in `knowledge/specs/{data-model,homework,api,files,observability}.md` and `docs/threat-model.md` T-5, T-27, T-34 and T-48, each changed statement in `docs/` marked pending owner review;
  - this plan, committed as `knowledge/plans/bank-b3a-own-tasks.md`;
  - under Q3 A, one changelog line in `knowledge/plans/task-bank.md` for the basket purge criterion and the library listing timing.
- **Contracts that change:**
  - the API: new routes and the confirmed-tutor audience;
  - the attachment reference kinds and token kind byte `7`;
  - the tutor export's contents;
  - the library's caps and budget, now shared with own tasks.

## Verification tier and security trigger

**Standard tier, security trigger met.** The families are:

- server-side authorization and relationship scope: own tasks resolved within the caller's library, the confirmed-tutor audience;
- uploads and downloads: `bank_task` minting, serving and binding.

Both are pre-release families, so under ovc-verify one fresh standard reviewer and one fresh security-profile reviewer review the complete diff before readiness. Under the pre-release rule this task plan gets no security-profile planning review; the owner's approval suffices. The plan touches no answer-key visibility: own tasks are the tutor's own keys, answered as a template read answers them.

## Threat mapping

| Threat | Effect | Criteria |
|---|---|---|
| T-5 | Affected: own tasks, folders and download mints resolved within the caller's library; a second tutor gets `404` | 2, 5 |
| T-20 | Affected: the library's caps and block budget now include own tasks | 4 |
| T-27 | Affected: `bank_task` addresses, `no-referrer` on bank routes | 5 |
| T-34 | Affected: the tutor purge removes own tasks, their references and charges | 7 |
| T-48 | Affected: the export holds only the caller's own tasks | 6 |
| T-18 | Affected: `bank.*` records carry no title or task text | 8 |

T-5, T-27, T-34 and T-48 have their B3a markers reworded (fact 9). T-20 and T-18 change no text unless their entries name B3a at the cut.

## Observability

Events as in D8, with their fields; INFO for created and deleted, DEBUG for saved and the conflict, WARNING for the rate limit. Evidence: `TestBankRecordsCarryNoContent` drives each B3a event and asserts that no record holds the title, a prompt, an option text, an explanation or a key.

## Measurement needs

B3a adds a table that the library's hottest reads now consult: the row cap and budget under the profile lock on every library write, and folder contents on deletion. The own task reads are new. So B3a carries a measurement test like change 1's.

- **The test.** `backend/internal/api/bank_own_measurement_test.go`, behind the build tag `bank_own_measurement`, with no `any`, binding values as quoted SQL literals as `students_lessons_measurement_test.go` does.
- **What it seeds.** One tutor with 10,000 own tasks, 2,000 templates and 1,000 folders. Ten other tutors with 2,000 tasks each.
- **What it explains.** `EXPLAIN (ANALYZE, BUFFERS)` of:
  - the row-cap count;
  - the budget sum;
  - `FolderHasContents`;
  - the own task read by identifier and tutor;
  - the save's versioned update;
  - the purge batch select.
- **Who runs it.** The owner, on the idle laptop through the main checkout's `tools/dev-env.sh`. The guard refuses local checks to agents.
- **Where it is recorded.** `knowledge/analysis/bank-own-tasks-plans-<date>.md`, with each plan line verbatim, the load and the setup.

**Criterion:** no `Seq Scan` on `bank_tasks` in any of them, an index-only scan on the budget's partial index, and per-tutor probes for the counts. If a statement fails it, the change adds or changes an index before readiness and the run is repeated as a new record.

## Acceptance criteria

The named tests live in `backend/internal/api/` unless noted, and pass in the change run and the merge gate.

1. **Validation.** `TestOwnBankTaskRefusesBadBlockCountsAndPlaces` answers `422 validation_failed` at the field for each of these:
   - 0 or 11 blocks;
   - a missing subject, section or topic;
   - a section of another subject;
   - a topic outside its section;
   - an exam-scoped section with another exam;
   - a part or line without an exam.

   A retired node answers as `api.md`'s create row says.
2. **Another tutor's library.**
   - `TestOwnBankTasksAreInvisibleToAnotherTutor`: each route on another tutor's task (`GET`, `PUT`, `PATCH`, duplicate, `DELETE`), a `folder_id` of another tutor, and a `bank_task:<id>` mint all answer `404` with the same body as a random identifier.
   - `TestBankRoutesRefuseStudentsAndUnconfirmedTutors`: `401` without a token, `404` to a student, `403 email_not_verified` to an unconfirmed tutor.
   - The audience table test lists every new route.
3. **Lifecycle.** `TestOwnBankTaskLifecycle` shows:
   - create with `Idempotency-Key` replay;
   - read with keys, `problems` and `ready`;
   - a versioned save and a `save_id` replay;
   - `409 conflict` on a stale `version`;
   - move, duplicate, and a repeated `DELETE` answering `204`;
   - a deleted task answering `404` to `GET`;
   - every response carrying `Cache-Control: no-store` and `Referrer-Policy: no-referrer`.
4. **Caps and budget.** With small constructor settings, `TestOwnBankTasksShareTheLibraryCapsAndBudget` refuses with `422` (`body`, `too_many`):
   - a task past the own-task cap;
   - a template past the shared row cap that tasks filled;
   - a save past the shared block budget.

   A folder holding a task is refused for deletion as a non-empty folder.
5. **Downloads.** `TestOwnBankTaskPictureDownloads` shows:
   - a `prompt_image` upload bound in a task and charged to the tutor;
   - its `bank_task` address served to the tutor;
   - the address refused with `404` once the task is deleted;
   - a block naming another tutor's attachment answering `404`.

   `download_tokens_internal_test.go` covers kind byte `7`.
6. **Export.** `TestTutorExportHoldsOwnBankTasks`: the tutor's export holds the Bank tasks sheet and `bank_tasks` with keys, and another tutor's export holds none of them. The export conventions tests pass with the new sheet.
7. **Purge.** `TestTutorPurgeRemovesOwnBank`: after a tutor's purge, no `bank_tasks` row and no `bank_task` reference or charge of theirs remains, and a file referenced only by their task is queued for deletion.
8. **Records.** `TestBankRecordsCarryNoContent` passes for B3a's events.
9. **Migration.** `backend/internal/repositories/bank_own_tasks_migration_test.go` shows:
   - up, then down on an empty bank;
   - down refused while a `bank_task` reference exists;
   - the database left as before.
10. **Measurement.** The record of the measurement section exists and meets its criterion.
11. **Typed client.** `pnpm api:check` passes on the committed `schema.ts`, in CI.
12. **Gate.** The change run of every CI job passes, then the merge gate's `full` run.

## Files and order of work

1. **Schema and data access:**
   - `backend/migrations/00052_bank_own_tasks.sql`;
   - `backend/queries/bank.sql` and `backend/queries/library.sql`;
   - sqlc generate into `backend/internal/dbgen/`;
   - `backend/internal/domain/bank.go` and `files.go`;
   - `backend/internal/repositories/bank.go`, `store.go` and `library.go`;
   - the migration test.
2. **Service:**
   - `backend/internal/services/bank/` (`bank.go`, `tasks.go`, `taxonomy.go`, `purge.go`);
   - the exported helpers and the cap, budget and folder changes in `backend/internal/services/library/`.
3. **Files:** `download_tokens.go` and `bank_task_references.go` in `backend/internal/services/files/`.
4. **Routes:**
   - `backend/internal/api/bank_routes.go`;
   - the audience, schemas in `backend/internal/schemas/`;
   - wiring in `backend/internal/api` and `backend/cmd/api`;
   - then `pnpm api:generate` for `frontend/src/lib/api/schema.ts`.
5. **Export and purge:** `backend/internal/services/export/` and `backend/internal/services/tutoring/deletion.go`.
6. **Tests:**
   - `backend/internal/api/bank_own_tasks_test.go` (criteria 1–5 and 8);
   - `export_content_tutor_test.go` (criterion 6);
   - a bank purge test beside `deletion_effects_test.go` (criterion 7);
   - the measurement test.
7. **Documents:**
   - the markers and the package-layers note;
   - this plan's committed copy;
   - the stage plan's changelog line;
   - after the owner's run, the measurement record.

`gofmt -w` and sqlc generate run through `tools/dev-env.sh`, and `pnpm api:generate` runs in `frontend/`. No other formatter runs, and Markdown is edited by hand.

## Change checks

From `docs/development.md`'s table:

- the backend checks and tests, for the migration, Go and SQL;
- the frontend checks, for `api:check` of the generated client;
- the documentation checks;
- Gitleaks.

A `change` dispatch of every CI job runs them, and the merge gate is a `full` run.

## Rendered-screen review

Not applicable: no rendered page changes. The generated client changes no screen, and the library page lists no task until B5a under Q3 A.

## Known limitations

None expected. Search over own tasks is deliberately B3b (Q2), and the basket purge is B3c (Q3). Neither is a limitation of B3a's own contracts.

## Risks

- **Library regressions.** Shared caps and budget touch every template write. The existing library and template tests run unchanged, and criterion 4 covers the sharing.
- **Refactoring the template rules for reuse** could change template behaviour. The rule is to export, not rewrite: the template tests stay green with no edits to their assertions.
- **The migration's downgrade** with references. Criterion 9 proves it.
- **Seeding the taxonomy before B4.** The local stack has no nodes until B4's `ovc-admin bank nodes`. B5a's rendered review needs them, so B5a's task plan settles it (seeded through B4, or a development seeding step). B3a's tests seed through the repository.
- **CI time.** One new test file of integration tests. It is consolidated into few database setups, within ADR-0026's budget.

## Owner decisions

The owner answered all four questions on 2026-12-05 as multiple-choice questions, each with the recommended option A.

- **Q1. What does B3a cover?**
  - **A (recommended, chosen):** the stage plan's row in full: the data layer (migration, queries, repository), the own bank's service and routes, `GET /bank/nodes`, `bank_task` downloads, the shared caps and budget, export and purge. The row's trigger families (authorization, uploads and downloads) exist only through routes and downloads.
  - **B:** only the data layer, meaning the migration, queries, repositories and purge batches. The service, routes, downloads and export move to B3b, which then carries both the own bank and the shared bank's reads, with a stage plan changelog line.
- **Q2. When do `bank_tasks` get their `search` column and GIN index?**
  - **A (recommended, chosen):** in B3b, with the search routes, their bounds, their tests and the measurement of the search statement. B3a creates no column that nothing reads. Adding a stored generated column later rewrites a table that holds no production data.
  - **B:** in B3a, with the table as `data-model.md` lists it. The column and its immutable text-extraction expression are then written and measured before anything uses them.
- **Q3. The stage plan's criterion 5 says that a tutor's purge removes "their own bank's tasks, basket and `bank_task` references", and that `GET /library` lists tasks. But `data-model.md` adds the basket in B3c, and the Library's task rows are designed with B5a. How should B3a handle this?**
  - **A (recommended, chosen):**
    - B3a proves the purge of tasks and references, and B3c proves the basket's purge with its table;
    - `GET /library` lists kind `task` from B5a, together with the Library's task rows, so no screen receives a kind it cannot render;
    - B3a's commit adds one changelog line to `task-bank.md` for both.
  - **B:** B3a creates an unused basket table to meet criterion 5 as written, and lists tasks in `GET /library` now with a minimal Library row. That adds a frontend change with a rendered-screen review to B3a.
- **Q4. Where does `bank_exam_structures` go?**
  - **A (recommended, chosen):** in B3a, with `bank_nodes`, as the taxonomy tables `data-model.md` assigns to B3a. No route reads it before B3b's `GET /bank/exam-structures`.
  - **B:** in B3c, with the full variant that uses it.

## Implementation notes

Where the implementation differs from the wording above, pending owner review:

- **Audience.** The routes use the existing `tutor` audience, whose rule is already the one D4 describes (`404` to a student, `403 email_not_verified` to an unconfirmed tutor), instead of a second audience with the same rule; the owner chose this on 2026-12-05. The audience table test is unchanged, and the wrong-role tests cover every new route.
- **Budget index.** The budget's partial index is `(tutor_id) INCLUDE (blocks_bytes, id)`, so that a save's sum without its own task, which filters on `id`, can stay an index-only scan as the measurement criterion asks.
- **Duplicate record.** A duplicate within the own bank records `bank.copied` with `source` `own` and `target` `bank`, as the observability specification names it, instead of a second `bank.task.created`.
- **Export folders.** Files of own tasks go under `files/bank/`; a file that a template, material, lesson or message of the same export also references stays in that item's folder, because each archived file has one entry.
- **Columns.** `bank_tasks` also holds `max_points`, written by every save as for templates.
- **Cap count index.** The first measurement, on 2026-12-05, found a `Seq Scan` on `bank_tasks` for the row-cap count, because the `(tutor_id, id)` index lacked `deleted_at`, which the count of live tasks reads. The index now includes `deleted_at`, and the measurement vacuums the seeded tables before it explains, so that the visibility map is set as autovacuum leaves it on a steady table.
- **Refusal order.** A create or save whose body has both a structural `422` error and an attachment outside the tutor's scope answers the `422`, because the references are planned after the blocks and the place are checked, as for templates; the owner accepted this order on 2026-12-05.
- **Export reads.** The export reads each own task with about five statements; the owner carried batching them into B3b, recorded in the slice 10 known limitations.
