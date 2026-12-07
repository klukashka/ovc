# Task plan: B6, the builder's «Из банка заданий» sheet and linked duplicates (`feat/builder-bank-entry`)

Status: revision 1 of 2026-12-08, approved by the owner the same day with Q1 A (the local capacity check) and Q2 A (T-27's status), written against `main` at `826e6b05` ("Add the task bank's collect actions, the selection page with its variant dialog, Save to bank in the builder and the Issue page's warning about copied answers"), after the merge of B5b. Every statement this change adds to `docs/` or `knowledge/` stays pending owner review.

- **Plan row:** B6 of the [task bank stage plan](task-bank.md#7-changes-in-order). The row reads: "D10's builder entry, with focus tests and a test that the per-block Duplicate of a linked block keeps its link". Its trigger is "met (uploads and downloads: the bank sheet carries signed addresses); rendering of untrusted text (T-14)". It depends on B5b and BR4, both merged. Its acceptance criterion is criterion 9 of section 8.
- **Not in B6:** the Library's task rows (B5c), the phone design of the sheet (the phone stage) and the import (B7).

## Sources

- **Stage plan** `knowledge/plans/task-bank.md`: D10, the B6 row, "The builder on phones" and criterion 9.
- **B2's design** in `knowledge/design/web/pages.md`: "Builder bank sheet" and the builder's "Task bank" line.
- **B2's specifications:** `knowledge/specs/api.md` "Task bank" (`POST /bank/templates/{id}/bank-picks`, the search routes) and "Library" (`PUT /library/templates/{id}` with `link_from`); `knowledge/specs/homework.md` "Source links" (saves keep links; `link_from` is the only way a new block gains a link, which the builder's per-block Duplicate sends).
- **Reference study:** [the builder bank sheet study](../research/ui-reference-builder-bank-sheet-2026-12-04.md) (BR4), option A.
- **The builder on phones:** the builder's specification offers the builder at every width, and the bank sheet's "Phone" line defers its phone design to the phone stage; B6 gives the sheet the shared full-screen dialog form below 768 px and reviews it at 360 px, without a phone design of its own.

## The owner's chosen variant

The owner chose variant A of the sheet's task list by quiz on 2026-12-08, from a static preview of three variants:

- **A, chosen:** each result is a compact row with a checkbox named by its heading «Задание {n}», the metadata line and the prompt's first two lines, as on the selection page; «Показать задание» expands the whole task in place, read-only, and «Скрыть задание» collapses it; a checked row is tinted.
- **B:** the full task card of the bank page with a checkbox at its heading.
- **C:** a one-line list whose «›» opens the task inside the sheet.

## Problem

The task bank stage has a shared and an own bank, a selection page and "Save to bank", but a tutor building an assignment cannot bring bank tasks into it without leaving the builder, and the builder's per-block Duplicate of a block copied from the shared bank drops its source link, so the copy escapes the Issue warning and a legal takedown.

## Outcome

- **Entry:** the builder's "Add block" bar ends with the group "Из банка" holding «Из банка заданий», for a confirmed tutor, unavailable through `aria-disabled` at 100 blocks like the type buttons, and also while a picture upload runs, with the description "Дождитесь загрузки рисунков".
- **The sheet:** as B2's "Builder bank sheet" and variant A: a modal side sheet on the trailing edge, 520 px wide, headed «Из банка заданий» with Close; the bank switch, the search field with «Показать», the selects in two columns, the result count, the list with its own scroll and «Показать ещё»; a sticky footer with "Поместится ещё {k} блоков" and «Добавить {n}». It flushes the builder's pending save before it opens, and opens on its search field. The bank and filters are kept between openings while the builder stays open.
- **Picking:** a checkbox per task; at 20 checked tasks every unchecked checkbox becomes unavailable through `aria-disabled` with the description "Не больше 20 заданий за раз." (the 100-entry rule of «В подборку»); «Добавить {n}» is unavailable at zero.
- **Capacity (Q1):** when the checked tasks hold more blocks than fit, «Добавить» shows the sheet's alert "Задания не добавлены: в задании не больше 100 блоков, выбранные добавят {m}." without a request, as the server's `422` would.
- **On success** (`POST /bank/templates/{id}/bank-picks` with the template's version and the picks in check order) the sheet closes, the builder continues from the answered template and version, focus moves to the first inserted block's heading and "Добавлено заданий: {n}" is announced.
- **Refusals:** a `422` or any other refusal shows as an alert inside the sheet that takes focus and keeps the selection; a `409` shows "Задание изменилось в другом месте" with «Обновить», which closes the sheet and reloads the builder as its conflict notice does; Close and Escape without adding return focus to «Из банка заданий».
- **Pictures** in an expanded task render through their signed addresses, refreshed by B5a's rule, never logged or placed elsewhere.
- **Linked duplicates:** the builder keeps, per block, whether the server marked it `bank_linked`; Duplicate of a linked block sends `link_from` naming the original block in the save that creates the copy, and never again once a save has stored that block, because the server refuses `link_from` on a block it already holds; a duplicate of an unsaved duplicate names the same original.

## Verification tier and security trigger

- **Tier: standard.** A new sheet, a new save field and builder logic, outside the light scope.
- **The security trigger is met** (`AGENTS.md`, Development verification):
  - **uploads and downloads,** a pre-release family: expanded tasks render shared and own task pictures through `shared_task` and `bank_task` signed addresses;
  - **rendering of untrusted text (T-14):** task prompts, options and instructions render through the restricted Markdown renderer or as plain text, as on the bank page;
  - **answer-key visibility** is not touched: the sheet shows no key, Check or Solution, and own tasks' options render without their correct marks, as on the bank page.
- **Reviewers:** one standard reviewer and, for the downloads family, one security-profile reviewer, run in parallel with the change run.
- **Plan review:** until the pre-release period ends, a task plan needs only the owner's approval.

## Scope

- **Bank code:** a lazily loaded `frontend/src/features/bank/BankSheet.tsx`, so the builder's chunk grows only by the entry; it reuses `useBankSearch`, `BankFilters`, the address refresh of the bank page (exported for it) and a read-only block renderer extracted from `BankTaskSection.tsx` without Check, Solution or the collect actions; `bankPicks` in `api.ts`; texts in the `bank` section.
- **Builder:** `AddBlockChoices.tsx` gains the "Из банка" group; `BuilderPage.tsx` holds the sheet's open state and kept filters above the editor, flushes before opening, and on success reloads the editor from the answered template through the existing reload path with the first inserted block as its focus target and the announcement; `blocks.ts` gains the block's link state, its parsing from `bank_linked`, `link_from` in `blockInput` and the duplicate rule; `autosave.ts` drops `link_from` from blocks a save has already stored.
- **Specification lines** in `knowledge/design/web/pages.md`: variant A, the 20-task rule, Q1's local capacity check and the entry's upload rule, pending owner review; `knowledge/architecture/detailed.md` if the module map's bank or builder row changes.

## Acceptance criteria

1. **Entry:** `frontend/e2e/builder-bank.spec.ts` "«Из банка заданий» opens the sheet on its search field" opens the sheet from the add bar and asserts the search field `toBeFocused`.
2. **Close:** "Escape closes the sheet and returns focus to «Из банка заданий»" asserts the entry `toBeFocused` and no picks request; "Close returns focus …" does the same for Close.
3. **Add:** "adding two tasks inserts them at the end and focuses the first one's heading" checks two shared tasks, adds them, and asserts the first inserted block's heading `toBeFocused`, the announcement "Добавлено заданий: 2", the two blocks' prompts at the end of the list, and, through the API, that the saved template holds them with `bank_linked`.
4. **Kept filters:** "the sheet keeps its bank and filters between openings" chooses «Мой банк» and a subject, closes, reopens, and asserts both.
5. **Capacity:** "a pick that does not fit shows the sheet's alert and sends nothing" seeds a template of 99 blocks, checks a task of two blocks, presses «Добавить 1» and asserts the alert `toBeFocused`, the checkbox still checked and no picks request.
6. **20 tasks:** "at 20 checked tasks an unchecked task is unavailable and says why" checks 20 tasks and asserts the 21st checkbox's `aria-disabled` and its description.
7. **Conflict:** "a changed template shows the conflict in the sheet" saves the template through the API after the sheet opens, adds a task, asserts the conflict text `toBeFocused`, and a second test presses «Обновить» and asserts the builder's title field `toBeFocused` holding the other device's title, as the builder's own conflict reload does.
8. **Duplicate keeps the link:** "Duplicate of a linked block keeps its link" opens a template whose first block came from the shared bank, duplicates it, waits for "Сохранено", and asserts through the API that the copy has `bank_linked: true`; "a later edit of the duplicate still saves" edits the copy's prompt afterwards and asserts "Сохранено" and the edited prompt through the API.
9. **Autosave rule:** `frontend/src/features/builder/autosave.test.ts` gains a unit test that the save after one storing a block with `link_from` sends that block without `link_from`, and one that a failed first save resends it.
10. **No keys:** in an expanded own task the sheet renders no correct mark, and the DOM of the sheet holds no `explanation` text of the seeded tasks (asserted in criterion 3's test after expanding).
11. **Rendered review:** the readiness report's "Rendered-screen review" covers the sheet with results, an expanded task, the alert and the empty result, at 1280 and 800 px in both themes and at 360 px, and the add bar at 100 blocks.
12. **Change checks:** the `change` run of `frontend-checks`, `e2e` and `docs-checks` passes.

## Files

- **New:** `frontend/src/features/bank/BankSheet.tsx`, `frontend/src/features/bank/TaskBlocks.tsx` (the read-only renderer); `frontend/e2e/builder-bank.spec.ts`.
- **Changed:** `frontend/src/features/bank/api.ts`, `BankPage.tsx` (the exported address refresh), `BankTaskSection.tsx` (uses `TaskBlocks`) and the texts; `frontend/src/features/builder/AddBlockChoices.tsx`, `BuilderPage.tsx`, `blocks.ts`, `autosave.ts`, `autosave.test.ts` and the texts; `frontend/e2e/bank.ts` (seeding helpers); `knowledge/design/web/pages.md`; `docs/threat-model.md` (T-27's task bank status, by Q2 A).

## Order of work

1. `blocks.ts` link state and `autosave.ts` rule with their unit tests.
2. The read-only renderer and `bankPicks`.
3. `BankSheet.tsx` with variant A.
4. The builder's entry, open state, flush and reload on success.
5. The end-to-end spec.
6. Specification lines, then the reviews and the change run.

## Rendered-screen review

In the built-in browser on the local stack with synthetic data: the sheet over the builder with results, a checked row, an expanded task with a picture, the capacity alert and the empty result, at 1280 and 800 px in both themes and at 360 px; the add bar with the entry, and at 100 blocks. Design review skill: `ui-design-review:ui-review` on screenshots kept in the session's scratch folder.

## Risks

- **Builder regression:** the save body gains `link_from` and the editor gains a reload path; `builder.spec.ts` and criterion 8's second test guard it.
- **Lost uploads on reload:** the entry is unavailable while a picture upload runs, so a successful pick never remounts the editor under a running upload.
- **Chunk size:** the sheet is a lazy chunk; the entry budget is not touched.
- **CI budget:** one new spec sharing one seeded bank per worker; the 99-block and 20-task cases seed through the API.

## Owner questions

- **Q1, capacity:** when the checked tasks hold more blocks than fit, should the sheet (A, recommended) refuse locally with the same alert and send nothing, or (B) send the pick and show the server's `422`?
- **Q2, threat model:** T-27's task bank status in `docs/threat-model.md` still reads "pending implementation in B5a for the bank pages" and names "the builder's bank sheet" among the pages carrying signed addresses. Should B6 change it to record the bank pages as implemented by B5a and the sheet by B6, pending owner review (A, recommended), or leave it (B)?

## Changelog

- **Revision 1, 2026-12-08:** first version, approved by the owner the same day with Q1 A and Q2 A.
- **Implementation note, 2026-12-08:** criterion 7 names the title field, which the builder's existing conflict reload focuses; the sheet's conflict text is the builder's existing «Задание изменили в другом месте».
