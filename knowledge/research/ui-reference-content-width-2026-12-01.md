# Content width on wide screens: reference study, checked 2026-12-01

Status: agent research, checked 2026-12-01 from public sources, first-party where available; decides nothing. Product behavior is volatile; recheck before relying on it. Supplies the reference study that the AGENTS.md UI work rule requires for R14 `feat/redesign-content-width` of the [interface rework plan](../plans/ui-rework.md) (row RS-content-width, revision 23). "FP" marks a first-party source, "TP" a third-party one; numbers refer to the source list at the end.

## Scope and OVC baseline

The owner's feedback after the local demo of 2026-11-30: on wide screens many signed-in pages leave too much empty space at the sides, not only Messages. This study covers the width cap of every signed-in page on a computer, from the 1024 px breakpoint up.

### How the cap works today

- **Frame** (`frontend/src/components/frame/SignedInFrame.tsx`): `main` is centred with `mx-auto`, side padding 16 px, 32 px from 768 px and 56 px from 1024 px, and `max-w-page`, the `--container-page` token of 1232 px (`frontend/src/styles.css`). Padding sits inside the cap, so content is at most 1120 px wide while the sidebar is expanded. While the icon rail shows, the cap is 1168 px plus the saved sidebar width (1400 px at the default 232 px), so the content stays at the same place on the screen ([navigation](../design/web/navigation.md), [tokens: layout widths](../design/web/tokens.md#spacing-radius-elevation-layout)).
- **Page** (`frontend/src/components/ui/Page.tsx`): `width="page"` (the default) adds no cap of its own; `width="reading"` caps the page at `--container-reading`, 720 px. Running text is capped at `--container-running-text`, 68 ch. The specification states the same values: content centred at most 1120 px with 56 px padding, reading width at most 720 px, running text at most 68 ch, a 300 px side column 64 px from the main column, breakpoints 768, 1024 and 1280 px ([tokens](../design/web/tokens.md#spacing-radius-elevation-layout)); signed-in pages use the page width by default and public pages, token pages and short forms the reading width.
- **Side columns** (`frontend/src/components/ui/PageColumns.tsx`): a main column and a 300 px side column side by side from 1280 px, one column below.
- **Empty space that results**, with the expanded 232 px sidebar: below about 1464 px of window width the cap does not bite and only the 56 px padding remains. At a 1920 px window, 1688 px remain beside the sidebar, and each side of the content gets 228 px of margin plus 56 px of padding, 284 px; at 2560 px it is 604 px per side. With the rail the margins are the same by design. On a reading-width page the content is 720 px inside the 1120 px column, which adds 400 px of space on its right.

### Width per page (code at `903593e3`)

| Page | Route | `Page` width | Inner layout on a computer | Content at most |
|---|---|---|---|---|
| Today (tutor) | `/today` | page | from 1024 px main column plus 300 px side column (`TodayPage.tsx`); excerpts 68 ch | 1120 px |
| Home (student) | `/home` | page | `PageColumns`, side column from 1280 px | 1120 px |
| Schedule | `/schedule` | page | week grid `3rem` plus 7 fluid columns, month grid 7 columns (`WeekGrid.tsx`, `MonthGrid.tsx`) | 1120 px |
| New lesson | `/schedule/new` | reading | form, two fields per row from 768 px | 720 px |
| Lesson | `/lessons/{id}` | page | `PageColumns`; description 68 ch | 1120 px |
| Students | `/students` | page | table with tabs, search and filters | 1120 px |
| Student card | `/students/{id}` | page | `PageColumns` with notes in the side column; tiles 3 columns from 768 px | 1120 px |
| Groups | `/groups` | page | table: name 4/12, members 3/12, next lesson 3/12, state 2/12 | 1120 px |
| Group | `/groups/{id}` | page | `PageColumns` with the next lessons in the side column | 1120 px |
| Library | `/homework/library` | page | from 1280 px a 300 px folder column plus the item table (`LibraryPage.tsx`) | 1120 px |
| Builder | `/homework/templates/{id}` | page | three columns 200 px, fluid, 240 px once its own box is at least 1048 px wide (`BuilderPage.tsx`) | 1120 px |
| New task, Issue assignment | `/homework/new-task`, `/homework/issue` | reading | form | 720 px |
| Issued | `/homework/issued` | page | table | 1120 px |
| Issue | `/homework/issued/{id}` | page | `PageColumns` | 1120 px |
| Needs checking | `/homework/review` | page | table with a group filter | 1120 px |
| Review | `/homework/review/{id}` | page | two columns from 1280 px (`ReviewPage.tsx`) | 1120 px |
| Assignment (student) | `/homework/{id}` | reading | blocks | 720 px |
| Messages | `/messages` | page | fills the window height; chat list 280–480 px (default 340 px) plus the conversation ([pages: Messages](../design/web/pages.md)) | 1120 px, so the conversation is about 780 px at the default list width |
| Settings | `/settings/profile`, `/account`, `/notifications`, `/teaching`, `/data` | page | from 1024 px a 218 px section list plus content; rows 240 px label plus field (`SettingsLayout.tsx`, `SettingsRow.tsx`); Notifications switches 720 px; Account and My data forms 384 px (`max-w-sm`) | 1120 px |
| My tutors (student) | `/tutors` | page | `PageColumns` | 1120 px |
| Sign-in, sign-up, password, invitation, legal | public routes | reading | single column inside the public frame (`PublicFrame.tsx`, also `max-w-page`) | 720 px |

Every signed-in page therefore shares one cap: 1120 px of content, centred. Lists, tables, the schedule grid and the messenger, which gain from width, are capped like forms.

## How the compared products solve it

### Notion (pages and the "Full width" option)

- A page has a default, narrower content column; the "•••" menu at the top right, "Appearance & layout", has a "Full width" switch that shrinks the margins and widens the content area [1].
- Full width is a per-page choice: the help answers "Not yet" to making it the default [1].
- Page width and text size options exist only on desktop and web [1].

### GitHub (Primer layout, used across github.com)

- Breakpoints are 320, 544, 768, 1012, 1280 and 1400 px; viewport ranges are narrow (below 768 px), regular (from 768 px) and wide (from 1400 px) [2].
- Full pages are centred and generally capped at `xlarge`, 1280 px, so that paragraphs do not get too many words per line; with 24 px padding the visible content is 1232 px [2].
- Split pages put a pane flush left and keep the content region centred within its own optional cap [2].
- The React `PageLayout` component offers `containerWidth` of `full`, `medium`, `large` or `xlarge` (default `xlarge`), and its content region a separate width, default `full`; panes have `small`, `medium`, `large` or a custom min, max and default width [3].

### Gmail (message list and reading pane)

- The inbox list fills the window beside the navigation; the reading pane has three modes, "No split", "Right of inbox" and "Below inbox", chosen in Settings, Inbox [4].
- The help does not state a maximum width for the list or the message [4]; a wide screen is used by showing the message next to the list rather than by centring a narrow column.

### Google Classroom and Google's adaptive layout guidance

- Classroom's gradebook (the Grades page) is a grid of student rows and classwork columns, one cell per student's assignment [5]; the help does not state a width cap.
- Google's window size classes for Android and Material are compact (below 600 dp), medium (600–839 dp), expanded (840–1199 dp), large (1200–1599 dp) and extra-large (from 1600 dp, "Desktop displays") [6].
- The guidance uses size classes to decide whether a canonical layout with more panes takes advantage of additional screen space [6], not to stretch one column.

### Linear (issue lists and boards)

- Issue views switch between list and board layouts (`Cmd/Ctrl B`); display properties choose which fields each row or card shows (ID, status, assignee, priority, project, due date, labels, estimate, dates) [7].
- The documentation does not describe a width cap or a full-width option [7]; from the description, lists are tables of many fields, which in OVC terms is a fluid page type.

### Telegram Desktop (messenger)

- The desktop app adapts to its window and can be resized until only a single column remains [8].
- On wide windows the message bubbles keep a fixed width; an open suggestion on Telegram's own bug tracker, dated 2022-01-17, says resizing only adds empty space [9]. The chat list and the conversation pane fill the window; the reading measure inside the conversation stays bounded.

## Comparison

| Design question | Notion | GitHub / Primer | Gmail | Google (Classroom, adaptive guidance) | Linear | Telegram Desktop | OVC today |
|---|---|---|---|---|---|---|---|
| One cap for every page | No: per page, default or full [1] | Mostly 1280 px, `full` available [2, 3] | No cap stated [4] | Size classes up to ≥1600 dp [6] | Not documented [7] | Window-filling panes [8] | Yes: 1120 px content |
| Lists and tables | Full width on request [1] | Inside 1280 px [2] | List fills the window [4] | Gradebook grid [5] | List or board of many fields [7] | Chat list fills its pane [8] | Capped at 1120 px |
| Two panes on wide screens | — | Split page: pane plus centred content [2] | Reading pane right or below [4] | More panes from expanded and larger [6] | — | List plus conversation [8] | Messages only, inside 1120 px |
| Reading measure | Default column [1] | Cap set against long lines [2] | Not stated [4] | — | — | Fixed bubble width [9] | 720 px forms and text, 68 ch running text |
| User choice of width | Full width switch [1] | No | Reading pane mode [4] | — | — | Window size | No |

Pattern across the products: text and forms keep a bounded measure, while lists, grids and messengers either fill the window or use the extra width for a second pane. A single centred cap for every page type, as OVC has, is the GitHub pattern, and GitHub keeps it at 1280 px with a `full` escape for wide content [2, 3].

## Options for R14

1. **Keep one cap and raise it** (for example 1440 or 1600 px of content). Smallest change: one token. Forms and text pages stay at 720 px and so look even emptier beside the wider column; Messages and the schedule gain width; two-column pages get long main columns.
2. **Widths per page type** (recommended for the task plan). The frame stops capping `main`; each page declares its type through `Page`:
   - **fluid**: no cap beyond the frame's side padding, optionally a very large safety cap (for example 1920 px of content) for ultrawide windows: Schedule (week and month grids), Messages (chat list plus conversation, the message measure staying bounded inside the conversation as in Telegram [9]), Students, Groups, Library, Issued, Needs checking;
   - **wide**: a cap for two-column pages, so the 300 px side column does not drift away from its main column, for example 1440 px of content: Today, Home, Lesson, Student card, Group, Issue, Review, My tutors, and the Builder, whose block editor column could keep a reading width while its outline and add panel sit beside it;
   - **reading**: 720 px for forms and text pages, unchanged: New lesson, New task, Issue assignment, the student's Assignment, public and token pages; running text 68 ch;
   - **settings**: the 218 px section list plus a content column capped at the reading width, so labels and fields stay together, as the 240 px label rows already assume.
3. **A user switch like Notion's Full width** [1] on top of option 1. Adds a stored preference and a control on every page; useful as a later escape hatch, not as the fix for the default.

Proposed width table for option 2 (values for the task plan to confirm in the rendered-screen review at 1280, 1440, 1920 and 2560 px):

| Page type | Pages | Content cap | From breakpoint |
|---|---|---|---|
| fluid | Schedule, Messages, Students, Groups, Library, Issued, Needs checking | none beyond side padding (optional safety cap 1920 px) | all |
| wide | Today, Home, Lesson, Student card, Group, Issue, Review, My tutors, Builder | 1440 px | side column from 1280 px as today |
| reading | New lesson, New task, Issue assignment, Assignment, public and token pages | 720 px; running text 68 ch | all |
| settings | Settings sections | 218 px list plus a 720 px content column | 1024 px |

## What OVC would adopt and where it would differ

- **Bounded measure for text and forms** → Primer's reason for its cap [2] and Notion's default column [1]; OVC keeps 720 px and 68 ch.
- **Width for lists, grids and the messenger** → Gmail's window-filling list and side reading pane [4], Google's guidance to use more panes on wider windows [6], Telegram's window-filling panes with bounded bubbles [8, 9].
- **Per-page widths instead of a user switch** → differs from Notion's per-page switch [1]: OVC's page types are fixed by the product, so the tutor makes no layout choice; a switch could follow later.
- **Differs from GitHub's single 1280 px cap** [2]: OVC's sidebar and its two-column pages already split the width, and the owner's feedback asks for more width on list pages specifically.

## Open points for the task plan

- Whether the frame keeps any cap on `main` (a safety cap for ultrawide windows) or each `Page` type owns its cap entirely; the rail rule in [navigation](../design/web/navigation.md) ("the page's cap grows from 1232 px by the saved sidebar width minus 64 px") and the layout widths in [tokens](../design/web/tokens.md#spacing-radius-elevation-layout) change with R14.
- Whether a fluid table needs a cap per column (for example the Groups name column) so rows stay scannable at 2560 px, or more columns appear on wide screens.
- Whether the Messages conversation caps its message column (for example 720–800 px) inside a wider pane, and where the composer aligns.
- Whether the week grid's hour labels and the month grid keep their proportions at 2560 px, and whether the schedule shows more days instead.
- Whether the Builder becomes "wide" with a reading-width editor column or "fluid".
- How the header row (title and actions) aligns on fluid pages: across the full width or with the table's edges.

## Unverified

- Linear's actual width behavior on wide screens; its documentation does not state it [7].
- Google Classroom's Stream and Classwork page widths; the help pages read do not state them.
- Yandex 360 (Mail and Telemost) layouts on wide screens; no first-party help page describing them was found today.
- Confluence's Narrow, Wide and Max page widths; only community posts were found in search results, not opened.
- WhatsApp Web's width behavior; not found in first-party help.

## Sources

1. Notion — Style & customize your page — <https://www.notion.com/help/customize-and-style-your-content> — FP — checked 2026-12-01 — no default width value given.
2. GitHub Primer — Layout (foundations) — <https://primer.style/foundations/layout> — FP — checked 2026-12-01.
3. GitHub Primer — PageLayout (React) — <https://primer.style/react/PageLayout> — FP — checked 2026-12-01 — no pixel values for the named widths.
4. Gmail — Preview your emails — <https://support.google.com/mail/answer/9499937?hl=en> — FP — checked 2026-12-01 — no width or wide-screen statement.
5. Google Classroom — View or update your gradebook — <https://support.google.com/edu/classroom/answer/9199710?hl=en> — FP — checked 2026-12-01 — no width statement.
6. Android Developers (Google) — Use window size classes — <https://developer.android.com/develop/ui/compose/layouts/adaptive/use-window-size-classes> — FP — checked 2026-12-01.
7. Linear — Display options — <https://linear.app/docs/display-options> — FP — checked 2026-12-01 — no width statement.
8. Telegram — Telegram Desktop compact mode (blog) — <https://telegram.org/blog/desktop-compact> — FP — checked 2026-12-01 — year not shown on the page.
9. Telegram bug tracker — suggestion on fixed chat bubble width in Telegram Desktop — <https://bugs.telegram.org/c/13701> — TP (a user's suggestion on Telegram's tracker) — checked 2026-12-01 — status open, posted 2022-01-17.
