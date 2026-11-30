# Task plan: R1b, resizable sidebar and chat list, and one-pane Messages by available width

Status: approved by the owner on 2026-11-29; implemented in the change `feat/redesign-panel-resizing` (row R1b of the interface rework plan). Statements that this change adds to `docs/` and `AGENTS.md` stay pending owner review.

- **Line references:** every line reference below is at `db7725c` and is rechecked, and the entry size re-measured, on the `main` that holds R8 and R7b before implementation starts.
- Plan rows: R1b of the [interface rework plan](../../knowledge/plans/ui-rework.md#7-changes-in-order) and the "R1b" row of the [redesign plan](../../knowledge/plans/redesign.md), section 7.

**Reference study:** `knowledge/research/ui-reference-frame-2026-11-27.md` (row RS-frame, on `main`), shared with R1a. Its open points and their answers are listed under "Open points of the reference study" below.

## Decisions already made by the owner (2026-11-27, recorded in `knowledge/plans/r1a-sidebar-rail.md`)

- A click on a separator without dragging opens a small menu with "Narrower", "Wider" and "Default width". This is the single-pointer alternative that WCAG 2.2 SC 2.5.7 requires.
- Enter on a focused separator resets its width.

## Problem

The owner decided on 2026-11-27 (redesign plan, section 3, items 7 and 10):

- the sidebar is 200–320 px wide (default 232);
- the chat list is 280–480 px wide (default 340);
- a separator handle appears on hover or keyboard focus;
- double click resets a width;
- widths are remembered per device;
- arrows change a width by 16 px, and Home/End select the limits;
- the separator is accessible and exposes its current value;
- below the panel minima, Messages shows one pane at a time;
- the one-pane choice comes from the available width, with a 480 px conversation minimum that includes the actual padding and borders.

R1a (`af18670`) built the 64 px rail, the automatic rail at 1024–1279 px and the 200 ms collapse, but left the expanded sidebar at a fixed 232 px. Messages still has these layouts:

- from 1024 px, a fixed 300 px list (`--container-aside`);
- from 768 to 1023 px, two equal columns;
- one pane only below 768 px, chosen by a media query.

R1a carried three items into R1b, in two rows of `knowledge/reviews/slice-10-known-limitations.md`:

- **The row "a rail control focused by the frame itself shows its tooltip":** a rail control that the frame itself focuses after a pointer action shows its tooltip.
- **The row "No test scrolls the computer rail":** no test scrolls the rail. Two behaviours are unproven: the tooltip hides on rail scroll, and the account menu closes on rail scroll.

No other row names R1b. The Students controls-row row stays with FIN, but sidebar widths move its threshold; see Interactions.

## Outcome

- **Sidebar:** from 1280 px the expanded sidebar can be resized from 200 to 320 px by dragging, by the keyboard and by a click menu. Its width is remembered in the browser. The page's start padding and cap follow it, and collapsing stays one even 200 ms motion.
- **Chat list:** whenever two panes show (from 768 px), the list can be resized from 280 to 480 px in the same ways, and the width is remembered.
- **One pane:** below the panel minima Messages shows the list, or the open conversation with Back to the list. Computer-frame behaviour is kept: Enter sends, and the hint and header stay. Draft, scroll position and focus are preserved.
- **Refused writes:** a preference write that the browser refuses keeps the value for the open page, raises no error and logs one warning that carries only its error kind. This holds for every key, and a shared contract suite covers it.
- The three carried items are fixed and tested.

## Scope

**In R1b:**

- one shared separator component with:
  - pointer drag, cancelled by Escape, `pointercancel` or loss of capture;
  - the keyboard;
  - the click menu;
  - double-click and Enter reset;
  - a hover hint;
  - a width badge while dragging;
  - ARIA;
- the sidebar width state and its key, the CSS custom property and the page cap;
- the chat list width state and its key, the grid column, and one-pane Messages with its focus rules;
- Conversation's phone flag separated from "Back shown";
- the width grammar, parsing and the only width serializer, in `components/frame/panelWidths.ts`;
- refused-write handling and its diagnostic in `lib/preferences/store.ts`;
- `:focus-visible` tooltips (with the Expand control's handlers moved onto its button) and the rail and sidebar scroll tests;
- focus returning to the account button when its menu closes on scroll or resize, in both the rail and the expanded sidebar;
- a new ADR-0009 item and one `AGENTS.md` sentence for fixed layout sources in component tests;
- one shared end-to-end constant for the known preference keys;
- amendments to specifications, tokens, texts and T-37.

**Not in R1b:**

- a keyboard shortcut for collapse (decided by the owner with R1a);
- overlay widths: the interim and automatic-rail overlays stay 232 px, capped at 85 vw, with no separator;
- the phone frame below 768 px;
- the Students page layout (its controls-row row stays with FIN);
- any API, backend, CSP, header or dependency change;
- R7b's builder (see Interactions).

## Facts the plan relies on (checked on `main` `db7725c`)

### Storage and its writers

- `frontend/src/lib/preferences/store.ts` (46 lines):
  - keys `ovc.language`, `ovc.theme`, `ovc.sidebar`;
  - `browserPreferenceStore.write` calls `setItem` uncaught, so a `QuotaExceededError` reaches its caller;
  - `availablePreferenceStore` falls back to `memoryPreferenceStore` only on `SecurityError` when reading `localStorage`.
- ESLint allows `localStorage` only in `store.ts` and `public/theme-init.js`. `theme-init.js` reads only theme and language and is unchanged.
- Writers: `SignedInFrame.tsx:300` (`ovc.sidebar`), `app/accountPreferences.ts:35,45`, `components/frame/LanguageSwitch.tsx:20`.
- Diagnostic precedent: `lib/i18n/i18n.ts:42` `console.error('language_load_failed', error.name)`, `page_load_failed` in the lazy-page loader and the `export_*_failed` errors of the My data page; each logs the error kind only. `docs/development.md:494` names the Firefox language-abort phase as the sole declared warning exception, so a new diagnostic must be an error, not a warning.

### The frame (`SignedInFrame.tsx`; commit `180fba1` changed its imports, so the lines are rechecked)

- The `aside` uses `w-rail`/`w-sidebar` with `transition-[width]` (`:368`).
- The content wrapper uses `ps-(--container-rail)`/`ps-(--container-sidebar)` (`:418`).
- `main` uses `max-w-page-rail`/`max-w-page` (`:432`). Its 56 px side padding is inside the cap.
- `focusedPart` maps a focused element to its `data-frame-control`, to `frameOnly` for any other `data-frame-only` descendant, or to the page (`:125–147`).
- `survivingControl` returns nothing for `frameOnly` (`:149–151`), so focus falls back to `main h1` (`:182`). The hook is keyed on phone, wide and 1280 px (`:273`).
- Collapse, Expand and the interim "Show sidebar" carry `data-frame-control="sidebarToggle"` (`:71`, `:322`, `:339`).

### Styles (`styles.css`)

- Line 12 is `@theme`, not `@theme inline`, so theme variables are defined on `:root`.
- A theme variable written as `calc(… var(--sidebar-width))` would resolve `--sidebar-width` at `:root`, where the frame does not set it.
- Tokens: `--container-sidebar: 232px`, `--container-rail: 64px`, `--container-page: 1232px`, `--container-page-rail: 1400px`, `--container-aside: 300px`.

### `Sidebar.tsx`

- Rail tooltips show on every focus event (`:69`). The Expand control's tip handlers sit on a wrapping `div` (`:405`), so for it `currentTarget` is the `div`, never the focused button.
- The account menu closes on rail scroll only when `rail` is set, through `setOpen(false)` alone (`:215–222`); a focused menu item then unmounts and focus drops to `body`, an existing gap of the rail.
- The expanded menu is `absolute top-full left-0 w-56` inside the `overflow-y-auto` scroller (`:268`).
- The tooltip hides on window resize (`:311–318`).

### Messages

- `MessagesPage.tsx`:
  - `wide = !useMediaQuery(phoneLayoutQuery)` (`:129`);
  - the grid is two equal columns with a 24 px gap from 768 px, and `grid-cols-[var(--container-aside)_minmax(0,1fr)]` from 1024 px, with list `pr-4` plus a 1 px border and conversation `pl-6` (`:135–160`);
  - `useFocusHeadingWhenLayoutDropsFocus` moves a lost focus to `main h1` (`:48`, `:97`);
  - the list pane div is itself the scroller, so its classic scrollbar sits just inside the list's border.
- `MessagesPage.test.tsx` uses `fixedMediaQueries` and `switchableMediaQueries` (`:901`), two layout fakes with no contract test and no recorded exception. `:900` "widening past 768 px with focus on Back of a missing channel moves focus to the page heading" is kept.
- `pages.md` Messages "Phone" bullet (line 453) says twice that crossing 768 px with focus on Back moves focus to the conversation's heading (or the page heading while loading, failed or not found).
- ADR-0009's last item is 15; items 8–14 record the existing test-rule exceptions, each with matching `AGENTS.md` text.
- `Conversation.tsx` (1446 lines) sets `phone = back !== null` (`:1005`). That flag drives:
  - Enter-to-send (`sendsOnEnter`, `:79–81`, `:1076`);
  - the members disclosure (`:1032`);
  - link size (`:1035`);
  - the composer hint (`:1061`, `:1370`);
  - the header arrangement (`:1154–1164`);
  - the bottom safe area (`:1359`);
  - and its own focus hook (`:1006–1012`). That hook moves a lost focus to the conversation's level-2 heading when the flag changes. It is a child effect, so it runs before the page's hook.

### End-to-end tests

- `messages.spec.ts:132,157–161,175`: after Back is focused at 360 px and the window widens to 1024 px, the focus lands on the **conversation heading** (level 2, "Pavel").
- The known-key checks are subset checks at nine call sites in four files:
  - `session.spec.ts:131,147`;
  - `invitations.spec.ts:68`;
  - `students.spec.ts:210,239`;
  - `account-edge-cases.spec.ts:206,254,279,577`.

  Each file declares its own list (`session.spec.ts:16`, `invitations.spec.ts:35`, `students.spec.ts:132`, `account-edge-cases.spec.ts:110`, and inline at `:577`).
- `accessibility.spec.ts`: `openCollapsedRail` (`:461–467`) collapses the rail with a mouse click. Three tests then call `.focus()`:
  - `:497` "a rail item's tooltip shows its label on keyboard focus";
  - `:505` "Escape dismisses a rail tooltip without moving focus";
  - `:517` "the account tooltip shows a name with markup as literal text", a T-14 guard.

  R1a's reduced-motion test is at `:528`.
- `e2e/fixtures.ts:270–271,423–427`: `expectConsoleError(text)` declares one exact expected console error per page; `browser-diagnostics.ts:280–296` consumes it once, so a second identical error fails the test.

### Unit-test environment

- `*.test.tsx` runs in jsdom 30.1.2 and `*.test.ts` in node.
- jsdom's `localStorage` enforces a 5,000,000-code-unit quota with a real `QuotaExceededError`.
- jsdom has no layout, no `setPointerCapture` and never fires `lostpointercapture`.

### CI and the existing patterns

- CI job table (`tools/merge-gate.sh:177`): `e2e` has 12 shards and `backend-tests` 3.
- Entry size: a CI run at `af18670` (46281897497, not recorded in the repository) reported 177.1 KB of 184.0 KB. Commit `180fba1` added a frame import since, so the figure is not current. The `change` run's `frontend-checks` re-measures it, and the readiness report quotes that run.
- Shared menu rule (`pages.md` Shared behavior): a menu is a disclosure; its button toggles it; opening moves no focus; Escape and a pointer outside close it; Escape returns focus.
- Targets (`tokens.md:41`): from 1024 px with a fine pointer, buttons and inputs are at least 40 px tall, sidebar items 32 px and icon buttons 28 × 28 px. Below 1024 px or with a coarse or absent pointer, every target is at least 44 × 44 px.

## Decisions

### 1. Storage keys, value grammar and the one serializer

| Key | Written | Read as |
|---|---|---|
| `ovc.sidebarWidth` (new) | a whole number of CSS pixels from 200 to 320, as three decimal digits only: no sign, leading zero, unit, space or point | that number when the stored string has at most 3 characters, matches `^[1-9][0-9]{2}$` and lies in the range; **anything else, a missing key or unreadable storage means the default 232** |
| `ovc.chatListWidth` (new) | the same form, 280 to 480 | the same rule, default 340 |
| `ovc.sidebar`, `ovc.theme`, `ovc.language` | unchanged | unchanged |

#### Reading

- The length check comes first.
- Rejected values include `''`, `'0232'`, `'232px'`, `' 232'`, `'232.0'`, `'2e2'`, `'-232'`, `'NaN'`, `'Infinity'`, `'199'`, `'321'` and any long string.
- A read never writes.

#### Writing

- **One serializer.** `panelWidths.ts` exports a branded type `PanelWidth`, created only by `boundedWidth(value, bounds)`, which rounds and clamps. `serializedWidth(width: PanelWidth, bounds)` is the only function whose output is written to a width key.
- `serializedWidth` throws for a non-integer or out-of-range value, which is an impossible state. A unit test proves that its output for every width of both ranges matches the read grammar and reads back unchanged.
- A width reaches the page only as a parsed number in a CSS variable, set through React's `style` prop (CSSOM, allowed by `style-src 'self'`). The stored text is never placed into styles, classes or markup.
- **When OVC writes:** at drag release, on each key step, each menu choice and each reset, and only when the value changes. It never writes while dragging, on a resize or because of a clamp.
- There is no `storage` listener; another tab sees a change at its next load.

### 2. Refused writes, for every key, with a kind-only diagnostic

- `browserPreferenceStore.write` catches a `DOMException` named `QuotaExceededError` or `SecurityError`.
- It keeps the value in an in-memory overlay that `read` consults first for this store instance, that is, for the open document.
- Once per store instance (one per document) per error name, it calls `console.error('preference_write_refused', error.name)`, the error form every precedent uses.
  - The set of names already logged belongs to the store instance, not to the module.
  - It never logs the key, the value or the stored data.
  - Spies on `console` are forbidden by the no-mocks rule, so Playwright tests 15 and 40 are the evidence of the text and of the single log.
- Any other error is rethrown (fail fast).
- `write` still returns `void`, and the handling is identical for all five keys.
- A later accepted write of a key removes its overlay entry.
- This is not a silent fallback: the value applies, and the failure is reported by its kind, following the `language_load_failed` precedent.
- The user sees no notice; the value applies until reload (see Owner decisions).

### 3. The sidebar's widths and the page cap

- **Saved width:** S comes from `ovc.sidebarWidth`, read once at frame mount. **Effective width** = S.
- The expanded sidebar exists only from 1280 px, which always leaves at least 1280 − 320 − 112 = 848 px of content, so no responsive clamp is needed.
- The frame root carries `--sidebar-width: Spx`. Every consumer is a static arbitrary-value class on a descendant, so the variable resolves where it is set (the `@theme` trap above):
  - the `aside` gets `w-(--sidebar-width)` (expanded) or `w-rail`;
  - the content wrapper gets `ps-(--sidebar-width)` or `ps-(--container-rail)`;
  - `main`'s rail cap becomes `max-w-[calc(var(--container-page)-var(--container-rail)+var(--sidebar-width))]`, replacing `max-w-page-rail`, and the `--container-page-rail` token is removed.
- **Page cap:** the expanded cap stays 1232 px (`max-w-page`). The rail cap is 1168 + S: 1400 at the default, 1336 at 200 and 1488 at 320.
  - **R1a's equal-speed condition holds:** collapsing from S shrinks the padding by S − 64 and grows the cap by S − 64.
- **Separator changes are not animated.** Any separator change sets `data-panel-resizing` on the frame root. A CSS rule removes the transitions of `width`, `padding-inline-start` and `max-width` there:
  - during a drag, for its whole length;
  - after a key, menu or reset change, until two animation frames after the commit.

  Collapse and expand keep the 200 ms motion; under `prefers-reduced-motion` they have none, unchanged.
- **During a drag** the separator writes `--sidebar-width` and its own `aria-valuenow` through refs, at most once per animation frame, and does not re-render the page. React state and storage are committed on release.
- **Account menu.** The expanded sidebar's account menu uses fixed positioning anchored under its button, like the rail's, so a 224 px menu never overflows a 200 px sidebar. The account menu gets a `fixed` prop that the `aside` sets in both the rail and the expanded sidebar; the overlays do not set it (next bullet). With `fixed` set:
  - the menu closes when the sidebar's scrolling box scrolls, because the condition at `Sidebar.tsx:215` changes from `rail ? … : null` to `fixed ? … : null`;
  - it also closes on a window resize, because a fixed menu would otherwise detach from its button; the resize listener is added only when `fixed` is set.

  **When it closes that way with focus inside it, focus moves to the account button** with a plain `focus()`, not `preventScroll`: after a scroll the button is usually out of view, and the browser must scroll it back into view. This applies to the rail and the expanded sidebar alike, and also fixes the rail's existing gap. `navigation.md` records it, and tests 20–22 assert it.
- **The overlays keep today's account menu.** The interim and automatic-rail overlays render `Sidebar` without `rail` (`SignedInFrame.tsx:353`) inside a 232 px modal dialog.
  - They do not set `fixed`, so in the overlays the menu stays absolutely placed inside the overlay's scrolling box and moves with it.
  - It gets no closing on scroll or resize; an overlay unmounts on any form change anyway.
  - The rendered review checks the overlay's menu at 232 px.

- **Rename:** the existing boolean `savedSidebarWidth` (`SignedInFrame.tsx:206`, the 1280 px media query) becomes `savedFormApplies`, so it is not confused with the new width.

### 4. Where the sidebar separator exists, and its focus

- The separator exists only on the expanded sidebar from 1280 px. It is the last child of the `aside`, outside the sidebar's scrolling box.
- It does not exist on the rail, the automatic rail, either overlay or the phone frame.
- The separator **and its width menu's container** carry `data-frame-control="sidebarToggle"`. The R1a frame-switch hook therefore moves focus from the separator, or from a width-menu button, to:
  - "Expand sidebar" when narrowing across 1280 px;
  - the interim "Show sidebar" when narrowing below 1024 px.

### 5. The chat list's widths and one-pane Messages

- **Available width** A is the content-box width of the Messages layout element.
- **Pane choice** is `paneLayout(A, frame)` in `panelWidths.ts`. It returns two panes when the frame is not the phone frame and A ≥ 280 + 480 = 760; otherwise one pane.
- **Where A comes from:** a new `ElementWidthsContext` in `app/context.ts` provides it:
  - its default value is a small `observedElementWidths` defined in `app/context.ts`, and therefore in the entry (about 0.2 KB; only Messages uses it):
    - it reads `contentRect.width` from a `ResizeObserver`, with a first reading in a layout effect;
    - it guards `typeof ResizeObserver === 'undefined'` as `PhoneFrame.tsx:209` does, taking only the first reading when the observer is missing (jsdom; every supported browser has it);
  - `fixedElementWidths(px)` is for component tests.

  - **Unmeasured state.** The source's value is a number or `unmeasured` until its first reading. While it is `unmeasured`, `paneLayout` falls back to the frame's own choice: one pane on the phone frame, two panes from 768 px.
  - The source is read through `useSyncExternalStore`, so a flip of the pane choice commits synchronously, before paint.
  - The pane-switch hook ignores the change from `unmeasured` to the first measured value, so a first reading never moves focus.

  That fixed source is not a fake checked by shared contract tests, and jsdom cannot run the observer. ADR-0009 item 16 and one `AGENTS.md` sentence in this change cover it (wording under Contracts), together with the existing media-query sources.

  The shared case table `paneLayoutCases` is supporting evidence only, not the contract. Vitest checks it by calling the pure `paneLayout(A, frame)` directly; Playwright checks it at real window widths (test 35).
- **The list column is CSS.** The grid column is `clamp(280px, min(var(--chat-list-width), 100% - 480px), 480px)` as a static arbitrary-value class, from 768 px. It replaces the interim frame's equal halves and 24 px gap and the desktop-only `--container-aside` column.
  - A window resize or the 200 ms collapse resizes the list without a React render.
  - React renders only when the pane choice flips, and the separator re-renders its own ARIA values as A changes.
- **Effective list width** = min(Lₛ, A − 480), never below 280, where Lₛ is `ovc.chatListWidth`. This is computed in `panelWidths.ts` for ARIA and steps.
  - The clamp never rewrites Lₛ.
  - A user change saves the new effective value.
- **Measured pane box.** L, the list pane's width, is its border box: a new outer wrapper carries the list's 16 px end padding and 1 px border, and the scroller moves inside it. The scroller's classic scrollbar therefore no longer sits under the separator's hit area.
- **Conversation pane:**
  - its start padding becomes 28 px (from 24) in two-pane mode;
  - its 480 px minimum includes that padding;
  - window thresholds with today's paddings: the interim frame goes to one pane below 824 px; the rail and the expanded sidebar never reach the minima, at 936 px and S + 872 ≤ 1192 px, both below where those forms show.
- **The list separator** exists whenever two panes show. It sits between the panes, outside the scroller.
  - `aria-valuemin` = 280, `aria-valuemax` = min(480, A − 480), `aria-valuenow` = the effective width.
- **The list pane stays mounted** at the same element position and key across every pane switch, so its search term, filter and pagination survive.
  - Today `MessagesPage.tsx:143–144` unmounts it.
  - From 768 px, R1b instead hides it with the `hidden` attribute whenever one pane shows a conversation.
  - **On the phone frame (below 768 px) the list stays unmounted, as today.** This avoids an extra channel-list fetch and live refetches on phones, and leaves the phone tests unchanged. Crossing 768 px therefore remounts the list, as it does today, and its search term is not kept across that crossing.
  - `hidden` gives `display: none`, because Tailwind's preflight rule for `[hidden]` overrides display utilities. The pane therefore leaves the tab order and the accessibility tree.
  - In one-pane mode the grid has a single column.
  - Test 30 asserts that the pane is hidden: it carries the `hidden` attribute (`toBeHidden()`) and has no client rects. Test 43 asserts that Shift+Tab from Back does not reach a list control.
- **One pane with no conversation open** shows the list.
- **One pane with a conversation open** shows the conversation inside the frame, with Back to the list at the start of the conversation's header row, before its level-2 heading.
  - Only the phone frame hides its bars on the conversation screen, as today.
  - The page heading keeps its two-pane treatment at that width: visible below 1024 px, visually hidden from 1024 px.
  - The window-tall block of "From 768 px" applies.
  - The conversation keeps its element position and key, so draft, scroll anchor, uploads and read tracking survive every switch.
- **Conversation's flags are split.** `Conversation` takes `phone` explicitly, from `phoneLayoutQuery`, for:
  - Enter-to-send;
  - the members disclosure;
  - link size;
  - the hint;
  - the phone header's collapsed presence;
  - the safe area.

  Separately, it takes `back` to render the link. So one-pane mode at 768–823 px keeps computer behaviour: Enter sends, Shift+Enter breaks a line, and the hint shows.
- **Focus when panes switch.** One owner: `MessagesPage`'s pane-switch hook replaces both `useFocusHeadingWhenLayoutDropsFocus` and Conversation's hook at `:1006–1012`, which is removed.
  - Like `useFrameSwitchFocus`, it records on every `focusin` which part held focus:
    - `list` for the list pane wrapper and its descendants, the list separator and the list width menu;
    - `back`;
    - `conversation`;
    - other.
  - It runs in a layout effect when the pane choice flips (the 768 px phone switch included), before paint.
  - **Lost focus** means that `document.activeElement` is `body`, is disconnected, lies inside the pane the switch hid, or has `getClientRects().length === 0`. A hidden pane keeps its focused element connected, so the last two conditions are needed; `SignedInFrame.tsx:175–178` checks only `body` and disconnection.
  - It acts only on its own records (`list`, `back`, `conversation`). Focus recorded as other (the sidebar separator, any frame control) is left to the frame hook, so the two hooks never both move focus.
  - The rules:
  - **Two → one pane, conversation open:** focus that was in the list pane (a row, a filter, the search field, Show more, the list separator or its width menu) moves to Back to the list. Focus in the conversation stays.
  - **Two → one pane, no conversation:** the list stays. Focus on the list separator or its width menu moves to the pressed chat filter button.
  - **One → two panes:** focus on Back moves to:
    1. the open chat's row, when the list shows it;
    2. otherwise the conversation's heading;
    3. when there is no conversation heading (the channel is loading, has failed or is not found), `main h1`, as `MessagesPage.test.tsx:900` keeps.

    Focus in the conversation stays.
  - Lost focus in the `conversation` record goes to the conversation's heading when a conversation is open, otherwise to `main h1`.
  - The sidebar separator keeps focus while it remains. When it disappears, the frame hook moves its focus (decision 4), on Messages too (test 41).
  - Every move uses `focus({ preventScroll: true })`, so the page does not jump, with one exception: the chat row.
    - While the list scroller is shown, the hook keeps its last `scrollTop` (updated on scroll).
    - Hiding the list resets the scroller to 0, so when two panes return the same layout effect first restores the saved `scrollTop`, then moves focus to the row, then calls `scrollIntoView({ block: 'nearest' })` on it.
    - Test 33 arranges the open chat below the list's first screen and asserts `toBeInViewport()` on the focused row.
  - jsdom returns no client rects, so the rules under which focus stays where it is (focus in the conversation, the sidebar separator) are proven only in Playwright.

### 6. The separator component (`frontend/src/components/frame/PanelSeparator.tsx`)

#### ARIA

- `role="separator"`, `tabIndex={0}`, `aria-orientation="vertical"`.
- `aria-valuemin`, `aria-valuemax` and `aria-valuenow` are integer CSS pixels.
- `aria-valuetext` is "{n} pixels" / «пикселей: {n}».
- `aria-controls` points to the panel's id.
- `aria-label` is "Sidebar width" / «Ширина боковой панели» or "Chat list width" / «Ширина списка чатов».

#### Targets (tokens.md:41 met)

- The hit area is invisible and lies outside both neighbouring scrollers.
- **Sidebar separator:** the hit area starts at the border and extends 28 px into the page's start padding with a fine pointer, 44 px with a coarse pointer. The page's padding is 56 px, so no page target is covered.
- **List separator:** the hit area covers the list's 16 px end padding plus 12 px of the conversation's 28 px start padding (28 px total) with a fine pointer from 1024 px. Below 1024 px or with a coarse pointer it covers 16 + 28 px (44 px total).
- The drawn parts are centred on the border: a 4 px accent line and a 12 × 32 px grip (from `panels.html`). They show on hover, on `:focus-visible` and while dragging, and are always visible with a coarse pointer.
- `cursor: col-resize`, `touch-action: none`.

#### Hover hint

- With a fine pointer, an `aria-hidden` tooltip appears beside the pointer: "Drag to change the width · click for options · double-click for the default" / «Потяните, чтобы изменить ширину · щелчок — меню · двойной щелчок — по умолчанию».
- `Esc` dismisses it, and it hides when a drag starts.

#### Drag

- A primary-button pointer down calls `setPointerCapture`, which keeps the drag working over the lesson room's iframe.
- A move beyond 3 px starts a drag: width = start + horizontal delta, rounded and clamped. A width badge "{n} px" (`aria-hidden`) follows the border.
- Release commits the width and writes it.
- `Esc`, `pointercancel` or `lostpointercapture` before release restore the start width and write nothing.
- `select-none` is on the frame root while dragging.

#### Click menu

- The menu opens on the `click` event of a pointer interaction that did not become a drag; a drag sets a flag that suppresses the click that follows it.
- Focus is on the separator, because a click focuses it. Opening moves no focus.
- The menu follows the separator in document order, so Tab reaches it.
- It is a `role="group"` named by the separator's name, placed beside the separator within the window at the position where it opened. It stays there while Narrower and Wider move the separator.
- Its buttons use the shared menu-item size: 44 px tall, 32 px with a fine pointer from 1024 px.
  - "Narrower" / «Уже» (−16) and "Wider" / «Шире» (+16) keep the menu open with focus on the pressed button, and are `aria-disabled` at their limit.
  - "Default width" / «Ширина по умолчанию» closes the menu onto the separator.
- `Esc` closes the menu and returns focus to the separator. A pointer outside, or Tab leaving the menu, closes it without moving focus.
- It closes when its separator unmounts, and focus follows decisions 4 and 5.
- It also closes on a window resize, because the CSS clamp can move the list separator away from it. When focus was inside it, focus returns to the separator (test 36).
- **Recorded departure from the shared menu rule:** `role="separator"` does not support `aria-expanded` or `aria-haspopup`, so the open state is not on the trigger. It is exposed by the named group that appears right after the separator in reading order. `navigation.md` and `pages.md` record this.

#### Double click

- A click with `event.detail === 2` closes the menu that the first click opened and resets the width, with focus staying on the separator.
- The brief open-and-close is accepted; the rendered review judges it.

#### Keyboard

- ArrowLeft −16 and ArrowRight +16, clamped.
- Home selects the minimum; End selects the maximum (for the list, the effective one).
- Enter resets to the default.
- Each change is unanimated and written.
- Other keys keep their default behaviour.
- OVC's languages are left-to-right only.

### 7. Rail tooltips on keyboard focus only under `:focus-visible` (the row "a rail control focused by the frame itself shows its tooltip")

Superseded on 2026-11-29: the focus tooltip follows the input-modality tracker described under "Divergence approved during implementation", not `:focus-visible`.

- The Expand control's tip handlers move from the wrapping `div` (`Sidebar.tsx:405`) onto the button itself. The button is built in `SignedInFrame.tsx:345–362` and passed as `footerAction` (`:374`), so `Sidebar`'s prop becomes `footerAction?: (tipProps: RailTipProps) => ReactNode`, with `RailTipProps` (`Sidebar.tsx:45`) exported; `SignedInFrame` spreads `tipProps` onto the button it renders, with no `cloneElement`.
- Every rail control's focus handler then shows its tooltip only when `event.target` is an `Element` matching `:focus-visible`. Hover still shows it.
- While the automatic-rail overlay is open, Expand's `aria-expanded="true"` suppresses its tooltip, through the same `expanded()` check R1a applies to every control.
- The new test 37, "Tab to Expand sidebar on the rail shows its tooltip", runs in all three projects, so tests 23 and 24 cannot pass merely because the check never matches.
- Three existing tests in `accessibility.spec.ts` reach a tooltip through `.focus()` after the mouse click inside `openCollapsedRail`, so they are rewritten:
  - **`:497` keyboard focus:** Arrange focuses the account button and presses Escape to dismiss its tooltip; the Act presses Tab to "Сегодня"; the assertion is the tooltip text.
  - **`:505` Escape dismisses:** Arrange reaches "Расписание" with two Tabs from the account button, the keyboard path, and waits for the tooltip; the Act is Escape.
  - **`:517` T-14 account tooltip:** the Act hovers the account button instead, a pointer path that is unchanged by the rule; the literal-text assertions stay.

### 8. Texts

**Global language chunk:**

- `frame.sidebarWidth`
- `frame.panelWidthValue`
- `frame.panelNarrower`
- `frame.panelWider`
- `frame.panelDefaultWidth`
- `frame.panelHint`
- `frame.panelWidthBadge` ("{{count}} px")

**Messages feature texts (lazy):** `chatListWidth`.

These add about 0.35 KB per language chunk.

## Open points of the reference study and their answers

| Open point | Answer |
|---|---|
| Rail shortcut | None (decided with R1a) |
| Keyboard reset; Enter on the sidebar separator | Enter resets; no collapse |
| WCAG 2.5.7 single-pointer path | Click menu |
| Hit area against 28/44 px targets; coarse pointers | 28/44 px invisible hit areas outside the scrollers (decision 6); coarse pointers get the 44 px hit areas and an always-visible grip |
| Value and spoken text; names | Pixels, `aria-valuetext`, the names in decision 6 |
| Rail tooltips as names, spoken counts, automatic-rail expand, the 1280 px crossing | Settled by R1a |
| Collapse without jumps in Messages | Equal-speed cap (decision 3); the CSS list column and stable conversation (decision 5) |
| Key names, schema, invalid values | Decision 1 |

## Interactions with other changes

- **R7b (homework builder, plan not yet approved)** chooses three columns from the measured content width.
  - At 1280 px, a 320 px sidebar leaves 848 px of content, against 936 px at the default, and a drag changes that width every frame.
  - R7b merges before R1b, so R1b checks the merged builder: at 1280 px with a 320 px sidebar, and during a sidebar drag, the builder's column choice must follow its own container and keep its editors mounted, with no lost draft or focus.
  - The rendered review checks this, and the implementing agent reads the builder's code.
  - If the builder measures the window instead, R1b records a known-limitations row carried to a named follow-up rather than changing the builder.
  - R1b changes nothing in the builder.
- **The Students controls-row row of the known limitations (FIN).** R1b's commit appends to it:
  - At 1280 px without groups, the row's headroom is about 89 px at 232, about 121 px at 200 and about 1 px at 320.
  - With groups, it has about 13 px from roughly 1427 to 1440 px, so any sidebar of 246 px or wider wraps it there.
  - End-to-end tests run at the default width, so the existing join-requests test is unaffected.
- **R3a/R3b (merged).** Channel rows fit a 280 px list. Since 280 px is the list's border box, rows get about 263 px. The rendered review checks them.

## Contracts, documents and threat model

All wording below is marked pending owner review.

- **`knowledge/design/web/navigation.md`, Frames:**
  - adjustable width: 200–320, default 232, saved per browser in `ovc.sidebarWidth`, any other value meaning 232;
  - the separator, its menu, keys, reset and drag cancellation;
  - the recorded departure from the menu rule;
  - overlays stay 232 px;
  - the cap rule;
  - resizing is not animated;
  - focus moves from the separator and its menu at frame switches;
  - the expanded account menu's placement and when it closes, and that a scroll or resize close with focus inside the menu moves focus to the account button, in both forms; the overlays' account menu is unchanged;
  - tooltips show on keyboard focus only when focus is visible.
- **`knowledge/design/web/tokens.md`:**
  - layout widths: the sidebar 200–320 / 232; the chat list 280–480 / 340; the rail cap of 1168 px plus the width, with `--container-page-rail` removed; the conversation's 28 px start padding in two-pane mode; the separator hit areas (28/44 px), the 4 px line and the 12 × 32 px grip;
  - Messages no longer uses `--container-aside`;
  - Motion: separator changes are not animated.
- **`knowledge/design/web/states.md`:** a new "Panel separators" table.
- **`knowledge/design/web/pages.md`, Messages:**
  - "Computer layout": the resizable list from 768 px;
  - "From 768 px": the one-pane rule and the placement of Back and the heading;
  - "Sidebar";
  - "Focus": the pane-switch rules, with the fallback chain of decision 5;
  - "Phone": both sentences that send focus from Back to the conversation's heading when the window crosses 768 px are amended to the chain of decision 5; the bullet also says that below 768 px the list is not mounted while a conversation is shown, as today;
  - Shared behavior: one sentence recording the separator menu's departure.
- **`docs/threat-model.md` T-37** (its `<date>` placeholders become R1b's merge date). R1a's sentence is amended in place. The R1a marker is kept, and an R1b marker and "since nothing clears them" are added:
  > OVC writes only closed-set or bounded presentation values to the preference keys: theme, language, the sidebar's form (`ovc.sidebar`, `shown` or `hidden`), the sidebar's width (`ovc.sidebarWidth`, a whole number of pixels from 200 to 320 written as three decimal digits without sign, leading zero, unit or space) and the chat list's width (`ovc.chatListWidth`, the same form from 280 to 480); never identifiers, names, counts or content. Every width is written through one serializer that accepts only a bounded whole number. OVC reads any other stored value, including any width value longer than three characters, as the default without rewriting it, and applies a width only as a number it parsed itself, never as stored text. A write the browser refuses for lack of space or by policy keeps the value for the open page only, is not retried and is logged by its error kind only, never with the value; any other storage error is not caught. The keys survive sign-out and account change, since nothing clears them. A Playwright test asserts the sign-out case after collapsing the sidebar to its rail and after resizing both panels: only the known keys remain and the widths match this form. Residual, accepted: on a shared browser the next person sees the last account's language, theme, sidebar form and panel widths, which name no account and hold no account data (added 2026-11-29 with change R1a of the visual redesign plan and amended <date> with redesign R1b, pending owner review).

  Status line: "T-37 amended <date> by redesign R1b with the panel width keys, their form, invalid values and logged refused writes, pending owner review."
- **`knowledge/reviews/slice-10-known-limitations.md`:** the rows "a rail control focused by the frame itself shows its tooltip" and "No test scrolls the computer rail" are marked fixed by this change, with their tests; the Students controls-row row gets the note above.
- **Fixed layout sources in component tests**, written in this change and marked pending owner review:
  - **`docs/decisions/0009-owner-approved-exceptions-and-visibility.md`, new item 16:**
    > **Component tests may use fixed layout sources** (decided by the project owner on 2026-11-29, wording pending owner review). In Vitest component tests under jsdom, which has no layout, a test may pass fixed or test-switched values to `MediaQueriesContext` or `ElementWidthsContext`, for example `fixedMediaQueries`, `switchableMediaQueries`, `fixedElementWidths` or a source defined inline in the test. Such values replace only what the browser would measure (which media queries match, an element's width) and are selected through the context, never by patching. They are not checked by shared contract tests, because the production sources need a real layout engine; Playwright tests cover the production sources at real window sizes instead, among them the pane-layout cases of Messages. This permits no other replaced behaviour, no value passed outside these two contexts and no use in Playwright tests.
    - The ADR's "Reviewed:" line gains "item 16 decided by the project owner on 2026-11-29, wording pending owner review".
    - Its "Where it is applied" list gains "[Testing](../../AGENTS.md#testing) and the frontend component tests that pass values to `MediaQueriesContext` or `ElementWidthsContext` (item 16), [threat model](../../docs/threat-model.md) (T-41)".
  - **`AGENTS.md`, Testing, the "Fakes are the only test doubles" bullet**, one sentence:
    > In Vitest component tests under jsdom, a test may pass fixed or test-switched values to `MediaQueriesContext` or `ElementWidthsContext` without shared contract tests, as [ADR-0009](../../docs/decisions/0009-owner-approved-exceptions-and-visibility.md) item 16 lists (decided by the owner on 2026-11-29, pending owner review).
  - **`docs/threat-model.md` T-41** gains:
    > Component tests may pass fixed or test-switched layout values to the frontend's two layout contexts ([ADR-0009](../../docs/decisions/0009-owner-approved-exceptions-and-visibility.md) item 16). Residual, accepted: no lint limits these sources; review alone keeps them to the two contexts (added 2026-11-29 with redesign R1b, pending owner review).

    The status line gains "T-41 amended 2026-11-29 by redesign R1b with ADR-0009 item 16, pending owner review", next to T-37's.
- **This plan** is committed as `knowledge/plans/r1b-panel-resizing.md`.
- **No change to:** API, backend, CSP, headers or dependencies.
- **Observability:** one new browser diagnostic, `console.error('preference_write_refused', <error name>)`, at most once per document per error name, carrying no value. The frontend logs nothing else about layout. No server event is added.

## Tier, security trigger and threats

**Tier: standard.**

**Security trigger: met.** It also changes verification policy (ADR-0009, `AGENTS.md`, T-41). R1b adds two persisted browser preferences that survive sign-out and account change (T-37), and changes how every preference write fails. Stored values can be planted by any script on the origin, and they reach CSS. They are bounded by:

- the grammar with the length check first;
- the single serializer;
- parsed numbers only;
- reads that never write;
- catching only the two named exceptions;
- a diagnostic that carries only the error kind.

**Threats:**

| Threat | Status | Reason |
|---|---|---|
| T-37 | Affected, amended | Above |
| T-14 | Examined, not affected | Fixed texts only. The account-name tooltip keeps its literal-text test through hover. |
| T-18 | Examined, not affected | No request. The refused-write log carries only the event and the error kind. |
| T-19 | Not affected | No secret is touched. |
| T-16 | Not affected | Pointer capture does not touch the room iframe. |

Account change still passes through the signed-out state.

**Readiness reviews:** a standard and a security-profile reviewer over the complete diff, with the readiness report's Rendered-screen review section as items to check.

## Files and order of work

1. **`frontend/src/lib/preferences/store.ts`:** keys, refused writes and the diagnostic. New file `store.test.tsx`.
2. **`frontend/src/components/frame/panelWidths.ts`:** grammar, `PanelWidth`, `boundedWidth`, `serializedWidth`, steps, `effectiveListWidth`, `paneLayout` and `paneLayoutCases`. New file `panelWidths.test.ts` (node). The intricate saved-versus-effective logic justifies unit tests, as the redesign plan allows.
3. **`frontend/src/components/frame/PanelSeparator.tsx`**, with texts in `lib/i18n/en.ts` and `ru.ts`.
4. **The frame:**
   - `SignedInFrame.tsx`: the width variable, the resizing flag, the separator and the cap class;
   - `Sidebar.tsx`: the account menu's placement, scroll and resize closing, and `:focus-visible` tooltips;
   - `styles.css`: remove `--container-page-rail`, add the resizing rule and the separator tokens;
   - `SignedInFrame.test.tsx`.
5. **Messages:**
   - `app/context.ts`: `ElementWidthsContext`;
   - `features/messages/MessagesPage.tsx`: the pane choice, the list wrapper and column, the separator and the single focus hook;
   - `features/messages/Conversation.tsx`: explicit `phone`, `back` in the header row, its focus hook removed;
   - `texts.en.ts`, `texts.ru.ts`, `translations.ts`;
   - `MessagesPage.test.tsx`: the existing tests get `fixedElementWidths(1000)`.
6. **End-to-end:**
   - new `frontend/e2e/preferences.ts` exporting `knownPreferenceKeys`, imported at the nine call sites in the four files;
   - `desktop-layout.spec.ts`, `accessibility.spec.ts`, `messages.spec.ts`, `session.spec.ts`;
   - the first `change` dispatch after the first separator tests, to measure the entry and per-test times early.
7. **Documents:** `navigation.md`, `tokens.md`, `states.md`, `pages.md`, `docs/threat-model.md` (T-37 and T-41), the known-limitations rows, this plan, `docs/decisions/0009-owner-approved-exceptions-and-visibility.md` and `AGENTS.md`.
8. **Rendered-screen review**, then the full `change` dispatch, then the readiness reviews.

## Tests (named; Arrange–Act–Assert, one Act each; no mocks)

### Vitest

#### `lib/preferences/store.test.tsx`

The shared contract runs against `memoryPreferenceStore()` and `browserPreferenceStore(window.localStorage)`, for each of the five keys:

- "a written {key} value reads back";
- "a missing {key} reads as null";
- "writing {key} leaves the other keys unchanged".

Browser store only:

- "a write of {key} that the full storage refuses reads back in this document, leaves the storage unchanged and throws nothing". Arrange fills jsdom's real `localStorage` to its quota.
- "a later accepted write of {key} replaces the refused value".

#### `components/frame/panelWidths.test.ts`

- "a stored width outside the form or the range reads as the default" (`it.each` over decision 1's rejected values and a 4,000,000-character string);
- "a stored width inside the range reads as that width";
- "every serialized width of both ranges matches the read form and reads back unchanged";
- "serializing a width outside its range throws";
- "a step past a limit stops at the limit";
- "the effective chat list width never exceeds the available width minus 480 and never falls below 280";
- "the pane layout follows each shared case" (`it.each` over `paneLayoutCases`, calling the pure `paneLayout(A, frame)` directly, since this file runs in node);
- "the rail cap grows by the sidebar width minus 64" (every S from 200 to 320).

#### `components/frame/SignedInFrame.test.tsx`

Stored values are seeded through `renderFrame`, and focus is asserted with `document.activeElement`. No pointer-down events are fired here, since jsdom lacks pointer capture:

- "a stored sidebar width of 280 gives the frame a 280 px sidebar width";
- "an invalid stored sidebar width gives the frame the 232 px default" (`it.each`);
- "with storage unavailable the sidebar width still changes and reads back" (the memory store that `availablePreferenceStore` returns on `SecurityError`);
- "the sidebar separator is named, vertical and exposes 200, 320 and its current value";
- "ArrowRight on the sidebar separator widens it by 16 px, saves the width and keeps focus on it";
- "Home on the sidebar separator selects 200 px";
- "End on the sidebar separator selects 320 px";
- "Enter on the sidebar separator resets it to 232 px and saves the width";
- "ArrowLeft at 200 px writes nothing";
- "a click on the sidebar separator opens the width menu and keeps focus on the separator";
- "Wider in the width menu widens by 16 px and keeps focus on Wider";
- "Default width in the width menu resets the width and returns focus to the separator";
- "Escape in the width menu closes it and returns focus to the separator";
- "Narrower in the width menu is unavailable at 200 px";
- "the rail and the automatic-rail overlay have no sidebar separator".

#### `features/messages/MessagesPage.test.tsx`

- "with a conversation open below 760 px of available width Messages shows the conversation with Back to the list in its header row";
- "the chat list separator exposes 280 and the largest width the available width allows".

### Playwright (Russian unless stated; 1440 × 900 unless stated)

Test numbers are stable, because criteria and decisions cite them. Each test is listed under the file it belongs to, so the numbers are not consecutive within a file. Test 38 runs in all three projects, like every test here.

**`desktop-layout.spec.ts`, describe "panel limits and reset"** (redesign section 8, item 3):

- **Test 1.** "dragging the sidebar separator to 300 px widens the sidebar and the page start and saves 300"
- **Test 2.** "dragging the sidebar separator past 320 px stops at 320 px"
- **Test 3.** "Escape during a drag restores the sidebar width and saves nothing" (a real pointer down and move in Arrange)
- **Test 4.** "a pointercancel during a drag restores the sidebar width and saves nothing" (Arrange records the drag's `pointerId` with a page listener; the Act dispatches a real `PointerEvent('pointercancel')` with it on the separator)
- **Test 5.** "losing pointer capture during a drag restores the sidebar width and saves nothing" (the Act calls the real `releasePointerCapture`, which fires a real `lostpointercapture`)
- **Test 6.** "a double click on the sidebar separator resets it to 232 px" (stored 300)
- **Test 7.** "a click on the sidebar separator opens the width menu beside it, inside the window, with focus on the separator"
- **Test 8.** "Wider in the width menu moves the separator while the menu stays where it opened"
- **Test 9.** "an arrow key step changes the sidebar width at once, without animation" (the width is read without polling)
- **Test 10.** "with a stored 300 px sidebar at 1920 px the page starts at 300 px and keeps its 1232 px cap"
- **Test 11.** "collapsing a 300 px sidebar at 1920 px gives the page a 1468 px cap and animates width, padding and cap together over 0.2 s"
- **Test 12.** "narrowing across 1280 px moves focus from the sidebar separator to Expand sidebar" (tests 12–14 run on Today)
- **Test 13.** "narrowing from 1440 to 800 px moves focus from the sidebar separator to Show sidebar"
- **Test 14.** "narrowing across 1280 px with focus in the width menu moves focus to Expand sidebar"
- **Test 15.** "a sidebar width that the full storage refuses still applies, raises no page error and logs its error kind once" (Arrange fills `localStorage` to its quota with a test key and declares exactly one `expectConsoleError('preference_write_refused QuotaExceededError')`; the Act presses ArrowRight once; a log with any other text fails the test; in each browser)
- **Test 16.** "with a 200 px sidebar the account menu opens fully and the sidebar does not scroll sideways"
- **Test 40.** "a second refused width write in the same page logs nothing" (Arrange makes the first refused step with its one expected error; the Act presses ArrowRight; the width is 264 px, and the diagnostics fail on any further error)
- **Test 41.** "on Messages with a conversation open, narrowing from 1440 to 800 px moves focus from the sidebar separator to Show sidebar" (the frame hook moves it, not the Messages hook)

#### `accessibility.spec.ts`

- **Test 17.** "the sidebar separator's handle appears on hover"
- **Test 18.** "the sidebar separator's handle appears on keyboard focus" (Tab in the Act)
- **Test 19.** "scrolling the rail hides its tooltip" (a 1440 × 360 window; the row "No test scrolls the computer rail")
- **Test 20.** "scrolling the rail with focus in its account menu closes it and moves focus to the account button" (row "No test scrolls the computer rail"; Settings in the menu focused in Arrange; `toBeInViewport()` on the button; `toBeFocused`)
- **Test 21.** "scrolling the expanded sidebar with focus in its account menu closes it and moves focus to the account button" (1440 × 360; `toBeFocused` and `toBeInViewport()` on the button)
- **Test 22.** "resizing the window with focus in the expanded sidebar's account menu closes it and moves focus to the account button" (1440 → 1300 px, so the expanded sidebar stays)
- **Test 23.** "after a click on Collapse sidebar the focused Expand sidebar shows no tooltip" (the row "a rail control focused by the frame itself shows its tooltip")
- **Test 24.** "a click outside the automatic-rail overlay returns focus to Expand sidebar without its tooltip" (the row "a rail control focused by the frame itself shows its tooltip")
- **Test 37.** "Tab to Expand sidebar on the rail shows its tooltip" (all three projects)

Rewritten in the same file: `:497`, `:505` and `:517`, as decision 7 describes. R1a's reduced-motion test at `:528` is unchanged and still passes with a custom width: separator changes are never animated, and the collapse transitions are removed under reduced motion whatever the width.

#### `messages.spec.ts`, describe "Messages panes"

- **Test 25.** "dragging the chat list separator to 420 px widens the list and saves 420"
- **Test 26.** "a saved 480 px list narrows to fit the window and the saved width is unchanged" (1440 → 1280 px in the Act)
- **Test 27.** "End on the chat list separator selects the largest width the window allows" (asserts `aria-valuemax` and the width)
- **Test 28.** "a double click on the chat list separator resets it to 340 px"
- **Test 29.** "at 900 px the chat list separator widens the list to the largest width the window allows" (interim frame; ArrowRight to 356 px)
- **Test 30.** "narrowing below the panel minima shows the open conversation alone and keeps its draft, focus and scroll position" (900 → 800 px; the composer is focused with a draft in Arrange; the list wrapper has the `hidden` attribute and no client rects; a history at its end stays at its end)
- **Test 31.** "narrowing to one pane moves focus from the chat list separator to Back to the list"
- **Test 32.** "narrowing to one pane with no chat open moves focus from the chat list separator to the pressed filter"
- **Test 33.** "widening to two panes moves focus from Back to the list to the open chat's row" (the open chat lies below the list's first screen in Arrange; `toBeFocused` and `toBeInViewport()` on the row)
- **Test 34.** "Enter sends a message in one-pane Messages at 800 px", in `en-GB`
- **Test 35.** "the pane layout follows its shared case at a {width} px window" (one test per boundary case of `paneLayoutCases`, generated by a loop: 823 px for one pane, 824 px for two panes)
- **Test 36.** "resizing the window with focus in the chat list width menu closes it and returns focus to the separator"
- **Test 38.** "narrowing to one pane moves focus from a chat row to Back to the list" (focus on a row in Arrange; the search field follows the same `list` record)
- **Test 39.** "widening to two panes with the open chat not in the list moves focus from Back to the conversation heading" (the list filtered by a search term that excludes the open chat)
- **Test 42.** "narrowing to one pane moves focus from the search field to Back to the list" (the filter buttons follow the same `list` record as tests 38 and 31)
- **Test 43.** "in one-pane mode Shift+Tab from Back to the list does not reach a list control" (Arrange narrows to 800 px with a chat open and focuses Back; the Act is Shift+Tab; focus is outside the list wrapper)

#### Changed tests

- `session.spec.ts` "panel preferences contain no account data": Arrange also sets both widths by keyboard. The Act is the sign-out. It asserts the shared key list and that both widths match the grammar and their ranges.
- The nine key-list call sites import `knownPreferenceKeys` from `e2e/preferences.ts` (five keys).
- `messages.spec.ts:157–161,175`: the `focusAfterWidening` expectation stays the conversation heading. The test widens from 360 px, so crossing 768 px remounts the list, which does not show the open chat's row until its first page has loaded; the rule "One → two panes" in decision 5 therefore falls back to the conversation heading. Test 33 covers the row from 800 px, where the list stays mounted.
- `desktop-layout.spec.ts:1333` gains the assertion that the chat list is not shown at 800 px. Its height assertions (`scrollHeight − innerHeight` = 0, Send in view, an inner scroller) should hold in one-pane mode, and the first run confirms it.

#### Coverage of redesign section 8, item 3

- "panel limits and reset": tests 1–16, 40 and 41;
- "rail reflow preserves focus": R1a's tests plus 12–14;
- "panel preferences contain no account data": the session test.

The widths covered are 1920, 1440, 1280, 1024 (R1a), 900, 824, 823 and 800 px. At 360 px the existing sweeps apply unchanged.

#### E2E cost

- 43 numbered tests, of which test 35 generates two, so 44 new Playwright tests × 3 projects = 132 runs. Tests that seed and sign in take about 3–5 s, so about +400 to +660 s of serial time.
- With an even spread over the 12 e2e shards, that is about +33 to +55 s per shard. The projected full-gate execution time is the latest recorded `full` run's execution time plus about 33–55 s, since the e2e shards are the gate's longest jobs.
- If Playwright places a whole spec's additions in one shard, the worst case is the largest single-file addition, about 18 tests × 3–5 s, so up to about +90 s.
- The first `change` run measures real job times against the CI check budget of ADR-0026 as recorded then. If the projection exceeds it, tests share arrangements or merge where one Act allows. If it still exceeds it, the owner gets a multiple-choice question before merging.

## Bundle

- **Last known figure:** 177.1 KB of 184.0 KB, from CI run 46281897497 at `af18670`. It is not recorded in the repository and is not current, because commit `180fba1` added a frame import.
- **Estimate:** the entry grows by about +2.1 to +3.2 KB gzip:
  - the separator with drag, keys, menu and hint: about 1.4–2.0 KB;
  - the frame width state, the store overlay and the diagnostic: about 0.3–0.6 KB;
  - the global texts: about 0.35 KB;
  - `ElementWidthsContext` with its default `observedElementWidths`: about 0.2 KB, in the entry (`app/context.ts`), as decision 5 says.

  The Messages pane logic, the list separator wiring and their texts go in the lazy `messages` chunk.
- **Measurement:** the entry is re-measured on the `main` that holds R8 and R7b before implementation starts. The `change` run's `frontend-checks` measures it again, and the readiness report quotes that run with its parts.
- **Fallbacks:**
  - above 181.5 KB, the width menu and the hover hint load lazily on a separator's first hover, focus or pointer down;
  - above 183.0 KB, the owner gets a multiple-choice question before merging.

## Rendered-screen review

**Setup:** the local stack with synthetic data, in Russian, light and dark themes, with the skill `ui-design-review:ui-review` plus ovc-verify's manual checks. No remote service is used.

**Screens:**

- Today, Schedule week, Students, a student card, the Homework library, the builder, Settings, and the student's Home and Messages;
- Messages with a conversation, a draft and a long history;
- Messages in one-pane mode at 800 px, in its loading, failed and not-found states, plus a group chat with the members disclosure.

**Sidebar:**

- 200, 232 and 320 px at 1280 and 1920 px;
- hover, focus, drag (the badge), the open menu, and Narrower and Wider repeated with the menu staying put;
- the hover hint.

**List:**

- 280, 340 and 480 px at 1440 px;
- the clamp at 1280 px;
- 800 px (one pane: Back before the heading, Enter hint) and 900 px (two panes);
- 360 px, as a regression check.

**Also:**

- collapse with a 300 px sidebar on Schedule and Messages, for smoothness and equal speed;
- coarse-pointer emulation at 1280 px: the 44 px hit areas and the always-shown grip;
- with classic scrollbars (Firefox on Linux, macOS "always show scrollbars"): no hit area over the sidebar, list or history scrollbars;
- that no target lies under a hit area. During implementation, recheck how far sidebar items stop before the border and the list's 16 px padding.

## Change checks

**One CI `change` dispatch:**

`gh workflow run gate.yml --ref main -f sha=<commit> -f scope=change -f jobs=frontend-checks,docs-checks,backend-checks,backend-tests:1,backend-tests:2,backend-tests:3,e2e:1,e2e:2,e2e:3,e2e:4,e2e:5,e2e:6,e2e:7,e2e:8,e2e:9,e2e:10,e2e:11,e2e:12`

The job-list form follows the development guide's Continuous integration section at implementation time. The jobs cover:

- `frontend-checks`: typecheck, lint, format, unit tests, build, the class check and the bundle check;
- `e2e` and the backend test-control start-up, refusal and absence tests, because `frontend/e2e/` changes;
- `docs-checks`, including Gitleaks.

**Otherwise:**

- Nothing heavy runs on the laptop, apart from the local stack of the rendered-screen review in a slot the coordinator gives.
- The merge gate is the coordinator's CI `full` run.
- Checks not run are reported as deferred to the merge gate.

## Acceptance criteria

1. **Sidebar drag.** With `ovc.sidebarWidth` absent, after test 1's drag, `localStorage.getItem('ovc.sidebarWidth')` is exactly `'300'`, and the `aside` and the content's start padding are 300 px (tests 1, 10).
2. **Bounds and reset.**
   - No drag, key or menu choice produces a width outside 200–320 or 280–480 (tests 2, 27, 29 and the Vitest key and menu tests).
   - Double click and Enter reset the widths to 232 and 340 px (tests 6, 28, "Enter on the sidebar separator…").
3. **Grammar and drag cancellation.**
   - Every rejected stored string reads as the default and stays unchanged.
   - Every serialized width matches the read grammar (panelWidths tests).
   - Escape, `pointercancel` and lost capture restore the width and write nothing (tests 3–5).
4. **ARIA.** Both separators have `role="separator"`, `aria-orientation="vertical"`, integer values, `aria-valuetext` and the names in decision 6 (Vitest ARIA tests, test 27).
5. **Motion.**
   - An arrow step is unanimated (test 9).
   - Collapsing a 300 px sidebar at 1920 px ends with `main` at `min(clientWidth − 64, 1468)` and 0.2 s on all three properties (test 11).
6. **Focus.** Every focus rule of decisions 3 to 7 has a passing `toBeFocused` or `document.activeElement` test (tests 3, 7, 12–14, 18, 20–24, 30–33, 36–39, 41–43, the rewritten `:497` and `:505`, `MessagesPage.test.tsx:900` kept, and the Vitest menu tests).
7. **One pane.**
   - A conversation keeps its draft and focus across the switch, and its scroll position: an anchored message keeps its offset within 1 px, and a history at its end stays at its end (test 30).
   - In one-pane mode, Shift+Tab from Back does not reach the hidden list (test 43).
   - In one-pane mode at 800 px, Enter sends (test 34).
8. **Refused writes.**
   - A write that full storage refuses applies the width and raises no page error.
   - It logs exactly one `preference_write_refused QuotaExceededError` error, and a second refusal logs nothing, in Chromium, Firefox and WebKit (tests 15 and 40).
   - The store contract passes for all five keys.
9. **Storage after sign-out.**
   - After resizing and sign-out, only the five keys remain and the widths match the grammar (the session test).
   - `grep -c "'ovc\." frontend/src/lib/preferences/store.ts` prints 5.
   - `grep -rn "'ovc.sidebar', 'ovc.theme'" frontend/e2e/*.spec.ts` prints nothing.
10. **Carried rows.** The two rows carried from R1a are closed by tests 19, 20, 23, 24 and 37 and the rewritten tooltip tests.
11. **Bundle.** `frontend-checks` passes with the entry at most 184.0 KB, quoted with its parts.
12. **Documents.**
    - The documents carry the amendments above.
    - `grep -n 'ovc.sidebarWidth' docs/threat-model.md knowledge/design/web/navigation.md` finds both.
    - `grep -n 'error kind only' docs/threat-model.md` finds the T-37 amendment.
13. **Rendered review.** The rendered-screen review table covers every screen, state, width and theme listed above.

## Risks

- **Drag smoothness:** decision 3 updates only a CSS variable per frame; the rendered review checks Schedule and Messages.
- **`:focus-visible` heuristics differ by engine:** tests 18, 23, 24 and the rewritten tooltip tests run in all three projects. If WebKit differs, the owner gets a multiple-choice question before merging: accept the difference, or add an input-modality tracker.
- **Pane-switch focus:** one hook now owns every Messages switch, and removing Conversation's own hook changes code that existing tests exercise (`messages.spec.ts:111`). The hook keeps the conversation heading and `main h1` as last fallbacks.
- **The conversation's start padding grows by 4 px** in two-pane mode, so the list's scroller moves into a wrapper; layouts are checked in the rendered review.
- **The 480 px minimum includes padding,** so later padding changes move the window thresholds. The rule is computed from the measured width; tests 34 and 35 may then need new window widths.
- **Double click briefly flashes the menu;** the rendered review judges it.
- **A 246 px or wider sidebar** wraps the Students row in some windows (the Students controls-row row, FIN).
- **Two tabs** overwrite each other's saved width on their next change. This is accepted, as with `ovc.sidebar`.
- **The width source and the fakes rule:** the exception is a verification-policy change inside R1b, so its wording is approved by the owner before merging.
- **An engine may name the quota error differently**; test 15 then declares that engine's exact name, and the readiness report states it.

## Owner decisions

Decided by the owner on 2026-11-29:

- **Page cap when the sidebar width is custom.** R1a's equal-speed condition needs the cap to change by the width minus 64 px on collapse. The expanded cap stays 1232 px, and the rail cap is 1168 px plus the saved width (1400 px at the default). A wider sidebar never narrows a page on a large screen.
- **Refused preference writes.** There is no visible notice when the browser refuses a preference write: the choice applies until reload, as when storage is blocked entirely today. The kind-only console diagnostic is logged either way.
- **Focus on "Back to the list" when Messages returns to two panes.** Focus moves to the open chat's row in the list; when the list does not show that row, to the conversation's heading; when there is no conversation heading, to `main h1`. The existing test at `messages.spec.ts:157–161,175` keeps `main`'s conversation-heading expectation, because widening from below 768 px remounts the list without rows, so the rule falls back to the heading; test 33 covers the row from 800 px.
- **Separators with a coarse pointer** (a touch screen at 1024 px or wider). They are present, with 44 px hit areas and an always-visible grip; drag, the click menu and keys work as with a mouse.
- **Fixed layout sources in component tests.** `AGENTS.md` admits a fake only with contract tests shared with the production implementation, and jsdom has no layout, so the production media-query and element-width sources cannot run there; the existing `fixedMediaQueries` and `switchableMediaQueries` were already used without such tests or a recorded exception. A narrow owner-approved exception is recorded in this change as ADR-0009 item 16 plus one `AGENTS.md` sentence (wording under Contracts, pending owner review). It covers fixed layout sources (media queries and element widths) in jsdom component tests, the existing media-query fakes included. Playwright covers the production sources.
- **Order.** R1b touches the frame, so it is implemented only after R8 and R7b have merged.

## Divergence approved during implementation (2026-11-29)

The strict accessibility lint treats `separator` as a non-interactive role, so a focusable separator with key and click handlers, which this plan requires, cannot pass lint without a configuration change, and AGENTS.md forbids hiding the role or the tab stop from the linter. The owner approved on 2026-11-29: `frontend/eslint.config.ts` adds `separator` to the roles of `jsx-a11y/no-noninteractive-tabindex` for all of `src/`, and turns off `jsx-a11y/no-noninteractive-element-interactions` for `src/components/frame/PanelSeparator.tsx` only; the reason is recorded in `docs/development.md`, pending owner review. The change meets the security trigger as a change to the checks, and the change's security readiness review covers it.

When the window widens from below 768 px to two panes, the remounted list has no rows until its first page loads, so focus on leaving "Back to the list" goes to the conversation heading, which is the fallback decision 5 itself defines. The owner decided on 2026-11-29 that `messages.spec.ts` keeps `main`'s expectation of the conversation heading for that widening, and that test 33 alone covers focus on the open chat's row, from 800 px, where the list stays mounted.

Showing rail tooltips on focus only when the focused control matches `:focus-visible` failed in WebKit, whose heuristic treats a focus move after a click outside the automatic-rail overlay as visible, so Expand sidebar showed its tooltip and test 24 failed. The owner decided on 2026-11-29 to replace that check with an input-modality tracker in every engine: `src/components/frame/inputModality.ts` installs capture-phase `keydown`, `pointerdown` and `mousedown` listeners on the document once, when the module is first imported, and records whether the most recent input was the keyboard or a pointer; every rail control's focus handler, Expand sidebar's included, shows its tooltip only after keyboard input. A focus move the frame makes after a pointer action shows no tooltip, and Tab still shows it; tests 23, 24 and 37 and the keyboard tooltip tests stay unchanged. The tracker adds a few hundred bytes to the entry, within the bundle estimate's margin.

The class check took the string literals of a conditional's condition and of comparisons for class names, so `const two = panes === 'two'` used as `${two ? 'border-r' : ''}` in `MessagesPage.tsx` reported `two` as a class with no CSS, and the page had to hide the comparison in a function. The owner decided on 2026-11-29 that `frontend/scripts/tailwind-classes.ts` takes class names from a conditional's two branches only, never from its condition, and none from a comparison (`===`, `!==`, `==`, `!=`, `<`, `<=`, `>`, `>=`, `instanceof`, `in`); every other expression is collected as before. Tests in `frontend/scripts/tailwind-classes.test.ts` prove that a condition's literal and a comparison's literal reached through a constant yield no class, that the class names of both branches are still collected, and that a class with no CSS written in a branch is still reported. `MessagesPage.tsx` writes the comparison inline again. This changes check tooling, so it meets the security trigger, and the change's security readiness review covers it; `docs/development.md` states the rule, pending owner review.
