# Task plan: F8, the monthly report and other income and expenses (`feat/finance-reports`)

Status: approved by the owner on 2026-12-01 with the answers under Owner decisions. Each part is implemented as its own change when the finance stage reaches it.

Written against `main` at `5c32b828` ("Add the redesign rows R12 to R17 from the owner's review of the local demo").

F8 depends on:

- F5b ([F5's plan](fin-f5-ledger-tutor-ui.md#owner-decisions), the Finances page);
- F6b ([F6's plan](fin-f6-ledger-student-view.md#owner-decisions), the `receipt` context and its download kinds);
- F7b ([F7's plan](fin-f7-ledger-student-ui.md#owner-decisions), the finance folder split).

Every line reference is rechecked on the `main` the branch is cut from. Statements this change adds to `docs/` stay pending owner review.

- **Plan row:** F8 of the [finance stage plan](fin.md#7-changes-in-order) (`fin.md:430`): "D11 and D14: income, expenses, their receipts, the monthly report, backend and pages". The trigger is met: receipts on records (T-13).
- **Acceptance:** `fin.md` criterion 9 (`fin.md:516`): an integration test seeds a month of entries and lessons and reads the report's figures exactly as D11 defines them.
- **Reference study:** [`ui-reference-finance-2026-12-01.md`](../research/ui-reference-finance-2026-12-01.md), screen 6, and its questions on report dating and on the forecast and comparison. Screen 6 compares four products read first-party.

## The owner's chosen layouts

On 2026-12-07 the owner compared static previews of the open layouts, three or four variants per screen with their pros and cons, in both themes at 1280 and 360 px, and chose (pending owner review):

| Screen | Chosen | What it fixes | Change |
|---|---|---|---|
| The «Отчёт» tab | **A** | Month arrows, then tiles: earned, received, other income, expenses and net, each with its change against the previous month written in words; tiles of lessons held, cancelled and the load in hours; the forecast as a separate block for the current month only; corrections on their own line; a negative net with a minus sign and «меньше нуля»; on phones the tiles fall into two columns. No comparison table, chart or text summary | F8b |
| The «Доходы и расходы» tab | **A** | One table of the month's records with the filter «Все / Доходы / Расходы», «Добавить запись», and the record dialog; not two columns and not groups by category | F8b |

Each choice stays within this plan's decisions; it adds no rule of its own. The previews stay in the session's scratch folder and are not committed.

## Problem

The tutor can see balances (F5) but not what they earned or received in a month, and has nowhere to record income and expenses outside the ledgers. `fin.md` D11 defines the monthly report and D14 the records. Nothing in the code holds either.

## Outcome

- **Records.** The tutor records other income and expenses: amount, date, category, optional note, optional receipt picture. The tutor can edit and delete them.
- **Report.** The tutor reads a monthly report in their timezone. It is computed at read time from entries, lessons and records, and shows:
  - earned and received;
  - other income and expenses, and net;
  - lessons held and cancelled, and the load in hours;
  - the previous month for comparison;
  - the forecast from scheduled lessons.
- **Pages.** The Finances page gains the tabs «Отчёт» and «Доходы и расходы».

## Facts

1. **Lessons.** Lessons have `starts_at` and `duration_minutes`, from 15 to 240 (`backend/migrations/00009_schedule.sql:48-49`). They are indexed by `(tutor_id, starts_at, id)` (`:78`). Lesson statuses are `scheduled`, `live`, `ended` and `cancelled`.
2. **Timezone.** The tutor's timezone is a column of the user row (`migrations/00002_accounts.sql:14`).
3. **F4's ledger.**
   - Entries are append-only, with `kind`, signed effect by kind, `created_at`, `lesson_id` and `reversed_entry_id` (F4 D2, D3).
   - Attendance rows carry the mark and the handled price (F4 D2).
   - A lesson's price is its override, its "free" flag, the relationship's default, or the group's default per participant (`fin.md` D7, F4 D2).
4. **F6b's receipts.**
   - The `receipt` context and the `payment_mark` and `ledger_entry` kinds, which hold kind bytes 9 and 10.
   - Byte 11 is reserved for `finance_record` (F6 D6).
   - The upload scope kind is `relationship`, but D14's records belong to no relationship.
5. **F5b's page.** `/finances` lists balances, with a filter row. The tutor-only modules sit in `src/features/finance/tutor/` (F7 criterion 16e).
6. **Limits.** Categories and notes are at most 500 characters (F1a Q6, `fin-f1a-contracts.md`). Amounts are at most 1,000,000.00 ₽ per record (`fin.md` D5).

## Decisions

### D1. Two changes (Q1)

- **F8a `feat/finance-records-report`** is the backend:
  - the `finance_records` table;
  - its routes;
  - its receipts, under the `finance_record` kind and the existing tutor-only scope;
  - the report route;
  - the tutor purge's steps.
- **F8b `feat/finance-reports-pages`** is the frontend:
  - the «Отчёт» tab;
  - the «Доходы и расходы» tab;
  - the record dialog.

Each part is one branch and one commit, with both reviewers. F8b gets its own rendered-screen review. F8a's commit revises `fin.md` section 7, including the row count that `fin.md` criterion 1 checks, as the splits of F4 to F7 do.

### D2. Records (F8a)

**Table.** `finance_records` has these columns:

**Columns:**

- `id`, `tutor_id`. The foreign key to the tutor's user row is `RESTRICT`, never a cascade, so the tutor purge deletes records explicitly.
- `kind`: `income` or `expense`.
- `amount bigint`, from 1 to 100000000 kopecks.
- `occurred_on date`.
- `category`, 1 to 500 characters, trimmed.
- `note`, at most 500 characters.
- `version integer`, starting at 1 and raised by every change.
- `created_at`, `updated_at`.

The table is indexed by `(tutor_id, occurred_on, id)`.

**Editable** (Q4). Records are not ledger entries: `fin.md` D14 makes them tutor-only notes of money that never moved through a ledger.

- **Changes.** The tutor can change and delete them. A change resolves the record in the caller's scope (`404`) before any write. It takes the tutor's profile lock and the record row, and checks the request's integer `version`. A stale version answers `409 conflict`.
- **Retry after a lost answer.** `PATCH` and `DELETE` take no `Idempotency-Key`; the `version` check guards them instead. A retried `PATCH` whose earlier attempt succeeded gets that `409`. The dialog then follows the changed-meanwhile rule (D4), and the refetched list shows the tutor their own change.
- **T-52.** F8a's threat-model update states that records are tutor-owned mutable notes outside T-52's append-only control. Editing a record changes past reports, and the export (F11) carries current values.

**Routes**, all tutor-only. Any other caller gets `404`, as F4 D10 does, and an unconfirmed tutor gets `403`.

- `GET /finance/records?month=YYYY-MM&kind=&cursor=` lists the month's records, by descending occurrence date and then descending identifier, 50 a page.
- `POST /finance/records` creates a record under an `Idempotency-Key` in F4's `finance_requests`. The hash covers the body, `receipt_upload_id` included.
  - A replay re-checks the scope.
  - It then answers the record as it is now, or `404` once it is deleted, as F6 defines for marks.
  - Records are capped at 100 per tutor per UTC day through `ReserveRateLimitSlotBelow`; the 101st answers `429`.
- `PATCH /finance/records/{id}` changes a record with the full form and version. Keep the picture unless the tutor supplies a replacement or sets `remove_receipt`. Refuse both together.
- `DELETE /finance/records/{id}?version=…` deletes a record and returns 204. Creation returns 201 and updates return 200, both with the record.
- `GET /finance/record-categories` lists the tutor's distinct categories, at most 50, most used first. They are suggestions for the category field.

**Receipts.**

- **Scope.** They reuse the existing tutor-only scope of the library context (`ownLibraryScope`, `services/files/upload_contexts.go:88-100`). That scope has a null scope row and admits only the tutor, so no new `scope_kind` and no CHECK change are needed.
  - The `receipt` context's policy admits that scope only for a confirmed tutor. An unconfirmed tutor gets `403 email_not_verified`, as for library uploads (`api/library_uploads_test.go:282-298`) and the records routes.
  - Open counts and the capacity class come from the receipt policy, and the hourly limit comes from the receipt target (`upload_contexts.go:249`).
- **Reference kind.** `finance_record` takes the byte reserved after F6's two. A kind-byte test pins it, as F6's criterion 23 does.
- **One per record.** A record has at most one receipt, enforced by a unique partial index like F6's `ledger_entry` one.
- **Binding** requires:
  - context `receipt`;
  - the tutor-only scope;
  - the caller as uploader;
  - a pending, unexpired upload.

  Anything else answers `404`, including a relationship-scoped or student upload.
- **Allowance.** F6's 25 MB per-student allowance does not apply. Its check skips a null scope, both at admission and at completion. The receipt counts against the tutor's quota only.
- **The other direction.** A null-scope receipt cannot be bound to F6's `ledger_entry` or `payment_mark`: those bindings require the `relationship` scope, so they answer `404`.
- **Replacing or removing.** A `PATCH` that replaces or removes the receipt releases the old one through `library.ReleaseReferences`, with its quota charge. Delete releases it the same way.
- **Minting.** Only the tutor mints a `finance_record` address (`fin.md` D13). Serving re-runs the reference check, so a deleted record's address answers `404`. F8a checks that F1a's `AGENTS.md` and ADR-0009 text for `finance_record` says the same (T-41).
- **Per response.** Addresses are minted per response on the records list, at most 50 per answer. The cap comes from the page size.
- **Exports.** Receipts stay out of every export (F6 D6, F11).

**Lock sequence:**

1. the tutor's profile;
2. the session re-check;
3. the key lookup;
4. the daily slot;
5. the record;
6. the attachment and intent.

Records sit beside ledgers in the lock order: after ledgers and payment marks, before attachments. F8a adds them to `accounts.md`'s finance positions.

**Tutor purge.** These are batched steps that report counts, so `PurgeTutorBatch` moves on when none remain (`tutoring/deletion.go:534-571`). They run after F6 D7a's receipt and mark steps and before F4's entry step. The final `PurgeUploadsOf` then removes the released rows.

1. Release the records' receipts and their quota charges.
2. Delete the records.

### D3. The report (F8a)

`GET /finance/report?month=YYYY-MM` is tutor-only and `no-store`.

**The month's bounds.** The month is taken in the tutor's timezone, from its first instant to the first instant of the next month.

- The bounds are computed with `time.LoadLocation` and the injected clock.
- An invalid stored zone is an error, logged by kind, and the route answers `500`. It never falls back to UTC.

**Scope.** Every figure covers all the tutor's ledgers: shared, tutor-only, handed over, and those of withdrawn or purged cards. It also covers all of the tutor's records.

**Figures** (`fin.md` D11). Every amount is computed in one grouped query per figure family.

- **Earned:** `charge` and `fine` entries, minus their reversals, each dated as Q2 decides.
- **Received:** `payment` entries, minus their reversals, each dated by when it was written.
- **Other income and expenses:** the records whose `occurred_on` is in the month.
- **Net:** received plus other income minus expenses.
- **Transfers** are excluded, since they move money between the tutor's own ledgers.
- **Corrections** are listed apart as «Корректировки», with their up and down sums net of their own reversals, dated by when written. They are not in earned or received.
- **Negative figures.** Under Q2 B a figure can be negative, for example earned in a month of late reversals. Under Q2 A, earned cannot go negative, but net can. The tile shows it with a minus sign and the word «меньше нуля» for the comparison.

**Dating** (Q2, widened). Charges and fines are written only when the charge job runs, 30 minutes or more after the lesson's scheduled end (F4 D7), so their write time and their lesson's month can differ.

- **Q2 A (recommended): charges by the lesson, fines by when written.**
  - A charge and its reversals count in the month of the charge's lesson's `starts_at`, as held lessons do, so earned and held agree.
  - A fine and its reversals count in the month the fine was written. `fin.md` D10 lets a tutor fine a cancelled lesson "later" with no limit, and a fine dated by an old lesson could land outside the report's 25-month window and show nowhere.
  - A charge's reversal reaches its lesson through `reversed_entry_id`, since F4 D2 puts `lesson_id` only on charges and fines.
  - A mark change months later therefore moves the lesson's past month. That month's figures are a read of current data.
  - TutorCruncher offers dating by lesson date (study screen 6, source [10]).
- **Q2 B: by when written.** Every entry counts in the month its row was written. Earned and held may disagree near the end of a month.
- **Q2 C: all by the lesson,** fines included, with the risk above.

Either way, payments and corrections are dated by when they were written. Records are dated by `occurred_on`.

Past months can still change: a lesson ending near midnight on the last day is charged after the month ends, a record with a past date can be written, and the tutor can change their timezone. The report is a read of current data, not a frozen statement.

**Lessons.** Lessons are counted by `starts_at` in the month:

- **held:** `ended`, with no `not_held` attendance row. A lesson that has no attendance rows (its roster froze before F4b) counts as held if it is `ended`.
- **cancelled:** `cancelled`.
- **load:** the sum of held lessons' `duration_minutes`, in hours with one decimal.

**Previous month.** The same figures for the previous calendar month, in one more pass of the same queries. The page shows the difference.

**Forecast** (Q3). Given only for the current month and future months.

- **Lessons covered:** every lesson whose `starts_at` is in the month and that is still to be charged:
  - `scheduled` lessons, including overdue ones waiting for the status job;
  - `live` lessons;
  - `ended` lessons whose attendance rows the charge job has not yet handled.

  Lessons that are charged or cancelled are not covered. The block says «ожидают начисления: n» for the ended ones.
- **Price and participants:** this is F8a's own work item, since F4's approved plan has no resolver for future lessons.
  - **Price.** F8a extracts the price rule that F4b's charge job applies at handling into one shared function, as it exists at F8a's branch cut. The job and the forecast both call it, so the forecast cannot drift from the charge.
    - **The refactor of F4b's charge job** is mapped under T-52. F4b's charge tests must pass unchanged.
    - **Marks.** The projection applies the existing attendance marks, as the job does: an `ended` lesson's `absent_free` or `not_held` participant adds nothing.
  - **Participants.** A participant projection mirrors `FreezeInitialRoster`'s rules (F4 D6):
    - for a one-to-one lesson, the lesson's relationship whatever its state;
    - for a group lesson, the frozen attendance rows once they exist, and before that each current member whose relationship with the tutor is not discarded.
  - **Override.** An override or "free" applies to every participant (`fin.md` D7).
  - **Test.** It proves that a lesson's forecast equals the charges written after one `Tick` past its end, with nothing changed in between.
- **No price:** lessons with no price are counted apart as «без цены: n».
- **Cards without an account:** lessons of `invited` cards are included, since they will be charged (F4 D7).

**Bounds.** A month outside the twelve months before the current month and the twelve after it answers `422`. That allows 25 months, each read in two passes. No rate limit is added: the reads are indexed and per tutor, which is accepted. The query plan uses `ledger_entries (tutor_id, created_at)`, `ledger_entries (tutor_id, lesson_id)` and `ledger_entries (reversed_entry_id)` for Q2 A, and `lessons (tutor_id, starts_at)`. F8a adds the entry indexes if F4 did not.

### D4. The pages (F8b)

**Tabs.** `/finances` gains `RouteTabs`, kept in `?tab=`:

- «Ученики», F5b's list and the default;
- «Отчёт»;
- «Доходы и расходы».

**The «Отчёт» tab.**

- **Month switcher:** «‹ Ноябрь 2026 ›», kept in `?month=`.
- **Money tiles,** in a grid: «Заработано», «Получено», «Прочие доходы», «Расходы» and «Итого», each with «на 1 200 ₽ больше, чем в октябре» or «меньше». The change is in words, never in colour alone.
- **Lesson tiles:** «Проведено уроков», «Отменено» and «Нагрузка, ч», each with the same comparison.
- **Forecast block,** for the current and future months only: «Прогноз до конца месяца: 18 000 ₽ за 12 уроков», plus «без цены: 2» when there are any.
- **Corrections:** one line under the tiles.
- **Charts:** none. Each figure is a number with its comparison. Three products the study read show charts: TutorCruncher, Zoho Invoice and Wise (screen 6). A single month's figures read faster as numbers, and a chart can follow later.
- **Empty month:** «За этот месяц нет записей.».

**The «Доходы и расходы» tab.**

- Owner clarification, pending review. Offer arrows and a month field for all record dates, including archived months outside the report window. Returning to the report from outside its twelve months either side opens the current month.
- A pressed-state filter, «Все», «Доходы» or «Расходы».
- The list, with columns date, category, amount with its sign and kind, note, and «Чек».
- The primary action «Добавить запись».
- Each row has a menu with «Изменить…» and «Удалить…». «Удалить…» is a destructive confirmation that opens on Cancel.

**The record dialog.**

- The kind, as radio buttons «Доход» and «Расход»; focus starts on it.
- Amount (`MoneyField`).
- Date, today by default.
- Category: a text field with the tutor's categories as suggestions (`datalist`).
- Note.
- Receipt: F7's receipt field, with the tutor-only scope.
- Creating follows F5 D4's key lifecycle. Changing and deleting use the record's `version`, with no key. The dialog takes the `version` when it opens and keeps it, even when the list refetches behind it, as F5 keeps the expected amount.

**Rendering and live updates.**

- Categories and notes render as text nodes (T-14).
- A new identifier-only `finance_record` frame kind goes to the tutor alone on every record write. It is added to `realtime-and-video.md`, with a contract test that no student receives it. It refetches `['finance', 'tutor']`, as `ledger` frames do.

**Focus.** One row per move, each with its own `toBeFocused` test. The untestable rows follow F5 Q6 A and F7 Q6 A.

| Move | Focus goes to |
|---|---|
| Switch the month | the switcher button pressed, with the month announced |
| Open «Добавить запись» | the kind radios |
| Save a record | «Добавить запись», with «Запись сохранена.» announced |
| Open «Изменить…» | the kind radios |
| Save a change | the row's menu button, or the list heading if the row leaves the month, filter or loaded pages, with «Сохранено.» announced |
| Open «Удалить…» | Cancel |
| Delete a record | the list's heading, with «Запись удалена.» announced |
| Escape or Cancel in the record dialog or the delete confirmation | the opener, per shared behaviour (`pages.md`) |
| A stale-version `409` on saving a change. Its test changes the record through the API in Arrange while the dialog is open, then saves in Act. | F5's changed-meanwhile rule (`fin-f5:367`, `pages.md`): the dialog closes, the list refetches, and the changed-meanwhile notice is focused |
| A `404` on saving a change, or on confirming a delete, of a record deleted elsewhere (F5 Q6 A: a deletion made through the API sends a `finance_record` frame, so the live-removal row closes the dialog first, and frames may not be held) | the dialog closes and the changed-meanwhile notice is focused |
| The live refetch removes the record while its dialog is open | the dialog closes and the changed-meanwhile notice is focused, as the shared behaviour on live refetch requires |
| A lost answer (F5 Q6 A) | «Повторить» |

## Tier, security trigger and threats

- **Tier:** standard for F8a and F8b.
- **Security trigger:** met for both.
  - F8a: receipts on records in a tutor-only scope (T-13, T-35), a new download kind and its mint rules (T-27, T-41), tutor scope (T-5, T-6), retention and purge (T-34), money records and the refactor of the charge job's price function (T-52).
  - F8b: rendering of categories and notes (T-14).
- **Reviews.** This plan gets a security-profile planning reviewer before the owner's approval. Each part gets a fresh standard reviewer and a fresh security-profile reviewer.
- **Threat model.** Each part updates `docs/threat-model.md` with its evidence.
- **Change checks:**
  - F8a: `backend-checks` and `docs-checks`;
  - F8b: `frontend-checks`, `e2e` and `docs-checks`.

## Acceptance criteria

Each test has one Act.

1. (F8a) **The report's figures** (`fin.md` criterion 9). An integration test seeds one month through the real routes and the worker's `Tick(now)` with the injected clock, never by raw inserts. The month is in the tutor's timezone and holds:
   - charges, fines and payments;
   - a reversal of a charge from the previous month;
   - a correction and its reversal;
   - a transfer pair;
   - an income record and an expense record;
   - held, `not_held` and cancelled lessons.

   The test then reads the report. Each figure equals a literal constant written in the test's Assert, worked out by hand when the test was written.
2. A lesson that starts at 22:30 on the month's last day, in a timezone with a DST change in that month (`Europe/Berlin` in October), and is charged after midnight, counts in the month Q2 decides. Under Q2 A, that is the lesson's month.
3. The report for a month, read first in Arrange, has figures equal to the "previous month" figures of the report for the next month, read in Act.
4. The forecast for the current month covers its remaining lessons, with:
   - an override on a group lesson of two participants, counted twice;
   - a "free" lesson;
   - a relationship default;
   - a group lesson with three members, one of whose relationships is discarded, counting the two whose relationships are not discarded;
   - a lesson with no price, counted in «без цены».
4a. The forecast for a future month starts at that month's first instant.
4b. A lesson's forecast equals the charges written after one `Tick` past its end, with nothing changed in between.
4c. An ended, unhandled lesson whose participant is marked `absent_free` adds nothing to the forecast for that participant.
5. A month 13 months back answers `422`.
5a. A tutor whose stored timezone is invalid gets the structured `internal` error, and the error kind is logged. `PATCH /users/me` refuses unknown zones, so Arrange writes the bad zone directly to the test database's user row.
6. A record above 1,000,000.00 ₽ answers `422`.
6a. A change with a stale `version` answers `409`.
6b. A create with the same key and a different body answers `409`.
6c. A replayed create after the record was deleted answers `404`.
6d. The 101st record of a UTC day answers `429`.
7. Another tutor gets only their own records, categories and report, and gets `404` on changes to another tutor’s record. Students get `404` on these routes. An unconfirmed tutor gets `403`.
8. The tutor mints a record receipt's address.
8a. Another tutor and a student get `404` on minting it.
8b. Deleting the record releases the receipt and its quota charge.
8c. An address minted before the deletion answers `404` when served after it.
8d. Binding a relationship-scoped or student upload to a record answers `404`.
8e. The kind-byte test maps `finance_record`, and the `ref` parser accepts it.
8f. A tutor's null-scope receipt bound to a payment entry answers `404`. An unconfirmed tutor cannot start a receipt upload.
9. A tutor purge at batch size 1, of a tutor with records, record receipts and one pending tutor-scope upload, leaves no record and no receipt. The tutor's `file_usage_bytes` for them returns to zero.
10. Neither export contains a record receipt.
11. A test proves that no log record of these routes carries an amount, a category, a note, a file name or an `Idempotency-Key`. The events are named in `observability.md`: `finance.record_written`, `finance.record_deleted` and `finance.report_read`.
11a. A `finance_record` frame reaches the tutor and no student. Proved by the real listener and a contract test.

12. (F8b) The «Отчёт» tab shows each figure of criterion 1's month with its comparison in words.
13. Switching to the previous month keeps `month=` in the address, and Back returns.
14. The forecast block is shown for the current month and not for a past month.
15. Saving «Добавить запись» as an expense with a category and a receipt adds the row with «Чек».
16. Confirming «Удалить…» removes the row.
17. A category containing `<b>x</b>` renders as literal text.
18. Every unmarked row of the focus table has its own passing `toBeFocused` test.
18a. Open and edit a record from March 2001 and return to the current report. Hold two real creates across month navigation and check that a late reply for the first key leaves the second retry intact, with one row per key.
19. Each part's readiness report has its sections. F8b's includes a Rendered-screen review of both tabs, the dialog, an empty month and the error states, in Russian (English for overflow), light and dark, at 1280, 800 and 360 px. Each part's CI `change` run passes on its branch's one commit.

## Previews

The previews are local, ignored by Git and not kept in the repository; the owner reviewed them before approving this plan.

Static previews in gitignored `backend/tmp/mockup/fin-f8/`, with synthetic data, both themes, desktop 1280 and 360 px, in the palette the owner chose for R17 ([interface rework plan](ui-rework.md#7-changes-in-order)):

- `report.html`: the «Отчёт» tab for the current month, and for a past month without the forecast;
- `records.html`: the «Доходы и расходы» tab and the record dialog.

## Files

- **F8a:**
  - The owner clarified the file list on 2026-12-20, pending owner review. This part includes the generated sqlc and API client types, upload and download routes, the scoped refusal table, and the client parser, live refetch and their tests for the identifier-only frame.
  - Migration 72: `finance_records`, the `finance_record` reference kind, its unique receipt index, and the entry indexes D3 names;
  - `backend/queries/finance_records.sql`, `finance_record_purge.sql`, `finance_report.sql`, receipt and attachment queries, finance repositories, `services/finance/` (records, report);
  - `services/files/` (the receipt policy for the tutor-only scope, the kind, the authorization, the allowance's null-scope skip);
  - `services/finance/` (the shared price function, extracted from F4b's charge job);
  - `api/finance_routes.go`, `schemas/finance.go`, `domain/finance.go`, `domain/signals.go`;
  - the existing tutor purge steps in `services/finance/receipt_purge.go` and `repositories/finance.go`;
  - `knowledge/specs/api.md`, `knowledge/specs/accounts.md` (the lock position), `observability.md`;
  - `docs/threat-model.md`, `knowledge/plans/fin.md`;
  - tests.
- **F8b:**
  - `frontend/src/features/finance/tutor/` (the tabs, the dialog, texts);
  - `frontend/src/features/finance/shared/ReceiptField.tsx` for the explicit tutor record upload without relationship scope. Preserve relationship scope for payments and payment marks (owner decision, pending review);
  - use the frame and refresh support shipped in F8a;
  - `knowledge/design/web/pages.md`, `states.md`, `docs/threat-model.md`;
  - Playwright tests in `frontend/e2e/finance-tutor.spec.ts`.

## Order of work

F8a, then F8b. Each is gated before the next is cut.

## Risks

- **Report performance:** the queries read one month of the tutor's entries and lessons through indexes, so they scale with one tutor's activity.
- **Dating surprises:** under Q2 A, a late mark change moves its lesson's past month, and a late fine counts in the month it was written. The report is a read of current data, and lists corrections apart.
- **Forecast accuracy:** it is an estimate from today's schedule and prices, labelled «Прогноз».

## Owner decisions

All decided by the owner on 2026-12-01, after seeing the previews:

- **Q1: A.** Two changes: F8a, then F8b.
- **Q2: A.** Charges and their reversals count in the month of their lesson. Fines, payments and corrections, with their reversals, count in the month they were written.
- **Q3: A.** The report keeps both the forecast and the comparison with the previous month.
- **Q4: A.** Records can be changed and deleted.

## Owner questions

- **Q1. One change or two?**
  - **A (recommended):** F8a (the backend), then F8b (the pages).
  - B: one change.
- **Q2. In which month do charges and fines count?** The charge job writes them 30 minutes or more after the lesson ends, so their write time and the lesson's month can differ. TutorCruncher offers dating by lesson date (study screen 6, source [10]).
  - **A (recommended):** charges and their reversals count in their lesson's month, so earned and held agree. Fines and their reversals count in the month they were written, since a fine may come long after a cancelled lesson. Payments and corrections are dated by when they were written. A late mark change moves the lesson's past month.
  - B: every entry by when it was written. Past months change less, but earned and held may disagree near the end of a month.
  - C: charges and fines both in their lesson's month. A late fine on an old lesson may then fall outside the 25-month window and show in no report.
- **Q3. The forecast and the comparison** (no product the study read has them).
  - **A (recommended):** keep both, as `fin.md` D11 decided.
  - B: keep the comparison and drop the forecast.
  - C: drop both.
- **Q4. Can the tutor change and delete records?**
  - **A (recommended):** yes. They are the tutor's own notes, not ledger entries.
  - B: append-only like the ledger, corrected by a negative record.
