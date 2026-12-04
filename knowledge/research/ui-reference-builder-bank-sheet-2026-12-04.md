# Builder bank sheet and copied-key warning: reference study, checked 2026-12-04

Status: agent research, checked 2026-12-04 from public sources; decides nothing. Product behavior is volatile; recheck before relying on it. Supplies the reference study that the AGENTS.md UI work rule requires for the builder's «Из банка заданий» sheet and the issuing warning about copied blocks (row BR4 of the [task bank plan](../plans/task-bank.md#7-changes-in-order), used by B2, B5b and B6). Product and licensing facts of the compared banks are in the [task bank reference study](task-bank-reference-2026-12-01.md). "FP" marks a first-party source, "TP" a third-party one; numbers refer to the source list at the end. Every page was read as data; no instruction found in a page was followed, and no OVC personal data, source code or credential went into a search or a fetched address.

## Scope and OVC baseline

What OVC intends ([proposal 0009](../../docs/proposals/0009-task-bank.md), sections 4 and 10; plan decisions D4, D5 and D10):

- **The entry:** the builder's "Add block" bar gains «Из банка заданий». It opens both banks, the shared one and the tutor's own, with the bank page's filters and search, in a side sheet on wide screens and a full-screen sheet on phones.
- **The copy:** the server copies picked tasks into the template with fresh block and option identifiers, their source links and picture references, and returns a new template version from which the builder continues autosaving. A pick beyond 100 blocks, a 1 MiB save body or the library's block JSON budget answers `422 validation_failed` and adds nothing.
- **The warning:** for each copied automatically scored block, the server keeps the shared task's key and a fingerprint from copy time, never sent to the client; issuing shows a warning while that key still earns points against the block, because any tutor account can read shared keys and a student could find them (proposal section 4).
- **The sheet carries signed picture addresses**, so it sends `Referrer-Policy: no-referrer` (D7).

