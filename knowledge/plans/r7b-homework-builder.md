# Task plan: R7b, the homework builder (`feat/redesign-homework-builder`)

Status: revision 5, 2026-11-29, approved by the owner on 2026-11-29 («Одобрить редакцию 5 (рекомендую)») with Q1 to Q5 = A (pending owner review of the amended documents). Branch `feat/redesign-homework-builder`, cut from `main` at `76c133b`. Planned read-only at `main` `af18670`. The owner answered Q1 to Q6 with A on 2026-11-29. Q6 A ran one more scoped standard reviewer on revision 4. It found 3 major and 7 minor findings, no blocker, all plan-text fixes with no change of design. Revision 5 resolves them in the section "Scoped re-review of revision 4 and its resolution" at the end, which overrides earlier sentences. By the owner's instruction, a major finding goes back to the coordinator before any code.

- Revision 1 had a standard planning review (failed: 11 major, 5 minor) and a security-profile one (approve after fixes: 1 major, 7 minor).
- Revision 2's scoped re-review found 3 major and 8 minor.
- Revision 3's scoped re-review (standard and security profile, the last reviewer the agent runs on its own) found 3 major and 8 minor, no blocker and no security finding.
- Revision 4 resolves them (tables at the end).
- Whether one more reviewer runs goes to the owner (Q6).
- No code is written before approval. After approval this plan is committed as `knowledge/plans/r7b-homework-builder.md` in the change.

## Sources

- **Umbrella plan** `knowledge/plans/redesign.md` (revision 3):
  - section 3, items 1, 6, 10, 15 and 16;
  - section 7, "R7a / R7b" and its contracts row "R7 homework";
  - section 8, item 7.
- **`knowledge/plans/ui-rework.md`** section 7, row R7b: trigger "met: attachments, rendering, answer visibility"; depends on R7a, merged at `3e5ed37`.
- **Reference study** `knowledge/research/ui-reference-homework-2026-11-27.md`, checked 2026-11-27, row RS-homework. Its open builder points are answered by D1 to D12 or put to the owner as Q1 to Q5.
- **Benchmark audit** `knowledge/research/ui-benchmark-audit-2026-11-27.md` row 9:
  - the title as the heading;
  - validation when the tutor tries to issue;
  - a grouped block menu with an icon and a hint per type.
- **Mockup** `knowledge/design/web/prototype/redesign/builder.html`:
  - the header (breadcrumb, «Сохранено», the title as heading with a line under it, «Предпросмотр», «Выдать»);
  - a left «Блоки · n» column;
  - the editor;
  - a right «Добавить блок» panel grouped «Материалы» / «Проверяются автоматически» / «Проверяете вы» with a hint per type. It draws two unspecified types and leaves out `short_number` and `file`.
- **Specifications:**
  - `knowledge/design/web/pages.md`: Builder, Issuing page (its focus and the "Open in the builder" link), Library (delete-confirmation pattern), Shared behavior;
  - `states.md`: Library and builder;
  - `tokens.md`: empty states, shared interface rules;
  - `knowledge/specs/homework.md`: Templates, Validation (`problems` as `{block_id, code}`), Assignment blocks, Answer visibility, the answer-key contract test;
  - `knowledge/design/web/pilot-scenarios.md`;
  - `docs/threat-model.md`: "Assignment builder interface".
- **Code:**
  - `frontend/src/features/builder/`:
    - `BuilderPage.tsx`: `openIssue` at :546–577 flushes and opens the Issue page only when `clean && saved.ready`; the Issue button shows only while ready (:562); Delete at :503–510; the Add block fallback at :438 and :509; `BuilderContent` loading and error states inside `<Page>` at :688–735;
    - `BlockCard.tsx`: problems under fields through `useProblemText`; Duplicate unavailable at 100 blocks (:800); Delete (:803);
    - `autosave.ts`: `flush()` resolves `false` on `conflict` and `failed`;
    - `PreviewDialog.tsx`, `MaterialPicker.tsx`.
  - `components/ui/Page.tsx`: the h1 from `headingText`; `document.title` from it.
  - `components/ui/ActionMenu.tsx`: `hint`, primary trigger and `fit` since R7a; `unavailable` applies to the whole menu.
  - `components/frame/RouteFocus.tsx`: focuses `main h1`.
  - `frontend/playwright.config.ts`: desktop projects at 1280 × 720.
  - E2E:
    - `builder.spec.ts`: 41 tests, its `addBlock` helper at :231, "deleting the only block…" at :675–684 asserting "Add at least one block";
    - `homework.spec.ts:669–693`: the Issue button disappears when the flushed template is not ready;
    - `desktop-layout.spec.ts:788–801`: builder ready probe `textbox` "Title"; markup sweep.

