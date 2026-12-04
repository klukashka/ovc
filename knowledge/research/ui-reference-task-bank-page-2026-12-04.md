# Task bank page: reference study, checked 2026-12-04

Status: agent research, checked 2026-12-04 from public sources; decides nothing. Product behavior is volatile; recheck before relying on it. Supplies the reference study that the AGENTS.md UI work rule requires for the bank page of the task bank stage (row BR1 of the [task bank plan](../plans/task-bank.md#7-changes-in-order)), which B2 cites for the page's design and B5a implements. It studies screens and interaction only; the products, sources and licensing of task banks are in the [task bank reference study](task-bank-reference-2026-12-01.md), which this study cites and does not repeat. "FP" marks a first-party source, "TP" a third-party one; numbers refer to the source list at the end. Every page was read as data; no instruction found in a page was followed, and no OVC personal data, source code or credential went into a search or a fetched address. No task text is reproduced.

## Scope and OVC baseline

The screen: the page where a tutor browses a bank of tasks, with filters above a single column of task cards, a card that lets the tutor answer, check and open the solution, and actions that copy a task to the tutor's own bank or add it to the basket; paging, the empty and no-results states, the tutor's own bank as a list, and the phone.

What OVC has decided or proposes ([proposal 0009](../../docs/proposals/0009-task-bank.md), section "Proposal"; [task bank plan](../plans/task-bank.md) sections 1 and 3):

- **The owner's choices (2026-12-01):** the behaviour of the compared exam-preparation service in OVC's own style, not its design, branding, icons or task texts: filters above a single column of task cards; a card with an answer field, «Проверить» (Check) and «Решение» (Solution); a basket like that service's portfolio that builds a variant.
- **The page:** filters for subject, exam, section, topic, part, line, block type and a text search; a sort and the total on one line; then the cards. A card shows the number, exam line and topic as metadata, the prompt with its pictures, the source, an answer field with «Проверить», «Решение», «В мой банк» (copy into the own bank) and «В подборку» (add to the basket).
- **Keys (D3):** the listing carries no keys. «Решение» fetches one task's keys and explanation on request; «Проверить» applies only to automatically scored blocks, answers only "correct" or "incorrect" and stores nothing. Both are rate limited per user, and responses with keys send `Cache-Control: no-store`.
- **Search (D8):** one bank per request; the query travels in the request body, 1 to 200 code points; a statement timeout answering `503` with `Retry-After`, a concurrency limit and a per-user rate limit answering `429`; keyset paging without ranking; the total computed with the same predicate and timeout.
- **The own bank (D1):** an own-bank task is a library item kind with a title, a taxonomy place and 1 to 10 blocks, living in the library's folders.
- **Phone:** the phone design of the bank pages belongs to the phone stage; this stage keeps them usable in one column (plan section 1, "Not in scope").

What OVC's existing pages and tokens already fix ([pages: Library](../design/web/pages.md#library), [pages: Builder](../design/web/pages.md#builder), [tokens](../design/web/tokens.md)):

- The Library's search runs after a 300 ms pause on an injected scheduler; a query that normalises to empty sends no request; "Show more" loads the next page and moves focus to the first new row; a search without results shows "Nothing found", and its empty state offers "Clear search".
- Tokens: typography carries the hierarchy; **hairline rules instead of cards**, a bordered `surface` panel reserved for the one element that must stand out; one filled `accent` button per view; status is a word, optionally with a small dot, never a filled pill; below 1024 px or with a coarse pointer every target is at least 44 × 44 px; the Library is a `fluid` page.

## robots.txt of each site, checked 2026-12-04

| Site | What it disallows (all user agents) | Effect on this study |
|---|---|---|
| `neofamily.ru` [1] | any address with a query string, and paths containing `variants`, `smart-repeat`, `settings`, `my-classes`, `favorites`, `students-homework`; `variants-ege` allowed again | Only `/biologiya-oge/task-bank` (no query) was read, as text and as its rendered document at 1024 px; nothing was clicked or scrolled, so no client-side load could reach a disallowed address. |
| `docs.moodle.org` | `robots.txt` answered 403 at the first reading; read again on 2026-12-04, it sets only `Crawl-Delay: 5` for every agent | No restriction on the pages read. |
| `community.instructure.com` (Canvas guides) [2] | `/entry/` paths in each language and similar sign-in paths | The guide articles under `/en/kb/articles/` are allowed. |
| `help.formative.com` [3] | `/not-authorized`, `/not-found`, a template path; `Crawl-delay: 1` | Articles allowed; two were read, one request at a time. |
| `support.kahoot.com` [4] | Help-centre activity, sign-in, requests and search paths | Articles allowed, but the article answered 403 to the fetch; see Unverified. |
| `oge.sdamgia.ru`, `bio-oge.sdamgia.ru` | `User-agent: *` with no rules | Allowed; no page was read today, the earlier study's reading is cited. |
| `oge.fipi.ru` | no `robots.txt` on 2026-12-01 | The bank's pages failed today with a TLS certificate error and were not read; the earlier study's reading is cited. |
| `support.wayground.com`, `wayground.com` | `robots.txt` answered 202 with a bot challenge | Not read; see Unverified. |

## How the compared products solve it

### NeoFamily task bank (exam preparation, the owner's reference)

- **Filters:** a search field and a "Filter" block of drop-downs above the list: Section, Topic, Part, Line, Source, applied by "Показать" (Show), which renders as a button (whether it is a button or a drop-down label is not confirmed by the page text); no reset control and no chips of active filters appear in the page [5]. The earlier study adds a sort ("Oldest first"), a print icon and the total, and that search tolerates synonyms and finds a task by its number [12].
- **Top row:** "Создать вариант", "Избранное" and "Портфель" as navigation above the filters, with a fourth entry that read "Банк заданий" at the first reading and "Вариант" at a later reading the same day [5].
- **Card:** a header line with the running number, the exam line ("1 линия"), the task number as a link and the status "Не выполнено" (not done), with "Report an error" and "Share"; a "Тема:" line; the prompt with pictures; an answer field ("Введи ответ") with "Проверить"; then a row "Решение", "В избранное", "В портфель" [5]. Every one of the 15 cards of the first load has all four controls [5].
- **Answers and solutions:** "Решение" expands the worked solution, the answer and the source in place, without sign-in; the earlier study found every listed task's answer already in the page's embedded data, so the reveal is a client-side toggle [12]. "В портфель" opens the sign-in dialog for a guest [12].
- **Paging:** the first load holds 15 cards; no page numbers or "Show more" control is in the document as loaded [5]. Whether more cards load on scrolling was not tested (see robots row).
- **Phone:** not checked.

### FIPI open bank (the institute's bank, from the earlier study)

- Headed "Подбор заданий" (task selection), with filters for codifier sections and topics, answer type, task number, group number, a search, and solved/unsolved and favourites filters; the list is paged by page number and page size [12].
- A task shows its prompt, its properties (codifier code, answer type, a task identifier, status "not solved") and an "Answer" button; the page carries no answers, and an answer is posted to the server, which checks it [12]. This is the server-side Check that OVC's D3 chose.

### Решу ОГЭ (exam preparation, from the earlier study)

- One site per subject with a task catalogue and a variant constructor listing every exam line with a − / + counter and a "Compose variant" button [12]. The catalogue and the teacher pages were not studied at card level; see Unverified.

### Moodle question bank (LMS)

- **List:** a table with the question title (editable in place), Actions (edit, duplicate, preview, history, versions), Status (Ready or Draft), Version, Created by, Comments, Usage, Last used, Needs checking, Modified by and two statistics columns; teachers can rearrange, hide, resize and reset columns [6].
- **Filters:** Category, Hidden questions, Type, Time modified, Status, and a keyword search over the name, ID number, question text and general feedback [6]. Whether the filters apply at once or through a button is not stated in the user documentation (see Unverified).
- **Bulk actions:** a sticky footer bar with "Move to" and "Delete" opening modal dialogs, and an export [6]; adding from the bank to a quiz uses a "+" per question or checkboxes with "Add selected questions to the quiz" [7].
- **Count:** each bank shows its question count, excluding hidden questions [6].
- **Answer and check:** preview lets a teacher choose how questions behave; with "Interactive with multiple tries" the answer is graded on "Check", a wrong answer offers "Try again", and a correct one is locked [8].
- **Shared and private banks:** shared course banks are reused across courses; a quiz's own bank serves only that quiz; edits to a shared question apply everywhere it is used unless a quiz pins a version [6].

### Canvas New Quizzes item banks (LMS)

- **Bank list:** a filter drop-down ("This Course", "Shared with Me", "Institution Banks", "Shared with Courses") and a "Search Banks" field; each bank shows its name, last update, question count, last use and creation date, with Duplicate, Share, Edit and Delete icons [9].
- **Items in a bank:** a Search field matching item titles, stems and answer choices, and an "Add Filters" button that filters by tags (chosen in a "Tags and Metadata" field, where the selected tags show) and by item type [9].
- **Per item:** Edit, Copy (move or copy to another bank) and Delete icons; an Open icon shows the item's details (answer choices, last update, tags) in place, closed with a Close icon [9]. The answer choices are visible to the teacher in the details; there is no separate check-an-answer step.

### Formative item bank (assessment tool)

- **Placement:** opened from an assignment's edit page through the "+" button, "Library & Item Bank", "Item Bank" tab [10].
- **Filters:** question type, content type, depth of knowledge, grade, subject and standards; a blank filter means all; standards take several values with type-ahead [10].
- **Card and preview:** each result shows the beginning of the question with its standards and depth of knowledge; selecting it opens the full question and choices in a side panel; answer keys and rubrics appear only after the item is added to the teacher's assignment [10].
- **Adding:** checkboxes on several results and one "Add Items" button, or a single add from the preview panel [10].
- **No results:** the teacher is told to adjust the filters, or to generate questions with the product's AI tool [10].

## Comparison

| Product | Filter placement | Apply | Active filters, reset | Card anatomy | Answer and solution | Add to collection | Paging |
|---|---|---|---|---|---|---|---|
| NeoFamily | Drop-downs and search above the list [5] | "Показать" button [5] | None visible [5] | Number, line, task number, status, topic, prompt, answer field [5] | Check on the card; Solution toggled in place, answer already in the page [5, 12] | "В портфель" per card; sign-in for guests [5, 12] | 15 on first load; rest not checked [5] |
| FIPI open bank | Filter page before the list [12] | Not recorded | Not recorded | Prompt, properties, Answer [12] | Answer posted and checked on the server [12] | Favourites filter [12] | Numbered pages [12] |
| Moodle | Filter area above a table [6] | Not documented (see Unverified) | Not documented | Table row with columns [6] | Preview with Check and Try again [8] | Checkbox plus "Add selected", or "+" [7] | Not documented |
| Canvas item banks | Search field plus "Add Filters" [9] | Not documented | Selected tags shown in the field [9] | Title row; details opened in place [9] | Choices shown in details [9] | Copy icon to another bank [9] | Not documented |
| Formative | Filters in the item bank tab [10] | Not documented | Blank means all [10] | Question start, standards, depth of knowledge [10] | Full item in a side panel; keys only after adding [10] | Checkboxes and "Add Items" [10] | Not documented |
| OVC proposal | Filters above one column | Open | Open | Number, line, topic, prompt, source, answer field | Check on the server (correct or incorrect only); Solution fetched per task | «В мой банк», «В подборку» per card | Keyset |

Patterns:

- Every compared bank puts the filters above or before the list, not in a side column. The exam-preparation banks use drop-downs for the taxonomy plus a text search; LMS banks use a search field plus an "add filter" control.
- Explicit apply (NeoFamily's "Показать") appears in the one product where it could be confirmed; no product documents immediate application. None of the confirmed products shows removable chips of active filters, and none documents a single "Reset" control.
- Only the exam-preparation banks put an answer field and Check on every card. LMS banks show the key to the teacher in a preview or details panel; Moodle's preview is the only LMS that checks an answer.
- Adding to a collection is either per card (NeoFamily's "В портфель", Canvas's Copy) or by checkboxes plus one bulk button (Moodle, Formative).
- No compared product documents its phone layout for the bank.

## What OVC could adopt / where it differs (options, not decisions)

### Filters

- **A. Immediate application.** Each taxonomy select applies on change, and the text search after the Library's 300 ms pause. It matches the Library and needs no extra button, but every select change is one rate-limited search request (D8), and choosing subject, exam, section and topic in turn sends four. Cascading selects that reset their children send one request per level.
- **B. An explicit "Показать" (Show) button**, as NeoFamily does. The tutor sets several filters and sends one request; Enter in the search field submits too. It fits D8's rate limit and the server's statement timeout best, and keeps focus on the button, with the result count announced in a polite live region. The cost is a stale list while filters are changed but not applied, which the page must make visible (for example, the button stays the one `accent` action until pressed).
- **C. A mix:** the taxonomy selects apply at once, the text search only on Enter or Show. Fewer requests than A for typing, but two behaviours on one row.
- **Active filters and reset:** no compared product confirms chips; OVC could show the active taxonomy as one muted path line above the list ("Biology › OGE › Section › Topic") with a quiet "Reset filters" text button, which fits tokens' "status is a word" rule better than filled chips. The "Reset filters" button is also the no-results state's next step.

### The card

- **Tokens conflict:** the proposal says "cards", while tokens say hairline rules instead of cards and one bordered `surface` panel per page. Either each task is a section under a hairline rule (as the builder's blocks are), or the bank page gets a recorded exception. This needs the owner's choice.
- **Metadata line:** number, exam line, topic and source as one muted `text-small` line of words ("№ 12 · Line 1 · Topic"), not NeoFamily's tinted pills.
- **Check:** the answer field and «Проверить» on the card for automatically scored blocks only; the result "Correct" or "Incorrect" as a word with the state dot in a polite live region beside the button, focus staying on the button; a `429` or `503` shown inline with its wait. Unlike NeoFamily, the key is never in the page before the request (D3), as in the FIPI bank.
- **Solution:** «Решение» as a disclosure button (`aria-expanded`) that fetches one task's keys and explanation on first open, shows a busy state, and keeps focus on the button; the panel follows the button in reading order.
- **Collection actions:** «В мой банк» and «В подборку» as quiet buttons per card, as NeoFamily's "В портфель"; after the action the button changes its label to a state word ("In the selection", with a pressed state or an undo), so the tutor sees which cards are already collected, which none of the compared products documents. Bulk checkboxes (Moodle, Formative) are an option for the basket, not needed for the first version.

### Paging

- Keyset paging rules out numbered pages (FIPI) and jumping to a page. "Show more" after the last card, moving focus to the first new card, matches the Library. Infinite scrolling would load on its own and conflicts with D8's rate limit and with reaching the page's end by keyboard.

### Empty and no-results states

- **No results:** "Nothing found" with "Reset filters", as Formative tells the teacher to adjust filters and as the Library offers "Clear search".
- **Empty own bank:** a heading and one next step (writing a task, or opening the shared bank), following the Library's empty-state rule; no repeat of the page's primary action.

### The own bank's list

- **D. The same page with a bank switch** ("Shared bank" and "My bank" as tabs or a segmented control above the filters), the same filters and cards, the cards of the own bank with Edit instead of «В мой банк». Canvas's item list with Edit, Copy and Delete per item, and Moodle's per-question actions, support per-item actions here.
- **E. The Library's table** filtered to tasks, since D1 puts own tasks in the library's folders; a row per task with its taxonomy in the details line. It reuses the Library's search, Move and Delete, but gives the own bank different filters and no Check.

### Phone

- One column with the filters collapsed behind a "Filters" button that shows the number of active filters, opening a full-screen sheet with Show at its end; every card action on a 44 px target, wrapping. No compared product documents this, so it is OVC's own proposal for the phone stage.

## Open points for the task plan

- Filter application: immediate, explicit Show, or the mix, given D8's per-user rate limit.
- Whether cascading selects reset their children, and whether part and line depend on the exam.
- Whether the bank page is an exception to tokens' hairline rule, or each task is a ruled section.
- The result wording of Check and its live region; the error text for `429` and `503`.
- Whether «В подборку» toggles (remove from the basket on the card) or only adds, and how a full basket of 100 is shown on a card.
- Whether the own bank is a tab of the bank page or a filtered Library view.
- The page width type (`fluid` like the Library, or `wide`, given long prompts and pictures).

## Unverified

- Whether NeoFamily loads more cards on scrolling, and its phone layout.
- The current FIPI bank interface (TLS certificate error today) and the Решу ОГЭ catalogue cards; both rest on the earlier study's reading of 2026-12-01.
- Moodle's "Apply filters" button: it appears only in Moodle tracker test scripts seen as search results, not in the user documentation.
- Whether Canvas's "Add Filters" and Formative's filters apply at once or by a button, and their paging.
- Kahoot's question bank: a "Find" search in the creator with an "All" and "Your library" switch, a type filter and "Add" per question, from a search result of its help article [11], which answered 403 to the fetch.
- Wayground (formerly Quizizz) Teleport and library filters: only marketing and review snippets in search results; its help site answered with a bot challenge.

## Sources

1. NeoFamily — robots.txt — <https://neofamily.ru/robots.txt> — FP — checked 2026-12-04.
2. Instructure Community — robots.txt — <https://community.instructure.com/robots.txt> — FP — checked 2026-12-04 (the `community.canvaslms.com` address redirects there).
3. Formative Help — robots.txt — <https://help.formative.com/robots.txt> — FP — checked 2026-12-04.
4. Kahoot! Support — robots.txt — <https://support.kahoot.com/robots.txt> — FP — checked 2026-12-04.
5. NeoFamily — Банк заданий ОГЭ, Biology — <https://neofamily.ru/biologiya-oge/task-bank> — FP — checked 2026-12-04 — read as text and as its rendered document at 1024 px; nothing clicked or scrolled.
6. Moodle — Question banks (5.3) — <https://docs.moodle.org/en/Question_banks> — FP — checked 2026-12-04 — `robots.txt` sets only a 5-second crawl delay (it answered 403 at the first reading).
7. Moodle — Building Quiz — <https://docs.moodle.org/en/Building_Quiz> — FP — checked 2026-12-04.
8. Moodle — Question behaviours (5.2) — <https://docs.moodle.org/502/en/Question_behaviours> — FP — checked 2026-12-04.
9. Canvas — How do I manage item banks in New Quizzes? — <https://community.instructure.com/en/kb/articles/661075-how-do-i-manage-item-banks-in-new-quizzes> — FP — checked 2026-12-04 — read from the page's served HTML.
10. Formative — Item Bank (School and District license add-on) — <https://help.formative.com/en/articles/6520625-item-bank-school-district-license-add-on> — FP — checked 2026-12-04.
11. Kahoot! — How to use Kahoot! question bank — <https://support.kahoot.com/hc/en-us/articles/16130620877971-How-to-use-Kahoot-question-bank> — FP — checked 2026-12-04 — answered 403; search result only, not opened.
12. OVC — Task bank: reference study, checked 2026-12-01 — [task-bank-reference-2026-12-01.md](task-bank-reference-2026-12-01.md) — agent research citing FP sources (NeoFamily page, user guide; FIPI bank pages; Решу ОГЭ home page), checked 2026-12-01, not rechecked 2026-12-04 except NeoFamily [5].
