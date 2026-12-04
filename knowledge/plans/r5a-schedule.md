# Task plan: R5a, Schedule week grid, toolbar, live marker and List mode (`feat/redesign-schedule-r5a`)

Status: revision 4, approved by the owner on 2026-11-27 by a multiple-choice question, as revision 20 of the interface rework plan records; the owner's answers to Q1–Q5 are not recorded in the repository. Implemented in the change `feat/redesign-schedule-r5a` (row R5a of the interface rework plan). Added to the repository on 2026-12-04 from the coordinating agent's records, as the supplementary slice review of the visual redesign asked (`knowledge/reviews/slice-10-ui-redesign-slice-review.md`, finding 8); the text is the approved revision, with only references to records outside the repository reworded. Labels such as "standard M1", "security MAJOR-1" or "Security 5" name the findings of this plan's planning reviews, which each section or table row describes; the review texts are not in the repository. Statements that this change adds to `docs/` stay pending owner review.

Revision 4, 2026-11-27, agent-written, read-only at `main` `b97b23f`.

- **Revision 1** got a standard and a security-profile planning review. Both returned "approve after fixes".
- **Revision 2** applies every finding of both reviews. The section "Review findings and their resolution" at the end maps each finding to its fix.
- **Revision 3** applies the scoped re-review of revision 2: two major and six minor findings, in the same table.
- **Revision 4** applies the six minor findings of the final scoped review of revision 3. That review found no blocker or major finding, so no further review runs.
- The plan needs the owner's approval. No code is written before approval.

## Sources

- **Umbrella plan** `knowledge/plans/redesign.md` (revision 3):
  - section 3: item 10 (rail at 1024–1279 px; the frames below 1024 px are kept), item 12 (List mode and the quick-create popover) and item 16 (one primary action, sentence-case status text);
  - section 7, R5, and its R5a/R5b split;
  - sections 8 and 9 (criteria, budgets).
- **The `main` interface rework plan** `knowledge/plans/ui-rework.md`: the row R5 "replaced by R5a and R5b by a revision if its task plan splits it".
- **Reference study** `knowledge/research/ui-reference-schedule-2026-11-27.md`, checked 2026-11-27:
  - it compares Google Calendar, Outlook, Preply and Teachworks;
  - it also covers the mockup `knowledge/design/web/prototype/redesign/schedule.html`.
- **Current contract:**
  - `knowledge/design/web/pages.md`, Schedule and Schedule (student);
  - `knowledge/specs/schedule.md`: labels per role, titles, and the `GET /calendar` 62-day bound;
  - `knowledge/design/web/states.md#lessons`;
  - `docs/threat-model.md`: T-5, T-6, T-14, T-34/T-44, T-37, T-41.
- **Current code,** in `frontend/src/features/schedule/`:
  - `SchedulePage.tsx` (toolbar, view and date in the address, `CalendarBody`);
  - `calendarTime.ts` (`CalendarView`, `rangeOf`, `shifted`);
  - `api.ts` (`calendarRangeKey` keyed on `from`, `to` and `tutor`);
  - `WeekGrid.tsx` (48 px per hour, 30-minute slots, the opening rule);
  - `LessonParts.tsx` (`LessonBlock`, `CompactBlock` with its native `title` tooltip);
  - `Agenda.tsx`, `MonthGrid.tsx`, `calendarFormat.ts`;
  - the schedule texts in the eager `lib/i18n/{ru,en}.ts`.

## Problem

The approved target (umbrella item 12 and the mockup) differs from today's Schedule:

1. **Toolbar.** The target reads Today, previous and next, the period heading, then a Week / Month / List segmented control. Today the toolbar opens with the Week / Month segment.
2. **No List view.** A day-by-day agenda exists only in Week below 1024 px or on coarse pointers, and in Month below 768 px.
3. **A hard-to-read week grid.** The benchmark audit (top 15, item 5) found 48 px per hour, two-line day headers and blocks that all read "Урок" first.
4. **No now-line.**
5. **A weak live lesson.** It differs from other lessons only by its status word.

R5b, the quick-create popover, is a separate plan. R5a keeps today's free-slot click, which opens New lesson.

