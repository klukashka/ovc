# Task plan: R18, the sidebar toggle stays in place

Status: revision 1 (2026-12-01), approved by the owner on 2026-12-01 with its preview; committed in its own change on `docs/ui-rework-r18-sidebar-toggle`, with its study and revision 25 of the [interface rework plan](ui-rework.md#7-changes-in-order) that adds rows R18 and RS-sidebar-toggle; that commit maps to row RS-sidebar-toggle, and the implementation on `feat/redesign-sidebar-toggle-position` maps to R18. The owner decided the same day how the toggle behaves in the overlays (section Owner decisions; pending owner review).

**Reference study:** the [signed-in frame study](../research/ui-reference-frame-2026-11-27.md) (row RS-frame) and its addendum, the [sidebar toggle study](../research/ui-reference-sidebar-toggle-2026-12-01.md) (row RS-sidebar-toggle), which covers where the collapse control sits in each state, as ovc-verify requires.

## Problem

On a computer from 1024 px the sidebar has two controls for one action in two places. Expanded, "Collapse sidebar" is a 28 × 28 px button in the top row after the account menu; in the 64 px rail, "Expand sidebar" is a 44 × 44 px button at the rail's bottom. Each switch moves the control about 650 px at a 720 px window and changes its size. Expanded rows are 32 px tall with a fine pointer and rail rows 44 px, so the account avatar and every section icon also move down by 6 to 90 px. The owner reviewed this in a static preview on 2026-12-01 and approved the fix below.

## Outcome

One toggle at a fixed 44 × 44 px place at the top left of the rail and of the expanded sidebar, with «OVC» beside it when expanded. The account row and every navigation row are 44 px tall with a 2 px gap in both forms, so nothing moves when the sidebar collapses or expands: the toggle, the account avatar and every section icon keep their positions. Cost: expanded rows grow from 32 to 44 px with a fine pointer, the height they already have with touch input; for the tutor the six section rows grow by 72 px, and the whole column, with the new top row, the account row and Settings, from about 327 to 475 px.

## Scope

**In R18:** the wide frame from 1024 px (the saved sidebar and rail from 1280 px, the automatic rail from 1024 to 1279 px and its overlay); the toggle's place, element, name, state and focus; the top row with «OVC»; row heights and paddings in the sidebar and the rail; the documents below.

**Not in R18:** the phone frame below 768 px (unchanged); the interim frame from 768 to 1023 px, its top bar and its overlay, apart from the shared row paddings, whose rows are already 44 px there, and the overlay's top row with «OVC» of decision 7; R1b's separator, widths, width menu and storage; the page width and its cap (R14); colours (R0, R17); a keyboard shortcut; any stored value or text key.

## Facts checked (on `docs/ui-rework-r18-sidebar-toggle` at `5c32b82`)

- `frontend/src/components/frame/SignedInFrame.tsx:324-338` renders the collapse button with the `iconButton` class (`:48-49`, which uses the `target` utility, 28 × 28 px from 1024 px with a fine pointer and 44 × 44 px otherwise, `frontend/src/styles.css:257-265`) and passes it to `Sidebar` as `headerAction` (`:387`); `:340-360` renders the expand button, `size-11`, with `aria-expanded` only in the automatic rail, passed as `footerAction` (`:388`). Both carry `data-frame-control="sidebarToggle"`.
- `SignedInFrame.tsx:281-289`: separate refs `collapseButton` and `expandButton`, and a layout effect that focuses the other button after a switch (`toggleAfterSwitch`); `:412-420` gives the automatic-rail overlay `returnFocus={expandButton}`; `:367` renders the overlay sidebars with `headerAction={null}`.
- `frontend/src/components/frame/Sidebar.tsx:412`: the scroller is `flex h-full flex-col gap-4 … py-3`, with `items-center px-2.5` in the rail and `px-3` expanded; `:414-417` the top row holds the account menu and, expanded, `headerAction`; `:448-450` the rail's footer holds `footerAction` after `mt-auto`.
- `Sidebar.tsx:94-98`: rail items are `size-11`, expanded items `min-h-11 … px-2.5 desktop:pointer-fine:min-h-8`; `:283-287` the account button is `size-11` in the rail and `min-h-11 … px-2 desktop:pointer-fine:min-h-8` expanded; the section lists use `gap-0.5` and the trailing list `mt-4 … border-t … pt-4` (`:419`, `:433`).
- `Sidebar.tsx:59-86`: rail tooltips are suppressed on a control whose `aria-expanded` is `true`; `:449` the expand control gets the tooltip text `frame.expandSidebar`.
- `frontend/src/components/frame/FrameDialog.tsx:32-37`: `Esc` does not close a frame dialog while any element inside it has `aria-expanded="true"`.
- `frontend/src/components/frame/PanelSeparator.tsx:185`, `:320`: the sidebar separator and its width menu also carry `data-frame-control="sidebarToggle"`, so focus there moves to the toggle across 1280 px (`SignedInFrame.tsx:152-157`, `:159-187`).
- The frame's wordmark text exists: `t('app.name')` with `font-serif text-heading` in `PublicFrame.tsx:68-70` and `PhoneFrame.tsx:30-35`. Texts `frame.collapseSidebar` and `frame.expandSidebar` exist (`frontend/src/lib/i18n/en.ts:42-43`, `ru.ts:46-47`). No frame code handles a keyboard shortcut; R1a decided none (its question Q2).
- Tests that depend on the current form: `frontend/e2e/smoke.spec.ts:566-573` expects sidebar items 32 px tall; `frontend/e2e/accessibility.spec.ts:761-770` reaches "Expand sidebar" by Tab from Settings (the toggle is last in the rail today); `smoke.spec.ts:121`, `:547`, `accessibility.spec.ts:721`, `frontend/e2e/desktop-layout.spec.ts:1908`, `:1935`, `:1955`, `:1971`, `:2020`, `:2032` assert focus or behavior of the two buttons by name; `desktop-layout.spec.ts:414` (`frameFollowsWidth`) finds the interim "Show sidebar" by `button[data-frame-only][aria-expanded]` and runs only at 320 and 780 px, where no `aside` renders; `desktop-layout.spec.ts:2009-2018` ("opening the automatic-rail overlay writes nothing and focuses the current item") asserts at `:2016` that the overlay has no «Свернуть боковую панель» button; `smoke.spec.ts:185-206` checks Tab wrapping in the interim overlay; `frontend/src/components/frame/SignedInFrame.test.tsx:176-180`, `:517-540` find the two buttons by name; `frontend/src/components/frame/signOut.test.tsx:99` renders `Sidebar` with the `headerAction` prop.
- The approved preview (1280 × 720, fine pointer): the toggle at x 10, y 12, 44 × 44 px in both forms; «OVC» at x 62 when expanded; the account row at y 64, 44 px tall; the first section row at y 124 with a 46 px pitch; the trailing group's rule 16 px below the last section and its first row 17 px below the rule; the account avatar and every section icon centred at x 32 in both forms.

## Decisions

1. **One control.** The collapse and expand buttons become one `button` element that stays mounted while the frame is wide. `Sidebar` renders it first in its top row, at the same position in the React tree in both forms, so React keeps the same DOM node and its focus. `headerAction` and `footerAction` give way to one `toggle` prop that receives the rail tooltip handlers; the rail's footer goes away.
2. **Name and state.** The accessible name says the action and follows the form: "Collapse sidebar" / «Свернуть боковую панель» when the sidebar shows, "Expand sidebar" / «Развернуть боковую панель» in the rail; `aria-expanded` says whether the full sidebar shows: `true` for the expanded sidebar, `false` for the rail, and in the automatic rail `true` while its overlay is open, as today. Why both: since focus no longer moves to another button, a changed name alone is not reliably announced on the focused element, while a change of `aria-expanded` is; the action name keeps the rail tooltip equal to the name (WCAG 2.5.3, R1a decision 3), keeps both existing texts and the tests that find the buttons by name, and matches the Material 3 wide rail, whose one header button changes its description and must announce the expanded or collapsed state (study, source 2). A stable name such as "Sidebar" with only `aria-expanded` was rejected because the rail tooltip would then say less than today. `data-frame-control="sidebarToggle"` stays.
3. **Focus.** Collapsing and expanding leave focus on the toggle, with no programmatic focus: the `toggleAfterSwitch` effect and the two refs give way to one ref. Crossing 1280 px keeps focus on the same element; crossing 1024 px keeps today's rules (the interim top bar's "Show sidebar" and back), as [navigation](../design/web/navigation.md#frames) states them. Focus on the sidebar separator or its width menu still moves to the toggle across 1280 px. Tab order in both forms: the toggle, the account menu, the sections, Settings, and when expanded from 1280 px the separator.
4. **Geometry.** The scroller's padding is 12 px top and 10 px at the sides in both forms (`px-2.5`), with its children start-aligned rather than centred in the rail, so the rail's 44 px controls stay at x 10 throughout the 200 ms width transition. The top row is 44 px tall; the account row follows 8 px below it; the navigation follows 16 px below the account row; rows keep their 2 px gaps and the trailing group its 16 px rule spacing. Every row is 44 px tall at every pointer: the account button and the expanded items drop `desktop:pointer-fine:min-h-8`, and the toggle uses `size-11` instead of `target`. Expanded items get a 12 px start padding and the account button a 10 px one, so the section icons and the account avatar are centred at x 32 in both forms, as in the rail.
5. **«OVC».** The expanded top row shows `t('app.name')` in `font-serif text-heading` 8 px after the toggle, vertically centred, as plain text, not a link and not a heading: on a computer the role's home page is two rows below, and a link beside the toggle would add a tab stop and a target where the pointer returns to collapse. The rail shows only the toggle.
6. **Tooltip.** In the rail the toggle keeps today's tooltip, its name, on hover with a fine pointer and on keyboard focus (R1a decision 4); none while its overlay is open (`aria-expanded` is `true`). The expanded sidebar shows no tooltips, as today. A click leaves no tooltip until the pointer moves, so the existing check `accessibility.spec.ts:721` still holds.
7. **The overlays (the owner's decision of 2026-12-01).** From 1024 to 1279 px the overlay opened by the rail's toggle shows its own toggle at the same place, named «Свернуть боковую панель», with «OVC» beside it; activating it closes the overlay through the dialog's close path, writes nothing, and the dialog returns focus to the rail's toggle at the same place. It has no `aria-expanded`, because `FrameDialog.tsx:34` keeps the dialog open on `Esc` while any element inside has `aria-expanded="true"`. On opening, focus still moves to the current item (R1a decision 8). The interim overlay (768 to 1023 px) gets no toggle: its top row shows only «OVC», 44 px tall at x 10, and its opener stays in the top bar.
8. **Unchanged.** No keyboard shortcut (R1a Q2 = A). R1b's separator, widths (200 to 320 px, default 232), width menu, storage keys and values, and the page's cap; the 200 ms motion of width, start padding and cap, none under reduced motion; the phone frame; the rail's 64 px width, badges and account menu placement.

## Owner decisions

- **2026-12-01, with the preview:** one toggle at a fixed 44 × 44 px place at the top left of the rail and of the expanded sidebar, «OVC» beside it when expanded, and the account and navigation rows 44 px tall with a 2 px gap in both forms, accepting taller expanded rows.
- **2026-12-01, the overlays:** the owner decided that from 1024 to 1279 px the overlay opened by the rail's toggle shows its own toggle at the same top-left place, «Свернуть боковую панель», which closes the overlay and returns focus to the rail's toggle beneath, and that the interim overlay from 768 to 1023 px shows only «OVC» in its top row, with no toggle (decision 7).

## Texts

No new text key. The toggle uses `frame.collapseSidebar` and `frame.expandSidebar`; «OVC» is `app.name`, already in the global language chunk.

## Contracts and documents

All pending owner review:

- `knowledge/design/web/navigation.md`, Frames: the top row (the toggle and «OVC»), the account row below it; the rail's order (the toggle at the top, no button at the bottom); the toggle's names and `aria-expanded`; the focus sentences ("Collapse sidebar" moves focus to "Expand sidebar" and back) replaced by "the toggle keeps focus"; the frame-switch sentence names the toggle; the automatic-rail overlay's toggle and the interim overlay's «OVC» row (decision 7).
- `knowledge/design/web/tokens.md`, Targets and Layout widths: sidebar items, the account row and the toggle are 44 px at every pointer from 1024 px (the 32 px items and 28 × 28 px icon buttons removed); the rail and sidebar geometry of decision 4.
- `knowledge/design/web/states.md`, Sidebar rail: the two texts now name one toggle; no new row.
- `knowledge/design/web/pages.md`: no change; its only rail mention, the Messages count badge (`pages.md:453`), is unaffected.
- No API, backend, storage, header or content security policy change; `docs/threat-model.md` unchanged. Observability: none; the frontend logs nothing about layout.

## Files and order of work

1. `frontend/src/components/frame/Sidebar.tsx` (the `toggle` prop, top row, «OVC», geometry, row heights); `frontend/src/components/frame/SignedInFrame.tsx` (one toggle, one ref, `aria-expanded`, the overlay toggle of decision 7, no focus effect).
2. Tests: `frontend/src/components/frame/SignedInFrame.test.tsx`, `frontend/src/components/frame/signOut.test.tsx` (`:99` passes `headerAction={null}`, which gives way to the `toggle` prop), `frontend/e2e/desktop-layout.spec.ts`, `frontend/e2e/smoke.spec.ts`, `frontend/e2e/accessibility.spec.ts`.
3. Documents: `knowledge/design/web/navigation.md`, `tokens.md`, `states.md`.
4. The rendered-screen review, the change checks as a CI `change` run, the readiness reviews.

## Tests (named; Arrange–Act–Assert, one Act each; no mocks)

Vitest, `SignedInFrame.test.tsx` (`renderFrame` with `wide=true` and `'rail'` as since R1a):

- "collapsing keeps the same toggle element focused, named Expand sidebar, with aria-expanded false" (the element is captured in Arrange and compared by identity after the click);
- "expanding the rail keeps the same toggle element focused, named Collapse sidebar, with aria-expanded true";
- "the toggle is the first control of the sidebar and of the rail" (one test per form from a loop: the first focusable element inside `aside` is the toggle);
- "the expanded sidebar shows OVC beside the toggle and the rail does not";
- "the automatic rail's overlay toggle closes the overlay and returns focus to the rail's toggle" (the overlay opened in Arrange; the Assert phase also checks that the stored `ovc.sidebar` value is unchanged);
- "the automatic rail's overlay toggle has no aria-expanded";
- "the interim overlay shows OVC and no toggle" (768 to 1023 px, the overlay opened through "Show sidebar");
- `:176-180`, `:517-540` unchanged (they find the toggle by its name in each form).

Playwright:

- `desktop-layout.spec.ts`, a new describe "the sidebar toggle stays in place" at 1440 × 900:
  - "collapsing the sidebar leaves the toggle at 10, 12 and 44 × 44 px" (the expanded box read in Arrange; after the transition the rail's box equals it and `{ x: 10, y: 12, width: 44, height: 44 }`, polled with `expect.poll`);
  - "expanding the rail leaves the toggle at 10, 12 and 44 × 44 px";
  - "collapsing the sidebar keeps the account and section rows' tops and their icons' centres" (tops and icon centres of the account button and every section link read in Arrange, equal after the transition, icon centres at x 32);
  - "expanding the rail keeps the account and section rows' tops and their icons' centres";
  - "collapsing the sidebar keeps focus on the same toggle element" (an element handle taken in Arrange equals `document.activeElement` after the click; `toBeFocused` on «Развернуть боковую панель»);
  - at 1100 × 900: "the automatic-rail overlay's toggle sits at 10, 12 over the rail's toggle" and "the overlay's toggle closes it and returns focus to the rail's toggle" (the overlay opened in Arrange; `toBeFocused`).
- `desktop-layout.spec.ts:2009-2018` rewritten in place as "opening the automatic-rail overlay writes nothing, focuses the current item and shows its own toggle": the `:2016` assertion becomes `toHaveCount(1)` for the overlay's «Свернуть боковую панель»; its storage assertion (`shown` unchanged) and its focus assertion (the current item) stay.
- `desktop-layout.spec.ts:2020` ("Escape in the automatic-rail overlay returns focus to Expand sidebar") is kept and proves that `Esc` still closes the overlay with its toggle present.
- `desktop-layout.spec.ts:1908` and `:1935` are kept with their assertions and renamed, since focus no longer moves to another button: "widening across 1280 px with the sidebar saved keeps focus on the toggle, now named Collapse sidebar" and "narrowing across 1280 px keeps focus on the toggle, now named Expand sidebar".
- `smoke.spec.ts:566-573` rewritten in place as "the sidebar items, the account row and the toggle on a computer are 44 px tall" (1280 px, fine pointer); `smoke.spec.ts:134`, `:146`, `:578` kept; `:121` and `:547` kept with their assertions and renamed "collapsing the sidebar to the rail keeps focus on the toggle, now named Expand sidebar" and "expanding the rail keeps focus on the toggle, now named Collapse sidebar".
- `accessibility.spec.ts:761-770` rewritten in place as "Shift+Tab from the account menu to Expand sidebar on the rail shows its tooltip" (focus on the account button and `Escape` in Arrange); `:721` kept.
- `smoke.spec.ts:185-206` kept (the interim overlay's first stop stays the account menu).

**E2E cost:** 7 new Playwright tests, 3 rewritten and 4 renamed, about 21 new runs over three projects; comparable signed-in resize tests take 2 to 4 s, so about +40 to +85 s of serial time, measured from the `change` run's job times against the CI check budget of [ADR-0026](../../docs/decisions/0026-github-hosting-and-ci.md#the-ci-check-budget); if the projection exceeds it, the owner gets a multiple-choice question before merging.

## Rendered-screen review

On the local stack with synthetic data, in Russian: the tutor's Today and the student's Home, with Messages open with a conversation for the tutor; expanded and rail at 1440 and 1280 px; the automatic rail at 1100 px with its overlay closed and open; the interim frame at 800 px with its overlay open; the phone frame at 360 px (regression); light theme everywhere and dark at 1440 px for «OVC» and the toggle; the rail tooltip of the toggle on hover and on keyboard focus; a long Russian account name expanded; a "99+" badge in the rail; the collapse and expand transition watched for any horizontal or vertical movement of the toggle, avatar and icons. Skill: `ui-design-review:ui-review`, plus the manual checks of ovc-verify; no remote design service; screenshots in the session's scratch folder only.

## Tier, trigger and threats

**The implementation (`feat/redesign-sidebar-toggle-position`): standard tier, security trigger not met.** It changes the frame's layout, one control's element, name, state and focus, and no trust boundary: no stored key or value (`ovc.sidebar` and `ovc.sidebarWidth` are written exactly as today, so T-37 is not affected), no route, request, API, header or content security policy, no rendering of untrusted content beyond the account name, which stays a text node as today (T-14 examined, not affected), no logging. Unlike R1a, whose trigger was met by preference persistence and frame and session consequences, R18 adds no persistence and leaves the account change path untouched. If the final diff touches storage, a stored value, the account menu's behavior or the frame's session handling, the trigger is reassessed as met. Reviews: one standard readiness reviewer over the complete diff.

**This change (`docs/ui-rework-r18-sidebar-toggle`): standard tier, security trigger met.** Besides this plan and the study, it adds row R18 and row RS-sidebar-toggle to the interface rework plan as revision 25 and amends `AGENTS.md` and ADR-0011 to name R12 to R18 among the redesign rows, which is verification policy (T-41). Reviews: one standard and one security-profile reviewer over the complete diff, and the owner's review of the `AGENTS.md` and ADR-0011 wording.

## Change checks

- **The implementation:** the `frontend/` source rows (typecheck, lint, format, unit tests, build, class check, bundle check) and, because `frontend/e2e/` changes, the affected end-to-end specs (`desktop-layout.spec.ts`, `smoke.spec.ts`, `accessibility.spec.ts`), with the documentation checks and Gitleaks, as a `change` dispatch of `frontend-checks`, `docs-checks` and all `e2e` shards; the backend jobs are deferred to the merge gate. Nothing heavy runs on the laptop apart from the local stack of the rendered-screen review in a slot the coordinator gives.
- **This change:** the documentation checks and Gitleaks over staged changes; because `AGENTS.md` is not Markdown under `docs/` or `knowledge/`, its merge gate is a `full` run.

## Acceptance criteria

1. At 1440 px the toggle's bounding box is `{ x: 10, y: 12, width: 44, height: 44 }` in the expanded sidebar and in the rail, and the account button's and every section link's tops and icon centres are equal in both forms, the icon centres at x 32 (the four position tests pass).
2. After collapsing and after expanding, the focused element is the same toggle element (`toBeFocused` and the identity tests pass); its `aria-expanded` is `false` in the rail and `true` expanded.
3. At 1280 px with a fine pointer every sidebar item, the account row and the toggle are 44 px tall (the rewritten `smoke.spec.ts` test passes).
4. In the rail the toggle's tooltip shows «Развернуть боковую панель» on keyboard focus (the rewritten `accessibility.spec.ts` test passes).
5. At 1100 px the overlay's toggle sits over the rail's toggle and closes the overlay with focus back on the rail's toggle, and `Esc` still closes the overlay (`desktop-layout.spec.ts:2020` passes); the interim overlay's top row shows «OVC» and no toggle.
6. `grep -c "'ovc\." frontend/src/lib/preferences/store.ts` prints the same count as on the base commit, and no file under `frontend/src/lib/preferences/` changes.
7. `pnpm check:bundle` passes in the `change` run's `frontend-checks`, with the entry reported with its parts.
8. `navigation.md`, `tokens.md` and `states.md` describe the one toggle, the top row and the 44 px rows, marked pending owner review; the rendered-screen review table covers every screen, width and state listed above.

## Entry bundle

The frame is in the entry. The change removes one button, the footer and the focus effect and adds a text node, classes and one attribute; the estimate is within ±0.2 KB gzip, with no new text. Measured by `check:bundle` in the `change` run; if the entry exceeds its budget, the owner gets a multiple-choice question before merging.

## Risks

- **Taller expanded column.** The tutor's column grows by about 148 px to about 475 px; on short windows the expanded sidebar scrolls sooner. The rendered review checks the tutor's sidebar at 1280 × 720.
- **Remounting the toggle.** If the toggle's React position differs between forms, the element remounts and focus falls to `body`; the identity tests guard it.
- **Horizontal movement during the transition.** Centred rail content would slide while the width animates; decision 4 start-aligns it, and the rendered review watches the transition.
- **`Esc` in the overlay.** An `aria-expanded="true"` inside a frame dialog blocks `Esc`; decision 7 leaves the overlay's toggle without it, and `desktop-layout.spec.ts:2020` guards it.
- **Hover tooltip under a stationary pointer.** After a click collapses the sidebar the pointer still rests on the same toggle, and a browser may fire a synthetic pointer move after the layout change, which could show the rail tooltip that decision 6 says stays hidden until the pointer moves; `accessibility.spec.ts:721` and the rendered-screen review guard it.
- **Name change announcements.** Screen readers differ in announcing a changed name on the focused element; `aria-expanded` carries the state change (decision 2).
- **Overlap with R14.** R14 changes content widths across the signed-in pages; R18 changes nothing in the page's `<main>` element, so the two meet only in the frame file if both edit `SignedInFrame.tsx`; whichever merges second rebases onto the other.

## Implementation notes

Implemented on `feat/redesign-sidebar-toggle-position` on top of R17 (`55acb2a`), which also edits `Sidebar.tsx`. The implementation differs from the decisions above in two places, both pending owner review:

- **Start padding of the expanded section rows.** Decision 4 gives them 12 px, assuming 20 px icons. The section icons are 16 px (`Outline` in `frontend/src/components/ui/icons.tsx` defaults to 16), so the rows get a 14 px start padding (`ps-3.5`): 10 px scroller padding + 14 px + 8 px half icon = 32 px, the centre the decision and acceptance criterion 1 require. The account row keeps 10 px, because its avatar is 24 px.
- **Where the overlay tests run.** jsdom 30.1.2, the Vitest environment, does not implement `HTMLDialogElement.showModal`, which `FrameDialog` calls to open both overlays. So the three Vitest tests of the overlays listed under Tests run as Playwright tests in the describe "the sidebar toggle stays in place" instead: "the automatic-rail overlay's toggle closes it, writes nothing and returns focus to the rail's toggle", "the interim overlay's top row shows OVC and no toggle", and the absence of `aria-expanded` on the overlay's toggle, which is asserted in the rewritten "opening the automatic-rail overlay writes nothing, focuses the current item and shows its own toggle". The Vitest tests cover the toggle in the frame itself: focus identity after collapsing and after expanding, the toggle as the first control in each form, and the top row's «OVC» in each form. The two Playwright row tests also run with a loop, once for collapsing and once for expanding.
