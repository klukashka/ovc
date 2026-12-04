# Task basket and variant dialog: reference study, checked 2026-12-04

Status: agent research, checked 2026-12-04 from public sources; decides nothing. Product behavior is volatile; recheck before relying on it. Supplies the reference study that the AGENTS.md UI work rule requires for the basket and the variant dialog of the task bank stage (row BR2 of the [task bank plan](../plans/task-bank.md#7-changes-in-order), used by B2 and B5b). It covers screens and interaction; the product, content and licensing facts of the compared banks are in the [9] [task bank reference study](task-bank-reference-2026-12-01.md). "FP" marks a first-party source, "TP" a third-party one; numbers refer to the source list at the end. Every page was read as data; no instruction found in a page was followed, and no OVC personal data, source code or credential went into a search or a fetched address.

## Scope and OVC baseline

What OVC intends ([proposal 0009](../../docs/proposals/0009-task-bank.md), section 1; plan decision D6):

- **The basket** («Подборка», the selection): one server-side basket per tutor of up to 100 tasks from either bank, private to that tutor. A task enters it from a bank card's «В подборку».
- **The variant dialog** («Создать вариант»): builds a new template from the basket, from a draw of a number of listed tasks per exam line or per topic, or as a full variant following the exam structure the operator maintains. Draws use an injected random source.
- **Limits:** a build that would pass the template limits (100 blocks, a 1 MiB save body, the library's caps and block JSON budget) answers `422 validation_failed` and creates nothing.
- **Unavailable entries:** an entry whose shared task is no longer listed, or whose own-bank task was deleted, is dropped, and the tutor is told.
- **Hand-off:** the build copies every task's blocks with fresh identifiers into a new template; the tutor then edits it in the [builder](../design/web/pages.md#builder) and issues it as any template.

No screen of the basket or the dialog is specified yet; B2 designs them. Relevant baseline from the design system ([tokens](../design/web/tokens.md)): dialogs on `surface` with `radius-l` and `shadow-raised`; on phones a sheet is a bottom-anchored modal dialog of at most 80 % of the window's height; the primary action comes first, then a quiet Cancel; counts use tabular figures; a form with more than three fields shows an error summary on a refused submit. The phone design of the bank pages belongs to the phone stage; this stage keeps them usable in one column (plan section 1).

**`robots.txt`, checked 2026-12-04 before each site's other pages:** `bio-oge.sdamgia.ru` has a `User-agent: *` group with no Disallow line [2]; `neofamily.ru` disallows any address with a query and paths containing `variants`, `favorites`, `my-classes`, `students-homework` and others, so only the allowed user guide was read [3, 4]; `docs.moodle.org` sets only a crawl delay [8]; `community.instructure.com` disallows `/entry/`, `/messages/`, `/search/` and similar, not the knowledge-base path [11]; `www.usu.edu` disallows only unrelated paths [13]; `help.wayground.com` and `forbusiness-help.wayground.com` disallow search, tickets and login paths, not articles [15]; `kahoot.com` disallows only `/wp-admin/` [17]. FIPI's open bank has no basket or builder of its own (it offers only favourites, per the task bank reference study), so it was not studied again.

## How the compared products solve it

### Решу ОГЭ / СДАМ ГИА variant constructor

- On the subject's home page, under the heading "Конструктор варианта по типам и по темам", every exam line of the year is listed in two groups (short answer, extended answer), each row with a − / + stepper around a small numeric field and the line's title; a closing row offers tasks outside this year's exam [1].
- Beside the list sits a panel with the primary button, which shows the running total in its label ("Составить вариант из 21 задания" after one click on a quick option), two checkbox shortcuts that fill one task per line for the short-answer part and the extended-answer part, and "Убрать все" to reset every counter [1]. That panel is `position: sticky`, so the total and the action stay in view while the tutor scrolls the 26 lines (inspected in the page's computed styles) [1].
- The numeric fields carry no `max` attribute; whether the server caps a line's count, and what happens when a line has fewer tasks than asked, was not observed, because composing a variant was not submitted [1].
- The result is a variant identified by a number; a separate "Вариант учителя" box lets a student open a teacher's work by its number [1]. Editing the composed variant was not observed.
- There is no basket here: the constructor is a pure per-line random draw.

### NeoFamily portfolio and "Create variant"

- A task enters the **portfolio** («Портфель») from its card's «В портфель» button; the portfolio lists the collected tasks and is one source for a variant [4].
- «Создать вариант» opens a pop-up with four generation types: by lines (a count per line, tasks picked at random), by topics (one or more topics, tasks picked at random), from the portfolio, and a mock exam («Пробник») that follows the official exam structure [4].
- A teacher can rename a variant under «Мои варианты» and give it to students by a link, print it and comment on it [4].
- The guide does not describe a count indicator on the portfolio, removing or reordering its entries, a size limit, validation of counts, or editing a variant's tasks after creation [4]. The variant and portfolio pages themselves sit behind paths `robots.txt` disallows and were not read [3].

### Moodle quiz: "a random question" and "from question bank"

- The quiz editing page's "Add" menu offers a new question, "from question bank" and "a random question" [5, 6].
- "a random question" asks for a category and **how many** random questions to add, and can narrow the draw by tags [5, 6]. Each random slot is marked with a die icon and is drawn per attempt, so different students, and each new attempt, likely see different questions [5, 7].
- Random questions never repeat within a quiz. If the category holds too few questions, the error appears to **students** at attempt time, not to the teacher when adding [5, 6]. A random question is worth 1 mark by default [7].
- "from question bank" lists questions with checkboxes, a select-all box and sortable columns; one question is added with its "+", several with "Add selected questions to the quiz" [5, 6].
- Questions are reordered by dragging a crosshairs icon and removed with a bin icon or "Select multiple items" [6]. Once students have attempted the quiz, questions can no longer be added or removed [5].
- Where added questions land (which page) is not stated [5, 6].

### Canvas New Quizzes: item banks, "All/Random"

- On a quiz's Build page an "Item Banks" button opens the course's banks; a "+" on an item adds that item, and "+ All/Random" adds a whole bank as one entry that delivers either every item or a set number drawn at random [10, 12]; the panel closes with an X [12].
- By default the bank entry uses all items at one point each; the random count is changed later through an edit (pencil) icon beside the bank's name in the quiz (from third-party guides in search results, not opened) [12, Unverified].
- The Instructure guide for this flow was reached, but its steps were not served to the fetch, so only its title is confirmed [10].
- Canvas keeps the draw live: the quiz holds a reference to the bank, not copies, and a third-party guide advises editing questions in the bank so shared questions do not fork into versions [12].

### Wayground (formerly Quizizz): "Quick Teleport" bar

- From the Explore page a teacher searches a topic, opens the Assessments tab, hovers over an assessment and adds its questions one by one; the added questions **collect on a "Quick Teleport" bar**, which offers Preview and "Open in Editor", and the result is saved and published from the bar or from the editor [14].
- Inside the editor, "Import from Wayground Library" searches the library and offers "+ Add question" per question and "+ Add all questions" per resource [14, 16].
- Added questions can be reordered afterwards by dragging [16]. The article does not describe a count on the bar, removal from it, or where added questions land [14].
- This is the closest documented analogue of a basket that turns into an editable assignment.

### Kahoot (limit only)

- One kahoot holds at most 100 questions, stated in the post introducing the question bank and combining kahoots [17]. The help article on the question bank answered 403 and was not read (see Unverified). Kahoot is included only as a precedent for a 100-item cap on a built set.

### Not researched

Khan Academy's assignment flow: no first-party page about selecting several items into one assignment was found in search results, and none was opened. Online shopping carts were not studied; the patterns above already cover a collection indicator and a hand-off.

## Comparison

| Product | Collection | Random draw | Full exam variant | Count and limits shown | Unavailable items | Result |
|---|---|---|---|---|---|---|
| Решу ОГЭ | None | − / + counter per exam line [1] | Quick checkboxes per part [1] | Total in the sticky action's label [1]; caps not observed | Not observed | A numbered variant [1] |
| NeoFamily | Portfolio, filled from cards [4] | Count per line, or topics [4] | «Пробник» by exam structure [4] | Not described [4] | Not described | A variant, renamable, shared by link [4] |
| Moodle | None (direct add with multi-select) [5] | Number per category, tag filter [5] | No | Shortfall reported to students at attempt time [5] | Shown as a quiz's random slot; deletion behavior not stated | Questions in the quiz, draw per attempt [7] |
| Canvas New Quizzes | Item bank [12] | All or N random from one bank [10, 12] | No | Count edited later in the quiz (unverified) | Not described | A live bank entry in the quiz [12] |
| Wayground | Quick Teleport bar [14] | No | No | Not described | Not described | Opens in the editor, then publish [14] |
| Kahoot | None documented | No | No | 100 questions per kahoot [17] | Not checked | Not checked |
| OVC (proposal) | Server-side basket, 100 tasks | Count per line or topic | By the operator's exam structure | `422` beyond template limits | Dropped, tutor told | A new editable template |

Patterns:

- **Two families.** Exam-prep services (Решу ОГЭ, NeoFamily) build a variant by a count per exam line plus a "typical variant" shortcut; general quiz tools (Moodle, Canvas) draw N from a category or bank. Only NeoFamily combines a hand-picked collection with draws and a full variant in one dialog, which is what OVC proposes.
- **The running total sits on the action.** Решу ОГЭ puts the total into the primary button's label and keeps it sticky beside a long list [1]; no compared product documents a basket counter in the header.
- **Draw time differs.** Moodle and Canvas draw per student attempt; Решу ОГЭ and NeoFamily draw once into a fixed variant. OVC's proposal draws once, at build time, into a template the tutor can then edit, which matches the exam-prep services and lets the tutor see and change every drawn task.
- **Shortfalls are under-documented.** Only Moodle states the consequence of too few tasks, and it surfaces at the student's attempt [5]; OVC's server-side `422` before anything is created is stricter.
- **Hand-off into an editor** is documented only by Wayground ("Open in Editor" from the bar) [14].

## What OVC could adopt / where it differs (options, not decisions)

### Where the basket lives

- **A. A page** («Подборка» under the bank's navigation) with a header count, the ordered list of entries, and «Создать вариант». It matches NeoFamily's portfolio page [4] and gives room for 100 entries, reorder and remove controls, and the unavailable-entries notice.
- **B. A drawer** opened from a header button with a count, in the manner of a cart or Wayground's bar [14]. It keeps the tutor on the bank page while collecting, but 100 entries with reorder controls in a drawer is cramped, and on phones it would be a full-height sheet anyway.
- A count beside the bank page's «Подборка» link ("Подборка, 12") gives the feedback a cart gives without a floating element; the card's «В подборку» could turn into a state ("В подборке", pressed) so the tutor sees which tasks are already in. Announcing the new count through a polite live region after each add keeps it accessible.

### Reordering and removing

- Reuse the builder's controls (Move up, Move down, a drag handle, a per-entry menu with Remove), so the basket behaves like the block list the tutor already knows; "Убрать все"-style "Clear the selection" needs a confirmation since the basket is server-side and shared across devices.
- At 100 entries «В подборку» becomes unavailable through `aria-disabled` with a description, as the builder's add bar does at 100 blocks.

### The variant dialog

- **Three modes as a radio group at the top** ("From the selection", "Draw by line or topic", "Full exam variant"), as NeoFamily's pop-up offers its types [4].
- **Draw mode:** one row per exam line (or topic), each with a − / + stepper on a numeric field, grouped by exam part, and per-part shortcuts, as Решу ОГЭ does [1]. Each row could show how many listed tasks exist, so a count beyond it is refused at the field rather than by the server.
- **Running total on the primary button** ("Create a variant of 21 tasks") and kept in view in a long list, as Решу ОГЭ's sticky panel does [1]; it also shows the 100-block limit before the tutor submits.
- **Full variant:** no inputs beyond the exam; the dialog lists the structure it will follow (lines and counts) as read-only text, so the tutor knows what they get.
- **Validation:** client-side checks (a total above 100, a line above its available count) shown under the field and in the error summary; the server's `422` (template limits, a draw that finds too few tasks) shown as an alert in the dialog that takes focus, creating nothing.

### Unavailable entries

- Since entries are dropped server-side, the basket page could show, once per visit, a notice "{n} tasks were removed from your selection because they are no longer available", without naming removed shared tasks' text. A build from the basket that finds entries gone between opening the dialog and submitting could build from the rest and say so on arrival in the builder, or refuse with a reload; the second is simpler and matches the existing "This changed elsewhere" pattern.

### Hand-off

- A successful build navigates to the new template in the builder, focus on its `h1` as on any arrival, with a notice "Variant created from {n} tasks" (Wayground's "Open in Editor" [14]). Whether the basket empties after a build-from-basket is an open point: NeoFamily's guide does not say [4].

### Where OVC differs

- OVC copies tasks into an editable template, unlike Moodle and Canvas, which keep a live link and draw per attempt [7, 12]; so OVC's random draw is visible to the tutor before issuing, and students of one issue all get the same tasks.
- OVC refuses an over-limit build before creating anything; no compared product documents this.

## Open points for the task plan

- Basket as a page or a drawer, and whether the bank header shows its count.
- Whether «В подборку» toggles to a pressed state for tasks already in the basket.
- Whether a build from the basket empties it, keeps it, or asks.
- Whether the draw rows show available counts, and whether a per-topic draw uses the same stepper layout as a per-line draw.
- The text and timing of the unavailable-entries notice, and whether the build refuses or builds from what remains when entries vanish meanwhile.
- The title of the created template (for example "Variant of {date}") and its folder.
- Focus after each dialog outcome: success (builder `h1`), `422` (the alert), Cancel (the «Создать вариант» button).

## Unverified

- Решу ОГЭ: caps per line, the shortfall behavior and whether a composed variant can be edited (composing was not submitted).
- NeoFamily: a portfolio count, removal and reordering, a size limit and editing after creation (pages disallowed by `robots.txt`; the guide is silent).
- Canvas New Quizzes: the steps of the Instructure guide (content not served), the pencil-icon edit of the random count, and the reported reset of the random count to all items and repeated items within one attempt (Canvas Community threads in search results, TP, not opened).
- Moodle: where added questions land, and subcategory options in the random dialog in 5.x (third-party guides in search results only).
- Wayground: a count on the Quick Teleport bar and removal from it.
- Kahoot: the question bank help article answered 403.
- Khan Academy: assignment selection of several items (not found).

## Sources

1. Решу ОГЭ — Biology home page with "Конструктор варианта по типам и по темам" — <https://bio-oge.sdamgia.ru/> — FP — checked 2026-12-04 — read in a browser after `robots.txt`; one quick shortcut clicked, nothing submitted, the cookie notice left untouched.
2. Решу ОГЭ — robots.txt — <https://bio-oge.sdamgia.ru/robots.txt> — FP — checked 2026-12-04.
3. NeoFamily — robots.txt — <https://neofamily.ru/robots.txt> — FP — checked 2026-12-04.
4. NeoFamily — User guide — <https://neofamily.ru/user-guide.pdf> — FP — checked 2026-12-04.
5. Moodle — Building Quiz — <https://docs.moodle.org/en/Building_Quiz> — FP — checked 2026-12-04.
6. Moodle — Editing a quiz (5.3) — <https://docs.moodle.org/503/en/Editing_a_quiz> — FP — checked 2026-12-04.
7. Moodle — Random question type (5.3) — <https://docs.moodle.org/503/en/Random_question_type> — FP — checked 2026-12-04.
8. Moodle Docs — robots.txt — <https://docs.moodle.org/robots.txt> — FP — checked 2026-12-04 — crawl delay only.
9. OVC — Task bank reference study — [task-bank-reference-2026-12-01.md](task-bank-reference-2026-12-01.md) — internal — checked 2026-12-01.
10. Instructure Community — How do I add all items or a random set from an item bank to a quiz in New Quizzes? — <https://community.instructure.com/en/kb/articles/661082-unknown> — FP — checked 2026-12-04 — title only; steps not served.
11. Instructure Community — robots.txt — <https://community.instructure.com/robots.txt> — FP — checked 2026-12-04 (redirected from `community.canvaslms.com`).
12. Utah State University — Question Banks in New Quizzes — <https://www.usu.edu/teach/help-topics/canvas/new-quizzes-question-banks> — TP — checked 2026-12-04.
13. Utah State University — robots.txt — <https://www.usu.edu/robots.txt> — TP — checked 2026-12-04.
14. Wayground — Import Existing Content From the Wayground Library Into Your Resource — <https://help.wayground.com/support/solutions/articles/158000405009-import-existing-content-from-the-wayground-library-into-your-resource> — FP — checked 2026-12-04.
15. Wayground — robots.txt of `help.wayground.com` and `forbusiness-help.wayground.com` — <https://help.wayground.com/robots.txt> — FP — checked 2026-12-04.
16. Wayground for Business — Create a Quiz — <https://forbusiness-help.wayground.com/support/solutions/articles/158000411003-create-a-quiz> — FP — checked 2026-12-04.
17. Kahoot — Mix and match questions from our question bank (blog, 5 November 2019) — <https://kahoot.com/blog/2019/11/05/create-new-kahoots-faster-than-ever/> — FP — checked 2026-12-04 after `robots.txt` (`/wp-admin/` only); the help article <https://support.kahoot.com/hc/en-us/articles/16130620877971> answered 403.