## Desired outcome

### 1. Toolbar

- **Order:** Today, previous, next, the period heading (`h2`), then the segmented control "Вид календаря" with Week, Month and List.
- **Order at every width:**
  - from 768 px, one row that wraps when narrow;
  - below 768 px, the phone order is kept: the segments first, then Today with previous and next.
  - **Mechanism:** the toolbar renders one of two DOM orders, chosen by the `phoneLayoutQuery` media hook from `app/context.ts`, never by CSS `order`. The focus and reading order therefore always match what is shown.
  - **The heading:** the `h2` follows the arrows in both orders; it is last in the phone order and comes before the segments from 768 px.
  - **Focus across the swap:** a toolbar control focused while the window crosses 768 px keeps focus on the same control after the swap, as a focused lesson does at 1024 px.
  - See Q5 for List on phones.
- **Unchanged:**
  - "New lesson" stays the header's primary action, for tutors only;
  - previous and next keep focus;
  - the loading, `aria-busy` and Loading-status behavior.
- **Arrow names follow the view:** Week and List use "Previous week" and "Next week", Month uses "Previous month" and "Next month".

### 2. List view

- **Address:** `view=list` beside `week` and `month`. `view` is parsed against the closed list `week | month | list`, and any other value falls back to `week`, as today. Nothing is stored in Web Storage. The study's per-device preference is not adopted; the address keeps the view and the date across reflow and reload.
- **Range (Q1-A):** List covers the selected week. `rangeOf`, `shifted`, the arrow names and `formatRangeTitle` treat `list` as a week, so the range stays within `GET /calendar`'s 62-day bound.
- **Rendering:** List always renders `Agenda`, with the same day grouping, 44 px items and the empty sentence "No lessons in this period".
- **Cache bug fixed:** Week and List share one fetched range, so they share one cache entry.
  - `CalendarBody` uses the address `range` (with its view) only when its span equals the fetched data's span (`from` and `to`). Otherwise it keeps `query.data.range` with that range's own view.
  - Week↔List always takes the first branch, so a warm cache never renders the grid for List.
  - A period or Week↔Month change while loading keeps the shown period, dimmed, exactly as today. The existing test "next week keeps the shown week and its scroll position while the next week loads, then opens at its lesson" stays unchanged.
- **Students:** they get List as tutors do. The tutor filter (`tutor=`) is unchanged and still goes only to the server, which answers 404 outside the student's scope.

### 3. Week grid

- **84 px per hour,** as drawn. Slots stay 30 minutes and become 42 px.
  - The opening rule is unchanged (Q3-A) and now computed at 84 px.
  - The scroller still takes the window height below the toolbar.
- **One-line day headers,** for example "пт 27", with today in the accent and `aria-current="date"`.
- **Block content uses only the calendar item's fields that the server already labelled** (`title`, `audience.label`/`label_kind`, `tutor`, `status`, `took_place`). The client never composes or looks up a name, for example from the tutor's student or card caches.
  - **Tutor, 60 minutes or more:** the audience label, then the time, the title, and the status word.
  - **Student, 60 minutes or more:** the title (which may hold the group's label), then the time, the tutor label, and the status word.
  - **45–59 minutes,** a block 63–83 px high: line 1 holds the status icon and the role's first field (the audience for a tutor, the title for a student), truncated. Line 2 holds the time. The status word moves into the accessible name and the tooltip, so no status is clipped.
  - **Under 45 minutes:** one line, "{the role's first field} · {start}", plus the status icon. The name sits in its own element with `dir="auto"`, apart from "· {start}".
  - **Every grid block** puts its status icon on line 1 (none for `scheduled`), and the title shows on one truncated line in the grid. A wrapping title or a 64 px lane therefore never pushes the status out of view, whatever the block's height.
  - **Accessible names and tooltips** hold the full time, title, audience or tutor label, and status word.
  - **Tooltip isolation:** a native `title` attribute cannot isolate text with `dir="auto"`. So each untrusted piece of a tooltip string (title, audience label, tutor name) first has every bidi control (U+202A–U+202E, U+2066–U+2069) removed, then is wrapped in U+2068 … U+2069. An override or a stray U+2069 in a title then cannot reorder the audience or status. The visible block text keeps the title verbatim in its own `dir="auto"` element.
- **Default title:** stays "Урок". The mockup's name-prefilled title is not adopted (T-34, the owner's choice).
- **Unchanged rules:**
  - lanes are at least 64 px wide and blocks at least 24 px high;
  - the time grid is shown only from 1024 px with a fine pointer;
  - a focused lesson keeps focus when the window crosses 1024 px.

