# Task plan: B5a, the shared and own bank pages and the own-bank task editor (`feat/bank-pages`)

Status: revision 2 of 2026-12-07 (revision 1 approved by the owner on 2026-12-07 with Q1 A, Q2 A and Q3 A; revision 2 records his answers Q4 A and Q5 A of the same day), written against `main` at `fd668af4` ("Add the shared task bank's reads, search over both banks with its bounds, Check, Solution and shared task downloads"), the merge of B3b. Every statement this change adds to `docs/` stays pending owner review.

- **Plan row:** B5a of the [task bank stage plan](task-bank.md#7-changes-in-order), revision 5. The row reads: "The shared and own bank pages, cards, Check and Solution, the own-bank task editor, with a rendered-screen review". Its trigger is "met (uploads and downloads: pages carrying signed addresses); rendering of untrusted text (T-14)", and it depends on B3b, BR1 and BR3, all merged. Its acceptance criterion is criterion 9 of section 8, and the stage plan's B3a changelog entry moves the Library's task rows (`GET /library` items of kind `task`) into B5a.
- **Not in B5a** (B5b's row): the header link "Подборка, {n}", «В мой банк», «В подборку», the basket page, the variant dialog, "Save to bank" and the Issue page's warning. B5a renders the task's collect row with Edit only (own bank) or nothing (shared bank), so B5b adds its buttons into the row that variant A below fixes, without moving anything.

## Sources

- **Stage plan** `knowledge/plans/task-bank.md`, revision 5: D1, D2, D3, D7 and D8; the B5a row; criterion 9; the B3a changelog entry.
- **B2's design** in `knowledge/design/web/pages.md`: "Task bank", "A task on the bank page" and "Own-bank task editor"; `navigation.md`, the `/bank` and `/bank/tasks/…` rows; and the filter layout the owner chose on 2026-12-07, which "Task bank" holds (the search field and «Показать» on a fixed first row, the selects on a wrapping second row).
- **B2's specifications:** `knowledge/specs/homework.md` "Task bank" ("The shared bank", "The own bank", "Taxonomy"); `knowledge/specs/api.md` "Task bank" (the refusal order, `BankTask`, the search, Check, Solution, nodes and own-task rows).
- **Reference studies:** [the task bank page study](../research/ui-reference-task-bank-page-2026-12-04.md) (BR1) and [the own-bank task editor study](../research/ui-reference-bank-task-editor-2026-12-04.md) (BR3).
- **Tokens:** `knowledge/design/web/tokens.md`, and the select rule of 2026-12-07: every select has `appearance: none` and its own chevron 12 px from the end edge.

## The owner's chosen variants

Before this plan, the owner compared static previews of the open layouts, three variants per screen with their pros and cons, and chose on 2026-12-07 (pending owner review):

| Screen | Chosen | What it fixes | Change in B5a or B5b |
|---|---|---|---|
| A task on the bank page | **A** | Check («Проверить») under each automatically scored block with its result beside it; one action row at the task's end with «Решение» at its start and the collect actions («В мой банк», «В подборку», or on My bank Edit and «В подборку») at its end; the Solution panel follows the row | B5a (the row, Check, Solution, Edit); B5b fills the end group |
| Own-bank task editor | **A** | "Place in the bank" directly under the title as a two-column fieldset: subject, section and topic (required) in the first column, exam, part and line (optional) in the second; the 10-block limit as the count "{n} из 10" in the "Add block" bar's heading, always shown, with the buttons unavailable through `aria-disabled` and the hint "В задании банка не больше 10 блоков." at 10 | B5a |
| Basket page | **A** | Entries as the builder's blocks: heading, metadata line, two lines of the prompt, Move up, Move down, the handle and the menu | B5b |
| Variant dialog | **A** | The three modes as a segmented radio group at the top; each line row: line and topic, then "{n} доступно", then the stepper at the row's end, its error under the stepper; "по 1 из каждой линии" per part | B5b |

Each choice stays within B2's design, except two details this plan records in `pages.md` (step 1 of the order of work): the editor's always-visible count "{n} из 10", and, for B5b, the per-part shortcut. The previews stay in the session's scratch folder and are not committed.

## Problem

After B3b the API serves both banks' search, the shared bank's Check and Solution, the taxonomy and the own-bank task routes, but no screen reaches them. A tutor cannot browse the shared bank or write an own-bank task, and own-bank tasks do not show in the Library.

## Outcome

One commit adds, through the production frontend build against the real API:

- **The bank page** `/bank?bank=shared|own` with its header, the bank switch, the two-row filters applied through «Показать», the active-filter path with "Reset filters", the result count, the tasks as ruled sections, "Show more", refusals, the empty states and the not-found replacement.
- **A task** with its heading and metadata, the prompt through the restricted Markdown renderer with its pictures, Check per automatically scored block of a shared task, the Solution disclosure, and Edit on My bank, laid out as variant A.
- **The own-bank task editor** `/bank/tasks/new` and `/bank/tasks/{id}` with "Place in the bank", the builder's block list capped at 10 blocks, explicit Save and Cancel, the error summary, the conflict notice, the source line of a copy and Preview, laid out as variant A.
- **The entry:** the Homework tab list gains the bank (owner question Q2). The Library's task rows move to change B5c (owner question Q4).

## Verification tier and security trigger

- **Tier: standard.** New pages and frontend logic, outside the light scope.
- **The security trigger is met** (`AGENTS.md`, Development verification):
  - **uploads and downloads,** a pre-release family: the pages render task pictures by `bank_task` and `shared_task` signed addresses, refresh them before they expire and must not log or place them anywhere else. So a separate **security-profile reviewer** runs over the complete diff beside the standard reviewer;
  - **rendering of untrusted text (T-14):** imported prompts, options, explanations and solutions render only through the restricted Markdown renderer, never as HTML; the standard reviewer checks it;
  - **answer-key visibility:** Solution and Check carry keys only on request; the page must hold no key before the request and keep fetched keys only in memory for the visit, never in browser storage or the address. This is checked by both reviewers;
  - **the end-to-end test control surface,** only under Q1 B below.
- **Plan review:** until the pre-release period ends, a task plan needs only the owner's approval.

## Scope

**In B5a:**

- **Routes** in `frontend/src/routes/router.tsx`: `/bank` (`fluid`), `/bank/tasks/new` and `/bank/tasks/:taskId` (`wide`), each a lazily loaded chunk of `frontend/src/features/bank/`, offered only to a confirmed tutor; an unconfirmed tutor sees the "Confirm your email" prompt, a student Not found.
- **Bank page:** as "Task bank" in `pages.md`, without the basket link, which B5b adds.
- **Filters:** cascading selects from `GET /bank/nodes` (a parent resets its children, retired nodes not offered); part and line from `GET /bank/exam-structures` once an exam is chosen; the block type; the search field cut at 200 code points; «Показать» as the one `accent` action while the shown list does not match the filters, quiet once it does; Enter submits; a query that normalises to nothing shows "Enter a word to search for." and sends nothing. No filter or query enters the address or history state (T-18).
- **Paging:** "Show more" with the API's cursor, focus to the first new task's heading.
- **Task:** as "A task on the bank page" and variant A. Check sends `option_ids` for choice blocks and `text` for short text and number, shows "Верно" or "Неверно" with the state dot in a polite live region beside the button, keeps focus on the button, and shows `429` with its wait under it. Solution is a disclosure (`aria-expanded`) that fetches once, shows the busy state, keeps the content for the visit and keeps focus on the button. Neither stores anything in the browser.
- **Pictures:** display addresses from the search and task answers, refreshed as the builder refreshes them (30 seconds before the earliest expires and once when a picture fails), generated names `image-<n>.<ext>` as alternative text when the task gives none.
- **Own-bank editor:** as "Own-bank task editor" and variant A; it reuses the builder's `BlockCard`, `AddBlockChoices` and block operations with the limit passed in (100 for templates, 10 for tasks), so the builder keeps its behaviour; it saves only on Save with `Idempotency-Key` on create and `version` and `save_id` on update.
- **Texts:** a `bank` feature section in Russian and English.
- **Specification lines** in `knowledge/design/web/pages.md`: the variant A layout of the task and the editor, the always-visible "{n} из 10", the task's position number and metadata (Q5), the Homework tab (Q2), Preview saving first and the bank's conflict text, each pending owner review; `navigation.md`'s Homework tab list under Q2; `knowledge/architecture/detailed.md`'s `features/bank` row.

**Not in B5a:** the Library's task rows, `GET /library` items of kind `task` and "Back to the library" (change B5c, Q4); everything B5b's row names; the builder bank sheet (B6); the phone design (deferred to the phone stage; the pages stay usable in one column).

## Acceptance criteria

Each is checkable by a named test or command.

1. **Shared bank journey** (`frontend/e2e/bank.spec.ts`, «общий банк»): a confirmed tutor opens `/bank`, sets subject, exam and line, presses «Показать», and the list shows only matching tasks with "Найдено {n} заданий" in the polite region; the address holds no filter (`expect(page).toHaveURL(/\/bank(\?bank=shared)?$/)`).
2. **Check:** a wrong answer shows "Неверно" and a right one "Верно" beside the button; before any request the page's DOM holds no key text (the test reads `page.content()` for the seeded key and finds none).
3. **Solution:** the first open sends one `GET …/solution` and shows the keys and explanation; closing and reopening sends no second request.
4. **Refusals:** an unconfirmed tutor sees the confirmation prompt and no search is sent; a student gets Not found on `/bank`; a task taken down between list and Check shows "This task is no longer available." in its Russian text in its place.
5. **Own bank and editor:** on «Мой банк» "Новое задание" opens the editor; Save without a topic shows the error summary with "Выберите тему."; a complete Save replaces the address with `/bank/tasks/{id}`; the 10th block makes every "Add block" button and Duplicate `aria-disabled="true"` with "10 из 10" in the bar's heading; a stale version shows the conflict notice «Задание изменили в другом месте. Обновите его, чтобы продолжить.», which takes focus, with «Обновить» beside it, and keeps the unsaved blocks; after a successful «Обновить» the page heading takes focus.
6. **Library:** moved to change B5c with the Library's task rows (Q4).
7. **Focus** (each a `toBeFocused` test in `frontend/e2e/bank.spec.ts`, criterion 9 of the stage plan): «Показать» keeps focus after a search; "Reset filters" keeps focus; "Show more" moves focus to the first new task's heading; Check and Solution keep focus on their buttons; the not-found replacement takes focus; the editor's error summary takes focus; saving a new task moves focus to the page heading; saving an existing task keeps focus on Save; the builder's block focus rules hold in the editor (add, move, duplicate, delete).
8. **The builder is unchanged:** the existing `frontend/e2e/builder.spec.ts` and builder component tests pass with the limit made a parameter; a component test proves the add bar at 10 of 10 in the editor and at 100 in the builder.
9. **Selects:** every select of the bank page and editor has `appearance: none` and the chevron inset 12 px from the end edge, which `frontend/scripts/select-chevron.test.ts` (from `fix/select-chevron`, once merged) checks over the new files.
10. **No storage:** the frontend lint configuration already refuses Web Storage outside `src/lib/preferences`, so the bank feature cannot reach it, and the e2e journey ends with `localStorage` and `sessionStorage` holding no bank data (no seeded key, answer or filter).
11. **Static checks:** `typecheck`, `lint`, `format:check`, `build` and `check:bundle` pass in the `change` run; the bank chunk does not enter the entry chunk.
12. **Rendered-screen review:** the readiness report holds its table (below).

## Files

- **New:** `frontend/src/features/bank/` with `BankPage.tsx`, `BankFilters.tsx`, `BankTaskSection.tsx`, `TaskCheck.tsx`, `TaskSolution.tsx`, `OwnTaskEditor.tsx`, `PlaceFields.tsx`, `ConfirmBankPrompt.tsx`, `api.ts`, `search.ts` (the search, paging and refresh state), `taskView.ts` (both banks' tasks as one view), `refusals.ts`, `nodes.ts` (the cascade and reset rules) with `nodes.test.ts` (a unit test, since the cascade is intricate), `texts.ts`, `texts.ru.ts`, `texts.en.ts`; `frontend/e2e/bank.spec.ts` and `frontend/e2e/bank.ts` (seeding helpers, which write the synthetic import file into the test's temporary folder under Q1 A).
- **Changed:** `frontend/src/routes/router.tsx` and `frontend/src/app/sections.ts`; `frontend/src/features/builder/AddBlockChoices.tsx` with its test (an optional capacity: the count and the limit hint), `BlockCard.tsx` (the limit hint on Duplicate) and `display.ts` (its helpers read a bank task too); `frontend/src/features/assignment/StudentBlocks.tsx` (exports its picture and material parts); `frontend/src/features/homework/IssueAssignment.tsx` and its texts (`HomeworkTabs`, Q2); `frontend/src/lib/i18n/` (the `bank` section and page titles); `knowledge/design/web/pages.md` and `navigation.md`; `knowledge/architecture/detailed.md` (the frontend module map's `bank` feature); `knowledge/plans/task-bank.md` (the B5c row, Q4).
- **Not changed:** backend code, migrations and OpenAPI (B3a and B3b's routes suffice); `frontend/security-headers.ts`, which already sends `Referrer-Policy: no-referrer` on every page.

## Order of work

1. The specification lines of the chosen variants, Q2 and the Library rows in `pages.md` and `navigation.md`.
2. `api.ts` and `nodes.ts` with its unit test; the texts.
3. The bank page, filters and paging; then the task section, Check and Solution.
4. The builder's limit parameter, then the editor and "Place in the bank".
5. The Homework tab.
6. The e2e seed (Q1) and `bank.spec.ts` with the focus tests.
7. Writers only locally (`prettier --write` on TypeScript, `gofmt` not needed); the `change` run of every frontend job and the e2e shards, after the coordinator's slot.
8. The rendered-screen review, the standard and security-profile reviews, fixes, then readiness.

## Rendered-screen review

On the local stack through `tools/dev-env.sh` with synthetic accounts and synthetic tasks (imported under Q1 A with `ovc-admin bank import` and `publish`), in Russian, as a confirmed tutor, an unconfirmed tutor and a student, at 1280, 800 and 360 px, in the light and dark themes, never while a gate or an e2e run runs:

| Screen | States |
|---|---|
| Bank page, shared | filters empty; filters changed and not applied («Показать» accent); results; "Show more"; no results; search `429` and `503`; unconfirmed tutor |
| Bank page, own | empty own bank; tasks with Edit |
| A task | Check before, «Верно», «Неверно», `429`; Solution closed, loading, open; a manual block without a field; a task with a picture; not found |
| Editor | new; existing; a copy with its source line; error summary; 10 of 10; conflict; Preview |
| Builder | unchanged add bar at 100 |

Reviewed with `ui-design-review:ui-review` (or `design:design-critique` with `design:accessibility-review`), with no remote service; screenshots stay in the scratch folder.

## Risks

- **B5a waits for B4-a under Q1 A,** which is in its gate now. B5a can be written meanwhile, but its e2e and gate wait for B4-a's merge.
- **The builder's shared components** gain a limit parameter; a regression would hit the builder. Criterion 8 and the existing builder suite guard it.
- **Key exposure in the page:** a Solution response held in a query cache that persists, or a key in a test id or attribute. The cache stays in memory for the visit, and criterion 2 reads the DOM.
- **Expired picture addresses** on a long visit; the builder's refresh rule is reused, not reimplemented.
- **CI budget:** one new e2e spec; it shares seeded tasks across its tests inside one worker to stay within ADR-0026's budget.

## Owner questions

| # | Question | Options |
|---|---|---|
| Q1 | How does the e2e suite get shared tasks? | **A (recommended):** through B4-a's real `ovc-admin bank import` and `publish` with a synthetic file, using the harness's existing `administer` helper; B5a's gate then waits for B4-a's merge, and no test route is added. B: a new `/__test__/` route that inserts listed shared tasks; B5a does not wait, but it adds to the test control surface (a pre-release security family) and to `docs/development.md`. |
| Q2 | Where does a tutor enter the bank? | **A (recommended):** a fourth tab «Банк заданий» in the Homework tab list after «Библиотека», with the bank page's heading equal to its name, as the other tabs. B: a link «Банк заданий» in the Library's header only. |
| Q3 | Is the plan approved? | **A (recommended):** yes, with Q1 and Q2 as answered. B: changes needed first. |
| Q4 | The Library's task rows need a backend change (`GET /library` listing items of kind `task`), which revision 1's "Not changed: backend code" excludes. Where do they go? | **A (recommended, chosen 2026-12-07):** a separate change B5c after B5a, so B5a stays frontend-only. B: into B5a with its backend part. |
| Q5 | Which number does a task's heading "Задание {n}" carry, since the API gives no task number? | **A (recommended, chosen 2026-12-07):** the task's position in the shown list; the metadata line drops "№" and reads line · topic · collection (on My bank the task's title). B: a number added to the API. |

## Changelog

- **Revision 2, 2026-12-07, during implementation:** by the owner's answers Q4 A and Q5 A, the Library's task rows, criterion 6 and "Back to the library" move to change B5c, recorded as a row of the [task bank stage plan](task-bank.md#7-changes-in-order), and the task heading carries its list position with the metadata line of Q5; the stale wait for the filter-layout change is dropped, since "Task bank" holds that layout on `main`; criterion 5 names the bank editor's own conflict text, since the bank editor saves explicitly; criterion 10 rests on the existing Web Storage lint rule and the e2e journey instead of a component test; the file list names the modules as written.
- **Revision 1, 2026-12-07:** the first draft, with the owner's choice of variant A on all four previewed screens of 2026-12-07; approved the same day with Q1 A (shared tasks seeded through `ovc-admin`, so B5a's gate waits for B4-a's merge), Q2 A (the Homework tab «Банк заданий») and Q3 A.