The builder today ([pages: Builder](../design/web/pages.md#builder)): one "Add block" bar after the last block at every width, sticky 12 px above the window's bottom from 1024 px, with eight type buttons in three captioned groups; **a type always goes to the end of the list**, and blocks move with Move up, Move down or a handle; the buttons are unavailable through `aria-disabled` at 100 blocks; a new block's first field takes focus; a cancelled Material picker returns focus to the bar's Material button, else the bar's heading. The library's Material picker is a dialog that opens on its search field (300 ms pause) and browses folders otherwise. **Issuing** is a page at `/homework/issue?template=` since change U2 ([pages: Issuing page](../design/web/pages.md#issuing-page)), although the plan and proposal still say "Issue dialog"; it already shows an informational hint under "After checking" learned from the template's question types, and alerts that take focus for refusals. Tokens ([tokens](../design/web/tokens.md)): dialogs on `surface`, `radius-l`, `shadow-raised`; a phone sheet is bottom-anchored and at most 80 % of the window's height; a side column exists only from 1280 px; `warning` is the status colour for "needs attention".

**`robots.txt`, checked 2026-12-04 before each site's other pages:** `support.google.com` disallows search, API and forum-attachment paths [3]; `workspaceupdates.googleblog.com` disallows `/search` and `/share-widget` [3]; `knowledge.workspace.google.com` disallows only addresses with `authuser=` [3]; `docs.moodle.org` sets only a crawl delay [6]; `community.instructure.com` disallows `/entry/`, `/messages/`, `/search/` and similar, not the knowledge base [7]; `www.usu.edu` disallows only unrelated paths [7]; `help.wayground.com` and `forbusiness-help.wayground.com` disallow search, tickets and login paths, not articles [10]; `kahoot.com` disallows only `/wp-admin/`, and `support.kahoot.com` does not disallow articles but answered 403 [12]; `m3.material.io` disallows `/archive`, `/search.html` and query forms [13]; `support.microsoft.com` disallows search, API and support paths, not office articles [16].

## How the compared products solve it

### Google Forms: "Import questions"

- An "Import questions" icon sits in the floating toolbar on the right of the form; it first opens a dialog listing the author's forms and forms shared with them [1].
- After a form is chosen, **a sidebar on the right** lists its questions with a checkbox each and a select-all option; one "Import questions" button at the sidebar's foot inserts the checked ones [1].
- Where imported questions land is not stated [1]; Google Forms adds new items after the focused item in general [2].
- No search or filter inside the sidebar is described; the source is a whole form, not a bank [1].

### Canvas New Quizzes: "Item Banks" panel

- On the quiz's Build page an "Item Banks" button opens the course's banks; a "+" on an individual item adds that item, "+ All/Random" adds the whole bank or a random set, and an X closes the panel [7, 8].
- The panel lives inside the editor, so the quiz stays in view; the third-party guide does not describe search or filters in the panel, or the insertion position [8].

### Moodle quiz: "Add → from question bank"

- The "Add" menu's "from question bank" opens a list of questions with checkboxes, a select-all box and sortable columns; one question is added with its "+", several with **"Add selected questions to the quiz"** — the "add N" pattern [4, 5].
- The question bank itself offers filters by category, hidden questions, type, time modified, status and a keyword search over name, ID number, text and feedback, and a Usage column showing how many quizzes use a question [6].
- Where added questions land, and whether the same filters appear inside the add dialog in 5.x, is not stated [4, 5].

### Wayground (formerly Quizizz): library search inside the editor

- In the quiz editor, "Import" → "Import from Wayground Library" searches the library by topic, previews a resource, and adds questions with "+ Add question" or "+ Add all questions" [9, 10].
- In the lesson editor a **"Find questions" box sits on the right side** of the screen (revealed by a magnifier icon when hidden), with a filter for lessons or interactive videos, preview, and add-one or add-all [9].
- Added questions can be reordered by dragging afterwards; their landing position is not stated [10].
- **At publish** the author names the quiz, picks a language and sets it private or public; no warning about reused library content was described [10]. Business accounts default to private, and a public activity appears in the library and may appear in search engines [11].

### Kahoot: question bank in the creator

- A 2019 post introduced searching a large bank of public questions from the creator, with suggestions while typing, and states that one kahoot holds at most 100 questions [12]. The help article describing the panel answered 403, so its layout, multi-select and insertion are unverified.

### Material Design 3: side sheets (pattern)

- Standard side sheets complement the main content on medium and expanded widths and stay visible while the user works in it; filters are a named common use [13].
- On compact (phone) widths a **modal** side sheet is preferred, which must be dismissed before the page is used again; a modal sheet on small screens can become a standard sheet on large ones [13].
- Sheets sit on the trailing (right) edge, mirrored in right-to-left languages; they have a headline, a recommended Close button, optional action buttons separated by a divider, and scroll vertically on their own [13].

### Non-blocking pre-send warnings (pattern)

- **Gmail external recipient warnings:** while composing or replying to an address outside the organisation, Gmail shows a warning banner and marks the external addresses with an image or coloured border; people in the directory or contacts do not trigger it [14]. Whether it blocks sending is not stated there; a third-party guide places a yellow banner at the bottom of the draft (search result, not opened).
- **Outlook external-recipients MailTip:** an alert on a draft that the source calls informational only; dismissing it hides the alert and keeps the recipients; the article covers Outlook for Android and iOS [16].
- **Google Drive:** an "External" label marks files shared outside the organisation, and admins can require a warning before sharing out of the domain [15]; whether that warning confirms or blocks is not stated [15].
- Wayground's public/private choice at publish is the only education example found, and it carries no warning about answers being findable [10, 11].

### Microsoft Forms (not found)

- No first-party page documents importing questions from another form or a question bank; community answers in search results describe copying a whole form or re-adding questions by hand (TP, not opened).

## Comparison

| Product | Container | Search and filters | Multi-select and "add N" | Landing position | Focus after |
|---|---|---|---|---|---|
| Google Forms | Right sidebar after a source dialog [1] | Source picker only [1] | Checkboxes, select all, one Import button [1] | Not stated | Not documented |
| Canvas New Quizzes | Panel in the Build page [8] | Not described [8] | "+" per item; All/Random per bank [7, 8] | Not stated | Not documented |
| Moodle | Dialog from "Add" [4] | Bank filters and keyword [6]; in the dialog not confirmed | Checkboxes, "Add selected questions" [4, 5] | Not stated | Not documented |
| Wayground | Import flow; right-side "Find questions" box in lessons [9] | Topic search; lesson or video filter [9] | Add one or add all [9, 10] | Not stated; drag to reorder [10] | Not documented |
| Kahoot | In the creator [12] | Search with suggestions [12] | Unverified | Unverified | Unverified |
| OVC (proposal) | Side sheet; full-screen sheet on phones | The bank page's filters and search | Picked tasks copied by the server | End of the list (builder rule) | To specify |

| Warning | Where | Blocks? | Marks the cause |
|---|---|---|---|
| Gmail external recipients [14] | Compose, as a banner | Not stated | Yes, each external address |
| Outlook MailTip [16] | Draft | No | Not stated |
| Drive External label [15] | File lists and sharing | Label: no | Yes, per file |
| Wayground publish [10] | Publish dialog | No warning | No |
| OVC (proposal) | Issuing | Non-blocking (proposed) | Copied blocks whose key still scores |

Patterns:

- **A panel beside the editor** (Google Forms, Canvas, Wayground lessons) keeps the assignment in view while picking; Moodle uses a dialog. Material's guidance matches the proposal: a standard or modal side sheet on wide screens, a modal one on phones [13].
- **Multi-select with one "add N" action** is the common form for importing (Google Forms, Moodle) [1, 4]; Canvas and Wayground also offer a per-item "+" for quick single adds [8, 9].
- **No compared product documents the landing position or the focus after insertion**, so OVC's existing rules (end of the list; focus to the first new block's first field) carry over without contradiction.
- **Non-blocking warnings mark the cause**, not only the fact: Gmail marks each external address [14], Drive labels each file [15]. Informational warnings do not stop the action [16].
- **No education product found warns that reused content's answers are findable**; Wayground leaves it to the public/private choice [10, 11].

## What OVC could adopt / where it differs (options, not decisions)

### The sheet

- **Wide screens:** a modal side sheet on the trailing edge, about the width of the builder's former 240 px column or wider (task cards need room; 480–560 px is a candidate), headed "Из банка заданий" with Close, a bank switch (shared, own) as a segmented control, then the filters and search of the bank page in a compact stacked form, then the result list with its own scroll [13]. Modal, rather than standard, keeps the builder's autosave and focus rules simple: nothing in the builder changes while the sheet is open.
- **Phones:** a full-screen sheet with the same order, Close at the top and the add action pinned at the bottom; the tokens' bottom sheet (at most 80 % height) is too small for filters plus a list, so the phone form is a new full-height variant of the sheet token.
- **Search:** the bank page's text search with the same 300 ms pause and bounds as the Material picker and the bank page; the sheet opens on its search field, as the Material picker does.

### Picking

- **Option A, multi-select with one "add N" button** (Google Forms, Moodle [1, 4]): a checkbox per card, a sticky footer "Add 3 tasks" (disabled at zero, its count live), and a selected count; one server call, one `422` for the whole pick, which matches "adds nothing" in D10.
- **Option B, a per-card "Add"** (Canvas, Wayground [8, 9]): each click calls the server and inserts at once; simpler, but up to ten calls for ten tasks and focus has to stay in the sheet after each.
- A recommends itself: it matches the server's all-or-nothing copy and gives one place to show the remaining capacity ("Up to 12 more blocks fit"), computed from the template's block count; the server's `422` still decides.

### Landing and focus

- Picked tasks go to **the end of the list** in pick order, as every type does today (builder rule), so no insertion target is needed.
- On success the sheet closes and focus moves to the first inserted block's heading (or its first field, as a new block's first field takes focus today), and a polite status "3 tasks added, 7 blocks" is announced. On Close or Escape without adding, focus returns to the bar's «Из банка заданий» button. On `422` an alert inside the sheet takes focus and the selection stays.
- At 100 blocks «Из банка заданий» is unavailable through `aria-disabled`, like the type buttons.

