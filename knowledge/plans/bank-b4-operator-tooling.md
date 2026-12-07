# Task plan: B4, the bank's operator tooling (`feat/bank-import` and `feat/bank-takedown`)

Status: approved by the owner on 2026-12-05 with the answers under Owner decisions, each the recommended option, which split B4 into B4-a and B4-b. Written against `main` at `df66bf6d`, the merge of B3c's task plan; B4-a's branch is cut from `main` after B3b has merged, and B4-b's after B3c-b and B4-a. The facts below that concern B3b's and B3c's tables come from B2's specifications and are rechecked at the cut. Every statement this change adds to `docs/` stays pending owner review.

- **Plan row:** B4 of the [task bank stage plan](task-bank.md#7-changes-in-order). The row reads: "D9: the import with validation, publication, taxonomy and exam-structure commands, ordinary and legal takedown, tombstones and restore, audit and escaped output".
  - Trigger: "met (`ovc-admin`; uploads; staged pictures under Q1 A)".
  - Dependency: B3c-b, since the split of 2026-12-05.
  - Acceptance criteria: criterion 8 of section 8, and criterion 11 for the operator commands' records.
- **The import itself** is B7, an operator action after the lawyer's opinion. B4 ships the tooling and proves it on synthetic files only.

## Sources

- **Stage plan:** `knowledge/plans/task-bank.md`, D9, the B4 and B7 rows, criteria 8 and 11, and the risks "A source link lost…" and "Untrusted imported content".
- **ADR-0027:** decisions 7 to 9 and 12.
- **ADR-0019 and ADR-0022:** the durable upload cleanup the move from staging to storage follows.
- **B2's specifications on `main`:**
  - `knowledge/specs/accounts.md`, "Administration command": the `bank` subcommands, settings, escaped output, import format, validation and exit codes.
  - `knowledge/specs/homework.md`, "Takedown effects".
  - `knowledge/specs/data-model.md`: "Bank tombstone", "Bank import run and picture", the `bank_import` attachment context and its null uploader, and the purge table.
  - `knowledge/specs/files.md`:
    - the `bank_import` context and its limits;
    - operator files;
    - the storage bound `OVC_BANK_STORAGE_BYTES`;
    - retention;
    - "Retention and invalidation", whose effect row "a legal takedown that removed a copy" withdraws that tutor's exports.
  - `knowledge/specs/observability.md`: the `ovc-admin bank` audits, `bank.picture_moved`, `bank.picture_move_failed` and `TestBankRecordsCarryNoContent`.
  - `docs/threat-model.md`: T-13, T-14, T-22 and T-51.

## Problem

After B3c the shared bank can be read, copied and collected, but nothing fills it or takes anything out:

- no command imports tasks, publishes them or maintains the taxonomy and exam structures, so the tree is empty in production;
- no path stores operator pictures;
- nothing takes a task down. In particular, nothing removes legally contested copies through the source links B3c keeps.

## Outcome

`ovc-admin bank` gains the subcommands `accounts.md` lists, and the worker gains `bank.picture_move`:

- **import:** validates a JSON Lines file and its picture folder, upserts shared tasks as `unlisted` by source key, and stages pictures, idempotently and resumably;
- **publish and unpublish;**
- **ordinary and legal takedown:** the legal takedown removes every linked copy, leaves the notice, removes basket entries, tombstones the key and withdraws the affected exports;
- **restore;**
- **taxonomy and structures:** `nodes list|add|rename|retire` and `structures set`;
- **status;**
- **output and audit:** all output escaped, and every command audited without task text.

## Scope

**Tables (one migration):**

- `bank_tombstones`, `bank_import_runs` and `bank_import_pictures` as `data-model.md` specifies, with the partial index on staged pictures;
- `bank_import` added to the attachment context check;
- the uploader check of `00042_attachment_uploader_retention.sql` widened so a `bank_import` row may have no uploader.

**Commands:** every `ovc-admin bank` subcommand of `accounts.md`, with the exit codes, refusals and settings it lists. `OVC_BANK_STORAGE_BYTES` (default 10 GiB) is added to the settings object for the admin and worker processes and documented in `.env.example`.

**Import validation:**

- the shared task's block rules (1 to 10 blocks of `instruction` and the six question types, schema version 1);
- the taxonomy by slugs, with retired nodes refused;
- field lengths and the source-key pattern, with an all-dots key refused;
- HTML, MathML and SVG refused in every text (D3);
- pictures by placeholder, resolved only inside `<file>.pictures/` opened without following symbolic links, each passing the `prompt_image` type detection and metadata filter, the `bank_import` limits and the storage bound;
- a failing line skipped and counted by reason, never partly imported.

**Worker:** `bank.picture_move` stores each staged picture under a random key as a `bank_import` attachment with its generated name `image-<n>.<ext>`. In the same transaction it binds the `shared_task` reference, sets `moved` and empties `bytes`. A failure sets `failed`, and the durable cleanup removes any stored object.

**Takedown:**

- the state change first, committed on its own under `FOR UPDATE`;
- then, for a legal takedown, batches under each tutor's profile lock in the charge lock order. Each batch:
  - replaces linked blocks with the notice block in the tutor's language;
  - deletes links and copy keys, removed ones included;
  - removes the blocks' references (retention keeps the picture while others remain) and basket entries;
  - increments the item versions;
  - withdraws the tutor's exports through a new invalidation cause.

  Passes repeat until one finds nothing, and the command resumes after an interruption.
- the tombstone.

Snapshots are never touched.

**Observability:**

- the audits `bank.import`, `bank.publish`, `bank.unpublish`, `bank.takedown`, `bank.restore`, `bank.nodes` and `bank.structures` on top of `admin.command`;
- the worker's `bank.picture_moved`, `bank.picture_move_failed` and `job.run`;
- `TestBankRecordsCarryNoContent` extended to every subcommand and the move.

**Status markers:** the "pending implementation in B4" markers in `accounts.md`, `data-model.md`, `files.md`, `homework.md`, `observability.md` and T-51 are reworded.

**Not in B4:**

- the import of real content (B7);
- every page (B5a, B5b, B6);
- the snapshot-erasure command, which B1's decision record names only as a fallback should the lawyer require it.

## Facts the plan relies on (checked at `df66bf6d`)

- **Fact 1. ovc-admin's shape.**
  - The entry point is `cmd/ovc-admin/main.go`: settings at `:24`, the operator from `user.Current()` at `:34-38`, and the file service built without `Objects` at `:47`.
  - Dispatch is hand-written in `internal/admin/admin.go`: usage at `:25-35`, dispatch at `:129-152`, the subcommand allowlist for startup failures at `:88-97`, outcomes at `:252-262` and exit codes at `:21-23`.
  - The audit is a log record, `admin.command` (`:114`), with no table. Output goes through `c.write` (`:231-235`).
  - Existing subcommand families: `users`, `tutors`, `uploads` and `meetings`. B4 adds `internal/admin/bank.go` in the same style.
- **Fact 2. No storage credentials for admin.** `core/settings.go:213-217` loads storage settings only for the API and the worker, which is why pictures are staged in PostgreSQL.
- **Fact 3. No output escaping exists.** `core/operator.go:63-64` refuses control and format characters only to validate the operator name, and `core/lesson_email_text.go:150-179` has an invisible-character table for email text. B4 adds one escaping function for admin output.
- **Fact 4. No HTML check exists.** `domain.CheckTemplateBlocks` (`domain/templates.go:212`, `:282-290`) refuses only NUL and over-long text, because the renderer never emits raw HTML. B4's refusal of HTML, MathML and SVG is new and applies to imports only (D3).
- **Fact 5. Picture checks run on bytes.**
  - `kindPolicy.detect` (`services/files/kinds.go:113`) and `filterPicture` (`picture_filter.go:32`) take readers, and `filterWebP` (`:523`) takes bytes.
  - They are unexported, and their only caller is the multipart upload path.
  - B4 exports a narrow in-memory entry point from the files package for the import, so detection, limits and the metadata filter are the same code as `prompt_image`.
- **Fact 6. Storing in memory.**
  - `Store.Put(ctx, key, data, contentType)` (`adapters/storage/storage.go:47`).
  - Random keys come from `core.RandomToken` with 32 bytes (`files.go:45`).
  - The avatar path (`files.go:345-384`) is the model: a row, then `Put`, then a settle that binds or discards and queues `storage_delete`.
  - The attachment repository refuses a row without an uploader (`ErrMissingUploader`), so B4 adds a `bank_import` insert.
- **Fact 7. Exports.** `repos.InvalidateExports(cause, users...)` (`repositories/export_invalidations.go:111`) and `export.Service.Apply` (`services/export/invalidation.go:39`) withdraw exports. The causes (`domain/exports.go:41-50`) are account and relationship causes, so B4 adds one for a legal takedown.
- **Fact 8. Taxonomy writes.** The only node write is `CreateBankNode` (`queries/bank.sql:9`), with no non-test caller. Rename, retire and the exam-structure writes are new queries.
- **Fact 9. Worker jobs.** Jobs are registered in `compose.go:316-341`. `RecoverUploads` (`files/upload_recovery.go:13-52`) is the model for one row per transaction with a per-row timeout.
- **Fact 10. Numbers.**
  - The last migration is `00052`; B3b, B3c-a and B3c-b add theirs, so B4 takes the next free number at its cut.
  - `shared_tasks` does not exist yet.
  - The null-uploader check lives in `00042_attachment_uploader_retention.sql`.

## Decisions

- **D1. One service, `internal/services/bankimport`,** as `homework.md` names it, holding import, publication, takedown, restore, nodes and structures.
  - `internal/admin/bank.go` parses arguments and prints; the service holds every rule.
  - The service imports `internal/services/bank` for links and the notice block, `internal/services/export` for invalidation, and `internal/services/files` for the picture checks.
  - `knowledge/architecture/detailed.md` gains its package note, under the existing services row.
- **D2. Escaping.** One function in `internal/admin` prints every untrusted string (slugs, names, source keys, picture names in refusals). C0 and C1 controls, ESC and Unicode category Cf become `\u{…}`. Every bank subcommand's output goes through it, and a test feeds each class.
- **D3. What counts as HTML, MathML or SVG.** In any text of an imported line (prompt, instruction, option, accepted answer, explanation, source name), a `<` followed by an ASCII letter, `/`, `!` or `?` is refused, case-insensitively, as tag-like markup. This covers HTML, MathML, SVG, comments and processing instructions, and leaves text such as `a < b` alone. See Q2.
- **D4. Import.**
  - Each line runs in its own transaction: parse, validate, resolve slugs, check the tombstone, then insert or update by `source_key`, or count it unchanged when its canonical content and pictures' SHA-256 match.
  - Pictures are staged with the line. `--run` resumes a run; a new run over the same file is idempotent.
  - Lines past 10 MiB are refused without being read whole: the reader is bounded.
  - An update to a `listed` task keeps it listed; its new content applies once its new pictures have moved, and until then the previous content stays visible (Q3 A).
- **D5. The storage bound.**
  - Staging sums the bytes of `bank_import` attachments not deleted plus staged pictures, under one advisory lock, so two imports cannot both pass the bound.
  - The worker checks the bound again before storing, and a picture past it is marked `failed` and counted.
- **D6. Picture move.**
  - `bank.picture_move` runs every minute, one picture per transaction: claim, then `Put`, then the transaction that inserts the attachment as `bound` and adds the `shared_task` reference, sets `moved` and empties `bytes`.
  - A failed `Put` or a vanished task records an upload intent for the durable cleanup and sets `failed`.
  - The `shared_task` reference also serves retention: it keeps the picture while the task exists.
- **D7. Takedown.**
  1. Lock the task `FOR UPDATE`, set `taken_down` and its kind, and commit.
  2. A legal takedown then works in batches: select up to 100 links naming the task, grouped by tutor; take the tutor's profile lock and the charge lock order; re-select under the lock. In that transaction:
     - replace each linked block with the notice instruction block under the same identifier;
     - delete the links and their keys;
     - remove that block's picture references, releasing as a save does, so retention decides;
     - increment versions, so a stale save meets `409 conflict`;
     - remove the tutor's basket entries of the task;
     - invalidate the tutor's exports.
  3. Repeat passes until one finds nothing.
  4. Insert the tombstone.

  A repeated legal takedown resumes, and a legal takedown after an ordinary one runs in full. The command prints counts per kind (`templates`, `bank_tasks`, `basket_entries`, `exports`).
- **D8. Restore.** It sets `unlisted` and sets the tombstone's `restored_at`. It never brings back replaced blocks.
- **D9. Nodes and structures.**
  - `nodes add` takes `--kind`, `--parent`, `--exam`, `--slug`, `--name-ru` and `--name-en`, and checks the tree's rules in the service.
  - `rename` changes names.
  - `retire` sets `retired_at`, and nothing deletes a node.
  - `structures set` reads a local JSON file of lines and replaces the exam and subject's rows in one transaction.
- **D10. Audit.** Each subcommand that changes the bank writes `admin.command` plus its own `bank.*` audit, with source keys allowed only there, counts, and never task text, names of pictures or file paths; the read-only `status` and `nodes list` write only `admin.command` (the owner's decision of 2026-12-07, pending owner review).

## Components, contracts and documents

- **Backend:**
  - the migration and its queries, the repository;
  - `internal/services/bankimport`, `internal/admin/bank.go` and `cmd/ovc-admin`;
  - `internal/services/files` (the in-memory picture entry point and the `bank_import` insert);
  - `internal/services/export` (the new invalidation cause);
  - `internal/core` settings and `backend/.env.example`;
  - `compose.go` for the job.
- **Documents:**
  - the markers named under Scope;
  - T-51 and T-22 for what B4 implements;
  - `detailed.md`;
  - `docs/development.md` only if the new setting needs a line there.
- **Contracts:** the CLI surface and the import format are specified by B2. Where the implementation finds either silent or wrong, the change stops and asks. D3 states a rule B2 leaves open, under Q2.

## Verification tier and security trigger

**Standard tier, security trigger met.** B4 touches these pre-release families:

- `ovc-admin`;
- uploads (imported pictures, storage, retention);
- authorization and relationship scope, because a legal takedown rewrites every tutor's templates, own tasks and baskets under their locks.

So it gets one standard reviewer over the complete diff and a separate security-profile reviewer. There is no page, so no reference study and no rendered-screen review. The plan needs only the owner's approval.

## Threat mapping

- **T-13 and T-35:** imported pictures pass the same detection, limits and metadata filter as `prompt_image`, under generated names and random keys. The folder is opened without following symbolic links, and names never form paths.
- **T-14:** tag-like markup is refused (D3), and text stays under the restricted-Markdown renderer.
- **T-20:** a bounded line reader, the storage bound under a lock, and bounded takedown batches.
- **T-22:** every subcommand is audited with the operator's system user name, and output is escaped (D2).
- **T-34 and T-48:** a legal takedown withdraws affected exports.
- **T-51:** the controls it lists for import, publication, takedown, tombstones and restore, and the table test over every copy path.

## Observability

As Scope lists. `TestBankRecordsCarryNoContent` asserts over every `ovc-admin bank` subcommand and the picture move that no record carries task text, a title, a key, a source name outside the operator audits, a picture name or a file path.

## Acceptance criteria

1. **Import refusals.** An import of a synthetic file skips and counts, each by its reason, every refusal B2 lists:
   - a disguised picture (a PNG named `.jpg`, a non-picture);
   - a picture over its limit;
   - a picture name with `/` or `..`, or a symbolic link;
   - a folder that is a symbolic link (refused);
   - text with `<b>`, `<math>`, `<svg>` or `<!--`;
   - an unsupported answer type;
   - an unknown slug, a retired node, an over-long field, an all-dots key;
   - a line over 10 MiB.

   No refused line leaves any row behind.
2. **Idempotence.**
   - Imported tasks are `unlisted`.
   - A re-import of the same file counts every line unchanged.
   - A changed line counts as updated.
   - `--run` resumes after an interruption that the test makes by stopping between lines.
   - A tombstoned key is skipped and counted until `restore`.
3. **Pictures.**
   - `bank.picture_move` driven through `Tick(now)` stores each staged picture under a random key as a `bank_import` attachment with no uploader, named `image-<n>.<ext>`.
   - It binds the `shared_task` reference, sets `moved` and empties `bytes`.
   - Publication of a task with a staged picture is refused until the move.
   - The storage bound refuses staging and storing past `OVC_BANK_STORAGE_BYTES`.
   - A failed store leaves no object behind, through the durable cleanup.
4. **Legal takedown table test.** One table covers every copy path:
   - copies into the own bank;
   - a build from the basket;
   - the builder's `bank-picks`;
   - "Save to bank";
   - template and task duplicates;
   - a `link_from` block;
   - an edited copy.

   For each, a legal takedown replaces the copied block with the notice in the tutor's language, deletes its link and key, increments the item's version so a stale save answers `409`, and leaves a snapshot issued from it unchanged and without a link.
5. **Legal takedown effects.**
   - It removes basket entries.
   - It withdraws the affected tutors' exports, and only theirs.
   - It is resumable: run after an interruption between batches, it completes with the same counts.
   - An ordinary takedown leaves copies and links.
   - A legal takedown after an ordinary one runs in full.
6. **Restore** sets `unlisted` and lifts the tombstone. Replaced blocks stay replaced.
7. **Nodes and structures.**
   - `nodes add|rename|retire` keep the tree's rules (a topic under a section, a section under a subject, unique slugs), and nothing deletes a node.
   - `structures set` replaces one exam and subject's lines atomically, and refuses unknown topics.
8. **Escaped output.** Every class of C0, C1, ESC and Cf (including U+202E) in a slug, name or source key prints as `\u{…}`, through each subcommand that prints it.
9. **Audit and records.** Every subcommand writes `admin.command`, and every subcommand that changes the bank also its `bank.*` audit, with the operator's system user name; the read-only `status` and `nodes list` write only `admin.command`. The separate `TestBankOperatorRecordsCarryNoContent` covers every operator subcommand and the move, beside `TestBankRecordsCarryNoContent` (the owner's decision of 2026-12-07, pending owner review).
10. **Exit codes.** `0`, `1` with `refused: <reason>` for each refusal `accounts.md` lists, and `2` with usage, each by a test through `admin.Command.Run`.
11. **Change checks:** a `change` run of every CI job passes.

## Files and order of work

1. Migration, queries, repository, sqlc.
2. Settings: `OVC_BANK_STORAGE_BYTES` and `.env.example`.
3. Files: the in-memory picture entry point and the `bank_import` insert.
4. `bankimport`: the tree and structures, import and staging, publication, takedown, restore.
5. The worker's `bank.picture_move` and its compose registration.
6. `internal/admin/bank.go`: parsing, escaping, output, audit.
7. Tests in criteria order.
8. Documents.
9. `gofmt -w`, `sqlc generate`, `pnpm api:generate` (no API change expected, so the client stays unchanged), the documentation check, the `change` run, then the reviews.

## Change checks

Backend Go, SQL, migrations, `.env.example` and Markdown change, so the full check list runs as a `change` dispatch of every CI job.

## Known limitations expected

- **Copies outside links:** copies retyped by hand, or blocks re-sent under a new identifier without `link_from`, are not reached by a legal takedown (T-51's accepted residual).
- **Snapshots** keep a legally taken-down task until the lawyer answers. The fallback command is not built here.

## Risks

- **A copy path B3c missed** would leave a copy outside the takedown. Criterion 4's table is the guard, and a miss found there is fixed in B3c's code within B4's diff.
- **Size.** Import, pictures and takedown are three independent areas, so Q1 A splits B4.
- **The storage bound's race.** D5's advisory lock covers concurrent imports. The worker's re-check covers imports racing the move.

## The split under Q1 A

Each part is a standard-tier change that meets the security trigger, with its own standard and security-profile reviewers, change checks and gate.

- **B4-a** (`feat/bank-import`), after B3b: the migration's `bank_import_runs`, `bank_import_pictures` and `bank_tombstones` (import skips tombstoned keys), the attachment context and uploader checks, `OVC_BANK_STORAGE_BYTES`, D1 to D6, D9 and D10, and the `import`, `publish`, `unpublish`, `nodes`, `structures` and `status` subcommands. Criteria 1 to 3 and 7 to 11 apply.
- **B4-b** (`feat/bank-takedown`), after B3c-b and B4-a: D7 and D8, the `takedown` and `restore` subcommands, and the export invalidation cause. Criteria 4 to 6 and 8 to 11 apply to its subcommands. An import line whose task has been taken down is skipped and reported with its own skip reason, and leaves the task's content unchanged (the owner's decision of 2026-12-07, pending owner review); B4-a applies such a line, a known limitation carried into B4-b.

B4-a and B3c-a both depend only on B3b. They may run in parallel only if their files are disjoint, which each change's plan checks at its cut; both touch `queries/bank.sql`, the bank repository and `compose.go`, so B4-a puts its queries in `queries/bankimport.sql` and its own repository file to keep them apart.

## Owner decisions

The owner answered on 2026-12-05, each with the recommended option A, marked "chosen" below.

**Q1. One change or two?**

- **A (recommended, chosen):** split into two changes with a stage-plan row revision:
  - **B4-a** `feat/bank-import`: tables, settings, nodes, structures, status, import with staging, `bank.picture_move`, publish and unpublish, escaping and audit. It depends only on B3b, so it can run beside B3c-a and B3c-b, and it lets the operator fill the taxonomy early.
  - **B4-b** `feat/bank-takedown`: ordinary and legal takedown, tombstones, restore and the export withdrawal, with criterion 4's table test. It depends on B3c-b and B4-a.

  B5b and B7 then depend on B4-a where they need imports and on B4-b for takedown. B7 needs both.
- **B:** one change after B3c-b, as the row says.

**Q2. The markup rule.**

- **A (recommended, chosen):** D3. Refuse `<` followed by an ASCII letter, `/`, `!` or `?` in any imported text.
- **B:** refuse any `<` and `>` in imported text. This is stricter, but it refuses ordinary inequalities in mathematics tasks, which the bank's content needs.

**Q3. An update to a listed task.**

- **A (recommended, chosen):** the task stays listed with its new content once its pictures have moved. Until then the previous content stays visible, because an update with new pictures is applied only after its pictures have moved.
- **B:** an update sets a listed task back to `unlisted`, and the operator publishes it again.
