# Task plan: F9, finance reminders (`feat/finance-reminders`)

Status: approved by the owner on 2026-12-02 with the answers under Owner decisions. Each part is implemented as its own change when the finance stage reaches it.

Written against `main` at `5c32b828` ("Add the redesign rows R12 to R17 from the owner's review of the local demo").

**Depends on:**

- F4b, which writes the crossing stamps ([F4 D11](fin-f4-ledger-core.md));
- F6a, which creates payment marks ([F6 D3](fin-f6-ledger-student-view.md));
- F1a, whose `notifications.md` amendments (kinds, codes, cap, job, audience rules, `fin-f1a-contracts.md:80-82`) F9 implements.

Every specification citation is rechecked at F9's branch cut against F1a's merged text. F9 removes F1a's "pending implementation" marks rather than writing the code table again. Statements this change adds to `docs/` stay pending owner review.

- **Plan row:** F9 of the [finance stage plan](fin.md#7-changes-in-order) (`fin.md:431`). The security trigger is met: email content and channel (T-17, T-31).
- **Acceptance:** `fin.md` criterion 10 (`fin.md:517-524`).
- **Reference study:** [`ui-reference-finance-2026-12-01.md`](../research/ui-reference-finance-2026-12-01.md), screen 7 (reminder settings).

## The owner's chosen layouts

On 2026-12-07 the owner compared static previews of the open layouts, three or four variants per screen with their pros and cons, in both themes at 1280 and 360 px, and chose (pending owner review):

| Screen | Chosen | What it fixes | Change |
|---|---|---|---|
| The optional emails in Settings | **A** | A new group «Деньги» in the existing list of optional emails with its own switches (for the tutor: low balance, payment marks, and the morning summary, off by default; for the student: low balance); the existing groups stay unchanged; no separate settings section | F9a, F9b |

Each choice stays within this plan's decisions; it adds no rule of its own. The previews stay in the session's scratch folder and are not committed.

## Problem

After F4b and F6a, crossings are stamped and marks exist, but nobody is told. `fin.md` D15 defines four rules:

- low-balance reminders to the tutor (a Recent updates row and an email);
- low-balance reminders to an `active` student (an email, for their shared ledger only);
- "payment marked" to the tutor (a row and an email);
- a morning summary to the tutor at 08:00 in their timezone, with no email when a payment is recorded or confirmed.

Each kind needs its own email preference group, an unsubscribe code, a daily cap and an audience check at dispatch.

## Facts

1. **Email groups.**
   - The six groups are at `backend/internal/domain/email_preferences.go:5-14`, with the role lists at `:27-30`.
   - Codes are positions in `emailGroupTokenOrder` (`:32-34`, `:64-79`); 1 to 6 never change (`notifications.md:249` at `5c32b828`).
   - The CHECK is in `migrations/00006_email_preferences.sql:4`.
   - The schemas hard-code the enum and `maxItems: 6` (`schemas/email_preferences.go:6`, `:11`, `:15`).
   - The settings page lists what the server returns (`NotificationSettingsPage.tsx:65-117`); the unsubscribe page reuses the labels (`UnsubscribePage.tsx:87`, `:113`).
2. **Tokens.** The format is `v1.<payload>.<mac>`, where the payload holds 16 bytes of user, 1 byte of group code and 8 bytes of expiry (`core/unsubscribe_tokens.go:20-29`).
3. **Delivery.**
   - `notifications.Deliver` checks, in this order: kind, Obsolete, recipient, `EmailReachesRecipient`, Drop, preference (a missing row means on), the cap reserve, then sends (`notifications.go:106-160`). `email.dropped` is logged at DEBUG (`:166`).
   - `DailyEmailCap` falls back to the lesson purpose for unknown groups (`domain/issues.go:174-184`).
   - The outbox key is unique on conflict (`queries/outbox.sql:1-4`).
4. **Recent updates.**
   - The informational events are at `domain/notifications.go:9-25` and `:58-69`, with their CHECK in `00050_notifications_recent_only.sql:10-15`.
   - The insert and its after-commit log follow `homework/events.go:50-80`.
   - The frontend is `RecentUpdates.tsx:19-47`.
5. **Jobs.**
   - No job acts at a local time per user, and `job_runs` is keyed by job name only (`00002:156-160`).
   - The digest keeps a per-user state row (`chat/digests.go:31-181`).
6. **Tests.**
   - The mail sink is `adapters/mail/sink.go:45`, `:65`.
   - `tick`, `at` and `mailTo` are at `api/account_flows_test.go:99-124`.
   - The cap seeding pattern is at `api/reviews_test.go:371-388`.
7. **Data residency.** `fin.md` section 6 (`:410`) says amounts never leave OVC. D15 keeps names and debts out of the morning summary (`:276`). The debt-collection law question (230-FZ) is an open `[verify]` item (`:409`).

## Decisions

### D1. Two changes (Q1)

- **F9a `feat/finance-reminders`:** low balance and payment marked. Their groups, codes, rows, emails, caps, audience checks and the settings and Recent updates texts.
- **F9b `feat/finance-morning-summary`:** the morning summary group, job, marker and email.

Each is one branch and one commit with both reviewers. F9a's commit revises `fin.md` section 7. Migration 73, SQL, the API, worker, generated client and criteria 12 and 13 cover codes 1 through 8 in F9a. F9b extends them through 9 and introduces the off default in D2. Both settings responses include `student_low_balance_available` for the delivery hint. A student can save the switch independently of delivery availability.

### D2. Groups and codes

The new groups are appended to `emailGroupTokenOrder`, never inserted. Their codes are fixed for ever, like codes 1 to 6.

| Code | Group | Roles | Default (Q2) |
|---|---|---|---|
| 7 | `low_balance` | tutor, student | on for the tutor; the student kind is not sent at all until enabled (D3) |
| 8 | `payment_marks` | tutor | on |
| 9 | `morning_summary` | tutor | off |

- **Defaults in one place.** A new domain function `DefaultEnabled(group)` answers `true` for every group except `morning_summary`. Both `enabledByGroup`, which feeds the settings list, and `preferenceOn`, which governs delivery, use it for a missing row. No backfill or sign-up rows are written, so every account creation path gets the same default.
- **Role lists stay static.** The student's list always contains `low_balance`. Whether student emails are sent is gated only at queue and dispatch time (D3), never through the role lists.
- **No token version change.** The payload's group byte fits codes 7 to 9.
- **Deployment.** The API and the worker deploy together, because a code-7 token answers `422 token_invalid` on a server without it.
- **Down migration.** The CHECK's Down migration deletes the preference rows of the new groups.
- **Recorded as service emails.** The three groups are service emails about the user's own lessons and money, not advertising. The 152-FZ reasoning on notices is recorded in F1a's legal record, and each email can be switched off and unsubscribed.

### D3. Low balance (F9a)

**Trigger.** F4b's entry write detects each downward crossing under the finance settings lock (F4 D11). In the same transaction, F9a adds two things:

- **The tutor's crossing** (on the relationship's total): a `low_balance` Recent updates row for the tutor and an outbox email. This also covers a card without an account.
- **The student's crossing** (on the shared ledger): an outbox email to the relationship's student. It is queued only when both of these hold:
  - the configuration flag `OVC_FINANCE_STUDENT_LOW_BALANCE_EMAILS` is true. It defaults to `false`, is read once into the typed settings object and is documented in `.env.example`;
  - the relationship is `active` and has a student.

  The flag reaches the finance producer and the student builder as a typed field through their constructors.
  - The flag stays false until the owner enables it after the lawyer's review of 230-FZ (`fin.md:409`). That review includes contact hours and weekly and monthly frequency in the debtor's local time, which F1a's `[verify]` item gains.
  - Until then, the student emails of `fin.md` criterion 10 are proved by tests that build the services with the typed field set. That is how integration tests already build `core.Settings` literals (`api/api_test.go:141`). No test reads or sets the environment variable.

