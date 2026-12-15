# ADR-0030: Durable cleanup for receipt uploads

- Status: accepted, 2026-12-15
- Reviewed: decided by the project owner on 2026-12-01 with the [finance stage plan](../../knowledge/plans/fin.md), wording pending owner review
- Deciders: project owner
- Adopts: [ADR-0019](0019-durable-upload-cleanup.md) for the `receipt` context
- Related: [ADR-0009](0009-owner-approved-exceptions-and-visibility.md), [ADR-0023](0023-homework-upload-cleanup-adoption.md), [ADR-0025](0025-export-upload-cleanup-adoption.md), [ADR-0029](0029-finance-ledger.md), FR-14, FR-19, [threat model](../threat-model.md) T-13, T-20, T-34, T-35, T-41 and T-52

## Context

Students may attach evidence of a payment. Tutors may attach their own receipt to a payment or a record of income or expense. A receipt may identify a payer. An upload can still be in flight when an account is purged, and losing a commit acknowledgement leaves publication uncertain.

## Decision

Adopt ADR-0019's attachment protocol unchanged. Reserve capacity and create an intent with the uploading attachment before storage I/O. Use an immutable random key under `receipts/`. Authorize one Complete through a confirmed commit. Publication makes the attachment pending, removes the intent and releases capacity atomically. On uncertain publication, preserve a matching published file. Otherwise request cleanup through the journal. Keep the settlement and recovery budgets, two automatic cleanup generations at most, retained uncertainty and local audited operator recovery. Purge routes unfinished uploads through their intents.

Stop old writers before migration. Reserve a separate `receipt` class of 256 unresolved intents. When full, return structured `503 service_unavailable` before reading the body or contacting storage. Existing capacity classes retain their limits. This class is shared by payment marks, payment entries and other finance records.

Allow only JPEG, PNG and WebP up to 5 MB through the picture metadata filter. Require a preview with recorded dimensions of at most 50 megapixels. Refusal releases quota reservations but never releases unresolved intent capacity ahead of settlement. Charge the tutor's quota. Under the tutor profile lock check the student's 25 MB allowance per relationship at admission and completion, including pending uploads. Among bound files only pending and rejected marks consume that allowance. Confirmation leaves only the tutor's quota charge.

Bind only the caller's unexpired pending upload in the right context and scope. A mismatch returns `404`.

- `payment_mark` binds the student's own file in their active relationship.
- `ledger_entry` references a payment. On confirmation add a second reference to the mark's already bound file. Otherwise the tutor may bind their own file scoped to the relationship to which that payment's ledger is attached. A second receipt for one payment returns `409`. References do not modify entries.
- `finance_record` binds one file in the confirmed tutor's own scope without a relationship. A relationship-scoped upload cannot serve this purpose, and a tutor-only upload cannot attach to a mark or payment. Replacing or deleting the reference releases the old file when unreferenced.

For both minting and serving, check the referencing item. A signed address binds the attachment, reference kind, item and disposition for at most ten minutes. The tutor can access receipts in their own ledgers, marks and records. An active student may access their own non-rejected mark's receipt or a receipt on a payment in their shared ledger, regardless of uploader. Rejection ends student access to the mark's file immediately. Loss of authorization or removal of the reference makes the old address return `404`.

Deleting a pending mark releases its receipt. A rejected mark and receipt remain available to the tutor for 30 days after rejection. Student purge releases all references to student-uploaded receipts, including those on confirmed payments. Tutor purge removes that tutor's receipts. Release quota and queue storage deletion when the last reference disappears. Neither export includes receipt files.

## Alternatives considered

- Sharing homework or export capacity lets a receipt backlog block unrelated uploads or builds.
- A single unconditional delete after failure can remove a published file or run before a delayed Complete.

## Consequences

An unresolved Complete can hold capacity indefinitely. Exhaustion can prevent new receipt uploads while a payment can still be recorded without an image. No automatic physical deletion deadline is promised for uncertain remote work. The metadata filter cannot remove personal information visible in the picture. [ADR-0029](0029-finance-ledger.md#consequences) records the question for counsel.

## Where it is applied

[Files](../../knowledge/specs/files.md), [data model](../../knowledge/specs/data-model.md#upload-cleanup-intent), [finance](../../knowledge/specs/finance.md), [F6 decisions](../../knowledge/plans/fin-f6-ledger-student-view.md#owner-decisions) and [F8](../../knowledge/plans/fin-f8-finance-reports.md).
