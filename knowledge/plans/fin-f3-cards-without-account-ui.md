# Task plan: F3, scheduling for a card without an account from the interface (`feat/cards-without-account-ui`)

Status: approved by the owner on 2026-12-01 with the answers under Owner decisions after seeing the previews; implemented when the finance stage reaches it. Written against `main` at `5c32b828` ("Add the redesign rows R12 to R17 from the owner's review of the local demo"). F3 depends on F2 and F1b. F2 lets the server schedule lessons on an `invited` card (D1); F1b is the finance stage's reference study. Every line reference below is rechecked on the `main` the branch is cut from, after F1a, F2a and F2 have merged. Statements this change adds to `docs/` stay pending owner review.

- Plan row: F3 of the [finance stage plan](fin.md#7-changes-in-order) (`knowledge/plans/fin.md:425`, "Scheduling and the card's lessons for a card without an account", trigger "not met unless its task plan finds otherwise", depends on F2 and F1b).
- It carries three items that F2's task plan left to F3:
  - the students list's "No lesson" filter, by the owner's answer Q4 A to [F2's plan](fin-f2-cards-without-account-lessons.md#owner-decisions);
  - the informational limitation that the interface cannot schedule for such a card;
  - the duplicate card that a join request can leave beside an `active` card.
- It is also bound by `fin.md`'s acceptance criterion 6, which asks for Playwright focus tests and a rendered-screen review.

## The owner's chosen layouts

On 2026-12-07 the owner compared static previews of the open layouts, three or four variants per screen with their pros and cons, in both themes at 1280 and 360 px, and chose (pending owner review):

| Screen | Chosen | What it fixes | Change |
|---|---|---|---|
| The audience picker's row of a card without an account | **A** | The hint «Аккаунта ещё нет: урок видите только вы» as a muted text line under the card's name, in the place and style of today's hint for a card whose email is not confirmed; no tag or icon (D2). The card's next-lessons line stays a muted line under the block's heading (D3) | F3 |

Each choice stays within this plan's decisions; it adds no rule of its own. The previews stay in the session's scratch folder and are not committed.

## Problem

After F2, the server accepts a one-to-one lesson or series for an `invited` card, and F2's merge and discard hand-over can move lessons onto such cards. The interface still offers only `active` and `provisional` cards:

- **The audience picker** asks `GET /api/v1/students` with `state=active` (`frontend/src/features/schedule/AudiencePicker.tsx:38-48`). The server maps that to `provisional`, `reclaim_pending` and `active` (`backend/internal/domain/tutoring.go:352-353`), and the picker then keeps only `active` and `provisional` (`AudiencePicker.tsx:50-52`, applied at `:130`). So an `invited` card is never offered, in the Schedule page's quick create (`QuickCreateLesson.tsx:182-227`) or on the New lesson page (`NewLessonPage.tsx:353-371`).
- **The student card** offers "Schedule a lesson" only when `me.state === 'active' && schedulable(shown)`, and `schedulable` is `active || provisional` (`frontend/src/features/students/StudentCardPage.tsx:1102-1104`, `:1381-1390`). The card's Overview and Lessons tabs already render for every state (`:978-999`, `:1131-1161`). So an `invited` card can show lessons it holds, but offers no way to add one.
- **The Students page's "No lesson" filter** lists only `active` and `provisional` cards (`backend/queries/relationships.sql:41-57`; `api.md:118`: "an empty page with `state=invited`"). The row's lesson cell is drawn only for those states or when a next lesson exists (`StudentsPage.tsx:325-327`). So on the Invited tab the filter always answers an empty list.

## Outcome

- A confirmed tutor can schedule a one-to-one lesson or series for an `invited` card from all three entry points: quick create, the New lesson page, and the card's "Schedule a lesson".
- The picker marks such a card's row with a short hint saying only the tutor will see the lesson, as it marks a `provisional` card's row today.
- The Students page's "No lesson" filter covers `invited` cards, and an `invited` row shows its lesson cell like an `active` one.
- Group lessons and assignments are unchanged: an `invited` card still joins no group (F2 Q4 A) and receives no assignment, so the homework pickers keep today's list.

## Facts

1. **One picker, three callers.**
   - `AudiencePicker` is also used by `homework/NewTaskPage.tsx:773` and `homework/IssueAssignmentPage.tsx:413`.
   - Its query key is `[...studentsKey, 'schedulable', search]` (`AudiencePicker.tsx:34-36`).
   - A `provisional` row carries the hint `newLesson.emailNotConfirmed` (`:176`).
   - A preselected audience that is not in the list shows as "Chosen" (`:152-168`).
2. **Focus in the picker** (`pages.md:128`, `:142`): quick create opens on the search field (`QuickCreateLesson.tsx:189`). Choosing an audience collapses the picker and focuses Change; Change returns focus to the search (`AudiencePicker.tsx:254-261`, `:277-280`, `:322-325`).
3. **The list route's `state`** accepts only `active`, `invited` and `ended`, and its absence lists every card that is not discarded (`backend/internal/api/tutoring_routes.go:41-52`, `CardFilter` at `tutoring.go:339-358`, `api.md:118`). The audience pickers call the route without `summary=1` (`api.md:118`).
4. **The creation rule after F2:**
   - A one-to-one audience may be `invited`, `provisional` or `active` (F2 D1).
   - `reclaim_pending` and `ended` cards answer `409 audience_not_active`, and so does an archived group (`schedule.md:85`).
   - The picker's refusal text for that code is "This student or group can no longer get lessons. Choose another." (`lessonCreate.ts:44-45`, `newLessonTexts.en.ts:29`).
5. **The invited card page** today:
   - the badge "Invitation sent" (`StateBadge.tsx:9-21`);
   - the invitation block (`StudentCardPage.tsx:665-715`);
   - "Card actions" with "Name and email…" and "Withdraw invitation" (`:756-758`, `:894-902`);
   - no summary tiles (`CardTiles.tsx:56-58`, `pages.md:249`).
6. **Calendar and Today** label a one-to-one lesson with the card's display name and colour. No view styles by relationship state (`backend/internal/services/schedule/views.go:106-125`, `LessonParts.tsx:88-93`, `:176`). F2 gives an `invited` card's lessons a neutral tutor-side colour.
7. **Design text that names today's rule:**
   - `pages.md:142`: the picker offers "a student (also one whose email is not confirmed…)".
   - `pages.md:265`, `:267`: "Schedule a lesson" is offered for "an `active` or `provisional` card of a confirmed tutor".
   - `pages.md:225`: the "No lesson" filter.
   - `states.md:146`, `:409`.
8. **Tests today.**
   - `AudiencePicker.test.tsx` has one test, the debounced search (`:63`).
   - `frontend/e2e/schedule.spec.ts` covers quick create (`:403-1028`), the slot's search focus (`:1215`), Change (`:1554`, `:1577`) and Show more (`:2036`).
   - `frontend/e2e/students.spec.ts:1551` and `backend/internal/api/students_summary_test.go:228`, `:245`, `:258` cover the filters.
   - None covers an `invited` card.

## Decisions

- **D1. A lesson-audience list state.**
  - The list route gains `state=lessons`. It lists the caller's `invited`, `provisional` and `active` cards, exactly the one-to-one states that F2's creation rule accepts.
  - The new value has its own `CardFilter` and a state list that the creation rule's state check and the filter share, so the picker and the server cannot drift apart. A unit test asserts that the two agree.
  - `counts` keep their three groups, since a `lessons` value is never a Students page tab.
  - The value adds no field and no row outside what an empty `state` already lists for the caller. It returns the same `StudentCardSummary` shape and resolves within the caller's own cards.
  - Rejected alternatives:
    - The picker could ask without `state` and filter on the client, but pages would come back sparse and "Show more" would load rows it then hides.
    - The picker could make two paged queries (`active` and `invited`), but merging two cursors in one list complicates "Show more" and its focus rule (`useFocusOnFirstNewRow`).
- **D2. The picker follows its caller's rule.**
  - `AudiencePicker` takes a required `purpose` of `lesson` or `assignment`.
  - `lesson`, from quick create and New lesson, asks `state=lessons` and keeps every returned card.
  - `assignment`, from the two homework pages, keeps today's `state=active` query and its `active || provisional` filter.
  - The query key adds the purpose, so the two lists never share a cache entry.
  - An `invited` row carries the hint `newLesson.noAccountYet`: "No account yet: only you see the lesson" / «Аккаунта ещё нет: урок видите только вы» (Q1). It sits where the `provisional` hint sits, with no new element.
- **D3. The card offers "Schedule a lesson" for an `invited` card.**
  - The card's `schedulable` splits in two:
    - `lessonAudience`: `invited`, `provisional` or `active`, which governs "Schedule a lesson";
    - `assignmentAudience`: `provisional` or `active`, which governs `IssueAssignmentButton` as today.
  - The action keeps its place in the header and its opener (`ScheduleLessonAction.tsx:26-34`).
  - On an `invited` card, Overview's next-lessons block gains one muted line under its heading: "The student has no account yet. Only you see these lessons; they open to the student once their email is confirmed." / «У ученика ещё нет аккаунта. Эти уроки видите только вы; ученик увидит их после подтверждения email.» (Q2). It renders only while the card is `invited`, so the line says only what is true now; F2a's gate decides what the student sees.
- **D4. "No lesson" covers `invited` cards** (F2 Q4, carried here).
  - The SQL predicate's state set becomes `('invited', 'provisional', 'active')`. An `invited` card joins no group, so the group subquery adds nothing for it.
  - The fake transport mirrors the change (`frontend/src/lib/api/fakeTransport.ts:1879-1883`).
  - The row's lesson cell is drawn for `invited` too (`StudentsPage.tsx:325-327`), with its existing "No lesson" text when there is none.
  - `api.md:118` drops "an empty page with `state=invited`".
  - The tab counts are unchanged, since they ignore the filters (`api.md:118`).
- **D5. The duplicate card a join request leaves** (F2's minor limitation).
  - F3 adds no interface for it (Q3 A). The limitation goes into the known-limitations file under `FIN`, as accepted or carried by the owner's answer, naming F4's ledger hand-over as the first change that could join the two cards.
- **D6. No reference study is required, and F1b is cited.**
  - F3 adds no page, dialog or sheet and changes no layout. It adds a hint to an existing picker row, offers an existing header action in one more state, adds one muted line to an existing block, and draws an existing cell in one more state.
  - F1b's screen 9 (`knowledge/research/ui-reference-finance-2026-12-01.md`, "A card without an account in scheduling") supports scheduling for a record that has no login and gets no email. Two products are read first-party there (TutorCruncher, Fresha), and the study says so. The calendar mark rests on OVC's own design (F2 D1), which F3 does not change.
- **D7. Focus.** No new focus move. Choosing an `invited` row follows the picker's existing rule: collapse, then focus Change. After a successful creation from the card, focus follows the existing `onScheduled` path. `fin.md` criterion 6 asks for Playwright `toBeFocused` tests of the dialog's focus moves with an `invited` card (criterion 6 below).

## Tier and security trigger

- **Tier:** standard.
- **Security trigger: not met.** The list route's new `state` value filters only the calling tutor's own cards. It returns no field and no row that the route without `state` does not already return to that tutor (D1), and it changes no authorization check: the creation rule is F2's and stays server-side. No student-facing schema, frame, email or address changes, and nothing new is rendered from untrusted input. The names in the picker are the tutor's own card names, already listed on the Students page. The threat model is not touched. The recheck before readiness repeats this against the final diff.
- **Review:** one fresh standard reviewer over the complete diff, and the frontend reviewer's rendered-screen review.
- **Change checks** (development guide table): `backend-checks` (the list route, domain, query and tests), `frontend-checks`, `e2e` and `docs-checks` (`api.md`, `pages.md`, `states.md`), run in CI as one `change` dispatch.

## Acceptance criteria

1. `GET /api/v1/students?state=lessons` lists a tutor's `invited`, `provisional` and `active` cards, and no `reclaim_pending`, `ended` or discarded card nor another tutor's card. Proved by a new integration test in `backend/internal/api/students_summary_test.go`, with one card of each state for two tutors.
2. A unit test in `backend/internal/domain` asserts that `CardFilterLessons.States()` equals the state set the creation rule accepts, so the two cannot drift.
3. With `no_lesson=1`, `state=invited` lists an `invited` card with no lesson, and omits one that holds a scheduled lesson. Proved by a test beside `students_summary_test.go:245`. The existing `active` cases keep passing.
4. In quick create, searching for an `invited` card's name shows its row with the text "No account yet: only you see the lesson". Choosing it collapses the picker and focuses Change (`toBeFocused`), and submitting creates the lesson, which the week view then shows under the card's name. Proved by a new Playwright test in `frontend/e2e/schedule.spec.ts`.
5. On the New lesson page, the same row is offered, and `reclaim_pending` and `ended` cards are not. Proved by a Playwright test.
6. On an `invited` card, "Schedule a lesson" is shown for a confirmed tutor. It opens `/schedule/new` with the card preselected and collapsed, focus follows the existing page rule (`toBeFocused`), and after saving, Overview lists the lesson under the line "The student has no account yet…". Proved by a Playwright test in `frontend/e2e/students.spec.ts`.
7. The homework pickers on the New task and Issue assignment pages still offer no `invited` card. Proved by a Playwright test, or by extending an existing issuing test with an `invited` card that it asserts absent.
8. On the Students page, the Invited tab with "No lesson" pressed lists an `invited` card without a lesson and shows its lesson cell "No lesson". Proved by a Playwright test beside `students.spec.ts:1551`.
9. `grep -n "active. or .provisional. card of a confirmed tutor" knowledge/design/web/pages.md` prints nothing. `api.md`'s students row names `state=lessons`, and no longer says "an empty page with `state=invited`".
10. The CI `change` run of the jobs above passes on the branch's one commit, and the readiness report has a Rendered-screen review section covering the screens below.

## Rendered-screen review

On the local stack through `tools/dev-env.sh`, with synthetic accounts, in the built-in browser. Russian, with English for overflow, light and dark, at 1280, 800 and 360 px. The screens:

- quick create with an `invited`, a `provisional` and an `active` row (hint wrapping at 360 px);
- the New lesson page at 360 px;
- an `invited` card with and without lessons (the muted line, and the header action beside "Card actions" at 360 px);
- the Students page's Invited tab with "No lesson" pressed.

The design review skill is `ui-design-review:ui-review`, run locally only.

## Previews

The previews are local, ignored by Git and not kept in the repository; the owner reviewed them before approving this plan.

Static previews in gitignored `backend/tmp/mockup/fin-f3/`, with synthetic data, both themes, desktop 1280 and 360 px, in the palette the owner chose for R17 ([interface rework plan](ui-rework.md#7-changes-in-order)):

- `picker.html`: quick create with the three row hints;
- `card.html`: an `invited` card before and after scheduling;
- `students.html`: the Invited tab with "No lesson".

## Files

- **Backend:**
  - `backend/internal/domain/tutoring.go` (`CardFilterLessons` and the shared state set);
  - `backend/internal/services/schedule/creation.go` (the creation rule uses the shared set);
  - `backend/internal/api/tutoring_routes.go` (the enum);
  - `backend/queries/relationships.sql` and its generated output;
  - the tests named above.
- **Frontend:**
  - `frontend/src/features/schedule/AudiencePicker.tsx`, `QuickCreateLesson.tsx` and `NewLessonPage.tsx`;
  - the homework pages' `purpose` prop;
  - `newLessonTexts.en.ts` and its Russian file;
  - `frontend/src/features/students/StudentCardPage.tsx` and its texts;
  - `StudentsPage.tsx`;
  - `frontend/src/lib/api/fakeTransport.ts`;
  - the regenerated API client;
  - the Playwright and component tests named above.
- **Specifications:**
  - `knowledge/specs/api.md` (the students row);
  - `knowledge/design/web/pages.md` (`:142`, `:225`, `:265`, `:267`);
  - `knowledge/design/web/states.md` (the new hint and line).
- **Known limitations:** `knowledge/reviews/slice-10-known-limitations.md`, the D5 row under `FIN`.

## Order of work

1. Backend: the shared state set, `CardFilterLessons`, the route enum, the `no_lesson` predicate, and their tests.
2. Regenerate the API client, then the picker's `purpose` and callers, the card, and the Students page.
3. Texts in English and Russian, the specifications, and the known-limitations row.
4. Playwright and component tests, the rendered-screen review, and the CI `change` run.

## Risks

- **The tutor forgets that the student sees nothing yet.** The picker hint and the card's line say so. The calendar's neutral colour (F2) is the third cue.
- **Picker regressions on the homework pages.** The `purpose` prop is required, so every caller states its rule, and criterion 7 guards the homework list.
- **Test budget.** Four new Playwright tests reuse the existing quick-create and students fixtures. If the CI budget is threatened, they merge into existing journeys rather than drop coverage.

## Owner decisions

- **Q1:** A, decided by the owner on 2026-12-01: the picker's hint for an `invited` card is «Аккаунта ещё нет: урок видите только вы» / "No account yet: only you see the lesson".
- **Q2:** A, decided by the owner on 2026-12-01: an `invited` card's next lessons carry the line «У ученика ещё нет аккаунта. Эти уроки видите только вы; ученик увидит их после подтверждения email.»
- **Q3:** A, decided by the owner on 2026-12-01: F3 adds no interface for the duplicate card a join request leaves; the known-limitations row names F4's ledger hand-over.

## Owner questions

- **Q1. The picker's hint for an `invited` card.**
  - **A (recommended):** «Аккаунта ещё нет: урок видите только вы» / "No account yet: only you see the lesson".
  - B: «Приглашение не принято» / "Invitation not accepted", matching the badge's state wording and leaving the consequence to the card.
- **Q2. The line on an `invited` card's next lessons.**
  - **A (recommended):** «У ученика ещё нет аккаунта. Эти уроки видите только вы; ученик увидит их после подтверждения email.»
  - B: no line, relying on the badge and the calendar colour.
- **Q3. The duplicate card a join request can leave** (an `invited` card carrying the email of a student who is already `active` with the tutor on another card, F2's limitation).
  - **A (recommended):** no interface in F3. The known-limitations row names F4's ledger hand-over as the first change that could join the cards.
  - B: F3 shows, on such an `invited` card, a muted line naming the other card with a link to it. The email belongs to the tutor's own cards, so nothing leaks, but it adds a lookup per card page and its own rendered review.
