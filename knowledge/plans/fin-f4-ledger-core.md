# Task plan: F4, the ledger core for the tutor (`feat/ledger-core`)

Status: approved by the owner on 2026-12-01 with the answers under Owner decisions. Each part is implemented as its own change when the finance stage reaches it.

Written against `main` at `5c32b828` ("Add the redesign rows R12 to R17 from the owner's review of the local demo"). F4 depends on F2, which depends on F2a and F1a. F1a writes `knowledge/specs/finance.md`, ADR-0028, T-52 and T-53, the lock order and the finance routes in `api.md`. F4 implements those texts; where this plan and the merged specification differ, the specification wins and this plan is revised. Every line reference is rechecked on the `main` the branch is cut from. Statements this change adds to `docs/` stay pending owner review.

- **Plan row:** F4 of the [finance stage plan](fin.md#7-changes-in-order) (`knowledge/plans/fin.md:426`): "D4 to D10 and D18 for the tutor: ledgers, prices, entries, the charge job, attendance marks, fines, payments, corrections, reversals, the carry-over, the hand-over and withdrawal of ledgers, the lock order, idempotency, balances, routes and frames". Trigger met (money records, T-52, T-53).
- **Acceptance:** `fin.md` criterion 7 (`fin.md:472-497`) and F4's half of criterion 14 (`fin.md:528`).
- **F2's hand-over:** F4 extends the one hand-over operation that F2 creates (`fin-f2-cards-without-account-lessons.md` D3, D5).

## Problem

OVC has no money code. No price, ledger, amount, currency or balance appears in `backend/internal`, `backend/queries` or `backend/migrations`. The only "ledger" is the meeting recovery ledger (`data-model.md:315-359`), and proposal 0001 is deferred.

The finance stage's later rows need these pieces, and F5 (the tutor's pages), F6 (the student's view), F8 (reports), F9 (reminders) and F11 (export) all read what F4 writes:

- the tables;
- the ledger attachment and its hand-over;
- the charge at `ended`;
- attendance marks;
- the tutor's money writes with their integrity rules;
- balances;
- frames.

## Outcome

After F4, the backend keeps per-tutor ledgers of append-only entries as `fin.md` D5 to D10 define them:

- **Charging:** lessons are charged once at `ended`. Attendance marks re-charge by reversal.
- **Money writes:** the tutor records payments, fines, corrections, reversals, carry-overs and their undoing, each under an `Idempotency-Key`.
- **Hand-over:** every hand-over of lessons moves the ledgers and finance settings with them, and never touches an entry.
- **Balances:** the tutor reads each ledger's balance and the relationship's total.
- **Frames:** tutor clients get identifier-only `entity.changed` frames.

No student answer, frame or email changes; F6 opens the student side. No page changes; F5 builds them. So F4 has no previews and no rendered-screen review.

## Facts

1. **Worker.**
   - `Tick(ctx, now)` is at `backend/internal/worker/worker.go:83`. It runs every due job in list order, then the claim and outbox lanes.
   - `runJob` checks `job_runs` and logs `job.run` with `job`, `result`, `batch_size` and `duration_ms` (`worker.go:188-226`). A failed job does not stop the tick.
   - The job list is `backend/cmd/internal/startup/compose.go:306-331`, with `lessons.status` at `:326`, before `lessons.reminders` at `:327`.
   - Job names are constants in `backend/internal/domain/lesson_jobs.go:15-17` and `outbox.go:39-52`.
2. **The status job** is `backend/internal/services/schedule/jobs.go`.
   - `EndDue` (`:159`) runs `endUnjoinedBefore` (`:245`, scheduled to ended, freezing at `:315`) and `endLiveBefore` (`:166`, live to ended).
   - It runs one transaction per lesson, in batches of 100 within a 20 s budget (`:30-35`).
   - The audience retry runs twice, then defers with `lesson.job_deferred` (`:16`, `:131-142`). This follows the accounts specification's rule: retry once, then defer for a job, or answer `409 conflict` for a request (`accounts.md:386`).
   - The tutor's End (`backend/internal/services/meetings/lifecycle.go:602-652`) does not freeze.
3. **Roster freezes happen at five points:**
   - the tutor's join (`lifecycle.go:420-424`);
   - the status job (`jobs.go:315`);
   - the tutor's cancel (`schedule/cancellation.go:83`);
   - the under-way effects (`tutoring/lesson_effects.go:124`, through `FreezeEffectRosters`, `queries/lesson_effects.sql:108`);
   - a live join after the freeze (`lifecycle.go:571-573`).

   Further facts about the roster:
   - `lesson_roster` holds `(lesson_id, student_id)` (`migrations/00009_schedule.sql:87-95`).
   - Roster rows are deleted by discard paths (`queries/lesson_effects.sql:117`), the tutor purge (`queries/lessons.sql:292`, the first purge step) and the student purge (`queries/lessons.sql:323`).
4. **Idempotency today.** `POST /lessons` keeps its key on the created row, in `lessons.create_key` and `lesson_series.create_key`, with a unique `(tutor_id, create_key)` index (`00009_schedule.sql:20`, `:37`, `:63`, `:85`). It replays under the tutor's profile lock whatever the body (`schedule/creation.go:142`, `:206-228`; `api.md:161`). No key table and no retention job exist.
5. **Lock order and rules.**
   - The order is user rows, tutor profiles, relationships, invitations, join requests, groups, channels, messages, series, lessons, issues, submissions, review revisions, attachments, intents (`accounts.md:372`).
   - Tutor writes take the profile lock first (`:376`).
   - The charge-lock rules are at `:386-396`.
   - Exports come after every business lock (`:399`).
   - Signals take no locks (`:401`).
   - The signed-in tutor session is re-checked under the profile lock, with `401` before any mutation or replay (`:403`).
   - The helpers are `TutorProfiles.Lock` (`repositories/accounts.go:143`), `LockAll` (`:153`), and `lockActingTutor` / `lockActingTutorIn` (`tutoring/deletion.go:474-513`).
6. **Transitions.**
   - Removal: `tutoring/links.go:249` (`removeLink` at `:317-376`).
   - Merge: `tutoring/acceptance.go:240`.
   - Withdrawal: `tutoring/cards.go:635`.
   - Reactivation: by join request at `tutoring/join_requests.go:542` and `:696`, and by new invitation at `acceptance.go:211-227`.
   - Student purge: `tutoring/deletion.go:383-472`.
   - Tutor purge: `deletion.go:534-574`, whose batches start with the roster and lessons (`:539-541`).
   - The transitions table is `domain/tutoring.go:250-285`. `{Ended, StudentPurged}` discards with no successor (`:283`).
   - No successor column exists.
   - `attachments.uploader_id` is nulled by `ON DELETE SET NULL` (`00042_attachment_uploader_retention.sql:4-6`).
7. **F2's hand-over.** `HandOverFutureLessons(ctx, repos, tutor, from, to, at)` in `internal/services/schedule` is called by tutoring inside its transaction on eight discard paths and at merge (F2 D3, D5):
   - removal;
   - Stop studying;
   - the 7-day cleanup;
   - the immediate purge of a deleted unconfirmed account;
   - a student's deletion;
   - the owner's drop;
   - a keep while the tutor is not `active`;
   - `reclaim.expire`.
8. **Frames.**
   - `Signals.Entity` / `Entities` run `pg_notify` inside the producer's transaction (`repositories/signals.go:20-43`).
   - The kinds are in `domain/signals.go:40-57`, and the payload is `EntityChangedPayload{kind, id, issue_id?, lesson_ids?}` (`schemas/realtime.go:31`).
   - The frontend drops unknown kinds (`frontend/src/lib/realtime/frames.ts:62`, `:115`).
9. **Layers.** The layer table is `knowledge/architecture/detailed.md:157-182`. Services import each other only through exported interfaces (`:151`). `conventions/architecture_test.go:143` fails a package without a row.
10. **Migrations** go up to `00050_notifications_recent_only.sql`. sqlc writes from `backend/queries` to `internal/dbgen`.
11. **Errors** are `ErrorCode` constants in `AllErrorCodes` (`domain/errors.go:5`, `api.md:55`). The refusal order is at `api.md:23`.
12. **Lock-race helpers:**
    - `testdb.HoldRow`, `Release`, `AwaitDirectWaitersOn` and `AwaitTransactionWaitersOf` (`backend/internal/testdb/locks.go:55`, `:79`, `:116`, `:121`);
    - `tickInBackground` (`api/reclaim_test.go:645`).
13. **Observability.** `job.run` carries counts (`observability.md:108`). The schedule events are at `:103`. `Idempotency-Key` values are never logged.

## Decisions

### D1. Three changes (Q1)

Each part is one branch and one commit, with its own fresh standard reviewer and security-profile reviewer, its own change run and gate. Each leaves `main` consistent: no route of a part depends on a table or rule of a later part.

- **F4a `feat/ledger-schema`: tables, attachment and hand-over.**
  - The first migration (D2), `internal/services/finance` and `repositories.Finance`.
  - The append-only trigger (D3).
  - The shared ledger opened at every transition into `active`.
  - Successors, and the ledger and settings hand-over on every path that uses F2's operation (D5).
  - Withdrawal's label, and the tutor purge's finance steps.
  - The finance settings and price routes, which write no entry and take no `Idempotency-Key` (`fin.md` D9 lists only entry and mark writes).
  - The balance read.
- **F4b `feat/ledger-charging`: attendance, charging and idempotency.**
  - Attendance rows at every freeze point.
  - The charge job after `lessons.status`.
  - The idempotency table and its cleanup job (D8).
  - The attendance mark route under `Idempotency-Key` (`fin.md` D8, D9).
  - The crossing stamps (D11).
- **F4c `feat/ledger-writes`: the tutor's money writes and frames.**
  - Payments, fines, corrections and reversals.
  - The carry-over and its undoing.
  - The `ledger` frames and their frontend kind.
  - F4c also adds the `ledger` frames to F4a's hand-over and F4b's charge and mark writes.

F4a's commit revises `fin.md` section 7 to put the three rows in place of F4, with criterion 7's items mapped to them (below). F5 and F6 then depend on F4c, and F9 on F4b and F6. The race "confirm against confirm" in `fin.md` criterion 7 concerns payment marks and is F6's; the revision says so in the mapping.

### D2. Schema

Migration 66 opens a private ledger for each invited card with existing lessons. A replacement with moved lessons opens one only if it inherited none. F4b adds a second migration for the request table. Column names follow `data-model.md` as F1a writes it.

**Same-tutor keys.** Every relationship, lesson and ledger that a finance row names is referenced through a composite foreign key `(id, tutor_id)`, so a row can never name another tutor's object. They reuse the existing keys:

- `relationships_id_tutor_key` (`00004_tutoring.sql:49`);
- `lessons_id_tutor_key` (`00036_lesson_materials.sql:3`).

The migration adds only:

- `UNIQUE (id, tutor_id)` on `ledgers`;
- `UNIQUE (id, ledger_id)` on `ledger_entries`, which the reversal's composite foreign key needs.

**No cascade into money.** No foreign key into `ledger_entries` cascades. A migration test asserts that `pg_constraint` holds no cascading foreign key whose source or target is `ledger_entries`.

The tables and columns:

- **`relationship_finance`** (D6's finance settings): `relationship_id` (primary key), `tutor_id`, `default_price bigint NULL` (1 to 100000000 kopecks), `low_balance_threshold bigint NULL` (at least 0), `tutor_crossed_at timestamptz NULL` and `student_crossed_at timestamptz NULL` (D11). Every relationship gets a row: new ones at creation, existing ones from the migration.
- **New columns on existing tables:**
  - `groups.default_price bigint NULL`;
  - `lessons.price_override bigint NULL`;
  - `lessons.free bool NOT NULL DEFAULT false`, where a CHECK makes `free` and an override mutually exclusive;
  - `lessons.attendance_written bool NOT NULL DEFAULT false` (D6).
- **`relationships.successor_id uuid NULL`**, a composite foreign key to the same tutor's relationship. A CHECK allows it only on discarded rows. It is set wherever lessons are handed over (D5).
- **`ledgers`:**
  - columns `id`, `tutor_id`, `kind` (`tutor_only` or `shared`), `origin_relationship_id`, `attached_relationship_id` and `opened_at`;
  - a unique `(origin_relationship_id, kind)` key;
  - a CHECK that a `shared` ledger's origin equals its attachment.
- **`ledger_entries`:**
  - columns: `id`, `ledger_id`, `tutor_id`, `kind` (`charge`, `fine`, `payment`, `correction`, `transfer_out`, `transfer_in`, `reversal`), `amount bigint`, `direction` (`up` or `down`, corrections only), `lesson_id NULL`, `participant_relationship_id NULL`, `reversed_entry_id NULL`, `transfer_id uuid NULL`, `undoes_transfer_id uuid NULL`, `payment_date date NULL` required exactly for payments, `reason NULL` (D8's fixed list), `note NULL` (at most 500 characters), `note_visible bool`, `author_id NULL` (a foreign key to `users ON DELETE SET NULL`) and `created_at`.
  - CHECKs per kind:
    - `amount` is above 0, at most 100000000 kopecks for every kind except transfers, and at most 10000000000 kopecks for transfers;
    - `charge` and `fine` require `lesson_id` and `participant_relationship_id`;
    - only `reversal` has `reversed_entry_id`;
    - only transfers have `transfer_id`;
    - only `transfer_out` has `undoes_transfer_id`.
  - Unique keys:
    - `reversed_entry_id`, so an entry is reversed at most once;
    - `(transfer_id, kind)`, one leg of each direction per pair;
    - `undoes_transfer_id`, on the `transfer_out` leg only, so a carry-over is undone at most once.
  - A composite foreign key `(reversed_entry_id, ledger_id)` → `ledger_entries(id, ledger_id)` keeps a reversal on its entry's ledger.
  - The service refuses reversing a transfer or a reversal, and undoing an undo. The pair's `transfer_out` names the carry-over it undoes, and an undo of a pair that itself undoes one answers `409`.
- **`lesson_attendance`:**
  - columns `lesson_id`, `relationship_id`, `tutor_id`, `mark` (`present`, `absent_free`, `absent_charged`, `not_held`), `reason NULL`, `handled_at NULL`, `handled_price bigint NULL` `handled_free bool` and immutable `tutor_only_at_freeze bool NOT NULL`, true exactly for an empty individual roster at freeze, false on all group rows including late additions;
  - primary key `(lesson_id, relationship_id)`;
  - composite foreign keys to the lesson and the relationship, with no cascade. The tutor purge deletes these rows explicitly (D12).

Two closing notes on the migration:

- It opens a `shared` ledger for every `active` and `ended` relationship and creates every finance settings row (`fin.md` D6).
- Its Down step drops the new objects in reverse order.

### D3. Append-only by construction

- **Trigger.** A trigger on `ledger_entries` refuses an `UPDATE` that changes any column other than `author_id`, and refuses `author_id` set to anything but null. The foreign key's `ON DELETE SET NULL` at a user's deletion therefore passes. The trigger also refuses `DELETE` unless the transaction has set `ovc.finance_purge = 'tutor'`, which only the tutor purge's step sets, with `SET LOCAL`.
- **`TRUNCATE`.** A statement-level trigger refuses `TRUNCATE` of `ledger_entries` outright.
- **The purge switch.** The purge step sets the switch with its own allow-listed query, `SetFinancePurge` (`SELECT set_config('ovc.finance_purge', 'tutor', true)`), in the same transaction, before `PurgeTutorLedgerEntries`. The conventions test below refuses:
  - `ovc.finance_purge` anywhere except those two queries, their generated code under `internal/dbgen`, and F4a's migration;
  - `set_config` with a first argument that is not a literal;
  - `set_config` anywhere except `SetFinancePurge` and the existing `SetLocalStatementTimeout` (`queries/messages.sql:97`) and the exact `SetLocalCustomPlans` in `queries/bank.sql` (also used in the bank measurement test). The generated copies must match too. The scanner excludes its own negative fixtures.
- **Conventions test.** A conventions test scans `backend/queries`, every migration after F4a's, and Go source under `backend/internal`. It matches case-insensitive, whitespace-tolerant patterns for `UPDATE`, `DELETE`, `TRUNCATE` and `MERGE` naming `ledger_entries`, with or without a schema or alias, including inside a common table expression. It allows only the purge query `PurgeTutorLedgerEntries` and F4a's own migration.
- **Integration tests** prove that the trigger refuses an update of `amount` and a delete outside the purge, and lets the purge and a user's deletion through.

### D4. Where the money code lives

- `internal/services/finance` holds:
  - the routes' service;
  - the charge job;
  - attendance marks;
  - balances;
  - idempotency;
  - frames.
- Tutoring and schedule transactions call `repositories.Finance` directly for three things, and import no finance service, so no service cycle appears:
  - the shared ledger's opening;
  - the hand-over;
  - attendance rows.
- F4a adds a layer row for `internal/services/finance`, importing `internal/domain`, `internal/core`, `internal/repositories`, `internal/adapters` for the transaction clock and `internal/schemas`.

### D5. Hand-over on every path of F2's operation

F2's `HandOverFutureLessons` returns the lessons it moved. Every caller of it (the eight discard paths of fact 7 and the merge) then calls `repositories.Finance.HandOver(ctx, tutor, from, to, movedLessons, merge)` as a separate step in the same transaction.

- **Position.** The tutoring helpers in `lesson_effects.go` retain the moved identifiers through the homework phase, including deferred settlement in `reclaim.go`. The step is the last business write of the transition, just before its `withExports` export step. It therefore runs after the homework effects (`homework.ApplyLifecycle` at `tutoring/links.go:371`, `deletion.go:331` and `:454`, and `reclaim.go:428`), and after writes such as `ForgetPurgedStudent` (`deletion.go:457-461`).
  - **Merge.** `mergeInto` (`acceptance.go:310-332`) runs no homework step, so there the finance step follows F2's lesson hand-over.
  - **Deferred effects.** On paths that settle effects later, the moved lessons reach the step from the same settlement: `settleDecidedLessons` (`reclaim.go:431`) and the deferred effects of the student's deletion and purge. Its settings and ledger locks therefore come after issues, submissions and review revisions, as `accounts.md:372` and `fin.md` D9 order them.
- **Lessons.** The lessons it rewrites are the ones the transition already locked.
- **One call per path.** One helper on the tutoring side, `handOverFinance`, is the only caller, so no path can skip the step. The nine-path test below proves each path.

The step runs:

1. **Successor.** It sets `from.successor_id = to`.
2. **Settings.** It locks both relationships' finance settings rows in identifier order.
   - At a discard, it copies `from`'s settings to `to`, the new `invited` card.
   - At a merge, it keeps `to`'s settings. Every future lesson that moves gets `from`'s price as a per-lesson override where `from` has a price that differs from `to`'s, with "free" carried as "free" (`fin.md` D6, D3's residual).
3. **Ledgers.** It locks every ledger attached to `from` in identifier order and sets each one's `attached_relationship_id` to `to`.
   - `from` has no `shared` ledger at a discard, since it was provisional or reclaim-pending.
   - At a merge, `from` is an `invited` card, so it has no shared ledger either.
   - A `shared` ledger therefore never moves, which the CHECK of D2 also enforces.
4. **Frames.** In F4c it signals `ledger` to the tutor for each moved ledger.

A table-driven integration test covers the nine paths: the eight discards and the merge. On each path:

- the successor is set;
- every ledger of `from` is attached to `to`, with entries unchanged row by row;
- the settings were copied (discard) or kept with price overrides on the moved lessons (merge).

### D6. One place writes attendance rows (F4b)

- **Today's freeze statements.** Both are driven by student pairs: `FreezeLessonRoster` cross-joins a students array (`queries/lesson_jobs.sql:27-32`), and `FreezeEffectRosters` unnests pairs (`queries/lesson_effects.sql:108-115`). The live join reuses `FreezeLessonRoster` (`meetings/lifecycle.go:572`).
- **The initial freeze.** It gets its own repository method, `FreezeInitialRoster`, called at the tutor's join, the status job, the tutor's cancel and the under-way effects. It takes the lesson identifiers separately from the student pairs. One statement then:
  - inserts the roster rows;
  - inserts the attendance rows, anchored on the lesson, not on the students:
    - for a one-to-one lesson, the lesson's relationship whatever its state, so an `invited` or `provisional` card's empty roster still yields its row;
    - for a group lesson, each roster member's relationship with the tutor that is not discarded;
  - sets `lessons.attendance_written`.

  `FreezeEffectRosters` likewise takes the lesson identifiers as a separate argument.
  - It gets only the identifiers of the lessons the effect freezes: the affected relationship's under-way lessons that `freezeUnderWay` already selects (`tutoring/lesson_effects.go:124-138`), and the lessons a discard cancels (`:182`), never every under-way lesson of the tutor.
  - It writes their attendance rows and sets their flag, as the tutor's cancel does. Cancelled lessons are never charged (`fin.md` D8). Their rows only give a later hand-entered fine its participant (D10).
- **Deployment (owner decision 2026-12-18, pending owner review).** Stop old API and worker processes and drain their transactions before migration 67. Start only the updated processes afterwards. Migration 67 marks scheduled lessons with any existing roster rows as `attendance_exempt`. Completing their rosters does not set `attendance_written` or create attendance, even if purge has since removed every original roster row.
- **The live join.** It keeps a separate method, `AddLiveJoiner`. It inserts the joiner's roster row, and the joiner's attendance row only `WHERE lessons.attendance_written`. It never sets the flag. A lesson frozen before F4b's deployment therefore never gets the flag or a lone late joiner's charge (`fin.md` D8).
- **Tests.** One integration test per freeze point asserts the rows and the flag. Further tests cover an `invited` card's empty roster and a live join on a lesson without the flag.

### D7. The charge job and the ledger choice (F4b)

`finance.charge` runs right after `lessons.status` in `compose.go`.

- **Selection.** It takes up to 100 unhandled attendance rows of `ended` lessons, oldest first, skipping lessons of tutors whose account is deleted or being purged. It runs one transaction per lesson, in the lock sequence of D9. Never split a lesson across passes. Defer the whole next lesson if it would exceed the limit. If the oldest lesson alone exceeds 100 pending rows, process it alone in one transaction.
- **Writes.** It writes the handled marker and the lesson's price at handling (an amount, none, or "free"), and a `charge` where the mark and price charge.
- **Tutor re-check.** Under the profile lock, it re-reads the tutor's account. A missing profile row, or a tutor deleted or being purged, leaves the lesson unhandled and skipped.
- **Retry.** It re-reads the relationship state and the ledger attachment under the locks. A change retries once, then defers with `finance.charge_deferred` at DEBUG. It logs counts through `job.run` and never an amount.

The ledger choice for a participant's `charge` or `fine` follows `fin.md` D6, with one source of truth, the ledger's own attachment:

1. **Shared ledger.** It is the participant relationship's `shared` ledger for a charge if open at scheduled start and `tutor_only_at_freeze` is false, or for a fine if open at cancellation.
2. **Existing tutor-only ledger.** Otherwise, it is the `tutor_only` ledger whose origin is the participant's relationship, if one exists. For a one-to-one lesson, that is the lesson's relationship; for a group lesson, the attendance row's relationship. The entry goes to that ledger wherever it is attached now, so a ledger handed over or kept by a withdrawn card is still found.
3. **New tutor-only ledger.** Otherwise, the service creates that ledger. Its origin is the participant's relationship, and its attachment is the last relationship of the `successor_id` chain. A chain that ends on a discarded relationship without a successor attaches the new ledger to that discarded relationship, which the tutor reads under its label (`withdrawn_student`, or `former_student` after a purge). No charge is skipped.

Tests cover:

- a withdrawn card's lesson that ends after the withdrawal;
- a later fine on a withdrawn card's lesson;
- a fine on the lesson of an `ended` relationship whose student was purged.

### D8. Idempotency for entry and mark writes (F4b, Q2)

- **Table.** `finance_requests` holds:
  - `caller_id`, a foreign key to `users ON DELETE CASCADE`, so a tutor purge removes it;
  - `route`;
  - `key` (1 to 200 visible ASCII characters, as `POST /lessons`);
  - `request_sha256`, over the route, every path identifier and the canonical body;
  - `result_ids`;
  - `created_at`;
  - a unique `(caller_id, route, key)` key.
- **Order**, in the lock sequence of D9:
  1. the profile lock;
  2. the session re-check (`401`);
  3. scope resolution (`404`);
  4. the key lookup.
- **Replay and conflict.** A stored row with the same hash replays by re-reading the entries it names, which never change. A different hash answers `409 idempotency_key_reused`. A new key runs the write and inserts the row in the same transaction. Concurrent requests with one key serialise on the profile lock, and the second replays.
- **Cleanup.** A daily job, `finance.requests_cleanup`, deletes rows older than 30 days.
- **Who uses it.** F4b's mark route uses it from the start, and F4c's money routes reuse it.

### D9. Lock sequences

Every finance position follows F1a's `accounts.md`:

- attendance rows come right after lessons, by `(lesson_id, relationship_id)`;
- finance settings by identifier, then ledgers by identifier (and payment marks, F6), come after review revisions and before attachments, intents and exports.

The paths:

- **Charge job:**
  1. tutor profile (`FOR SHARE`);
  2. the lesson's relationships;
  3. the lesson;
  4. its attendance rows;
  5. the participants' settings rows;
  6. the target ledgers.
- **Mark route:**
  1. tutor profile;
  2. session re-check;
  3. the relationship;
  4. the lesson;
  5. the attendance row;
  6. the key lookup;
  7. settings;
  8. ledgers.
- **Payment, correction, reversal:**
  1. tutor profile;
  2. session re-check;
  3. the relationship;
  4. the key lookup;
  5. settings;
  6. the ledger.
- **Fine:** as above, with the lesson and its attendance rows between the relationship and the key lookup.
- **Carry-over and undo:** as a payment, with both ledgers locked in identifier order.
- **Settings and price routes:**
  1. tutor profile;
  2. session re-check;
  3. the relationship or group;
  4. the lesson, for an override;
  5. the settings row.
- **Hand-over (D5):** within the transition's existing locks, after its lessons and its homework effects (issues, submissions, review revisions):
  1. both settings rows by identifier;
  2. the ledgers of `from` by identifier;
  3. the transition's export step, last.
- **Opening a shared ledger:** at the transition into `active`, after the relationship's existing lock, as an insert guarded by the unique `(origin, kind)` key.

Two race tests prove the orderings that cross:

- the charge job against a hand-over of the same relationship;
- a carry-over against a payment on one of its ledgers.

### D10. Routes and their refusals

These are F1a's `api.md` finance rows, rechecked at the branch cut:

- read the card's finance;
- change finance settings, a group's default price, and a lesson's price or "free" (F4a);
- set an attendance mark (F4b);
- list a ledger's entries (F4a);
- record a payment, fine, correction or reversal (F4c);
- carry over, and undo a carry-over (F4c).

The rules on every route:

- **Scope.** Every identifier is resolved within the calling tutor's scope, and anything outside it answers `404`. A student gets `404` on every F4 route; F6 adds the student's routes.
- For payments and corrections bind the [displayed destination](../specs/api.md#tutor-operations) under lock. Resolve card and ledger scope before replay. Reject an in-scope stale selection on new writes with `409 ledger_changed`.
- **Payments and carry-overs** (D3, T-53). A payment or carry-over that names a `tutor_only` ledger answers `404` unless that ledger is attached to the addressed relationship. A carry-over answers `409` with F1a's codes in four cases:
  - the relationship has no `shared` ledger (`provisional` or `invited`);
  - the card shows no account (a deleted account);
  - the source is not a `tutor_only` ledger of this relationship;
  - the expected amount is stale.
- **Carry-over checks (owner decision 2026-12-18, pending owner review).** Bind both directions to the displayed account and shared ledger. Reject a stale destination with `409 ledger_changed`. A zero or oversized transfer and a fine on an ineligible lesson return `409 not_editable`. See the [request fields](../specs/api.md#tutor-operations).
- **Fines.** A fine's participant is the lesson's relationship, for a one-to-one lesson, or one of its attendance rows. Otherwise it answers `404`. An individual cancellation with a frozen empty roster stays private regardless of timestamps. With no attendance record, equality of opening and cancellation times also keeps the fine private. The owning tutor can reverse a fine by its entry identifier even after withdrawal or student purge. Recheck the original cancellation, participant, ledger origin and current attachment. This exception grants no access to discarded card detail or other writes.
- **Marks.** The mark route on a lesson with no attendance rows (frozen before F4b, or not yet frozen) answers `409 not_editable`.
- **Price fields.** No price field is added to any lesson schema that students receive (the calendar item, `GET /lessons/{id}`). The tutor reads and writes prices only through the finance routes. A contract test asserts that the student lesson schemas have no `price_override` or `free` field.

### D11. Low-balance crossings (F4b)

- **Detection.** Every entry write computes the affected balances before and after, under the relationship's finance settings lock: the relationship's total for the tutor, and the `shared` ledger's balance for the student. A downward crossing of the threshold stamps `tutor_crossed_at` or `student_crossed_at` with the write's time.
- **Not a crossing.** Hand-overs and carry-overs are never crossings (`fin.md` D9), and recoveries stamp nothing.
- **Use.** F9 reads the stamps and sends; F4 sends nothing.

### D12. Withdrawal and purge (F4a)

- **Withdrawal.** The card's ledgers stay attached to the discarded card, read under the label `withdrawn_student` from its discard reason, as `domain.ErasedCardLabel` labels erased cards (`domain/lessons.go:67-72`).
  - **Residual,** recorded in T-34: free-text entry notes survive withdrawal and may name the person. Only the tutor wrote them and only the tutor reads them.
- **Tutor purge.** The tutor purge gains batched finance steps before `DeleteRosterBatchOfTutor`, so no lesson or relationship is deleted while an entry names it. In order:
  1. `successor_id` set to null for the tutor's relationships `WHERE successor_id IS NOT NULL`, in one statement, so a second pass reports no rows and moves on (`PurgeTutorBatch` returns at the first step with rows, `deletion.go:562-571`), and so the relationship batches that `DeleteTutorRelationshipsBatch` runs in identifier order (`queries/relationships.sql:283-290`) never break the self-referencing key;
  2. entries, under the purge's `SET LOCAL`, batched by whole ledgers, so a reversal and its entry are always deleted together;
  3. attendance rows;
  4. ledgers;
  5. finance settings;
  6. request rows, by the user's cascade.
- **Student purge.** It changes nothing in F4 beyond the author's foreign key; F6 adds its receipt and mark effects.

### D13. Frames (F4c)

- Owner decision 2026-12-18 (pending owner review). Notify only the tutor once per distinct ledger touched by entry writes, hand-over or attendance changes in a transaction. Send just the ledger identifier. If the attendance change has no destination ledger yet, send the tutor a lesson change with the lesson identifier instead. Do not open a ledger just to notify.
- The frontend's `isEntityKind` and refetch mapping learn the kind.
- No frame goes to a student in F4.

## Tier, security trigger and threats

- **Tier:** standard for each of F4a, F4b and F4c.
- **Security trigger:** met for each part. Each gets one fresh standard reviewer and one fresh security-profile reviewer over its complete diff.
- **This plan:** reviewed by a security-profile planning reviewer before the owner's approval.
- **Change checks:** one CI `change` dispatch per part.
  - `backend-checks` for every part;
  - `docs-checks` for every part (`fin.md`, `detailed.md`, `observability.md`, `docs/threat-model.md`);
  - `frontend-checks` for F4c.
- **No previews or rendered-screen review:** no page changes.

**Threats by part.** Each part updates `docs/threat-model.md` in its own commit, marking the controls it implements with its evidence, pending owner review:

| Part | Threats | Criteria |
|---|---|---|
| F4a | T-53 (hand-over, successors, the ledger's attachment) | 3 to 5 |
| F4a | T-52 (append-only, same-tutor keys) | 6, 7 |
| F4a | T-34 (withdrawal residual, purge) | 8, 9 |
| F4a | T-5 and T-6 (scope of the settings, price and read routes) | 10 |
| F4a | T-18 | 11 |
| F4b | T-52 (single charge, re-charge by reversal, idempotency of marks, lock order) | 12 to 24 |
| F4b | T-53 (the ledger choice) | 17, 18 |
| F4b | T-18 | 25 |
| F4c | T-52 (single reversal and undo, expected amounts, idempotency) | 26 to 33 |
| F4c | T-53 (carry-over and named-ledger refusals) | 34 |
| F4c | T-5, T-6 (scope) | 35 |
| F4c | T-21 and T-29 (frame recipients, no amounts) | 36 |
| F4c | T-18 | 37 |

After F4c, record the implemented ledger controls under T-52 and T-53. Keep future controls marked as planned. Every part also updates `observability.md` with its events:

- F4a: `finance.settings_changed`;
- F4b: `finance.charge_deferred`, `finance.mark_changed` and the job counts;
- F4c: `finance.entry_written`, which carries kind and identifiers only.

## Acceptance criteria

The integration tests run the real API server, the real worker through `Tick(now)` and the real database. Race tests wait on explicit row locks with `testdb.AwaitDirectWaitersOn`, never sleeps.

1. (F4a) After the migration, every `active` and `ended` relationship has one `shared` ledger, and every relationship has a finance settings row.
2. Each transition into `active` opens the `shared` ledger once, and a reactivation through a merge, a join request or a new invitation keeps it. Proved by a table-driven test over the transitions of `domain/tutoring.go:250-285` that end in `active`.
3. D5's table-driven test over the nine hand-over paths passes.
4. A removal followed by a merge ends with the ledger on the kept relationship.
   - A removal waits on a held submission row of the link (`testdb.HoldRow`), and while it waits, `pg_locks` shows its backend holding no lock on `relationship_finance` or `ledgers`. This proves that the hand-over follows the homework effects.
5. A merge moves a future lesson with the card's differing price as an override, and keeps the kept relationship's settings.
6. The trigger refuses an update of `amount` and a delete outside the purge, and lets the purge and a user's deletion through. The conventions test of D3 passes, and the migration test finds no cascading foreign key into `ledger_entries`.
7. An insert naming another tutor's relationship, lesson or ledger fails on the composite foreign keys.
8. A withdrawn card's ledger reads `withdrawn_student`.
9. A tutor purge completes at batch size 1 for a tutor with:
   - a successor chain;
   - a reversal;
   - a carry-over pair.

   It leaves no ledger, entry, attendance, settings or request row of that tutor. A second pass moves past the successor step.
10. The settings, price and read routes answer `404` to another tutor and to a student. At entry a blocked account gets `403 account_blocked`. A missing or revoked session gets `401`, including at the locked recheck. The contract test of D10 finds no price field in the student lesson schemas.
11. A test proves that no log record of these routes carries a price, threshold or name.
12. The architecture test passes with the new layer row.

13. (F4b) A `Tick` past a lesson's end finds exactly one `charge` per participant. A second `Tick` finds no more, and a cancelled lesson has none.
14. `absent_free` set before the job, followed by two `Tick`s, writes no charge.
15. A lesson handled with no price writes no charge, even after a price is set and the mark changed.
16. Changing a mark twice leaves one unreversed charge. The same mark request with the same `Idempotency-Key` replays, and with a different body answers `409`. A replay answers `403 account_blocked` on a blocked account at authentication and `401` on a revoked session.
17. A lesson that started before the shared ledger opened and ended after it is charged to the tutor-only ledger.
18. After a removal hand-over, and after a merge, a mark change on a past lesson of the discarded relationship lands on the ledger now attached to the successor. A withdrawn card's lesson ending after the withdrawal is charged to its ledger, labelled `withdrawn_student` (D7).
19. A group member who joins a live lesson after the freeze is charged. A group lesson whose participant is purged after the freeze is still charged to that participant's ledger.
20. Each of the four initial freeze points writes the attendance rows and sets `attendance_written`, including for an `invited` card's lesson with an empty roster.
    - Freeze an individual lesson at 09:50 without a student, activate at 09:55 and start at 10:00. Check private charging, reversal and replacement even after purge. A group row stays false when purge empties its roster. F7 and F11 also verify no private lesson, charge or title in student history or exports. F9 verifies no student alert.
    - A live join after the freeze adds the joiner's row.
    - A live join on a lesson without the flag adds a roster row, no attendance row, and leaves the flag unset.
21. The mark route on a lesson without attendance rows answers `409 not_editable`.
22. Race tests:
    - the charge job against a merge;
    - the charge job against a removal;
    - the charge job against a mark change;
    - two mark changes;
    - two writes that cross one threshold, which stamp it once.
23. The charge job skips the lessons of a tutor whose purge has started, and of a tutor whose profile row is missing.
24. The cleanup job deletes request rows older than 30 days and keeps younger ones.
25. A test proves that no `job.run`, finance or mark log record carries an amount, a note, a name or an `Idempotency-Key` value (F4's half of `fin.md` criterion 14).

26. (F4c) A fine writes one `fine`.
27. A fine on a lesson cancelled while the card was `invited`, written after activation, lands on the tutor-only ledger.
28. A fine on a past lesson of a merged card that had no ledger creates one attached to the kept relationship.
29. A second reversal of an entry answers `409`, and so does any reversal of a transfer or of a reversal.
30. Concurrent payment requests with one `Idempotency-Key` write one entry, the second waiting on the profile lock. The same key with a different amount, or on a different ledger, answers `409`.
    - Repeat for corrections. Race both forms against activation, new private ledger creation, recipient change and loss of shared access. Require `409 ledger_changed` within scope and `404` after detachment or on another tutor's card. Check no entry, shared note, frame or rate slot on refusal. An authorized exact replay after private creation succeeds once. Reject private note sharing with `422`.
31. A carry-over whose expected amount is stale answers `409`. A carry-over of a debt moves it to the shared ledger.
32. A carry-over undo is accepted once, and a second undo answers `409`. An undo with a stale expected amount answers `409`, and an undo of an undo answers `409`.
33. One test proves each ledger's balance over every kind, and that a carry-over and its undoing leave the relationship's total unchanged.
34. A carry-over is refused for a `provisional` relationship, for a card with no account, and for a source ledger attached to another card of the same tutor. A payment naming that ledger answers `404`.
35. Every route answers `404` to another tutor and to a student, and `403 account_blocked` for a blocked account at authentication or `401` for a revoked session, also on a replayed key.
36. The real listener observes one `ledger` frame per affected ledger per transaction for the tutor only, with the lesson fallback of D13 for a mark without a ledger. Replays and refusals send none. No payload carries an amount.
37. A test proves that no log record of the money routes carries an amount, a note, a name or an `Idempotency-Key` value.
38. The race test of a carry-over against a payment on one of its ledgers passes. Each part's CI `change` run passes on its branch's one commit.

## Files

- **F4a:**
  - `backend/migrations/<next>_finance_ledgers.sql`, `backend/queries/finance.sql`;
  - `backend/internal/repositories/finance.go`, `backend/internal/services/finance/`, `backend/internal/domain/finance.go`, `backend/internal/schemas/finance.go`, `backend/internal/api/finance_routes.go`;
  - `internal/services/schedule` (F2's hand-over operation);
  - the tutoring transitions (`acceptance.go`, `links.go`, `cards.go`, `join_requests.go`, `deletion.go`);
  - `backend/internal/conventions/`;
  - `knowledge/architecture/detailed.md`, `knowledge/specs/observability.md`, `docs/threat-model.md`;
  - `knowledge/plans/fin.md` (the three rows);
  - tests.
- **F4b:**
  - a second migration (`finance_requests`);
  - `queries/lesson_jobs.sql`, `lesson_effects.sql`;
  - `meetings/lifecycle.go`, `startup/compose.go`, `domain/lesson_jobs.go`;
  - the finance service's job, marks and idempotency;
  - `observability.md`, `docs/threat-model.md`;
  - tests.
- **F4c:**
  - the finance service's writes;
  - `domain/signals.go`, `domain/errors.go`;
  - `frontend/src/lib/realtime/frames.ts`, `realtimeContract.ts`, `frontend/src/app/liveRefetch.ts`;
  - `detailed.md:116`, `observability.md`, `docs/threat-model.md`;
  - tests.
- **Every part:**
  - the generated sqlc output and API client;
  - `knowledge/reviews/slice-10-known-limitations.md`, only if a gate fails.

## Order of work

F4a, F4b and F4c merge in that order, one at a time. Each is gated before the next is cut. F10 may run beside them (`fin.md` section 7).

## Risks

- **The ledger choice:** D7 uses the ledger's attachment as the one source of truth, creates a ledger where none exists instead of skipping, and criteria 18, 27 and 28 test it.
- **Missing attendance rows:** D6 puts them into the freeze statements themselves, and criterion 20 tests each freeze point.
- **Lock order across nine hand-over paths and three job and route families:** D9 writes every sequence out, and criterion 22 and two crossing races test them.
- **The append-only trigger's purge switch:** `SET LOCAL` lives only in the purge step's transaction, and criterion 6 proves that a delete without it fails.
- **Test budget:** about forty integration tests across three parts. Each part shares one seeded fixture per file and is checked against ADR-0026's CI budget before its gate.

## Owner decisions

On 2026-12-18 the owner confirmed D2, D3 and D5 as amended for F2 and the existing bank query. D10 closes lesson price changes at cancellation or the first handled participant, even for a free or unpriced lesson. Compare the previous override and free flag under lock. Include API wiring, generated clients, route queries, SQL mappings, specifications and their tests in F4a.

- **Q1:** A, decided by the owner on 2026-12-01: three changes F4a, F4b and F4c in that order. `fin.md` section 7 is revised in F4a's commit.
- **Q2:** A, decided by the owner on 2026-12-01: idempotency keys are kept for 30 days in their own table and removed by a daily cleanup job.

**A later decision refines D11.** The owner approved [F9's task plan](fin-f9-finance-reminders.md#owner-decisions) on 2026-12-02. Under it:

- F9 does not read the crossing stamps afterwards.
- F9a queues its low-balance Recent updates row and outbox emails inside F4b's crossing transaction. They are keyed per relationship, recipient and UTC day.
- F4b still writes the stamps, which the morning summary's count of students below their threshold may read.

## Owner questions

- **Q1. One change or three?** **A (recommended):** three changes F4a, F4b and F4c, in that order (D1). `fin.md` section 7 is revised in F4a's commit, and each part gets both reviewers. B: one change `feat/ledger-core`, with one reviewer pair over the whole diff.
- **Q2. How long are finance idempotency keys kept?** **A (recommended):** 30 days in their own table, then deleted by a daily job (D8). B: for ever, in the same table, with no cleanup job.
