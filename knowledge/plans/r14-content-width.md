# Task plan: R14, content widths on wide screens (`feat/redesign-content-width`)

Status: approved by the owner on 2026-12-01 with every recommended answer; implemented on `e1df0197` as the implementation notes record (pending owner review).

- **Plan row:** R14 of the [interface rework plan](ui-rework.md#7-changes-in-order), added by draft revision 23, depending on R1b and RS-content-width.
- **Reference study:** [ui-reference-content-width-2026-12-01.md](../research/ui-reference-content-width-2026-12-01.md) (row RS-content-width). It merges through its own row before this change is gated, so the plan cites a study on `main`.
- **Line references** are at `903593e3`; they were rechecked on `e1df0197`, and the implementation notes list the ones that moved.

## Problem

The owner's review of the local demo of 2026-11-30 found too much empty space at the sides of many signed-in pages on wide screens, not only on Messages.

Every signed-in page shares one cap. The frame's `main` carries `max-w-page`, the 1232 px `--container-page` token, with its 56 px side padding inside it, so content is at most 1120 px wide (`frontend/src/components/frame/SignedInFrame.tsx:463`, `frontend/src/styles.css:69`). With the default 232 px sidebar the cap starts to bind at a 1464 px window; at 1920 px each side gets 284 px of empty space, at 2560 px 604 px. Lists, tables, the schedule grid and the messenger, which gain from width, are capped like forms.

## Desired outcome

- Each signed-in page declares a width type through `Page`, and the frame no longer caps `main`.
- **Fluid** pages (lists, tables, grids, the messenger) fill the content width up to a safety cap for ultrawide windows.
- **Wide** pages (two-column pages and the Builder) keep a cap so the 300 px side column stays near its main column.
- **Reading** pages (forms and text) keep 720 px and running text 68 ch, unchanged.
- Settings keeps its 218 px section list, with its content column capped at the reading width.
- Collapsing and expanding the sidebar keeps R1a's equal-speed behaviour and R1b's custom widths.
- Nothing changes below the widths where a new cap binds or the old one began (decision "Where it shows"), so every phone and tablet layout and every layout up to 1280 px stays as it is.

## Scope

**In:**

- `Page` width types `fluid`, `wide` and `reading`, and the frame without a cap on `main`;
- the width type of every signed-in route, as the table under Decisions lists;
- the cap growth in rail form for every page cap;
- the Settings content column cap;
- the message bubble cap on a fluid Messages, as the owner decides;
- the confirmation banner's inner row, which follows `main`;
- the token, navigation and page specifications, and the layout tests.

**Out:**

- the public frame (`PublicFrame.tsx:67,110,115,122`), which keeps `max-w-page`; Welcome and the token pages are unchanged;
- a user switch like Notion's Full width (study option 3);
- more schedule days or more table columns on wide windows;
- per-column caps in fluid tables beyond the owner's decision of 2026-12-03 under Owner decisions;
- the Builder's inner columns, which R13 owns;
- every phone layout.

## Facts checked at `903593e3`

### Frame and tokens

- `SignedInFrame.tsx:463`: `main` is `mx-auto w-full px-4 tablet:px-8 desktop:px-14`, with `max-w-page` when expanded and `max-w-[calc(var(--container-page)-var(--container-rail)+var(--sidebar-width))]` in rail form, and `transition-[max-width]` while `motion` holds.
- `SignedInFrame.tsx:373`: the frame root sets `--sidebar-width`; `:382` and `:449` animate the sidebar width and the content start padding with the same `widthMotion` (`:46`).
- `SignedInFrame.tsx:111`: the confirmation banner's inner row also carries `max-w-page`.
- `styles.css:62–70`: `--container-sidebar` 232, `--container-rail` 64, `--container-reading` 720, `--container-running-text` 68ch, `--container-aside` 300, `--container-settings-label` 240, `--container-page` 1232.
- `styles.css:110–112`: `[data-panel-resizing]` removes the transitions of `aside`, `[data-frame-content]` and `main`.

### `Page` and layouts

- `frontend/src/components/ui/Page.tsx:7`: `PageWidth = 'page' | 'reading'`; `:11–14` maps `page` to no cap and `reading` to `max-w-reading`; `:38` defaults to `page`. No caller passes `width="page"` explicitly.
- `frontend/src/components/ui/LoadState.tsx:61–73`: `TextsLoadingPage` forwards an optional width. `AssignmentPage.tsx:903` renders it without a width while the loaded page is `reading` (`:879`), so its loading state is wider than the page.
- Routes with more than one `Page` element, which must share one width so a state change never moves the heading: `GroupsPage.tsx:152,159`, `StudentsPage.tsx:693,701`, `LibraryPage.tsx:782,790,797`, `IssuePage.tsx:844,851,858,897`, `ReviewPage.tsx:1040,1075,1125`.
- `PageColumns.tsx:17`: a main column and the 300 px side column from 1280 px; `TodayPage.tsx:62`: the same from 1024 px.
- `BuilderPage.tsx:327`: three columns once its own box is at least 1048 px; `:730` `grid-cols-[200px_minmax(0,1fr)_240px]`.
- `SettingsLayout.tsx:27`: `desktop:grid-cols-[218px_minmax(0,1fr)]`; `NotificationSettingsPage.tsx:269` caps its switches at `max-w-reading`.
- `MessagesPage.tsx:270`: the chat list column `clamp(280px,min(var(--chat-list-width),100%-480px),480px)` and a `minmax(0,1fr)` conversation.
- `MessageRow.tsx:208`: a bubble is `max-w-[85%]`, `desktop:max-w-[72%]`; `knowledge/design/web/pages.md:468` states the same.
- `WeekGrid.tsx:210,227` and `MonthGrid.tsx:100,107`: fluid columns, no width of their own.

### Specifications

- `knowledge/design/web/tokens.md:42`: content centred at most 1120 px with 56 px padding; the rail cap 1168 px plus the saved sidebar width. `:43`: signed-in pages use the page width, public pages, token pages and short forms the reading width.
- `knowledge/design/web/navigation.md:16`: the cap animates with the sidebar over 200 ms and grows in rail form from 1232 px by the saved width minus 64 px.
- `knowledge/design/web/pages.md:493`: every Settings page uses the page width.
- `knowledge/plans/r1b-panel-resizing.md`, decision 3 and the owner's decision of 2026-11-29: the expanded cap stays 1232 px and the rail cap is 1168 px plus the saved width, so collapsing shrinks the padding and grows the cap by the same amount, and "a wider sidebar never narrows a page on a large screen".

### Tests that assert the cap

- `frontend/e2e/desktop-layout.spec.ts:169–186`: at 1920 px with a 300 px sidebar, `main` is 1232 px.
- `desktop-layout.spec.ts:188–213`: collapsing gives `main` 1468 px and 0.2 s on `aside`, `[data-frame-content]` and `main`.
- `desktop-layout.spec.ts:1854–1876`: in rail form `main` is `min(clientWidth − 64, 1400)`.
- No Vitest test asserts `max-w-page` or a width class.
- Phone tests (`pages.md:703–716` list them) run below 768 px, where no cap binds.

## Decisions

### 1. Page types and their caps

| Type | Content cap | Pages |
|---|---|---|
| `fluid` | the content width, up to the safety cap (owner question 2) | Schedule (both roles), Messages (both roles), Students, Groups, Library, Issued, Needs checking |
| `wide` (default) | 1440 px (`--container-wide`) | Today, Home, Lesson, Student card, Group, Issue, Review, My tutors, the student's Homework, the Builder, Settings |
| `reading` | 720 px; running text 68 ch | New lesson, New task, Issue assignment, the student's Assignment, the not-found and placeholder pages, every public and token page |

- The default stays the wide type, so only fluid routes and `AssignmentPage.tsx:903` change their call; `page` is renamed `wide` in `Page.tsx` and `LoadState.tsx`.
- Every `Page` element of one route carries the same type, the loading, error and not-found states included.
- **Settings** is wide; `SettingsLayout.tsx:27` caps its content column at `minmax(0,var(--container-reading))`, so labels and fields stay together.

### 2. The frame without a cap

- `main` keeps its side padding and loses both caps and its `max-width` transition. The confirmation banner's inner row loses `max-w-page` too and keeps its padding.
- The frame root sets `--page-cap-growth`: `0px` when expanded, `calc(var(--sidebar-width) - var(--container-rail))` in rail form, and `0px` below 1024 px.
- Each capped type sets `max-width: calc(<cap> + var(--page-cap-growth, 0px))` on the `Page` article, with the fallback for the public frame, where the variable is not set.
- `--container-page` stays for the public frame only.

### 3. Alignment (owner question 4)

- Under the recommended option, wide and fluid articles are centred in `main` (`mx-auto`), as the 1120 px column is today.
- Reading pages sit at the start edge of a centred wide column, exactly as they now sit at the start of the centred 1120 px column, so their heading starts where a wide page's heading starts.

### 4. Motion and equal speed

- While the frame animates today (`motion`), the frame root carries `data-cap-motion`, and a capped article takes `transition-[max-width]` with `widthMotion` through the `in-data-[cap-motion]:` variant, so collapse and expand animate padding, sidebar and cap together; a window crossing 1024 or 1280 px stays unanimated.
- `[data-panel-resizing]` (`styles.css:110–112`) also removes the article's transition.
- **Equal speed holds for every cap:** collapsing from S shrinks the start padding by S − 64 and grows each cap by S − 64, so a capped page's right edge stays put, as R1a requires.

### 5. Interaction with R1b decision 3

- R1b's expanded 1232 px and rail 1168 + S caps on `main` are replaced by the per-type caps above, each growing by S − 64 in rail form.
- "A wider sidebar never narrows a page on a large screen" keeps holding for wide and reading pages once their cap binds (from S + 1552 px for wide).
- **A fluid page below its safety cap does narrow** when the sidebar widens, because it fills what the sidebar leaves; that is the point of the fluid type. The owner's approval of this plan records that this sentence of R1b decision 3 now applies to capped page types only.
- The chat list's 280–480 px range and `paneLayout(A, frame)` are unchanged; a wider Messages only widens the conversation.

### 6. Message bubbles on a fluid Messages (owner question 3)

Under the recommended option a bubble is at most `min(72%, var(--container-reading))` from 1024 px (85 % below, unchanged). Own bubbles stay at the end edge and others' at the start edge, and the history and composer fill the pane.

### Where it shows

With the default sidebar the new caps bind only above these windows: wide from 1784 px, a bubble from about 1710 px with the default chat list, and the 720 px Settings content column from about 1306 px (today that column is 854 px at 1440 px). Fluid pages differ from today from 1464 px, where the old cap began. Below those widths every page renders as today.

## Implementation notes

Recorded when the change was built on `e1df0197`:

- **Moved line references:** `GroupsPage.tsx:227,234`, `StudentsPage.tsx:693,701`, `LibraryPage.tsx:782,790,797`, `AssignmentPage.tsx:830,878,903`, `MessageRow.tsx:208`, `SettingsLayout.tsx:27`, and `PublicFrame.tsx:25,104,194,199,206`. The other facts held.
- **Caps that grow:** `--page-cap-growth` grows the fluid and wide caps in rail form. A reading page keeps its 720 px width. Its start margin is `max(0px, (100% − 1440 px − growth) / 2)`, the start edge of a centred wide column. The margin transitions with the caps, so a reading page moves with the wide column's start edge, without a jump, while the sidebar collapses or expands; unlike fluid and wide pages, its end edge moves too. This is how decision 2's "each capped type" was built.
- **Marker:** the `Page` article carries `data-page-width` with its type, and `[data-panel-resizing] [data-page-width]` removes its transition. The tests select the article by this attribute, because Messages wraps its article in a `div`, so `main > article` does not hold there.
- **Same type on every state:** the student's Assignment not-found state (`AssignmentPage.tsx:830`) also passes `reading`. A route chunk's own loading and failure pages (`LazyPage.tsx`) take the width that `lazyPage` is given: fluid for the seven fluid routes, reading otherwise. A reading loading page starts where a wide heading starts, so a wide route needs no width of its own there, while a fluid route's heading would otherwise move sideways when its chunk arrives.
- **Specification layout:** `pages.md` gets one Shared behavior bullet, "Page widths", that names the fluid pages, instead of a sentence in each fluid page's layout bullet.
- **Where it shows:** in the automatic rail form from 1024 to 1279 px, the Settings content column's 720 px cap binds from about a 1138 px window.
- **Test seeds:**
  - Settings is measured on `/settings/notifications`, which renders `SettingsLayout` with its section list.
  - The message and Builder tests seed their own tutor, so the worker-shared fixtures keep their messages and library.
  - R13 removes the Builder's 240 px column. The Builder stays a wide page either way.

## Texts

None: R14 adds or changes no visible or announced text.

## Owner decisions

Decided by the owner on 2026-12-01 by a multiple-choice question: every question below answered with its recommended option (questions 1 to 4, A).

Decided by the owner on 2026-12-03, after the rendered-screen review found that the Students table at 1920 and 2560 px spread its columns about 600–800 px apart, by a multiple-choice question (answer «Имя широкое, остальное справа», the alternative to keeping the spread or capping tables at 1440 px): on the fluid pages' tables (Students, Library, Issued, Needs checking), the first column takes the extra width and the other columns cluster at the end edge. Built as follows. `DataTable` columns may carry a `wideWidth` class. A table with one is wrapped in an inline-size container. From a 1120 px table, the first column is `auto` and every other column keeps the pixel width that its percentage gave at 1120 px, rounded to whole pixels, while fixed-width columns such as Library's actions keep their width; nothing changes up to 1120 px, and the first column moves by at most about 1 px where the threshold is crossed. The container is `w-full min-w-0`: in the column-flex parents of Students and Issued (`items-start`), an inline-size container without a width collapsed to 0 px, which the re-render caught.

Open, each with a recommended option:

1. **Page types.** Which width does each page get?
   - **A (recommended):** the table under decision 1: fluid for Schedule, Messages, Students, Groups, Library, Issued and Needs checking; wide 1440 px for two-column pages, the student's Homework, the Builder and Settings; reading 720 px for forms and text.
   - B: as A, but the two-column pages are fluid too, so the side column moves away from its main column on wide windows.
   - C: one raised cap for every signed-in page (1440 px of content), with no page types (the study's option 1).
2. **Safety cap of fluid pages.**
   - **A (recommended):** 1920 px of content, centred beyond it (148 px each side at 2560 px with the default sidebar).
   - B: no cap; fluid pages always fill the window.
   - C: 2400 px of content, binding only on windows wider than 2560 px.
3. **Message bubbles on a fluid Messages.**
   - **A (recommended):** a bubble is at most 72 % of the history and never wider than 720 px; the history and the composer fill the conversation pane.
   - B: the history and the composer form one centred column at most 800 px wide inside the pane, bubbles 72 % of that column.
   - C: unchanged, 72 % of the history, which reaches about 1350 px at 2560 px.
4. **Alignment of capped pages.**
   - **A (recommended):** wide and fluid pages centred in the content area; reading pages at the start edge of a centred 1440 px column, as they now sit in the 1120 px column.
   - B: every page starts at the content's start edge, and all empty space is on the end side, so headings never move between pages.
   - C: every capped page centred at its own cap, reading pages included.

## Contracts, documents and threat model

Amend in the change, pending owner review where the files say so:

- **`knowledge/design/web/tokens.md:42–43`:** the page types table, `--container-wide` 1440 px, the safety cap token, the cap growth in rail form, `--container-page` named as the public frame's cap.
- **`knowledge/design/web/navigation.md:16`:** each page type's cap, not `main`'s, animates with the sidebar and grows by the saved width minus 64 px in rail form.
- **`knowledge/design/web/pages.md`:** `:468` the bubble cap; `:493` the Settings content column at most 720 px; the layout bullets of the fluid pages name their type.
- **`knowledge/plans/r1b-panel-resizing.md`:** untouched; this plan records the superseded part of decision 3.
- **API, `docs/`, the threat model:** unchanged; no route, schema, boundary or requirement changes.

## Files and order of work

1. `frontend/src/styles.css`: `--container-wide`, the safety cap token, `[data-panel-resizing]` for the article.
2. `frontend/src/components/ui/Page.tsx` and `LoadState.tsx`: the three types, the cap with growth, alignment, the motion variant.
3. `frontend/src/components/frame/SignedInFrame.tsx`: `main` and the banner without caps, `--page-cap-growth`, `data-cap-motion`.
4. Fluid routes: `SchedulePage.tsx`, `MessagesPage.tsx`, `StudentsPage.tsx`, `GroupsPage.tsx`, `LibraryPage.tsx`, `IssuedPage.tsx`, `ReviewQueuePage.tsx`, every `Page` element of each; `AssignmentPage.tsx:903` passes `reading`.
5. `SettingsLayout.tsx:27` and `MessageRow.tsx:208`.
6. `frontend/e2e/desktop-layout.spec.ts`: the changed and new tests below.
7. The specifications above.
8. Rendered-screen review, then the change run.

## Tests: named, Arrange–Act–Assert with one Act, no mocks

**Vitest:** none new. Widths are layout, which jsdom does not compute, and `AGENTS.md` keeps unit tests for intricate logic. `Page.test.tsx`, `SignedInFrame.test.tsx` and `MessagesPage.test.tsx` run unchanged, and the type check proves every caller uses the new union.

**Playwright, `desktop-layout.spec.ts`, a new describe "content width by page type"** (Russian, light theme, synthetic tutor and student; each test arranges the viewport and seed, acts by one navigation or one click, and measures `main > article`):

1. `${path} fills the content width at 1920 px`, generated for `/schedule`, `/messages`, `/students`, `/groups`, `/homework/library`, `/homework/issued` and `/homework/review`: the article's width equals `main`'s content box (1576 px).
2. `a fluid page stops at the safety cap and is centred at 2560 px` (Students): width equals the safety cap; both margins equal within 1 px.
3. `Today is 1440 px wide and centred at 1920 px`, `a student card is 1440 px wide and centred at 1920 px`, `a group page is 1440 px wide and centred at 1920 px` and `a template in the Builder is 1440 px wide and centred at 1920 px`.
4. `New lesson keeps 720 px and starts where a wide page starts at 1920 px`: width 720; its left edge equals Today's article left edge.
5. `Settings keeps a 218 px section list and a content column of at most 720 px at 1920 px`.
6. `a long own message is at most 720 px wide at the end edge of the conversation at 2560 px` (under question 3, option A).
7. `Schedule fills the content width for a student at 1920 px` and `Home is 1440 px wide and centred for a student at 1920 px`.
8. `at 1440 px a student card fills the content width, as no cap binds there`, proving that a wide page does not change where no cap binds.

**Changed tests:**

- `desktop-layout.spec.ts:169–186`: "with a stored 300 px sidebar at 1920 px the page starts at 300 px and Today keeps its 1440 px cap": `main` is 1620 px, the article 1440 px, the start padding 300 px.
- `desktop-layout.spec.ts:188–213`: "collapsing a 300 px sidebar at 1920 px grows the cap of Today to 1676 px and animates width, padding and cap together over 0.2 s": the article polls to 1676 px; the durations are read on `aside`, `[data-frame-content]` and the page article.
- `desktop-layout.spec.ts:1874–1875`: `main` is `clientWidth − 64`, and the article is `min(clientWidth − 176, 1608)`.
- New: `on Students at 1920 px the name column takes the slack and the other columns keep their widths at the end edge`, which asserts that the header cells after the first are 280, 187 and 187 px and that the first takes the rest. The other three tables use the same `DataTable` mechanism and were measured in the rendered-screen review rather than by their own tests.
- `smoke.spec.ts:121` "collapsing the sidebar to the rail moves focus to Expand sidebar" and `accessibility.spec.ts:868` "under reduced motion collapsing the sidebar has no transition" read the transition of the page article instead of `main`: `max-width, margin-inline-start 0.2s` and `0s` (found by the first change run, which the plan's list missed).

**Unchanged and expected to pass:** the 360 px sweeps (`:719`, `:1166`, `:1392`), the 1024 px no-sideways tests (`:1601`, `:1689`), `:1561`, `:1620`, `:1660` at 1440 px, `groups.spec.ts:1018`, `messages.spec.ts` pane tests, and every phone test listed in `pages.md:703–716`.

**E2E cost:** 18 new tests × 3 projects at 3–5 s each, roughly +150 to +255 s serial, about +13 to +21 s per shard. The change run measures it against ADR-0026's CI budget; over the budget, tests share arrangements, then the owner gets a multiple-choice question.

## Focus moves and their tests

R14 defines and changes no focus move. The frame's switch hook and Messages' pane-switch hook are untouched, and their tests (`desktop-layout.spec.ts:1851–2125`, `messages.spec.ts` "Messages panes") must pass unchanged. A route's states share one width, so no state change moves the heading under focus.

## Rendered-screen review

- **Setup:** the local stack through `tools/dev-env.sh` with synthetic accounts and content only, in a coordinator slot with no gate running; Russian; light and dark themes; `ui-design-review:ui-review` plus ovc-verify's manual checks; no remote service; screenshots in the session's scratch folder only.
- **Widths:** 2560, 1920, 1440, 1024 and 390 px, plus ovc-verify's 1280, 800 and 360 px.
- **Sidebar forms at 1920 px:** expanded at 232 and 320 px, rail, and a collapse in motion on Students and Today.
- **Tutor screens:** Today, Schedule week and month, Lesson, Students (filled, empty, a search with no match), Student card, Groups (filled, empty), Group, Library, Builder, Issued, Issue, Needs checking (filled, empty), Review, New lesson, New task, Settings profile and notifications, Messages with long own and others' messages.
- **Student screens:** Home, Schedule, Homework, Assignment, My tutors, Messages.
- **States:** loading where reachable (texts held), a load failure, the confirmation banner on an unconfirmed account.
- **Checks:** fluid tables stay scannable at 2560 px; the side column stays near its main column; headings line up as question 4 decides; no sideways scroll; nothing changes at 1024 px and below.

## Verification tier and security trigger

- **Tier:** standard; one fresh reviewer with the standard checklist.
- **Security trigger: not met.** The change alters layout classes, tokens and layout specifications only. It touches no route, authorization, upload, rendering of untrusted content, storage, URL or diagnostic, and maps to no threat in `docs/threat-model.md`.
- Reassessed on the final diff: a change to focus behaviour, Messages' pane logic or stored preferences would make it met.

## Change checks as a CI change run

One `change` dispatch, in the development guide's exact form, with the jobs `frontend-checks,docs-checks,e2e,backend-tests,backend-checks`. The jobs cover `frontend/` source and `frontend/e2e/` (with the test-control backend tests) and the Markdown under `knowledge/`. Nothing else runs on the laptop; the merge gate is the coordinator's CI `full` run.

## Acceptance criteria

1. The new tests 1–8 and the three changed tests pass in all three projects.
2. `git grep -n "max-w-page" frontend/src/components/frame/SignedInFrame.tsx` prints nothing; `git grep -n "max-w-page" frontend/src/components/frame/PublicFrame.tsx` prints its five lines (four at `903593e3`; R12 added the signed-out header).
3. `git grep -n "'page'" frontend/src/components/ui/Page.tsx` prints nothing, and `PageWidth` is `'fluid' | 'wide' | 'reading'`.
4. `git grep -n "1120" knowledge/design/web/tokens.md knowledge/design/web/navigation.md` prints nothing, and both files name `--container-wide`.
5. Every phone test listed in `pages.md:703–716` and the 360 px sweeps pass unchanged.
6. `frontend-checks` passes, with the entry within the 185.0 KB budget of the development guide (raised from 184 KB by the owner on 2026-12-01) quoted with its parts.
7. The readiness report's rendered-screen review table covers every screen, state, width and theme listed above.

## Observability impact

None: no event, log or diagnostic changes.

## Entry-bundle impact

`Page.tsx`, `LoadState.tsx` and `SignedInFrame.tsx` are in the entry; the change edits class strings and adds a style variable, a few tens of bytes gzip. The fluid routes are lazy. The `change` run's `frontend-checks` measures the entry.

## Known-limitations rows

None planned. A rendered-review finding that stays gets a row of sub-slice `UI` in `knowledge/reviews/slice-10-known-limitations.md`. The Students controls-row row is unaffected, because no cap binds at the widths it records.

## Risks

- **Interaction with R13:** R13 changes the Builder's columns. Whichever merges second rechecks the Builder at 1440 px and 1920 px in its rendered review.
- **Interaction with R15:** the empty conversation pane grows on wide windows; R15's centred placeholder is reviewed at 2560 px by whichever merges second.
- **Fluid tables at 2560 px** may spread a row too far; the review judges it, and a per-column cap is added in this change if needed.
- **Settings rows at 1440 px:** the content column narrows from 854 px to 720 px there, leaving a 480 px value beside the 240 px label; `:1660` should hold, and the first run and the rendered review confirm it.
- **Animated cap on the article:** if an engine does not transition `max-width` when only a custom property changes, the changed test at `:188` fails; the fallback sets the computed cap as an inline style from the frame's state.
- **R1b decision 3:** fluid pages narrowing with a wider sidebar supersedes one sentence of an approved plan; the owner's approval of this plan records it.
