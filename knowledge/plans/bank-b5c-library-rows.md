# Task plan: B5c, the Library's own-bank task rows (`feat/bank-library-rows`)

Status: revision 1 of 2026-12-09, approved by the owner on 2026-12-09 with Q1 A, Q2 A, Q3 A and Q4 A, written against `main` at `e47ba8b3` ("Give every list one shared centred show-more button, with the count of shown tasks on the task bank"). Every statement this change adds to `docs/` or `knowledge/` stays pending owner review.

- **Plan row:** B5c of the [task bank stage plan](task-bank.md#7-changes-in-order). The row reads: "The Library's own-bank task rows: `GET /library` items of kind `task`, the rows with Open, Duplicate, Move and Delete on the own-task routes and the Library's focus rules, and the editor's 'Back to the library'". Its trigger is "met (authorization and relationship scope: the Library lists only the caller's tasks)", and it depends on B5a, which has merged. The stage plan's B5a changelog entry moved these rows out of B5a by the owner's answer Q4 A of 2026-12-07.

## Sources

- **Stage plan** `knowledge/plans/task-bank.md`: D1 (an own-bank task is a library item kind that lives in the library's folders), D2 (every own-bank identifier resolves within the caller's library), the B5c row, and the B3a and B5a changelog entries.
- **Specifications:** `knowledge/specs/homework.md` "Listing and search" (`LibraryItem` already names the kind `task`) and "The own bank" (its `Library` bullet: `{subject, section, topic, exam, part, line, block_count, version}`); `knowledge/specs/api.md` "Library" and "Task bank" (the own-task routes `GET`, `PATCH`, `POST …/duplicate` and `DELETE /bank/own/tasks/{id}`).
- **Design:** `knowledge/design/web/pages.md` "Library" (items, actions, dialogs and focus) and "Own-bank task editor" (its header already says "Back to the library" when the Library opened it, from B5c).
- **Code read for this plan:** `backend/internal/services/library/listing.go` (materials and templates merged by `(normalised_title, kind, id)`), `backend/queries/library.sql` and `bank.sql`, the index `bank_tasks_folder_listing_idx` and `bank_tasks_search_idx` of migration `00052`, `backend/internal/services/export/tutor_source.go` (the export pages the library through `ListingIn`), `frontend/src/features/library/LibraryTable.tsx`, `LibraryPage.tsx`, `LibraryDialogs.tsx`, and the pickers that read `GET /library` (`features/schedule/MaterialPicker.tsx`, `features/builder/MaterialPicker.tsx`, `features/homework/TemplatePicker.tsx`).

## Problem

Since B3a an own-bank task lives in a library folder and counts against the library's caps, and a folder that holds one answers `not_editable` on Delete. But `GET /library` lists only materials and templates, so a folder that holds only tasks looks empty yet cannot be deleted, and a tutor can reach their tasks only from the bank page.

## Outcome

One commit, through the production frontend build against the real API:

- **`GET /library`** lists the caller's own tasks that are not deleted as `LibraryItem` of kind `task`, in the shown folder and in search across folders, in the one keyset order `(normalised_title, kind, id)`, with the fields the homework specification names.
- **The Library table** shows a task row laid out as the variant the owner chooses (below), with Open (the own-bank task editor), Duplicate, Move and Delete in the row menu, on the own-task routes.
- **The Library's focus rules** hold for task rows exactly as for templates: Duplicate focuses the new row, Move shows the action notice with Undo, Delete confirms and follows the removed-row rule, a stale task reloads the folder with "This item is no longer in your library."
- **The editor** opened from the Library shows the back button "Back to the library" (or the folder, under Q3) instead of "Back to the bank".

## The owner's answers

On 2026-12-09 the owner chose the recommended option of every question below (pending owner review): Q1 A, the bank icon, the details "{n} блока · тема", no state, the menu only, and a hidden «Задание банка» in the name cell; Q2 A, an unconfirmed tutor sees the task rows, Open leads to the editor's "Confirm your email" prompt and the menu has no Duplicate, Move or Delete; Q3 A, the editor's back button leads to the task's own folder, named after it, or reads "Назад в библиотеку" at the root; Q4 A, the plan is approved.

## Preview variants of the task row

A static preview at 1280 px (light and dark) and 375 px, in Russian, with a folder, a ready and an incomplete template, a material and two tasks. The screenshots stay in the session's scratch folder and are not committed.

| Variant | What it shows | For | Against |
|---|---|---|---|
| **A (recommended)** | The bank icon instead of the template's task icon; Details "2 блока · Квадратные уравнения" (block count and topic, or the exam line when the task has one); the State column empty; the date; no visible button, the menu only | The row keeps one line and the table's rhythm; the details tell a task from a template in words ("блока" against "вопросов · баллов"); nothing new to learn | The kind is told by the icon and the word "блок" only; a screen reader hears it through a hidden "Задание банка" added to the name cell |
| **B** | The bank icon; under the title a muted taxonomy line "Алгебра › Квадратные уравнения"; Details "2 блока"; State "ОГЭ · линия 9" | The full place in the bank is visible, useful when a folder mixes topics | Rows grow to three lines and break the table's rhythm; in search results a second muted line (the folder path) stacks under it; the State column holds something that is not a state |
| **C** | The template's task icon; State a tinted tag «Задание банка» with the bank icon; Details "2 блока · тема" | The kind is said in words where the eye scans states | A coloured tag reads as a state like "Ready"; templates and tasks share an icon; adds a new visual element to the table |

## Verification tier and security trigger

- **Tier: standard.** Backend listing, frontend logic and specification lines, outside the light scope.
- **The security trigger is met:** server-side authorization and relationship scope, a pre-release family. `GET /library` gains rows of a second table, which must resolve within the caller's own tasks only, exclude deleted tasks, and stay out of other tutors' listings and searches (T-5). So a separate **security-profile reviewer** runs over the complete diff beside the standard reviewer. Uploads and downloads are not touched: a task row carries no download address, and the editor's pictures already work since B5a.
- **Plan review:** until the pre-release period ends, a task plan needs only the owner's approval.

## Scope

**Backend:**

- **Repository:** `Library.Tasks(ctx, page)` over three new queries in `backend/queries/library.sql` (`ListRootBankTasks`, `ListFolderBankTasks`, `SearchBankTasks`) with the same keyset predicate as the material and template queries, each `WHERE tutor_id = @tutor_id AND deleted_at IS NULL`, served by the existing indexes `bank_tasks_folder_listing_idx` and `bank_tasks_search_idx`; the node names joined from the taxonomy tables. No migration.
- **Service:** `listing.go` merges task rows into the ordered page with `domain.LibraryItemTask` (a new enum value), and sets their `path` under search as for the others. The export's `ListingIn` keeps listing materials and templates only, because the export writes own tasks from their own table (`ListExportableBankTaskIDs`), so a `ListingQuery` field selects the task kind for the HTTP route alone and the export's archive stays byte-for-byte as before.
- **Schema:** `schemas.LibraryItem` gains `kind` `task` in its enum and the optional fields `subject`, `section`, `topic`, `exam` (each `{id, name}` or `null`), `part`, `line` and `block_count`; `version` is reused. The OpenAPI document and the generated TypeScript client are regenerated.
- **Tests** (`backend/internal/api/library_tasks_test.go`, with the export test in `bank_own_tasks_test.go`): a task lists in its folder, at the root and in search, in title order among materials and templates, across a page boundary; a deleted task, and a second tutor's task, never list; `template_count` does not count tasks.

**Frontend:**

- **Rows:** `LibraryTable.tsx` renders a task row as the chosen variant, the title a link to `/bank/tasks/{id}?from=library` (with `&folder=<id>` for a task in a folder, revision 2), the commands Open, Duplicate, Move and Delete; no visible Issue or Open button, because a task is never issued directly.
- **Commands:** `LibraryPage.tsx` and `LibraryDialogs.tsx` route a task's Duplicate (`POST /bank/own/tasks/{id}/duplicate` with "{title} (копия)" and the shown folder), Move (`PATCH /bank/own/tasks/{id}` with `{folder_id, version}`, with Undo through the same route) and Delete (`DELETE /bank/own/tasks/{id}`), sharing the template's dialogs, notices and focus handling. The Delete confirmation names the item: "Удалить задание банка «{title}»?" with the body "Задание исчезнет из вашего банка и подборки. Шаблоны, в которые его уже добавили, не изменятся. Никто не получит уведомления. Это нельзя отменить.", and the button "Удалить задание банка", because the Library already calls a template «задание».
- **Unconfirmed tutor** (Q2): the own-task routes answer `403 email_not_verified`, so under Q2 A task rows list and Open leads to the editor's existing "Confirm your email" prompt, while Duplicate, Move and Delete are left out of the menu.
- **Pickers:** the three pickers that filter `GET /library` by kind ignore `task` items, which they already do by their filters; the plan adds no picker change beyond a check that none crashes on the new kind.
- **Editor:** `OwnTaskEditor.tsx` reads `from=library` and shows the back button of Q3 instead of "Back to the bank"; the bank page's Edit link is unchanged.
- **Texts:** the `library` section gains the task kind's details, its hidden kind label, the Delete confirmation and the editor's back label, in Russian and English.

**Specification lines:** `knowledge/design/web/pages.md` "Library" (items, actions, the Delete confirmation and the unconfirmed tutor) and "Own-bank task editor" (the back button); `knowledge/specs/homework.md` "Listing and search" (`items` and Search name tasks); `knowledge/specs/api.md` "Library" (`GET /library` names the task fields, and the library's denial paragraph says that a second tutor's task and a deleted one never list, proven by a named listing test because the route takes no task identifier), each pending owner review.

**Not in B5c:** Issue from a task row; a kind filter for `GET /library`; the phone design (deferred to the phone stage); any change to the bank page or basket.

## Acceptance criteria

1. **Listing** (`backend/internal/api/library_test.go`, a new `TestLibraryListsOwnTasks…` family): a task created in a folder answers in `GET /library?folder=` with `kind: task`, its title, `folder_id`, `block_count`, `version` and node names; at the root and under `q` likewise, with `path` under `q`; three items sharing one normalised title order by kind then identifier, also across a `limit=1` cursor.
2. **Scope** (the denial table and a named test): a second tutor's task never appears in the first tutor's folder or search, a deleted task never appears, and `template_count` is unchanged by tasks.
3. **Export unchanged:** the existing tutor export tests pass unchanged, and a named test proves the archive's `library` entries hold no `task` item.
4. **Rows** (`frontend/e2e/library.spec.ts`, "library bank tasks", which runs in English like the rest of that file, so criteria 4 to 8 assert the English texts): a task created through the API shows in its folder with the chosen variant's details; its title opens `/bank/tasks/{id}?from=library`, whose back button reads as Q3 decides and returns to the folder.
5. **Duplicate:** the menu's Duplicate creates "{title} (копия)" in the folder and focuses the new row (`toBeFocused`).
6. **Move and Undo:** Move to another folder shows "Перемещено: {title} в {folder}" with «Отменить», which takes focus; Undo returns the task and focuses its result notice (`toBeFocused`).
7. **Delete:** the confirmation opens on Cancel with the title of the task; deleting removes the row and focus follows the removed-row rule (`toBeFocused`); a folder emptied this way can then be deleted.
8. **Stale task:** a task deleted from the bank page in a second tab and then moved from the Library shows "Этого элемента больше нет в библиотеке.", which takes focus, and the folder reloads.
9. **Unconfirmed tutor** (under Q2 A): the task row's menu holds only Open (`frontend/src/features/library/LibraryTable.test.tsx`, because an unconfirmed tutor cannot create an own task to list).
10. **Static checks:** `go vet`, golangci-lint, `typecheck`, `lint`, `format:check`, `build` and `check:bundle` pass in the `change` run, with the backend and e2e jobs.
11. **Rendered-screen review:** the readiness report holds its table (below).

## Files

- **Backend:** `backend/queries/library.sql`; the sqlc output under `backend/internal/dbgen/`; `backend/internal/repositories/library.go`; `backend/internal/domain/library.go`; `backend/internal/services/library/listing.go`; `backend/internal/schemas/library.go`; `backend/internal/api/library_routes.go`; `backend/internal/services/export/tutor_source.go` (the kind selection only); the OpenAPI document; `backend/internal/api/library_test.go`, the denial table and audience tests, and an export test.
- **Frontend:** `frontend/src/lib/api/` generated client; `frontend/src/features/library/LibraryTable.tsx`, `LibraryPage.tsx`, `LibraryDialogs.tsx`, `api.ts`, `moveUndo.ts`, `texts.ru.ts`, `texts.en.ts`; `frontend/src/features/bank/OwnTaskEditor.tsx` and `bankTexts.*.ts`; `frontend/e2e/library.spec.ts`.
- **Documents:** `knowledge/design/web/pages.md`, `knowledge/specs/homework.md`, `knowledge/specs/api.md` and this plan.

## Order of work

1. The specification lines in `pages.md`, `homework.md` and `api.md`.
2. The queries, sqlc output, repository, domain value, listing merge and export kind selection; the schema, OpenAPI and generated client.
3. The backend tests (criteria 1 to 3).
4. The task row of the chosen variant, the commands and dialogs, the unconfirmed tutor's menu, and the editor's back button.
5. The e2e tests with the focus assertions (criteria 4 to 9).
6. Writers only locally (`gofmt -w`, sqlc and the client generator, `prettier --write` on TypeScript); the `change` run of the backend, frontend and e2e jobs, after the coordinator's slot.
7. The rendered-screen review, the standard and security-profile reviews, fixes, then readiness.

## Rendered-screen review

On the local stack through `tools/dev-env.sh` with synthetic accounts and tasks, in Russian, as a confirmed and an unconfirmed tutor, at 1280, 800 and 360 px, in the light and dark themes, never while a gate or an e2e run runs:

| Screen | States |
|---|---|
| Library, a folder | tasks among folders, materials and templates; a folder holding only tasks; the row menu; the Duplicate focus; the Move notice and Undo; the Delete confirmation; the stale-item notice |
| Library, search | tasks with their folder path |
| Library, unconfirmed tutor | the task row's menu with Open only |
| Own-bank task editor | opened from the Library, with its back button; opened from the bank, unchanged |

Reviewed with `ui-design-review:ui-review`, with no remote service; screenshots stay in the scratch folder.

## Risks

- **The export:** `ListingIn` feeds the tutor export, whose item mapping assumes a material or a template; listing tasks there would crash it or duplicate the tasks it already writes. The kind selection keeps the export as it is, and criterion 3 guards it.
- **Pickers:** the material and template pickers page through `GET /library` and filter by kind on the client, so a folder full of tasks gives them shorter pages. They already handle mixed kinds; a kind parameter is left out of B5c and can follow if the owner wants it.
- **Listing cost:** a third query per page, bounded by the page size and served by existing indexes; the library's 50,000-row cap bounds the search scan as before.
- **Scope leak:** a missing `tutor_id` or `deleted_at` predicate in one of three queries; criterion 2 and the security-profile reviewer cover each query.
- **The confirmed-email boundary:** the Library is open to an unconfirmed tutor while the own-task routes are not; Q2 settles what the row offers.

## Owner questions

| # | Question | Options |
|---|---|---|
| Q1 | How does a task row look among the Library's folders, materials and templates? | **A (recommended):** the bank icon, details "{n} блока · тема", no state, the menu only. B: a taxonomy line under the title and the exam line in the State column. C: the template's icon with a tag «Задание банка» in the State column. |
| Q2 | What does an unconfirmed tutor's task row offer, since the own-task routes need a confirmed email? | **A (recommended):** the row lists, Open leads to the editor's "Confirm your email" prompt, and the menu has no Duplicate, Move or Delete. B: the Library hides task rows from an unconfirmed tutor. |
| Q3 | Where does the editor's back button lead when the Library opened it? | **A (recommended):** to the task's own folder, named after it ("Назад в папку «Алгебра 9»"), or "Назад в библиотеку" at the root, as the builder's back button does. B: always "Назад в библиотеку", to the Library's root. |
| Q4 | Is the plan approved? | **A (recommended):** yes, with Q1 to Q3 as answered. B: changes needed first. |

## Changelog

- **Revision 2, 2026-12-09, during implementation:** the Delete confirmation's body and button wording as built, the e2e language and the component test of criterion 9; the editor's back button reuses the builder's, moved into `frontend/src/features/builder/FolderBack.tsx`, and the Library's link also carries the task's folder (`?from=library&folder=<id>`), so the back button names the folder for an unconfirmed tutor too, whose editor cannot read the task; criterion 2's scope is proven by a named listing test instead of a denial-table row; the generic text of a task Duplicate refused with `409` is recorded in the slice's known-limitations file.
- **Revision 1, 2026-12-09:** the first draft, with three previewed task-row variants; approved the same day with Q1 A, Q2 A, Q3 A and Q4 A.
