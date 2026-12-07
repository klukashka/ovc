# Task plan: B5b, the collect actions, the basket, the variant dialog, "Save to bank" and the Issue warning (`feat/bank-basket-ui`)

Status: revision 2 of 2026-12-07 (revision 1 approved by the owner on 2026-12-07 with Q1 A and Q2 A; revision 2, which states criteria 1, 3, 4, 5 and 6 as the tests check them, approved by the owner the same day), written against `main` at `ee6cf3c9` ("Take shared bank tasks down and restore them through ovc-admin, replacing every linked copy with a notice on a legal takedown"), after the merges of B3c-b, B5a and B4-b. Every statement this change adds to `docs/` or `knowledge/` stays pending owner review.

- **Plan row:** B5b of the [task bank stage plan](task-bank.md#7-changes-in-order). The row reads: "The card actions «В мой банк» and «В подборку», the basket, the variant dialog, "Save to bank", the Issue page's warning, with a rendered-screen review". Its trigger is "met (answer-key visibility; uploads and downloads: task pictures in the basket and variant dialog); rendering of untrusted text (T-14)". It depends on B3c-b, B5a, BR2, BR3 and BR4, all merged. Its acceptance criterion is criterion 9 of section 8.
- **Not in B5b:** the builder's bank sheet (B6), the Library's task rows (B5c) and the phone design (the phone stage).

## Sources

- **Stage plan** `knowledge/plans/task-bank.md`: the B5b row and criterion 9.
- **B2's design** in `knowledge/design/web/pages.md`: "Task bank" (the header link "Подборка, {n}"), "A task on the bank page" (the collect actions), "Save to bank", "Basket and variants" and the Issue page's bank notice.
- **B2's specifications:** `knowledge/specs/api.md` "Task bank" (the basket routes, `POST /bank/basket/build`, `POST /bank/shared/tasks/{id}/copy`, `save-to-bank`, `bank-warning`, `GET /bank/exam-structures`); `knowledge/specs/homework.md` "Task bank" (builds, limits, links and "The Issue warning").
- **Reference studies:** [the basket and variant study](../research/ui-reference-task-basket-2026-12-04.md) (BR2), [the own-bank task editor study](../research/ui-reference-bank-task-editor-2026-12-04.md) (BR3, "Save to bank") and the builder bank sheet study of BR4 (the Issue warning).
- **The B5a plan** [bank-b5a-pages.md](bank-b5a-pages.md): the owner's chosen variants for the basket page and the variant dialog.

## The owner's chosen variants

The owner chose on 2026-12-07 from static previews, three variants per screen (recorded in the B5a plan, pending owner review):

| Screen | Chosen | What it fixes |
|---|---|---|
| Basket page | **A** | Entries as the builder's blocks: heading, metadata line, two lines of the prompt, Move up, Move down, the handle and the menu |
| Variant dialog | **A** | The three modes as a segmented radio group at the top; each line row: line and topic, then "{n} доступно", then the stepper at the row's end, its error under the stepper; "по 1 из каждой линии" per part |

The per-part shortcut "по 1 из каждой линии" is not in B2's design; step 1 of the order of work records it in `pages.md`.

## Problem

After B3c-b the API keeps a basket, builds template variants from it, by draw or as a full exam variant, saves a builder block to the own bank and lists a template's copied blocks that still accept published answers. After B5a the bank pages show tasks, but no screen reaches these routes: a tutor cannot collect tasks, build a variant, save a block to the bank, or see the Issue warning.

## Outcome

One commit adds, through the production frontend build against the real API:

- **Collect actions** on a bank task: «В мой банк» (shared bank) and «В подборку» with its pressed state, filling the end group of B5a's action row; the bank header's link "Подборка, {n}".
- **The basket page** `/bank/basket` as "Basket and variants" and variant A: reorder by Move up, Move down and the handle, Remove in the entry's menu, "Clear the selection" with its confirmation, the dropped-entries notice and the empty state.
- **The variant dialog** with its three modes, variant A, and the build; the builder then opens the new template with the notice "Variant created from {n} tasks".
- **"Save to bank"** in the builder's block menu and its dialog.
- **The Issue warning** on the Issuing page, whose links open the builder at the affected block's heading.

## Verification tier and security trigger

- **Tier: standard.** New pages, dialogs and frontend logic, outside the light scope.
- **The security trigger is met** (`AGENTS.md`, Development verification):
  - **answer-key visibility,** a pre-release family: `GET /bank/basket` answers own tasks in the form `GET /bank/own/tasks/{id}` answers, with keys. The basket page and the dialog render only the heading, metadata and the prompt's first lines, never an option's correctness, accepted answers or a solution, and keep nothing in browser storage or the address. The warning route answers block identifiers only;
  - **uploads and downloads,** a pre-release family: basket entries arrive with `bank_task` and `shared_task` signed picture addresses; the collapsed entries render no pictures, so the addresses stay in memory only and are never logged or placed elsewhere;
  - **rendering of untrusted text (T-14):** prompts and titles (a "Save to bank" title prefilled from a block's prompt) render only through the restricted Markdown renderer or as plain text.
  
  So a separate **security-profile reviewer** runs over the complete diff beside the standard reviewer.
- **Plan review:** until the pre-release period ends, a task plan needs only the owner's approval.

## Scope

**In B5b:**

- **Route** `/bank/basket` (`wide`) in `frontend/src/routes/router.tsx`, a lazily loaded chunk of `frontend/src/features/bank/`, offered only to a confirmed tutor as B5a's routes are.
- **Basket state:** one TanStack Query entry for `GET /bank/basket`, shared by the header count, the collect buttons and the basket page; adds, removals, reorders and clears update it from the server's answer; a `409` on reorder refetches it and announces "This changed elsewhere".
- **Collect actions:** «В мой банк» sends `POST /bank/shared/tasks/{id}/copy` into the own bank's root and announces "Added to your bank: Task {number}" with "Open"; «В подборку» toggles with `aria-pressed`, unavailable through `aria-disabled` at 100 with its description; focus stays on the pressed button.
- **Basket page:** as "Basket and variants" and variant A; Move up and Move down keep focus on the pressed button; the handle reorders by pointer as the builder's handle does; Remove moves focus to the next entry's heading, else the previous one's, else the page heading; Clear asks first, opening on Cancel, and focuses the empty state's heading.
- **Variant dialog:** the three modes as a radio group; "From the selection" sends the basket's `entry_ids`; "Draw by line or topic" offers the subject and exam selects from `GET /bank/nodes`, then one row per exam line from `GET /bank/exam-structures` with "{n} доступно", grouped by part, each with a − / + stepper on a numeric field (0 to 10) and "по 1 из каждой линии" per part, or, without an exam, one row per topic of the subject (Q1); "Full exam variant" lists the structure read-only; the primary button "Create a variant of {n} tasks" with the running total; a total above 100 shows under it and in the error summary, which takes focus, and sends nothing; a `422` or `409` shows as an alert that takes focus; Cancel and Escape return focus to «Создать вариант».
- **After a build:** the builder opens the new template, its heading focused as on every route change, with the notice "Variant created from {n} tasks" passed in the route state; the basket is kept.
- **Save to bank:** "Save to bank" after Duplicate in the builder's block menu, for a confirmed tutor; the dialog flushes the builder's pending save, then shows the title prefilled from the block's prompt as plain text, B5a's `PlaceFields` prefilled with the last choice of the visit (kept in memory only), the sentence and its two buttons; success closes it, focuses the block's menu button and announces "Saved to your bank: {title}" with "Open"; a refusal shows under its field or as an alert that takes focus.
- **Issue warning:** the Issuing page (`/homework/issue`) reads `GET /bank/templates/{id}/bank-warning` for the chosen template and shows the `warning` notice above "Issue" with a link per block, which opens the builder with the block's identifier in the route state; the builder focuses that block's heading once it has loaded.
- **Texts:** the `bank` section grows; the builder and homework sections get their new keys, in Russian and English.
- **Specification lines** in `knowledge/design/web/pages.md`: variant A of the basket and dialog, the per-part shortcut and Q1's answer, pending owner review; `knowledge/architecture/detailed.md` if the module map's bank row changes.

**Not in B5b:** backend code, migrations and OpenAPI (B3c-a and B3c-b's routes suffice); the builder's bank sheet (B6); phones.

## Acceptance criteria

Each is checkable by a named test in `frontend/e2e/bank-basket.spec.ts` unless named otherwise.

1. **Collect:** on the shared bank «В подборку» shows "В подборке" with `aria-pressed="true"` and the header link reads "Подборка, 1"; a second press restores it and the count; «В мой банк» announces "Добавлено в ваш банк: Задание {n}." with «Открыть», which links the new own task's editor.
2. **Limit:** with 100 entries an unpressed «В подборку» has `aria-disabled="true"` and the description "В подборке не больше 100 заданий.", and pressing it sends nothing.
3. **Basket:** three collected tasks show in order; Move down on the first makes it second and Move up moves it back; Remove of the middle entry leaves two; Clear with its confirmation shows "Подборка пуста".
4. **Dropped:** a task unpublished with `ovc-admin bank unpublish` after it was collected is missing from the basket, and the notice "1 задание удалено, потому что оно больше недоступно" shows in a polite live region.
5. **Builds:** "From the selection" opens the builder at the new template "Вариант от {date}" with the selection's tasks as blocks and the notice "Вариант создан из {n} заданий"; a draw of one line creates that many blocks; a draw asking more than a line's "{n} доступно" shows the error under the row and in the error summary, which takes focus, and sends no build request; "по 1 из каждой линии" sets each line of the part to 1. A total above 100 and the server's refusals cannot be reached with the seeded bank (at most 10 per row and 3 lines), so the unit test of criterion 10 covers the 100 limit, and the server's `422` paths are covered by B3c-b's backend tests.
6. **Save to bank:** from the builder's block menu the dialog opens on its title prefilled from the prompt, a save without a place focuses the subject field, and a complete save announces "Сохранено в ваш банк: {title}." and returns focus to the block's menu button.
7. **Issue warning:** a template built from a shared task with an automatically scored block shows the warning on the Issuing page with "Блок 1"; the link opens the builder and focuses that block's heading; a template without copies shows no warning.
8. **No keys, no storage:** the basket page's DOM holds none of the seeded keys of a collected own task (`page.content()` read for the key text); the journeys end with `localStorage` and `sessionStorage` holding no bank data.
9. **Focus** (each a `toBeFocused` test, criterion 9 of the stage plan): the collect buttons keep focus; Move up and Move down keep focus; Remove moves focus to the next heading, then the previous one, then the page heading; Clear's dialog opens on Cancel and clearing focuses the empty heading; the variant dialog opens on its first mode, its error summary and alerts take focus, Cancel and Escape return to «Создать вариант»; after a build the builder's heading is focused; "Save to bank" opens on its title, success and Cancel return to the block's menu button, a refusal alert takes focus; the warning's link focuses the block heading.
10. **Unit test** `frontend/src/features/bank/variant.test.ts` for the draw arithmetic: the running total, the per-part shortcut, the 0 to 10 bounds and the 100 limit.
11. **The builder and B5a are unchanged:** `frontend/e2e/builder.spec.ts` and `frontend/e2e/bank.spec.ts` pass.
12. **Static checks:** `typecheck`, `lint`, `format:check`, `build` and `check:bundle` pass in the `change` run; the bank chunk does not enter the entry chunk.
13. **Rendered-screen review:** the readiness report holds its table (below).

## Files

- **New:** `frontend/src/features/bank/BasketPage.tsx`, `VariantDialog.tsx`, `variant.ts` with `variant.test.ts`, `basket.ts` (the query and its mutations), `CollectActions.tsx`, `SaveToBankDialog.tsx`; `frontend/src/features/homework/BankWarning.tsx`; `frontend/e2e/bank-basket.spec.ts`.
- **Changed:** `frontend/src/routes/router.tsx`; `frontend/src/features/bank/BankPage.tsx` (the header link), `BankTaskSection.tsx` (the end group), `api.ts` and the texts; `frontend/src/lib/i18n/ru.ts` and `en.ts` (the page title); `frontend/src/features/builder/BlockCard.tsx` (the menu item), `BuilderPage.tsx` (the notice and the block focus from the route state) and the texts; `frontend/src/features/homework/IssueAssignmentPage.tsx` and its texts; `frontend/e2e/bank.ts` (seeding helpers); `knowledge/design/web/pages.md`.

## Order of work

1. The specification lines in `pages.md`.
2. `api.ts`, `basket.ts`, `variant.ts` with its unit test; the texts.
3. The collect actions and the header link; the basket page.
4. The variant dialog and the builder's notice.
5. "Save to bank"; the Issue warning and the builder's block focus.
6. `bank-basket.spec.ts` with the focus tests.
7. Writers only locally (`prettier --write` on TypeScript); the `change` run of the frontend jobs and the e2e shards, after the coordinator's slot.
8. The rendered-screen review, the standard and security-profile reviews, fixes, then readiness.

## Rendered-screen review

On the local stack through `tools/dev-env.sh` with synthetic accounts and tasks imported with `ovc-admin bank import` and `publish`, in Russian, as a confirmed tutor, at 1280, 800 and 360 px, in the light and dark themes, never while a gate or an e2e run runs:

| Screen | States |
|---|---|
| Bank page | collect buttons unpressed, pressed, at 100; header count; «В мой банк» notice |
| Basket page | empty; three entries with a picture task; dropped notice; Clear confirmation |
| Variant dialog | each mode; draw rows with availability; a row error; total above 100 with the error summary; a server alert |
| Builder | block menu with "Save to bank"; its dialog, refusal and notice; the "Variant created" notice |
| Issuing page | with and without the warning |

Reviewed with `ui-design-review:ui-review` (or `design:design-critique` with `design:accessibility-review`), with no remote service; screenshots stay in the scratch folder.

## Risks

- **Keys in the basket's answer:** own tasks arrive with keys. Only heading, metadata and the prompt's first lines render; criterion 8 reads the DOM.
- **The builder's shared code** gains a menu item and route-state handling; `builder.spec.ts` guards it.
- **Stale basket:** another device can change it; the server's `409` on reorder and build refetches and announces it.
- **CI budget:** one new e2e spec, sharing its seeded tasks inside one worker; the 100-entry case seeds through the API, not through clicks.

## Owner questions

| # | Question | Options |
|---|---|---|
| Q1 | The draw mode without an exam lists one row per topic, but `GET /bank/exam-structures` counts available tasks only for an exam. How do topic rows look? | **A (recommended):** they show no "{n} доступно"; a draw asking more than the topic holds gets the server's refusal under the row. B: the draw mode requires an exam, and topic rows are dropped from B5b. |
| Q2 | Is the plan approved? | **A (recommended):** yes, with Q1 as answered. B: changes needed first. |

## Changelog

- **Revision 1, 2026-12-07:** first version, approved by the owner the same day with Q1 A (topic rows without "{n} доступно") and Q2 A.
- **Review fixes, 2026-12-07:** the alerts that take focus in the variant dialog and the "Save to bank" dialog answer only server refusals (`409`, `422`, `429`, `507`) that the seeded bank cannot reach; they reuse the shared `FormAlert`, whose focus the existing form tests prove, so they get no end-to-end test in B5b.
- **Revision 2, 2026-12-07, during implementation:** criteria 1, 3, 4, 5 and 6 state what the end-to-end tests check: «Открыть» links the copy instead of a visit to «Мой банк»; Move up replaces a reload; `unpublish` replaces `takedown`, which B4-b's own tests cover; the 100-task total and the server's `422` paths move to the unit test and B3c-b's backend tests, because the seeded bank cannot reach them; a save's place error replaces a visit to «Мой банк».
- **Change-run fixes, 2026-12-08:** the entry's drop target attaches its `dragover` and `drop` listeners through a ref, as the builder's block card does, because jsx-a11y refuses handlers on a non-interactive section; the basket actions get explicit return types; the 100-entry test presses Enter on the unavailable button, as a keyboard user does, since Playwright never clicks an `aria-disabled` element. `docs/threat-model.md` T-50 records B5b's implementation, by the owner's answer of 2026-12-07 (pending owner review).
- **Re-review fixes, 2026-12-08:** an add, remove or clear while the basket has not loaded refetches it, so «В подборку» shows the result; the Issue page's warning failure notice hands focus to the page heading when it goes away; the builder clears its arrival state through the shared after-effects navigation, keeping the address's query and fragment. The drop-listener precedent is accepted by the owner (known-limitations file).
- **Rendered-review fix, 2026-12-08:** below 768 px the variant dialog fills the screen and scrolls as a whole, instead of squeezing the rows into an inner scroll area under the fixed desktop height.
