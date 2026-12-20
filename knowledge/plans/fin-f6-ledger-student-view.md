# Task plan: F6, the student's ledger, payment marks and receipts in the backend (`feat/ledger-student-view`)

Status: approved by the owner on 2026-12-01 with the answers under Owner decisions. Each part is implemented as its own change when the finance stage reaches it.

- **Plan row:** F6 of the [finance stage plan](fin.md#7-changes-in-order) (`fin.md:428`): "D12 and D13 in the backend: the student's entries, marks, the receipt context, the three reference kinds, mint rules and limits, the 30-day deletion of rejected marks, the student purge effects". Trigger met: uploads and student scope (T-6, T-13, T-20, T-35).
- **Acceptance:** `fin.md` criterion 8 (`fin.md:498-515`) and F6's half of criterion 14 (`fin.md:528`).
- **Hand-offs:**
  - F7 builds the pages on these routes.
  - F9 sends the "payment marked" row and email (`fin.md` D15).
  - F8 uses the `finance_record` kind for income and expenses.
  - F11 exports the student's entries.

## Problem

After F4, only the tutor reads and writes money. The student needs to see their shared ledger, to mark a payment with an optional receipt picture, and to see whether the tutor confirmed or rejected it, and the tutor needs to confirm or reject. `fin.md` D12 and D13 fix the rules. Nothing in the code knows a payment mark, a receipt context or a finance reference kind (a code search finds none).

## Outcome

- **The student's read.** An `active` student reads, per tutor, their shared ledger's balance and entries in the projection of `fin.md` D6 and D12, filtered by a date range. They never read anything else of the ledger.
- **Marks.** A student marks a payment and may delete it while it is pending. The tutor confirms a mark, which writes one `payment`, or rejects it with a reason. Rejected marks are deleted 30 days after rejection.
- **Receipts** are a new upload context. The receipt of a mark is carried over to the payment at confirmation, and the tutor can attach their own receipt to a payment. Downloads are minted under the rules of `fin.md` D13 and never reach an export.
- **Frames.** The student gets identifier-only frames for their shared ledger and their own marks. The tutor gets frames for marks.
- **Student purge.** It deletes the student's marks, notes and receipts, and keeps amounts.

## Facts

1. **Upload contexts.** The contexts are `avatar`, `prompt_image`, `library`, `chat`, `answer` and `corrected`.
   - They are defined in `backend/internal/domain/files.go:21-28`, with the database CHECK at `migrations/00002_accounts.sql:95`.
   - `scope_kind` allows only `channel` or `submission` (`:96`).
   - The per-context policies are in `services/files/upload_contexts.go:23-33` and `:180-222`, the kind rules in `services/files/kinds.go:39-57` and `:102-111`, and the picture metadata filter in `services/files/picture_filter.go:32` and `:514-565` (spec at `files.md:69-79`).
2. **Admission.** `chat_uploads.go:133-241` runs, in order:
   - the uploader lock;
   - the scope lock;
   - the open count, the hourly and daily caps, the answer pending bytes and the tutor quota;
   - the create.

   Exact re-checks run at completion (`:588-620`). The capacity classes are hard-coded in `ReserveUploadIntentCapacity` (`queries/upload_intents.sql:5-7`, `repositories/upload_intents.go:23-40`).
3. **Binding and references.**
   - The answer binding (`services/homework/answers.go:426-521`) locks the pending uploads of the same uploader, context and scope (`queries/answers.sql:215-220`). It then binds, adds references and charges the quota (`repositories/templates.go:172`, `:185`).
   - `attachment_references` is keyed on `(attachment_id, ref_kind, ref_id, question_id)` (`00002:118-128`, with `ref_kind` CHECK at `00036:5-7`; Go enum at `domain/files.go:39-51`).
   - `BindAttachment` requires an uploader (`queries/attachments.sql:24-26`).
4. **Download addresses.**
   - Minted by `GET /api/v1/attachments/{id}?ref=<kind>:<id>&disposition=` and served by `GET /api/v1/files/{id}?t=` (`api/file_routes.go:61-102`).
   - The token layout carries a version, the attachment, a kind byte, the item, the expiry, the disposition and an HMAC (`services/files/download_tokens.go:17-28`, `:46-58`, `:112-198`). Kind bytes 1 to 6 are fixed, and a test maps them (`download_tokens_internal_test.go:218-260`).
   - Each kind registers a `referenceAuthorization` (visible, servable) (`services/files/downloads.go:68-72`, `files.go:153-155`). Serving re-runs the servable query, so a removed reference makes old tokens answer `404` (`downloads.go:272-328`).
   - The window is 5 minutes, with at most 10 min 30 s ahead (`domain/files.go:84-85`).
5. **Student routes.**
   - Audiences are defined at `api/auth.go:37-65`. A refusal answers `not_found` on a role mismatch and `email_not_verified` when the account is not active (`:119-127`).
   - Readability rules are at `domain/issues.go:112-150`.
   - No student read is scoped to `active` only today. Group lesson links check `RelationshipActive` (`meetings/lifecycle.go:302`).
   - `GetTutorRelationshipOfStudent` and `LockStudentRelationship` exclude only discarded rows (`queries/relationships.sql:224-245`).
6. **Rate limits.**
   - `rate_limit_counters` (`00002:81-90`) has `ReserveRateLimitSlotBelow` with `DailySlot` (`repositories/lesson_jobs.go:249`), and subjects come from `Keys.ThrottleSubject` (`core/keys.go:49`).
   - Daily email caps are at `domain/issues.go:174`.
7. **Cleanup jobs.**
   - `homework.cleanup` runs one transaction per candidate, under the tutor profile, then issue, then submission locks (`homework/erasure.go`; `domain/submissions.go:20-21`).
   - The registry is `compose.go:306-332`.
8. **Student purge** (`accounts/deletion.go:172-204`) runs, in order:
   1. `tutoring.OnAccountPurged`;
   2. the digest;
   3. `PurgeUploadsOf`;
   4. rosters;
   5. exports;
   6. `Users.Delete`;
   7. notifications.

   - `PurgeUploadsOf` (`files/files.go:558-578`, `queries/attachments.sql:59-65`) keeps bound answer files, whose uploader is nulled (`00042`).
   - Homework purge steps run per batch first (`tutoring/deletion.go:523-532`).
9. **Student export.** It admits files only through `ExportableFile` (`services/export/inventory.go:61-92`), and an unmapped context fails the build (`:44-59`). The sheets and parts are at `core/export_text.go:49-53` and `services/export/student_data.go:84-110`.
10. **Frames.** Student frames go only to readers, as submissions do (`homework/frames.go`, `events.go:81-125`). The frame authorization spec is `realtime-and-video.md:240-245`. F4c adds the `ledger` kind for tutors (F4 D13).

## Decisions

### D1. Two changes (Q1)

- **F6a `feat/ledger-student-read`: marks without files.**
  - the student's ledger read;
  - payment marks without receipts, and the tutor's confirm and reject;
  - the limits;
  - the cleanup job;
  - student frames;
  - the student purge's mark effects.
- **F6b `feat/receipts`: receipt files.**
  - the `receipt` context and its capacity class;
  - binding a receipt to a mark;
  - carrying it over at confirmation;
  - the tutor's own receipt on a payment;
  - the `payment_mark` and `ledger_entry` kinds and their mint rules;
  - the export exclusion;
  - the purge of receipts.

Each part is one branch and one commit, with a fresh standard reviewer and a fresh security-profile reviewer. F6a's commit revises `fin.md` section 7. F7 depends on F6b, F8 on F6b, and F9 on F6a.

### D2. The student's read (F6a)

Before F6a, measure the unpaginated response with many marks created across different UTC days for the same payment date. The limit of 55 receipt addresses does not bound the number of returned marks. Keep the agreed response until a separate decision changes pagination.

On 2026-12-19 the [CI sizing probe](https://github.com/klukashka/ovc/actions/runs/50406425430) at `14bd3af0` measured uncompressed Go JSON for a synthetic one-day statement with ten payment entries. Ten marks created and confirmed per UTC day all named that same payment date. These are model sizes in bytes, not a handler measurement or an upper bound. Keep all marks and page only the entries.

| Creation days | Marks | Note “Оплата” | 500 Cyrillic я | 500 escaped ampersands |
|---|---|---|---|---|
| 30 | 300 | 90,360 | 386,760 | 986,760 |
| 366 | 3,660 | 1,081,561 | 4,697,641 | 12,017,641 |

- **Route.** `GET /me/finance/tutors/{tutor_id}?from=&to=&cursor=`, with the audience `student` (an unverified account gets `403 email_not_verified`) and `no-store`.
  - It resolves the caller's relationship with that tutor and answers `404` unless the relationship is `active` (`fin.md` criterion 8). The tutor identifier is resolved only through the caller's own relationships.
  - `from` and `to` are dates in the student's timezone, at most 366 days apart. Without them, the last 30 days apply; the 30, 60 and 90-day choices are F7's.
- **Answer.**
  - The `shared` ledger's balance.
  - Its entries in the range, newest first, 50 a page, in a student projection:
    - **Common fields:** `id`, `kind`, `created_at` and the signed `amount`.
    - **Charge:** the lesson's start time, title and a `group` flag, with the copied price.
    - **Fine:** for a one-to-one lesson, the reason; for a group lesson, `reason: null`.
    - **Correction:** the note only when `note_visible`.
    - **Payment:** no note, and the mark's identifier when it came from a mark.
    - **Transfer legs:** `kind: carried_over`, with no ledger names.
    - **Reversal:** the reversed entry's identifier.
  - The student's own marks in the range, every state, with their rejection reason.
- **Own attendance.** The student's own charges on the shared ledger carry an `attendance` field with the student's own mark. A one-to-one charge or fine also carries its absence or cancellation reason (`fin.md` D6, D12). A group-lesson fine has `attendance: null` and `reason: null` (`fin.md:189`).
- **Range and cursor.** Entries are filtered by `created_at`, and marks by `paid_on`, both in the student's timezone. The cursor is resolved only inside the shared ledger and the caller's marks.
- **Not in the answer:** a tutor-only ledger, an entry of one, another participant, a price override, a "free" flag, another participant's attendance, the reason of a group-lesson absence, or a tutor note. The schema has no field for any of them. A contract test walks the schema to prove it (`fin.md` criterion 8).
- **Balance list.** `GET /me/finance/tutors` lists the caller's `active` relationships with each shared balance, for F7's summary.

### D3. Payment marks (F6a)

**The table.** `payment_marks` has these columns:

- `id`, `tutor_id`, `relationship_id` and `student_id`, where `student_id` is a foreign key to `users ON DELETE CASCADE`;
- `paid_on date`;
- `amount bigint`, from 100 to 10000000 kopecks;
- `note`, at most 500 characters;
- `state`: `pending`, `confirmed` or `rejected`;
- `reject_reason`, at most 500 characters;
- `decided_at`, `created_at`;
- `payment_entry_id`, unique, a foreign key to `ledger_entries` with no action.

Every foreign key is composite with `tutor_id`, as in F4 D2. CHECKs tie each state to its columns:

- `confirmed` requires `payment_entry_id`;
- `rejected` requires `decided_at`;
- `pending` has neither.

**Routes.**

- **Student creates:** `POST /me/finance/tutors/{tutor_id}/marks`, under an `Idempotency-Key` in F4's `finance_requests` (F4 D8). The caller is the student; the route and the tutor identifier go into the hash. It answers `404` unless the relationship is `active`, and `422` outside the bounds (`fin.md` criterion 8).
- **Replay of a mark create.** A replay re-checks the scope first. It then answers the mark as it is now, or `404` once the mark has been deleted or cleaned up. A mark is not an append-only entry, so the replay is a fresh read, never a stored body.
- **Student deletes:** `DELETE /me/finance/marks/{id}` deletes the student's own `pending` mark. It resolves the mark only through an `active` relationship of the caller; otherwise it answers `404`. A mark that is no longer pending answers `409 not_editable`.
- **Tutor reads:** `GET /finance/students/{id}/marks?state=`.
- **Tutor confirms:** `POST /finance/marks/{id}/confirm`, under an `Idempotency-Key`. It writes one `payment` to the `shared` ledger, with the mark's amount, the mark's date as its date, and the student as the author. It sets `confirmed` and `payment_entry_id`.
- **Tutor rejects:** `POST /finance/marks/{id}/reject`, under an `Idempotency-Key`, with an optional reason.

A decision on a mark that is no longer `pending` answers `409 not_editable`. The unique `payment_entry_id` allows one payment per mark, and the row lock serialises a double confirm, so two confirms write one payment (`fin.md` D9).

**Limits** (`fin.md` D12):

- At most 5 `pending` marks per relationship. They are counted under the relationship's finance settings row, locked `FOR UPDATE`, so two concurrent marks cannot both pass. The sixth answers `409 too_many_pending`.
- At most 10 marks per student per UTC day, through `ReserveRateLimitSlotBelow` with the purpose `payment_mark`. The eleventh answers `429`. A replayed key takes no slot (`api.md:155`).

**Lock sequences.** The positions are the ones that F1a's `accounts.md` gives payment marks: after ledgers, before attachments.

- **Student create:**
  1. the student's user row, `FOR NO KEY UPDATE`, so two creates with one key serialise;
  2. the session re-check under that lock (`accounts.md`, "Session re-check under the lock");
  3. in F6b, when a receipt is named, the tutor's profile, decided before locking and re-checked after, because binding charges quota (`accounts.md` charge locks, `fin.md` D9);
  4. the relationship `FOR SHARE`, re-checked `active`;
  5. the key lookup;
  6. the daily slot, reserved in the same transaction, so a refusal or rollback frees it and a replay takes none;
  7. the finance settings row and the pending count;
  8. the insert;
  9. in F6b, the attachment and its intent.

  As `accounts.md`'s charge-lock rule requires, a changed tutor set retries once, then answers `409 conflict`.
- **Student delete:**
  1. the user row;
  2. the session re-check;
  3. in F6b, the tutor's profile when the mark has a receipt, since the delete releases quota;
  4. the relationship;
  5. the mark;
  6. in F6b, its attachment.

F6b revises F6a's two student sequences by adding the steps marked F6b. F6b's readiness report names that change.

- **Tutor confirm or reject:**
  1. the tutor profile;
  2. the session re-check;
  3. the relationship;
  4. the key lookup;
  5. settings;
  6. the shared ledger;
  7. the mark `FOR UPDATE`.

A student's delete racing the tutor's confirm waits on the mark's row lock, and exactly one wins (`fin.md` criterion 8).

**Relationship state.** A mark can only be created while the relationship is `active`. A pending mark of a relationship that ended can still be confirmed or rejected by the tutor. The student no longer sees it, and confirmation writes to the shared ledger, which stays the same ledger at reactivation (`fin.md` D6).

**Crossings.** A confirmation is an entry write, so F4 D11's crossing stamps apply.

### D4. Rejected marks are deleted after 30 days (F6a)

- A daily job, `finance.rejected_marks_cleanup`, deletes marks rejected more than 30 days ago.
  - It reads the candidate tutors without locks.
  - It loops within one `Tick`, up to the job's 20 s budget, until no candidate remains.
  - Per tutor, it re-selects the marks under the locks and skips a tutor whose profile is gone.
  - It runs one transaction per tutor, in batches of at most 500 marks, taking:
  1. the tutor's profile;
  2. the marks' relationships `FOR SHARE`, for the frame recipients;
  3. the marks;
  4. in F6b, their attachments and intents.
- In F6b it first removes their receipt references (D6). It releases each receipt and its quota charge through the existing `library.ReleaseReferences` path, which queues the storage deletion.
- It logs counts through `job.run`.

### D5. Frames (F6a)

- F4's `ledger` frame for a `shared` ledger also goes to the relationship's student while the relationship is `active`. The student is read with the relationship lock that every entry write already holds (`accounts.md:401`). A tutor-only ledger's frame never goes to the student (`fin.md` D18).
- A new kind, `payment_mark`, goes to the tutor and to the mark's student while the relationship is `active`, on create, delete, confirm, reject and cleanup.
- Frames carry identifiers only.
- The frontend's `isEntityKind` learns `payment_mark` and maps it to the finance prefixes of F5 and F7.

### D6. Receipts (F6b)

**The context.** `receipt` joins the contexts:

- kinds JPEG, PNG and WebP (a new kind group, `receipt`), at most 5 MB, through the picture metadata filter;
- storage prefix `receipts/`, added to `deletableKeyPrefixes`;
- a new `scope_kind`, `relationship`, whose identifier is the relationship.

The scope lock admits:

- the student, while the relationship is `active` and the student is its student;
- the tutor, for any relationship of theirs that is not discarded.

**Capacity and quota.** Intents get the capacity class `receipt` (ADR-0030, adopting ADR-0019), with a limit of 256 open intents in `ReserveUploadIntentCapacity`. Admission charges the tutor's quota as the answer context does. A per-student allowance of 25 MB per relationship counts bound and pending receipt bytes of that student and relationship, checked at admission and again at completion (`fin.md` D12).

**Binding.**

- The mark's create takes an optional `receipt_upload_id`. It is bound with the same rule as answers: same uploader, context and scope, pending and unexpired, otherwise `404`. It gets a `payment_mark` reference.
- At confirmation, the receipt gets a second reference, of kind `ledger_entry`, on the new payment.
- `POST /finance/entries/{id}/receipt` lets the tutor bind their own receipt to a `payment` entry of their ledger, under an `Idempotency-Key` (`fin.md` Q6b A).
  - The request names `receipt_upload_id` and returns the current [receipt](../specs/files.md#receipt-addresses). The upload's `relationship` scope must equal the relationship that the entry's ledger is attached to.
  - An entry has at most one receipt, enforced by a unique partial index on `attachment_references (ref_id) WHERE ref_kind = 'ledger_entry'`. A second answers `409`.
- **Who binds what.** Binding a pending upload always requires the caller to be the uploader. Carrying a mark's receipt over at confirmation is not a binding: it adds a second reference to a file that is already bound. A tutor cannot bind a student's pending upload in the same scope, nor a student the tutor's.
- References never change an entry, which stays append-only (F4 D3).

**Download kinds and mint rules** (`fin.md` D13). The owner approved [receipt-specific grants](../specs/files.md#receipt-addresses) with version 3, codes 9 and 10, and 11 reserved for F8. The receipt query supplies eligible accounts both for explicit minting and for serving, separately from the item-only authorization used for exports. Finance uses the exported signing operation of files and reference release of library. Apply D13 as follows:

- **The tutor:** for both kinds, within the tutor's own relationships, as long as the reference exists.
- **The student:**
  - for `payment_mark`, only their own mark, only while it is not `rejected` and the relationship is `active`;
  - for `ledger_entry`, only a `payment` on the `shared` ledger of their `active` relationship, whoever uploaded the receipt.
- **Nobody:** once the reference is removed, the mark is deleted, or a purge removes the item.

Serving re-runs the servable query, so a rejection, a deletion or a relationship ending makes an old address answer `404`.

**Exports.** `fileKindOf` maps `receipt` to "not exported". No receipt enters any export, the tutor's or the student's (`fin.md` D13). F11 adds the entry rows.

### D7. Student purge (F6a, F6b)

A new step, `finance.OnStudentPurged`, runs inside `tutoring.OnAccountPurged`, under the tutor profile locks it already takes. It runs after the homework effects and before the export step, the position F4 D5 gives the finance hand-over. `StudentDeletionTutors` must return every tutor with whom the student has a mark; a test proves it. The step does three things:

1. **F6b, receipts.** It releases every reference to receipts the student uploaded, `payment_mark` and `ledger_entry` alike, through `library.ReleaseReferences` with the reference's kind. That path:
   - decreases the tutor's `file_usage_bytes` (`ReleaseUnreferencedCharges`);
   - marks the files `deleted`;
   - queues their storage deletion.

   `PurgeUploadsOf` then deletes the rows.
   - **Batching.** Confirmed marks keep their receipts indefinitely, so the release runs as a batched step in the student branch of `PurgeBatch` (`tutoring/deletion.go:523-531`), beside homework's `StudentBatch` and `PurgeSenderBatch`. `OnAccountPurged` keeps only a residual sweep.

   A test proves the tutor's quota usage returns to its value before the receipts.
2. **F6a, marks.** It deletes the student's marks, so their notes go with them.
3. **Entries.** The `author_id` of the student's confirmed payments is nulled by F4's foreign key at `Users.Delete`. The entries and amounts stay, and the relationship is relabelled `former_student` as today (`fin.md` D4).

The tutor's own receipts on payments stay.

### D7a. Tutor purge (F6a, F6b)

F4 D12's tutor purge runs entries, then relationships. Marks and receipts would block it: `payment_entry_id` and the mark's composite keys have no delete action, and `attachments.quota_tutor_id` is `ON DELETE RESTRICT` (`00002_accounts.sql:99`). F6 therefore adds batched steps before `PurgeTutorLedgerEntries`:

1. **F6b, receipts.** Release every `payment_mark` and `ledger_entry` reference of the tutor's relationships through `library.ReleaseReferences`, which marks the files `deleted` and queues storage deletion. The tutor's `PurgeUploadsOf` then removes the rows. The pattern is that of `chat.Release.PurgeTutorReferencesBatch` (`tutoring/deletion.go:542`). The step reports the references it removed, so `PurgeTutorBatch` moves on when none remain. It covers students' bound receipts too, which `ListUploadsOf` and `DeleteUploadsOf` miss (`queries/attachments.sql:59-65`).
2. **F6a, marks.** Delete the tutor's marks.

### D8. Logging

Mark, read and receipt events log their kind and identifiers only (`fin.md` criterion 14, T-18).

- **Allowed:** the rejection's refusal code.
- **Never logged:** an amount, a note, a reason text, a file name, the requested date range or an `Idempotency-Key`. The new events:

- `finance.mark_created`;
- `finance.mark_decided`;
- `finance.mark_deleted`;
- `finance.marks_cleaned` (counts);
- `file.reference.added`, existing, for receipts.

## Tier, security trigger and threats

- **Tier:** standard for F6a and F6b.
- **Security trigger:** met for both. They cover student scope (T-6), uploads and downloads (T-13, T-20, T-35), signed addresses (T-41), frames (T-21, T-29), abuse limits (T-20), retention and purge (T-34), and money records (T-52, T-53).
- **Reviews:** this plan gets a security-profile planning reviewer before the owner's approval. Each part gets a fresh standard reviewer and a fresh security-profile reviewer.
- **Threat model.** Each part updates `docs/threat-model.md` with its evidence, pending owner review:

| Part | Threats | Criteria |
|---|---|---|
| F6a | T-6 (student scope, schema projection) | 1 to 6a, 15b, 15d |
| F6a | T-21 and T-29 (frames) | 5a, 13, 15e |
| F6a | T-20 (mark limits) | 9, 10, 15f |
| F6a | T-34 (cleanup, purge) | 11, 15, 15a |
| F6a | T-52 (single payment per mark, idempotency) | 7, 8, 12, 15c |
| F6a | T-18 | 16 |
| F6b | T-13 and T-35 (receipt context, filter, allowance) | 17 to 19, 25f to 25h |
| F6b | T-41 (mint rules) | 20 to 23, 25e |
| F6b | T-48 (no receipt in exports) | 24, 25i |
| F6b | T-34 (purge, cleanup) | 25, 25a to 25d |

- **Change checks:** `backend-checks` and `docs-checks` for both parts, plus `frontend-checks` for the frame kind in F6a.
- **No previews and no rendered-screen review:** no page changes.

## Acceptance criteria

Integration tests run the real API server, the real worker through `Tick(now)`, the real database and the local S3-compatible server. Race tests wait on explicit row locks (`testdb.AwaitDirectWaitersOn`). Each test has one Act: every clause separated by a semicolon or "and" below that names its own action is its own test.

`fin.md` criterion 8 mentions export and email. Those parts are proved by F11 (no tutor-only entry, receipt or note in the student's export) and by F9 (no student email on a payment or a confirmation), and are not claimed here.

1. (F6a) An `active` student reads their shared balance and entries. The answer holds no entry of a tutor-only ledger, including a reversal written today of a charge on a tutor-only ledger, and only the transfer legs of a carry-over.
2. A verified student whose relationship is `reclaim_pending` or ended gets `404` on their own relationship's read. An unverified student, including one with a `provisional` link, gets `403 email_not_verified` first.
3. Another student of the same tutor, and another tutor, get `404` on the student's ledger and marks.
4. A student addressing a tutor-only ledger or entry of their own relationship gets `404`. No student read route takes a ledger or entry identifier.
4a. A student calling F4's routes to record a payment, write a reversal, or confirm their own mark gets the refusal the owner chooses under Q3.
5. A contract test walks every student finance schema, the student lesson schemas, the student calendar item schema and the `ledger` and `payment_mark` frame payloads. It finds no price override, "free" flag, other participant, attendance mark of another participant, tutor note or income field.
5a. A reversal written today of a charge on a tutor-only ledger sends the student no frame.
6. A group-lesson fine shows as `fine` with its amount and `reason: null`, and the history in the range adds up to the balance change over the range.
7. A student's mark with a different body under the same `Idempotency-Key` answers `409`. A replayed key after the relationship ended answers `404`.
8. A double confirm writes one payment, and the second answers the first answer under its key, or `409 not_editable` without it.
9. A sixth pending mark answers `409`. Two concurrent fifth marks, waiting on the settings row, leave exactly five pending.
10. An eleventh mark in a UTC day answers `429`. A mark above 100,000 ₽ answers `422`.
11. A mark rejected 31 days ago is deleted by one `Tick` of the cleanup job, and one rejected 29 days ago is kept.
12. A student deleting a pending mark races a tutor confirming it, waiting on the mark's row lock, and exactly one wins.
13. A payment the tutor records on a tutor-only ledger sends the student no frame. A payment on the shared ledger sends the student one `ledger` frame. Creating a mark sends the tutor one `payment_mark` frame. Each is observed through the real listener, and no payload carries an amount.
14. A student's rejected mark reads `rejected` with its reason, and a pending mark can be deleted by its student.
15. A student purge deletes the student's marks, keeps their confirmed payments with a null author, and relabels the ledger `former_student`.
15a. A tutor purge of a tutor with pending, confirmed and rejected marks completes, and leaves no mark of that tutor.
15b. A student deleting a mark through a relationship that has ended gets `404`.
15d. A mark create whose session was revoked while it waited on the student's user row answers `401` and writes nothing. A mark delete in the same situation answers `401` and writes nothing.
15e. After the relationship ends, a shared-ledger payment and a mark decision send the student no frame.
15f. A replayed mark create takes no daily slot: ten marks and one replay leave the eleventh new mark refused, not the replay.
6a. A one-to-one charge carries the student's own `attendance`. A group-lesson fine carries `attendance: null` and `reason: null`.
15c. A replay of a mark create after the mark was deleted answers `404`.
16. A test proves that no log record of the student routes, marks or the cleanup job carries an amount, a note, a reason or an `Idempotency-Key` (`fin.md` criterion 14, F6's half).

17. (F6b) A receipt outside JPEG, PNG and WebP, or above 5 MB, is refused. A JPEG with GPS EXIF is stored without it. A receipt under 5 MB whose dimensions exceed 50 megapixels must not publish. Verify quota release and preservation of any unresolved intent until settlement.
18. A receipt that would take the student over 25 MB for the relationship is refused at admission, and at completion when two uploads race.
19. A mark binding another student's upload, or an upload of another context or scope, answers `404`.
20. The student mints a `payment_mark` address for their own pending mark, but not after its rejection, nor after the relationship ends. An address minted before the rejection answers `404` when served after it.
21. The student mints a `ledger_entry` address for the tutor's receipt on a payment of their shared ledger. The student gets `404` when minting one for a payment on a tutor-only ledger of their own relationship.
22. Another student and another tutor get `404` on minting either kind.
23. The kind-byte test preserves BANK at 7 and 8 and maps payment marks and ledger entries to 9 and 10, and the `ref` parser accepts `payment_mark:` and `ledger_entry:`.
24. Neither the tutor's export nor the student's export contains a receipt file, and both builds succeed with receipts present.
25. A student purge leaves none of the student's receipts in storage or in `attachments`, keeps the tutor's own receipt on a payment, and leaves no `payment_mark` or `ledger_entry` reference to a deleted file.
25a. A tutor purge with student-uploaded receipts bound to marks and entries completes. It leaves no receipt in storage or in `attachments`, and the tutor's `file_usage_bytes` reaches zero for them.
25b. A student purge restores the tutor's quota usage to its value before the student's receipts.
25c. The cleanup job deletes a rejected mark's receipt from storage and releases its quota charge.
25d. Deleting a pending mark with a receipt releases the receipt and its quota charge.
25e. A student whose relationship is `provisional`, `reclaim_pending` or ended cannot mint a `ledger_entry` address. An address minted while the relationship was `active` answers `404` when served after it ended.
25f. A tutor cannot bind a student's pending receipt upload in the same scope, and a student cannot bind the tutor's.
25g. A second receipt on one payment entry answers `409`.
25h. A completion that would take the student over 25 MB, racing another completion that waits on an explicit lock, is refused.
25i. Neither export has a row naming a receipt's file.
26. Each part's CI `change` run passes on its branch's one commit.

## Files

- **F6a:**
  - a migration: `payment_marks`, and the `payment_mark` entity kind if a CHECK lists kinds; F6a adds no `ref_kind` value;
  - `backend/queries/finance.sql`, `repositories/finance.go`, `services/finance/` (student read, marks, cleanup);
  - `api/finance_routes.go`, `schemas/finance.go`;
  - `domain/finance.go`, `domain/signals.go`, `domain/errors.go`;
  - `tutoring/deletion.go`, `startup/compose.go`;
  - `frontend/src/lib/realtime/frames.ts`, `liveRefetch.ts`;
  - `knowledge/specs/observability.md`, `docs/threat-model.md`, `knowledge/plans/fin.md`;
  - tests.
- **F6b:**
  - a migration: the `receipt` context, the `relationship` scope kind, the `payment_mark` and `ledger_entry` `ref_kind` values, the receipt index and the capacity class;
  - the tutor and student purge steps of D7 and D7a;
  - `domain/files.go`;
  - `services/files/` (`upload_contexts.go`, `kinds.go`, `download_tokens.go`, the two reference authorizations, `files.go`);
  - `queries/upload_intents.sql`;
  - `services/finance/`;
  - `services/export/inventory.go`;
  - `knowledge/specs/files.md` if F1a left anything open;
  - `docs/threat-model.md`;
  - tests.

## Order of work

F6a, then F6b. Each is gated before the next is cut. F6a may start once F4c has merged, and may run beside F5a.

## Risks

- **A student reading tutor-only money** is the main risk (T-53). The read resolves only the shared ledger, the schema has no field for anything else, and criteria 1, 4 and 5 test it.
- **Receipts may show a payer's card digits or bank** (`fin.md` section 6 legal record). The metadata filter drops EXIF, receipts never enter an export, and the 30-day deletion and the purge remove them.
- **Spam marks:** 5 pending, 10 a day, and the 25 MB allowance.
- **Test budget:** about 26 integration tests across two parts, sharing one seeded fixture per file.

## Owner decisions

All were decided by the owner on 2026-12-01.

- **Q1: A.** Two changes: F6a, then F6b.
- **Q2: A.** The tutor may still confirm or reject a pending mark after the relationship ends.
- **Q3: A.** A student on a tutor-only money route gets `404`. F6a's commit amends `fin.md` criterion 8 to say so.
- **Q4: A.** Only the receipts of pending and rejected marks count against the student's 25 MB allowance. A confirmed payment's receipt counts only against the tutor's quota.

**A later decision affects this plan.** On 2026-12-01 the owner answered Q5 A to [F7's task plan](fin-f7-ledger-student-ui.md#owner-decisions). That answer amends F6b's answers as F7's D6a defines:

- the student's read returns `relationship_id`;
- pending marks and `payment` entries carry `receipt: {attachment_id, address, expires_at} | null`, with an address minted per response, `inline` disposition, at most 55 per answer;
- confirmed and rejected marks carry `receipt: null`.

This lands in F6b's commit if F6b has not merged.

## Owner questions

- **Q1. One change or two?**
  - **A (recommended):** F6a (read, marks, frames, cleanup, purge), then F6b (receipts and their downloads).
  - B: one change.
- **Q2. What may the tutor do with a pending mark after the relationship ends?**
  - **A (recommended):** still confirm or reject it, since the student paid while the relationship was `active`. The student sees the outcome again only if the relationship is reactivated.
  - B: the end of the relationship rejects every pending mark automatically, with a fixed reason.
- **Q3. What does a student get on a tutor-only money route?** `fin.md` criterion 8 asks for `403` when a student records a payment, writes a reversal or confirms their own mark. But the API answers `404` on a role mismatch (`api/auth.go:119-121`, `api.md:23`), and F4 D10 says students get `404` on every F4 route.
  - **A (recommended):** `404`, as the API's refusal order requires. F6a's commit amends `fin.md` criterion 8 to say so.
  - B: `403` on those three routes, as an exception to the refusal order, recorded in `api.md`.
- **Q4. Do receipts on confirmed payments count against the student's 25 MB allowance per relationship?** They stay bound for as long as the payment exists, so about 25 phone photos would fill it for good.
  - **A (recommended):** only pending and rejected marks' receipts count. A confirmed payment's receipt counts against the tutor's quota only. The allowance then limits spam without blocking a long relationship.
  - B: every receipt counts, as `fin.md` D12 reads literally, and the student removes nothing; the tutor can undo the payment to free it.
