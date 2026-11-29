# Task plan: R7a, the homework library (`feat/redesign-homework-library`)

Status: revision 3, 2026-11-29, approved by the owner on 2026-11-29 with the answers Q1 = A, Q2 = A, Q3 = A and Q4 = A (pending owner review of the amended documents). Revision 1 had a standard and a security-profile planning review, both "approve after fixes" (standard: 3 major, 9 minor; security: 7 minor, no blocker or major); revision 2 resolved every finding, and its scoped re-review ("approve after minor fixes", 6 minor) is resolved in revision 3 (both tables at the end). Branch `feat/redesign-homework-library`, cut from `main` at `1774380`.

## Sources

- **Umbrella plan** `knowledge/plans/redesign.md` (revision 3): section 3 items 1, 6, 15 and 16; section 7 "R7a / R7b" (scope, checks, acceptance) and its contracts row "R7 homework" (`pages.md`, `tokens.md`, `homework.md` only for approved flow changes; T-9/T-13/T-14/T-30/T-35; preserve upload and autosave diagnostics; no student points, answer leaks or changed retention); section 8 item 7.
- **`knowledge/plans/ui-rework.md`** section 7, row R7a (trigger "met: attachments, rendering, answer visibility", depends on RM). R7b depends on R7a.
- **Reference study** `knowledge/research/ui-reference-homework-2026-11-27.md`, checked 2026-11-27, row RS-homework (on `main` since `73833c1`): Google Forms, Google Classroom, Microsoft Forms and Moodle. Its open points are answered by D1 to D9 or put to the owner (Q1 to Q4).
- **Benchmark audit** `knowledge/research/ui-benchmark-audit-2026-11-27.md` row 10 (one Create menu with "Task with questions" and "Simple task" and a hint each; tab names equal page headings; a folder control repeats "Library"). Row 9 belongs to R7b.
- **Mockup** `knowledge/design/web/prototype/redesign/tasks.html`: heading "Библиотека" with a subtitle, one "Создать" menu (two entries with a hint line each), tabs Библиотека / Выданные / На проверке with a count, an "Все папки" filter, rows with title, kind, question count, "Использовано" date, folder and a visible "Выдать".
- **Specifications:** `knowledge/design/web/pages.md` Library, Issued work, Review queue and Shared behavior; `navigation.md` (Homework tabs); `states.md` Library and builder; `knowledge/specs/homework.md` Library, Templates and The one-page task; `docs/threat-model.md` T-9.
- **Code:** `frontend/src/features/library/` (`LibraryPage.tsx`: header `NewTaskButton` + "New template" `ActionButton` + `ActionMenu` "More library actions"; root-empty block with "New template"; empty folder with `NewTaskButton` and Upload; folder tree and drop-down root "Библиотека"); `LibraryTable.tsx`; `features/homework/IssueAssignment.tsx` (`NewTaskButton`, opened through `useOpenFormRoute`), `NewTaskPage.tsx`, `newTask.ts` (`defaultPolicyOf`, `revealWarningOf`); `components/ui/ActionMenu.tsx` (a disclosure: the trigger toggles, Escape closes, no focus move on open, `aria-label` over icon children, secondary bordered trigger, `danger` items after a separator); `components/ui/formRoute.ts` (`useOpenFormRoute(address, opener, preset)` and `useFormPreset(account)`, an in-memory preset bound to the account, used by New lesson and Issue); `lib/i18n/{ru,en}.ts` page titles.

## Problem

The library header has two buttons whose difference is unclear ("Новое задание" and "Новый шаблон") and a third creation path in a menu; the audit (row 10) and the owner's choice ask for one "Создать" menu whose entries are presets of the one mixed-question flow (umbrella item 15). The section's labels disagree: the tab "Выданные" heads a page "Выданные задания" ("Issued" / "Issued work"), the tab "На проверке" a page "Нужно проверить", and the folder tree's root repeats "Библиотека" under the "Библиотека" heading. The rows are visually heavy compared with the mockup.

## Outcome

