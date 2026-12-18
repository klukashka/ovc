# ADR-0029: Tutor ledgers, lesson charges and payment marks

- Status: accepted, 2026-12-15
- Reviewed: decided by the project owner on 2026-12-01 with the [finance stage plan](../../knowledge/plans/fin.md), wording pending owner review
- Deciders: project owner
- Related: FR-19, [ADR-0028](0028-lessons-without-an-account.md), [ADR-0030](0030-receipt-upload-cleanup-adoption.md), [threat model](../threat-model.md) T-52 and T-53

## Context

A tutor needs to reconcile a student's balance with past lessons and payments even after prices, attendance and student cards change. A request may be replayed and a worker may charge the same lesson concurrently with a correction. OVC records the tutor's bookkeeping. Payments take place outside OVC.

## Decision

### Ledgers and amounts

Store roubles as integer kopecks in checked `bigint` columns. Prices, fines, payments and corrections must be positive and at most 1,000,000 ₽. A correction records a direction. A free lesson is an explicit override. There is one currency and no rate service.

Each relationship has finance settings, including a default price and low-balance threshold. A ledger belongs to one tutor and has an immutable origin relationship and a current attachment. Enforce uniqueness by origin and kind. Open a `tutor_only` ledger when required, including on an invited card's first lesson or entry. After hand-over, several such ledgers may be attached to one relationship. Follow the successor chain to attach a newly needed ledger to the final card. Keep existing entries on their original ledger.

Open a `shared` ledger on first activation and reuse it on reactivation. The migration creates settings for existing relationships and opens shared ledgers for existing active and ended relationships at migration time. A tutor sees each ledger and the total. Only an active student sees their own shared ledger with that tutor.

Entries are append-only. Record author, creation time, kind and amount. Compute each balance in one query. Charges, fines, downward corrections and `transfer_out` decrease it. Payments, upward corrections and `transfer_in` increase it. A reversal negates one charge, fine, payment or correction on the same ledger. A unique reference enforces a single reversal. Transfers and reversals cannot themselves be reversed. Purge follows [ADR-0028](0028-lessons-without-an-account.md).

A tutor payment or manual correction defaults to the shared ledger if present, otherwise the relationship's own tutor-only ledger. The tutor may explicitly choose another attached tutor-only ledger. Bind both forms to the displayed ledger, access and recipient. Check them under lock for new writes. Return `404` outside scope and `409 ledger_changed` on an in-scope mismatch. Only shared corrections can disclose a note with explicit consent. Only a carry-over or its undo writes a transfer pair. Both legs commit together for a positive amount up to 100,000,000 ₽ per pair. F4 refuses a balance above that limit before posting either leg. F5 offers no partial carry-over. Move credit from the chosen tutor-only ledger to the shared one and debt in the opposite direction. The relationship total stays constant. Require a linked, displayed account and a shared ledger. Check the expected source balance under lock. Undo once with a uniquely linked opposite pair after checking the expected shared balance. Stale amounts and repeated undo return `409`. Neither operation exposes prior entries.

### Charges and attendance

Use the relationship price for an individual lesson and the group price per participant for a group lesson. A lesson override applies to all participants. At roster freeze record attendance by relationship, including an individual card without an account. Include late group participants when added live. Attendance survives student purge. Never charge a lesson whose roster froze before deployment of attendance tracking.

The worker runs after the lesson status job each minute. A lesson reaching `ended` through the tutor's End or the status job 30 minutes after scheduled end counts as held, even without video. A join request is only a hint. Default to `present`. Charge `present` and `absent_charged`, skip `absent_free` and a whole lesson marked `not_held`. Cancelled lessons have no charge. Store immutable `tutor_only_at_freeze` on attendance when freezing the roster. A charge uses the shared ledger only if open at scheduled start and the individual lesson did not freeze empty. An empty individual freeze keeps all charges and recalculations private even after activation or purge. Group rows always store false. Otherwise use the origin's tutor-only ledger, wherever attached.

Under the attendance lock, store the handling marker and price even for no price, an explicit free lesson or a skipped charge. An unpriced lesson appears to the tutor as such. A later price change never adds a retroactive charge. A tutor can enter a correction. A mark changed before handling affects the job. Later changes reverse any current charge and, when due, append a new one at the stored price. The lock and unique reversal keep at most one unreversed charge per lesson and participant.