**Idempotency.** The email key and the Recent updates row key are both `finance.low_balance:<recipient>:<relationship>:<UTC date>`. This limits enqueue and Recent updates by UTC date of crossing. At dispatch also reserve one slot per recipient and card per UTC day of delivery in the same transaction as the recipient cap. Release both on send failure. Test delayed crossings spanning midnight and retry after a failed send.

**Refining F4 D11.** F4 D11 says "F9 reads the stamps". F9 instead produces inside F4b's crossing transaction, which also writes the stamp. F4's plan gets a later-decision note.

**Dispatch checks.**

- **Obsolete** if any of these holds:
  - the relationship is discarded;
  - for the student, the relationship is not `active` with that student (this covers `ended`, `provisional`, `invited` and discarded relationships);
  - for the student, the flag is off at dispatch, so rows queued while it was on are not delivered after the owner turns it off;
  - the balance is no longer below the threshold.
- **No email to an invitee.** No email ever goes to an `invited` card's invitee address: the student kind needs a linked `active` account, and the tutor kind goes to the tutor.
- **Drop** for an inactive tutor.

**Content.** The email names no amount, threshold or balance (`fin.md` section 6) and no entry or note.

- The tutor's email names the card's display name, or the `former_student` label, and links to the card's Finances tab.
- The student's email names the tutor's display name and links to the student's payments page.

