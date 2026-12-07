# Task plan: B4-b, the bank's takedown and restore (`feat/bank-takedown`)

Status: approved by the owner on 2026-12-07 as drafted, with the answer under Owner decisions, written against `main` at `bdc55bed`, the merge of B4-a. B4-b's branch is cut from `main` after B3c-b has merged. The facts that concern the basket, the migration and the notice language were rechecked at the cut, on `7a312a8e`, the merge of B3c-b. Every statement this change adds to `docs/` stays pending owner review.

- **Plan row:** B4-b of the [task bank stage plan](task-bank.md#7-changes-in-order), split from B4 by the owner's answer Q1 A of 2026-12-05 to the [B4 task plan](bank-b4-operator-tooling.md#the-split-under-q1-a).
  - Content: D7 and D8 of the B4 plan, the `takedown` and `restore` subcommands, and the export invalidation cause.
  - Trigger: met (`ovc-admin`; authorization and relationship scope, because a legal takedown rewrites every tutor's copies; uploads, through retention).
  - Dependencies: B3c-b and B4-a. B4-a merged at `bdc55bed`.
  - Acceptance criteria: criteria 4 to 6 and 8 to 11 of the B4 plan, for B4-b's subcommands.
- **What B4-b inherits from B4-a:**
  - the owner's decision of 2026-12-07 that an import skips and reports a line whose task was taken down;
  - the B4-a rows of `knowledge/reviews/slice-10-known-limitations.md` that are carried into B4-b (Q1).

## Sources

- **The B4 task plan:** `knowledge/plans/bank-b4-operator-tooling.md`, D7, D8 and D10, criteria 4 to 6 and 8 to 11, "Known limitations expected", and the B4-b bullet of its split.
- **The specifications on `main`:**
  - `knowledge/specs/homework.md`, "Takedown effects" and the copy rules before it (the `FOR SHARE` re-check, and the `409 conflict` of a save that holds a link to a legally taken-down task);
  - `knowledge/specs/accounts.md`, "Administration command": `bank takedown <source-key> --ordinary|--legal`, `bank restore <source-key>`, and the exit codes;
  - `knowledge/specs/files.md`, "Retention and invalidation": its row "a legal takedown that removed a copy from a tutor's own bank, templates or basket" withdraws that tutor's exports;
  - `knowledge/specs/data-model.md`: "Bank tombstone", "Bank source link and copy key", and the basket;
  - `knowledge/specs/observability.md`: the `bank.takedown` and `bank.restore` audits.
- **ADR-0027:** decisions 7 and 8.
- **Threats:** T-34, T-48 and T-51 of `docs/threat-model.md`.

## Problem

B4-a fills the bank, but nothing takes a task out of it:

- the `takedown` and `restore` subcommands do not exist;
- nothing removes legally contested copies through the source links B3c-a keeps;
- a re-import applies new content to a task the operator has taken down.

## Outcome

- **`ovc-admin bank takedown <source-key> --ordinary`:** unlists the task, which leaves listing, search, the baskets and every new copy, and leaves existing copies and their links.
- **`ovc-admin bank takedown <source-key> --legal`:**
  - also replaces every linked block in own banks and templates with the notice block in the tutor's language;
  - deletes the links and copy keys;
  - releases those blocks' picture references;
  - removes the task from every basket;
  - increments the item versions;
  - withdraws the affected tutors' exports;
  - tombstones the key.

  It runs in bounded batches and resumes after an interruption.
- **`ovc-admin bank restore <source-key>`:** sets the task back to `unlisted` and lifts the tombstone. Replaced blocks stay replaced.
- **Import:** skips and reports a line whose task is taken down.

## Scope

**Commands:** the two subcommands of `accounts.md`, with their refusals:

- unknown key;
- restore of a task that is not taken down;
- ordinary takedown of a task already taken down.

A legal takedown after an ordinary one, and a repeated legal takedown, run in full and are not refused. Output is escaped by B4-a's function, and each command prints its counts per kind: `templates`, `bank_tasks`, `basket_entries`, `exports`.

**Legal takedown (D7 of the B4 plan):**

1. Lock the shared task `FOR UPDATE`, set `taken_down` and `taken_down_kind`, and commit.
2. Then run batches of up to 100 links naming the task, grouped by tutor. Each batch:
   - takes the tutor's user row and profile lock in the charge lock order;
   - re-selects that tutor's links (live and removed) and basket entries of the task under the lock;
   - locks the items in identifier order;
   - replaces each linked block with the notice instruction block under the same identifier;
   - deletes the links, whose copy keys cascade;
   - releases the blocks' references through `library.ReleaseReferences`, so retention decides;
   - increments each changed item's `version`;
   - deletes the basket entries;
   - withdraws the tutor's exports with a new invalidation cause.
3. Passes repeat until one finds nothing.
4. Insert the tombstone.

Snapshots are never touched.

**Restore (D8):** under `FOR UPDATE` it sets `unlisted`, clears `taken_down_kind`, and sets the tombstone's `restored_at` when there is one.

**Import:** a line whose source key names a `taken_down` task is skipped with a new skip reason, `taken_down`, counted and reported. It leaves the task's content and pending update unchanged (the owner's decision of 2026-12-07).

**Exports:** a new cause `bank_legal_takedown`, appended last to `domain.exportCausePrecedence`.

**Observability:**

- `bank.takedown` carries `kind`, the source key, the counts per kind and `outcome`; a takedown stopped after its state commit writes it with only `outcome`;
- `bank.restore` carries the source key;
- `bank.import` gains `skipped_taken_down`;
- `TestBankOperatorRecordsCarryNoContent` extends to both subcommands.

**Status markers:** the "B4-b implements" and "pending implementation in … B4-b" markers in `accounts.md`, `homework.md`, `data-model.md`, `files.md`, `observability.md`, `detailed.md` and T-51 are reworded.

**Not in B4-b:**

- the snapshot-erasure fallback command;
- every page;
- B7, the real import.

## Facts the plan relies on (checked at `bdc55bed`, Facts 7, 9 and 10 at `7a312a8e`)

- **Fact 1. Links.**
  - `bank_source_links` is keyed by `(item_kind, item_id, block_id)`, holds `tutor_id`, `shared_task_id` and `removed_at`, and is indexed by `shared_task_id` and `tutor_id` (`migrations/00054_bank_source_links.sql`).
  - `bank_copy_keys` cascades from it.
  - The repository is `internal/repositories/bank_links.go`. It has no query that selects links by shared task, so B4-b adds one, batched by tutor.
- **Fact 2. Copy fences.**
  - `refuseLegallyTakenDown` (`services/bank/links.go:149`) and `RefuseHeldTakedowns` (`:183`) already refuse a save that holds a link to a legally taken-down task, and copies lock sources `FOR SHARE` (`LockSharedTasksForCopy`).
  - So step 1's committed state change is the fence the specification's "Order" bullet relies on. B4-b adds no new fence, only the writer.
- **Fact 3. Versions.** Both items have `version = version + 1` updates (`queries/templates.sql:35`, `queries/bank.sql:55`). Both are tied to a save with its `save_id`, so B4-b adds a takedown update per kind that replaces `blocks` and increments `version` without a `save_id`.
- **Fact 4. References.** `library.ReleaseReferences` (`services/library/library.go:303`) releases references the way a save does. B4-a's `pruneReferences` already uses it for `shared_task` references.
- **Fact 5. Exports.**
  - `repos.InvalidateExports(cause, users...)` (`repositories/export_invalidations.go:111`) withdraws exports.
  - The causes are a Go enum (`domain/exports.go:39-60`) with a precedence list, and no migration constrains them. So the new cause needs no migration, which is rechecked at the cut.
- **Fact 6. B4-a's pieces.**
  - `bank_tombstones` exists, with `restored_at`.
  - The import checks tombstones (`repos.BankImport.Tombstoned`, `services/bankimport/importing.go:310`) and skips with `domain.BankSkipTombstoned`.
  - The escaping function and the refusal table are in `internal/admin/bank.go`.
  - The import's update path (`services/bankimport/importing.go`, `update`) is where the `taken_down` skip goes.
- **Fact 7. Basket** (rechecked at `7a312a8e`).
  - `bank_basket_entries` (`migrations/00056_bank_basket.sql`) holds `tutor_id`, `position` and either `shared_task_id` or `bank_task_id`, and is indexed by `shared_task_id`. Its foreign key to `shared_tasks` cascades, but a taken-down task is kept, so B4-b deletes the entries itself.
  - A tutor adds an entry under `Library.LockConfirmedTutor` (the user row, then the profile) after `LockSharedTaskStates` checks the task is listed `FOR SHARE` (`services/bank/basket.go`). Once step 1 commits the state change, no new entry for the task can be added, and every basket read already drops entries of unlisted tasks (`DeleteDroppedBankBasketEntries`).
  - So a takedown batch selects tutors from both the task's links and its basket entries, locks the tutor in the same order (the user row, then the profile), and deletes that tutor's entries of the task with the links.
- **Fact 8. Notice text.** The specification fixes the English text "This task was removed from the bank at the rights holder's request." and requires the tutor's language. B4-b adds the Russian text beside it as one domain table keyed by the account language, the way server-side texts already are. The Russian wording is in the readiness report for the owner.
- **Fact 9. Migration** (rechecked at `7a312a8e`). The basket and the cause need none. The binding of `--run` needs the file's SHA-256 on its run, which `bank_import_runs` (`migrations/00055_bank_import.sql`) lacks, so B4-b adds `00057_bank_import_run_file.sql` with a nullable `file_digest` column of 32 bytes. A run created before it has no digest and cannot be resumed, which is refused as `run_file`.
- **Fact 10. Notice language.** `LockUserCredentials` returns only the password hash and the state, so B4-b adds a lock query on the user row that also returns `language` (`ru` or `en`, `migrations/00002_accounts.sql`).

## Decisions

- **D1. Batches.** One batch per tutor per pass, up to 100 links. Each batch is one transaction, which takes the tutor's user row and profile first in the charge lock order, then the items in identifier order, then the links. A tutor whose rows are gone (purged meanwhile) is skipped, because the purge has already deleted that tutor's links.
- **D2. Resumption.** Every pass re-selects from the database. An interrupted takedown is resumed by running the same command again, so nothing is remembered between runs.
- **D3. The notice block.**
  - It is an `instruction` block under the copied block's identifier, holding the fixed text in the tutor's account language read under the profile lock.
  - It carries no source link and no copy key.
  - A builder or task editor still holding the earlier content meets `409 conflict` through the version.
- **D4. Counts** are summed over passes and printed per kind. `exports` counts the tutors whose exports were invalidated.
- **D5. Taken-down import skip.**
  - In `update`, a `taken_down` task is skipped before its content is compared, with the reason `taken_down`.
  - A tombstoned key keeps its existing skip, `tombstoned`, which is checked first.

## Acceptance criteria

1. **Legal takedown table test** (B4 criterion 4). One table covers every copy path that exists at the cut:
   - copies into the own bank;
   - a build from the basket;
   - the builder's `bank-picks`;
   - "Save to bank";
   - template and task duplicates;
   - a `link_from` block;
   - an edited copy.

   For each path, the test proves that a legal takedown:
   - replaces the copied block with the notice in the tutor's language, under the same block identifier;
   - deletes its link and key;
   - increments the item's version, so a stale save answers `409`;
   - leaves a snapshot issued from it unchanged and without a link.
2. **Legal takedown effects** (B4 criterion 5).
   - It removes basket entries.
   - It withdraws the affected tutors' exports, and only theirs. The table includes ready tutor and student exports that hold the taken-down task's operator picture under `prompt-images` (filed there since B3c-b): an affected tutor's ready export is withdrawn, and a ready export of a tutor with no linked copy is kept (from B3c-b's scoped security review, the T-51 residual; a test of the approved behaviour, not a change of it).
   - It is resumable: run again after an interruption between batches, it completes with the same final state.
   - An ordinary takedown leaves copies and links.
   - A legal takedown after an ordinary one runs in full.