### 4. Now-line

- **What it shows:** when the shown week contains today, a line in the `live` token crosses the day columns at the current minute. It has a dot on today's column and the time in the hours column.
- **Position:** computed from `scheduler.wallClock()` in the profile timezone (`me.timezone`), the same as `useLocalToday`, never in the browser's zone.
- **Updates:** it moves each minute through a scheduler timer, which stops on unmount.
- **Decorative:** it is `aria-hidden`, Week only, and drives no status.
- **CSP:** its offset is set only through the React `style` prop, which `style-src 'self'` allows and `WeekGrid` already uses. There is no `<style>` element, no `setAttribute('style', …)` and no CSS-in-JS.

### 5. Live marker

- **Trigger:** keyed only on the server's `item.status === 'live'`, never on `starts_at <= now < ends_at`. The block gets `data-status` with its status.
- **Look:** a live block keeps its audience-colour edge (the Week rule) and gains a tinted background from a new token `--color-live-tint`, with the existing "Идёт сейчас" word.
  - Both themes define the token in `styles.css`.
  - `palette.test.ts` gets the text-on-tint contrast pair.
  - Tints are applied through token classes only.
- **No Join button in the grid** (Q2-A). The block links to the lesson page, where Join lives.

### 6. Unchanged

- Month apart from the toolbar.
- Keyboard shortcuts: none adopted (a study open point).
- The free-slot click.

## Tier and trigger

- **Tier: standard.**
- **Security trigger: met, narrowly.**
  - **T-14:** R5a renders untrusted titles, card names and group names into new markup: the compact line, the 45–59 minute layout, tooltip strings that newly add the audience, and List on desktop.
  - **T-34/T-44:** it decides per role which server-provided label appears where, which is the rendering side of the label table.
  - **T-41:** this change carries the `ui-rework.md` revision below.
- **Not affected, each examined:**
  - T-5 and T-6 (the same server-scoped `GET /calendar`);
  - T-37 (no storage; style only through the `style` prop and classes);
  - T-18 (no new requests);
  - T-28 (block links are built only from `item.id`);
  - observability (no new events, and calendar fetch diagnostics unchanged).
- **Threat model:** no text change is expected, because the existing T-14 and T-34 controls already cover the Schedule pages. The readiness security reviewer must confirm this; if it finds otherwise, the threat model is amended in this change.
- **Readiness reviews:** one fresh standard reviewer and one fresh security-profile reviewer, both mandatory, over the complete diff.
- **Commit mapping (T-41):**
  - this change also revises `knowledge/plans/ui-rework.md`: the row R5 becomes two rows, each with its own reviews:
    - R5a (`feat/redesign-schedule-r5a`, this change), trigger cell "met: T-14, T-34/T-44, T-41";
    - R5b (`feat/redesign-schedule-r5b`, the popover), trigger cell "met: lesson creation, T-5/T-6 audience scope";
  - the revision is added by this commit, so the admission rule of the stage's supplementary slice review holds;
  - following `ui-rework.md` section 7 rules 2 and 3, the revision:
    - takes the next number after `main`'s latest (revision 19 if revision 18 is still the latest);
    - gives R5a and R5b "Added by: revision N" and their dependencies (R5a on RM; R5b on R5a);
    - adds the status line with the owner's approval date;
  - **precondition:** the supplementary slice review has not started when this commit merges; if it has, the change goes back to the owner before merging;
  - the owner's approval of this plan also approves that revision's wording.
- **Reference study:** `ui-reference-schedule-2026-11-27.md`.

## Acceptance criteria and named tests

All e2e tests run on the real stack with the shared fake clock and the existing fixture that fails on any CSP violation or console error. Each has one Act.