**Cap.** At most 10 per recipient per UTC day, under the purpose `low_balance_emails`. This is a named case in `DailyEmailCap`.

### D4. Payment marked (F9a)

**Trigger.** In F6a's mark-create transaction, F9a adds a `payment_marked` Recent updates row and an outbox email for the tutor, keyed `finance.payment_marked:<mark>`.

**Dispatch.**

- **Obsolete** if the mark is no longer `pending`, or the card is discarded or its name erased, as `submittedEmail` does.
- **Drop** for an inactive tutor.

**Content.** The card's display name, with the `former_student` fallback (`notifications.md:157`), and a link to the card's Finances tab. It carries no amount, comment or receipt.

**Cap.** 10 per recipient per UTC day, purpose `payment_mark_emails`, a named case in `DailyEmailCap`.

**Nothing on a recorded or confirmed payment.** A recorded payment or a confirmed mark sends the student no email and no row (`fin.md` D15, Q6c A).

### D5. Caps

Each kind has its own purpose, `PurposeLowBalanceEmails` and `PurposePaymentMarkEmails`, declared next to `PurposeLessonEmails`, so one kind cannot starve another. `DailyEmailCap` names every capped group. An unknown group is an impossible state, so it panics instead of falling back to the lesson cap. Uncapped groups (`message_digest`, `morning_summary`) never reach `DailyEmailCap`, because `Deliver` calls it only for `Capped` emails. A unit test walks every capped group through `DailyEmailCap` and finds no panic. The morning summary is `Capped: false`: its marker allows at most one a day (D6). Over the cap, `email.dropped` logs `daily_cap` at DEBUG, and the row is still written.

### D6. The morning summary (F9b)

**Zones in Go.** Every 5 minutes the job `finance.morning_summary`:

1. selects the distinct `users.timezone` values of active, confirmed tutors whose `morning_summary` preference is on;
2. evaluates each zone in Go with `time.LoadLocation` and the injected clock;
3. keeps the zones whose local time is 08:00 or later today;
4. pages the tutors of those zones by keyset, 200 at a time, until done.
   - Before 11:00 local, a due tutor gets the summary.
   - From 11:00 on, a due tutor gets only the marker, with no email, and the missed count is logged.

An invalid zone is skipped and its kind logged, and the other zones still run. No zone is passed to SQL time functions.

**Marker and the 12-hour rule.** The marker table is `morning_summaries(tutor_id primary key, last_local_date, last_marked_at)`. `last_marked_at` is written on every marker write: a sent summary, an empty day and a missed window.

- **When a tutor is due:** their `last_local_date` is before today's local date and `last_marked_at` is more than 12 hours ago.
- **Moving westwards:** a tutor who moves westwards after a summary gets no second one the same day.
- **Moving eastwards:** a move of up to about 9 hours keeps the next window reachable, wherever in 08:00 to 11:00 the last marker fell. A larger eastward jump can lose one day; this is recorded as accepted.
- Per tutor, in one transaction, the job updates the marker and inserts an outbox email keyed `finance.morning_summary:<tutor>:<local_date>`.

**The window.** The cut-off is 11:00 local. After it, a missed day writes the marker with no email, for example after downtime, and logs a count.

**Content.** The number of today's lessons and their start times in the tutor's zone, and the number of students below their threshold. It has no student name, amount or note, and links to Today.

**Empty days (Q3 A).** On a day with no lessons and nobody below their threshold, the job writes the marker and sends nothing.

**Dispatch.** Obsolete if the tutor is deleted, the zone or local date has changed, or the window is closed. Drop if inactive. Recalculate content at dispatch and skip newly empty summaries. Keep only tutor ID, local date and timezone ID in the payload. Count non-cancelled lessons by local start date and non-discarded cards below a configured threshold, including zero balances. Migration 74 installs the marker and group 9. Include SQL generation, worker counters, settings, unsubscribe and client generation in F9b.

### D7. Recent updates rows (F9a)

`low_balance` and `payment_marked` join the informational tutor events and the CHECK of `00050`.

