# Task plan: B3c, source links, copies, the basket and variants (`feat/bank-copies` and `feat/bank-basket`)

Status: approved by the owner on 2026-12-05 with the answers under Owner decisions, each the recommended option, which split B3c into B3c-a and B3c-b. Written against `main` at `7dec25c8`, the merge of B3a. Implementation starts on a branch cut from `main` once B3b has merged, because B3c needs B3b's `shared_tasks` table and `shared_task` references; the facts below that concern B3b's tables come from B2's specifications and are rechecked at the cut. Every statement this change adds to `docs/` stays pending owner review.

- **Plan row:** B3c of the [task bank stage plan](task-bank.md#7-changes-in-order). The row reads: "D4 to D6 and D7's binding and retention: source links and their survival through autosave, removal and duplication, copies into both banks and templates with their operator files, the basket, variant building, the Issue warning's key and fingerprint". Its trigger is "met (answer-key visibility; authorization; uploads and downloads)", and it depends on B3b. Its acceptance criterion is criterion 7 of section 8, together with criterion 5's purge of the basket, which B3a's task plan moved to B3c.
- **Takedown** is not in B3c: the ordinary and legal takedown commands, tombstones and restore are B4's (D9). B3c implements only what a copy does against a task's state: the `FOR SHARE` lock, the `listed` re-check and the `409` for a held link to a legally taken-down task.

## Sources

- **Stage plan** `knowledge/plans/task-bank.md`: D4 to D7 and D10, section 5 ("Proposal 0009's B3"), the B3c row, criteria 5 and 7, the risks, and the B3a changelog line.
- **ADR-0027** decisions 4 to 6 and 9. **ADR-0009** item 1 with the `shared_task` kind.
- **B2's specifications** on `main`:
  - `knowledge/specs/homework.md`, "Task bank": "Source links", "The Issue warning", "The basket and variants", "Copies" and "Takedown effects" (the last for the copy's locks only);
  - `knowledge/specs/api.md`, "Task bank": the refusal order, server-side copy limits, the denial table sentence and the rows for copy, basket, build, bank-picks, save-to-bank and bank-warning, and `link_from` on template and own-task saves;
  - `knowledge/specs/data-model.md`: "Bank source link", "Bank copy key", "Bank basket entry", the purge table row and the foreign-key index list;
  - `knowledge/specs/files.md`: task bank references (operator files, retention), export entries and the Basket sheet and `bank_basket` array;
  - `knowledge/specs/observability.md`: the `bank.*` events and `TestBankRecordsCarryNoContent`;
  - `docs/threat-model.md`: T-50 and T-51, which name B3c.
- **B3a's task plan** `knowledge/plans/bank-b3a-own-tasks.md` for the format and the own bank's service.

## Problem

After B3b a tutor can read and search the shared bank, but cannot use a shared task:

- no path copies a shared or own task into a template or the own bank;
- nothing records which blocks came from the shared bank, so a later legal takedown (B4) could not find the copies, and nothing warns the tutor when a copied key is still the answer;
- the basket and variant building do not exist;
- an operator picture shown by a copy has no rule binding it to the copy and no rule keeping it in storage while any copy shows it.

## Outcome

Two changes under Q1 A, B3c-a and then B3c-b, implement through the real API, worker and PostgreSQL:

- **Source links and copy keys** held by block, kept through every save, removal, re-addition and duplicate, dropped at issuing.
- **Copies:**
  - shared or own tasks into a template (`bank-picks`);
  - a shared task into the own bank («В мой банк»);
  - a template block into the own bank ("Save to bank");
  - variant builds from the basket, by draw or as a full variant.

  Each copy is server-side, gives fresh identifiers, binds the pictures it shows and keeps one link per copied shared block.
- **The basket** with its routes, export sheet and purge batch.
- **The Issue warning** route.
- **Operator files:** binding only through a server-side copy, and retention while any reference remains.
- **The worker job** `bank.link_expiry`.

## Scope

**In B3c (all routes are confirmed-tutor bank routes):**

- **Tables:** `bank_source_links`, `bank_copy_keys` and `bank_basket_entries`, as `data-model.md` specifies, with the partial index on `removed_at` and the foreign-key indexes the index list names.
- **Saves:**
  - `link_from` on a block of a template save (`PUT /library/templates/{id}`) and an own-task create and save;
  - `bank_linked` and `source_name` on the tutor schema of template and own-task blocks;
  - link marking on removal and re-addition, and links copied on template and own-task duplicates.
- **Routes:**
  - `POST /bank/shared/tasks/{id}/copy`;
  - `GET`, `POST`, `PATCH` and `DELETE /bank/basket`;
  - `DELETE /bank/basket/{entry_id}`;
  - `POST /bank/basket/build` with `Idempotency-Key`;
  - `POST /bank/templates/{id}/bank-picks`;
  - `POST /bank/templates/{id}/blocks/{block_id}/save-to-bank`;
  - `GET /bank/templates/{id}/bank-warning`.
- **Files:** a save naming an operator file the item does not already reference answers `404`, as any unreferenced foreign file does today. Removing a reference queues storage deletion only when no reference remains. Operator pictures keep their generated names in copies, snapshots, downloads and export entries.
- **Issuing:** the snapshot holds no link. The answer-key contract test's student key sets stay unchanged.
- **Export:** the Basket sheet and the `bank_basket` array. The Bank tasks sheet gains the source names of linked blocks, already specified.
- **Purge:** basket entries, then source links with their copy keys, at the head of the bank's purge steps.
- **Worker:** `bank.link_expiry`, deleting links removed more than 30 days ago in batches of 500.
- **Observability:** `bank.copied` for every copy path, `bank.basket.changed`, `bank.basket_built`, `bank.build_refused` and the job's `job.run`, with `TestBankRecordsCarryNoContent` extended to copies and builds.
- **Status markers:** the "pending implementation in B3c" markers of the specifications and of T-50 and T-51 that B3c implements are reworded.

**Not in B3c:**

- **B4:** the `bank_import` context, staged pictures and `bank.picture_move`, tombstones, import runs, takedown and restore, and every `ovc-admin bank` command. B3c's tests create shared tasks, operator attachments and their `shared_task` references with SQL fixtures, and mark a task taken down the same way.
- **B5a and B5b:** every page. `GET /library` listing kind `task` stays with B5a.
- **B6:** the builder's per-block Duplicate sending `link_from`.

## Facts the plan relies on (checked at `7dec25c8`)

- **Fact 1. Free numbers.** The last migration is `00052_bank_own_tasks.sql`. B3b adds at least one, so B3c takes the next free number at its cut. `shared_tasks`, the `shared_task` reference kind and the `bank_import` context do not exist yet (they come with B3b and B4).
- **Fact 2. Template saves.**
  - `SaveTemplate` (`internal/services/library/templates.go:241`) runs a lock-and-reserve transaction, then a second transaction: `LockTemplate`, the version check, `PrepareContent` (`:284`), `planReferences` (`:288`), `refuseBeyondBudget` (`:292`), the save, and `applyReferences` (`:652`).
  - `schemas.TemplateBlockInput` (`internal/schemas/templates.go:15-32`) has no per-block extra field. `blocksOf` (`internal/api/template_routes.go:193`) copies it field by field into `domain.TemplateBlock`, which is what the template stores and the snapshot copies.
  - So `link_from` must stay outside `domain.TemplateBlock`, or it would be stored and issued.
  - Own-task saves reuse `TemplateBlockInput` (`internal/schemas/bank.go:68`, `:80`).
- **Fact 3. Identifiers.** `domain.CheckTemplateBlocks` (`internal/domain/templates.go:212`) requires UUIDv4 block and option identifiers, unique across the whole template (option identifiers too). It refuses more than `TemplateMaxBlocks` (100).
- **Fact 4. Duplicates** copy blocks byte for byte, so identifiers are kept, and copy the references without a charge: `DuplicateTemplate` (`templates.go:394`) and `DuplicateTask` (`internal/services/bank/tasks.go:310`). Links copied under the kept block identifiers therefore stay correct.
- **Fact 5. Issuing.**
  - `snapshotOf` (`internal/services/homework/snapshot.go:30`) copies each block, gives every option a fresh identifier and collects the pictures and materials.
  - `issuing.go:121-150` requires every snapshot file to be referenced by the template (`snapshot.go:85`) and adds `issue_snapshot` references without a charge.
  - The snapshot never reads links, so dropping links at issuing needs no code, only tests. `TestAnswerKeyContract` (`internal/api/submission_contract_test.go:369`) holds the student key sets.
- **Fact 6. Retention already holds by reference.**
  - `release.attachments` (`internal/services/library/library.go:238`) releases charges and marks an attachment deleted only when no `attachment_references` row remains (`ReleaseUnreferencedCharges`, `MarkUnreferencedAttachmentsDeleted`, `queries/messages.sql:286`, `:302`), then queues `storage_delete`.
  - An operator picture keeps its `shared_task` reference while the shared task exists, so removing a template's reference queues nothing. B3c proves this with tests and changes the release only if a test shows a gap.
- **Fact 7. Names.** A download's name is the attachment row's `Filename` (`internal/services/files/downloads.go:312`), and an export entry's is built from the same original name (`internal/exportformat/names.go:49`). Copies share the attachment, so an operator picture stored under its generated name keeps it everywhere without code in B3c.
- **Fact 8. Scoring.** `domain.ScoreSingleChoice`, `ScoreMultipleChoice`, `ScoreShortText` and `ScoreShortNumber` (`internal/domain/homework.go:85-145`) return `AutoScore{Points, Correct}`. The Issue warning scores the stored key against the current block with these.
- **Fact 9. Random source.** `core.RandomSource` (`internal/core/random.go:11`) is an `io.Reader`, already injected into the bank service (`cmd/internal/startup/compose.go:126`). Draws use it, and tests pass a seeded reader.
- **Fact 10. Locks.** `LockConfirmedTutor` (`library.go:109`) takes the credentials and the tutor profile. The lock order in `knowledge/specs/accounts.md:373` places shared tasks after review revisions and before attachments.
- **Fact 11. Worker jobs** are `worker.Job{Name, Every, Run}` (`internal/worker/worker.go:42`), registered in `compose.go:317-340`. Batches of 500 follow `outbox.Service.Cleanup` (`internal/services/outbox/outbox.go:133`).
- **Fact 12. Purge.** `internal/services/tutoring/deletion.go:560-567` runs homework, then bank, then library steps. The bank's steps (`internal/services/bank/purge.go:19-20`) are references and then tasks.
- **Fact 13. Limits.**
  - The library's write rate (`domain.LibraryWritesPerHour`, `library.go:174`) and the template save limits (`templates.go:318`) exist.
  - The 1 MiB body is the API's global request limit (`internal/api/server.go:32`), not a service check. A build therefore needs its own check of the encoded block JSON against 1 MiB.

## Decisions

- **D1. One migration.**
  - `bank_source_links` with primary key `(item_kind, item_id, block_id)`, a check on `item_kind` (`template`, `bank_task`), `tutor_id` referencing the tutor profile, `shared_task_id` referencing `shared_tasks(id)` `ON DELETE RESTRICT` with an index, `removed_at` with a partial index where not null, and `created_at`.
  - `bank_copy_keys` keyed and cascading from its link, with `key` (`jsonb`) and `fingerprint` (32 bytes).
  - `bank_basket_entries` with the xor check, unique `(tutor_id, position)` deferrable so a reorder can renumber in one statement, unique per tutor and task, the composite foreign key for own tasks, and `ON DELETE CASCADE` for shared tasks.
  - The down migration refuses while any row exists, as B3a's does.
- **D2. Links stay outside the stored block.**
  - `TemplateBlockInput` gains an optional request-only `link_from`. `blocksOf` and the bank's mapping split it into a side list of `(block_id, link_from)`, and `domain.TemplateBlock` does not change.
  - The tutor schemas of a template and an own task gain `bank_linked` and `source_name`, computed from the links at read time and never stored in the blocks.
  - No student schema changes, which `TestAnswerKeyContract` and `TestTemplateStudentViewAllowlist` keep proving.
- **D3. The library reaches links through an interface.**
  - `internal/services/library` defines a narrow `SourceLinks` interface, called inside the save's second transaction after `PrepareContent`: reconcile the item's links with the saved block identifiers and the `link_from` list, lock the linked shared tasks, and copy links on duplicate.
  - `internal/services/bank` implements it, and `compose.go` injects it, so the bank keeps importing the library and never the reverse.
  - A nil interface is not allowed: every construction passes one, the test harness included.
- **D4. Reconciliation on a save, in one transaction:**
  - a link whose block is gone gets `removed_at`;
  - a removed link whose block is back gets `removed_at` cleared;
  - each `link_from` (the block must be new to the item and must name a block whose link the item holds, live or removed) inserts a link to the same shared task and copies its key and fingerprint;
  - any other `link_from` answers `422 validation_failed` (`invalid`) at `body.blocks[i].link_from`.

  This runs after the version check and before the references are applied. A legal takedown of a linked task answers `409 conflict` for a save that adds a link through `link_from`; other saves are not stopped, as `homework.md` "Copies" says.
- **D5. Copies.**
  - One copier in `internal/services/bank` serves picks, «В мой банк», "Save to bank" and builds. After the profile lock it locks the source shared tasks `FOR SHARE` in identifier order and re-checks `listed` (`404` otherwise).
  - It gives every block and option a fresh identifier from the injected random source and maps the shared key into the new option identifiers for `bank_copy_keys`.
  - It adds the target's references to every picture without a charge for operator pictures, and charges a tutor's own uploads as a duplicate does (none, because the charge stays with the attachment).
  - It checks the target against 100 blocks, 1 MiB of encoded block JSON, the caps and the block budget (`422 validation_failed`, `body`, `too_many`, creating nothing).
  - The fingerprint is the SHA-256 of the key's canonical JSON: sorted option identifiers for a choice, accepted answers in order for `short_text`, `{value, tolerance}` for `short_number`.
- **D6. The Issue warning** reads the template's live links with their keys:
  - a block is affected when its current key's fingerprint equals the stored one;
  - otherwise it is affected when the stored key, submitted as the answer to the current block through the domain scoring functions, scores above 0;
  - a stored option identifier the block no longer has scores 0;
  - a block that is no longer automatically scored is not affected.

  The route answers `{block_ids}` in block order and never a key or a fingerprint.
- **D7. The basket and builds.**
  - Adding and reordering run under the profile lock, with the 100-entry cap counted under it. Dropped entries are deleted when the basket is read or built, and counted once in `dropped`.
  - A `draw` reads the identifiers of matching listed shared tasks and live own tasks, at most 2,000 per row, and draws without repeats with a Fisher–Yates shuffle over the injected random source. Fewer than asked answers `422` at the row's `count`.
  - `full` follows `bank_exam_structures` in line order, each line drawn as `draw`.
  - A `basket` build checks `entry_ids` against the basket (`409` when they differ). The new template is titled "Вариант от {date}" in the tutor's language, at the root.
  - `Idempotency-Key` replays the created template.
- **D8. The worker job `bank.link_expiry`** runs hourly. It deletes up to 20 batches of 500 links removed more than 30 days ago, with their copy keys by cascade, and reports the count in `job.run`.
- **D9. Purge.** The bank's purge steps become: basket entries, source links (copy keys by cascade), then B3a's task references and tasks, each in batches under the tutor's profile lock.
- **D10. Export.** The Basket sheet and `bank_basket` (`{position, bank, task_id, source_name}`), with the shared task appearing only as an entry. The Bank tasks sheet's source names come from the task's links.

## Components, contracts and documents

- **Backend:**
  - the migration and `queries/bank.sql` with the repository methods;
  - `internal/services/bank` (links, copier, basket, builds, warning, job, purge);
  - `internal/services/library` (the interface and its calls in saves and duplicates);
  - `internal/api` (routes, schemas and the denial table);
  - `internal/schemas`;
  - `internal/services/export`;
  - `cmd/internal/startup/compose.go`.
- **Generated client:** `frontend/src/lib/api/schema.ts`, regenerated.
- **Documents:**
  - pending-implementation markers in `homework.md`, `api.md`, `data-model.md`, `files.md` and `observability.md`;
  - T-50 and T-51 in `docs/threat-model.md`, which name B3c;
  - `knowledge/architecture/detailed.md` for the library-to-bank interface;
  - the stage plan's changelog if Q1 splits the row.
- **Contract changes:**
  - new routes;
  - `link_from` on saves;
  - `bank_linked` and `source_name` on tutor schemas;
  - export additions.

  All are specified by B2. Where implementation shows the specification silent or wrong, the change stops and asks.

## Verification tier and security trigger

**Standard tier, security trigger met.** B3c touches three trust-boundary families of the pre-release list:

- answer-key visibility (copy keys that never reach a client, student schemas without links);
- server-side authorization and relationship scope (every identifier resolved in the caller's scope, held links);
- uploads and downloads (binding operator files and retention).

So it gets one standard reviewer over the complete diff and a separate security-profile reviewer. Plans get no security planning review before the pre-release period ends, so this plan needs only the owner's approval. There is no page, so no reference study and no rendered-screen review.

## Threat mapping

- **T-5:** every template, own task, basket entry and `link_from` resolves within the caller's library. A second tutor's identifiers answer as random ones, proven in the denial table.
- **T-9 and T-30:** copy keys and fingerprints never leave the server. Snapshots and student schemas carry no link or bank mark beyond a shared picture's identifier, generated name and metadata (T-50's accepted residual).
- **T-13 and T-35:** operator files are bound only through server-side copies. A save naming one the item does not reference answers `404`.
- **T-20:** builds and picks are bounded by blocks, bytes, caps, budget and the write rate. Draws read at most 2,000 identifiers per row.
- **T-34 and T-48:** the purge removes the basket and links. The export carries the basket without shared blocks or keys.
- **T-50:** the Issue warning.
- **T-51:** links held on every copy path, so B4's legal takedown finds every copy. Copies of a legally taken-down task with held links are refused.

The threat model's T-50 and T-51 rows are updated to mark what B3c implements.

## Observability

- **Events:**
  - `bank.copied` with `source` `shared` or `own` and `target` `template`, `bank` or `basket_build`, plus counts;
  - `bank.basket.changed`;
  - `bank.basket_built`;
  - `bank.build_refused` with `reason`;
  - `bank.task.saved` and the library's save events unchanged;
  - `job.run` for `bank.link_expiry`.
- **Contents:** no record carries task text, a title, a key, a fingerprint, a source name or a file path, which `TestBankRecordsCarryNoContent` asserts over copies, builds, basket changes and the job.

## Measurement

Builds, picks and template saves add statements to hot paths. Like B3a, the change carries a measurement test behind the build tag `bank_copies_measurement`, which the owner runs on the idle laptop through the main checkout's `tools/dev-env.sh`.

- **Seed:** 20,000 listed shared tasks over 50 topics; one tutor with 2,000 templates holding 20,000 linked blocks and 10,000 own tasks; ten other tutors with 2,000 links each. `VACUUM (ANALYZE)` runs before explaining.
- **Statements explained:**
  - the link reconciliation's reads and updates for one template save;
  - the duplicate's link copy;
  - the warning's read;
  - a draw's candidate read for one topic and one line;
  - the basket read with its drop check;
  - `bank.link_expiry`'s batch;
  - the purge batches.
- **Record:** `knowledge/analysis/bank-copies-plans-<date>.md`, with every plan line verbatim and the log's SHA-256.
- **Criterion:**
  - no `Seq Scan` on `bank_source_links`, `bank_copy_keys`, `bank_basket_entries`, `shared_tasks` or `bank_tasks`;
  - the expiry and takedown lookups use their indexes;
  - a draw's candidate read is bounded by its `LIMIT`.

  A failing statement gets an index change before readiness and a new run.

## Acceptance criteria

1. **Links survive saves:** in `bank_links_test.go`, a save that changes a linked block keeps its link; a save that removes it marks it removed; a save that re-adds it under the same identifier within 30 days restores it, with its key and fingerprint.
2. **No new links:**
   - a save with `link_from` naming a block the item holds a link for gives the new block that link with its key and fingerprint;
   - a `link_from` naming any other block, or a block of another item, answers `422` at its path;
   - no request field can name a shared task directly.
3. **Duplicates:** a template duplicate and an own-task duplicate copy every link, live and removed, with keys and fingerprints under the kept block identifiers.
4. **Copies:** each path creates fresh block and option identifiers, one link per copied shared block, and references to every picture without a charge for an operator picture:
   - `bank-picks` from both banks, which conflicts on a stale `version`;
   - «В мой банк»;
   - "Save to bank" keeping the block's link;
   - each build mode.

   A copy of a task that is not `listed` answers `404`. A copy carrying a held link to a legally taken-down task answers `409` and creates nothing, while an ordinarily taken-down one does not stop it.
5. **Limits:** a pick or build beyond 100 blocks, beyond 1 MiB of block JSON, or beyond a cap or the block budget answers `422 validation_failed` (`body`, `too_many`) and creates nothing. A draw finding fewer tasks than asked answers `422` at the row's count.
6. **Operator files:**
   - a save naming an operator picture the item does not reference answers `404`, while resending one it already references succeeds;
   - generated names appear in copies, in snapshots built from copies, in students' downloads and in export entries;
   - removing a template's last reference to an operator picture queues no `storage_delete` while a bank task, copy or snapshot references it.
7. **The basket:**
   - a 101st entry answers `422`, and adding an entry already present answers `200` with it;
   - a reorder with a different set answers `409`;
   - deleting another tutor's entry answers `204` and deletes nothing;
   - entries whose shared task is not listed or whose own task is deleted are dropped on read and on build, and `dropped` counts them once;
   - the basket is kept after a build.
8. **Draws:** with a seeded random source, a `draw` and a `full` build pick the expected tasks without repeats. A `full` build follows the exam structure in line order.
9. **The Issue warning** lists a copied block while the shared key earns points, and stops when the tutor's change makes it earn none. This holds for `single_choice`, `multiple_choice` (`all_or_nothing` and `partial`), `short_text` and `short_number`. A block whose key has the stored fingerprint is listed without scoring, and a block gaining a link through `link_from` or a duplicate inherits the key and fingerprint.
10. **Issuing:**
    - a snapshot issued from a template with links carries no link or bank mark beyond a shared picture's identifier, generated name and metadata;
    - `TestAnswerKeyContract`'s student key sets are unchanged;
    - no student schema has `bank_linked` or `source_name`.
11. **Expiry:** `bank.link_expiry` driven through `Tick(now)` deletes links removed more than 30 days ago, with their keys, and keeps younger ones.
12. **Denial table:** every new route has its denial case in `TestEveryScopedRouteHasADenialCase`, and the bank's wrong-role tests cover every new operation:
    - a second tutor's template, own task and basket entry;
    - a shared task that is unlisted or taken down;
    - a deleted own task.
13. **Purge and export:** the tutor purge removes basket entries, links and keys before tasks and templates. The export holds the Basket sheet and `bank_basket`, and the Bank tasks sheet names the source names of linked blocks, with no shared block or key.
14. **Records:** `TestBankRecordsCarryNoContent` covers copies, builds, basket changes and the job.
15. **Measurement:** the record of the measurement section exists and meets its criterion.
16. **Change checks:** a `change` run of every CI job passes, with the generated client unchanged after `pnpm api:generate`.

## Files and order of work

1. Migration and `queries/bank.sql` additions, the repository and sqlc output.
2. Domain: canonical key and fingerprint, and the warning's scoring adapter over the existing scoring functions.
3. Bank service: links (reconcile, copy on duplicate, mark on delete), the copier, basket, builds, warning, `bank.link_expiry`, purge steps.
4. Library service: the `SourceLinks` interface and its calls in template saves and duplicates. The bank's own-task saves call the same reconciliation.
5. Schemas and routes, `link_from` mapping, `bank_linked` and `source_name`, the compose and harness wiring.
6. Export additions.
7. Tests in the order of the criteria, then the measurement test.
8. Documents: markers, T-50, T-51 and `detailed.md`.
9. `pnpm api:generate`, `gofmt -w`, `sqlc generate`, the documentation check, a `change` run of every CI job, then the reviews.

## Change checks

The paths touch backend Go, SQL, migrations, the generated client and Markdown, so the full check list runs as a `change` dispatch of every CI job.

## Known limitations expected

- **Picture names.** The generated picture names come from B4's import, which stores them on the attachment row; until B4, operator attachments exist only in B3c's fixtures.
- **Retyped copies.** A copy retyped by hand, or a block re-sent under a new identifier without `link_from`, carries no link (T-51's accepted residual).

## Risks

- **Size.** B3c touches the library's save path, the bank and the export, and as one change its diff would likely be larger than B3a's (about 5,400 lines), so Q1 A splits it.
- **Save path regressions.** Every template save now reconciles links. The existing template tests and the measurement guard the cost and behaviour.
- **B3b drift.** B3c depends on B3b's tables and references as B2 specifies them. If B3b's task plan changes them, this plan is revised before the cut.

## The split under Q1 A

Each part is a standard-tier change that meets the security trigger, with its own standard and security-profile reviewers, change checks and gate.

- **B3c-a** (`feat/bank-copies`), after B3b: D1's `bank_source_links` and `bank_copy_keys`, D2 to D6, D8, D9's link batches, D10's source names on the Bank tasks sheet, the copy routes except builds, and the warning. Criteria 1 to 6 and 9 to 16 apply, with criterion 12 for its routes; its measurement covers the statements other than the basket read and the draws.
- **B3c-b** (`feat/bank-basket`), after B3c-a: D1's `bank_basket_entries`, D7, D9's basket batch, D10's Basket sheet and `bank_basket`, and the basket and build routes. Criteria 5, 7, 8 and 12 to 16 apply to its routes and builds; its measurement covers the basket read and the draws, in its own record.

## Owner decisions

The owner answered on 2026-12-05, each with the recommended option A, marked "chosen" below.

**Q1. One change or two?**

- **A (recommended, chosen):** split B3c into two changes on one stage-plan row revision, each with its own reviews and gate:
  - **B3c-a** `feat/bank-copies`: links and copy keys, `link_from`, the copier for picks, «В мой банк» and "Save to bank", the Issue warning, operator-file binding and retention, `bank.link_expiry`, and the link purge;
  - **B3c-b** `feat/bank-basket`: the basket, the three build modes, the Basket export and the basket purge.

  Builds reuse B3c-a's copier, so B3c-b depends on B3c-a.
- **B:** one change, as the stage plan's row says.

**Q2. Draw candidate bound.**

- **A (recommended, chosen):** read at most 2,000 candidate identifiers per draw row and shuffle them with the injected random source, a bounded read the measurement can check.
- **B:** draw with `ORDER BY random()` in SQL. This is simpler, but the random source is no longer injected, which the specification requires for tests.

**Q3. Fingerprint canonical form.**

- **A (recommended, chosen):** as D5. Sorted option identifiers for a choice, accepted answers in order for `short_text`, and `{value, tolerance}` for `short_number`, each as compact JSON with sorted keys.
- **B:** sort the `short_text` accepted answers too, so a reordering of the same answers keeps the fingerprint. The scoring check catches that case anyway, so A only changes which path finds it.
