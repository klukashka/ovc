# Task plan: R13, the builder's add-block bar at the end of the list (`feat/redesign-builder-add-panel`)

Status: approved by the owner on 2026-12-01 with every recommended answer; committed in its own change. Row R13 of the [interface rework plan](ui-rework.md#7-changes-in-order) (revision 23), which depends on R7b and on the reference study row RS-builder-add-panel, merged at `a83f5db3`. Planned read-only at `main` `903593e3`; the facts below were rechecked at `41dee4e2`, where `AddBlockChoices.tsx` and `BuilderPage.tsx` were unchanged and the line numbers of `builder.spec.ts` and `pages.md` had moved. Statements this change adds to `docs/` stay pending owner review.

Implementation notes (2026-12-03):

- Q2 A removes the `focused` action from `BlockCard.tsx` together with `lastFocusedBlock`, since nothing else reads it.
- The field-reveal fallback of decision 4 is a `focusin` handler on the editor: while the bar is sticky, it scrolls a field focused under the bar above it, beside the `--add-bar-height` scroll padding. Reusing the phone frame's `useFocusAboveBar` from `PhoneFrame.tsx` instead split that module into its own chunk and raised the entry by 1.3 KB, over the 185.0 KB budget.
- Each button is named by its visible label through `aria-labelledby`, and described by a hidden hint element through `aria-describedby`; its `title` carries the same hint as the tooltip.
- The owner's added check that the heading stands above every button is three Playwright tests, at 1440, 1024 and 390 px.
- The Tab test focuses the Actions button of the first block whose text field starts under the bar and presses Tab onto that field, so the field itself, not a header button above the bar, is what must not stay hidden.
- Two existing tests now assert the add bar instead of the removed menu:
  - "the save answer that brings a chosen material its download link keeps the material block's height, and the add bar's Material opens the picker", which measures the block itself, because a stuck bar no longer moves when a block above it grows;
  - "cancelling the picker of a new block inserts nothing and returns focus to the add bar's Material".

## Problem

In the homework builder ([pages: Builder](../design/web/pages.md#builder), [R7b plan](r7b-homework-builder.md)) the add-block panel sits in a 240 px right-hand column from 1048 px of editor content, and is a menu button after the blocks below that. In the owner's review of the local demo of 2026-11-30 the panel went unnoticed. The owner asked for the control below or above the blocks and, if below, for it to follow the end of the list as blocks are added.

Two controls (panel and menu) with one shared element id also carry focus rules for switching between them on a resize, which the owner's request makes unnecessary.

## Desired outcome

- One add-block bar at every width, placed directly after the last block, offering the eight specified block types in their three groups.
- From 1024 px up (768 px in the approved plan; changed by the owner on 2026-12-03) the bar is sticky at the window's bottom edge while the list is taller than the window, and rests under the last block once the end of the list is reached. Below 1024 px it is a plain bar after the last block, so it never covers the field being typed in beside the bottom navigation bar and the on-screen keyboard.
- A focused element is never hidden under the sticky bar (WCAG 2.4.11).
- The right-hand column disappears and the editor widens. Every focus rule that names "the current add-block control" gets one target, the bar's heading.
- Answer keys, explanations and points stay in the tutor's editor; the preview is unchanged and holds none of them.

## Scope in and out

**In:**

- `frontend/src/features/builder/AddBlockChoices.tsx` becomes the bar; `BuilderPage.tsx` renders it at the end of the editor column at every width and drops the panel and menu switching;
- a measured bar height in a CSS custom property that the document's `scroll-padding-bottom` adds, following the phone bottom bar's precedent;
- the insertion rule the owner chooses (Q2);
- the specification, texts, threat model and test amendments listed below.

**Out:**

- the task bank: the mockup's «Из банка заданий» entry and «Банк заданий» section are not part of R13. A task bank is not specified; it is the separate draft proposal 0009 (`docs/proposals/0009-task-bank.md`, a separate change), and an entry for it in the bar would come with that proposal's own change;
- new block types, or dropping any of the eight (the mockup draws six; «Текст» there is Instruction, and Material, Number and File are missing);
- per-gap "+" insert points between blocks;
- an "Add block below" entry in each block's Actions menu, unless the owner chooses it (Q2 C);
- block cards, autosave, Preview, Issue, the Material picker's own behavior, and the API;
- content widths across pages (row R14).

One branch, one commit. No split or new row is proposed.

## Facts checked at `903593e3`

Paths are repository-relative; builder files are under `frontend/src/features/builder/`.

- `knowledge/plans/ui-rework.md:229` holds R13 ("met: the builder's answer-key surfaces"), `:223` its study row.
- The study `knowledge/research/ui-reference-builder-add-panel-2026-12-01.md` recommends option A: a sticky end-of-list bar from tablet width up, a plain bar after the last block on phones, `scroll-padding-bottom` equal to the bar's height, one control at every width, new single focus targets, all eight types kept; option C's "Add block below" as an optional follow-up. No compared product uses a side column.
- The owner's static mockup (not a specification, untracked, `backend/tmp/mockup/ovc-updates.html` in the main checkout, tab «Конструктор и банк») draws a sticky «Добавить блок:» bar under the last block, 12 px from the window's bottom, with six chips in one wrapping row and no group names or hints.
- `knowledge/design/web/pages.md`: `:342` Builder; `:349` "Add block" offers exactly eight types in three groups, menu when narrow, panel when wide, both inserting after the last focused block or at the end, `aria-disabled` at 100 blocks; `:360` focus after deleting the only block goes to "the current add-block control (menu button or panel heading)"; `:363` a cancelled Material picker returns focus to the panel's Material button, else the current add-block control; `:370` Issue focuses the add-block control for `no_blocks`; `:371` the width rules (1048 px, 200 px navigation, 240 px panel, focus moves between panel and menu on a switch, one shared id); `:373` the phone layout ends with the grouped Add block menu.
- `AddBlockChoices.tsx`: `:15`–`:19` the three groups; `:21`–`:30` icons; `:47`–`:68` the menu form (`ActionMenu`); `:70`–`:113` the panel form, a `section` labelled by an `h2` with `tabIndex={-1}` holding the add-block id, buttons named by their label and described by their hint, `aria-disabled` when unavailable.
- `BuilderPage.tsx`:
  - `:286`–`:292` refs and the `wide` state; `:317`–`:345` the 1048 px measurement, which records focus in the add choices (`'add'`) or the navigation (`'heading'`) before a switch; `:347`–`:357` the focus move after a switch;
  - `:423`–`:445` insertion: `insertionIndex` puts a new block after `lastFocusedBlock` (set at `:571`), else at the end; Material opens the picker first;
  - `:479`–`:489` a cancelled picker refocuses its opener, else the add-block id;
  - `:609`–`:633` Issue focuses the add-block id for `no_blocks`; `:644`–`:656` deleting the only block focuses it;
  - `:728`–`:774` the grid `grid-cols-[200px_minmax(0,1fr)_240px]` when wide, the navigation, the blocks section and the add choices in a third column.
- `BlockNavigation.tsx:17`–`:36`: fixed "{position}. {type}" labels only.
- `texts.ru.ts`: `addBlock` «Добавить блок», `groups`, `types`, `hints` (eight one-line hints); `texts.en.ts` the same.
- `frontend/src/components/frame/PhoneFrame.tsx:200`–`:214` measures the bottom bar into `--bottom-bar-height` on the root; `frontend/src/styles.css:223`–`:225` `html { scroll-padding-bottom: var(--bottom-bar-height, 0px) }`; `knowledge/design/web/navigation.md:38` states the WCAG 2.4.11 rule for the bottom bar. The bottom bar shows only below 768 px, so it never coexists with a sticky add bar.
- `knowledge/design/web/tokens.md:9` and `:40`: no shadows on page content; `shadow-raised` only for menus, popovers and dialogs. `:42`: breakpoints 768, 1024 and 1280 px.
- `knowledge/design/web/states.md:377` "Block menu | Add block | Добавить блок".
- `docs/threat-model.md:551`–`:555`, "Assignment builder interface": keys, explanations and points only in the tutor's editor; the preview renders only the server's student projection (T-9, T-30); navigation shows only positions and fixed type labels.
- `frontend/e2e/builder.spec.ts`: helpers `addBlockButton` `:231` and `addBlock` `:235` (open the menu, choose a type); `expectChoices` `:407`; `waitForWideBuilder` `:417`; the tests listed under Tests. The default viewport is 1280 × 900 (`:378`). The preview test `:1539` "the preview opens on Close and holds no key, explanation or points in its DOM or its response" and pilot-2 step 5 at `:1697` use the add control through the helpers.
- No end-to-end test proves insertion after a focused middle block today.

## Decisions

1. **One bar.** `AddBlockChoices` renders one `section` labelled by its `h2` «Добавить блок» (`tabIndex={-1}`, the add-block id), a small heading on its own line above the buttons, holding below it the three groups, each a `role="group"` named by its visible caption, with the type buttons in the form the owner chooses (Q1). The `ActionMenu` form and the `panel` prop go.
2. **Place.** The bar is the last child of the editor column, after the blocks section, at every width. DOM and tab order: blocks, then the bar.
3. **Sticky from 1024 px** (changed from 768 px by the owner's decision of 2026-12-03, below). From 1024 px the bar has `position: sticky; bottom: 12px` within the editor column, a `surface` background, a 1 px `border-strong` outline and `radius-lg`, without a shadow (tokens `:9`). Below 1024 px it is static.
4. **Not obscured.** While sticky, a layout effect measures the bar with `ResizeObserver` into `--add-bar-height` on the root, plus its 12 px offset, and removes it on unmount or below 1024 px (768 px in the approved plan; changed by the owner on 2026-12-03, see Owner decisions). `styles.css` sets `html { scroll-padding-bottom: calc(var(--bottom-bar-height, 0px) + var(--add-bar-height, 0px)) }`. If an engine ignores scroll padding on keyboard focus, a `focusin` handler on the editor scrolls the focused element into view with `block: 'nearest'`, which honours scroll padding.
5. **Navigation column.** From 1048 px of content the 200 px navigation column stays beside the editor (Q3 A); the grid becomes `grid-cols-[200px_minmax(0,1fr)]`. Its rule "focus in disappearing navigation moves to `h1`" stays; the panel and menu switch rules go, and so does the `'add'` branch of `BuilderPage.tsx:331`–`:332` and `:351`–`:353`.
6. **Insertion.** As the owner chooses (Q2, recommended A: always at the end, so the bar does what its place says). `insertionIndex` and `lastFocusedBlock` are removed with A.
7. **Focus targets.** Deleting the only block and Issue with `no_blocks` focus the bar's heading. A cancelled Material picker returns focus to the bar's Material button, which now always exists; the fallback to the heading stays for safety. A new block's first field takes focus as today, and the browser scrolls it into view above the bar.
8. **At 100 blocks.** Every type button stays `aria-disabled` and inserts nothing, as today.
9. **Answer keys.** The bar shows only fixed type labels, group captions and hints from the catalogue; it reads no block content. Preview and its student projection are untouched.

## Texts, Russian binding, English translation

No new text with Q1 A and Q2 A: the bar reuses `builder.addBlock`, `builder.groups.*`, `builder.types.*` and `builder.hints.*`.

| Key | Russian | English | When |
|---|---|---|---|
| `builder.addBlock` (bar heading) | Добавить блок | Add block | always, existing |
| `builder.addAfter` (caption under the heading) | После блока {position} | After block {position} | only with Q2 B |
| `builder.addBelow` (Actions menu entry) | Добавить блок ниже | Add block below | only with Q2 C |

`states.md:377` changes its row name from "Block menu" to "Add block bar".

## Owner decisions

Decided by the owner on 2026-12-01 by a multiple-choice question: every question below answered with its recommended option (Q1 to Q4 A).

After the static preview the owner added on 2026-12-01 that the heading «Добавить блок» stands above the buttons as the bar's small heading, and the eight buttons, in their three captioned groups, take their own row or rows below it, never sharing a line with the heading; decision 1 and the rendered-screen review follow this, and a Playwright test asserts that the heading's bottom edge lies above every button's top edge at 1440, 1024 and 390 px.

Changed by the owner on 2026-12-03 after the rendered-screen review measured the sticky bar at 178 px at 1280 and 1440 px and 250 px at 800 px in Russian, because its three groups wrap to three or four rows: the bar is sticky only from 1024 px, below that it is a plain bar after the last block as on phones, and on phones each group caption stands on its own line. This replaces Q4 A's 768 px threshold; the phone test also runs at 800 px.

Open, each to be answered as a multiple-choice question:

- **Q1. How does the bar show the eight types?**
  - A (recommended): eight compact buttons, each an icon and its short name, in three captioned groups in one wrapping row; each hint becomes the button's accessible description and tooltip. About one row at 1440 px, two at 1024 px.
  - B: one «Добавить блок» button in the bar that opens today's grouped menu with hints; always one row, but one more press and the types stay hidden until opened.
  - C: the eight buttons with their hints visible, as in today's panel laid out horizontally; three to four rows at 1024 px, which makes a sticky bar cover much of the window.
- **Q2. Where does a new block go?**
  - A (recommended): always at the end of the list, where the bar is; a block is moved with Move up, Move down or its handle. The rule "after the last focused block" goes.
  - B: after the last focused block, as today, with a caption «После блока {position}» under the bar's heading so the place is visible.
  - C: at the end from the bar, plus «Добавить блок ниже» in each block's Actions menu, opening the same choices and inserting after that block.
- **Q3. Does the block navigation column stay once the right-hand column is gone?**
  - A (recommended): yes, from 1048 px of content, beside the wider editor; long assignments keep a way to jump to a block.
  - B: no; one column at every width.
- **Q4. Where is the bar sticky?**
  - A (recommended): from 768 px up; below 768 px a plain bar after the last block, so the phone's bottom bar, the keyboard and a sticky bar never stack.
  - B: at every width, the phone included.
  - C: nowhere; a plain bar after the last block at every width.

## Contracts, documents and threat model

Amend in the change:

- **`knowledge/design/web/pages.md`, Builder:** `:349` one add-block bar after the last block, its groups and the chosen form and insertion rule; `:360` and `:363` the bar's heading and Material button as targets; `:370` the bar's heading for `no_blocks`; `:371` the width rule without the panel, the menu and their switch rules, the bar sticky from 1024 px (768 px in the approved plan) and the scroll padding; `:373` the phone layout ends with the plain bar. Each changed sentence is marked as row R13's, pending owner review.
- **`knowledge/design/web/states.md:377`:** the row rename above, plus the Q2 B or C text if chosen.
- **`docs/threat-model.md`, "Assignment builder interface" (pending owner review):** one sentence that the add-block bar shows only fixed type labels, captions and hints, reads no block content and changes neither the editor's key handling nor the preview's student projection (T-9, T-30, T-14 examined and unchanged).
- **`knowledge/plans/r13-builder-add-panel.md`:** this plan.

Unchanged: `knowledge/specs/homework.md` (the eight block types and validation), the API, `navigation.md` (its 2.4.11 rule already covers the document's scroll padding), ADR-0009 and `observability.md`.

## Files and order of work

1. After approval, commit this plan on `feat/redesign-builder-add-panel`, cut from current `main`.
2. `frontend/src/features/builder/AddBlockChoices.tsx` (the bar) and its new `AddBlockChoices.test.tsx`.
3. `frontend/src/features/builder/BuilderPage.tsx` (layout, insertion, focus targets, bar height) and `frontend/src/styles.css` (scroll padding).
4. With Q2 B or C: `texts.ru.ts`, `texts.en.ts`, and for C `BlockCard.tsx`.
5. `frontend/e2e/builder.spec.ts`: helpers, changed and new tests.
6. `pages.md`, `states.md` and `docs/threat-model.md`.
7. Rendered-screen review, the CI change run, independent readiness reviews, then the coordinator's exact-tree gate.

## Tests: named, Arrange–Act–Assert with one Act, no mocks

**Vitest, `frontend/src/features/builder/AddBlockChoices.test.tsx`** (real i18n instance, no doubles):

- `the add bar offers eight buttons in three named groups, each described by its hint`: render; assert three groups named by their captions, eight buttons and each button's accessible description.
- `at 100 blocks a press on a type inserts nothing`: render unavailable with a recording `onChoose`; click «Инструкция»; assert `aria-disabled` true and no call.

**Playwright, new in `frontend/e2e/builder.spec.ts`:**

| Test | Arrange | One Act | Assert |
|---|---|---|---|
| `the add bar stays at the window's bottom edge while the list is taller than the window` | 30 instruction blocks, 1280 × 900 | open the builder | bar visible; its bottom within 12–24 px of the window's bottom; the last block's bottom below the window |
| `the add bar rests under the last block at the end of the list` | same | scroll to the page end | the bar's top is at or below the last block's bottom |
| `a field focused by Tab is not hidden under the sticky add bar` | same, page at its top, focus on the Actions button of the first block whose text field starts under the bar | press Tab once | that text field `toBeFocused`, and its bottom is at or above the bar's top |
| `at <width> px the add bar follows the last block without sticking` (360 × 780 and 800 × 900: 2) | 30 blocks, that viewport | open the builder | the bar's top is below the window's bottom; after the last block in DOM order |
| `a new block from the add bar goes to the end after an earlier block was focused` (Q2 A) | three blocks, block 1's text focused | press «Single choice» in the bar | the new block is «4. Single choice» and its prompt `toBeFocused` |
| `the add bar sits beside the navigation at 1440 px with no right-hand column` (Q3 A) | 1440 × 900 | open the builder | navigation visible; bar inside the editor column; no third grid column |
| `widening from 1280 to 1440 px with an add-bar button focused keeps focus on it` | 1280 px, «Material» in the bar focused | set 1440 px | «Material» `toBeFocused` |

With Q2 B the fifth test becomes `a new block goes after the last focused block and the bar names that place`; with Q2 C a test `Add block below in the Actions menu inserts after that block and focuses its first field` is added.

**Changed in `frontend/e2e/builder.spec.ts`, assertions kept in substance:**

- `:231` `addBlockButton` is replaced by `addBar(page, label)`, the region named «Add block»; `:235` `addBlock` presses the type inside it. Every caller follows, including pilot-2 step 5 (`:1728`–`:1782`) and `:903`–`:977`.
- `:450` becomes `the add bar offers the eight types in three groups, each with its hint`: Act opens the builder, Assert `expectChoices` on the region.
- `:471` and `:682` assert the bar's heading `toBeFocused` for `no_blocks`.
- `:671` becomes `the add bar offers the same eight types at 1440 px`.
- `:713`, `:730`, `:752` and `:775` keep their assertions; "panel" in their titles becomes "add bar".
- `:1218` "deleting the only block focuses Add block" asserts the bar's heading; `:1420` asserts the bar's «Material» button.
- `:868` waits for the region instead of the menu button at `:875`.
- **Removed, because the behavior they prove is removed:** `:813` "widening from 1280 to 1440 px with Add block focused moves focus to the panel heading" and `:829` "narrowing from 1440 to 1280 px with a panel button focused moves focus to Add block"; the new widening test replaces them. `:849` (navigation to `h1`) stays.

**Kept unchanged and required to pass:** `:1539` (preview holds no key, explanation or points in its DOM or its response), `:1601` (phone preview), every Material picker test from `:1294`, and `:1098` "a new block takes focus on its first field".

**Cost:** 7 new tests, 2 removed; the 30-block seeds are API-created. About +15–25 s serial across 3 engines; the readiness report compares the builder shard's time with the latest `main` run.

## Focus moves and their tests

| Move | Rule | Test |
|---|---|---|
| New block from the bar | its first field | `:1098`, `:713`, the end-insertion test (`toBeFocused`) |
| Deleting the only block | the bar's heading | `:1218`, `:775` |
| Issue with `no_blocks` | the bar's heading | `:471`, `:682` |
| Cancelled Material picker from the bar | the bar's «Material» | `:1420`, `:730` |
| Width change across 1048 px | focus in the bar stays; focus in disappearing navigation moves to `h1` | the new widening test; `:849` |
| Tab into a field near the sticky bar | not obscured | `a field focused by Tab is not hidden under the sticky add bar` |

## Rendered-screen review

Pending implementation, under `.claude/skills/ovc-verify/SKILL.md` "Rendered-screen review": the local stack through `tools/dev-env.sh`, a synthetic tutor and templates only, the built-in browser, never during a gate, an end-to-end run or a measurement; screenshots stay in the scratch folder.

- **Screens:** the builder of an empty template, of a 3-block template and of a 30-block template; the Material picker opened from the bar; the 100-block state with the bar unavailable; Preview from a template with keys and points (to confirm none show).
- **States:** bar sticky mid-list, bar resting at the end, a field focused just above the bar, problems revealed after Issue.
- **Widths:** 1440, 1024 and 390 px, plus the skill's 1280, 800 and 360 px; 1440 with the sidebar expanded and collapsed.
- **Themes:** light and dark (the bar's surface and outline over scrolling content).
- **Skill:** local `ui-design-review:ui-review`, or `design:design-critique` with `design:accessibility-review`, with no remote connector.
- **Checks:** the bar reads as the list's end; no label clipped or wrapping letter by letter; 44 px targets on phones; the bar never covers the focused field; no shadow on page content.
- **Record:** screen, state, role, width, theme, skill, finding and resolution.

## Verification tier and security trigger

**Standard tier. The security trigger is met:** R13's row marks it met for the builder's answer-key surfaces. The change moves a control inside the tutor-only editor whose blocks hold keys, explanations and points, beside the Preview whose student projection must hold none (T-9, T-30). No route, request, storage or rendering of user content changes. One fresh standard reviewer and one separate security-profile reviewer cover the complete diff; the security reviewer confirms that the bar renders no block content and that the preview test at `:1539` is unchanged and passes.

## Change checks as a CI change run

`gh workflow run gate.yml --ref main -f sha=<40-hex commit> -f scope=change -f jobs=frontend-checks,docs-checks,e2e,backend-tests,backend-checks`

- `frontend-checks`: `typecheck`, `lint`, `format:check`, `test`, `build`, `check:classes`, `check:bundle` and the documentation checks;
- `docs-checks`: as in the R10 change run;
- `e2e`: all 12 shards;
- `backend-tests`: all 3 shards, which the `frontend/e2e/` row of the development guide requires;
- `backend-checks`: Gitleaks.

Dispatched only while no gate is claimed, queued or running. No local checks. The coordinator's CI `full` run is the merge gate.

## Acceptance criteria, checkable without asking a person

1. Every new and changed test named above passes in the change run on the candidate commit, and the kept tests pass unchanged.
2. `git grep -n "240px\|ActionMenu" frontend/src/features/builder` prints no line in `BuilderPage.tsx` or `AddBlockChoices.tsx`.
3. `git grep -n "insertionIndex\|lastFocusedBlock" frontend/src/features/builder` prints nothing (Q2 A).
4. `git grep -n "add-bar-height" frontend/src` prints only `BuilderPage.tsx` and `styles.css`.
5. `check:bundle` passes with the entry unchanged within 0.1 KB (the builder is a lazy chunk), and the readiness report quotes the figure.
6. The rendered-review table covers every listed screen, state, width and theme, with each finding resolved or recorded.
7. `pages.md`, `states.md` and the threat model section are amended in the change, and the `docs/` wording is marked pending owner review.

## Observability impact

None. The bar adds no request, event or log; autosave diagnostics are unchanged.

## Entry-bundle impact

None expected: the builder and its texts are lazy chunks. The `styles.css` rule adds a few bytes of CSS, which `check:bundle` does not count as JavaScript. The builder chunk shrinks slightly with the menu form and the switch code gone.

## Known-limitations rows

None planned. Rows are added only under the after-fix and rerun rules.

## Risks

- **Scroll padding on keyboard focus differs by engine.** The Tab test runs in all three engines; the `focusin` fallback in decision 4 answers an engine that ignores it.
- **A tall bar.** With Q1 C or long English labels the sticky bar can take a large share of a 1024 × 700 window; the rendered review measures it, and Q1 A keeps it to two rows.
- **Lost insertion habit.** Q2 A removes insertion after a focused block; Move up, Move down and dragging remain, and Q2 C restores precise insertion if the owner wants it.
- **Overlap with R14.** Content widths may change the builder's column; R13 keeps the 1048 px measurement and states only the bar's place, so whichever merges second rebases its width numbers.
- **Removed focus tests.** The two switch tests go with their behavior; the plan names them, and the new widening test keeps a focus assertion at the same boundary.