- **One primary "Создать" / "Create" button** in the library header, opening a menu (a disclosure, like every `ActionMenu`) with two entries, each with a one-line hint:
  - "Задание с вопросами" / "Task with questions", hint "Автопроверка и ответы для вашей проверки" / "Checked automatically and answers you check": opens `/homework/new-task` exactly as "Новое задание" does today;
  - "Простое задание" / "Simple task", hint "Инструкция, материалы и ответ ученика" / "Instructions, materials and the student's answer": opens `/homework/new-task` with the in-memory form preset `simple`, so the page starts with one tutor-checked `long_text` question (Q1).
- **"Пустой шаблон" / "Blank template"** (today's "New template": creates a template and opens the builder) moves to "More library actions" next to "Загрузить материал" and "Новая папка" (Q2).
- **Empty states** have no second Create button (one primary action, item 16): the empty root shows "Build your first assignment" with the upload drop zone and a sentence pointing to "Создать" above; the empty folder shows "This folder is empty" with "Загрузить материал" and the same sentence (D5).
- **Headings equal tab names:** "Выданные" / "Issued" and "На проверке" / "Needs checking" (Q3); the scope widening to those two pages is text only and stated here, as the umbrella's R7a scope requires.
- **The tree's root** reads "Все папки" / "All folders" in the folder tree and its drop-down; breadcrumbs, the Move dialog's destination picker and search results' folder paths keep "Библиотека" (D7).
- **Rows** restyled to the mockup's density with the specified data only (Q4): title, question count (templates), maximum points, readiness, last edit, the visible "Выдать" / "Открыть" and the row menu.

No route, address, field, schema, backend code or contract changes. The preset is a client flow over existing routes, carried in memory as New lesson's and Issue's presets already are.

## Decisions

- **D1. Presets are client presets of the one-page task.** Both entries produce a template through `POST /library/templates` and an issue through `POST /issues` with the same validation, policy default, reveal warning, server-copy re-check and idempotency as today. "Простое задание" only seeds the question list; the tutor can remove the question, add others or change the type. One manual question gives the default `after_check` with no reveal warning (`newTask.ts` `defaultPolicyOf`, `revealWarningOf`), which reveals nothing at submission.
- **D2. The preset travels in memory, not in the address.** The Create menu calls `useOpenFormRoute(account)(newTaskAddress, opener, { kind: 'simple' })`; `NewTaskPage` reads `useFormPreset(account)` once in its question list's `useState` initializer and never again while mounted. A preset bound to another account, an unknown shape or none seeds an empty list; a reload or a direct visit has no preset and opens the empty list, and the page keeps no draft, as today. `navigation.md`'s address table does not change.
- **D3. `ActionMenu` gains two opt-in props, keeping every current consumer unchanged:** `hint` per item, rendered as a second muted line inside the item and exposed as its accessible description (`aria-describedby` to the hint's own element); and `trigger: 'icon' | 'primary'` (default `'icon'`), where `'primary'` renders the label as the visible text of a filled primary button whose accessible name equals that text. The menu stays a disclosure: opening moves no focus, Escape and an outside click close it and Escape returns focus to the trigger, as today. The `danger` grouping is unchanged.
- **D4. Return focus.** Back from `/homework/new-task` opened from the menu returns focus to "Создать" through the menu's own opener key `library-create`, replacing `library-new-task` and `library-empty-new-task`.
- **D5. Empty states** point to the header instead of repeating it, an amendment of the empty-state rule of `tokens.md` ("one sentence and a primary action"): on the Library page the page's primary action stands in the header and the empty state carries the next step: the empty root's block keeps its drop zone and title and says "Создайте задание кнопкой «Создать» или перетащите сюда файл, чтобы загрузить его как материал."; the empty folder keeps "Загрузить материал" and says "Загрузите материал в эту папку или создайте задание кнопкой «Создать»." (English equivalents in `states.md`). The empty root no longer hides the header's create action (today `rootEmpty` hides "New template" there).
- **D6. Double creation.** While the blank template's creation request is pending, the "More library actions" trigger is busy and unavailable (`aria-busy` and `aria-disabled` true; the menu's `busy` and `unavailable` follow `createAction.busy`), so neither "Пустой шаблон" nor Upload and New folder can be chosen until it answers, as the button's busy state does today; the presets create nothing until the new-task page sends.
- **D7. One noun per object.** The root of the folder tree and of its drop-down becomes "Все папки" / "All folders" through a new key `library.allFolders` (audit row 10, the mockup's filter label); `library.root` ("Библиотека") stays for the breadcrumbs, the Move dialog's destination picker and the search results' folder paths. The mockup's separate "Все папки" filter is not added: the tree already chooses the folder, and search already shows each item's folder path. The subtitle is not adopted (one focal panel, ADR-0010; no other page header carries one). The section name stays "Задания" in the sidebar and the first tab and heading stay "Библиотека", since the library holds materials and folders too.
- **D8. Tab counts.** The mockup's count on the "На проверке" tab is not added in R7a: the Homework section item already shows the same count, and a second copy on the tab is a later decision of the Homework pages.
- **D9. Texts load together.** The Create menu mixes library and homework texts, so it renders only once both sections have loaded (today only the empty folder's `NewTaskButton` waits for `homeworkTexts.ready`; the header one does not), and `useReturnFocus` receives `shown = homeworkTexts.ready`, so focus returns correctly when the menu renders late.
- **D10. The review queue's two headings.** Under Q3 the Russian queue page shows the h1 "На проверке" above its h2 "На проверке {count}", as the English page already does with "Needs checking"; accepted, since the h2 carries the count.

## Questions for the owner (answered 2026-11-29: Q1 = A, Q2 = A, Q3 = A, Q4 = A)

- **Q1. What does "Простое задание" seed?**
  - A (recommended): one `long_text` question checked by the tutor with an empty prompt, 10 points; the tutor writes the prompt, and the existing inline check refuses an empty prompt before issuing.
  - B: the same question with the prompt prefilled "Ваш ответ" / "Your answer", stored as the tutor's content in the tutor's interface language; the question is complete at once, so a task whose only prompt is that fixed text can be issued.
  - C: no question (a content-only task, issued unscored, with no student answer).
- **Q2. Where does "New template" (a blank template opened in the builder) go?** Item 15 makes the Create entries presets of the mixed-question flow, and a blank builder template is not one.
  - A (recommended): "More library actions" as "Пустой шаблон" next to Upload and New folder.
  - B: a third entry of the Create menu after a separator, which departs from item 15 and the two-entry mockup.
  - C: removed from the library (the builder stays reachable through Open in the builder and existing templates).
- **Q3. Rename the headings of Issued and Needs checking to equal their tabs ("Выданные", "На проверке"; English "Issued", "Needs checking")?**
  - A (recommended): yes, in R7a, text only; those pages change nothing else. In English only `page.issued` changes ("Issued work" → "Issued"); `page.review` is already "Needs checking".
  - B: no, leave them to a later change.
- **Q4. Library row columns:**
  - A (recommended): keep the specified data (question count, maximum points, readiness, last edit) in the mockup's denser layout; no new API field.
  - B: add the mockup's "kind" and "last used" columns, which need a stored field and a `LibraryItem` contract change, moving R7a into a backend change too.

## Components and specifications

| Area | Change | Spec amended in the same change (pending owner review) |
|---|---|---|
| `features/library/LibraryPage.tsx`, `LibraryTable.tsx`, `texts.*.ts` | Create menu, Blank template in More, empty states, tree root label, row restyle | `pages.md` Library: layout, folder tree bullet ("All folders" root), search bullet (the creating entries' names), dialogs-and-focus "New template" bullet and the busy More menu, empty, phone bullet (header holds "Создать" and the menu); `pages.md` New task contract ("opened from the Library page's Create menu", line 701) and empty states with a next step (Library folder, line 709); `states.md` Library texts table (main action, Create entries and hints, empty texts, the row "Page heading and tree root" split into the heading and the tree root "All folders"); `tokens.md` empty-state rule (D5) |
| `components/ui/ActionMenu.tsx` and its test | opt-in `hint` and `trigger: 'primary'` | `pages.md` Shared behavior: a menu item may carry a hint, exposed as its description; a menu may have a primary text trigger |
| `features/homework/IssueAssignment.tsx`, `NewTaskPage.tsx`, `texts.*.ts` | `NewTaskButton` replaced by the menu's entries; the `simple` preset seeds the list | `homework.md` The one-page task: the library's "Простое задание" opens it with one tutor-checked `long_text` question seeded in memory; nothing else changes |
| `lib/i18n/{ru,en}.ts` | `page.issued`, `page.review` (Q3) | `pages.md` Issued work and Review queue headings; `navigation.md` tabs bullet says tab names equal headings |
| `docs/threat-model.md` T-9 | one sentence and a status-line entry | — |

Untouched: backend, OpenAPI, schemas, the answer-key contract test, addresses, the builder (R7b), the issue page, the review pages beyond their heading text.

**Umbrella acceptance mapping.** R7a proves: one Create menu opens presets of the mixed-question flow; Issue works on the real backend from a preset; students receive neither keys nor scores on that path; return focus to Create; no business rule in the client. R7b proves: every block type stays available, add, reorder and remove block with focus, autosave, preview and validation. The `ui-rework.md` row needs no revision: the umbrella's R7a scope admits Issued and Needs checking changes when the task plan states them, as Q3 does.

## Verification tier and security trigger

Standard tier. Security trigger **met**, as the umbrella row states:

- the change alters the entry into the one-page task, which uploads files (T-13, T-35) and chooses the answer visibility policy (T-9, T-30): the seeded question sets the default policy the tutor first sees;
- it renders user content (titles, folder names, file names) in restyled rows (T-14);
- it moves creating actions between the header and menus; no destructive action moves (Delete stays last in the row menu with its confirmation).

Threats: **T-9** examined, not affected in substance: one manual question defaults to `after_check` with no warning; the server's template copy and the re-check before sending decide, unchanged; the threat model's T-9 entry gains one sentence: "The library's 'Simple task' opens the New task page with one tutor-checked question seeded in memory, which defaults to After checking; the defaults, warnings and the server-copy re-check apply unchanged." **T-30** examined, not affected: no points reach the student (criterion 4). **T-13** examined, not affected: upload paths, limits, quota and the "Task attachments" folder are unchanged; Upload keeps its menu entry. **T-35** not affected: no serving or download change. **T-14** examined: titles, folder names and file names stay `dir="auto"` text nodes; hints are fixed texts; the readiness review confirms the restyle uses no raw HTML. **T-27** and **T-18** not affected: no address, credential or personal data changes, since the preset is in memory. **T-5/T-6** not affected: no new read, no scope change. Observability: no new event; upload and autosave diagnostics untouched.

## Acceptance criteria

Each named test has one Act (AGENTS.md Testing); focus moves use `toBeFocused` or `document.activeElement`; no mocks.

1. `library.spec.ts` › "Create opens a menu of Task with questions and Simple task, each described by its hint": the two entries' names and accessible descriptions; the trigger is a button named "Create", since the library suite runs in English ("Создать" in Russian).
2. `library.spec.ts` › "Task with questions opens the new task with no question".
3. `library.spec.ts` › "Back from a new task opened from Create returns focus to Create" (opening in Arrange).
4. `new-task.spec.ts` › "Simple task opens the new task with one hand-checked answer question and After checking".
5. `new-task.spec.ts` › "a Simple task issued to a student waits in the review queue and reveals no key or points" (opening, prompt, audience in Arrange; Issue is the Act): `GET /issues` reads back `answer_policy` `after_check`; `reviewQueueSubmissions` holds the submission after `answerAndSubmit`; `expectNoKeysOrPoints` over the student's submit, submission and `/assignments` bodies (no `points`, `max_points`, `revealed`, `explanation`, no `:10`).
6. `new-task.spec.ts` › "a reload of a Simple task opens the new task with no question" (D2).
7. `library.spec.ts` › "Blank template in More library actions opens the builder with its heading focused" (replaces "New template opens the builder with its heading focused"); `library.spec.ts` › "the More library actions button is busy and unavailable while a blank template is being created": the creation request is held by a `page.route` handler that later calls `route.continue()` with no arguments, as AGENTS.md allows; asserts `aria-busy="true"` and `aria-disabled="true"` on the More trigger.
8. `library.spec.ts` › "the empty root shows the upload drop zone and no second Create button"; `empty-states.spec.ts` › the empty-folder test updated to Upload and the pointer sentence (replaces its `['New task','Upload material']` assertion).
9. `library.spec.ts` › "the folder tree's root reads All folders while the breadcrumbs and the Move picker say Library".
10. Two new Russian tests in `homework.spec.ts`, one navigation each as the Act: "the Issued page's heading equals its tab name" and "the Needs checking page's heading equals its tab name" (`getByRole('heading', { level: 1, name, exact: true })` against the current tab link's text) (Q3 A).
11. Every existing `library.spec.ts` (including "Delete is the last item of the row menu after a separator" and the delete-confirmation tests, locators unchanged), `new-task.spec.ts`, `builder.spec.ts`, `review.spec.ts`, `homework.spec.ts` and `empty-states.spec.ts` test passes with updated locators only; no assertion is removed or loosened.
12. `ActionMenu.test.tsx`: "an item with a hint keeps its label alone as its accessible name and exposes the hint as its description" (the item is named through `aria-labelledby` to its label element); "a primary trigger's name is its visible text"; "a primary-trigger menu opens without moving focus and Escape returns focus to the trigger".
13. Change run (`frontend-checks`, `docs-checks`, `e2e`) passes; `backend-checks` and `backend-tests` are deferred to the merge gate (no backend path).
14. Rendered-screen review: library (filled, empty root, empty folder, search, Create menu open, More menu open), new task from each preset, Issued and Needs checking headings; tutor; Russian; 1280, 800 and 360 px; light and dark; `ui-design-review:ui-review` locally; findings resolved in the readiness report.

## Files

- `frontend/src/features/library/LibraryPage.tsx`, `LibraryTable.tsx`, `texts.ts`, `texts.ru.ts`, `texts.en.ts`
- `frontend/src/components/ui/ActionMenu.tsx`, `ActionMenu.test.tsx`
- `frontend/src/features/homework/IssueAssignment.tsx`, `NewTaskPage.tsx`, `texts.ts`, `texts.ru.ts`, `texts.en.ts`
- `frontend/src/lib/i18n/ru.ts`, `en.ts`
- `frontend/e2e/library.spec.ts`, `new-task.spec.ts` (its `openNewTask` helper opens through Create, which every new-task test uses), `empty-states.spec.ts`, `homework.spec.ts` (criterion 10), `builder.spec.ts` (`:1167` clicks "Новый шаблон"), and `review.spec.ts` / `desktop-layout.spec.ts` where they assert the renamed headings
- `knowledge/design/web/pages.md`, `navigation.md`, `states.md`, `tokens.md`; `knowledge/specs/homework.md`; `docs/threat-model.md` (T-9 and status line, pending owner review)
- `knowledge/plans/r7a-homework-library.md` (this plan)

## Order

1. `ActionMenu` `hint` and `trigger: 'primary'`, with their component tests.
2. The `simple` preset in `NewTaskPage.tsx` through `useFormPreset`.
3. Library header Create menu, Blank template in More, empty states, tree root, row restyle, texts.
4. Headings (Q3).
5. Specifications, threat model and e2e updates.
6. Rendered-screen review on the local stack in a slot the coordinator gives; fixes.
7. Commit, push in a coordinator window, `change` run; standard and security readiness reviewers.

## Risks

- **E2E churn:** every new-task test goes through `openNewTask`, so one helper change carries them; about 13 other locators change across `library.spec.ts`, `new-task.spec.ts`, `empty-states.spec.ts` and `builder.spec.ts`; names that contain other names ("Задание с вопросами", "Простое задание", "Выданные" as tab and heading) use `exact: true` or a role, a failure seen in R6b.
- **Menu item hints:** a two-line item must keep one accessible name; criterion 12 covers it.
- **Gate time:** about nine new e2e tests; arrangement helpers are shared, and the `change` run's e2e job time is compared with the CI check budget of ADR-0026, with a multiple-choice question to the owner if the projection exceeds it.
- **Phone:** the header changes at every width; "Создать" and the More button must fit at 360 px (rendered review); the phone design proper waits for PHONE.

## Checks

`frontend-checks`, `docs-checks`, `e2e` as a `change` dispatch; `backend-checks` and `backend-tests` deferred to the merge gate.

## Findings of the planning reviews and their resolution

| Review | Finding | Resolution |
|---|---|---|
| Standard M1 | `ActionMenu` does not focus its first item; the text trigger needs a visible name and a primary style | D3: the menu stays a disclosure; opt-in `hint` and `trigger: 'primary'`; criterion 12 |
| Standard M2 | Empty states would show two Create buttons; empty folder unspecified; criterion 6 named the wrong test | D5, criterion 8, opener key D4 |
| Standard M3 | Criteria 2, 3 and 10 had more than one Act | Split into criteria 2–5 and three tests in 12 |
| Standard m1 | Files incomplete | `builder.spec.ts`, `openNewTask`, `review.spec.ts`, `homework.spec.ts` listed |
| Standard m2, Security 3 | URL preset ignores `useFormPreset`; reload wording wrong | D2: in-memory preset, read once at mount; criterion 6 |
| Standard m3 | Blank template in Create departs from item 15 | Q2 now recommends More library actions |
| Standard m4 | Prefilled prompt makes the question complete at once | Q1 now recommends the empty prompt and states the trade-off |
| Standard m5, Security 1 | Spec amendments and the threat model missing | Table rows for `pages.md` search, phone and dialogs bullets, `states.md`, T-9 sentence |
| Standard m6 | Root label repetition and the tab count unaddressed | D7, D8 |
| Standard m7 | Criterion 8 unnamed; criterion 11 unit-tested glue | Criterion 10 names the test; the seeding unit test is dropped |
| Standard m8 | Umbrella acceptance mapping missing | Mapping paragraph; scope widening stated |
| Standard m9 | Texts gating and name collisions | D9; risks |
| Security 2 | Visibility not pinned to the API | Criterion 5 |
| Security 4 | First-item focus would change every menu | D3 |
| Security 5 | Blank template loses its double-create guard | D6, criterion 7 |
| Security 6 | Empty-folder entry uncovered | D5, criterion 8 |
| Security 7 | Destructive actions do not move | Trigger bullet corrected; criterion 11 keeps the delete tests |

## Scoped re-review of revision 2 and its resolution

| Finding | Resolution |
|---|---|
| Criterion 10 named a 360 px sweep, not a tabs test; English only changes `page.issued` | Criterion 10 names two new Russian tests in `homework.spec.ts`; Q3 A states the English change |
| `pages.md` folder tree, New task contract and empty-state bullets, and `tokens.md`'s empty-state rule, not listed | Components table rows; D5 amends the `tokens.md` rule; D10 accepts the queue's two headings |
| D7 did not say which uses of the root label change | D7: new key `library.allFolders` for the tree and drop-down only; criterion 9 |
| Criterion 12 did not pin the item's accessible name | Criterion 12 asserts the label alone as the name (`aria-labelledby`) |
| Criterion 7's pending test asserted an item that cannot be seen | D6 and criterion 7 assert the busy, unavailable More trigger; `route.continue()` with no arguments |
| D9 misstated today's gating | D9 corrected; `useReturnFocus` gets `shown = homeworkTexts.ready` |