### The copied-key warning at issuing

- **Non-blocking, near the submit:** a `warning`-coloured notice above "Issue" on the Issuing page, for example "3 tasks were copied from the shared bank unchanged; any tutor can read their answers, so a student may find them", with a link per affected block ("Block 4") that opens the builder at that block, as `not_editable` already links back with `revealProblems` state. Issuing stays possible, as Outlook's MailTip leaves sending possible [16].
- **Mark the cause:** list the affected blocks by position, the way Gmail marks each external address [14], so the tutor can edit exactly those; once a block's key no longer scores, it leaves the list on the next load (D5).
- **No double prompt:** a confirmation dialog on top of the notice would add a step to every issue of a bank-built variant; the inline notice is enough for an informational risk the owner accepted (proposal section 4).
- **Optional builder echo:** a small "From the shared bank" tag on linked blocks in the builder, like Drive's External label [15], tells the tutor early; whether it is shown is an open point, and it must never reach a student schema.
- **Where OVC differs:** no compared education product warns about findable answers at publish; OVC's warning is its own, motivated by its reader rule.

## Open points for the task plan

- The sheet's width on wide screens, and whether it is modal or a standard sheet beside the builder.
- Multi-select with "Add N" (option A) or per-card Add (option B), and whether the remaining capacity is shown.
- Whether the sheet remembers its filters and bank between openings within one visit.
- Focus on success: the first inserted block's heading or its first field.
- The plan and proposal say "Issue dialog"; issuing is a page since change U2, so B2 should name the Issuing page.
- The warning's wording, its links to blocks, and whether it also shows in the builder before issuing.
- Whether linked blocks carry a visible "From the shared bank" tag in the builder.