3. **Restore** (B4 criterion 6) sets `unlisted` and lifts the tombstone. Replaced blocks stay replaced, and a tombstoned key imports again only after restore.
4. **Taken-down import skip:**
   - A re-import of a line whose task is taken down counts it as `skipped` with the reason `taken_down`.
   - The task's blocks and its pending update stay unchanged.
   - `bank.import` carries `skipped_taken_down`.
5. **Escaped output and exit codes** (B4 criteria 8 and 10):
   - the source key in both subcommands' output and refusals is escaped;
   - `0`, `1` with `refused: <reason>` for each refusal of Scope, and `2` with usage, each by a test through `admin.Command.Run`.
6. **Audit and records** (B4 criterion 9). `bank.takedown` and `bank.restore` are written with the operator's system user name. `TestBankOperatorRecordsCarryNoContent` covers both subcommands, and no record carries task text, a block's text or a file path.
7. **Carried B4-a items**, as Q1 decides:
   - under Q1 A, the tests named in the carried rows, which are the `cleanup_requested` move path, a mixed moved and failed pending update, and an abandoned claim's `attachment_id`;
   - and the binding of `--run` to its file's SHA-256, refused as `run_file` when it differs.
8. **Change checks:** a `change` run of every CI job passes.

## Verification tier and security trigger