- Each row names the card's display name, or the `former_student` label, and links to the card's Finances tab. It carries no amount.
- The texts are «Баланс ниже порога: {name}» and «{name}: отметка об оплате», with English counterparts. The second avoids a gendered verb.
- Names render as text (T-14).

### D8. Settings and the unsubscribe page

The new groups get labels and hints:

| Group | Label | Hint |
|---|---|---|
| `low_balance` | «Низкий баланс» | tutor: «Когда баланс ученика опускается ниже порога»; student: «Когда ваш баланс у репетитора опускается ниже порога» |
| `payment_marks` | «Отметки об оплате» | «Когда ученик отмечает оплату» |
| `morning_summary` | «Утренняя сводка» | «Каждый день около 8:00: уроки на сегодня и сколько учеников ниже порога» |

- The student's settings always show the `low_balance` switch, because the role list is static (D2). While the flag of D3 is off, the switch carries the static hint «Пока не отправляется». No such email is sent, and the student's choice is kept for when the flag is turned on.
- Study screen 7 supports one switch per kind.

### D9. Templates and logging

- **Templates.** `finance_low_balance`, `finance_payment_marked` and `finance_morning_summary` are `.html` and `.txt` files, with texts in `core/finance_email_text.go` in Russian and English.
- **Logging.**
  - Reminders use the outbox's existing events (`fin.md` section 6). The one new event is the job's `job.run` counts, which include the missed-window count.
  - `notification.created` is logged after commit for the rows, as `homework/events.go:73` does.
  - Nothing logs an amount, a name or an address.

## Tier, security trigger and threats

- **Tier:** standard for both parts.
- **Security trigger:** met. The threats are:
  - T-17: audience and email content;
  - T-31: codes and tokens;
  - T-18: no amounts or names beyond the recipient's own card or tutor name, and a minimal morning summary;
  - T-20: caps;
  - T-14: text rendering.
- **Reviews:** this plan gets a security-profile planning review. Each part gets a fresh standard reviewer and a fresh security-profile reviewer.
- **Threat model:** each part updates T-17, T-18 and T-31 with evidence, pending owner review.
- **Change checks:** each part runs `backend-checks`, `backend-tests`, `frontend-checks`, `e2e` and `docs-checks`.

## Acceptance criteria

Integration tests use the real worker through `Tick(now)`, the mail sink and the shared test clock. Each test has one Act; earlier steps are its Arrange.

1. (F9a) One downward crossing of the tutor's total queues and sends one email and writes one `low_balance` row.
1a. With one crossing already sent that UTC day (Arrange), a second crossing (Act) adds no email and no row.
2. A card without an account crossing its threshold emails the tutor. The card's invitee address receives nothing.
3. Debt on a tutor-only ledger emails the tutor and not the student.
4. With the student flag on, a shared-ledger crossing emails the `active` student once.
4a. With the student flag off (the default), the same crossing emails the student nothing.
4b. An email queued while the flag was on (Arrange) is not sent once the flag is off at dispatch.
   - In Arrange, a second worker is built from a `core.Settings` literal with the flag off, as `api_test.go:141` builds settings, sharing the harness's test database, clock and mail sink.
   - Its `Tick` is the Act.
4c. A student's settings list `low_balance` whether the flag is on or off.
5. With the student flag on, a fine written while the relationship is `ended` sends the student no email.
5a. With the student flag on, a shared-ledger crossing while `active` (Arrange), followed by the relationship ending before the `Tick` (Arrange), sends the student no email after the `Tick` (Act).
6. Recording a payment sends the student no email.
7. Confirming a mark sends the student no email.
8. A balance that recovers before dispatch sends no email.
9. With `low_balance_emails` seeded at 10 for the day, an eleventh is not sent. A DEBUG log capture shows `email.dropped` with `daily_cap`.
10. A student's mark writes one `payment_marked` row and sends one email to the tutor.
10a. A mark decided before the `Tick` sends no email.
11. With `low_balance` switched off, no email is sent, and the row is still written.
12. A code-7 unsubscribe token turns off `low_balance` only. Codes 1 to 9 map to their groups in the token test.
13. A student's settings `PUT` naming `payment_marks` answers `422`. The schemas list nine groups.
14. No email body in the sink contains the seeded amounts, threshold, comment, receipt or another person's name.
15. Playwright: the tutor's Notification settings show the new switches, and toggling one saves it with focus kept on the switch.
16. Playwright: a `payment_marked` row in Recent updates links to the card's Finances tab.