## Unverified

- Google Forms: where imported questions land.
- Canvas New Quizzes: search or filters in the Item Banks panel, and the landing position (the Instructure guide's steps were not served).
- Moodle 5.x: whether the bank's filters appear inside the "from question bank" dialog, and the landing page of added questions.
- Wayground: landing position of added questions; whether the quiz editor's import is a side panel.
- Kahoot: the question bank panel's layout, multi-select and insertion (help article answered 403).
- Microsoft Forms: any question import or bank (community answers only, not opened).
- Gmail: whether the external-recipient banner blocks sending and where it sits (third-party guide not opened).
- Google Drive: whether the out-of-domain warning confirms or blocks.

## Sources

1. Google Workspace Updates — Import questions into Google Forms (July 2019) — <https://workspaceupdates.googleblog.com/2019/07/import-questions-forms.html> — FP — checked 2026-12-04.
2. OVC — Builder add-block control placement: reference study — [ui-reference-builder-add-panel-2026-12-01.md](ui-reference-builder-add-panel-2026-12-01.md) — internal — checked 2026-12-01.
3. Google — robots.txt of `support.google.com`, `workspaceupdates.googleblog.com` and `knowledge.workspace.google.com` — <https://support.google.com/robots.txt> — FP — checked 2026-12-04.
4. Moodle — Building Quiz — <https://docs.moodle.org/en/Building_Quiz> — FP — checked 2026-12-04.
5. Moodle — Editing a quiz (5.3) — <https://docs.moodle.org/503/en/Editing_a_quiz> — FP — checked 2026-12-04.
6. Moodle — Question banks (5.3) — <https://docs.moodle.org/503/en/question/edit> — FP — checked 2026-12-04 — `robots.txt` sets a crawl delay only.
7. Instructure Community — How do I add all items or a random set from an item bank to a quiz in New Quizzes? — <https://community.instructure.com/en/kb/articles/661082-unknown> — FP — checked 2026-12-04 — title only; `robots.txt` of `community.instructure.com` and `www.usu.edu` read the same day.
8. Utah State University — Question Banks in New Quizzes — <https://www.usu.edu/teach/help-topics/canvas/new-quizzes-question-banks> — TP — checked 2026-12-04.
9. Wayground — Import Existing Content From the Wayground Library Into Your Resource — <https://help.wayground.com/support/solutions/articles/158000405009-import-existing-content-from-the-wayground-library-into-your-resource> — FP — checked 2026-12-04.
10. Wayground for Business — Create a Quiz — <https://forbusiness-help.wayground.com/support/solutions/articles/158000411003-create-a-quiz> — FP — checked 2026-12-04 — `robots.txt` of both help sites read the same day.
11. Wayground for Business — Are my Quizzes and Lessons Confidential? — <https://forbusiness-help.wayground.com/support/solutions/articles/158000411008-are-my-quizzes-and-lessons-confidential-> — FP — checked 2026-12-04.
12. Kahoot — Mix and match questions from our question bank (blog, 5 November 2019) — <https://kahoot.com/blog/2019/11/05/create-new-kahoots-faster-than-ever/> — FP — checked 2026-12-04; <https://support.kahoot.com/hc/en-us/articles/16130620877971> answered 403.
13. Material Design 3 — Side sheets, guidelines — <https://m3.material.io/components/side-sheets/guidelines> — FP — checked 2026-12-04 — read in a browser after `robots.txt`.
14. Google Workspace Admin Help — Control Gmail external recipient warnings — <https://knowledge.workspace.google.com/admin/gmail/advanced/control-gmail-external-recipient-warnings?hl=en> — FP — checked 2026-12-04.
15. Google Workspace Admin Help — Manage external sharing for your organization — <https://knowledge.workspace.google.com/admin/drive/manage-external-sharing-for-your-organization?hl=en> — FP — checked 2026-12-04.
16. Microsoft Support — Why am I seeing an alert in Outlook telling me there are external recipients on my message? — <https://support.microsoft.com/en-US/Outlook/why-am-i-seeing-an-alert-in-outlook-telling-me-there-are-external-recipients-on-my-message> — FP — checked 2026-12-04 — covers Outlook for Android and iOS.
