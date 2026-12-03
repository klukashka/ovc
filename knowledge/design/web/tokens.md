# Design tokens

The values behind the quiet visual language described in [the product overview](../../../docs/product.md#visual-language) and decided in [ADR-0010](../../../docs/decisions/0010-quiet-visual-language.md). Tokens are CSS custom properties consumed through the Tailwind theme, defined in `frontend/src/styles.css` with Tailwind's default palette, type scale, radii, shadows and breakpoints cleared; components never use raw values. Contrast ratios below were computed with the WCAG 2 relative-luminance formula on 2026-11-27 (redesign R0 of the [visual redesign plan](../../plans/redesign.md), owner's palette decision of 2026-11-27, pending owner review). The [clickable prototype](prototype/README.md) shows the tokens in use.

## Principles

- **Typography carries the hierarchy**, not boxes: size, weight and the muted colour separate levels.
- **Hairline rules instead of cards.** Lists are rows divided by 1 px `border` lines and aligned in columns. A bordered `surface` panel is reserved for the element that needs to stand out (the next lesson, the join block, the first-run checklist, the review side panel, the block being edited in the builder) and for a set of equal choices (the two sign-up choices); a page has one such element or one such set.
- **No shadows on page content.** `shadow-raised` exists only for menus, popovers and dialogs that float above the page.
- **One accent per screen.** The filled `accent` button marks the single primary action of a view; everything else is a quiet button, a text button or a link.
- **Status is a word**, optionally preceded by a small dot in the state colour ([states](states.md)); no filled pills.

## Typefaces

- **Golos Text** (a humanist sans designed for Cyrillic first; Latin and Cyrillic) for all interface text, weights 400, 500 and 600.
- **Literata** (a book serif; Latin and Cyrillic) only for page titles and greetings, weight 400, and for quoted tutor feedback in italic.
- **JetBrains Mono** (Latin and Cyrillic) for codes such as the tutor code and for code blocks in restricted Markdown.
- All three are licensed under the SIL Open Font License and self-hosted as WOFF2 files under the OVC origin ([ADR-0008](../../../docs/decisions/0008-hosting-and-data-residency.md)); no font CDN.

## Type scale

| Token | Family | Size / line height | Weight | Use |
|---|---|---|---|---|
| `text-display` | Literata | 36 / 44 | 400 | The Today and Home titles and greetings on computers (design slice step L, pending owner review) |
| `text-title` | Literata | 28 / 36 | 400 | Page titles at every width, except Today and Home on computers; dialog titles, the assignment title (design slice step L, pending owner review) |
| `text-heading` | Golos Text | 18 / 26 | 500 | Join block state, large inline headings |
| `text-body` | Golos Text | 15 / 22 | 400 | Body text on computers |
| `text-body-phone` | Golos Text | 16 / 24 | 400 | Body text below 768 px and every input at any width (16 px avoids zoom on iOS) |
| `text-strong` | Golos Text | 15 / 22 | 500 | Names in rows, button labels, emphasis |
| `text-small` | Golos Text | 14 / 20 | 400 | Secondary lines, sidebar items, table cells |
| `text-label` | Golos Text | 13 / 18 | 600 | Section labels above lists, in `text-muted`, sentence case (never upper case); at weight 500, counts in the sidebar and timestamps (interface rework stage, change U2, pending owner review) |
| `text-caption` | Golos Text | 12 / 16 | 500 | Only the phone frame: the bottom bar's labels and count badges and the More sheet's avatar and counts, whose phone design is deferred (owner's decision of 2026-11-23 on change U2, pending owner review) |

Times, dates and counts use tabular figures (`font-variant-numeric: tabular-nums`).

## Spacing, radius, elevation, layout

- **Spacing:** a 4 px base (`--spacing: 4px` in the Tailwind theme, independent of the root font size) with the steps 4, 8, 12, 16, 24, 32, 40, 48 and 64. Sections on a page are 40 apart; list rows have 13 px vertical padding.
- **Radius:** `radius-s` 6 (sidebar items, small inputs, segmented controls), `radius-m` 8 (buttons, inputs), `radius-l` 10 (panels, dialogs), `radius-full` (avatars, state and tutor dots). Avatars are 32 px (small), 40 px (medium, the chat list rows; R3a, pending owner review) and 56 px (large); an initials avatar on a relationship colour uses that colour mixed 16 % into `surface` in sRGB with the initial in `text`. In the Tailwind theme they are `--radius-sm`, `--radius-md`, `--radius-lg` and `--radius-full` (utilities `rounded-sm`, `rounded-md`, `rounded-lg`, `rounded-full`), because `rounded-s` is Tailwind's start-side utility.
- **Elevation:** `shadow-raised` `0 8px 24px rgba(36,34,29,.12)` for menus, popovers and dialogs only. Dark theme uses a `border-strong` outline instead.
- **Targets:** from 1024 px with a fine pointer, buttons and inputs are at least 40 px tall, sidebar items 32 px tall and the sidebar's icon buttons 28 × 28 px; below 1024 px or with a coarse or absent pointer (`pointer: coarse` or `pointer: none`), every target is at least 44 × 44 px. Links inside running text are exempt, as WCAG 2.5.8 allows.
- **Layout widths:** the sidebar is 200–320 px, default 232 px (redesign R1b, pending owner review) and its collapsed icon rail 64 px, with every rail control 44 × 44 px at any pointer (change R1a of the visual redesign plan); the content area keeps a side padding of 56 px, and each page caps its own width by its width type (next item); while the rail shows, the fluid and wide caps grow by the saved sidebar width minus 64 px, so such a page's end edge stays put, and a reading page moves with the wide column's start edge (redesign R14, pending owner review); reading width is at most 720 px, and running text inside it at most 68 `ch` (`--container-running-text`, utility `max-w-running-text`; interface rework stage, change U2, pending owner review); the main column and a 300 px side column (`--container-aside`) sit 64 px apart. The quick-create dialog is 324 px wide (`--container-quick-create`, `w-quick-create`), capped by the viewport (pending owner review). Breakpoints are 768, 1024 and 1280 px.
- **Page widths** (redesign R14, replacing design slice step L's two widths, pending owner review): every page declares one of three width types through `Page`, and the signed-in frame's `main` has no cap of its own. `fluid` (Schedule, Messages, Students, Groups, Library, Issued and Needs checking) fills the content width up to the 1920 px safety cap `--container-fluid` and is centred beyond it. `wide`, the default (Today, Home, Lesson, the student card, the group page, the issue page, Review, My tutors, the student's Homework, the Builder and Settings), is centred and at most 1440 px (`--container-wide`), so a 300 px side column stays near its main column. `reading` (New lesson, New task, Issue assignment, the student's Assignment, the not-found and placeholder pages, and every public and token page) is at most 720 px and starts at the start edge of a centred 1440 px column, where a wide page's heading starts. Every `Page` element a route renders itself, its loading, failure and not-found states included, carries the same type. A route chunk's own loading and failure pages are fluid on a fluid route and reading otherwise; a reading page starts where a wide page's heading starts, so no heading moves sideways when the chunk arrives. `--container-page` (1232 px) now caps only the public frame.
- **Side column** (owner's decision of 2026-11-08, pending owner review): from 1280 px the main column and the side column sit side by side; below 1280 px the side column follows the main column in one column, because at 1024 px a side column would leave the main column only 300 px. The side column comes after the main column in the document, so reading and tab order match the stacked order.

## Colours

| Token | Light | Dark | Use |
|---|---|---|---|
| `bg` | `#F5F1E8` | `#1B1914` | Page background (warm paper / night ink), one flat colour with no image, glow or gradient |
| `surface` | `#FFFFFF` | `#24211B` | Highlighted panels, the review side panel, dialogs |
| `field` | `#FFFFFF` | `#2A2720` | Inputs and text areas |
| `sidebar` | `#EDE8DC` | `#1F1C17` | Sidebar background |
| `hover` | `#E9E3D6` | `#2F2B24` | Hovered and current sidebar items, hovered rows, segmented control track |
| `border` | `#DDD6C6` | `#3A362D` | Hairline rules between rows and around panels (decorative only) |
| `border-strong` | `#857C6B` | `#7D7667` | Input and control boundaries (≥ 3:1) |
| `text` | `#24221D` | `#EFE9DC` | Primary text |
| `text-muted` | `#6A6458` | `#ADA593` | Secondary text, section labels, sidebar group labels and counts |
| `icon` | `#736C60` | `#9C9587` | Outline icons; not for text |
| `accent` | `#56632F` | `#A7B47A` | The one primary button per view, current-tab underline, selected radio and checkbox (olive); never a state colour |
| `accent-hover` | `#4A5628` | `#B5C189` | Hovered primary button |
| `on-accent` | `#FFFFFF` | `#1B1914` | Text on `accent` |
| `accent-text` | `#4B5729` | `#BCC88F` | Links, accent text, and the state colour for states that invite the viewer to act (starting soon, needs checking, wants to join) |
| `focus` | `#56632F` | `#A7B47A` | 2 px focus ring with 2 px offset |
| `success` | `#2E6B4F` | `#86C3A4` | Checked, accepted (pine, distinct from the olive accent) |
| `warning` | `#8A5A12` | `#D9A75E` | Due soon, late, needs attention |
| `danger` | `#A3352A` | `#E58A7C` | Errors, destructive actions, wrong answers, cancelled |
| `info` | `#3F5E7A` | `#93B3D1` | Submitted, informational |
| `live` | `#B9442F` | `#E8907F` | Lesson live now, recording (always with its word and the live dot); as text only on `bg` and `surface` |
| `live-tint` | `#F8ECEA` | `#3F3129` | Background of a live lesson's block in Schedule, beside its audience edge; its status word is in `text` beside the live dot (redesign R5a of the [visual redesign plan](../../plans/redesign.md), pending owner review) |
| `scrim` | `rgba(36,34,29,.32)` | `rgba(0,0,0,.5)` | The dimmed page behind a modal overlay (decorative); Schedule quick create alone uses a transparent backdrop while it is anchored to its slot, so the slot stays visible, and the scrim once it is centred, with the page still inert (pending owner review) |
| `mine` | `#DDE0D5` | `#333727` | The bubble of the caller's own messages in Messages; others' bubbles use `surface` (interface rework stage, specified 2026-11-23 by change U1b from the prototype the owner approved, pending owner review; built by M1 on 2026-11-24) |
| `accent-soft` | `#E2EBCA` | `#39421B` | The open chat's row in the Messages list. Introduced by R15 with R17's planned values; R17 owns the final values (pending owner review) |

The light and dark values come from the owner's two palettes of 2026-11-27, "Warm paper" and "Warm paper · night, ink"; `field`, `hover`, `border-strong` (light), `accent-hover`, `focus` and `scrim` are derived so that every pair below holds, and `icon` and the status colours (`success`, `warning`, `danger`, `info`) are unchanged and still hold their pairs (redesign R0 of the [visual redesign plan](../../plans/redesign.md), owner's palette decision of 2026-11-27, pending owner review).

Measured contrast:

| Pair | Light | Dark |
|---|---|---|
| `text` on `bg` / `surface` / `field` / `sidebar` / `hover` / `mine` | 14.1 / 15.9 / 15.9 / 13.0 / 12.4 / 11.9 | 14.5 / 13.3 / 12.3 / 14.0 / 11.6 / 10.1 |
| `text-muted` on `bg` / `surface` / `field` / `sidebar` / `hover` | 5.2 / 5.9 / 5.9 / 4.8 / 4.6 | 7.2 / 6.6 / 6.1 / 6.9 / 5.8 |
| `text-muted` on `mine` | 4.39, not used (see below) | 5.0 |
| `text`, `text-muted`, `accent-text`, `accent`, `icon` on `accent-soft` (R15, against today's palette) | 12.84, 4.74, 6.30, 5.27, 4.20 | 8.82, 4.36 (fails, see below), 5.99, 4.80, 3.59 |
| `accent-text` on `bg` / `surface` / `sidebar` / `hover` / `mine` | 6.9 / 7.8 / 6.4 / 6.1 / 5.8 | 9.9 / 9.0 / 9.5 / 7.9 / 6.9 |
| `on-accent` on `accent` / `accent-hover` / `danger` | 6.5 / 7.9 / 6.8 | 7.9 / 9.2 / 6.9 |
| `success` / `warning` / `info` on `bg` / `surface` / `sidebar` (lowest) | 5.2 / 4.8 / 5.6 | 8.4 / 7.8 / 7.8 |
| `danger` on `bg` / `surface` / `field` / `sidebar` / `hover` | 6.0 / 6.8 / 6.8 / 5.5 / 5.3 | 6.9 / 6.3 / 5.9 / 6.7 / 5.5 |
| `live` on `bg` / `surface` | 4.7 / 5.3 | 7.3 / 6.7 |
| `text` / `text-muted` on `live-tint` (redesign R5a, computed 2026-11-27, pending owner review) | 13.8 / 5.1 | 10.3 / 5.1 |
| the `live` dot on `live-tint`, a graphic at least 3:1 | 4.6 | 5.2 |
| `icon` on `bg` / `surface` / `field` / `sidebar` / `hover` / `mine` | 4.6 / 5.2 / 5.2 / 4.3 / 4.1 / 3.9 | 5.9 / 5.4 / 5.0 / 5.7 / 4.7 / 4.1 |
| `border-strong` on `bg` / `surface` / `field` / `sidebar` / `hover` | 3.7 / 4.1 / 4.1 / 3.4 / 3.2 | 3.9 / 3.6 / 3.3 / 3.8 / 3.1 |
| `focus` on `bg` / `surface` / `field` / `sidebar` / `hover` / `mine` | 5.8 / 6.5 / 6.5 / 5.3 / 5.1 / 4.9 | 7.9 / 7.2 / 6.7 / 7.6 / 6.3 / 5.5 |
| `accent` (checkbox, radio, current tab) on `bg` / `surface` / `field` / `mine` | 5.8 / 6.5 / 6.5 / 4.9 | 7.9 / 7.2 / 6.7 / 5.5 |
| `bg` on `success` (the first-run checklist's check mark) | 5.6 | 8.7 |

Every text pair meets WCAG AA for normal text (4.5:1); `icon`, `border-strong` on every background a control sits on (`bg`, `surface`, `field`, `sidebar`, `hover`) and the focus ring meet 3:1, and `frontend/scripts/palette.test.ts` checks every pair in this table from `styles.css` except the one marked not used. Controls therefore never change their own fill to `hover`: a hovered quiet button fills with `surface`, and the segmented control's track is `hover` with its selected segment on `field` outlined by `border-strong` (4.1:1 light and 3.3:1 dark against the segment's own `field`, 3.2:1 and 3.1:1 against the track; the pressed segment also changes its label to `text` and weight 500). In the light theme `field` equals `surface`, so an input inside a panel or a dialog is marked by its `border-strong` outline alone, and a quiet button's hover fill is not visible inside a `surface` panel. The current sidebar item's `hover` fill is decorative (1.05:1 against `sidebar` light, 1.2:1 dark); it is identified by weight 500, `text` colour and `aria-current`. `border` (1.3:1 light and 1.5:1 dark on `bg`) is used only where the boundary carries no meaning (redesign R0 of the [visual redesign plan](../../plans/redesign.md), owner's palette decision of 2026-11-27, pending owner review).

Usage rules that keep the pairs above (redesign R0 of the [visual redesign plan](../../plans/redesign.md), owner's palette decision of 2026-11-27, pending owner review):

- **Own bubbles in the light theme:** `text-muted` on light `mine` is 4.39:1, so inside one's own bubble (`[data-own] [data-bubble]`) secondary text (the time, edited mark and ticks, deleted, erased and reclaimed lines, the quoted snippet with its reclaimed note, attachment details) takes `text` in the light theme through one scoped rule in `styles.css`; the dark theme keeps `text-muted` (5.0:1).
- **The open chat's row:** `text-muted` on dark `accent-soft` is 4.36:1 against today's dark palette, so on the selected row of the Messages list the preview line and the time take `text` in both themes (R15, pending owner review). R17 rechecks `text-muted` on `accent-soft` with its lifted palette before it restores `text-muted` on the selected row.
- **`live` text** stands only on `bg` and `surface`; on `sidebar` or `hover` (4.37:1 and 4.18:1 light) the live label is in `text` beside the live dot. A tinted surface added later (a selected row, a live panel) states its own pairs in this table and keeps `live` text off it.
- **Control boundaries** use `border-strong`; the decorative `border` never marks a control.

### Tutor colours

A relationship's colour labels a tutor's items in the student's views ([states](states.md#tutor-labels)) as an 8 px dot. It is always shown together with the tutor's name or initials, never alone. The palette is muted and earthy so it sits beside the olive accent without competing with it; `slate` is its most vivid blue, which keeps it apart from `info` (design slice step C, pending owner review).

| Key | Word | Light | Dark | On `bg` / `surface` (light) | On `bg` / `surface` (dark) |
|---|---|---|---|---|---|
| `clay` | brown | `#6E3D22` | `#C29582` | 7.9 / 8.9 | 6.6 / 6.0 |
| `slate` | blue | `#13759D` | `#5E9AC8` | 4.6 / 5.2 | 5.8 / 5.3 |
| `moss` | green | `#2B5037` | `#848F7E` | 8.1 / 9.1 | 5.2 / 4.7 |
| `plum` | purple | `#7A5E81` | `#B183AE` | 5.0 / 5.6 | 5.6 / 5.1 |
| `ochre` | mustard | `#7F6B37` | `#CFB87C` | 4.6 / 5.2 | 9.0 / 8.3 |
| `teal` | teal | `#2F7475` | `#54AEA4` | 4.8 / 5.4 | 6.7 / 6.1 |
| `rust` | pink | `#9D5264` | `#F5ABBD` | 4.9 / 5.5 | 9.6 / 8.7 |
| `ink` | grey | `#50555E` | `#BFC0CD` | 6.6 / 7.5 | 9.7 / 8.9 |

Measured on 2026-11-08 with CIE76 (sRGB to CIE Lab, D65): the closest palette pair is `plum`–`ink` at 21.7 in the light theme and `clay`–`ochre` at 24.4 in the dark theme; the closest value to a state colour (`info`, `success`, `warning`, `danger`, `live`, `accent`) is `moss`–`success` at 12.4 and `ink`–`info` at 14.9; the contrasts on the new `bg` and `surface` were recomputed on 2026-11-27, the lowest being 4.6 (`slate` and `ochre` on light `bg`) and 4.7 (`moss` on dark `surface`) (redesign R0 of the [visual redesign plan](../../plans/redesign.md), owner's palette decision of 2026-11-27, pending owner review). The thresholds are at least 20 between palette values and at least 12 to a state colour in both themes, and `frontend/scripts/palette.test.ts` computes all three measures from `styles.css` (design slice step C, pending owner review). The keys keep their stored names; the words people hear and see in tooltips follow the colours.

Group colours use the same palette.

## Components

- **Sidebar item:** 16 px outline icon in `icon`, label in `text-small`, optional count in `text-caption` `text-muted` aligned right; `radius-s`; `hover` background on hover and for the current page, where the label turns `text` and weight 500. Unavailable items are never shown.
- **Bottom bar** (slice 10 change G0, pending owner review; phones below 768 px, [navigation](navigation.md#frames)): 56 px plus the bottom safe area, `sidebar` background, a 1 px `border` rule above; equal-width items, each a 20 px outline icon in `icon` above a label in `text-caption` `text-muted`, at least 44 × 44 px; the current item's icon and label in `text`, the label at weight 600, on a 32 × 24 px `hover` pill behind the icon; a count is a badge at the icon's top right in `text-caption` `text` on `surface` with a 1 px `border-strong` outline and `radius-full`.
- **Sheet** (slice 10 change G0, pending owner review): a modal dialog anchored to the bottom edge, `surface` background, `radius-l` on its top corners only, `shadow-raised` (a `border-strong` outline in the dark theme), at most 80 % of the window's height, over the same dimmed page as the sidebar overlay; rows at least 48 px high with a 20 px icon and a label in `text-body-phone`, separated by 1 px `border` hairlines.
- **Row:** a grid of columns on one baseline, 1 px `border` above, the last row also closed by a rule below. A whole-row link highlights with `surface` on hover.
- **Page header** (design slice step L, pending owner review): one line with the title on the left and, on the right, the page's main action and a menu for its rare actions; it wraps below the title when the line is too narrow.
- **Table** (design slice step L, pending owner review): lists of people and things are semantic tables with column headers in `text-label` `text-muted`, rows separated by 1 px `border` hairlines with no striping, the name cell as the row header holding the row's link when it has one, and row actions in the last cell, so a row never nests buttons inside a link. A row highlights with `surface` on hover. Long words wrap inside their cell, except a name that is the row's link in Students and Groups, which is cut with an ellipsis on one line. Below 768 px secondary columns are hidden and their content is shown under the name in the first cell, so the table never scrolls sideways and keeps its table semantics.
- **Settings row** (design slice step L2 and Settings redesign, pending owner review): a 1 px `border` rule above, the label in `text-strong` with an optional `text-small` `text-muted` description in a 240 px column (`--container-settings-label`), the value or control beside it from 768 px and below it under 768 px. The blocked-students table and export contents span both row columns below the heading to keep their actions on one line at 1024 px.
- **Settings layout widths** (Settings redesign, pending owner review): a 218 px navigation column, 24 px gap and `minmax(0,1fr)` section column from 1024 px; below 1024 px the same 44 px navigation targets wrap above the section. The page header stands above the grid. The profile avatar is 96 px; other shared avatar sizes stay unchanged.
- **Composer** (design slice step D3, pending owner review): a field on `field` with a `border-strong` outline that starts at one line and grows to eight, an icon button for attaching files with its accessible name, and the primary button for Send; it sits under a 1 px `border` rule at the bottom of the conversation.
- **Swatch picker** (design slice step C, pending owner review): a group colour is chosen from eight round 32 px swatches with no visible names, each a native radio covering a 44 px target (40 px from 1024 px with a fine pointer); the radio's accessible name and the tooltip are the plain colour word; the chosen swatch has a 2 px `text` ring with a 2 px offset and a check mark in `bg`, so the selection never depends on hue; the focus ring is the shared `focus` ring outside it; arrow keys move the choice as native radios do.
- **Filter row** (design slice step L, pending owner review): a list's tabs, search and filters sit in one row above its table from 1024 px, and wrap below.
- **Primary button:** `accent` fill, `on-accent` label, `radius-m`, 40 px tall (48 px for the join button).
- **Quiet button:** transparent with a 1 px `border-strong` outline and `text` label; hover fills with `surface`.
- **Text button:** `accent-text` label with no underline and a `hover` background on hover, as the shared rule [Actions, links and Back](#shared-interface-rules) defines (redesign change R2b, pending owner review).
- **Tabs** switch between panels of one view (the homework status tabs, the issue page's Submissions and Analytics): text labels in `text-muted`; the current tab is `text`, weight 500, with a 2 px `accent` underline on the shared rule. They follow the ARIA tabs pattern: `tablist`, `tab` with `aria-selected` and `aria-controls`, `tabpanel`, a roving `tabindex` and the arrow, Home and End keys. When a tab changes the address, the tabs are links with `aria-current="page"` instead.
- **Segmented control** filters a view (the student's tutor filter): a labelled `group` of buttons with `aria-pressed` on a `hover` track; the pressed segment sits on `field` with a `border-strong` outline and `text` label, the others are `text-muted`.
- **Panel:** `surface` with a 1 px `border` and `radius-l`, padding 20–24 px.
- **News dot:** a 7 px `accent-text` dot on an icon button that hides counts (the hidden sidebar's "Show sidebar" button); never the only signal, the accessible name says it too.
- **Inputs:** `field` background, 1 px `border-strong`, `radius-m`, `text-body-phone` size at every width. A large title input (the assignment title) keeps at least a bottom `border-strong` rule.

## Shared interface rules

The interface rework stage's shared rules ([plan](../../plans/ui-rework.md), D4 and D5, from the UI guidelines research's gaps G5, G9 to G13, G17, G19 to G21 and G23), written once here and built once in `frontend/src/components/ui/` (interface rework stage, specified 2026-11-23 by change U1b from the prototype the owner approved, pending owner review; built by change U2 in `Form.tsx` (`FormActions`), `FormProblems.tsx` (the error summary and the field problems), `Tabs.tsx` (`RouteTabs`, `SegmentedControl`) and `formRoute.ts` (long forms as pages), pending owner review):

- **Dialog and form buttons:** the primary or danger action comes first, on the left, then a quiet Cancel. The confirmation of every dangerous action is the filled `danger` button, `dangerFilledButtonClass` in `Form.tsx` (change P1b, pending owner review), as the dangerous-actions rule below says; the outline `danger` style was removed by change D2 of row D (pending owner review). The button names the consequence in its label ("Delete the group", "Remove from the group"), never colour alone or "OK".
- **Error summary:** a form with more than three fields shows, on a refused submit, a summary above the form in the `danger` notice style: a heading ("Check these fields") and a list of links, one per problem, each with the same wording as its inline message and moving focus to its field, drawn in `danger` with no underline at rest and an underline on hover (redesign change R2a, owner's decision of 2026-11-27, pending owner review); the summary takes focus when it appears. Forms of three fields or fewer show inline messages only.
- **Actions, links and Back** (redesign change R2a, owner's decisions of 2026-11-27 from the [actions reference study](../../research/ui-reference-actions-2026-11-27.md), pending owner review): an action is a button and navigation is a link; neither changes into the other for its looks.
  - **Text button:** a minor action (Undo, Retry, Remove question, Resend) stays a `<button>` drawn as `accent-text` with no underline, a `hover` background on hover and the shared focus ring, `textButtonClass` in `Form.tsx`. A text button that starts a line under left-aligned text cancels its start padding in that consumer (`-ms-3`), so its label starts with the text, as the student confirmation banner's Resend does; in a row, a cell or beside another button it keeps its padding (redesign change R2b, pending owner review).
  - **Standalone link:** a link that stands on its own (a panel's "Open the homework list", a row title, a footer link) has no underline at rest and an underline on hover, `linkClass` in `Form.tsx`; the invitation page's privacy policy link is a standalone link that still opens in a new tab (`LegalLink` with `placement="standalone"`); a link that keeps its own box, such as a group member's name cut with an ellipsis, adds `hover:underline` to that box (redesign change R2b, pending owner review).
  - **Link in running text:** a link inside a sentence or a block of text keeps its underline: message bodies, Markdown task text, answers and legal documents, and links inside a sentence such as the sign-up consent and the check-email page's "Sign in", because `accent-text` reaches only about 2 : 1 against body text in light and 1.5 : 1 in dark, below the 3 : 1 that would let colour alone mark it (WCAG 1.4.1). This widens the redesign plan's "underlining only in message text".
  - **Back:** `BackLink` in `components/ui/`: a left arrow icon hidden from assistive technology and "Back to …" naming the destination, in `text-muted` with no underline, `text` on hover; its place and its return of focus follow [navigation](navigation.md#rules).
  - **Identifiers:** no interface label shows an internal identifier; the shareable tutor code and its Copy action stay.
  - **Enforcement:** `pnpm check:classes` refuses, in a `className` it can resolve, an `underline` class at rest or an arbitrary text decoration in any file outside the running-text list and the pending list of the Messages files left to R3 (`pendingInR3`) in `scripts/check-tailwind-classes.ts`; R2b emptied and removed the feature list (pending owner review). A listed file that no longer underlines anything fails the check. Inline styles and style sheets are outside the check and are reviewed by hand.
- **Inline errors:** an inline message clears as soon as its field becomes valid, on input, not on the next submit; a server refusal stays until the field changes.
- **Optional fields and hints:** an optional field's label ends with "(optional)"; a hint stands below the label and above the field, linked by `aria-describedby`; a placeholder is never the only label.
- **Temporarily unavailable buttons** stay focusable with `aria-disabled="true"` and say when they become available, for example "Send again in 42 s", updated at most once a second and announced only when they become available. The only such button, the confirmation resend of "Check your email", keeps its separate line "You can send it again in {seconds} s." until change L1, which changes the sign-up pages, because U2 changes no phone test beyond the approved replacements (owner's decision of 2026-11-23 on change U2, pending owner review). A button that stays unavailable until the user acts, rather than for a time, says why instead of when: the drop zone of a full `file` question on the student's work page keeps `aria-disabled="true"` with the hint "You have added the maximum of {count} files" (change H2, pending owner review).
- **Failures and results:** a failed action shows its error inline in the page, near the action, as a notice; toasts report results only, never a failure.
- **Dangerous actions** (the owner's rule of 2026-11-26, from the [destructive actions research](../../research/destructive-actions-2026-11-26.md), pending owner review): an action is dangerous when it ends a relationship, removes someone's access, deletes or erases data, makes an issued link or code stop working, or ends or cancels a lesson for others; everything else is routine, even when it removes something.
  - **Placement:** a dangerous action is never a visible button among ordinary actions. It is the last item of the menu of the thing it acts on, after a separator when ordinary items stand above it: the item's "More actions" menu (a member, a tutor, a message, a library row), the page header's actions menu (a card, a group, a lesson, an assignment, the account) or a section's small menu (the export, the invitation link, the tutor code). Its menu item uses `danger` text with a warning icon and names the outcome ("Stop studying", "Remove from group").
  - **Confirmation:** it always opens a dialog first: a title that asks about the action and names the object, a body that says what changes, who is told and whether it can be undone, then the confirm button named by its outcome, filled `danger`, and a quiet Cancel, which takes focus on open; Escape cancels; on close focus returns to the menu button, or, when the item is gone, to the list's heading or to the result notice that takes focus, and the result is announced. One filled `danger` style serves every dangerous confirmation. No dialog asks to type a name; account deletion keeps its password field.
  - **Undo:** the action notices of reversible results (Add back, Undo) stay after the confirmation as a second safety net.
  - **Status:** built on the student's pages by change P2; on the group page, the student card, Teaching settings, My data and Account settings by change D1 of row D (`feat/ui-rework-danger-actions`, pending owner review); and on the lesson page, messages, library, issue page and join requests by change D2 of row D of the [interface rework plan](../../plans/ui-rework.md) (`feat/ui-rework-danger-actions-lesson`, pending owner review).
- **Action notices** (change P1a, pending owner review): the result of a reversible action is a notice with a `border` hairline, `radius-md`, the result text as a status and one text button ("Undo", "Add back") on its right, wrapping under the text when narrow; the button takes focus when the notice appears, and an inline refusal stands under the row in `danger` text ([pages](pages.md#shared-behavior)).
- **Reading width:** running text (descriptions, instructions, feedback, legal text) is capped at 68 `ch`; tables, the calendar and Messages are not. U2 applies it to the restricted Markdown renderer (instructions, feedback, descriptions) and the lesson description (pending owner review).
- **Type scale:** `text-caption` merges into `text-label`: counts and timestamps use `text-label` at weight 500, section labels keep weight 600; `text-small` and `text-body` stay two sizes on computers as the prototype shows them, and the phone sizes do not change, because the phone design is deferred: the phone frame keeps `text-caption` (owner's decision of 2026-11-23 on change U2, pending owner review).
- **Tabs and filters:** one pattern per concept: ARIA tabs (`tablist`, arrow keys) for panels inside one page, links styled as tabs for Homework routes, a section list of links, vertical from 1024 px, for Settings (Settings redesign, pending owner review), a segmented control for a filter of up to four options and a select beyond four. The back link keeps its order below the page header, as the owner decided on 2026-11-22. U2 builds the route tabs (Homework, Students and the student card's sections) and the segmented control (the student's tutor filter, Schedule's Week and Month, the review feedback's Write and Preview); in-page ARIA tabs are built with the first page that needs them (owner's decision of 2026-11-23 on change U2, pending owner review).
- **Long forms are pages:** New lesson and Issue are routes at every width (`/schedule/new`, `/homework/issue`, [navigation](navigation.md#tutor-addresses)), so resizing never switches between a dialog and a page; arriving moves focus to the page heading, a browser Back leaves them, and leaving returns focus to the control that opened the page when the page the user came from still holds it. Back, Cancel and the back link go one step back in the browser history when the page was opened from a control of OVC, and otherwise replace the page with its fallback (`/schedule`, `/homework/library`); the opening control takes focus once the page it came from renders it again, unless the user moved focus meanwhile or a result notice takes it (pending owner review). The schedule quick-create dialog is a short form: it keeps its draft and focus when resized, centres below the grid breakpoint and fills the screen below 768 px, remaining a dialog at every width (pending owner review).

## Illustration and iconography

- **Icons:** one outline icon set with rounded joins and 1.3 px strokes at 16 px (20 px on phones, that is below 768 px, in the frame and on every page, from slice 10 change G1; the stroke stays 1.3 px at both sizes), using `currentColor`. No emoji or typographic symbols stand in for icons.
- **Empty states:** a short heading in `text-heading`, one sentence and a primary action; where the page's primary action already stands in its header, the empty state does not repeat it and its sentence names that action as the next step, keeping only actions the header lacks (the Library's empty root and empty folder, R7a of the visual redesign plan, pending owner review). Illustrations, if added later, are single-colour line drawings in `icon`, at most 160 px tall, decorative (`alt=""`).

## Motion

- **Durations:** 120 ms (hover, press), 200 ms (menus, toasts, sidebar collapse: the sidebar's `width`, the content's `padding-inline-start` and the page's `max-width` together, only between the sidebar and the rail), 280 ms (dialogs); easing `cubic-bezier(.2,.8,.2,1)`.
- **The live dot** pulses once every 2 seconds.
- **With `prefers-reduced-motion: reduce`:** transitions are removed, changes appear at once, and the pulse stops.

## Theme selection

The `theme` preference is `light`, `dark` or `system`; `system` follows `prefers-color-scheme`. The chosen theme is applied before first paint to avoid a flash. A visitor who is not signed in chooses it with the theme switch of the public frame; the choice is stored under the same key, and the account's preference replaces it at sign-in (redesign R12, pending owner review).

## Resizable panels

Redesign R1b, pending owner review. The sidebar is 200–320 px, default 232; the chat list is 280–480 px, default 340, including its 16 px end padding and border. Messages no longer uses `--container-aside`. The expanded page cap stays 1232 px; the rail cap is 1168 px plus the saved sidebar width, replacing `--container-page-rail`; redesign R14 (pending owner review) replaces both with the cap of each page's width type, grown by the saved sidebar width minus 64 px in rail form. Conversation start padding in two-pane mode is 28 px, within its 480 px minimum. Separator changes are never animated; collapse and expansion retain their existing motion.

Separator hit areas are outside the scrollers: 28 px with a fine pointer from 1024 px, 44 px otherwise. The sidebar hit area extends into the page padding; the list hit area covers 16 px of list padding and 12/28 px of conversation padding. A 4 px accent line and 12 × 32 px grip are centred on the border, visible on hover, visible keyboard focus and drag, and always with a coarse pointer.