17. (F9b) A tutor in `Europe/Moscow` with the summary on gets one summary in the first `Tick` at or after 08:00 local time.
17a. With today's summary sent (Arrange), a second `Tick` the same day (Act) sends none.
18. A tutor in a zone whose DST changes that day gets it once.
19. Among valid zones, a tutor with an invalid zone gets none, and the others still get theirs.
20. With the worker stopped until 14:00 local (the clock jumps in Arrange), a `Tick` sends no summary and writes the marker.
21. A tutor who moves westwards after today's summary gets no second one that day.
21a. A tutor who moves 9 hours eastwards after a summary sent at 10:59 local gets the next day's summary in its window.
22. The summary holds no student name, amount or note.
23. With `low_balance_emails`, `payment_mark_emails` and `lesson_emails` seeded at 10, the summary is still sent.
24. A day with no lessons and nobody below the threshold sends no summary.
25. A tutor with no preference row reads `morning_summary` as off in Settings and gets no summary. The tutor is created through `CreateUser`, the seeder's path, not through sign-up.
25a. A unit test proves that `DefaultEnabled` answers `false` for `morning_summary` only.

26. (both parts) The logging test: no log record carries an amount, a name or an address.
27. Each readiness report has its Rendered-screen review: Settings, the unsubscribe page and Recent updates. Each part's CI `change` run passes.

## Previews

The previews are local, ignored by Git and not kept in the repository; the owner reviewed them before approving this plan.

Static previews in gitignored `backend/tmp/mockup/fin-f9/`, with synthetic data, both themes, at 1280 and 360 px, in the palette the owner chose for R17 ([interface rework plan](ui-rework.md#7-changes-in-order)):

- `settings.html`: the tutor's Notification settings with the three new switches; `morning_summary` is off.
- `recent-updates.html`: the tutor's Today with the two new rows.
- `emails.html`: the three email bodies, with no amounts, light only.

## Files

- **F9a:**
  - Backend: migrations (the group CHECK, the event CHECK), `domain/email_preferences.go`, `domain/notifications.go`, `domain/issues.go` (the cap cases), `core/settings` (the flag) and `.env.example`, the schemas, `services/notifications/finance_emails.go`, the templates and texts, the producers in `services/finance`, and `compose.go`.
  - Frontend: the settings texts, `RecentUpdates.tsx` with its texts, `fakeTransport.ts`, `transportContract.ts`, and the API client.
  - Specs and docs: `notifications.md`, `api.md`, `data-model.md`, `observability.md`, `docs/threat-model.md`, `fin.md`, and F1a's legal record (the 230-FZ hours and frequency).
  - Tests.
- **F9b:**
  - A migration: `morning_summaries`.
  - `DefaultEnabled` in `domain/email_preferences.go`, used by `preferences.go` and `notifications.go`.
  - The job, the template and `compose.go`.
  - The specifications, `docs/threat-model.md`, and tests.

## Order of work

F9a, then F9b, after F4b and F6a.

## Risks

- **Permanent codes.** Criterion 12 pins every code, and new codes are only appended.
- **Debt reminders and the law.** The student's emails are off until the owner enables them after the legal review. The tutor's emails concern their own records.
- **Timezones.** Zones are evaluated in Go, the send window is bounded, invalid zones are skipped, and the 12-hour rule applies.

## Owner decisions

The owner decided all three on 2026-12-02, after seeing the previews:

- **Q1:** A. The work lands as two changes, F9a then F9b.
- **Q2:** A.
  - The tutor's `low_balance` and `payment_marks` are on by default.
  - `morning_summary` is off by default.
  - The student's low-balance emails stay behind the flag until the lawyer's 230-FZ review.
- **Q3:** A. A morning summary for an empty day is skipped, and its marker is still written.

## Owner questions

- **Q1. One change or two?**
  - **A (recommended):** F9a, then F9b.
  - B: one change.
- **Q2. Defaults.**
  - **A (recommended):** the tutor's `low_balance` and `payment_marks` are on. `morning_summary` is off for every tutor. The student's `low_balance` emails are not sent until the owner sets the configuration flag after the lawyer's review of 230-FZ.
  - B: as A, but `morning_summary` is on.
  - C: as A, but student emails are on now, with a daytime-only send window in the student's zone.
- **Q3. A morning summary on an empty day?**
  - **A (recommended):** skipped, with the marker written.
  - B: always sent.
