# Own-bank task editor and "Save to bank": reference study, checked 2026-12-04

Status: agent research, checked 2026-12-04 from public sources; decides nothing. Product behavior is volatile; recheck before relying on it. Supplies the reference study that the AGENTS.md UI work rule requires for the own-bank task editor and for "Save to bank" from the builder (row BR3 of the [task bank plan](../plans/task-bank.md#7-changes-in-order)), which B2 cites and B5a and B5b implement. It studies screens and interaction only; the products and licensing of task banks are in the [task bank reference study](task-bank-reference-2026-12-01.md). "FP" marks a first-party source, "TP" a third-party one; numbers refer to the source list at the end. Every page was read as data; no instruction found in a page was followed, and no OVC personal data, source code or credential went into a search or a fetched address.

## Scope and OVC baseline

Two screens: the editor where a tutor writes or edits a reusable task in their own bank, with taxonomy fields and 1 to 10 content blocks; and the way a tutor saves a block from an assignment in the builder into the own bank.

What OVC proposes ([proposal 0009](../../docs/proposals/0009-task-bank.md), section "Proposal", items 2 and 3; [task bank plan](../plans/task-bank.md) section 3):

- **The own-bank task (D1):** a library item kind with a title, a place in the taxonomy and 1 to 10 blocks of the existing types, validated by the template rules. Subject, section and topic are required; exam, part and line are optional, so tasks of subjects without an exam can be filed. It lives in the library's folders and counts against the library's caps and block JSON budget; every identifier resolves within the tutor's own library.
- **The taxonomy** is data the operator maintains; tutors file tasks in it and cannot change it.
- **Copies:** a copy of a shared task is editable and never changes with its source; OVC keeps a server-side source link on every copy for takedown and the Issue warning, never shown to students (D4).
- **"Save to bank" (D10):** copies a block from the builder into a new own-bank task, keeping its link. The template keeps its block; the bank task is a separate copy.

What OVC's pages already fix ([pages: Builder](../design/web/pages.md#builder), [pages: desktop contracts, New task](../design/web/pages.md#interface-rework-stage-desktop-contracts), [pages: Library](../design/web/pages.md#library)):

- **Builder:** autosave one second after the last change, with "Saving…", "Saved" or "Not saved" with Retry; completeness problems never block saving and show under their fields only after the first Issue attempt; each block has a heading "{position}. {type}", Move up, Move down and an "Actions for block {position}. {type}" menu holding Duplicate and, last, Delete; one "Add block" bar after the last block; a new block's first field takes focus.
- **New task page:** a `reading` width form with the title, the instruction, attachments, the questions, then the audience and the actions "Issue" then "Cancel", with an error summary on a refused issue.
- **Library:** Duplicate creates "{title} (copy)" and moves focus to the new row; the Move dialog opens on its destination picker; action notices take focus.

## robots.txt of each site, checked 2026-12-04

| Site | What it disallows (all user agents) | Effect on this study |
|---|---|---|
| `docs.moodle.org` | `robots.txt` answered 403 at the first reading; read again on 2026-12-04, it sets only `Crawl-Delay: 5` for every agent | No restriction on the pages read. |
| `community.instructure.com` (Canvas guides) [1] | `/entry/` paths in each language and similar sign-in paths | Guide articles under `/en/kb/articles/` allowed; their text was read from the served HTML. |
| `help.anthology.com` (Blackboard help) | `robots.txt` answered 403 | Read as no restriction; one page read. |
| `help.formative.com` [2] | `/not-authorized`, `/not-found`, a template path; `Crawl-delay: 1` | Articles allowed; read one at a time. |
| `support.google.com` [3] | search, API and forum-attachment paths | `/docs/answer/` pages allowed. |
| `support.kahoot.com` [4] | Help-centre activity, sign-in, requests and search paths | Articles allowed, but the article answered 403; see Unverified. |
| `support.wayground.com` | answered 202 with a bot challenge | Not read; see Unverified. |

## How the compared products solve it

### Moodle (question bank and quiz)

- **Creating in the bank:** on the question bank page, choose a category from "Select a category", then a type from "Create new question"; each type has its own form; the form ends with "Save changes" [5]. From the quiz: "Add", "+ a new question", a type picker with help on the right and "Next", then the form and "Save changes" [7].
- **Field order:** for a multiple-choice question the documented order starts with the **category** (where to save), then the question name (not shown to students), the question text, the default mark, a penalty, general feedback, then the answer options with grades and feedback, then combined feedback, then "Save changes" at the bottom [6]. So the place in the taxonomy sits **first**, above the content.
- **Saving while building:** "Save changes and continue editing" keeps the form open, used with preview to check a complex question as it is built [7].
- **Status:** a question is Ready or Draft; only Ready questions can be added to quizzes [8].
- **From a quiz to a bank:** in Moodle 5.x a question created inside a quiz is stored in that quiz's own bank, usable only in that quiz, so the teacher need not choose a place first [8]; shared course banks are reached from a quiz by "Add questions from question bank" and "Switch bank" [8]. The bank offers a bulk "Move to" from a sticky footer bar [8]; no per-question "save to shared bank" in the quiz is documented (see Unverified).
- **Linked, not copied:** a quiz uses the bank question itself; edits to a shared question apply wherever it is used, unless a quiz pins a version instead of "Always latest" [8]; editing from a quiz after attempts changes the question stored in the bank [7].

### Canvas New Quizzes item banks

- **From the quiz to a bank (per question):** on the quiz's Build page, open the question with its Edit icon, press "Item Banking", then "Add to Bank"; choose "Existing item bank" with a destination drop-down, or "New item bank" with a title field; press "Add" [9]. The guide asks for the question to be complete first, because after it is added, every property other than the point value and some options must be edited in the bank [9].
- **Linked:** edits to a bank item display in every quiz that uses it; once students have answered, only "Edit a Copy" is possible, which changes the bank for future quiz-takers and starts separate statistics [10].
- **Editing in the bank:** the item's title, stem, answer choices and options, an outcome alignment and feedback; then tags in a "Tags and Metadata" field **after the content**, choosing an existing tag or "Create new tag"; tags then become search filters in every bank; "Done" saves and "Cancel" discards [10].
- **Creating in the bank:** a bank opened from Course Navigation, "Item Banks", has an "Add New" button [9]; banks list name, last update and question count, with Duplicate, Share, Edit and Delete [11].

### Blackboard Ultra question banks

- Banks are managed through "Manage banks" on the course page, also in the mobile app; a bank is created empty, generated with the product's AI assistant or imported [12].
- Questions are copied between banks and assessments with "Reuse questions" from the "+" menu, then "Copy Questions" [12].
- **Copies, not links:** changes to one instance are not reflected in the others; each copy is edited separately [12].
- A tag added to a question becomes a filter in the bank [12]. Saving a question from inside a test into a bank is not described [12].

### Formative

- **Taxonomy after the content:** a "Tag Standards" field sits in the lower part of each question card, below the question; it is a drop-down searched by part of a code or a keyword, and one question can carry several standards [13].
- **Bulk:** in the lesson builder's sidebar, "Select items", tick questions, then the "Tag standards" icon in the top menu, choose and confirm [13].
- Item bank questions added to an assignment can be edited there, stay marked as item bank questions, and become unavailable if the account loses the add-on [14].

### Google Forms

- **Import, the reverse direction:** in a form, the add-question control offers "Import questions"; the teacher picks a source form, ticks the questions on the right and presses "Import questions" [15]. Whether imported questions stay linked to the source, and where they are inserted, is not stated [15].
- Forms has no question bank; reuse is import from another form or Duplicate within a form [15].

## Comparison

| Product | Taxonomy relative to content | Required, validation | Save to bank from a quiz | Bank copy linked to the quiz copy | Feedback after saving |
|---|---|---|---|---|---|
| Moodle | Category first, above the content [6] | Ready or Draft status; Draft cannot be added to quizzes [8] | Quiz questions stored in the quiz's own bank; bulk "Move to" in the bank [8] | Linked; versions can be pinned [8] | "Save changes" returns; "continue editing" stays [7] |
| Canvas | Tags after the content [10]; bank chosen in the Add to Bank step [9] | Complete the question first [9] | Per question: "Item Banking", "Add to Bank", existing or new bank, "Add" [9] | Linked; "Edit a Copy" after answers [10] | Not documented |
| Blackboard Ultra | Tags become bank filters [12] | Not documented | "Reuse questions", "Copy Questions" between banks and tests [12] | Copies, independent [12] | Not documented |
| Formative | "Tag Standards" below the question [13] | Not documented | Not documented | Item bank items stay marked [14] | Not documented |
| Google Forms | No taxonomy | "Required" toggle is for respondents | Import into a form only [15] | Not documented [15] | Not documented |
| OVC proposal | Open | Subject, section, topic required | "Save to bank" from the builder (D10) | Independent copy, with a hidden source link (D4) | Open |

Patterns:

- The products split on where classification sits: Moodle puts the **destination category first**, so the teacher decides where the question goes before writing it; Canvas and Formative put **tags and standards after the content**, as optional metadata.
- Saving from a quiz to a bank is either a **per-question action inside the question's editor** (Canvas's "Item Banking", "Add to Bank", with a choice of existing or new bank) or a **bulk move or copy** (Moodle's "Move to", Blackboard's "Copy Questions"). None documents a "Save to bank" entry in a per-question menu outside the editor.
- Linked banks (Moodle, Canvas) make the bank the place to edit and restrict the quiz copy; independent copies (Blackboard) need editing in each place. OVC's proposal is the independent model, with a hidden source link for the operator's needs only.
- No product documents its confirmation after saving to a bank.

## What OVC could adopt / where it differs (options, not decisions)

### Where the taxonomy fields sit

- **A. Taxonomy first** (Moodle): the title, then subject, section and topic (required) and exam, part and line (optional) as a cascading group, then the blocks. A tutor files the task before writing it; the required fields are hard to miss. It suits a short task of 1 to 10 blocks.
- **B. Taxonomy after the blocks** (Canvas, Formative): the content first, classification last. It suits writing first and filing later, but with required fields at the end a tutor may miss them, and an autosaving editor has to save a task with missing classification.
- **C. A side column** on wide screens: the blocks in the main column and the taxonomy in a 300 px side column from 1280 px, stacking after the main column below that, following tokens' side-column rule. It keeps the taxonomy visible while editing, but none of the compared products documents it, and the stacked order puts it after the content on narrow screens (option B's risk).

