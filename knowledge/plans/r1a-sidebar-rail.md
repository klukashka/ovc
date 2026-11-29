# Task plan: R1a, the sidebar collapses to a 64 px icon rail

Status: revision 6 (2026-11-29). Revision 5 (2026-11-27) applied the standard and security-profile planning reviews of revision 1 and three scoped re-reviews (changes at the end); the owner answered its questions on 2026-11-27 and approved it on 2026-11-29 with one amendment: the gate and budget sections follow the CI merge gate (the CI check budget of [ADR-0026](../../docs/decisions/0026-github-hosting-and-ci.md#the-ci-check-budget) instead of the 720 s local allowance, change checks as CI `change` runs, no local full check run). Revision 6 applies that amendment and updates the facts for the notifications change, which merged before implementation (pending owner review). Branch `feat/redesign-sidebar-rail-r5`, cut from `main` at `1774380`.

**Reference study:** `knowledge/research/ui-reference-frame-2026-11-27.md`, on `main` since `15d580f` with its row RS-frame in the interface rework plan, as ovc-verify requires.

## Problem

On a computer the signed-in sidebar is either 248 px wide or hidden behind a "Show sidebar" button that carries one dot for every kind of news. The owner decided on 2026-11-27 (redesign plan, section 3, items 7 and 10) that it collapses to a 64 px icon rail that keeps count badges, tooltips and an expand control, that every page uses the freed width, that it collapses automatically from 1024 to 1279 px, that the expanded default is 232 px, and that collapsing takes 200 ms without abrupt jumps and without animation under reduced motion.

## Scope

**In R1a:**

- From 1024 px the 64 px rail replaces the hidden state. Top to bottom: the account's avatar initial (opening the account menu), every section of the role with its outline icon and its existing count as a badge, Notifications (the existing bell with its count, until the notifications change replaces it), Settings, and at the bottom "Expand sidebar". In the expanded sidebar "Hide sidebar" becomes "Collapse sidebar". The rail and the expanded sidebar are the same `aside` and `nav` elements in two widths.
- The expanded sidebar is 232 px (decision 10's default), also in the interim overlay; its width becomes adjustable only in R1b.
- From 1280 px the saved choice applies; from 1024 to 1279 px the rail applies automatically and the saved choice is neither applied nor rewritten.
- The 200 ms width transition, none under reduced motion; focus rules; tooltips; the rail placement of the account menu and the Notifications panel; the page cap while the rail is shown (Q5); texts; specification, token and T-37 amendments.

**Not in R1a:** separators, dragging, keyboard resizing and the Messages list width (R1b); one-pane Messages by available width (R1b); count changes — removing Notifications and its count, adding a Students count — which wait for the notifications change (decision 8; `docs/notifications-rethink` at `3f7eec8` is not on `main`); the phone frame (unchanged); colours (R0); any change of how preference writes fail (R1b's bounded storage).

## Facts the plan relies on (checked on `main` `403cea0`)

- `SignedInFrame.tsx:177` reads `ovc.sidebar` (any value other than `hidden` means shown); `:234–240` writes `shown`/`hidden`; the desktop `aside` renders only when wide and shown (`:287–291`) with no transition; the content gets `pl-(--container-sidebar)` (`:329`); `main` is `mx-auto w-full max-w-page px-4 tablet:px-8 desktop:px-14` (`:340`; `--container-page: 1232px`, `styles.css:67`, padding inside it). Hide focuses Show and Show focuses Hide (`:257`, `:300`). `useFrameSwitchFocus` (`:122–152`, `focusedPart` `:107–120`) runs only when the phone query changes; crossing 1024 px today restores no focus. The interim overlay is forced closed when the layout turns wide or phone (`:179`).
- `FrameDialog.tsx` returns focus to its opener whenever it closes (`:62–67`, `:91–93`).
- `Sidebar.tsx`: the account menu is `absolute w-56` (`:160–162`) inside the sidebar's `overflow-y-auto` box (`:196`); the bell panel is `fixed … left-(--container-sidebar)` (`features/notifications/Bell.tsx:69`, `:88`).
- Breakpoint queries in `app/context.ts:57–58` (wide 1024, phone 767); CSS breakpoints 768/1024/1280 (`styles.css:20–22`); `--container-sidebar: 248px` (`:62`); `--duration-menu: 200ms` (`:71`); the global reduced-motion rule (`:188–195`). `style-src 'self'` (`frontend/security-headers.ts:5`) governs style attributes, not CSSOM; React `style` props are already used (`WeekGrid.tsx:64`, `Attachments.tsx:178`) and no lint rule forbids them; the browser diagnostics fail a test on any policy violation (`e2e/browser-diagnostics.ts:381`).
- `lib/preferences/store.ts` holds the keys `ovc.language`, `ovc.theme`, `ovc.sidebar`; nothing removes them at sign-out. Four Playwright files assert the exact key list (`session.spec.ts:17`, `account-edge-cases.spec.ts:110`, `invitations.spec.ts:36`, `students.spec.ts:128`); `account-edge-cases.spec.ts:563` clicks "Скрыть боковую панель"; `public/theme-init.js` reads only theme and language.
- Tests that touch the desktop sidebar: `smoke.spec.ts` `:99`, `:107`, `:118`, `:504`, `:513`, `:535`, `:544`, `:586–597` (at 1280 px with nothing stored, so expanded); `schedule.spec.ts:674` and `messages.spec.ts:170` render at 1024 px; `desktop-layout.spec.ts:50–59` `frameFollowsWidth` runs only at 320 and 780 px; `SignedInFrame.test.tsx:337` covers the interim dot with `wide=false`, and `renderFrame`'s `wide=true` passes only the 1024 query (`:120`), used by about ten tests (`:160–317`). Playwright desktop projects default to 1280 × 720; workers are Playwright's default.
- Frame texts are in the global language chunk (`lib/i18n/en.ts:18–48`, `ru.ts:22+`). Entry bundle 181.6 KB of 184.0 KB at the last record (`knowledge/reviews/slice-10-known-limitations.md:84`); the frame is in the entry. Playwright projects: Chromium, Firefox, WebKit.

## Decisions proposed

1. **Storage: no new key, no new value, no change to write failures.** `ovc.sidebar` keeps `shown` and `hidden`; `hidden` now means the rail (the redesign plan's mapping), so a browser that hid the sidebar sees the rail, with no migration. A missing key or any other value means expanded, as today. Writes keep today's behavior; R1b specifies write failures for every key with a shared contract suite. `public/theme-init.js` is unchanged. The key survives sign-out and account change (T-37 amendment).
2. **Effective form** = phone frame below 768 px; interim frame 768–1023 px; rail 1024–1279 px; from 1280 px the saved choice. It comes from the saved choice and three media queries (a new `(min-width: 1280px)` constant in `app/context.ts`); a width change never writes storage.
3. **Rail names and badges.** Each rail item keeps the expanded item's accessible name (for example "Homework, 3 to check"); the tooltip shows the visible label that name starts with (WCAG 2.5.3). Badges: the count, "99+" above 99, hidden at zero, as in the phone bottom bar. The current item keeps `aria-current="page"`; the rail is the same `nav` "Main navigation". Every frame control keeps `data-frame-only`.
4. **Tooltips** show the control's label on hover (fine pointers) and on keyboard focus (every pointer type); they persist while hovered, can be hovered, and `Esc` dismisses them without moving focus (WCAG 1.4.13). The text is a React text node from the fixed texts, or the account's name for the account control; no markup in texts, and no `title` or `aria-describedby` that carries counts.
5. **Pop-ups escape the rail.** The account menu, the tooltips and the Notifications panel stay DOM descendants of their triggers (no portal, so they stay usable inside the modal overlay) and open beside the rail through the `popover` attribute or `position: fixed` anchored at `--container-rail`; the rail and its ancestors use no property that makes a containing block for fixed descendants (no property that establishes a containing block for fixed-position descendants, among them `transform`, `translate`, `rotate`, `scale`, `offset-path`, `filter`, `backdrop-filter`, `perspective`, `contain`, `container-type`, `content-visibility`, and `will-change` naming any of them); positions set by script use React `style` props (CSSOM), which `style-src 'self'` allows. An open account menu, Notifications panel or tooltip closes when the form changes or a collapse starts. `Bell.tsx` gets a rail placement.
6. **Targets.** Rail items and buttons are 44 × 44 px at every pointer type.
7. **Focus.**
   - Collapse moves focus to "Expand sidebar"; Expand moves it to "Collapse sidebar".
   - **Frame changes** (window crossing 1024 or 1280 px; `useFrameSwitchFocus` runs on any change of the three media queries, that is of the pair (form, whether the rail is automatic), not only of the form, with `focusedPart` identifying each control: a section by key, the account menu, Notifications, Settings, Collapse, Expand, Show sidebar):
     - between sidebar and rail: every control survives except Collapse ↔ Expand, which move to each other;
     - between automatic rail and saved rail (crossing 1280 px with the rail saved): every control survives;
     - from rail or sidebar to the interim frame: Notifications → the top bar's Notifications; Collapse or Expand → the top bar's "Show sidebar"; any other frame control → the page heading;
     - from the interim frame's top bar to rail or sidebar: "Show sidebar" → "Expand sidebar" in the rail or "Collapse sidebar" in the sidebar; the top bar's Notifications → the frame's Notifications;
     - focus inside the page never moves; the 768 px rule is unchanged.
   - **Overlays.** The interim overlay and the automatic-rail overlay (decision 8) are unmounted, not closed, whenever the frame stops being the one that opened them: on any form change, and for the automatic-rail overlay also whenever the rail stops being automatic (crossing 1280 or 1024 px, whatever is stored). Unmounting a modal dialog returns no focus (a `close()` would send focus back to its opener), so `FrameDialog` is unchanged and the frame-switch hook then places focus: an overlay item that exists in the new form (a section, the account menu, Notifications, Settings) gets focus on that item; anything else goes to the page heading.
   - The page is never remounted by a form change, so drafts, scroll positions and an open room keep their state.
8. **Expand in the automatic rail (Q1 = A).** It opens the 232 px sidebar as a modal overlay (the interim `FrameDialog`), with focus on the current item, Tab inside, `Esc`, a click outside or a choice closing it and returning focus to "Expand sidebar"; it writes nothing; it shows no "Collapse sidebar".
9. **Motion.** The rail and the content's start padding transition `width` and `padding-inline-start` together over 200 ms with `--ease-quiet`; `main`'s `max-width` transitions with them when the page cap changes (Q5 = A), so the page never snaps; labels and badges switch without fading; the global reduced-motion rule removes the transitions. Only changes between sidebar and rail animate, whether from a button or a resize; the transition class is on the wrapper, `aside` and `main` only while the frame is wide, so a change to the interim or phone frame (where the `aside` unmounts at once) is instant and leaves no empty strip. The padding uses one property name in both the class and the transition (`padding-inline-start` with a `ps-` class), since engines differ on animating a logical property changed through its physical one.
10. **Freed width (Q5).** Today `main` is capped at 1232 px including its 56 px side padding, so with the cap unchanged a rail gives every freed pixel to the page only up to a 1296 px window, 24 px at 1440 px and nothing from 1464 px. To meet decision 7 ("every page uses the freed width") the plan recommends Q5 = A: while the rail is shown, the cap grows by the freed 168 px (a `--container-page-rail: 1400px` token), so `main` is `min(W − 64, 1400)` wide; reading widths keep their own limits.

## Questions for the owner

**Answered by the owner on 2026-11-27:** Q1 = A, Q2 = A, Q5 = A, Q6 = A; for R1b, Q3 = A and Q4 = A (recorded in R1b's plan). The options are kept below for the record.

- **Q1. "Expand sidebar" in the automatic rail (1024–1279 px).**
  - **A (recommended):** it opens the 232 px sidebar as an overlay over the page, as the interim frame does; nothing is saved, and the page keeps its width.
  - B: it widens the sidebar and narrows the page until the window is resized or the page changes; nothing is saved.
  - C: it saves "expanded" and overrides the automatic rail on this device (contradicts decision 10's automatic rail).
- **Q2. A keyboard shortcut for collapse and expand** (the study lists Cmd/Ctrl+B, `[` and Cmd/Ctrl+\).
  - **A (recommended):** none in R1a; the buttons are reachable by Tab, and a shortcut needs its own check against browser, screen reader and composer shortcuts.
  - B: Ctrl+B (Cmd+B on macOS), ignored in text fields.
  - C: `[`, ignored in text fields.
- **Q5. The page's width cap when the rail frees 168 px.**
  - **A (recommended):** the cap grows from 1232 to 1400 px while the rail is shown, so pages always get the freed width (at 1440 px the page is 1376 px instead of 1232 px); reading widths keep their own limits.
  - B: keep 1232 px; pages get every freed pixel only up to a 1296 px window, 24 px at 1440 px and none from 1464 px, where the page only re-centres.
- **Q6. The redesign plan's R1a check list names `e2e/phone-frame.spec.ts`.** R1a changes no phone-frame journey.
  - **A (recommended):** no such file in R1a; the change that first changes a phone journey creates it.
  - B: create it in R1a with the existing phone-frame tests moved from `smoke.spec.ts`.
- **For R1b, raised now from the study (answers recorded in R1b's plan):**
  - **Q3. The single-pointer alternative to dragging a width (WCAG 2.2 SC 2.5.7).** **A (recommended):** a click on the separator without dragging opens a small menu with "Narrower", "Wider" and "Default width" (16 px steps, within the limits). B: "Narrower" and "Wider" step buttons beside the handle while it is hovered or focused. C: none; collapse and double-click reset treated as enough, recorded as a WCAG 2.5.7 deviation.
  - **Q4. The keyboard equivalent of double-click reset.** **A (recommended):** Enter on a focused separator resets its width. B: Enter collapses the sidebar to the rail and restores it, as the WAI-ARIA window splitter suggests, with no reset key. C: no key.

## Contracts, documents and threat model

- `knowledge/design/web/navigation.md`, Frames: the rail and its order, names, badges, tooltips, pop-up placement, the automatic rail and its overlay, the focus rules above, the saved choice and its values; the "Show sidebar" dot paragraph applies to the interim frame only; the frame-switch paragraph gains the 1024 and 1280 px crossings.
- `knowledge/design/web/tokens.md`: sidebar 232 px, rail 64 px, rail targets 44 px, the page cap with the rail (Q5), the collapse's animated properties (`width`, `padding-inline-start`, `max-width`); `knowledge/design/web/states.md`: the new and removed texts.
- `docs/threat-model.md` T-37 (pending owner review): "OVC writes `ovc.sidebar` only as `shown` or `hidden` and reads any other stored value as expanded. OVC writes only closed-set presentation values to the preference keys (theme, language, sidebar form), never identifiers, names or counts, and reads any other stored value as the default; the keys survive sign-out and account change. Residual, accepted: on a shared browser the next person sees the last account's language, theme and sidebar form, which identify no one." Status line amended. (R1b extends the closed set to bounded width values.)
- No API, backend, CSP or header change. Observability: none; the frontend logs nothing about layout.

## Texts

In the global language chunk: `frame.hideSidebar` → "Collapse sidebar" / «Свернуть боковую панель»; new `frame.expandSidebar` "Expand sidebar" / «Развернуть боковую панель»; the interim frame keeps "Show sidebar" and "Show sidebar, new items"; the desktop no longer uses them. Net about +60 bytes.

## Files and order of work

1. `frontend/src/app/context.ts` (the 1280 px query); `frontend/src/styles.css` (`--container-sidebar: 232px`, `--container-rail: 64px`, `--container-page-rail: 1400px`, the rail transition).
2. `frontend/src/components/frame/SignedInFrame.tsx` (effective form, rail, focus rule, overlays unmounted on a form change), `Sidebar.tsx` (rail rendering, tooltips, account menu placement), `frontend/src/features/notifications/Bell.tsx` (rail placement), `frontend/src/lib/i18n/en.ts` and `ru.ts`.
3. Tests: `frontend/src/components/frame/SignedInFrame.test.tsx`, `frontend/e2e/smoke.spec.ts`, `desktop-layout.spec.ts`, `accessibility.spec.ts`, `session.spec.ts`, `account-edge-cases.spec.ts`, and `schedule.spec.ts` / `messages.spec.ts` only if their 1024 px assertions fail.
4. Documents: `knowledge/design/web/navigation.md`, `tokens.md`, `states.md`, `docs/threat-model.md`, this plan as `knowledge/plans/r1a-sidebar-rail.md`.
5. Measure the bundle and the new specs' times early (after step 3's first tests), then the rendered-screen review, the change checks and the readiness reviews.

## Bundle

Estimate: +0.8 to +1.4 KB gzip in the entry (rail markup, tooltip, pop-up placement, the bell's rail placement, the form and focus logic), against 2.4 KB headroom. Measured by `pnpm build` and `pnpm check:bundle` through `tools/dev-env.sh` early and after the last fix, reported with the script and language parts. If the entry exceeds 183.0 KB, frame texts not needed at first paint move into a feature section first; if it still exceeds 183.5 KB, the owner gets a multiple-choice question (lazy tooltip module, or a budget change as its own change) before merging.

## Tests (named; Arrange–Act–Assert, one Act each; no mocks)

Playwright, the hide/show tests rewritten in place:

- `smoke.spec.ts`: "collapsing the sidebar to the rail moves focus to Expand sidebar" (replaces `:99`; also reads `transitionProperty` and `transitionDuration` pairwise on the `aside` (`width`), the content wrapper (`padding-inline-start`) and `main` (`max-width`) and expects `0.2s` for each); "a collapsed rail is remembered across a reload" (replaces `:107`, `ovc.sidebar` exactly `hidden`); "expanding the rail again is remembered" (replaces `:118`, exactly `shown`); "expanding the rail moves focus to Collapse sidebar" (replaces `:504`); `:513`, `:535`, `:544` kept; `:586–597` waits on "Свернуть боковую панель"; new "the rail's items and buttons are 44 × 44 px" (at 1440 px). Width assertions poll for the final value (`expect.poll`) after the 200 ms transition.
- `desktop-layout.spec.ts`, describe "rail reflow preserves focus" (section 8 item 3):
  - "the collapsed rail is 64 px, shows every section icon with its count badge, and the page gets the freed width" (1440 px: `nav` 64 px; `main` width `min(documentElement.clientWidth − 64, 1400)` under Q5 = A, as `desktop-layout.spec.ts:700` computes widths);
  - "at 1024 px the sidebar is a rail whatever ovc.sidebar holds, and the value is unchanged" and the same at 1279 px (one test per width from a loop; stored `shown`; byte-identical after);
  - "widening across 1280 px restores the saved sidebar and keeps focus on the section item" (also asserts `nav` is 232 px);
  - "narrowing across 1280 px moves focus from Collapse sidebar to Expand sidebar";
  - "narrowing from 1024 to 800 px moves focus from the rail's Notifications to the top bar's Notifications";
  - "narrowing from 1024 to 800 px moves focus from Expand sidebar to Show sidebar" (also asserts the page's start padding is 0 at once, with no transition);
  - "widening from 800 to 1024 px moves focus from Show sidebar to Expand sidebar";
  - "opening the automatic-rail overlay writes nothing and focuses the current item";
  - "Escape in the automatic-rail overlay returns focus to Expand sidebar" (opening in Arrange);
  - "widening across 1280 px with the automatic-rail overlay open closes it and keeps focus on the same item";
  - "narrowing below 1024 px with the automatic-rail overlay open closes it and moves focus to the page heading";
  - "widening to 1280 px with the automatic-rail overlay open and the rail saved closes it and keeps focus on the same item" (stored `hidden`);
  - "widening from 800 to 1024 px with the interim overlay open closes it and keeps focus on the same item in the rail";
  - "crossing 1024 px keeps a value typed in the page" (the 1280 px crossing in Arrange with a wait; like `smoke.spec.ts:437`);
  - "the rail's account menu opens fully beside the rail" and "the rail's Notifications panel opens fully beside the rail".
- `accessibility.spec.ts`: "a rail item's tooltip shows its label on hover"; "a rail item's tooltip shows its label on keyboard focus"; "Escape dismisses a rail tooltip without moving focus" (focus in Arrange); "the account tooltip shows a name with markup as literal text"; "under reduced motion collapsing the sidebar has no transition" (`page.emulateMedia({ reducedMotion: 'reduce' })`, `0s` on the `aside`, the content wrapper and `main`); "collapsing the sidebar keeps the Messages draft and the conversation's scroll position".
- `session.spec.ts`: "panel preferences contain no account data" (section 8 item 3): collapsing in Arrange (waiting for "Expand sidebar"), signing out is the Act; the key list is the known list and `ovc.sidebar` is `hidden`. `session.spec.ts:113` and `account-edge-cases.spec.ts:558` keep the unchanged key list, `:563` clicking "Свернуть боковую панель".
- `desktop-layout.spec.ts:50–59`, `schedule.spec.ts:674` and `messages.spec.ts:170` are expected to need no change (320/780 px; `nav` kept at 1024 px); a run confirms it.

Vitest (`SignedInFrame.test.tsx`): `renderFrame` gains an initial stored-values parameter passed to `memoryPreferenceStore` (`store.ts:38` accepts one); its `wide=true` now passes both the 1024 and 1280 px queries (expanded coverage kept) and a new `'rail'` value passes only 1024; `:337` unchanged (interim dot); new "the Messages unread channel count shows as a badge on the rail"; "an unknown stored sidebar value shows the expanded sidebar"; "a stored hidden value shows the rail at 1280 px and above".

**E2E cost:** 25 new tests (17 desktop-layout, 6 accessibility, 1 session, 1 smoke; the four rewritten ones replace existing tests), 75 runs over three projects. Comparable signed-in resize tests in `smoke.spec.ts` take about 2–4 s each, so roughly +150 to +300 s of serial time; the gate's wall-time increase depends on the default worker count and is measured, not assumed. With recent gates at 670–700 s the projection can pass the 720 s allowance; the first implementation step measures the new specs, tests then share arrangement helpers and are merged where one Act allows, and if the projection still exceeds 720 s the owner gets a multiple-choice question before merging (the allowance's rule).

## Rendered-screen review

On the local stack with synthetic data, in Russian, light and dark themes (layout tokens change): Today, Schedule, Students, a student card, Homework library, Messages with an open conversation and a draft, Settings, and for a student Home, Homework and Messages; expanded and rail at 1440 and 1280 px, the automatic rail at 1024 and 1279 px with the overlay open, the interim frame at 800 px and the phone frame at 360 px (regression check); hover and focus tooltips; the account menu and Notifications panel from the rail; a long Russian label and a "99+" badge; the collapse animation on the Schedule week and Messages (smoothness). Skill: `ui-design-review:ui-review`, plus the manual checks of ovc-verify; no remote design service.

## Tier, trigger and threats

Standard tier. Security trigger met: persistence of a browser preference across sessions and accounts (T-37). Threats: T-37 affected and amended; T-14 examined, not affected (the account name stays a text node, tested); T-18 and T-19 not affected; the account change passes through the signed-out state and unmounts the frame, so rail badges cannot show another account's counts (existing behavior, confirmed in the readiness review). Reviews: standard and security-profile planning reviewers before approval; standard and security-profile readiness reviewers over the diff.

## Change checks

The `frontend/` rows of the development table (typecheck, lint, format, unit tests, build, class check, bundle check) and, because `frontend/e2e/` changes, the whole `pnpm e2e` and the backend test-control start-up, refusal and absence tests; the documentation checks; Gitleaks over staged changes. Heavy runs only in a slot the coordinator gives, with both load averages below 6 and on mains power. The merge gate runs the full local check run.

## Acceptance criteria

1. At 1440 px with the rail, `nav` is 64 px wide, each rail control 44 × 44 px, and `main` is `min(clientWidth − 64, 1400)` wide under Q5 = A (`min(clientWidth − 64, 1232)` under B); expanded at 1280 px, `nav` is 232 px.
2. At 1024 px and at 1279 px the sidebar is a rail whatever `ovc.sidebar` holds, and the stored value is byte-identical after the resize; opening the automatic-rail overlay leaves it unchanged.
3. Every focus test above passes with `toBeFocused`.
4. The computed transition durations of the `aside` (`width`), the content wrapper (`padding-inline-start`) and `main` (`max-width`) are `0.2s`, and `0s` under reduced motion; a change to the interim frame is not animated.
5. With the rail collapsed, after sign-out the four key-list tests pass and `ovc.sidebar` is `hidden`; `grep -c "'ovc\." frontend/src/lib/preferences/store.ts` prints 3.
6. `pnpm check:bundle` passes with the entry at most 184.0 KB, reported with its parts.
7. `navigation.md` and `tokens.md` describe the rail, 232/64 px and the page cap; `grep -n 'ovc.sidebar' docs/threat-model.md` finds the T-37 amendment with its residual.
8. The rendered-screen review table covers every screen, width and theme listed above.

## Risks

- The entry budget is nearly full; the bundle section sets the fallbacks.
- Gate time may exceed the 720 s allowance; the e2e section sets the response.
- Animating `width` and padding re-lays out heavy pages each frame; the rendered review checks Schedule and Messages, and the Messages scroll test covers the conversation.
- A wider page cap with the rail (Q5 = A) widens pages' side columns; the rendered review checks each page at 1440 px.
- Counts in the rail still include Notifications until the notifications change; no global count is added.
- The motion stays at one speed only while the cap growth equals the freed width (1400 − 1232 = 232 − 64 = 168 px); R1b's adjustable sidebar width must keep the cap growth equal to the sidebar's current width minus 64 px (an input to R1b's plan).
- The automatic-rail overlay must render only while the rail is automatic: a `FrameDialog` kept mounted with `open=false` would call `close()` and return focus to Expand (`FrameDialog.tsx:94–96`).

## Changes after the planning reviews

Revision 2 (after the standard and security-profile reviews of revision 1):

- Decision 1: write-failure handling is no longer changed in R1a; R1b specifies it for every key.
- Decision 5 and the tests "…account menu…" and "…Notifications panel…": pop-ups placed outside the rail's scrolling box; `Bell.tsx` in scope.
- Decision 7: focus rules for crossing 1024 px and for the overlay during a crossing; `SignedInFrame.test.tsx:337` kept, a rail badge test added.
- Decision 10 and Q5: freed width measured against the page cap; Q6 for the phone-frame file.
- T-37 wording with the shared-browser residual; decision 4 pins the tooltip text; reload tests assert exact values; the overlay writes nothing; `theme-init.js` unchanged.
- Decision 2: three media queries; existing tests named; separate target-size test; identity test; section 8 item 3's names; 1280 px and dark theme in the review; motion risk; e2e estimate with its fallback; the study as precondition; Q3 and Q4 for R1b.

Revision 3 (after the scoped re-review of revision 2):

- Decision 10, Q5, acceptance criterion 1 and the 1440 px test: the arithmetic corrected (padding is inside the 1232 px cap; full gain only up to 1296 px); the recommendation is now to raise the cap to 1400 px while the rail is shown, to meet decision 7.
- Decision 7 and "Files and order of work": `FrameDialog.tsx` closes without returning focus on a form change, both overlays close on any form change, one rule covers both 1024 px directions and the interim-to-rail direction; `focusedPart` identifies each control.
- Tests split to one Act each (overlay open and Escape; 1024 and 1279 px; account menu and Notifications panel; tooltip hover, focus and Escape; sign-out after collapse in Arrange; typed value after a crossing in Arrange); two tests added (800 → 1024 px; overlay open across 1024 px); acceptance criteria 4 and 5 reworded and covered.
- Decision 5: pop-ups stay DOM descendants (usable inside the modal overlay), no trapping CSS properties, React `style` props allowed, pop-ups close on a form change.
- `renderFrame`'s `wide` values; the e2e count and estimate recomputed (22 tests, 66 runs) with measurement instead of an assumed worker count; `frameFollowsWidth`, `schedule.spec.ts:674` and `messages.spec.ts:170` expected unchanged; T-37 says "OVC writes only".

Revision 4 (after the scoped re-review of revision 3):

- Decision 9 and acceptance criterion 4: `main`'s `max-width` animates with the rail, so the page cap change (Q5 = A) never snaps.
- Decision 7 and the file list: overlays are unmounted, not closed, on a form change and when the rail stops being automatic, because a modal dialog's `close()` returns focus to its opener; `FrameDialog.tsx` is unchanged; one outcome for an open interim overlay widened to 1024 px (the same item in the rail); tests added for the saved-rail overlay at 1280 px and the interim overlay at 1024 px.
- Tests: the count is 25 (75 runs); `renderFrame` seeds stored values; the 232 px expanded width is asserted; widths poll for their final value and use `clientWidth` (classic scrollbars); durations are asserted per property.
- Decision 5 names every property that would trap fixed pop-ups.

Revision 5 (after the scoped re-review of revision 4):

- Decision 7: the frame-switch focus hook runs on any change of the three media queries (form and whether the rail is automatic), and "automatic rail ↔ saved rail" is a listed change, so the saved-rail overlay test at 1280 px has a rule behind it.
- Decision 9 and acceptance criterion 4: only sidebar ↔ rail changes animate; the transition class applies only while wide, so the interim and phone frames switch at once; the padding uses one property name; durations are checked on the `aside`, the content wrapper and `main`, and the 800 px test asserts the instant padding change.
- Decision 5 lists the individual transform properties and `offset-path`; risks note the equal-speed condition for R1b and the overlay's mount condition.

## Revision 6 (2026-11-29): the owner's amendment and the merged notifications change

- **CI gate and budget (owner's amendment).** The "Change checks" and "E2E cost" sections and the gate-time risk read as follows, replacing the 720 s allowance and the local full run: the change checks run as a `change` dispatch of the CI jobs `frontend-checks`, `docs-checks` and `e2e` (the backend jobs are deferred to the merge gate, since the diff touches no backend path); the bundle check runs inside `frontend-checks`; nothing heavy runs on the laptop apart from the local stack of the rendered-screen review in a slot the coordinator gives; the merge gate is the coordinator's CI `full` run. The e2e cost is measured from the `change` run's job times against the CI check budget of ADR-0026, and if the projection exceeds it the owner gets a multiple-choice question before merging.
- **The notifications change merged first.** `main` no longer has a notification bell, panel, Notifications item or `features/notifications/Bell.tsx`; the tutor's Students section carries the pending join-request count. So the rail holds the account initial, every section with its count badge (Students, Homework, Messages), Settings and "Expand sidebar"; every mention of Notifications, its panel and `Bell.tsx` above no longer applies, including decision 5's panel placement and decision 7's Notifications focus rules, and the tests about the Notifications control are dropped. "Narrowing from 1024 to 800 px moves focus from a rail section to the page heading" replaces the Notifications test of that crossing (decision 7: any other frame control goes to the page heading), and the 44 px target test measures Settings instead of Notifications.
- **Bundle.** The entry budget is checked by `frontend-checks` in the `change` run; the fallbacks of the Bundle section stand.

## Divergence approved by the owner on 2026-11-29: the Students search field may shrink to 160 px on a computer

The owner approved it on 2026-11-29 («Поиск от 160 px (рекомендую)»), replacing the reserved scrollbar gutter he had approved earlier that day.

A `change` run failed `join-requests.spec.ts` "arriving requests do not move the Students controls" in Chromium. The tabs first appeared 56 px lower than where they settled. With the 232 px sidebar, the Students controls row is 936 px wide at a 1280 px window. The tabs, the search field (at least 240 px), the Group choice and the two filter chips leave only about 9 px of headroom there. While the Golos web font loads, the wider fallback font makes the filter chips wrap to a second line, and the bottom-aligned tabs drop with them. With the 248 px sidebar the row wrapped with the Russian test data, so nothing moved. A reserved scrollbar gutter was first proposed and approved by the owner, but it does not apply: Playwright's headless Chromium hides scrollbars, so the CI run had none. It was withdrawn before merging. From 1024 px the search field's minimum width is now 160 px instead of 240 px (`desktop:min-w-40`). With Verdana or DejaVu Sans as the page font, a local probe keeps the row on one line at 936 and 921 px. The field is 161 px at a 1024 px window with the rail, 249 px at 1280 and 409 px at 1440 px. Below 1024 px the field keeps its 240 px minimum. The row keeps about 89 px of headroom at 1280 px without the Group choice. Two edges remain, recorded in the slice's known limitations: about 1 px at 1024 px with the rail, and about 13 px from roughly 1427 to 1440 px with the Group choice.

## Implementation notes

- The rail's width is measured on the `aside` (64 px; 232 px expanded), which holds the "Main navigation" `nav` with its padding, rather than on the `nav` itself.
- The first desktop-layout test checks that every section is visible in the rail; the count badges are proved by the component test "the Messages unread channel count shows as a badge on the rail", because a Playwright arrangement of every count would add seconds for no new path.
- A component test "below 1280 px the sidebar is a rail whatever is stored" was added beside the planned ones.