**Standard tier, security trigger met.** B4-b touches these pre-release families:

- `ovc-admin`;
- server-side authorization and relationship scope, because a legal takedown rewrites every tutor's templates, own tasks and baskets;
- uploads, through reference release and retention.

So it gets one standard reviewer over the complete diff and a separate security-profile reviewer. There is no page, so no reference study and no rendered-screen review.

## Threat mapping

- **T-51:**
  - the takedown writer behind the existing copy fences;
  - the tombstone, and restore as the only way to lift it;
  - the table test over every copy path;
  - the taken-down import skip.
- **T-34 and T-48:** a legal takedown withdraws the affected tutors' exports, and only theirs.
- **T-22:** both subcommands are audited and their output is escaped.
- **T-20:** bounded batches.

## Files and order of work

1. Queries and repository:
   - links by shared task, batched by tutor;
   - the takedown updates of templates and own-bank tasks;
   - the basket entries of a task;
   - the state and restore updates.
2. `domain`: the notice texts and the export cause.
3. `bankimport`: takedown, restore, and the `taken_down` import skip; under Q1 A also the run's file binding, with the migration `00057_bank_import_run_file.sql`.
4. `internal/admin/bank.go`: the subcommands, their refusals, output and audits.
5. Tests in criteria order.
6. Documents: the status markers, T-51, and `observability.md`.
7. Formatters, `sqlc generate`, the documentation check, the `change` run, then the reviews.

