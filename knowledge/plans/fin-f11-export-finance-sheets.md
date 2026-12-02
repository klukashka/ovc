# Task plan: F11, finance sheets in the data export (`feat/export-finance-sheets`)

Status: approved by the owner on 2026-12-02 with the answers under Owner decisions.

Written against `main` at `9d778539` ("Update react-router, cross-spawn, minimatch and ws for the advisories of 2026-12-01"). F11 depends on:

- F6 ([F6's plan](fin-f6-ledger-student-view.md#owner-decisions): the student's read, payment marks, the `receipt` context mapped to "not exported");
- F8 ([F8's plan](fin-f8-finance-reports.md#owner-decisions): records and the monthly report);
- F10 ([F10's plan](fin-f10-lesson-private-notes.md#owner-decisions): `private_note` in the tutor's data copy under version 1, `null` in the student's).

None of them is merged at `9d778539`, so every line reference into finance code is to its plan, and every reference is rechecked on the `main` the branch is cut from. Statements this change adds to `docs/` stay pending owner review.

- **Plan row:** F11 of the [finance stage plan](fin.md#7-changes-in-order) (`fin.md:433`): "D17". The trigger is met: the export (T-48), and personal data kept after a discard or deletion (T-34).
- **Acceptance:** `fin.md` criterion 12 (`fin.md:526`): the tutor's `tables.xlsx` holds the four finance sheets, `data.json` says `"format_version": 2`, and no receipt file is in the archive. F11 also proves the export half of criterion 8 (`fin.md:515`), which F6 leaves to F11 (`fin-f6-ledger-student-view.md:337`), and of criterion 11 for the Lessons sheet, which F10 leaves to F11 (`fin-f10-lesson-private-notes.md:169`).

## Problem

FR-18 gives every user a copy of their data. Once F4 to F10 merge, a tutor's money records (ledgers, entries, payment marks, income and expenses, the monthly report) and a student's balance with each tutor are data OVC holds about them, but the export carries none of it. `fin.md` D17 decides what the export gains; nothing implements it.

## Outcome

- **A tutor's export** gains the sheets Ledger, Payments, Income and expenses and Monthly report, and matching arrays in `data.json`. The Lessons sheet gains the «Заметки и план» column from F10.
- **A student's export** gains, for each tutor with whom their relationship is `active`, that shared ledger's entries in the student projection and the student's own payment marks, in two sheets and one `data.json` array.
- **Neither export** holds a receipt file or a field naming one, a tutor-only ledger in a student's archive, another participant's amount, a hidden correction note, income, expenses or a private note in a student's archive.
- `data.json` says `"format_version": 2` for both roles.
- **The invalidation table** states, for each finance effect of `fin.md` D2 to D4, which row withdraws the exports it makes stale, and tests prove it.

## Facts

1. **The export package** is `backend/internal/services/export/` (`tutor*.go`, `student*.go`, `archive.go`, `inventory.go`, `invalidation.go`). The archive is a ZIP of `tables.xlsx`, `calendar.ics`, `data.json` and `files/<kind>/…`, written by OVC's own writers in `backend/internal/exportformat/` (`knowledge/specs/files.md:314`). The tutor's write order is files, tables, calendar, data (`tutor.go:192-208`).
2. **Sheets** are catalogue constants in `backend/internal/core/export_text.go:10-28`; `StudentExportSheets` is at `:49-53` and `TutorExportSheets` at `:101-106`, columns at `:55-99` and `:108+`, texts through `ExportTextFor` (`:308`). The Account sheet comes first (`archive.go:260`). A sheet past 1,000,000 rows continues in " (2)" and so on (`files.md`, Archive layout).
3. **`format_version`** is `domain.ExportFormatVersion = 1` (`backend/internal/domain/exports.go:105`), written at `tutor_data.go:37`, `student_data.go:89` and `archive.go:253`. `TestExportArchiveHoldsTheOwnAccountData` asserts it (`backend/internal/api/exports_test.go:135`, `:157`); the tutor key list `tutorDataKeys` (`export_content_tutor_test.go:38-41`) fixes the key order.
4. **Data parts.** The student's parts are `tutors, lessons, homework, submissions, messages, files` (`student_data.go:84-110`). The tutor's keys are, in order, `format_version`, `exported_at`, `role`, `account`, `students`, `groups`, `lessons`, `series`, `issues`, `submissions`, `library_folders`, `library_items`, `templates`, `messages`, `files` (`files.md`, Archive layout).
5. **How a build reads.** Each page is one read-only repeatable-read transaction of at most 500 items (`Timing.ReadPage`) that calls the owning service's route function with an address source that mints nothing (`files.md`, How a build reads).
6. **Conventions tests** (`backend/internal/conventions/export_conventions_test.go`): the repository allowlist (`:28-31`, `TestExportServiceCallsOnlyItsOwnRepositories` `:146`), `TestStudentSheetColumnsProjectStudentFields` (`:293`, roots `:218`), `tutorSheetRoots` (`:327`), `pinnedTutorExportEmbeddings` (`:334-346`), `TestTutorSheetColumnsProjectTutorFields` (`:349`) and `TestTutorExportSchemasEmbedOnlyTheirPinnedRouteSchemas` (`:383`). Content tests are in `backend/internal/api/export_content_tutor_test.go` (`TestTutorExportScope` `:271`, `FollowsTheTutorSchemas` `:564`, `MatchesTheRoutes` `:744`, `Formats` `:826`, `HoldsNoSignedAddress` `:895`) and `export_content_student_test.go`.
7. **The XLSX writer** has a date style and a text style with the quote prefix (`backend/internal/exportformat/xlsx.go:29-30`, styles part `:384-391`); every cell is an inline string, a number or a date number, never a formula (`files.md:314`).
8. **File admission.** `fileKindOf` (`inventory.go:44-59`) fails the build on an unmapped context; F6b maps `receipt` to "not exported" (`fin-f6-ledger-student-view.md:270`).
9. **Invalidation.** Causes are in `domain/exports.go:39-51`. The per-transaction set is in `repositories/export_invalidations.go` (`InvalidateExports` `:111`); a transaction that named users without withdrawing their exports is refused at commit (`store.go:91`, `ErrExportInvalidationsUnapplied` `:12`). The table is `files.md:337-346`, the "not withdrawn" residuals `:348`. Effect tests are in `backend/internal/api/exports_invalidation_test.go`.
10. **Finance data** (from the plans):
    - ledgers `tutor_only` or `shared`, entries of kinds `charge`, `fine`, `payment`, `correction`, `transfer_out`, `transfer_in`, `reversal`, with `note` and `note_visible` (`fin-f4-ledger-core.md:186-201`); a withdrawn card's ledgers read under `withdrawn_student`, and its free-text entry notes survive as a residual recorded in T-34 (`:405-408`);
    - the tutor's relationship-wide entry list `GET /finance/students/{id}/entries` and the balances list `GET /finance/balances` (`fin-f5-ledger-tutor-ui.md:181`, `:304`);
    - the student's read `GET /me/finance/tutors/{tutor_id}` in a student projection with no tutor-only ledger, other participant, hidden note or price field, and `GET /me/finance/tutors` (`fin-f6-ledger-student-view.md:120-139`); payment marks with `note`, `state` and `reject_reason` (`:141-170`); rejected marks deleted after 30 days (`:214-226`);
    - records (`income` or `expense`, mutable, with `version`) and `GET /finance/report?month=` for the twelve months before the current month up to the twelve after it (`fin-f8-finance-reports.md:117-150`, `:188-252`).
11. **The My data page** describes the export as "tables, a calendar file, your files and a JSON copy of your data" (`frontend/src/features/settings/myDataTexts.en.ts:4`), which stays true, so no page changes.

## Decisions

### D1. One change

F11 is one change: the tutor's and the student's finance parts share the version bump, the conventions tests and the invalidation rows, and neither is useful merged alone. No screen changes, so there is no preview and no rendered-screen review.

### D2. A tutor's sheets and data

The four sheets sit after Library and before Messages, in this order. Each sheet's columns are a projection of fields of the tutor's data copy, which `TestTutorSheetColumnsProjectTutorFields` checks; headers and sheet names are catalogue texts.

- **Ledger** («Журнал расчётов»): one row per entry of every ledger of the tutor, shared and tutor-only, those handed over and those of discarded cards. Columns: the date written, the student (the card's display name, or the fixed label of the [label table](../specs/realtime-and-video.md#labels-per-role) for the tutor role: `withdrawn_student`, `former_student` and the others), the ledger's kind, the entry's kind, the signed amount, the lesson's start and title for charges and fines, the participant, the reason, the note and whether the student sees it, and the identifiers of the entry, its ledger, the reversed entry and the transfer.
- **Payments** («Оплаты», Q2): one row per `payment` entry, with the mark it came from, then one row per payment mark the tutor can read (`pending`, `confirmed` or `rejected`), with its date, amount, the student's note, its state and the rejection reason. Rejected marks appear until the 30-day cleanup deletes them. Both kinds of row are one struct, `TutorExportPaymentRow`, with a `source` field (`entry` or `mark`), the entry's fields under `entry_`-prefixed keys and the mark's under `mark_`-prefixed keys; it is the sheet's single root for `TestTutorSheetColumnsProjectTutorFields`. Its name brings it under `TestTutorExportSchemasEmbedOnlyTheirPinnedRouteSchemas`, and a new convention check asserts that every key other than `source` carries an `entry_` or `mark_` prefix, that each `entry_` key, without its prefix, is a key of the `ledger_entries` item and each `mark_` key one of the `payment_marks` item, so each column projects a field of the item its prefix names (a mark's student-written `note` and an entry's tutor-written `note` stay apart). Under Q2 B the sheet's root is the entry item alone.
- **Income and expenses** («Доходы и расходы»): one row per record, with kind, date, amount, category and note, as the record list route returns them (current values; F8 states that editing a record changes the export).
- **Monthly report** («Отчёт за месяц», Q3): one row per month, with the figures of `GET /finance/report` for that month.
- **Lessons** gains «Заметки и план», the lesson's `private_note` (F10).

**`data.json`** gains, after `templates` and before `messages`, the keys `ledgers` (one item per ledger: identifier, kind, `origin_relationship_id`, `attached_relationship_id`, the attached relationship's name or label, the balance), `ledger_entries`, `payment_marks`, `finance_records` and `monthly_reports`. Items without a receipt field (ledgers, reports) embed the route's schema, as every tutor item does, and `pinnedTutorExportEmbeddings` gains them. Items whose route schema has a receipt field are handled as D4 says.

**How it reads.**

- **Discarded cards' ledgers: a stated exception.** No tutor route reads the entries of a ledger attached to a discarded card (a withdrawn, merged, removed or purged card has no page, `fin-f5-ledger-tutor-ui.md:202`; `GET /finance/balances` lists such ledgers only as non-zero totals, `:309-311`). `fin.md` D4 decides that their amounts survive in the export under the card's label. The export therefore reads them through one predicate of its own, `ledgers.tutor_id = <the exporting tutor>`, which the composite `(id, tutor_id)` keys of F4 D2 make exact: an entry or ledger can never name another tutor's object. The ledger's attachment is used only to choose the row's name or label, never to select ledgers. Merged and handed-over ledgers are attached to a live card, whose entries route reads them; the exception covers only ledgers attached to a discarded relationship. `files.md`'s "never through a broader query", T-48's scope control and FR-18.2 ("what the user can read in OVC, under the same rules as the pages") name this exception; the FR-18.2 amendment is pending owner review. The card's own fields stay out ("never holds a discarded card" still holds for the Students sheet).
- Entries are paged by the keyset `(created_at, id)` over that predicate, in the entries route's projection. Entries are append-only (F4 D3), so a row never moves across the cursor; an entry whose transaction commits after the cursor has passed its `created_at` is in the next export, the "before or after the change" rule of the other parts.
- Ledgers are read whole in one transaction, because a tutor has at most one shared and a few tutor-only ledgers per relationship. Their balances are read in that transaction, so a balance may differ from the sum of the entry rows read in later pages by entries written between them.
- **Accounts for the purge-due expiry.** Every finance read returns the accounts whose data its rows hold (a ledger's student, a mark's author, an entry's author), so the page reader records them. Today the card read already records every student whose deletion can reach these rows (a withdrawn card has no account; an account-linked card stays `ended` until the purge); the finance reads' recording is a defence for later paths, tested at the export source's page-read level (criterion 6a) (`services/export/reader.go:19-33`, `recorder.go:17-28`) and an export built after a student's deletion expires at that student's purge due time, as for the other parts.
- Marks are paged by `(created_at, id)`, which a mark never changes.
- Records are paged by `(created_at, id)`, not by `occurred_on`, so a record whose date the tutor edits during the build cannot jump across the cursor. The export then holds each record at most once, as it was when its page was read.
- Each month of the report is read in its own transaction through the report route's function. Months read at different moments can disagree by an entry written between them; this is the same "before or after the change" rule as the other parts, and the next export reads it fresh.

### D3. A student's sheets and data

- **Scope.** Only tutors with whom the student's relationship is `active`, as `GET /me/finance/tutors` lists them; a relationship that is `provisional`, `ended`, `reclaim_pending` or discarded gives nothing, as the read route answers `404` there (`fin.md` criterion 8). A student whose relationship ends therefore loses that tutor's balance history and their own marks from later exports, as they lose them in the app. This is a decision, not an omission: `files.md`'s student scope and T-48 state it, since FR-18 then gives that student less than OVC still holds about them.
- **Accounts.** The finance reads return the tutor's account for each part, so the page reader records it for the purge-due expiry.
- **Balance history** («История расчётов»): one row per entry of each such tutor's shared ledger, in the student projection of `GET /me/finance/tutors/{tutor_id}`: the tutor's name from the label table, the date, the kind (`carried_over` for transfer legs), the signed amount, a charge's lesson start, title and group flag, the student's own attendance mark, a one-to-one fine's reason, a correction's note only when `note_visible`, the reversed entry.
- **Payment marks** («Отметки об оплате»): the student's own marks with each such tutor, every state, with date, amount, the student's own note, state and rejection reason.
- **`data.json`** gains `finance` after `submissions` and before `messages`: one object per such tutor holding the `GET /me/finance/tutors` item as `tutor`, then `entries` and `marks` as explicit student export structs that list the student route schemas' fields without any receipt field and are pinned to those schemas' key sets as D4 says, never embedding them. `TestStudentSheetColumnsProjectStudentFields` gains the two sheets' roots.
- **The full history.** The read route limits a request to 366 days; that is a bound of one request, not a visibility rule. The export reads the whole shared ledger through the same projection and scope predicate, paged by `(created_at, id)`.
- **No private note.** The student's Lessons sheet gets no notes column, and the `lessons` items carry `private_note: null` (F10 Q3 A).

### D4. Receipts stay out

- No receipt file enters either archive; F6b's `fileKindOf` mapping already keeps them out of the inventory.
- No item names one. In `encoding/json` an outer field tagged `json:"-"` does not hide a promoted field of an embedded struct, so the export structs for entries, marks and records do not embed their route schemas: each lists the route schema's fields explicitly, without the receipt field. A convention test pins each such struct's JSON key set to its route schema's key set minus its receipt fields, so a field added to the route is noticed, and fails if any export struct of either role has a key starting with `receipt`, or a field of the receipt schema type whatever its name; F6 and F8 use one dedicated named type, `schemas.ReceiptRef`, for every receipt field (rechecked at the branch cut; if they used a generic type such as `DownloadAddress`, F11 introduces `ReceiptRef` in their schemas first), walking embedded, nested struct, pointer and slice field types. Neither `data.json` nor a sheet has a `receipt` key or column. This differs from the rule for other files (`url` becomes a `path`, `null` when absent), because a receipt is never exported and a `null` path would only say "not available". `files.md` states the difference.
- The build succeeds with receipts present (F6 criterion 24 is rerun on the new parts).

### D5. Cells

- **Amounts** (Q4): number cells in roubles with a two-decimal format, written from integer kopecks as a decimal string (`-1234.50`), never through a float. The writer gains one style, a number format `#,##0.00`; it stays formula-free. `data.json` keeps integer kopecks, as the routes do.
- **Dates and times:** `created_at` and lesson starts as date cells in the account's timezone, named in the header, as today; `paid_on` and `occurred_on` are calendar dates and are written as date cells without a time.
- **Text** (categories, notes, reasons, titles) is inline text with the quote prefix, so `=HYPERLINK(…)` stays text (T-48).

### D6. `format_version` 2

`domain.ExportFormatVersion` becomes 2. Version 2 differs from version 1 by the keys of D2 and D3 and by `private_note`, which F10 added under version 1. `files.md` records what version 2 adds. No reader of version 1 exists in OVC, so nothing else changes.

### D7. Invalidation

`fin.md` D17 says the table gains the hand-over, carry-over, withdrawal and purge effects of D2 to D4. What each effect makes stale, and what withdraws it:

| Effect (`fin.md`) | What becomes stale | Withdrawn by |
|---|---|---|
| D2 hand-over on a discard of a provisional or reclaim-pending link | the discarded row's ledgers move their attachment to the new card | the existing "relationship ended or discarded" row: the tutor's and the student's |
| D2 merge | the `invited` card's ledgers and future lessons move to the kept card | the existing "erasure on withdrawal or merge" row: the tutor's |
| D3 carry-over and its undo (Q1) | an earlier export lacks the new transfer pair; nothing it holds becomes unreadable | not withdrawn (Q1 A), a "not withdrawn" residual |
| D4 withdrawal | the card's name, email and notes are erased; its ledgers read as `withdrawn_student` | the existing withdrawal row: the tutor's |
| D4 student purge | mark notes and receipts deleted; ledgers relabelled `former_student` | the deletion row at the account's deletion, and the expiry at the purge's due time |
| D4 tutor purge | every finance row of the tutor deleted | the tutor's deletion row |
| F6 a student deleting their own pending mark | the tutor's earlier export still holds the mark's note | not withdrawn: the user's own edit, like a deleted message, a residual of at most 3 days |
| F6 D4 the 30-day deletion of a rejected mark | an earlier export still holds the mark's note and reason | not withdrawn: a retention rule, not an erasure ADR-0024 requires; a residual of at most 3 days, like a deleted message |
| F8 a record edited or deleted | an earlier export holds the old values | not withdrawn: the tutor's own edits, like a card renamed |

So no new cause and no new withdrawing write is needed. F11 adds one integration test per withdrawing row above that seeds finance data and asserts the withdrawal (as `exports_invalidation_test.go` does per effect), names the finance effects in `files.md`'s table and "not withdrawn" paragraph, and updates T-48.

### D8. Logging

The export's events stay as they are: counts and kinds through the existing build events, never an amount, a note, a category or a reason. A logging test builds both exports with marker strings in a note, a category, a mark note and a rejection reason and finds no record carrying them.

## Tier, security trigger and threats

- **Tier:** standard.
- **Security trigger:** met. The change covers:
  - what a student's archive may contain: another participant's amount, a tutor-only ledger, a hidden note, income and expenses (T-48, T-6);
  - receipts kept out of archives (T-48, T-13);
  - spreadsheet cells built from user text (T-48);
  - withdrawal of exports holding data later erased (T-34, T-48).
- **Reviews:** a security-profile reviewer for this plan; for the change, a fresh standard reviewer and a fresh security-profile reviewer.
- **Threat model:** T-48 gains the finance parts' controls (student scope, no receipts, quote prefix on new text cells), the discarded-ledger read exception with its predicate, the student's loss of finance parts at an ending, and the new "not withdrawn" residuals; T-34 cites the withdrawal tests and says that the tutor's export copies a withdrawn card's free-text entry notes out of OVC. Both pending owner review.
- **Change checks:** `backend-checks`, `backend-tests` and `docs-checks`. No frontend file changes.

## Acceptance criteria

Each test has one Act.

1. **`fin.md` criterion 12.** A seeded tutor with entries of every kind, payment marks, records and a receipt on a payment and a record: the tutor's `tables.xlsx` holds Ledger, Payments, Income and expenses and Monthly report after Library and before Messages, `data.json` says `"format_version": 2`, and no archive entry is under a receipt's kind.
2. The student's `data.json` says `"format_version": 2` (`TestExportArchiveHoldsTheOwnAccountData` updated).
3. A test reads the top-level key sequence of the tutor's `data.json` with `json.Decoder` tokens and asserts it equals `format_version`, `exported_at`, `role`, `account`, `students`, `groups`, `lessons`, `series`, `issues`, `submissions`, `library_folders`, `library_items`, `templates`, `ledgers`, `ledger_entries`, `payment_marks`, `finance_records`, `monthly_reports`, `messages`, `files`; the alphabetical `tutorDataKeys` set gains the five keys.
4. `TestTutorExportMatchesTheRoutes` compares each finance item with its route's answer for the same data (the entries of each relationship with a page, including a kept card that received a merged card's ledger and a new card that received a handed-over ledger, the marks, the records, each month's report), apart from the receipt fields.
4a. **Discarded ledgers.** Seed a tutor with a purged student whose relationship (`ended`, then `student_purged`) holds a shared and a tutor-only ledger with a non-zero combined total, a withdrawn `invited` card with a tutor-only ledger of non-zero total, a second withdrawn card with a tutor-only ledger of non-zero total, and a third withdrawn card with a tutor-only ledger of zero total; the three non-zero totals are distinct. Restricted to ledgers whose attached relationship is not in the `students` part (a discarded relationship, read under a fixed label), the multiset of (label, sum of balances) grouped by `attached_relationship_id`, leaving out zero sums, equals the multiset of (label, total) pairs of the `former` rows of `GET /finance/balances`. Each discarded ledger's Ledger-sheet amounts sum to its exported balance, and the zero-total card's entries are in the Ledger sheet under `withdrawn_student`.
4b. A second tutor with its own discarded ledgers and a shared student: none of the second tutor's ledgers or entries is in the first tutor's export.
5. `TestTutorExportSchemasEmbedOnlyTheirPinnedRouteSchemas` and `TestTutorSheetColumnsProjectTutorFields` pass with the new embeddings and sheets.
6. **Withdrawn and purged cards.** With the person's name and email seeded only in the card's fields and the account (not in entry notes, which F4 records as a T-34 residual), the tutor's Ledger sheet shows a withdrawn card's entries under `withdrawn_student` and a purged student's under `former_student`, and no cell or `data.json` value holds the erased name or email.
6a. **The finance reads record their accounts,** at the query level. Seed a ledger with a charge, a payment confirmed from a student's mark and a correction written by the tutor. Act: read each finance part's first page through the export source's page reader (`pageReader.page`, `services/export/reader.go:19-33`) with a recorder. Assert: the recorder holds the ledger's student, the mark's author and each entry's author, so a source that dropped the returned accounts would fail. Today the card read already records every student a reachable deletion concerns, since a withdrawn card has no account and an account-linked card stays `ended` until the purge; this test keeps the recording correct for later paths.
6b. `TestATutorsExportAfterAStudentsPurgeHoldsOnlyTheRelabelledHistory` (`export_content_tutor_test.go:977`) gains the student's marks with notes and ledger rows: the export built after the purge holds no mark note of that student and shows the ledger under `former_student`.
7. **The student's scope** (`fin.md` criterion 8, export half). A student with two tutors, one `active` and one `ended`, and a tutor-only ledger, a group lesson with another participant's charge, a hidden correction note, a visible one, a record and a private note on the active tutor's lesson: the student's export holds the active tutor's shared entries and the student's own marks only; no tutor-only entry, other participant's amount, hidden note, record, report or private note text; the visible note is present.
8. A contract test walks the student's export structs and finds no field for a tutor-only ledger, another participant, a price override, a "free" flag, income, expenses or a private note other than `private_note: null`.
9. `TestStudentSheetColumnsProjectStudentFields` passes with the Balance history and Payment marks sheets, and the student's `data.json` keys are `tutors`, `lessons`, `homework`, `submissions`, `finance`, `messages`, `files` after the header.
10. **Full history.** A shared ledger with entries 400 days apart: the student's export holds both, and both match the read route's projection.
11. **Receipts** (`fin.md` D13, F6 criterion 24, F8 criterion 10). With receipts on a mark, a payment and a record, both builds succeed, no archive entry is a receipt, and no `data.json` key or sheet header is `receipt`.
12. **Cells.** A record category `=HYPERLINK("x")` is an inline-string cell with the quote prefix; an amount of 123450 kopecks is the number cell `1234.5` with the money style; a `paid_on` is a date cell with no time. `TestTutorExportFormats` checks them.
13. **Paging.** With `Timing.ReadPage` lowered to 2, entries, marks and records cross page boundaries with none missing or doubled.
13a. **Keyset stability, at the query level.** Seed five records created in ascending `occurred_on` order, so creation order and date order agree. Arrange: read the first page of two through the finance service's exported export read with page size 2, then through `PATCH /finance/records/{id}` move the `occurred_on` of a record on that page later than every record on the next pages, and of a record not yet read earlier than every record on the first page. Act: read the remaining pages from the first page's cursor. Assert: over all pages each of the five records appears exactly once. An `occurred_on` keyset would fail this in both directions. No hook is added to the build.
14. **Monthly report.** For each month the sheet holds, its row equals `GET /finance/report?month=` for that month on the same data.
15. **Invalidation.** One integration test per withdrawing row of D7 seeds finance data and asserts the exports withdrawn: a provisional discard with a handed-over ledger (both), a merge (the tutor's), a withdrawal (the tutor's), a student's deletion with marks (the tutor's and the student's), a tutor's deletion with ledgers (every student's).
16. A carry-over and its undo leave a `ready` export `ready` (Q1 A); so do a rejected mark's 30-day deletion, a student's deletion of their own pending mark and a record's edit, one test each.
17. **Lessons sheet.** The tutor's Lessons sheet has the «Заметки и план» column with the note, and the student's has no such column.
18. **Logging.** A test builds both exports with marker strings in a correction note, a category, a mark note and a rejection reason; no log record carries a marker or an amount.

## Files

- `backend/internal/domain/exports.go` (the version);
- `backend/internal/core/export_text.go` and its catalogue texts (sheets, columns, ru and en);
- `backend/internal/exportformat/xlsx.go` and its test (the money style and the date-only cell);
- `backend/internal/services/export/` (`tutor_data.go`, `tutor_tables.go`, `tutor_views.go`, `tutor_source.go`, `student_data.go` and the student twins);
- `backend/internal/schemas/` (the export item structs);
- `backend/internal/services/finance/` and `backend/queries/finance.sql` (the tutor-wide entry keyset and the export read functions), `backend/internal/repositories/finance.go`;
- `backend/internal/services/export/reader.go` and `recorder.go` if the finance reads need a new account kind recorded;
- tests: `backend/internal/api/export_content_tutor_test.go`, `export_content_student_test.go`, `exports_test.go`, `exports_invalidation_test.go`, `backend/internal/conventions/export_conventions_test.go`, `backend/internal/exportformat/xlsx_test.go`;
- `docs/requirements/functional.md` FR-18.2: the tutor's archive also holds the entries of discarded cards' ledgers (amounts, dates, kinds, lesson titles, and the tutor's own notes and reasons) under the card's fixed label, as `fin.md` D4 decides, pending owner review;
- specs and docs: `knowledge/specs/files.md` (contents, archive layout, version 2, the receipt rule, the invalidation table and "not withdrawn"), `knowledge/specs/finance.md` (export section), `knowledge/plans/fin.md` (D17's invalidation sentence under Q1), `docs/threat-model.md` (T-48, T-34).

## Order of work

1. The writer's money style and date-only cell, with tests.
2. The tutor's finance reads and parts, the conventions and content tests.
3. The student's `finance` part and sheets, with the scope tests.
4. The version bump and key-order tests.
5. The invalidation tests and the spec and threat-model updates.

## Risks

- **A student leak through a shared projection.** The student parts call only the student read's projection; criteria 7 and 8 walk the archive and the structs.
- **Build time.** Finance rows are small and few next to files; the 2-hour budget and the 200 MB bound are unchanged. The existing build-time measurement is not repeated; the readiness report says so with the row counts seeded by the largest test.
- **Rows past 1,000,000.** The existing continuation sheets apply to the new sheets.
- **F4 to F10 change before F11.** Every schema name and line here is rechecked at the branch cut; a renamed route schema changes only the embedding list.

## Owner decisions

The owner answered on 2026-12-02:

- **Q1 A:** a carry-over and its undo withdraw no export; "not withdrawn" names them, and `fin.md` D17's sentence is revised.
- **Q2 A:** the Payments sheet holds payment entries and every payment mark the tutor can read.
- **Q3 A:** the Monthly report sheet holds the twelve months before the build's month and that month, as `GET /finance/report` answers.
- **Q4 A:** amounts are number cells in roubles with a two-decimal style.

## Owner questions

- **Q1. Does a carry-over, or its undo, withdraw exports?** `fin.md` D17 lists the carry-over among the effects the table gains. A carry-over adds a transfer pair to the student's shared ledger; an undo adds the opposite pair. Nothing an earlier export holds becomes unreadable or erased.
  - **A (recommended):** no. The table's "not withdrawn" paragraph names it, as a residual bounded by the 3-day retention, and D17's sentence is revised to say the carry-over was examined and withdraws nothing.
  - B: the carry-over and its undo withdraw the student's and the tutor's exports, so a stale balance is never downloaded.
- **Q2. What does the tutor's Payments sheet hold?**
  - **A (recommended):** payment entries, then every payment mark the tutor can read with its state, note and rejection reason.
  - B: payment entries only; marks only in `data.json`.
- **Q3. Which months does the Monthly report sheet hold?**
  - **A (recommended):** the twelve months before the build's month and the build's month, each as `GET /finance/report` answers it, the forecast included as the route returns it for the current month.
  - B: every month from the tutor's first entry or record to the build's month, which needs a read outside the route's 25-month bound.
- **Q4. How are amounts written in the sheets?**
  - **A (recommended):** number cells in roubles with a two-decimal style, so a spreadsheet can sum them.
  - B: text cells such as «1 234,50 ₽», with no new writer style.
