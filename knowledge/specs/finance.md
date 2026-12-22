# Finance specification

The finance stage of slice 10 implements FR-19. These rules take effect with the corresponding changes in the [finance plan](../plans/fin.md#7-changes-in-order). The governing decisions cover [lessons without an account](../../docs/decisions/0028-lessons-without-an-account.md), [ledger integrity](../../docs/decisions/0029-finance-ledger.md) and [receipt cleanup](../../docs/decisions/0030-receipt-upload-cleanup-adoption.md). The [API](api.md) defines request and response shapes. The [data model](data-model.md) defines storage.

## Scope and terms

OVC records money the tutor and student settle outside OVC. It never takes a payment, contacts a payment processor or issues a fiscal document. An advance is a payment. A tutor may describe the lessons it covers in a note. There is no lesson-package counter.

A card represents a relationship with one tutor. A ledger groups entries for that relationship. A positive balance means credit, a negative balance means debt and zero means neither. All amounts use integer kopecks in Russian roubles, stored as checked `bigint` values. Calculations use exact arithmetic. No exchange rate or conversion applies.

A payment mark is a student's report of a payment. Only confirmation creates a payment entry. A receipt is an optional picture. A separate finance record represents other income or an expense outside all ledgers.

## Ledgers and finance settings

Every relationship has one `relationship_finance` row from creation or migration. It holds the optional default price, the optional nonnegative low-balance threshold and separate tutor and student crossing times. The settings belong to the relationship even when several ledgers attach to it.

Each ledger has a tutor, an opening time, a kind, an origin relationship and a current attachment. A unique key on origin and kind permits at most one of each kind per origin.

- Open a `tutor_only` ledger on the first lesson or entry for an `invited` card, or when another card first needs one. A card can hold additional tutor-only ledgers received by [hand-over](#carry-over-and-hand-over).
- Open a `shared` ledger on first activation. Its attachment always equals its origin. The migration opens one at migration time for every existing `active` or `ended` relationship. Reactivation reuses it or opens a missing one. Ending the relationship suspends student access and preserves the history.

## Entries and their ledger

Each entry records the ledger, tutor, creation instant, kind, positive magnitude and author account when retained. A ledger balance is the signed sum of its entries in one query. An empty ledger starts at zero.

| Kind | Effect | Routing and data |
|---|---|---|
| `charge` | Subtract | One held lesson and participant relationship, with the price copied at handling. Check the frozen privacy flag before routing by scheduled start. |
| `fine` | Subtract | One cancelled lesson and participant relationship, with a reason. Route by the cancellation instant. |
| `payment` | Add | Tutor-selected ledger or the shared ledger of a confirmed mark. Preserve the payment date separately from the creation instant. |
| `correction` | Add for `up`, subtract for `down` | The target ledger with a required note and a visibility flag. |
| `reversal` | Negate the original effect | Same ledger and magnitude as the referenced entry. |
| `transfer_out`, `transfer_in` | Subtract, add | Two legs of one [carry-over or undo](#carry-over-and-hand-over). |

If `lesson_attendance.tutor_only_at_freeze` is true, always route the charge to the origin's tutor-only ledger, including delayed handling and every replacement charge. Reversals stay on the original ledger. Neither activation nor removal of roster rows at purge changes this decision. Exclude that lesson and its charges from student history, notifications, frames and exports. Explicit carry-over can reveal only a balance.

For every other charge and for fines use the participant relationship's shared ledger only if it was open at the routing instant. Otherwise use the tutor-only ledger with that origin, wherever it is now attached. If it does not exist, create it attached to the last relationship in the successor chain, even if the chain ends on a discarded card. A delayed charge or a fine entered after activation cannot move an earlier event onto the shared ledger.

## Prices and charging

Use a lesson's explicit free setting or its price override for every participant. These two options are mutually exclusive. Otherwise use the relationship default for a one-to-one lesson or the group's default per participant for a group lesson. Missing and free are distinct. Neither writes a charge. Show unpriced lessons separately. A later price change never backfills them. The tutor can make a correction.

The tutor may edit the override and free flag after the lesson ends until any participant has a non-null `handled_at`, including handling without a price or for free. Cancellation closes editing immediately. Check the previous override and free flag under the lesson lock. Return `409` on stale or closed edits.

A lesson becomes chargeable at `ended`, including when held outside video. The tutor's End action or the [status job](schedule.md#lesson-status-and-join-window) can end it. A cancelled lesson never earns an automatic charge.

Each minute, immediately after `lessons.status`, `finance.charge` selects the oldest unhandled attendance rows of ended lessons, in batches of up to 100 rows. Never split a lesson across passes. Defer the whole next lesson if it would exceed the limit. If the oldest lesson alone exceeds 100 pending rows, process it alone in one transaction. Use one transaction per lesson. Skip a missing tutor profile and a tutor deleted or being purged, leaving the work unhandled. Re-read the relationship and ledger attachment under the [locks](#integrity-lock-order-idempotency-scope). On change release the locks and retry once, then defer to the next pass.

Under each attendance lock, store the price outcome (amount, missing or free) and `handled_at` together with any charge. Write the marker even if the attendance mark or price means nothing is due. Subsequent passes skip handled rows. The tutor can override a price only while the lesson finance read reports it editable. A stale change returns `409`.

## Attendance marks

Initial roster freeze writes `lesson_attendance` and sets `attendance_written` in the roster transaction, including freezes on cancellation and relationship effects. The row key is the lesson and the relationship. In this transaction set the immutable `tutor_only_at_freeze` flag exactly when an individual lesson freezes with no student in its roster. Group rows always carry false, including late additions. A one-to-one lesson has one attendance row even when no student account can join. A group has one per frozen member's non-discarded relationship. A late live join adds a missing row only for a lesson with `lessons.attendance_written` already set. Lessons frozen before attendance deployment stay uncharged, even after a late join. Migration 67 marks scheduled lessons with any existing roster rows as `attendance_exempt`. Completing their rosters does not set `attendance_written` or create attendance, even if purge has since removed every original roster row. Student purge may remove roster rows without removing attendance.

The tutor chooses attendance. Video join requests are hints only.

| Mark | Charge at a positive price |
|---|---|
| `present` (default) | Yes |
| `absent_free` | No |
| `absent_charged` | Yes |
| `not_held` for the whole lesson | No |

Require a reason for `absent_free`, `absent_charged` and `not_held`. For `present` omit the reason or send null. An absence or cancellation uses one of four reasons — tutor initiative, illness, student skip or holiday. The whole-lesson control sets the mark for every participant. Changes are individual writes with separate keys. If a batch partially succeeds, show which changes were saved and retry only unsaved participants. A lesson with no attendance rows returns `409 not_editable`.

A change locks the row used by the job. Before handling, the job will apply the new mark. After handling, reverse the current charge if any and write a new one only if the new mark and stored price require one. Use the stored price even if the default changed. At most one unreversed charge exists for a participant and lesson.

## Cancellation fines

A tutor can fine a participant after cancellation. Offer the lesson's price as the initial amount and require a reason. Reject a participant outside the lesson with `404`. A cancellation caused by ending a relationship, archiving a group, withdrawing a card or deleting a tutor never applies a fine automatically. A `tutor_deleted` cancellation cannot be fined. An individual cancellation with a frozen empty roster stays private regardless of timestamps. With no attendance record, equality of opening and cancellation times also keeps the fine private. The owning tutor can reverse a fine by its entry identifier even after withdrawal or student purge. Recheck the original cancellation, participant, ledger origin and current attachment. This exception grants no access to discarded card detail or other writes.

The interface excludes a participant with an unreversed fine until the tutor reverses it. Two independent requests with different keys can still create two fines. Reverse the duplicate to correct it.

## Payments, corrections and reversals

A tutor records a payment with amount, date (today by default) and optional private note. For payments and manual corrections default the form to the shared ledger when present, otherwise to the card's own tutor-only ledger. Allow explicit selection of an attached tutor-only ledger. The tutor may attach a receipt after recording until reversal. Serialize the bind with reversal. A later reversal preserves access to an existing receipt under the same rules and allows authorized replay of the original bind. A failed attachment leaves the payment in place.

Show the selected ledger and who will see the entry, even with one choice. For a private target identify the tutor as sole viewer. For shared entries show the linked name and email, including if access is suspended until reactivation. Never submit these display strings. Keep the displayed selection fixed during edits.

For a new payment or correction check scope first and then compare the submitted [destination](api.md#tutor-operations) with the current card, ledger and linked account under the relationship, settings and ledger locks. Never choose a replacement ledger. An inaccessible card or ledger, including a detached one, returns `404`. An in-scope change in destination, recipient, shared ledger availability or student access returns `409 ledger_changed` without any entry, reservation or notification. Refresh the choices and require a fresh decision with a new key. A matching authorized replay returns the original result without reapplying new-write preconditions.

Payment and fine notes stay private. Only a shared correction offers the tutor an explicit choice to share its note. The default is private. Render all user-supplied text as text.

Reverse a charge, fine, payment or correction once. Only an attendance change can reverse an automatic charge. Reject a direct reversal of a charge. The original entry remains intact. A unique reversed-entry reference and a same-ledger foreign key prevent double or cross-ledger reversals. Neither a transfer nor a reversal can be reversed.

## Carry-over and hand-over

**Hand-over** changes attachment without editing entries. Follow the [relationship lifecycle](accounts.md) and [series rules](schedule.md) in the same transaction.

- Plain acceptance keeps the card and its lessons. A confirmed join request reactivates an ended relationship with its history or links the invited card carrying the confirmed email. A join request never merges cards.
- When an invitation merges into a kept card, move future one-to-one lessons and series to it. Keep its settings. Preserve free lessons and existing overrides. Preserve a different source default price on moved lessons by an override where needed.
- On discard of a provisional or reclaim-pending link other than by tutor deletion, move future one-to-one lessons and series to the replacement invited card and copy the settings. This includes removal, stopping study, account cleanup, student deletion and a dropped or expired reclaim. Tutor deletion retains `provisional_removed` cancellation.
- Split moving series at the earliest moved occurrence date, or on the day after `materialised_until` for an open continuation with no moved occurrence, exempting this split from the series cap. Past lessons stay on the discarded relationship. The horizon job continues series on invited cards.
- On both merge and replacement, record the same-tutor successor on the discarded row and reattach all its tutor-only ledgers. Shared ledgers never move. On withdrawal there is no successor. Cancel future lessons as `card_withdrawn` and end the series whatever the balance.

**Carry-over** is a separate, explicit tutor decision to reveal a balance. Activation discloses no tutor-only entry. A forwarded invitation can reach an unintended account even after email confirmation. Show the linked account's name and email when recording a shared payment or correction or carrying over a balance. An accepting account can see still-scheduled lessons after activation and can incur future charges at the preserved price.

1. Select one attached tutor-only ledger and send its displayed signed balance as the expected amount. A ledger outside the addressed relationship returns `404`. Reject a missing shared ledger, a missing linked account, an ineligible source or a stale amount with `409`. For both carry-over and undo, bind the displayed recipient and shared ledger to the request. Reject a change with `409 ledger_changed` before posting. Re-read both balances under lock. Refresh the displayed balance after a conflict and require a fresh decision.
2. For credit, debit the private ledger and credit the shared ledger. For debt, debit the shared ledger and credit the private ledger. Each pair has equal positive magnitudes and one transfer identifier, with one leg of each kind. Commit both or neither. The relationship total is unchanged. Disclose no private history or lesson title. Later changes can justify another carry-over. The initial interface offers no partial transfer above the [limit](#limits).
3. Undo a carry-over once with an equal opposite pair. Compare the shared balance with the displayed expected value. The outgoing leg uniquely references the original transfer. A stale amount, repeated undo or undo of an undo returns `409`.

## Balances and visibility

A tutor sees the total over all attached ledgers and each ledger separately, with newest entries first. Show a former student’s read-only total if at least one attached ledger has a nonzero balance. When the ledgers offset each other, show zero in All and omit the row from With debt (FIN F5b, owner decision of 2026-12-18, pending owner review). No card detail route opens a discarded card. See the [export exception](#export).

An `invited` card can have one-to-one lessons. Its tutor keeps reminders and room access. A provisional student receives no relationship content. The link itself remains manageable from My tutors. A roster frozen empty before activation stays empty. Confirmation cannot add the student to a live lesson. Existing provisional roster rows from before the access change stay hidden until activation.

Only an `active` student can read their shared balance and history for that tutor. Return the relationship identifier and signed balance independently of date filtering. Filter entries by creation time and marks by payment date in the student's zone. Default to the last 30 days, with 60 days, 90 days or a chosen range available. Page entries newest first. Resolve cursors in the caller's scope. Return their own marks in all states within the range, including rejection reasons.

Every student entry shows its identifier, kind, creation time and signed amount. A charge shows lesson start, title, group flag, copied price and the student's own attendance. One-to-one charges and fines may show the applicable reason. A group fine has null reason and attendance. Group absence reasons, other participants, private ledgers and their identifiers never reach the student. Show only explicitly shared correction notes, a payment's source mark identifier when present, a reversal's target and `carried_over` for transfer legs. The student lesson and calendar schemas omit override, free and attendance fields.

## Payment marks and receipts

A student with an active relationship creates a `pending` mark with payment date, amount, optional note and optional receipt. The student may delete their own pending mark. The tutor may confirm or reject it, including after the relationship ends. The student loses access on ending. A decision locks the mark. Deletion and confirmation cannot both succeed. An out-of-scope or missing item returns `404`, an already decided mark returns `409 not_editable`.

- Confirmation inserts one shared payment with the mark's date and amount and the student as author, sets `confirmed` and links the unique payment entry. A mark receipt gains a second reference on that entry.
- Rejection sets `rejected`, records decision time and an optional reason. Pending and rejected marks never affect balances.

Use the [upload flow](files.md#upload-flow), picture metadata filter, required preview and durable cleanup for context `receipt` under `receipts/`. Binding requires the caller's pending, unexpired upload in that exact context and scope. A mismatch returns `404`. Confirmation references an already bound receipt. A second receipt on a payment returns `409`. The attachment reference never mutates a ledger entry.

| Reference | Scope and binding | Student access |
|---|---|---|
| `payment_mark` | Student's active relationship, on mark creation | Own non-rejected mark on the active relationship |
| `ledger_entry` | Attached relationship of the payment, by confirmation or the tutor's own upload | Payment on the active shared ledger, regardless of uploader |
| `finance_record` | Confirmed tutor's own library scope, no relationship | None |

The tutor may upload against their own non-discarded relationship and access their own items while referenced. Never substitute a relationship upload for a library-scoped one or vice versa. Authorize both minting and [serving](files.md#downloads) for the applicable grant. Bind the OVC signature to attachment, reference kind, item and disposition. A revoked grant returns `404` even before expiry. In particular, an old student address must fail after rejection or relationship end while the tutor retains access. Removing the reference, deleting the item or purging it ends access.

Mint `inline` addresses per response in `no-store` lists. Use `receipt: {attachment_id, address, expires_at} | null` on pending marks and payment entries. Confirmed and rejected marks carry null in the student list. A confirmed receipt appears on the payment instead. Refresh addresses four minutes after receiving a list on the client clock and refetch on returning to a stale page. A late click on an expired address can return `404`.

## Income, expenses and reports

Only a confirmed tutor can create, view, change or delete their own `income` and `expense` records. Each has a positive amount, calendar date `occurred_on`, trimmed nonempty category, optional note, optional receipt and version starting at 1. Changes increment the version. A change or deletion requires the displayed version and returns `409 conflict` if stale. Replacing or removing the receipt or deleting the record releases the old reference and quota. Editing a record changes historical reports and later exports. The category list suggests the most used distinct categories first.

The monthly report is a fresh, `no-store` read covering every ledger of the tutor, including former students and handed-over ledgers, and all their records. Use the tutor's timezone and a half-open interval from month start to next month start. An invalid stored zone returns `500` with an error kind logged. Never silently substitute UTC. Compare the same figures for the previous calendar month.

| Figure | Calculation and month |
|---|---|
| Earned | Charges less their reversals by the lesson's scheduled start, plus fines less their reversals by the original fine's write time. |
| Received | Payments less reversals, each by its own write time. |
| Corrections | Show up and down separately, net of reversals by write time. Exclude from earned and received. |
| Other income and expenses | Sum each kind by `occurred_on`. |
| Net | Received plus other income less expenses. |
| Held and cancelled | Count by lesson start. Held means ended with no `not_held` mark, including ended lessons frozen before attendance deployment. Cancelled means `cancelled`. |
| Load | Sum held minutes and show hours to one decimal place. |

Exclude transfers from all revenue. Late attendance decisions, record edits and timezone changes can change a past report.

For the current and future months forecast the charges still due on scheduled (including overdue), live and ended but unhandled lessons starting in that month. Count ended lessons awaiting handling and unpriced lessons separately. Apply the same price and mark rules as the job, counting only unhandled participants. Once `attendance_written` is true, use only frozen attendance. Until then, project participants only for scheduled lessons, using the one-to-one relationship including invited cards or current group members with non-discarded relationships. Exclude `attendance_exempt` lessons, live or ended lessons without written attendance, cancelled lessons and already handled lessons from every forecast figure.

## Reminders

The [notification service](notifications.md#dispatch-time-checks) applies preferences and rechecks audience at dispatch. Append the unsubscribe group bytes in this order. Both the settings list and delivery use the same defaults for absent preference rows.

| Byte | Preference | Audience | Default |
|---|---|---|---|
| 7 | `low_balance` | Tutor and student | On, subject to the student delivery flag |
| 8 | `payment_marks` | Tutor | On |
| 9 | `morning_summary` | Tutor | Off |

**Low balance.** Under the finance settings lock compare balances before and after each entry write. A downward crossing of a configured threshold stamps the affected crossing time and queues events in the same transaction. A recovery, hand-over, carry-over or its undo generates no crossing. Key events by relationship, recipient and UTC day.

- For the tutor use the total across attached ledgers, including cards without accounts. Create an informational `low_balance` Recent updates row and an email linking to the card's finances.
- For the student use only the shared balance. Queue only an email linking to the tutor's payments page. Both enqueue and dispatch require the same active student and `OVC_FINANCE_STUDENT_LOW_BALANCE_EMAILS` enabled. This defaults to false pending the owner's decision after legal review. The preference stays visible.
- Suppress obsolete notices for a discarded relationship or a balance no longer below threshold. Never address an invitee. Drop mail for inactive tutors.

**Payment marked.** On creation, queue one `payment_marked` informational tutor row and corresponding email per mark in the same transaction. Suppress stale mail if the mark is no longer pending, the card was discarded or its name erased. Recording or confirming a payment generates no student row or email. Tutor rows and emails identify the card and link to its finances. Do not include amounts, thresholds, notes, entry details or receipts. Email caps do not suppress in-app rows.

**Morning summary.** Every five minutes, `finance.morning_summary` evaluates the zones of opted-in active confirmed tutors against the injected clock. Skip invalid zones and log the error kind. Page due tutors by key. From 08:00 until 11:00 local, send today's lesson count and start times, number of students below threshold and a link to Today. Include no student name or amount. On an empty day with nobody below threshold, or from 11:00 on a missed day, write only the marker. Count lessons starting on the local day, excluding cancellations. Count non-discarded cards with a configured threshold, including zero balances below the threshold. A deleted tutor’s mail is obsolete, as is a summary whose zone or local date changed or whose delivery window closed.

A tutor is due from 08:00 with no prior marker or if the stored local date is earlier and the last marker is more than 12 hours old. Write the new local date and instant atomically with any outbox row, keyed per tutor and local date. A large eastward zone change can skip one summary.

## Integrity (lock order, idempotency, scope)

Follow the [full lock order and session re-check](accounts.md#locks-and-the-session-re-check). Resolve every resource, including path identifiers, participants and cursors, inside the caller's scope. Wrong role or missing scope returns `404`. An unverified account of the required role gets `403 email_not_verified` before identifier resolution. Initial authentication of a blocked account returns `403 account_blocked`. A revoked session under lock returns `401`. A student can never use a tutor money route.

- Tutor writes lock the acting tutor profile first and recheck the session. Student writes lock the student's user row `FOR NO KEY UPDATE` and recheck the session. A student receipt bind or release also locks the quota tutor profile before the relationship. Determine that set first and recheck it. On change retry once, then return `409 conflict`.
- Lock relationships, series and lessons in the existing order. Attendance rows come immediately after lessons in lesson then relationship order. After homework review revisions come finance settings, ledgers, payment marks and finance records, before attachments, intents and export effects. Within each set lock by identifier. Hand-over takes both settings rows and all moving ledgers after homework effects. The charge job holds the tutor profile `FOR SHARE` and rechecks the account.
- Lock affected settings and each ledger `FOR UPDATE` on every entry write, including both transfer legs. For a tutor decision take the shared ledger before the mark. Count pending marks under the settings lock. Reserve rate slots only on new requests and inside the write transaction. Rollback releases the reservation.
- Composite same-tutor foreign keys protect relationship, ledger and lesson references. No cascade can delete an entry. Triggers refuse entry updates except nulling an author, refuse truncate, and permit deletion only under the tutor purge's transaction-local switch. Delete whole ledgers' entries together to preserve reversal references.

Require `Idempotency-Key` for monetary writes, attendance changes, payment mark creation and decisions, payment receipt binding and finance record creation. Scope it to caller and route. After session and scope checks, compare SHA-256 over route, all path identifiers and canonical body, including upload identifiers. A different request on the same key returns `409 idempotency_key_reused`. Commit key, hash and result identifiers atomically with the write. A matching replay reads the result again without another write or rate slot. Only a new write checks whether the upload is pending and unexpired. Replaying an already committed bind still checks current authorization, without binding the file again. For a mutable mark or record return its current state or `404` after deletion. A student who lost access gets `404` even on replay.

Retry a lost response with the same key and unchanged inputs. Settings and price updates, deletion of a pending mark, versioned record edits and private note writes use their own state checks without this key.

## Limits

- Each price, fine, payment, correction or other income or expense is positive and at most 1,000,000.00 ₽. A reversal uses its target's magnitude.
- A transfer pair moves a positive amount at most 100,000,000.00 ₽. F4 refuses a balance above that limit before posting either leg. F5 offers no partial carry-over.
- A student payment mark ranges from 1 to 100,000 ₽ inclusive. Out-of-range values return `422`.
- At most 5 pending marks per relationship. A sixth returns `409 too_many_pending`.
- At most 10 marks per student per UTC day across tutors. The next returns `429`.
- Each mark note and each rejection reason allows 500 characters.
- Each correction, payment or fine note, income or expense category and record note allows 500 characters.
- A lesson's private notes and plan share 2,000 characters. Up to 600 writes per tutor per hour, then `429` with `Retry-After`.
- One picture per mark, payment or finance record. JPEG, PNG or WebP, at most 5 MB each. The `receipt` capacity class admits 256 open intents. Signed addresses last at most ten minutes.
- Within the tutor's quota allow 25 MB per student per relationship, counting that student's pending uploads and receipts on pending and rejected marks. Recheck at admission and completion. A confirmed receipt counts only against tutor quota, once even with two references. Removing a pending selection in the interface does not release its upload. It expires after 24 hours.
- Up to 100 income or expense record creations per tutor per UTC day, then `429`. Suggest at most 50 categories.
- Tutor card entries page by 30, student entries and tutor records by 50. Student marks within the range are unpaged. A student response mints at most 55 receipt addresses, a records page at most 50.
- Student date bounds may be at most 366 days apart. Report requests cover the current calendar month and up to twelve months in either direction. An out-of-range month returns `422`.
- Idempotency keys contain 1 to 200 visible ASCII characters. The daily `finance.requests_cleanup` deletes rows older than 30 days.
- Low-balance and payment-mark emails each have an independent cap of ten per recipient per UTC day. Per recipient and relationship, enqueue at most one low-balance email and one row per UTC date of crossing and reserve at most one send per UTC date of dispatch. The morning summary has its own daily marker and pages tutors in groups of 200.

## Retention and purge

Withdrawal erases card details. Keep its ledger under `withdrawn_student` and past lessons under the schedule's `removed_student` label. Private entry notes can retain a name. A student purge uses `former_student` for the surviving ledger.

A private lesson note belongs to one lesson. New occurrences start empty. Series edits and splits never copy or change it. The tutor may write at any lesson status, last write wins, without altering version, schedule revision, overrides or reminders. Reject controls other than LF and TAB. Refuse writes on discarded one-to-one cards with `404`. Under the tutor lock, erase all one-to-one notes on withdrawal and notes left on discarded rows after merge or replacement. Moved lessons keep their notes. On student purge erase notes still on that student's rows before clearing the student reference. Group notes can retain a former member's name. Tutor deletion keeps notes until lesson purge.

The daily `finance.rejected_marks_cleanup` removes marks rejected more than 30 days ago. Re-select under lock per tutor, skip missing profiles and process up to 500 marks per transaction within a 20-second tick. First release receipt references and quota and queue storage deletion. Pending mark deletion also releases its receipt. Confirmed receipts remain with their payments subject to purge.

- On student purge, batch release of all student-uploaded receipt references, including confirmed payment references. Sweep residuals under the relevant tutor locks, then delete marks and their notes. Null the author's account reference. Keep entry amounts, attendance and tutor-uploaded receipts.
- On tutor purge, clear successor links and release receipt references including those to student uploads. Delete marks, release record receipts and delete records before entries. Then remove entries, attendance, ledgers and settings before lessons and relationships. Remove request rows with the caller account. Apply [file deletion](files.md#deletion) to released files. There is no extra retention for tax purposes.

## Frames

Use identifier-only `entity.changed` frames. Select recipients under the relationship lock. Clients refetch authorized data.

- `ledger` goes to the tutor once per affected ledger per transaction on entry writes, hand-over and attendance changes. A mark without a destination ledger sends only a lesson change to the tutor. Replays and unchanged marks send nothing. Once student finance is available, changes to the shared ledger also reach its active student. A tutor-only ledger never signals a student.
- `payment_mark` goes to the tutor and the active student who owns the mark on creation, deletion, confirmation, rejection and cleanup.
- `finance_record` goes only to the owning tutor.

Frames carry no amounts, private notes, reasons, receipt addresses or other participants. A private lesson note write emits no lesson frame. Student lesson detail always returns `private_note: null`. Student calendar items omit it.

## Export

Apply the [export rules](files.md#exports). With the finance sheets, `data.json` uses `format_version` 2 and integer kopecks. Write spreadsheet amounts as numbers in roubles with two decimals, using exact conversion. Calendar dates have no time. Convert instants in the account's timezone. Apply the quote prefix to inline text to prevent formulas. Exclude receipt files, fields, identifiers and addresses from both roles' exports.

- Tutor sheets add Ledger, Payments, Income and expenses, and Monthly report. Include all owned ledgers by tutor identifier, including entries attached to discarded cards under their labels. This scoped exception adds no discarded card to Students. Payments distinguishes entries from marks and includes every readable mark and decision. Use current record values and the build month plus twelve preceding months. Lessons includes the private note. JSON adds `ledgers`, `ledger_entries`, `payment_marks`, `finance_records` and `monthly_reports`.
- Student sheets add Balance history and Payment marks. Include the complete history for active tutors only, in the student projection without the route's date bound. JSON adds `finance` with tutor, entries and own marks. The Lessons sheet omits private notes and each lesson in JSON carries `private_note: null`.

The export adds the current student label to tutor entries and marks, the lesson start and originating mark ID to entries and the relationship ID to marks. The student copy includes the tutor name for each active relationship. Exclude FinanceReceipt entirely, including links and identifiers.

Page entries, marks and records by creation time and identifier, independent of editable dates. Balances and report months can reflect different read instants. Record subject accounts for expiry at purge due time. Ending or discarding a relationship withdraws both parties' affected exports. Merge or withdrawal invalidates the tutor's export. Account deletion and purge follow [retention and invalidation](files.md#retention-and-invalidation). Carry-over, undo, deletion of a pending mark, rejected mark cleanup and record edits or deletion do not withdraw an archive. Earlier values can remain for the remaining archive lifetime.

## Observability

Follow [safe content](observability.md#safe-content). Log successful entry and mark writes at INFO after commit with kind and identifiers only. Use refusal codes and error kinds on failures. Record job duration and counts through `job.run`, including cleanup and missed morning windows. Use DEBUG for `finance.charge_deferred` and daily-cap drops. Send notification creation events only after commit. Receipt binding uses the existing file reference event. Private note events carry tutor and lesson identifiers and, on failure, the error kind.

Never log amounts, balances, thresholds, names, note or reason text, categories, requested date ranges, filenames, addresses, keys or receipt contents.
