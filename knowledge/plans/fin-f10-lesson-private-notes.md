# Task plan: F10, a lesson's private notes and plan (`feat/lesson-private-notes`)

Status: approved by the owner on 2026-12-02 with the answers under Owner decisions.

Written against `main` at `9d778539` ("Update react-router, cross-spawn, minimatch and ws for the advisories of 2026-12-01"). F10 depends on F1a and F1b and may run beside F4 to F9 (`fin.md` section 7). Every line reference is rechecked at the branch cut. Statements this change adds to `docs/` stay pending owner review.

- **Plan row:** F10 of the [finance stage plan](fin.md#7-changes-in-order) (`fin.md:432`): "D16 as the owner answers Q8". The trigger is met: note visibility in student schemas (T-6).
- **Decision implemented:** `fin.md` D16 (`fin.md:283-285`, Q8 A):
  - one tutor-private "notes and plan" field per lesson, at most 2,000 characters;
  - null in every student answer, including `GET /lessons/{id}`, whose schema both roles share;
  - absent from every frame a student receives and from the student's export;
  - it lives and dies with its lesson (D4).
- **Acceptance:** `fin.md` criterion 11 (`fin.md:525`).
- **Reference study:** [`ui-reference-finance-2026-12-01.md`](../research/ui-reference-finance-2026-12-01.md), screen 8.

## The owner's chosen layouts

On 2026-12-07 the owner compared static previews of the open layouts, three or four variants per screen with their pros and cons, in both themes at 1280 and 360 px, and chose (pending owner review):

| Screen | Chosen | What it fixes | Change |
|---|---|---|---|
| The lesson page's «Заметки и план» | **A** | The block in the aside below «Об уроке», like the card's Notes, always open, with the hint «Видите только вы.» and the autosave states (saving, «Сохранено.», «Не сохранено. Повторить»); not in the main column, not collapsible and not a tab (D4) | F10 |

Each choice stays within this plan's decisions; it adds no rule of its own. The previews stay in the session's scratch folder and are not committed.

## Facts

1. **The lessons table** (`backend/migrations/00009_schedule.sql:39-75`). It has a `description` of at most 2,000 characters (`:47`), a `version` (`:54`) and `overridden_fields` (`:56-58`).
   - `PATCH /lessons/{id}` (`api/lesson_routes.go:90-92`, `:218-242`, body `LessonPatch`, `schemas/lessons.go:179-213`) refuses any lesson that is not `scheduled` and in the future (`services/schedule/edits.go:79-81`, `:179-187`). It takes a `version` and splits series for "following".
   - Lesson writes are rate-limited to 120 per hour (`schedule.go:117-129`, `domain/lessons.go:85`).
2. **One schema, two roles.** `LessonDetail` (`schemas/lessons.go:64-86`) is shared by both roles. One mapper, `lessonBody` (`lesson_routes.go:345-382`), serves both. The service chooses `tutorLesson` or `studentLesson` (`services/schedule/views.go:354-420`).
3. **Existing absence tests:**
   - `TestStudentLessonResponsesCarryNoCardNamesOrMembers` (`api/lesson_visibility_test.go:41`);
   - `TestNotesNeverReachAStudentResponse` (`api/signed_in_acceptance_test.go:412`);
   - the student schema conventions (`conventions/student_schemas_test.go:22-32`, `:49`, `:216`).
4. **The card's notes** are the model to reuse.
   - Storage: `relationships.notes`, at most 10,000 characters (`00004_tutoring.sql:42`), written through `PATCH /students/{id}` with last write wins and no version (`services/tutoring/cards.go:484-521`, `pages.md:272`).
   - Validation: control characters other than LF and TAB are refused.
   - Frames and logs: a tutor-only frame, and `card.updated` with field names only.
   - Frontend: `NotesAutosave` (`StudentCardPage.tsx:266-347`) with its hook `features/students/notesAutosave.ts`, and the e2e tests at `students.spec.ts:675-735`.
5. **Frames.** Frames carry identifiers only (`realtime-and-video.md:191-196`). Lesson edits signal the tutor and the audience's students (`edits.go:438`).
6. **Exports.**
   - `StudentExportLesson` and `TutorExportLesson` embed `LessonDetail` (`schemas/export_student.go:92-94`, `export_tutor.go:47-49`), built by `lessonBody` (`services/export/student_views.go:47-103`, `tutor_views.go:61-67`).
   - `TestStudentExportMatchesTheRoutes` and its tutor twin compare exports with `GET /lessons/{id}` (`export_content_student_test.go:765`, `export_content_tutor_test.go:744`).
   - The sheet columns are listed in `core/export_text.go:62-66` and `:114-118`.
7. **The lesson page** (`frontend/src/features/schedule/LessonPage.tsx:274-319`):
   - the main column holds the join block, the description as plain text, the materials and the assignments;
   - the aside holds `AboutLesson`;
   - `tutor` comes from the role (`:608`).
8. **Deletion.** Lessons are deleted only by the tutor purge (`services/tutoring/deletion.go:539-540`). Card discard, withdrawal and removal keep the lessons.
9. **Logging.** `lesson.edited` logs field names only. Titles and descriptions are never logged (`observability.md:103`).

## Decisions

### D1. Storage

`lessons.private_note text NOT NULL DEFAULT ''` with a CHECK of at most 2,000 characters.

- **Per lesson.** The note belongs to one lesson. It is not a series field and not in `overridden_fields`. New occurrences of a series start empty, and series splits and edits never copy or change it (Q1).
- **Deletion with the lesson.** It is deleted with its lesson by the tutor purge.
- **Erasure follows the card's own notes** (Q2), path by path. A free-text note can name the student, so the note of a one-to-one lesson follows what ADR-0024 items 7 and 8 do with the card's notes:
  - **Withdrawal:** every lesson's note is erased (set to `''`) in the same transaction. The card's notes are erased there too.
  - **The student's purge:** the purge discards the student's provisional and reclaim-pending links through the discard path, which hands their future lessons to the replacement `invited` card (F2 D5). It ends or removes the other links. Afterwards, the notes are erased only on lessons whose `relationship_id` is one of the student's own rows. The lessons now on a replacement card keep their notes, as that card keeps the moved notes (ADR-0024 item 8, as amended by ADR-0027).
  - **Discard of a provisional or reclaim-pending link:** the card's notes move to the new `invited` card (ADR-0024 item 8), and F2's `HandOverFutureLessons` moves the future lessons there. The moved lessons keep their notes, which travel with the lesson. The past lessons left on the discarded row get their notes erased, after the hand-over in the same transaction.
  - **Merge:** future lessons move to the kept card with their notes (F2 D4, ADR-0024 within one tutor's scope). Only the lessons that stay on the discarded card get their notes erased, after the hand-over.
- **One helper, one position.** A single helper, `EraseLeftBehindNotes(from)`, does the erasing on every path.
  - **Order.** The hand-over (F2 D3) writes series first. It ends, splits and moves them, as `discardLinkLessons` does today (`lesson_effects.go:169-185`), and `accounts.md:372` orders series before lessons.
    - The single lesson lock is therefore taken inside the hand-over, after its series step. It covers every lesson of the batch's `from` rows, past ones included, in identifier order.
    - The hand-over then moves the future lessons, and `EraseLeftBehindNotes` erases the notes of those still on a `from` row.
    - All of this happens before any homework step, so lessons come before issues and submissions.
  - **Own lock of the erased lessons.** `cancelLessons` and `endLinkLessons` lock only `scheduled` lessons starting after the effect (`backend/queries/lesson_effects.sql:77-88`), so the past lessons whose notes are erased are not locked yet. `EraseLeftBehindNotes` and `ErasePurgedStudentNotes` therefore lock their own target lessons with a `SELECT … ORDER BY id FOR UPDATE` sub-select, as `CancelLessonsOfRelationshipsForEffect` does, never with a plain `UPDATE … WHERE relationship_id = ANY(…)` that locks in scan order. Re-locking a lesson the transaction already holds is harmless.
  - **Several lesson batches in the purge.** The purge locks lessons in several batches: per tutor in `settleDecidedLessons` (`reclaim.go:446-451`), per active link in `endLinkLessons`, then `ErasePurgedStudentNotes`. This is safe: every relationship of the student is held `FOR UPDATE` (`LockStudentDeletionRelationships`, `relationships.sql:293-294`) and every tutor with such a row is held through its profile (`ListStudentDeletionTutors`, `channels.sql:297-298`, locked at `deletion.go:394`), so no other transaction that takes those locks first can wait in a cycle with the purge. A lesson locker that holds neither, such as a meeting callback on a past lesson, waits on one lesson row and holds no lock the purge needs.
  - **Batches.** `settleDecidedLessons` calls `discardLinkLessons` once per tutor with several links. The helper takes that batch of `from` rows, so "identifier order once" holds within a tutor.
  - **Paths that settle later.** On `dropLink`, the inactive-tutor drop of `keepLink`, `reclaim.expire`, `applyStudentDeletion` and `OnAccountPurged`, the hand-over and the helper run in `settleDecidedLessons` (`reclaim.go:431`), before homework (`:428`, `deletion.go:331`, `:454`), never in `removeLink`.
  - **Withdrawal** has no hand-over. The helper runs right after F2 D8's `cancelLessons`, which has already ended the series and locked the future lessons; the helper locks the card's past, ended and cancelled lessons itself, as above.
  - **The purge's own step** is a second, named step: `ErasePurgedStudentNotes`. It erases the notes of lessons on every row of the student that is not a replacement card, whether ended, discarded earlier or discarded now.
    - **Where it runs:** in `OnAccountPurged`, between `endLinkWithTiming` (`deletion.go:443-449`), which locks only the ended links' future lessons (`ending.go:161`), and `homework.ApplyLifecycle` (`deletion.go:454`). It locks its own target lessons, as above.
    - **Which rows:** it identifies them by `student_id` before `ForgetPurgedStudent` clears it (`deletion.go:457`).
    - **What it keeps:** a replacement card has no `student_id`, so the notes moved to it are kept.
  - **Tutor deletion** discards the tutor's provisional links without a hand-over. Their notes stay until the tutor purge deletes the lessons, which is intended: ADR-0024 item 8's removal list does not include tutor deletion.
- **Concurrency.** The note write reads the relationship's state under the acting-tutor lock (D2). Every discard path holds that tutor's profile lock, so a write and an erasure serialise. A write either lands before the erasure and is erased, or answers `404`.
  - **Per path.** F10's readiness report writes out the sequence for each path, as F4 D5 does.
- **No new notes about an erased person.** A write to a one-to-one lesson whose relationship is discarded answers `404`, like a write to a discarded card's notes.
- **Governing record.** ADR-0027, which amends ADR-0024 item 8 (`fin-f1a-contracts.md:55`), governs these rules.
- **Group lessons** are not erased per member. A group lesson's note can name a member who was later withdrawn or purged. This is recorded as a known limitation under `FIN` and in T-6, since the note belongs to the group's lesson, not to one card.

### D2. A route of its own

`PUT /lessons/{id}/private-note` with body `{note}`.

- **Audience and scope:** tutor only, through `TutorActor` and the schedule service's acting-tutor lock (`lockActingTutor`, `services/schedule/schedule.go:83`), so a tutor being deleted is refused. The lesson is resolved within the tutor's own lessons.
- **Refusal order** (`api.md:23`, `:153`):
  1. role `404`;
  2. `403 email_not_verified` for an unconfirmed tutor;
  3. schema `400`/`422` (an over-length note);
  4. `429`;
  5. scope `404`;
  6. the control-character `422` at `body.note`.
- **What it does not use:** it uses neither `editable()` nor `signalLessons`.
- **Any state.** It writes at any lesson status, `ended` and `cancelled` included, because the field is for preparing a lesson and noting how it went. It never touches `version`, `overridden_fields`, `schedule_revision` or the reminders, so it never conflicts with a lesson edit.
- **Last write wins,** as the card's notes do.
- **Validation:** control characters other than LF and TAB are refused at `body.note`. An over-length note answers `422`.
- **Rate limit:** its own purpose, `lesson_private_note_writes`, with 600 writes per tutor per hour. The limit is reserved in the write transaction after the acting-tutor lock. Over it, the answer is `429` with `Retry-After`, and the page shows its failed line (T-20).
- **Frames:** one `lesson` frame to the tutor only, through `Signals.Entity` with the tutor as the sole recipient.
- **Logs:**
  - `lesson.private_note_saved` and `lesson.private_note_failed` (with an error kind) carry the tutor and lesson identifiers only.
  - Both events are named in `observability.md`.

### D3. Visibility

- **Domain.** `schedule.Lesson.PrivateNote` is a `*string`. It is set only in `tutorViews`/`tutorLesson`, and `studentLesson` leaves it nil.
- **API.** `LessonDetail` gains `private_note`, a nullable `*string` without `omitempty`, so it is always emitted. The API `lessonBody` copies the pointer as it is. A tutor reads a string, the empty string included. A student reads `null`, as `fin.md` D16 and criterion 11 say.
- **Exports** (`services/export/student_views.go:47`, `tutor_views.go:61-62`). Their own mappers change explicitly:
  - the student export's `lessonBody` sets `private_note` to nil;
  - only `tutorLessonBody` copies the tutor's value.
- **The student export (Q3).** `fin.md` D16 says the note is absent from the student's export, but the student export embeds `LessonDetail` (`schemas/export_student.go:92-94`), so a key would appear as `null`. Recommended: the student export carries `private_note: null`, a key with no value, so `TestStudentExportMatchesTheRoutes` keeps comparing it with the API. The owner's approval of this reading revises D16's wording.
- **The tutor export.** It carries the note in `data.json`, additively under `format_version` 1. `files.md`'s export section records that version 1 gains an optional key. `TestTutorExportMatchesTheRoutes` then holds. The Lessons sheet column belongs to F11 (D17).
- **Conventions.**
  - **The static rule** (`conventions/student_schemas_test.go`): `LessonDetail.PrivateNote` must be a pointer field. No other `Student*` schema, and not `CalendarItem`, may hold the key `private_note`. A self-test of that rule rejects a fixture that holds the key, like the existing `TestStudentSchemaCheckRejects…` tests.
  - **The runtime proof** of null-or-absent is criterion 8's contract test. It walks the student answers, the calendar, the lesson view, the export's `data.json` and sheets, and the frame payloads.

### D4. The lesson page

- **The block.** For a tutor, the aside gains «Заметки и план» below `AboutLesson`, at every lesson status:
  - a textarea of at most 2,000 characters;
  - the hint «Видите только вы.»;
  - autosave with the card's hook, generalized as `features/shared/notesAutosave.ts`, with a 1 s debounce, save on blur and a retry line.
- **Rendering.** It renders as plain text in a textarea, never Markdown or HTML (T-14).
- **For a student,** the block is not rendered, and no request is made for it.
- **For a discarded card's lesson,** marked by the `removed_student` or `former_student` label, the block is read-only with no textarea, since writes answer `404`. Its note is empty after erasure.
- **Focus.** Saving keeps focus in the textarea and announces the polite status «Сохранено.». A failure shows «Не сохранено. Повторить». «Повторить» moves focus to the textarea, as the card's retry does (`StudentCardPage.tsx`, near `:338`), because the button disappears once the save succeeds. Each move has a `toBeFocused` test.
- **Refetch.** While the hook is `unsaved` or `saving`, the textarea keeps its local text and ignores refetched values, including those that the tutor's own `lesson` frame triggers.
- **Tests.** The card's component tests and its e2e tests stay unchanged and run in the change checks.

### D5. No reference study needed beyond screen 8

The block adds a field to an existing aside, with no new page or dialog. Screen 8 of the study supports a tutor-only note on a lesson.

## Tier, security trigger and threats

- **Tier:** standard.
- **Security trigger:** met. The change covers:
  - note visibility in shared schemas and exports (T-6);
  - text rendering (T-14);
  - write limits (T-20);
  - erasure of a note that can name the student at withdrawal, discard and purge (T-34, personal data retained after deletion).
- **Reviews:** a security-profile reviewer for this plan, then a fresh standard reviewer and a fresh security-profile reviewer for the change.
- **Threat model:** `docs/threat-model.md` T-6 gains the field's control and evidence, and T-34 the notes' erasure with criteria 13a, 13b, 13d, 13e and 13g as evidence, both pending owner review.
- **Change checks:** `backend-checks`, `backend-tests`, `frontend-checks`, `e2e` and `docs-checks`.

## Acceptance criteria

Each test has one Act.

1. A tutor saves a 2,000-character note on a `scheduled` lesson and reads it back in `GET /lessons/{id}`.
2. Saving on an `ended` lesson succeeds.
3. Saving on a `cancelled` lesson succeeds.
4. A 2,001-character note answers `422`.
5. A note with a control character answers `422` at `body.note`.
6. Another tutor gets `404` on `PUT /lessons/{id}/private-note`.
7. A student of the lesson gets `404` on `PUT /lessons/{id}/private-note`.
7a. An over-length note from another tutor answers `422`, as the refusal order puts the schema check before scope.
7b. A tutor's 601st write in an hour answers `429` with `Retry-After`.
8. A contract test proves `fin.md` criterion 11. After a note is saved, `private_note` is `null` in the student's `GET /lessons/{id}` and lesson view. In the student's export `data.json` it is `null` (Q3 A). It is absent from the calendar, the export sheets and every frame payload the student receives.
9. Saving the note sends one `lesson` frame to the tutor. A sentinel frame sent to the student afterwards (Arrange) arrives with no `lesson` frame before it, observed through the real listener. The test never relies on a timeout.
10. A lesson edit after a note save keeps the note.
10a. A note save does not change the lesson's `version`.
11. A "this and following" split after a note save leaves the note on its occurrence.
11a. Occurrences created by a horizon `Tick` start with an empty note.
12. The tutor's export `data.json` carries the note, and `TestTutorExportMatchesTheRoutes` passes.
13. A tutor purge leaves no note.
13a. A card's withdrawal erases the notes of its lessons and keeps the lessons.
13b. A table-driven test over F2's discard paths (as F2 criterion 7 and F4 D5's nine-path test) checks, on each path, that a future lesson moves to the new card with its note intact and that a past lesson left on the discarded row has its note erased. The paths are: removal, Stop studying, the 7-day cleanup, the immediate purge, the student's deletion, the owner's drop, a keep with an inactive tutor, and `reclaim.expire`, with provisional and reclaim-pending links.
13c. A merge moves a future lesson with its note intact to the kept card, and erases the note of a past lesson left on the discarded card.
13d. A student's purge erases the notes of lessons on that student's active row (now ended), on an already ended row, and on an earlier-discarded row.
13e. The purge of a student who holds a provisional link keeps the note of the future lesson moved to the replacement card, and erases the note of a past lesson.
13f. A note write to a lesson of a discarded relationship answers `404`, one test for each discard reason: withdrawn, merged, removed, purged.
13g. A table-driven test over withdrawal, a provisional discard and `OnAccountPurged` with a past lesson on an `ended` row: the test holds the tutor's profile row (`testdb.HoldRow`) in Arrange, starts the note write and the erasing transaction, and releases the row. Each case asserts that the note is empty afterwards or that the write answered `404`.
13h. The lesson page of a discarded card's past lesson shows the notes block read-only, with no textarea. Proved by a component test.
14. A logging test sends a note with a unique marker through the save, the `422` and the `429` paths. No log record carries the marker.
14a. A page refetch triggered by the tutor's own frame does not overwrite text typed while the note is unsaved (component test).
14b. Playwright: after a failed save, «Повторить» moves focus to the textarea.
15. Playwright: on a tutor's lesson page, typing in «Заметки и план» saves after the debounce and announces «Сохранено.», with focus kept in the textarea.
16. Playwright: a student's lesson page shows no notes block and sends no request to `/private-note`, observed through request events without interception.
17. A component test proves that a note containing `<b>x</b>` renders as literal text.
18. The readiness report has a Rendered-screen review of the lesson page for a tutor (with an empty and a long note) and for a student, in Russian (English for overflow), light and dark, at 1280, 800 and 360 px. The CI `change` run passes.

## Previews

A static preview, local and ignored by Git, so not kept in the repository, showed the tutor's lesson page with the block empty, saving, saved and failed, in both themes at 1280 and 360, in the palette the owner chose for R17 ([interface rework plan](ui-rework.md#7-changes-in-order)).

## Files

- **Backend:**
  - a migration;
  - `queries/lessons.sql`;
  - `repositories/lessons.go`;
  - `services/schedule` (the note write, `tutorLesson`, `studentLesson`);
  - `services/export/student_views.go`, `tutor_views.go`;
  - `services/tutoring` (erasure at withdrawal, merge and discard) and the student purge;
  - `api/lesson_routes.go`;
  - `schemas/lessons.go`;
  - the conventions test;
  - tests.
- **Frontend:**
  - `LessonPage.tsx`;
  - `features/shared/notesAutosave.ts`, moved from `features/students/`;
  - the schedule texts;
  - the API client;
  - `fakeTransport.ts`;
  - Playwright and component tests.
- **Specs and docs:** `knowledge/specs/schedule.md`, `api.md`, `data-model.md`, `files.md` (the export key under version 1), `observability.md`, `knowledge/design/web/pages.md`, `states.md` and `docs/threat-model.md`; `fin.md` D16 if Q3 A.

## Risks

- **A leak through a shared schema.** The field is never set by the student path, and criterion 8 walks every student surface.
- **Moving the autosave hook** could regress the card's notes. Its e2e tests (`students.spec.ts:675-735`) stay unchanged and must pass.

## Owner decisions

The owner answered on 2026-12-02:

- **Q1 A:** a note belongs to one lesson; new occurrences start empty.
- **Q2 A:** erasure path by path, as D1 says.
- **Q3 A:** the student export carries `private_note: null`; `fin.md` D16 reads "null or absent in every student answer and export".

## Owner questions

- **Q1. Does a series carry a note into its new occurrences?**
  - **A (recommended):** no. A note belongs to one lesson, and new occurrences start empty.
  - B: a series-level template note copied into each new occurrence.
- **Q2. What happens to a one-to-one lesson's note when the card's personal data goes?** A note can name the student.
  - **A (recommended):** as D1 says, path by path, following the card's own notes:
    - withdrawal erases every note of the card's lessons;
    - the student's purge erases the notes left on the student's own rows;
    - a discard or merge keeps the notes of the future lessons that move, and erases those of the lessons left behind;
    - no new note can be written to a lesson of a discarded relationship;
    - group-lesson notes are not erased per member, which is recorded as a known limitation.
  - B: erase every note at withdrawal, merge, discard and purge, the moved future lessons included.
  - C: keep every note. The exception is recorded in ADR-0024 and T-6, pending owner review.
- **Q3. The student's export and `fin.md` D16's "absent from the student's export".** The student export embeds the shared lesson schema.
  - **A (recommended):** the student export carries `private_note: null`, a key with no value, as the student's API answers do. D16's wording is revised to "null or absent in every student answer and export".
  - B: a separate student export lesson type without the key. The export conventions and `TestStudentExportMatchesTheRoutes` then exclude it explicitly.
