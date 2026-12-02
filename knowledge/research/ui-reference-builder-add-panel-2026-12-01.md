# Builder add-block control placement: reference study, checked 2026-12-01

Status: agent research, checked 2026-12-01 from public sources; decides nothing. Product behavior is volatile; recheck before relying on it. Supplies the reference study that the AGENTS.md UI work rule requires for a change that moves the builder's add-block control. "FP" marks a first-party source, "TP" a third-party one; numbers refer to the source list at the end.

## Scope and OVC baseline

The owner, after a demo of the homework builder, reported that the add-block panel in the right-hand column goes unnoticed. He asked for it below or above the blocks, and, if below, for it to move along as blocks are added, staying at the end of the list.

Today ([pages: Builder](../design/web/pages.md#builder), plan `knowledge/plans/r7b-homework-builder.md`, code `frontend/src/features/builder/BuilderPage.tsx` and `AddBlockChoices.tsx`):

- **Wide layout** (at least 1048 px of editor content): a 200 px navigation column, the editor, and a 240 px "Add block" panel on the right. The panel is a section headed "Add block" with three groups, Materials (Instruction, Material), Checked automatically (Single choice, Multiple choice, Short text, Number) and Checked by you (Long text, File), each type a button with an icon hidden from assistive technology and a one-line hint.
- **Narrow layout and phone:** an "Add block" menu button with the same grouped entries, after the blocks on the phone.
- **Insert position:** after the last focused block, or at the end; unavailable through `aria-disabled` at 100 blocks.
- **Focus contracts that name the control:** after confirmed Delete of the last remaining block, and for the `no_blocks` issue problem, focus goes to "the current add-block control (menu button or panel heading)"; a cancelled Material picker returns focus to the panel's Material button; switching width moves focus between the panel heading and the menu button. The same element id belongs to whichever control renders.
- **Phone frame:** the phone layout has a bottom navigation bar; `main` already carries bottom padding and `scroll-padding-bottom` so that no focused element hides under it (WCAG 2.4.11, [navigation](../design/web/navigation.md)).

### Candidate OVC layout (coordinator's static mockup)

A static mockup made for the owner, not a specification, at `backend/tmp/mockup/ovc-updates.html` in the main checkout (untracked, read 2026-12-01), tab "Конструктор и банк":

- the blocks in one column under the title row (title, "Сохранено", Preview, Issue), with no navigation column and no right-hand panel;
- under the last block an "Добавить блок:" bar, `position: sticky` at 12 px from the viewport's bottom, with a dashed accent border and a shadow, holding the types as inline chips in one wrapping row: Один вариант, Несколько вариантов, Короткий ответ, Развёрнутый ответ, Текст, and an accented "Из банка заданий";
- above the blocks two chips, "Блоки" and "Банк заданий", and below the bar a "Банк заданий" section (subject select, topic list with counts, search, task rows with "Добавить"), labelled in the mockup as an idea awaiting a proposal.

Differences from the specification that the owner's reaction should settle: the bar shows six entries where the specification lists exactly eight types (Material, Number and File are missing; "Текст" presumably means Instruction); it has no group names or hints; and the task bank is not specified anywhere, so "Из банка заданий" would be a separate homework specification change (and a proposal, being large), not part of moving the control.

## How the compared products solve it

### Google Forms

- A floating set of buttons, including "Add question", sits beside the form; the screen reader guide describes it as a floating set at the form's start [1].
- Ctrl+Shift+Enter (Command on Mac) adds a question after the focused item; Ctrl+I then a letter inserts a title, image, video or section after it [1].
- Reorder with Ctrl+Shift+K and Ctrl+Shift+J [1].
- Follows the list end: no; it follows the focused question rather than the end. Insert-between: yes, after the focused item. Phone: the guide covers only desktop [1].

### Tally (and Typeform)

- Tally's editor works like a text document: a "+" button lists the blocks, "/" opens the same list, and typing starts a block [2]; "/" plus a term inserts that block, "/q" a question with its input [3].
- Blocks are selected with Esc and arrows and moved with Ctrl/Cmd+Shift+arrow [3].
- Follows the list end: the insertion point is the cursor, so wherever the author is typing. Insert-between: yes, natively. Phone: not described [2, 3].
- Typeform's help article on adding questions to a page answered 403 to the fetch; its search summary mentions "+ Add content" and a hover "+" on a page, but that was not verified.

### Notion

- On a computer, a "+" appears in the left margin on hover beside a line and opens the menu of block types; "/" plus a name inserts a block [4].
- On phones there are no hover icons or "/" commands; a "+" on the editing toolbar above the keyboard opens the full menu [4].
- Follows the list end: no, it is per line. Insert-between: yes, at any line. Keyboard: "/" from any line.

### Yandex Forms

- On the Constructor tab the first question is chosen from a list of popular questions, with "Show all questions" for the full list [5].
- Further questions are inserted by hovering over a block's top or bottom edge and clicking the add icon, placing the question above or below that block [5].
- A Contents panel on the right reorders questions and adds pages; questions also drag by a move icon [5]. The button at the form's bottom adds pages, not questions [5].
- Follows the list end: no. Insert-between: yes, hover-only. Keyboard and phone: not described.

### Microsoft Forms

- "Add new" adds a question [6, 7]; the section guide says to scroll to the bottom of the form to add one [7], so the control sits after the last question.
- Up and Down arrows on a question's right reorder it; "Copy question" duplicates [6].
- Follows the list end: yes, as a plain control after the last item, not sticky. Insert-between: not documented; a public Q&A thread reports new questions landing at the end (TP, from a search result, not opened). Phone: only preview is documented [6].

### Moodle quiz editing

- An "Add" link opens a menu with "a new question", "from question bank" and "a random question" [8]; page breaks and section headings can be inserted between questions, and questions move by dragging a crosshairs icon [8, 9].
- Where the "Add" menus sit (per page, top or bottom) is shown only in screenshots; a university guide in search results places it at the far right of each page (TP, not opened, unverified).
- Insert-between: section headings and page breaks yes; questions per page. Keyboard and phone: not described.
- Moodle is the only compared product whose add menu offers a question bank beside a new question, which is the closest precedent for the mockup's "Из банка заданий".

### neofamily.ru (owner's design reference)

- `robots.txt` (checked 2026-12-01) disallows addresses with a query and paths containing `variants`, `settings`, `my-classes`, `favorites`, `students-homework` and others, allowing `variants-ege`; only the home page and `/biologiya/task-bank` were fetched [10, 11].
- In the task bank every task card ends with a row of actions: "Решение", "В избранное" and "В портфель", the last adding the task to the collection [11]; above the list sit Search and a Filter (section, topic, part, line, source) and a top row with "Создать вариант", "Вариант", "Избранное" and "Портфель" [11].
- No floating basket, counter or sticky bar appeared in the page text [10, 11]. The homework assembly pages themselves are behind disallowed paths and were not read.
- So neofamily places "add" on each source item (the bank side), not at the end of the set being built; it informs the bank idea rather than the end-of-list bar.

### Not researched

Wordwall and Quizizz (Wayground) editors were not checked today; Wordwall's `robots.txt` disallows `/create/`.

## Comparison

| Product | Where the add control sits | Follows the list end | Insert between | Keyboard | Phone |
|---|---|---|---|---|---|
| Google Forms | Floating buttons beside the form [1] | No, follows focus | Yes, after focused item [1] | Ctrl+Shift+Enter [1] | Not documented |
| Tally | "+" and "/" at the cursor [2] | Cursor | Yes [2] | "/" commands [3] | Not documented |
| Notion | "+" in the margin on hover, "/" [4] | No | Yes [4] | "/" [4] | "+" on the keyboard toolbar [4] |
| Yandex Forms | Hover icon on a block's top or bottom edge [5] | No | Yes, hover only [5] | Not documented | Not documented |
| Microsoft Forms | "Add new" after the last question [7] | Yes, not sticky | Not documented | Not documented | Not documented |
| Moodle | "Add" menu on the editing page [8] | Per page (unverified) | Headings, page breaks [8] | Not documented | Not documented |
| neofamily.ru | "В портфель" on each bank card [11] | Not applicable | Not applicable | Not checked | Not checked |
| OVC today | Right column panel; menu when narrow | No | After last focused block | Tab to panel | Menu after blocks |
| OVC mockup | Sticky bar under the last block | Yes, sticky | No | Tab order after blocks | Not drawn |

Patterns: no compared product puts the add control in a separate side column; the control is either in the flow of the list (Microsoft Forms at the end, Yandex Forms and Notion between items) or follows the author's position (Google Forms, Tally). None of the documented products uses a sticky end-of-list bar; it is the owner's own requirement, and the closest analogue is Google Forms' floating buttons, which stay visible while scrolling. Hover-only insert controls (Notion, Yandex Forms) are replaced on phones by a toolbar (Notion) or not documented.

## Options for OVC

### A. Below the list, as a sticky end-of-list bar (the mockup)

- The bar is the last element of the editor column with `position: sticky; bottom`: while the list is taller than the window it stays at the window's bottom edge; once the end of the list is reached it rests directly under the last block, so it always reads as "the end of the list".
- One control at every width replaces the panel/menu pair. The 240 px column disappears, the editor widens, and the focus rules for a disappearing panel or menu at a width switch drop out; the rules that name "the current add-block control" get one target (the bar's heading or its first button).
- DOM and tab order stay natural: blocks, then the bar. Insertion keeps "after the last focused block, or at the end"; the bar could name its target ("Add after block 3") so a sticky bar far below block 3 does not surprise the author, or the rule becomes "at the end" and per-block insertion moves into option C.
- **Focus not obscured:** a sticky bar can cover the focused field of the block being edited. The editor needs `scroll-padding-bottom` equal to the bar's height (as navigation already does for the phone bottom bar, WCAG 2.4.11), recomputed when the bar wraps to more lines.
- **Size:** eight types with group names and hints do not fit one compact row. A sticky bar holding all eight as chips takes two or three rows at 1024 px and most of a phone screen. A compact form keeps the sticky bar to one row ("Add block" with the three group names, or the eight short labels without hints) and moves hints into tooltips or descriptions.
- **Phone:** a sticky bar above the existing bottom navigation bar plus the on-screen keyboard leaves little room for the field being typed in. On the phone the bar should either not stick (plain control after the last block, as today) or collapse to one "Add block" button that opens the grouped menu as a sheet.

### B. Above the list

- Always in the same place under the header, visible on arrival, short tab path from the title.
- Far from where the author finishes the last block on a long task; a new block appears below the fold, so the page must scroll to it and move focus into it (the existing rule focuses the new block's first field, which scrolls it into view).
- No compared product puts the main add control above the list; it contradicts the owner's stated preference for the end.

### C. Insert-between plus an end bar

- Option A's bar plus an insert point between blocks. Hover-only "+" icons (Notion, Yandex Forms) are invisible to touch and add one tab stop per gap, up to 100.
- An accessible form is an "Add block below" entry in each block's existing "Actions for block {position}. {type}" menu, opening the same grouped choices; it adds no tab stops, works on touch and keyboard, and lets the end bar insert only at the end. Focus after insertion follows the existing rule (the new block's first field).
- Costs: one more menu entry and a second chooser entry point; the specification's "after the last focused block" rule would be replaced by two explicit rules.

### Recommendation for the task plan

Option A, with the bar sticky from the tablet width upward and a plain, non-sticky "Add block" control after the last block on phones, plus `scroll-padding-bottom` for the bar; option C's "Add block below" menu entry as an optional follow-up if precise insertion matters to the owner. The task bank stays out of this change.

## Open points for the task plan

- Whether the bar lists all eight specified types (and in which compact form), and that "Текст" in the mockup is Instruction.
- Whether insertion stays "after the last focused block" or becomes "at the end", and whether the bar names its target.
- Whether the navigation column stays once the right column is gone.
- The new single focus target for Delete of the last block, `no_blocks`, and a cancelled Material picker.
- Whether "Из банка заданий" and the "Банк заданий" tab become a proposal in `docs/proposals/`, and where bank tasks would come from. Since this study, the task bank is proposal 0009, `docs/proposals/0009-task-bank.md`.

## Unverified

- Typeform's add-question controls (help page answered 403).
- Microsoft Forms' insertion between questions and its phone behavior.
- The placement of Moodle's "Add" menus per page.
- neofamily's homework assembly screens (behind paths its `robots.txt` disallows).
- Wordwall and Quizizz editors.

## Sources

1. Google Forms — Use a screen reader with Google Forms — <https://support.google.com/docs/answer/3527854> — FP — checked 2026-12-01 — desktop only.
2. Tally — Create a form — <https://tally.so/help/create-a-form> — FP — checked 2026-12-01.
3. Tally — Keyboard shortcuts — <https://tally.so/help/keyboard-shortcuts> — FP — checked 2026-12-01.
4. Notion — Writing and editing basics — <https://www.notion.com/help/writing-and-editing-basics> — FP — checked 2026-12-01 — insertion above or below not stated.
5. Yandex Forms — Добавить вопросы на форму — <https://yandex.ru/support/forms/ru/add-questions> — FP — checked 2026-12-01.
6. Microsoft Forms — Create a quiz with Microsoft Forms — <https://support.microsoft.com/en-us/office/create-a-quiz-with-microsoft-forms-a082a018-24a1-48c1-b176-4b3616cdc83d> — FP — checked 2026-12-01 — placement of "Add new" not stated.
7. Microsoft Forms — Add sections to your survey or questionnaire — <https://support.microsoft.com/en-us/forms/add-sections-to-your-survey-or-questionnaire> — FP — checked 2026-12-01.
8. Moodle — Building Quiz — <https://docs.moodle.org/en/Building_Quiz> — FP — checked 2026-12-01 — "Add" placement only in screenshots; `robots.txt` answered 403, read as no restriction.
9. Moodle — Editing a quiz (5.3) — <https://docs.moodle.org/503/en/Editing_a_quiz> — FP — checked 2026-12-01.
10. neofamily — home page — <https://neofamily.ru/> — FP — checked 2026-12-01 after `robots.txt`.
11. neofamily — Банк заданий (biology) — <https://neofamily.ru/biologiya/task-bank> — FP — checked 2026-12-01 after `robots.txt`.