## Problem

Audit row 9 found three problems:

- **The heading is generic.** The page heading reads "Assignment builder" while the task's name sits in a field.
- **The draft warns too early.** A fresh draft warns before the tutor has done anything ("Add at least one block").
- **The block menu is a flat list.** "Add block" lists eight plain words with no grouping or hints.

The approved mockup draws three columns: navigation, the editor, and a grouped add-block panel. Umbrella item 16 puts destructive actions into confirmed menus, but a block's Delete is a visible button that deletes at once.

## Outcome

- **Title as heading (Q1).** The page `h1` shows the template's title as text and follows the title field as the tutor types. The labelled title field stays in the header.
  - While the template loads or fails, the `h1` reads «Конструктор задания», as today.
  - A blank title shows «Без названия».
  - A muted line under the `h1` shows the folder path.
  - The browser tab keeps the fixed title «Конструктор задания · OVC», so the tutor's title never enters the tab or the history.
- **Problems after an Issue attempt (Q2).** For a confirmed tutor, «Выдать задание» is always shown and is the primary action.
  - **Before the first attempt** in a visit, the readiness line reads «Черновик — ещё не готово к выдаче» and no problem message shows.
  - **On an attempt**, the pending save is flushed first, then:
    - if the flush is clean and the saved template is ready, the Issue page opens, as today;
    - if the flush is clean and the template is not ready, the problems are revealed: each under its field, plus the count in the readiness line. Focus moves to the first problem's target (D3): the add-block control for `no_blocks`, otherwise the heading of the first block with a problem. Nothing navigates and nothing is sent to `/issues`;
    - if the flush is not clean, nothing is revealed and nothing opens. The existing notice keeps its own focus rule: "Not saved" with Retry, "This changed elsewhere", or a refusal alert. A blank title, which sends no save, focuses the title field with its "Enter a title".
  - **After an attempt**, revealed problems stay revealed for the visit.
  - **An unconfirmed tutor**, who has no Issue button, always sees the problems, as today.
  - **Arriving from an "Open in the builder" notice or alert** (the Issuing page's not-ready notice, its `not_editable` refusal alert, and New task's not-ready notice and problem alert; not New task's "saved" line) opens the builder with problems already revealed. The flag is the boolean `revealProblems` in that link's React Router history state, never in the address. It does not touch the form route's return entry or presets, so Back to the Issuing page keeps its preset and its return. On arrival, focus stays on the `h1`, as on every route change. Reload keeps the history state and so the reveal.
- **Grouped add-block choice with hints (Q3):**
  - «Материалы»: instruction, material;
  - «Проверяются автоматически»: single choice, multiple choice, short text, number;
  - «Проверяете вы»: long text, file.

  Each type has a one-line hint. The panel also shows each type's existing icon, `aria-hidden`. The menu shows hints but no icon, since `ActionMenu` items have no icon slot. Exactly the eight specified types appear (D6). At 100 blocks the panel's buttons are unavailable (`aria-disabled`, no `disabled` attribute), as the menu is today.
- **Three columns only when they fit (Q3).** When the builder's own content box is at least 1048 px wide (200 + 560 + 240 + 2 × 24 gaps; measured with a `ResizeObserver`, which decides which layout renders, D4), the layout is:
  - a 200 px block navigation column on the left;
  - the editor, at least 560 px;
  - a 240 px add-block panel on the right.

  Otherwise there is one column with the grouped «Добавить блок» menu, as today. In practice, with the content box being the window minus the sidebar (232 px) or rail (64 px) and 112 px of padding:
  - at 1440 px with the expanded sidebar the box is 1096 px, which leaves 48 px for a classic scrollbar: three columns;
  - with the rail, saved or automatic, windows from 1224 px give three columns (from about 1240 px with a classic scrollbar), including 1280 px with a collapsed rail and automatic-rail windows of 1224–1279 px;
  - at 1280 px with the expanded sidebar the box is 936 px, so one column. Every existing test runs at 1280 px with the default expanded sidebar, or at 1024 px (848 px), or below 768 px, so it keeps today's layout;
  - with the sidebar widened in R1b, the rule decides by the measured width;
  - while the sidebar collapses or expands, the content box animates, so the layout switches columns during the 200 ms transition; the rendered review checks it;
  - focus across a switch follows D4.
- **Block actions (Q4):**
  - Move up and Move down stay visible;
  - Duplicate and Delete move into a per-block menu named «Действия с блоком {n}. {type}», so every block's menu has its own name from fixed labels;
  - Delete is the menu's last, `danger` item, after a separator, with the warning icon;
  - Delete opens a confirmation dialog: title «Удалить блок {n}. {type}?», a body saying what is deleted, that it cannot be undone and that the save follows, a filled «Удалить блок», then a quiet «Отмена». The dialog opens on «Отмена», as the shared delete rule does;
  - Duplicate is unavailable in the menu at 100 blocks, as today.
- **No reorder shortcut (Q5).**
- **Unchanged:**
  - autosave and its notices;
  - the preview: only the student view, with no key, explanation or points;
  - the Issue page and its label «Выдать задание»;
  - the material picker, prompt pictures and every editor field;
  - the phone layout's single column, apart from the heading, the folder line and the block menu (D11).

No route, field, schema, backend code or contract changes. Readiness and problems are the server's `ready` and `problems`.

## Decisions

- **D1. The heading.** `Page` gains an optional `documentTitle` so the tab title can stay fixed while the `h1` text varies.
  - The builder keeps one `Page`, and so one `h1` element, across loading, failure and loaded states. Only its text changes, so a route's focus on the `h1` survives the load (AGENTS.md, "Focus is never lost").
  - The title renders as a React text node with `dir="auto"` and wraps with `overflow-wrap:anywhere`.
  - The title field keeps its label «Название» outside the `h1`.
  - The `title` state lives in the editor, so the editor reports it to `BuilderContent` through a callback. A conflict Reload remounts the editor, which reports the reloaded title.
- **D2. The reveal is client state of one visit.** It is set by an Issue attempt that flushes clean and finds the template not ready, or by arrival from an "Open in the builder" link (history-state flag, see Outcome). It only shows problems the server already returned.
  - It is never set by a failed or conflicting flush.
  - The only path to the Issue page stays `openIssue`'s `clean && saved.ready`, which the Issue page and the server's `409 not_editable` also enforce.
- **D3. Focus target of revealed problems.** The rule is deliberately short, so each target has its own test:
  - `no_blocks` (`block_id` null) focuses the add-block control: the menu button in one column, the panel's heading «Добавить блок» in three columns;
  - every other code focuses the heading of the first block with a problem, in block order. That block's messages follow the heading, so a screen reader reads them next. The codes are `text_missing`, `prompt_missing`, `too_few_options`, `option_empty`, `correct_count`, `no_correct_option`, `no_accepted_answer`, `accepted_answer_empty`, `value_invalid` and `tolerance_invalid`, which with `no_blocks` are all eleven codes of `homework.md` Validation.

  Structural `422` errors are not problems and keep their existing notices.
- **D4. Layout rendering and focus.** A `ResizeObserver` on the builder's content box decides which layout renders. Exactly one of the menu, or the panel and navigation, is in the DOM, so no id is duplicated or hidden but focusable.
  - The block list and its editors keep the same position in the React tree in both layouts, so a switch never remounts them, and a focused field or block control keeps focus.
  - **Panel buttons.** Choosing a type inserts it after the focused block, or at the end, and focuses the new block's first field, through the same insert path as the menu. Material opens the picker first. Cancel in the picker returns focus to the panel button that was pressed, and a chosen material focuses the new block's "Change material", as from the menu.
  - **Where today's rules name "Add block"** (after deleting the only block; `no_blocks` in D3), the target is the menu button in one column and the panel's heading «Добавить блок» (`tabIndex -1`) in three.
  - **Focus across a switch:**
    - a focused Add block menu button moves to the panel heading, and the panel heading or a panel button moves to the Add block menu button;
    - a focused navigation entry moves to the `h1`;
    - nothing else moves.
- **D5. ActionMenu gains two opt-ins, each with a unit test:**
  - group headings (non-interactive labels, separators between groups);
  - a per-item `unavailable`.

  Existing consumers are unchanged.
- **D6. Exactly the eight specified types.** The mockup's "Fill in the gaps" and "Matching" are not added; a new type needs a change to `homework.md` (umbrella item 15).
- **D7. Navigation entries** show only "{n}. {type}" from fixed labels. Choosing one scrolls to the block and focuses its heading. No tutor text appears in the navigation.
- **D8. The delete dialog** binds to the block's id, not its index.
  - It belongs to the editor's state, so Reload, which remounts the editor, closes it.
  - Opening it or choosing Cancel changes nothing and sends no save.
  - Confirming removes the block, unless it is already gone, applies today's focus rule and lets autosave save.
  - Cancel and Escape return focus to the block's menu button «Действия с блоком {n}. {type}».
  - The dialog names the block only by its position and type label.
- **D9. Folder line and title** render folder names as text inside `bdi` (`dir="auto"`), as the breadcrumb does.
- **D10. Labels.** The Issue button keeps «Выдать задание» / "Issue assignment", so the Issuing page's focus rule and its tests keep their names.
- **D11. Phone (below 768 px):**
  - the `h1` with the title;
  - the folder line with its Library link, which is the way back;
  - the title field and the save state;
  - the blocks in order, each with Move up, Move down and «Действия с блоком» on 44 px targets in one row that wraps;
  - the grouped menu for adding;
  - no navigation column or panel.
- **D12. Threat model.** No update is needed:
  - the change adds no actor, asset, authority, data flow, credential or integration;
  - every control in "Assignment builder interface" still holds: titles and folder names as text, the preview limited to the student projection, templates kept in memory, and diagnostics carrying error kinds.

  One pending-review clause is added to that section: the navigation shows only positions and type labels, and the tab title stays fixed.

## Questions for the owner (multiple choice, recommended first)

- **Q1. The title as heading:**
  - A (recommended): the `h1` shows the title as text, following the field as it is typed. The labelled title field stays in the header, and the tab title stays «Конструктор задания».
  - B: the title field itself sits inside the `h1` as a large borderless input. A one-line input cannot wrap a long title, and the field's label must be kept out of the heading's name.
  - C: keep the heading «Конструктор задания».
- **Q2. When problems show:**
  - A (recommended): only after the first Issue attempt, or on arrival from "Open in the builder". Issue is always shown to a confirmed tutor; an unconfirmed tutor always sees problems.
  - B: as today, always.
- **Q3. Layout:**
  - A (recommended): three columns (navigation, editor, panel) whenever the builder's content box is at least 1048 px. That means 1440 px windows with the expanded sidebar, and windows from about 1224 px with the collapsed rail, including 1280 px. Otherwise one column with the grouped menu.
  - B: one column at every width with the grouped menu.
- **Q4. Block actions:**
  - A (recommended): Move up and Move down visible; Duplicate and Delete in a per-block menu; Delete confirmed in a dialog that opens on Cancel.
  - B: all four buttons visible; Delete confirmed.
  - C: as today.
- **Q5. A reorder shortcut:**
  - A (recommended): none.
  - B: Alt+Shift+↑/↓ on a focused block heading.
- **Q6. One more scoped planning reviewer on revision 4?** The last reviewer the agent runs on its own found majors, which revision 4 fixes. Those majors were plan contradictions and a missing focus contract, not security problems.
  - A (recommended): yes, one standard reviewer scoped to revision 4's fixes, before approval.
  - B: no, approve revision 4 now; the readiness reviews check the implementation.

## Components and specifications

| Area | Change | Spec amended in the same change (pending owner review) |
|---|---|---|
| `components/ui/Page.tsx` and its test | optional `documentTitle` | — (component contract) |
| `features/builder/BuilderPage.tsx` | `h1` text, folder line, Issue always shown, reveal and its focus table, the container-query layout, panel and navigation, arrival reveal | `pages.md` Builder: Header, Block list, Focus, As built, Issuing from the builder, The width, Phone |
| `features/builder/BlockCard.tsx` | problems only when revealed (or unconfirmed); the block menu; the delete dialog | `pages.md` Builder: Block list, Focus |
| new `features/builder/AddBlockChoices.tsx`, `BlockNavigation.tsx` | shared grouped list (menu and panel); navigation | `pages.md` Builder |
| `features/homework/IssueAssignmentPage.tsx`, `NewTaskPage.tsx` | the "Open in the builder" notices and alerts carry `revealProblems` in history state | `pages.md` Issuing page and New task (the links reveal problems) |
| `components/ui/ActionMenu.tsx` and its test | group headings; per-item `unavailable` | `pages.md` Shared behavior (menus) |
| `features/builder/texts.*.ts`, `lib/i18n/{ru,en}.ts` (page title keys) | readiness, group names, hints, «Без названия», «Действия с блоком», dialog texts | `states.md` Library and builder: readiness row, block buttons row, a new add-block row, dialog texts |
| `docs/threat-model.md` | the clause of D12 | — |
| `frontend/eslint.config.ts` | only if a new texts consumer needs a narrow allowlist entry | — |

`pilot-scenarios.md` names neither the builder heading nor a block's Delete (its rows 70 and 96 checked), so it does not change.

**Umbrella acceptance mapping (R7b's part):**

- every block type remains available (criterion 3);
- adding, reordering and removing blocks keeps its focus rules (criteria 6–11);
- autosave, preview and Issue work on the real backend (existing tests; criteria 4–5);
- students get neither keys nor scores (the existing preview test, `TestTemplateStudentViewAllowlist` and `TestAnswerKeyContract`, unchanged);
- no business rule enters the client: readiness stays the server's.

## Verification tier and security trigger

Standard tier. Security trigger **met**: the change touches answer keys and the preview (T-9, T-30), attachments (T-13, T-35), rendering of tutor content (T-14), and a destructive action (T-34).

Threats:

- T-9 and T-30: examined, not affected (D2, preview unchanged).
- T-14: examined. The heading title, the folder line, the navigation, the hints and the dialog title render as text or fixed labels (D1, D7, D8, D9); criterion 13 covers it.
- T-13, T-35 and T-27: not affected.
- T-34: examined, not affected. The confirmation adds a step and the storage lifecycle is unchanged (D8).
- T-20, T-18, T-5 and T-6: not affected.

Observability: no new event; the autosave diagnostics are untouched.

## Acceptance criteria

Each test has one Act. Focus is asserted with `toBeFocused` or `document.activeElement`. No mocks. A held request uses `route.continue()` with no arguments only. Existing tests stay at the default 1280 × 720, which keeps the one-column layout; the tests named "at 1440 px" use `test.use({ viewport: { width: 1440, height: 900 } })`.

1. `builder.spec.ts` › "the page heading shows the assignment's title and the tab keeps the builder's title"; "typing a new title updates the heading and saves it" (Act: fill; assert the `h1` text and "Saved").
2. `builder.spec.ts` › "a blank title shows Untitled in the heading, asks for a title and is not saved" (the existing blank-title test rewritten).
3. `builder.spec.ts` › "Add block offers the eight types in three groups, each with its hint" (1280 px menu); "the add-block panel offers the same eight types at 1440 px".
4. `builder.spec.ts` › "a fresh draft shows no problem messages and says it is a draft".
5. `builder.spec.ts` › these tests. Each asserts the URL stays on the builder, the Issue page heading has count 0, a request listener records no `POST /api/v1/issues`, the problems show, and the focused element is the expected one:
   - "Issue on an assignment with no blocks reveals the problem and focuses Add block" (1280 px);
   - "Issue on an assignment with no blocks focuses the add-block panel's heading at 1440 px";
   - "Issue on an incomplete question reveals its problems and focuses that block's heading" (a single choice with one option, so `too_few_options` and the "Add at least two options" message are proven here).
5a. `builder.spec.ts` › "Issue while the save is not saved reveals nothing, shows the not-saved notice and keeps focus on Issue". The save is refused through a full storage quota, so no reveal happens and Issue keeps focus, as `openIssue` focuses it. Also "Issue with a blank title reveals nothing and focuses the title field".
6. `homework.spec.ts` › the test at :669 is rewritten as "Issue pressed while a held save turns the template incomplete opens no Issue page and reveals the problems". It is an approved change of behaviour under Q2 A, not a loosened assertion, and makes the same assertions as criterion 5.
7. `builder.spec.ts` › "an unconfirmed tutor sees the problems under their fields".
8. `homework.spec.ts` › "Open in the builder from a no-longer-ready Issue page shows the problems at once, focus on the heading" (the `?template=` not-ready notice). Then "Back from the builder opened by the not_editable alert returns to the Issue page with its audience preset and its return kept". Its Arrange is: open the Issuing page from a lesson page; choose a template; make it not ready through the API; press Issue so the `not_editable` alert shows; follow its link. The Act is Back, and the test asserts the preset audience and that Cancel then returns to the lesson page. New task's links share the same link helper and flag, so they are covered by the same code path.
9. `builder.spec.ts` › each 1440 px test waits in its Arrange for the navigation and the panel (`waitFor`), so a wrong width fails at an explicit condition. The tests are "widening from 1280 to 1440 px with Add block focused moves focus to the panel heading" (Act: the resize), "choosing a block in the navigation focuses its heading" (1440 px); "choosing a type in the add-block panel inserts it and focuses its first field" (1440 px); "cancelling the picker opened from the panel returns focus to the panel button" (1440 px).
10. `builder.spec.ts` › these tests:
    - "Delete is the block menu's last item after a separator, styled as dangerous";
    - "Delete asks first, names the block and opens on Cancel";
    - "Cancel in the delete dialog keeps the block, returns focus to the block's menu button and sends no save" (a request listener records no `PUT /api/v1/library/templates/`);
    - "Escape in the delete dialog returns focus to the block's menu button";
    - "deleting the only block at 1440 px focuses the add-block panel's heading";
    - "Duplicate is unavailable in the block menu at 100 blocks".
11. The existing Delete focus tests (next heading, previous heading, Add block) and the Duplicate test go through the block menu and the dialog. Their focus assertions are unchanged. Two problem-message assertions move to reveal tests as approved Q2 A changes: «Add at least one block» (test at :684) to criterion 5's first test, and «Add at least two options» (test at :736) to criterion 5's third test. No other assertion changes.
12. Every other existing `builder.spec.ts` test passes with updated locators only, the pilot-2 step 5 test included. So do `library.spec.ts` and `new-task.spec.ts` (only where they open the builder by its heading) and `desktop-layout.spec.ts` (its builder probe and the 360 px sweep). `homework.spec.ts`'s other tests pass unchanged.
13. `builder.spec.ts` › "a title and a folder name with markup show as text in the builder header and navigation".
14. `ActionMenu.test.tsx` › "group headings render as non-interactive labels between groups"; "a per-item unavailable item cannot be chosen while the others can"; `Page.test.tsx` › "a page with a document title keeps the tab title when its heading changes".
15. Change run: `frontend-checks`, `docs-checks`, `e2e`, `backend-tests` and `backend-checks` pass. `backend-tests` is included because a change under `frontend/e2e/` maps to the test-control refusal tests. `backend-checks` is included because it holds the Gitleaks scan of the "Anything" row (`docs/development.md`).
16. Rendered-screen review:
    - builder states: empty draft, with blocks, problems revealed, the menu open, the block menu and the delete dialog, the panel and navigation;
    - widths: 1440 px with the expanded and collapsed sidebar, 1280, 1024 (automatic rail), 800 and 360 px;
    - the sidebar dragged to its maximum once R1b has merged, otherwise noted;
    - the preview;
    - tutor, Russian, light and dark, `ui-design-review:ui-review` locally.

## Files

- `frontend/src/components/ui/Page.tsx`, its test
- `frontend/src/components/ui/ActionMenu.tsx`, `ActionMenu.test.tsx`
- `frontend/src/features/builder/BuilderPage.tsx`, `BlockCard.tsx`, new `AddBlockChoices.tsx`, new `BlockNavigation.tsx`, `texts.ts`, `texts.ru.ts`, `texts.en.ts`
- `frontend/src/features/homework/IssueAssignmentPage.tsx`, `NewTaskPage.tsx`. These links carry the history-state flag: the Issuing page's `not_editable` alert (:479), its not-ready notice (:618), and New task's shared `builderLink` (:262–266), not its "saved" line (:684). The builder parses `location.state` strictly: an object, holding `revealProblems`, exactly `true`.
- `frontend/src/lib/i18n/ru.ts`, `en.ts` (page title keys if needed)
- `frontend/e2e/builder.spec.ts`, `homework.spec.ts`, `desktop-layout.spec.ts`; `library.spec.ts`, `new-task.spec.ts` only where they open the builder by its heading
- `knowledge/design/web/pages.md`, `states.md`; `docs/threat-model.md` (D12 clause, pending owner review)
- `knowledge/plans/r7b-homework-builder.md` (this plan)

## Order

1. `Page` `documentTitle`; `ActionMenu` group headings and per-item `unavailable`, each with tests.
2. Heading, folder line and fixed tab title.
3. Reveal flow, focus table, arrival preset.
4. `AddBlockChoices`, navigation, container-query layout and panel focus.
5. Block menu and delete dialog.
6. Specs, threat-model clause and e2e.
7. Rendered-screen review in a coordinator slot.
8. Commit, push in a window, `change` run, standard and security readiness reviewers.

## Risks

- **E2E churn.**
  - Existing tests stay at 1280 px, so they keep the menu layout.
  - Delete and Duplicate go through one shared helper.
  - Names that contain other names need `exact: true`: «Удалить блок» and «Удалить», «Действия с блоком».
  - The builder's ready probe `textbox` "Title" keeps its label.
- **Gate time.** About 18 new or rewritten tests across three browser projects, at roughly 2–4 s each, add about 100–200 s of serial time spread over 12 shards. The `change` run's job times are compared with the CI check budget of ADR-0026, and a multiple-choice question goes to the owner if the projection exceeds it.
- **Reveal race.** A save that answers ready while Issue is pressed opens the Issue page as today. Only a clean, not-ready flush reveals. The rewritten `homework.spec.ts` test holds the save to prove the race.
- **Width.** At 1440 px with the expanded sidebar the editor gets 1096 − 440 − 2 × 24 gaps ≈ 608 px. With the rail it gets about 776 px. The container query guarantees at least 560 px. The rendered review checks the editors.
- **The reveal hides problems the tutor might want to see early.** The readiness line still says «Черновик — ещё не готово к выдаче», and Q2 B is the fallback.

## Checks

A `change` dispatch of `frontend-checks`, `docs-checks`, `e2e`, `backend-tests` and `backend-checks`.

## Planning-review findings and resolutions

| Review | Finding | Resolution |
|---|---|---|
| Standard M1, Security M1 | `homework.spec.ts:669` and `builder.spec.ts:684` contradict Q2 A | Criteria 6 and 11; Files |
| Standard M2 | Default viewport 1280 px would switch every test to three columns | Container query from 1096 px content (1440 px windows); tests stay at 1280 px |
| Standard M3 | Focus targets in three columns undefined | D4; criterion 9 |
| Standard M4, Security m3 | `h1` and `Page` feasibility, tab title, focus across states | Q1 A changed to heading text; D1; `Page` `documentTitle`; criterion 1, 14 |
| Standard M5 | "First problem's field" not implementable | D3 focus table; criterion 5 |
| Standard M6, Security m2, m7 | Unclean flush, blank title, unconfirmed tutor undefined | Outcome bullets; D2; criterion 7 |
| Standard M7 | Per-item availability | D5; criteria 10, 14 |
| Standard M8 | Dialog must open on Cancel; Delete as `danger` item | Outcome; D8; criterion 10 |
| Standard M9 | Width maths and sidebar resizing | Container query; Risks; criterion 16 |
| Standard M10 | `backend-tests` change row | Criterion 15; Checks |
| Standard M11 | Spec amendments incomplete | Components table (Header, Focus, As built, Issuing from the builder, Phone, Issuing page, Shared behavior, states.md); D10; pilot scenarios checked |
| Standard m12 | Criterion 1 had two Acts | Split |
| Standard m13 | "Open in the builder" lands unrevealed | Outcome; criterion 8 |
| Standard m14 | Icons per type | Existing type icons, `aria-hidden` |
| Standard m15 | Gate budget figure | Risks |
| Standard m16 | Review widths | Criterion 16 |
| Security m1 | "Nothing sent" proves nothing | Criteria 5, 6 assert no navigation and no request |
| Security m4 | T-14 surfaces and a markup test | D7–D9; criterion 13 |
| Security m5 | Delete dialog and autosave | D8; criterion 10 |
| Security m6 | Threat-model update | D12 |

## Scoped re-review of revision 2 and its resolution

| Finding | Resolution |
|---|---|
| M-A: threshold of 1096 px had no margin; rail cases not described; transitions | Threshold 1048 px; Outcome lists the 1440 px margin, the rail cases from 1224 px and the transition; criterion 9 asserts the layout first |
| M-B: the reveal through `useOpenFormRoute` overwrote the Issuing page's return and presets | The flag is a history-state boolean on the three links, touching no form-route state; criterion 8 adds the Back-keeps-preset test |
| M-C: untested focus targets | D3 reduced to two targets (add-block control, tested in one and three columns; first problem block's heading, the same element in both layouts, tested once); Escape and the only-block delete at 1440 px tested |
| m1: D3 table versus the eleven codes | D3 lists all eleven codes under one rule |
| m2: unclean-flush and blank-title Issue paths untested | Criterion 5a |
| m3: arrival focus, the other links, Reload | Outcome: focus stays on the `h1`; all three links; Reload keeps the reveal |
| m4: repeated menu name | «Действия с блоком {n}. {type}» |
| m5: no icon slot in `ActionMenu` | Icons in the panel only; the menu has hints only |
| m6: panel at 100 blocks | Panel buttons `aria-disabled` at 100 blocks |
| m7: `backend-checks` | Included in the change run |
| m8: lifting the title to the heading | D1: callback from the editor; Reload re-seeds |

## Scoped re-review of revision 3 and its resolution

| Finding | Resolution |
|---|---|
| M1: test at :736 asserts «Add at least two options» before any attempt | Criteria 11 and 12 list it as an approved Q2 A change; criterion 5's third test uses a one-option single choice |
| M2: focus undefined when the layout switches | D4: `ResizeObserver` decides the layout; editors never remount; the Add block ↔ panel heading and navigation → `h1` rules; criterion 9's widening test |
| M3: Q3 A stale | Q3 A states 1048 px, 1440 px with the sidebar, about 1224 px with the rail |
| m1: scrollbar | "from about 1240 px with a classic scrollbar" |
| m2: container query versus one rendered layout | `ResizeObserver` measurement renders exactly one layout |
| m3: assertion in Arrange | `waitFor` on the navigation and panel |
| m4: link sites and strict parsing | Files names the three sites and excludes :684; strict parse; New task shares the helper |
| m5: criterion 8's reachable path | The `not_editable` alert path, asserting preset and return |
| m6: focused element in 5a | Issue keeps focus |
| m7: stale text | Status, D3 wording, M-C claim and D4 rewritten |
| m8: panel material choice | D4 states the shared insert path; the menu's tests cover it |

## Scoped re-review of revision 4 and its resolution

This section is normative and overrides earlier sentences.

### Major A: criterion 5a

A refused save shows the builder's `FormAlert`, which takes focus on mount. Issue's flush resends the save, so a new alert mounts and takes focus.

Criterion 5a now reads "Issue while the assignment cannot be saved reveals nothing and focuses the refusal alert". Its Arrange is:

1. open the builder;
2. delete the template through the API;
3. type into the title, so the save answers `404`.

Its Act is pressing Issue. It asserts:

- `role=alert` is focused;
- no problems are revealed;
- no navigation and no request to `/issues`.

The blank-title test stays as written.

### Major B: switch rules and no remount

Criterion 9 adds three tests at the default frame, each with one Act, the resize:

- "narrowing from 1440 to 1280 px with a panel button focused moves focus to Add block";
- "narrowing from 1440 to 1280 px with a navigation entry focused moves focus to the heading";
- "a focused block field keeps focus and its unsaved text across a widening from 1280 to 1440 px".

The widening test's Arrange waits for the Add block menu button, not for the navigation and panel.

### Major C: criterion 8's Back test

The test ends at its Act, Back, and asserts the preset audience and that the page's back link reads «Назад к уроку» / "Back to the lesson", which proves the kept return without a second action. No Cancel follows.

### Minors

1. **The add-block control and its id.**
   - The rule covers focus anywhere in the Add block menu, including its open items: it moves to the panel heading.
   - The existing id `${prefix}-add-block` sits on whichever control renders: the menu button, or the panel heading. So `closePicker` and `remove()` keep their single target, and picker Cancel after a switch lands on the current control.
2. **Measuring.**
   - The layout is measured once in a `useLayoutEffect` before the first paint, then kept current by a `ResizeObserver`.
   - The observed element is the editor's root wrapper, whose width does not depend on the chosen layout, so the first paint at 1440 px is already three columns.
   - One wrapper keeps the block list at a fixed React position, and the navigation and panel slots render `null` when absent.
3. **Criterion 9's waits.** The widening test waits for the Add block menu button (Major B).
4. **The Issue button's unmount handler.** `IssueButton`'s handler, which moves focus to the title when the button unmounts with focus, is removed. So is `pages.md`'s sentence that the button disappears, since under Q2 A it never does. Both are added to Files and the specification amendments.
5. **Where the reveal lives.** The reveal state lives in `BuilderContent`, above the editor's `key={epoch}`, so a conflict Reload keeps it.
6. **Widths.** Q3 A's wording covers the automatic rail too: "windows from about 1224 px with the rail, collapsed or automatic". The rendered review adds 1279 and 1224 px.
7. **The folder line.** It is the existing breadcrumb nav «Путь к папке», moved under the `h1`. There is no second copy, and criterion 12's locators keep its name.