The tutor may fine a participant on cancellation or later, defaulting to the lesson price. Other cancellation causes never fine automatically and `tutor_deleted` cannot be fined. Use the shared ledger only if it was open at cancellation. A later fine on an earlier cancellation stays private. An individual cancellation with a frozen empty roster stays private regardless of timestamps. With no attendance record, equality of opening and cancellation times also keeps the fine private. The owning tutor can reverse a fine by its entry identifier even after withdrawal or student purge. Recheck the original cancellation, participant, ledger origin and current attachment. This exception grants no access to discarded card detail or other writes. (Owner decision 2026-12-18, pending owner review.) Reasons for absences and cancellations come from the fixed list of tutor, illness, student skip and holiday.

### Concurrency and retries

Follow the [account lock order](../../knowledge/specs/accounts.md). Tutor writes take the profile lock first and recheck the session. Lock attendance after lessons in lesson and relationship order. After review revisions lock finance settings, ledgers and payment marks, before attachments and upload intents. Order multiple settings or ledgers by identifier. Every entry write locks its ledger `FOR UPDATE`. The worker rechecks relationship state and ledger attachment under lock, releases and retries once on change, then defers until the next pass.

Resolve identifiers inside the caller's scope before replay. Out-of-scope requests get `404`. Entry writes, attendance changes, carry-overs, mark creation and decisions require an `Idempotency-Key` scoped to caller and route. Record the key, hash of route, path identifiers and canonical body, and result identifiers in the mutation transaction. Matching retries read the result without another write. Read a mark in its current state or return `404` if gone. A changed request returns `409 idempotency_key_reused`. A daily job removes keys older than 30 days.

Under the locked settings row detect downward crossings separately on the tutor's total and the student's shared balance. Hand-overs and carry-overs cause no crossing. Send no amounts in frames, URLs or diagnostics.

### Student view and payment marks

Show the signed shared balance, payments, marks and charges with lesson time, price and group indicator. Offer filters for the last 30, 60 or 90 days and a custom range. Show a correction note only with the tutor's explicit permission. Show carry-overs without source details. Show only the student's own attendance on shared charges. Individual lessons may show reasons. For a group fine show the fine and amount alone. Never expose another participant's identity, attendance or money, a lesson override or free flag.

An active student may mark a payment of 1 to 100,000 ₽ with a date, optional note and optional [receipt](0030-receipt-upload-cleanup-adoption.md). Notes and rejection reasons have a 500-character limit. Allow five pending marks per relationship and ten new marks per student per UTC day. The student may delete their own pending mark. The tutor may confirm or reject it even after the relationship ends. Serialize each decision and deletion under the mark lock. Confirmation writes exactly one shared payment using the student's date, amount and authorship, protected by a unique reference. Pending and rejected marks do not affect the balance. Show the rejection and reason while the student has access. Delete the rejected mark and receipt after 30 days. No payment confirmation email is sent.

## Alternatives considered

- An editable balance loses the history needed to explain a correction.
- Using the current price on every attendance change silently reprices past lessons.
- Basing charges on video participation misses in-person lessons and treats connection attempts as attendance.

## Consequences

A forgotten cancellation can produce a charge. Marking the lesson as not held corrects it visibly. Tutors remain responsible for what they enter. OVC neither processes funds nor issues invoices or fiscal receipts. The operator model of [ADR-0024](0024-legal-documents-and-student-data.md) remains in place, with no new processor or outbound service. Counsel must review these open questions before first deployment.

- [verify] Which notices, safeguards and limits are needed for receipt images containing a payer's name, bank or card digits?
- [verify] Could low-balance reminders fall under the debtor-contact rules of 230-FZ?
- [verify] How should payment history be labelled so that students cannot mistake it for a fiscal receipt?
- [verify] Do tutors need to retain records longer for tax purposes? No extension applies by default.

## Where it is applied

[Finance](../../knowledge/specs/finance.md), [schedule](../../knowledge/specs/schedule.md), [data model](../../knowledge/specs/data-model.md), [API](../../knowledge/specs/api.md), [notifications](../../knowledge/specs/notifications.md), [F4 decisions](../../knowledge/plans/fin-f4-ledger-core.md#owner-decisions) and [F6 decisions](../../knowledge/plans/fin-f6-ledger-student-view.md#owner-decisions).