**Fixed minute:** where a test needs one, the steps run in this order:

1. Seed the lessons.
2. Read `control.now()` once and compute the target minute boundary (hh:mm:00.000, Moscow time).
3. `advance` the shared clock by the difference.
4. Sign in.
5. Call `page.clock.install({ time: target })` with the computed value, not a second `now()`, with time flowing (ADR-0009 item 13).

- The page clock is not paused: TanStack Query delivers results through `setTimeout(…, 0)`, which a paused clock never fires.
- It stays deterministic: Playwright's 30 s test timeout ends the test long before the next minute, so a passing test can only read that minute.

**`frontend/e2e/schedule.spec.ts`:**

1. **"the toolbar reads Today, previous, next, the period heading and Week Month List in order".**
   - **Act:** open `/schedule` at 1280 px.
   - **Assert:** the document order Today, "Previous week", "Next week", the `h2` period, then the group "Вид календаря" with three segments.
1a. **"the phone toolbar reads the segments first, then Today, previous and next".**
   - **Act:** open `/schedule` at 360 px.
   - **Assert:** that document order, and that Tab reaches the controls in the same order.
1b. **"a focused toolbar control keeps focus when the window crosses 768 px".**
   - **Arrange:** focus "Next week" at 800 px.
   - **Act:** resize to 360 px.
   - **Assert:** "Next week" `toBeFocused`.
2. **"choosing List on a loaded week shows the agenda, keeps the address and focus".**
   - **Arrange:** a week with lessons on two days, opened in Week (warm cache).
   - **Act:** choose List.
   - **Assert:**
     - `view=list` in the address;
     - no week grid;
     - two day headings with their lessons, and a day without lessons absent;
     - focus on the List segment.
3. **"List's arrows are named for weeks and move by one week".**
   - **Arrange:** `?view=list&date=X`.
   - **Act:** press "Next week".
   - **Assert:** `date` advanced by 7 days and the period heading shows the next week.
4. **"List of an empty week says No lessons in this period".**
   - **Act:** open `?view=list` on an empty week.
4a. **"switching from List to Month while the month loads keeps the List agenda shown and busy".**
   - **Arrange:** `?view=list` loaded at 1280 px. The next request matching `**/api/v1/calendar?**` is held by a `page.route` handler that later calls `route.continue()` without arguments, as AGENTS.md allows.
   - **Act:** choose Month.
   - **Assert:** the List agenda is still shown with `aria-busy="true"`, and no month grid until the request continues.
5. **"List and its date survive a resize from 1280 to 800 px".**
   - **Arrange:** `?view=list&date=X` at 1280 px.
   - **Act:** resize to 800 px.
   - **Assert:** the address is unchanged and the List items are shown.
6. **"the now-line sits at the fake clock's minute in today's column".**
   - **Arrange:** the shared clock at 18:26:00.000 Moscow on a weekday, and the page clock installed there, flowing.
   - **Act:** open the week.
   - **Assert:**
     - the line's top is 18 × 84 + 26 × 1.4 px within 1 px of the column top;
     - its label reads "18:26";
     - it is `aria-hidden`.
7. **"a live lesson's block carries the live marker and keeps its audience edge".**
   - **Arrange:** the tutor joined the lesson through the fake provider (`live` per states.md).
   - **Act:** open the week.
   - **Assert:**
     - `data-status="live"`;
     - the word "Идёт сейчас";
     - the background equals the computed `--color-live-tint`;
     - the left border keeps the audience colour.
8. **"a scheduled lesson spanning the current minute has no live marker".**
   - **Arrange:** a `scheduled` lesson spanning the installed minute.
   - **Act:** open the week.
   - **Assert:** `data-status="scheduled"`, and no tint or status word.
9. **"a title with markup is shown as text" (existing, extended).**
   - Adds a List case and a compact (under 45 minutes) block case.
   - Adds a title holding U+202E, and one holding U+2069 followed by U+202E:
     - the visible text keeps the title verbatim inside its own `dir="auto"` element;
     - the block's `title` attribute holds the title with every bidi control removed, wrapped in U+2068 … U+2069, followed by the audience label, stripped and isolated the same way, and the status word unchanged.

