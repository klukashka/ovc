# Task plan: F12, the finance journey suite (`feat/finance-journey`)

Status: approved by the owner on 2026-12-02 with the answers under Owner decisions.

Written against `main` at `9d778539` ("Update react-router, cross-spawn, minimatch and ws for the advisories of 2026-12-01"). F12 depends on F7, F8 and F9 ([finance stage plan](fin.md#7-changes-in-order), `fin.md:434`), and through them on F3 and F5. None is merged at `9d778539`, so every page, dialog, text key and helper this plan names comes from its plan and is rechecked on the `main` the branch is cut from.

- **Plan row:** F12, "D19", security trigger not met (`fin.md:434`).
- **Acceptance:** `fin.md` criterion 13 (`fin.md:527`): `frontend/e2e/finance.spec.ts` passes in CI's `e2e` job.

## Problem

F3, F5, F7, F8 and F9 each test their own pages and refusals: `schedule.spec.ts` and `students.spec.ts` (F3, `fin-f3-cards-without-account-ui.md:104-108`), `finance-tutor.spec.ts` (F5 and F8, `fin-f5-ledger-tutor-ui.md:487`, `fin-f8-finance-reports.md:405`), `finance-student.spec.ts` (F7, `fin-f7-ledger-student-ui.md:419`), and F9's settings and Recent updates rows (`fin-f9-finance-reminders.md:272-273`). No test follows money across the stage's pieces: a charge written by the worker for a card without an account, a payment, the card's acceptance, the carry-over, a student's mark and its confirmation, a low-balance email and the month's report. `fin.md` D19 (`fin.md:294-302`) asks for one suite that does.

## Outcome

`frontend/e2e/finance.spec.ts` drives D19's journey through the production build against the real backend, worker and database, with the fake meeting provider, the database mail sink and the shared fake clock. Each step is one test with one Act. The four pilot scenarios are unchanged (`fin.md` D19).

## Facts

1. **Fixtures** (`frontend/e2e/fixtures.ts`): `TestControl` (`:41-98`) with `mail(to)`, `tick()`, `advance(seconds)` and `now()`; `seedVerifiedUser` (`:100`), `signUpAndConfirmTutor` (`:108`); a worker-scoped `deployment` (`:184-199`); the `control` fixture (`:240`); the `clockMovedFarAhead` worker option (`:183`); the auto `diagnosticRegistry` (`:167-174`) and `diagnosedTest` (`:453`).
2. **Seeding** through the real API: `accounts.ts` (`seedAccount` `:81`, `seededSession` `:103`, `emailedLinkTo` `:202`) and `tutoring.ts` (`callApi` `:26`, `createCard` `:97`, `sendInvitation` `:111`, `signUpOnInvitation` `:121`, `seedActiveStudent` `:377`).
3. **Mail.** Existing specs advance the clock, then poll `control.tick()` and `control.mail(email)` filtered by subject (`schedule.spec.ts:2166-2185`). The pilot rule reads the sink after a tick (`knowledge/design/web/pilot-scenarios.md:7`).
4. **The browser clock** may be installed at the deployment's shared instant in suites that move the server clock and moved with `fastForward`, `runFor`, `pauseAt` and `resume` (ADR-0009 item 13, `docs/decisions/0009-owner-approved-exceptions-and-visibility.md:48`).
5. **Projects and shards.** One `chromium` project and `firefox-1..4`, `webkit-1..4`, built by assigning browser spec files round-robin (`frontend/playwright.config.ts:10-31`, `:48-57`); `fullyParallel`, no retries (`:38-40`). CI runs 12 shards with 2 workers each (`.github/workflows/gate.yml:692-704`, `:783`; ADR-0026 `:54`).
6. **Budget.** ADR-0026's CI check budget is execution time, 1.25 times the median of three full runs, still to be recorded (`docs/decisions/0026-github-hosting-and-ci.md:64-71`); a passing run merges even above it, and a median above 90 % of the limit sends a consolidation question to the owner.
7. **Pilot conventions** reused here: Russian captions matched to the i18n resources at the branch cut (`pilot-scenarios.md:13`), the supplementary suites table (`:130-148`).
8. **F9's student low-balance email** is off by default (`OVC_FINANCE_STUDENT_LOW_BALANCE_EMAILS`, default false, F9 Q-answers); the tutor's low-balance email is on.

## Decisions

### D1. Steps as independent tests (Q1)

Each step is one test whose Arrange reaches the state of the steps before it through the real API (the seeding helpers and the finance routes), and whose Act is that step's action through the pages. Tests do not depend on each other's results, so they run in parallel, a failure names one step, and `AGENTS.md`'s one-Act rule holds without the pilot exception. Arrange may wait on explicit conditions (a tick, a mail-sink poll) and asserts nothing about the behaviour under test.

Each test seeds its own tutor and student, so parallel tests share no rows. Titles are `finance › step <k> …`.

### D2. The steps

The tutor's timezone and locale are fixed per suite with `test.use` (`ru-RU`, `Europe/Moscow`), as the pilot suites do.

1. **A card's charge.** Arrange: a tutor, a card without an account with a default price, a one-to-one lesson whose end plus 30 minutes is before the shared clock after an `advance`. Act: `control.tick()` until the charge job has run (polled through the tutor's entries route). Assert, through the card's finance section: one charge of the price, the balance below zero.
2. **A payment.** Arrange: step 1's state through the API. Act: the tutor records a payment in the payment dialog. Assert: the entry list shows the payment, the balance is zero.
3. **Acceptance.** Arrange: step 2's state and an invitation through the API. Act: the student signs up through the invitation link from the mail sink and confirms their email. Assert: the student's balance page shows a zero balance and no entry from before the acceptance (`fin.md` D3).
4. **The carry-over.** Arrange: step 3's state with a tutor-only balance through the API. Act: the tutor carries the balance over in the carry-over dialog. Assert, in the student's page: one `carried_over` entry and the carried balance.
5. **A mark and its confirmation.** Arrange: an `active` student with a debt and a pending mark written through the student's route. Act: the tutor confirms the mark. Assert, in the student's page: the mark is `confirmed` and the payment is listed.
6. **The low-balance email.** Arrange: an `active` student with a threshold above the balance after the next charge, and a lesson past its end. Act: `control.tick()` until the charge and the reminder jobs have run. Assert: the tutor's address in the mail sink has one low-balance email for that student, with no amount in it (F9). The student's email is off by default and is covered by F9's integration tests.
7. **The monthly report.** Arrange: step 2's state plus a record of other income through the API. Act: the tutor opens the report for the month of the lesson's start in the tutor's timezone. Assert: earned, received, other income and net equal the seeded amounts.

### D3. Clock

The suite moves the shared server clock with `control.advance`, never backwards. Each test computes its lesson times from `control.now()`, so tests that run later in the same worker see a later clock and still work. Pages that show relative times install the browser clock at the shared instant (Fact 4). The report's month is taken from the lesson's start, not from "now", so a run that crosses a month boundary still reads the right month.

### D4. Diagnostics and refusals

No step expects an HTTP error or a console error, so the default diagnostics apply and any `http_error` fails the test. Refusals are F5's and F7's, not repeated here.

### D5. Where it runs and what it costs

The file runs in `chromium` and, by the round-robin assignment, in one Firefox and one WebKit group. Seven tests per browser add about 21 test runs. The change run's e2e shard times are compared with the previous `main` gate; if the suite threatens ADR-0026's budget, D1's steps are not merged into fewer tests silently: the owner gets the consolidation question with the measured times.

### D6. Records

`knowledge/design/web/pilot-scenarios.md`'s supplementary suites table gains a Finance row naming the file and its seven steps. `fin.md` criterion 13 is unchanged.

## Tier, security trigger and threats

- **Tier:** standard.
- **Security trigger:** not met. The suite adds tests only; it uses the end-to-end test control surface as it exists and changes no route, schema, page or configuration.
- **Reviews:** under `AGENTS.md` a task plan that does not meet the trigger needs the owner's approval, not a planning review. The change gets one fresh standard reviewer.
- **Change checks:** `frontend-checks`, `e2e` and `docs-checks`.
- **Previews:** none; no screen changes.

## Acceptance criteria

1. `frontend/e2e/finance.spec.ts` holds seven tests titled `finance › step 1` to `finance › step 7`, each with one Act, and passes in a `change` run's `e2e` job in every browser project it is assigned to (`fin.md` criterion 13).
2. No test in the file uses `page.route`, `context.route`, `route.fulfill`, `setFixedTime` or `setSystemTime`, which the frontend lint configuration enforces.
3. Assert the rendered Russian captions directly, as in the other finance suites. Keep application dictionaries outside the Node test project. On step 3 wait for the tutor list and fonts on Home before opening the verification link. On step 5 assert the confirmed mark in the page's API response and the resulting payment and absence of the pending mark in the UI (owner decision, 2026-12-21).
4. Each test seeds its own tutor and student; a grep of the file finds no worker-scoped finance actor.
5. The change run's e2e shard durations and the suite's own duration per browser are in the readiness report, against the last `main` gate run.
6. `pilot-scenarios.md`'s supplementary suites table has the Finance row.

## Files

- `frontend/e2e/finance.spec.ts` (new);
- `frontend/e2e/finance.ts` (new, only if F5 and F7 have no shared finance seeding helper by the branch cut; otherwise their helper is reused);
- `knowledge/design/web/pilot-scenarios.md`.

## Order of work

1. Recheck F5's and F7's helpers and dialogs on `main`.
2. Steps 1, 2 and 7 (tutor only), then 3 and 4, then 5 and 6.
3. The pilot-scenarios row.

## Risks

- **Worker timing.** Charges and reminders need ticks; every wait is a polled condition with a deadline, never a sleep.
- **Month boundary.** Handled by D3.
- **Duplication with F5 and F7.** The steps assert only the cross-piece outcome of each action, not the dialogs' own states, focus moves or refusals.
- **Budget.** D5.

## Owner decisions

The owner answered on 2026-12-02:

- Q1 A: seven independent tests, each arranging the earlier steps' state through the API and acting once through the pages.

## Owner questions

- **Q1. How is the journey cut into tests?**
  - **A (recommended):** seven independent tests, each arranging the earlier steps' state through the API and acting once through the pages (D1).
  - B: a fifth pilot scenario in one serial suite that acts and asserts in turns under the pilot exception; this changes `pilot-scenarios.md`'s set of four, which `fin.md` D19 leaves to the owner.