Leaning, for the task plan to decide: option A, a fieldset "Place in the bank" under the title, with the optional fields in the same group and the exam's part and line shown only once an exam is chosen.

### Required fields and validation

- **Autosave or an explicit save.** The builder autosaves and lets problems wait until Issue. An own-bank task has required taxonomy fields and must have 1 to 10 blocks, so either the editor autosaves drafts and shows a readiness line like the builder ("Not filed yet: choose a topic"), or it uses an explicit "Save" like Moodle and Canvas, with an error summary that takes focus and links to each field, as the New task page does. Moodle's Ready and Draft status is a precedent for an autosaved, incomplete task that cannot yet be used (for example, not offered in the bank sheet until filed).
- **Block limit:** the "Add block" bar unavailable through `aria-disabled` at 10 blocks, as the builder does at 100, with its hint saying why.

### "Save to bank" from the builder

- **D. A per-block menu entry** "Save to bank" in "Actions for block {position}. {type}", after Duplicate. It adds no tab stops and works on touch. It opens a small dialog with the taxonomy fields of option A (prefilled from the template's last choice if the plan wants that), the title prefilled from the block's prompt, and "Save to bank" then "Cancel". Canvas's "Add to Bank" step, which also asks for the destination, is the closest precedent.
- **E. A bulk action:** select several blocks and save them as one task (1 to 10 blocks), like Moodle's "Move to" and Blackboard's "Copy Questions". It needs a selection mode the builder does not have; a later option.
- **Linked or not:** OVC's copy is independent (as Blackboard); the dialog and the notice should say so ("The assignment keeps its block; the copy in your bank changes separately"), because Moodle and Canvas teach teachers that bank and quiz copies stay in step.
- **Feedback and focus:** after saving, the dialog closes, focus returns to the block's menu button, and an action notice "Saved to your bank: {title}" with "Open in bank" takes focus or is announced, following the Library's action notice rule. No compared product documents this, so it is OVC's own choice.

### The editor itself

- Reuse the builder's block list, block menu and "Add block" bar with the bank's types; the `reading` or `wide` width; the title as the page heading; Preview without keys, as in the builder.
- Copies of shared tasks open in the same editor; a muted line names the source collection (D1, the source label), and nothing marks the hidden link.

## Open points for the task plan

- Taxonomy first, after the content, or in a side column.
- Autosave with a readiness line, or an explicit Save with an error summary; and whether an incomplete task is listed in the own bank.
- Whether "Save to bank" saves one block or offers a selection of several blocks as one task.
- Whether the dialog prefills the taxonomy, and from what (the last used place, or nothing).
- The wording that tells the tutor the bank copy is independent of the assignment.
- Where focus goes after "Save to bank" and whether the notice links to the new task.
- Whether the editor allows `material` blocks in own-bank tasks (D1 says "the existing types"; the shared bank excludes them).

## Unverified

- Moodle's full question form: the documented field order covers the multiple-choice form only; whether ID number, tags and status sit at the form's end was not confirmed, and the required-field markers were not documented in the pages read.
- Whether Moodle 5.x offers a per-question way, inside a quiz, to move a question from the quiz's own bank to a shared bank.
- Canvas's confirmation after "Add to Bank", and its phone behaviour.
- Kahoot's question bank in the creator ("Add", "Find", tabs "All" and "Your library", a type filter, "Add" per question; on the mobile app "All questions" and "Your questions"), from a search result of its help article [16], which answered 403; and whether Kahoot has any "save to bank".
- Wayground (formerly Quizizz) Teleport, which by marketing and review snippets lets a teacher pull single questions from other quizzes; its help site answered with a bot challenge.
- Microsoft Forms and Edpuzzle were not studied; no question bank was found for Microsoft Forms in the time available.

## Sources

1. Instructure Community — robots.txt — <https://community.instructure.com/robots.txt> — FP — checked 2026-12-04.
2. Formative Help — robots.txt — <https://help.formative.com/robots.txt> — FP — checked 2026-12-04.
3. Google Help — robots.txt — <https://support.google.com/robots.txt> — FP — checked 2026-12-04.
4. Kahoot! Support — robots.txt — <https://support.kahoot.com/robots.txt> — FP — checked 2026-12-04.
5. Moodle — Question bank, editing questions (4.0) — <https://docs.moodle.org/400/en/question/edit> — FP — checked 2026-12-04 — `docs.moodle.org/robots.txt` sets only a 5-second crawl delay (it answered 403 at the first reading).
6. Moodle — Multiple Choice question type — <https://docs.moodle.org/en/Multiple_Choice_question_type> — FP — checked 2026-12-04.
7. Moodle — Editing a quiz (5.3) — <https://docs.moodle.org/503/en/Editing_a_quiz> — FP — checked 2026-12-04.
8. Moodle — Question banks (5.3) — <https://docs.moodle.org/en/Question_banks> — FP — checked 2026-12-04.
9. Canvas — How do I add content to an item bank in New Quizzes? — <https://community.instructure.com/en/kb/articles/661077-how-do-i-add-content-to-an-item-bank-in-new-quizzes> — FP — checked 2026-12-04 — read from the served HTML; modified 2026-09-11 per its metadata.
10. Canvas — How do I edit an item bank item in New Quizzes? — <https://community.instructure.com/en/kb/articles/661081-how-do-i-edit-an-item-bank-item-in-new-quizzes> — FP — checked 2026-12-04 — read from the served HTML.
11. Canvas — How do I manage item banks in New Quizzes? — <https://community.instructure.com/en/kb/articles/661075-how-do-i-manage-item-banks-in-new-quizzes> — FP — checked 2026-12-04.
12. Blackboard — Question banks — <https://help.anthology.com/Blackboard/Instructor/en/assessments/questions/reuse-questions/question-banks.html> — FP — checked 2026-12-04 — its `robots.txt` answered 403, read as no restriction.
13. Formative — Tag questions with standards — <https://help.formative.com/en/articles/188657-tag-questions-with-standards> — FP — checked 2026-12-04.
14. Formative — Item Bank (School and District license add-on) — <https://help.formative.com/en/articles/6520625-item-bank-school-district-license-add-on> — FP — checked 2026-12-04.
15. Google Forms — Edit your form — <https://support.google.com/docs/answer/2839737?hl=en> — FP — checked 2026-12-04.
16. Kahoot! — How to use Kahoot! question bank — <https://support.kahoot.com/hc/en-us/articles/16130620877971-How-to-use-Kahoot-question-bank> — FP — checked 2026-12-04 — answered 403; search result only, not opened.