**`frontend/e2e/desktop-layout.spec.ts`:**

- **10.** **"45- and 60-minute cancelled and live lessons show their status unclipped at 1024 px with the rail".**
  - **Arrange:** includes a 60-minute live lesson overlapping another, so it sits in a 64 px lane.
  - **Assert:** each status icon is inside its block's box, and each accessible name holds the status word.
- **11.** **"the week grid fits 1024 px with the rail and 1280 px with the sidebar".**
  - **Assert:** no sideways page scroll, and a 30-minute block at least 24 px high with its one line unclipped.

**Student, accessibility and Vitest:**

- **12.** **"a student's Week and List never show a card name" (`schedule.spec.ts`, extending the existing label-table test).**
  - **Arrange:** a card display name that differs from the account name, on normal and compact lessons.
  - **Act:** open the student's Week.
  - **Assert:** the card name appears nowhere in `main` text, `title` attributes or accessible names, and `tutor=` and `view` stay in the address.
  - A second test does the same Act on `?view=list`.
- **13.** **Accessibility** (`accessibility.spec.ts`, both themes): axe passes on Week, Month and List. The toolbar group and List day headings are named.
- **14.** **Vitest:**
  - `CalendarBody.test.tsx`: the now-line is absent in Month and in List, one test per view with one render each.
  - `WeekGrid.test.tsx`:
    - with `manualScheduler`, passing one minute moves the line by 1.4 px;
    - unmounting cancels the timer;
    - the line keeps the profile timezone across a daylight-saving change;
    - the opening scroll at 84 px per hour.
  - `LessonParts.test.tsx`: compact and 45–59 minute content per role; the accessible name and the isolated tooltip.

**Updated existing tests:**