## Known limitations expected

- **Copies outside links**, such as copies retyped by hand or blocks re-sent under a new identifier without `link_from`, are not reached (T-51's accepted residual).
- **Snapshots** keep a legally taken-down task until the lawyer answers.

## Risks

- **A copy path B3c-b missed** would leave a copy outside the takedown. Criterion 1's table is the guard, and a miss found there is fixed in B3c's code within B4-b's diff.
- **Lock contention:** a legal takedown of a widely copied task locks many tutors in turn. It holds one tutor at a time, in bounded batches.

## Owner decisions

The owner answered on 2026-12-07 with the recommended option A, marked "chosen" below; the plan lands in B4-b's own commit.

**Q1. Which carried B4-a limitations does B4-b take?** Six B4-a rows of the known-limitations file say "Carried into B4-b". The taken-down import is decided and is in scope either way.

- **A (recommended, chosen):** B4-b also takes the three missing tests (the `cleanup_requested` path, a mixed moved and failed update, and an abandoned claim's `attachment_id`) and binds `--run` to its file's SHA-256. The owner accepts two rows as known limitations:
  - the reused picture keeping its earlier name;
  - a lowered `OVC_BANK_STORAGE_BYTES` failing staged pictures instead of waiting for room, which `files.md` specifies as a hard bound.
- **B:** B4-b takes all six, also renaming reused pictures on update and making a lowered bound defer pictures. That needs two specification changes in `files.md` and grows the change.
- **C:** B4-b takes only the takedown and the taken-down skip. The other rows stay open into the task bank stage's slice review.