- **15.** These are changed to the new values, never loosened:
  - `schedule.spec.ts` near line 246 (arrow names);
  - near line 308 (the 1440 × 900 opening, now at 84 px per hour);
  - near line 657 (the 15-minute block's `data-part="time"` text and `title`);
  - `WeekGrid.test.tsx` row heights.

**Change checks and review:**

- **16.** **Change checks:** the rows of the development guide's change-check table, named by their first column, in full:
  - the `frontend/` source row: prettier, typecheck, lint, `test`, `build`, `check:classes` and `check:bundle`;
  - the `frontend/e2e/` row: the whole `pnpm e2e`, plus the backend test-control start-up refusal and route-absence tests;
  - the "Anything" row: the docs check and Gitleaks;
  - no budget raised.

    The targeted specs are only the fast loop.
- **17.** **Rendered-screen review** with `ui-design-review:ui-review`, Russian and synthetic data:
  - tutor and student, light and dark;
  - Week, Month and List at 1440, 1280 (sidebar), 1024 (rail), 800 and 360 px, plus 200 % text as 640 and 180 px;
  - states: an empty week, a live lesson, a cancelled lesson, overlapping lessons, 30- and 45-minute lessons, the now-line, a title with an override character, and a title with U+2069 then U+202E in the compact line and in List.

    Each finding gets its resolution.

## Specifications to amend (pending owner review)

- **`pages.md` Schedule:**
  - Toolbar: the order, List, and the per-view arrow names.
  - Week: 84 px per hour, one-line headers, block content per role from server labels only, and the audience edge kept on live blocks.
  - Week targets: the 45–59 minute and under-45 minute layouts, and the isolated tooltips.
  - Status: the now-line is clock-positioned but decorative; the calendar still derives no lesson state from the clock.
  - Phone: per Q5.
- **`pages.md` Schedule (student):** List, and "week, month and list from 768 px" per Q5.
- **`states.md`:** the live tint, presentation only.
- **`knowledge/plans/ui-rework.md`:** R5 split into R5a and R5b (above).
- **`schedule.md`:** no change. U2's slot-click rule stays until R5b.
- **`tokens.md`:** `--color-live-tint`.

## Files

- **Schedule code:** `frontend/src/features/schedule/` `SchedulePage.tsx`, `calendarTime.ts`, `calendarFormat.ts`, `WeekGrid.tsx`, `LessonParts.tsx`, `Agenda.tsx`.
- **Texts:** a lazy schedule text section, `features/schedule/calendarTexts.{ru,en}.ts`, which receives the toolbar, List and now-line strings. The existing calendar keys move out of the eager `lib/i18n/{ru,en}.ts` where that frees entry bytes.
- **Tokens:** `frontend/src/styles.css` (`--color-live-tint` in both themes) and `frontend/scripts/palette.test.ts`.
- **Tests:**
  - `WeekGrid.test.tsx`, `CalendarBody.test.tsx`, `LessonParts.test.tsx`, `SchedulePage.test.tsx`;
  - `frontend/e2e/schedule.spec.ts`, `accessibility.spec.ts`, `desktop-layout.spec.ts`.
- **Specifications:**
  - `knowledge/design/web/pages.md`, `states.md`, `tokens.md`;
  - `knowledge/plans/ui-rework.md`.

## Observability

No new events. The view is client presentation, and calendar fetch diagnostics are unchanged.

## Cost and budgets

- **Entry chunk:**
  - **Last record:** 181.6 KB of 184.0 KB after `fix/ui-review-frontend`, so about 2.4 KB free, per the known-limitations file on `main`. The older 183.9 KB at `db28015` is superseded.
  - **When measured:** the laptop is being freed and no local checks run now, so the size is measured at the start of implementation, in a coordinator slot or in CI, before any code.
  - **Target:** no growth. New strings go into the lazy schedule section, and moving existing keys out may free bytes.
  - **If there is no headroom,** the owner is asked with concrete options before proceeding; the budget is never raised.
- **e2e:**
  - +11 tests, 2 extended, each run in three browser projects;
  - about 25–35 s of worker time;
  - spread over the parallel workers, roughly +8–12 s of gate wall time over the latest gate.
- **Gate time:**
  - the 720 s allowance has ended, and the latest recorded full gate, `f1d6df5`, took 738.3 s;
  - the merge will therefore very likely need the owner's decision under ADR-0018 (600 s or more), unless the CI-based gate replaces the local one first;
  - the projection is refreshed against the latest gate before implementation.
- **Vitest:** about +8 cases.

## Risks

- **84 px per hour** makes the day column 2016 px tall. The opening scroll and "keep the position on refetch" are retested (criteria 14 and 15).
- **The now-line timer** must use the injected scheduler and stop on unmount (criterion 14).
- **Live tint contrast** against eight audience colours and both themes: `palette.test.ts` gets the pair, and the rendered review covers it.
- **Entry budget** (above).
- **The cache-key trap** between Week and List is covered by deriving the layout from the address range, and by criterion 2.

## Questions for the owner

- **Q1, List's period:**
  - **A (recommended):** the selected week, with arrows by week.
  - **B:** the selected month.
  - **C:** a rolling, paged list. That would need a new paging rule and a renewed trigger and contract assessment.
- **Q2, Join in the live block:**
  - **A (recommended):** none. The block links to the lesson page, as ADR-0010's one focal action requires.
  - **B:** a named "Войти" button inside a live block tall enough for 44 px.
- **Q3, the opening scroll:**
  - **A (recommended):** keep today's rule.
  - **B:** when the week contains today, open at the now-line minus one hour.
- **Q4, the timezone caption** (the mockup's "Москва · UTC+3"):
  - **A (recommended):** leave it out. The profile timezone is in Settings.
  - **B:** add the short UTC offset beside the period heading.
- **Q5, List below 1024 px:** today Week already shows the agenda there, so List and Week would look the same at those widths.
  - **A (recommended):** three segments at every width. Amend the Phone toolbar bullet to "Week, Month and List, then Today with previous and next" and the student section to "week, month and list from 768 px". List simply equals Week's agenda there, which keeps one control and one address.
  - **B:** hide the List segment below 1024 px. A `view=list` address still shows the agenda there.

## Review findings and their resolution

| Finding | Severity | Resolution in revision 2 |
|---|---|---|
| Standard M1: the shared cache key, `rangeOf`/`shifted`/arrow names/view parsing treat `list` as month | major | Outcome 2: List is a week in every helper; `CalendarBody` takes the view from the address range; criteria 2 and 3 |
| Standard M2: the R5→R5a/R5b revision and T-41 | major | Tier: this commit carries the `ui-rework.md` revision; trigger met |
| Standard M3: change checks incomplete | major | Criterion 16 lists the F, E and D rows in full |
| Standard M4: budgets not filled | major | Cost: the last entry record, a measurement before any code, an ask instead of a raise, gate projection with three browser projects, the owner decision at 600 s or more |
| Standard M5: phone and List conflict, contradictory order | major | Outcome 1 defines the order once; Q5 added; the spec amendments name both bullets |
| Standard M6: 45–59 minute blocks clip the status word | major | Outcome 3 defines the 45–59 minute layout; criterion 10 |
| Standard M7: AAA and determinism (now-line in Month/List, flowing clock, missing Act, reflow test) | major | Criteria 5, 6, 7 and 14 split and pause the clock; the reflow test added |
| Standard minors 1–6 | minor | The timer and daylight-saving Vitest; edge kept and tint token named; Status/Week/Week-targets wording; no shortcuts; Files completed; named updated tests (criterion 15) |
| Security 1: the trigger classification | major | Trigger met narrowly (T-14, T-34/T-44, T-41); mandatory security readiness reviewer; threat-model confirmation |
| Security 2: bidi in tooltips and the compact line | minor | Isolated tooltip pieces and the name in its own element; criterion 9 |
| Security 3: card names in compact names and tooltips | minor | Server-labelled fields only; criterion 12 covers text, `title` and accessible names on Week and List |
| Security 4: clock and timezone authority | minor | Outcome 5 keys only on `item.status`; outcome 4 uses the profile timezone; criterion 8 |
| Security 5: CSP and inline styles | minor | Outcome 4: only the `style` prop and token classes; tests run under the CSP fixture |
| Security 6: URL parameters | minor | Closed `view` parsing; `tutor` server-only; Q1-C requires reassessment |
| Re-review 1: the address-range layout breaks the dimmed previous period while loading | major | Outcome 2: the address range is used only when its span equals the data's span; the existing next-week placeholder test stays unchanged; criterion 4a |
| Re-review 2: a paused page clock stalls TanStack Query | major | Criteria preamble: install at an exact minute with time flowing, no pause; criteria 6–8 |
| Re-review 3: U+2069 escapes the tooltip isolate | minor | Every bidi control is removed from each piece before isolation; criterion 9 adds U+2069+U+202E |
| Re-review 4: status clipped in blocks of 60 minutes or more | minor | Status icon on line 1 and a one-line title in every grid block; criterion 10 adds a 60-minute overlapping case |
| Re-review 5: stale entry and unsourced gate figures | minor | Cost: 181.6 KB of 184.0 KB; `f1d6df5` took 738.3 s |
| Re-review 6: T-41 admission-rule details | minor | Tier: revision number, "Added by", dependencies, status line and the not-started precondition |
| Re-review 7: change-check row names | minor | Criterion 16 names the guide's rows by their first column |
| Re-review 8: the phone toolbar order mechanism | minor | Outcome 1: two DOM orders by media hook, never CSS `order`; criterion 1a |
| Final review 1: `now()` advances 1 s, and the step order is missing | minor | Preamble: one `now()`, a computed target, the order seed → advance → sign in → install |
| Final review 2: focus across the toolbar swap | minor | Outcome 1 keeps focus on the same control; criterion 1b; `h2` last |
| Final review 3: criterion 9 on the audience label | minor | The audience label is stripped and isolated too |
| Final review 4: route-hold wording and width | minor | Criterion 4a: `route.continue()` without arguments, the existing pattern, 1280 px |
| Final review 5: stray isolate closer in the rendered review | minor | Criterion 17 adds the U+2069+U+202E state |
| Final review 6: the new rows' trigger cells | minor | The commit mapping names the threats per row |

## Order

1. Owner approval of this plan, including the `ui-rework.md` revision wording and Q1–Q5.
2. Measure the entry budget on the then-current `main`.
3. Implement on a branch from `main`.
4. Change checks and the rendered review, in a slot or in CI.
5. Standard and security-profile readiness reviewers.
6. Merge gate, with the owner's decision if it takes 600 s or more.
