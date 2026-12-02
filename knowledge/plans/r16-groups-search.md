# Task plan: R16, search on the Groups list and the group choices (`feat/redesign-groups-search`)

Status: approved by the owner on 2026-12-01 with every recommended answer; committed in its own change.

- **Plan row:** R16 of the [interface rework plan](ui-rework.md#7-changes-in-order), added by draft revision 23, depending on RM and RS-groups-search.
- **Reference study:** [ui-reference-groups-search-2026-12-01.md](../research/ui-reference-groups-search-2026-12-01.md) (row RS-groups-search). It merges through its own row before this change is gated, so the plan cites a study on `main`.
- **Line references** were written at `903593e3` and rechecked at `6a6cff76`, the `main` this change starts from. They still hold, except that the Needs checking queue is at `pages.md:418` and the entry budget of `check:bundle` is 185 KB since the advisory update of 2026-12-01.

## Problem

The owner's review of the local demo of 2026-11-30: the Groups page has no search, and search should be added wherever a list or choice of groups lacks it.

At `903593e3`:

- the Groups list has no search and no filter;
- the Students page's group filter and the Needs checking group filter are native `select` elements, with only the browser's type-ahead;
- the Needs checking choice lists archived groups without marking them, unlike the Students choice.

The audience picker and the Messages channel list already have search.

## Desired outcome

Under the recommended options below:

- A tutor with at least one group finds a group on the Groups page by typing part of its name. The table narrows on each keystroke, with no request.
- The number of groups found is announced politely, and a search with no match shows an empty state with «Сбросить поиск».
- The match rule is the audience picker's: case-insensitive, trimmed, a substring of the name.
- The Needs checking group choice marks archived groups «(в архиве)», as the Students choice does.
- No API, route, schema or authorization changes.

## Scope

**In:**

- a search field on `/groups` above the table;
- the shared name-matching rule, used by the Groups page and the audience picker;
- the «(в архиве)» label in the Needs checking group choice;
- texts, the page specification, tests and the rendered review.

**Out (unless the owner chooses otherwise below):**

- matching member names, a server `q` on `GET /groups`, or every member's name in `GroupSummary`;
- searchable comboboxes replacing the two native `select` elements;
- an Active and Archived split of the Groups list;
- keeping the Groups search in the address;
- the audience picker and the Messages channel list, which already have search.

## Facts checked at `903593e3`

### API

- `knowledge/specs/api.md:141`: `GET /groups` (tutor) returns every group of the tutor, archived ones included, not archived first, unpaginated. `GroupSummary` is `{id, name, colour, archived_at, member_count, members, next_lesson}`, with `members` holding only the first five members.
- `api.md:57`: `/groups` is one of the unpaginated list routes. A tutor has at most 200 groups, and a group at most 30 members (`knowledge/specs/accounts.md`, groups).
- The route has no `q` parameter.

### Frontend

- `frontend/src/features/groups/GroupsPage.tsx:126–171`: one `useQuery` on `groupsKey`; `:152` and `:159` are the page's two `Page` elements; `:158–160` puts "New group" in the header once a group exists.
- `GroupsPage.tsx:74–123`: `GroupList` renders loading, the confirmation prompt, the load failure, the empty state (`:97–105`) and a `DataTable` of every group in API order (`:106–122`), with columns Name, Members, Next lesson and State (`:106–111`).
- `GroupsPage.tsx:30–71`: archived rows show «В архиве» in the State column and, below 768 px, under the name.
- `frontend/src/features/schedule/AudiencePicker.tsx:54–60`: `matches` keeps groups that are not archived, with members where needed, whose `name.toLocaleLowerCase()` includes the lower-cased search; `:32` exports `searchDelayMilliseconds = 300`.
- `frontend/src/features/students/StudentsPage.tsx:131–177`: `GroupFilter`, a native `select` with «Все группы» first and archived groups as `studentList.archivedGroup` («{name} (в архиве)», `listTexts.ru.ts`), hidden while the tutor has no groups.
- `frontend/src/features/review/ReviewQueuePage.tsx:45–90`: `GroupChoice`, a native `select` with `homework.queue.allGroups` first and every group by plain name (`:80–84`); `:282,287` focus it on request.
- `frontend/src/features/groups/NewGroupDialog.tsx:135`: a group name is at most 60 characters.
- `frontend/src/app/clock.ts:84`: `useDebouncedValue` waits on the app's injected clock.
- `frontend/src/components/ui/LiveNotice.tsx:5`: the shared polite live region.
- `frontend/src/features/library/LibraryPage.tsx:363–380`: the existing "nothing found" empty state with «Сбросить поиск» (`library.clearSearch`), the pattern this plan follows.
- No searchable combobox component exists under `frontend/src/`; `git grep -l combobox -- frontend/src` finds only tests that query the native `select`'s role.

### Specifications and tests

- `knowledge/design/web/pages.md:282–290`: the Groups list and table, with no search.
- `pages.md:227`: the Students group filter, archived groups marked "(archived)".
- `pages.md:418`: the Needs checking queue's "Group" choice, every group of the tutor, "All groups" first, with no archived marking.
- `frontend/e2e/groups.spec.ts`: describes "Maria in Russian" (`:173`), "on a phone in Russian" (`:282`, the 360 px Groups test at `:290`), "in English" (`:316`), "in English, the student list" (`:1091`, the group filter at `:1094`).
- `frontend/e2e/review.spec.ts:127`: describe "the review queue".

### Mockup

The coordinator's static mockup (`backend/tmp/mockup/ovc-updates.html` in the main checkout, not a specification) draws one search field about 420 px wide under the heading, placeholder «Название группы или ученик». Matching students cannot work client-side, because `members` holds only the first five of up to 30 members, so this plan does not use that placeholder unless the owner chooses member search.

## Decisions

Under the recommended options:

1. **Field.**
   - A `role="search"` region named «Поиск групп» stands between the page header and the table, with one `type="search"` field.
   - It has a visible label «Название группы», `maxLength` 60, `autoComplete="off"`, and no placeholder.
   - It is 100 % wide below 768 px and at most 420 px from 768 px. It shows once the tutor has at least one group, as "New group" moves to the header, and never in the empty state, loading or failure.
2. **Matching.**
   - `groupNameMatches(name, search)` in `frontend/src/features/groups/search.ts` trims the search and matches a case-insensitive substring through `toLocaleLowerCase`.
   - `AudiencePicker.tsx:54–60` calls it for its name test, so both places keep one rule.
   - An empty or blank search shows every group. Archived groups are searched with the others and keep their State column.
3. **Timing.** The table filters on every keystroke, because the list is at most 200 rows in memory. The count announcement waits 300 ms after typing stops (`useDebouncedValue`, `searchDelayMilliseconds`), so a screen reader is not flooded.
4. **Count and empty result.**
   - While a search is active, `LiveNotice` announces the count found, `groups.found` under Texts («Найдена 1 группа», «Найдено 3 группы», «Найдено 0 групп»); with no search it announces nothing.
   - No match replaces the table with an empty state «Таких групп нет» and «Проверьте название или сбросьте поиск.», with the quiet button «Сбросить поиск».
5. **State.** The search lives in component state, not in the address. Back does not restore it, and a group name typed there, which may contain a person's name, never enters a URL or the history.
6. **Live updates.** A refetch of `groupsKey` re-applies the current search. A focused row that a refetch removes follows the existing shared rule, unchanged.
7. **Needs checking.** `GroupChoice` labels archived groups with a new `homework.queue.archivedGroup` («{name} (в архиве)»). Its order, value and focus stay as they are.
8. **Selects stay native** in Students and Needs checking (owner question 2).

## Texts (Russian binding, English translation)

| Key | Russian (binding) | English |
|---|---|---|
| `groups.searchGroups` (region name; `groups.search` is already the member picker's «Найти») | Поиск групп | Search groups |
| `groups.searchLabel` | Название группы | Group name |
| `groups.found` | {count, plural, one {Найдена # группа} few {Найдено # группы} many {Найдено # групп} other {Найдено # группы}} | {count, plural, one {# group found} other {# groups found}} |
| `groups.nothingFound` | Таких групп нет | No groups match |
| `groups.nothingFoundBody` | Проверьте название или сбросьте поиск. | Check the name or clear the search. |
| `groups.clearSearch` | Сбросить поиск | Clear search |
| `homework.queue.archivedGroup` | {name} (в архиве) | {name} (archived) |

The keys live in the lazy `groups` and `homework` text sections.

## Owner decisions

Decided by the owner on 2026-12-01 by a multiple-choice question: every question below answered with its recommended option (questions 1 to 4, A).

The questions as they were asked, each answered A:

1. **What the Groups search matches.**
   - **A (recommended):** group names only, filtered in the browser over the list `GET /groups` already returns; label «Название группы»; no API change.
   - B: group names and member names through a new server `q` on `GET /groups`, label «Название группы или ученик». This changes the API contract and relationship scope (T-5, T-6), needs backend integration tests and meets the security trigger.
   - C: A in this change, and B as a separate later row if member search is still wanted.
2. **The Students and Needs checking group choices.**
   - **A (recommended):** keep the native `select` elements, whose type-ahead already finds a group by its first letters, and only add the «(в архиве)» label in Needs checking.
   - B: replace both with a new searchable combobox (the ARIA combobox pattern over the same `GET /groups` data) in this change; a new shared component with keyboard, focus and phone tests.
   - C: as B, but the combobox only appears once the tutor has more than 15 groups, with the native `select` below that.
3. **Archived groups on the Groups list.**
   - **A (recommended):** unchanged: archived groups after active ones, marked in the State column, and the search covers both.
   - B: tabs «Действующие · n» and «Архив · n», as on Students, with the search inside the current tab.
   - C: archived groups under a heading «В архиве» below the active ones.
4. **Keeping the search in the address.**
   - **A (recommended):** no; the search is component state, so no typed name enters a URL, and Back does not restore it.
   - B: yes, as `?q=` replaced on typing, as on Students, so Back and a reload restore it.

## Contracts, documents and threat model

- **`knowledge/design/web/pages.md`:** the Groups section (`:282–290`) gets a "Search" bullet with decisions 1–6 and the phone layout; the Needs checking queue (`:418`) marks archived groups "(archived)"; each pending owner review.
- **`knowledge/design/web/states.md`:** the texts table above.
- **API (`api.md`), `accounts.md`, `docs/` and the threat model:** unchanged under option 1A. Under 1B, `api.md`'s `GET /groups` row, T-5 and T-6 change in the same change, and this plan is revised before work starts.

## Files and order of work

1. `frontend/src/features/groups/search.ts` and its Vitest file.
2. `AudiencePicker.tsx`: the name test calls `groupNameMatches`.
3. `GroupsPage.tsx`: the search region, filtering, count, empty result; `texts.ts`, `texts.ru.ts`, `texts.en.ts`.
4. `ReviewQueuePage.tsx` and the homework texts: the archived label.
5. `frontend/e2e/groups.spec.ts` and `frontend/e2e/review.spec.ts`.
6. `pages.md` and `states.md`.
7. Rendered-screen review, then the change run.

## Tests: named, Arrange–Act–Assert with one Act, no mocks

**Vitest, `frontend/src/features/groups/search.test.ts`** (one case table, the short-answer-normalisation kind of logic `AGENTS.md` allows):

- `a group name matches a search that differs only in case, including Cyrillic`;
- `a group name matches a search surrounded by spaces`;
- `a group name matches a search inside it`;
- `a blank search matches every group`;
- `a group name does not match a search it does not contain` (including «ё» against «е», which the rule does not fold).

**Playwright, `groups.spec.ts`, describe "in English"** (a seeded tutor with active and archived groups; one Act each):

1. `groups › typing part of a name shows only the matching groups and keeps focus in the search field`: assert the rows and `toBeFocused` on the field.
2. `groups › the search ignores case and finds an archived group with its Archived state`.
3. `groups › a search with no match shows No groups match with Clear search`.
4. `groups › Clear search empties the field, shows every group and moves focus to the field`: `toBeFocused`.
5. `groups › the number of groups found is announced in the live region once typing stops`.
6. `groups › searching sends no request`: Arrange records `/api/v1/groups` requests with `page.on('request')` (observation only); Act types; Assert the count is unchanged.
7. `groups › the search field is absent while the tutor has no groups`.

**Playwright, `groups.spec.ts`, describe "on a phone in Russian":**

- Test 8: `at 360 px the Groups search spans the width above the table, filters it, and nothing scrolls sideways`.

**Playwright, `review.spec.ts`, describe "the review queue":**

- Test 9: `the Group choice marks an archived group (archived)`.

**Unchanged and expected to pass:** `groups.spec.ts:290` (Groups on a phone), `:1094` (the Students group filter), the audience picker tests in `schedule.spec.ts` and `homework.spec.ts`, and the 360 px sweeps in `desktop-layout.spec.ts`.

**E2E cost:** 9 tests × 3 projects at 3–5 s, about +80 to +135 s serial, about +7 to +11 s per shard.

## Focus moves and their tests

- **Typing** keeps focus in the field while rows change (test 1, `toBeFocused`).
- **«Сбросить поиск»** moves focus to the search field (test 4, `toBeFocused`), because the button is removed with the empty state.
- **The empty result** replacing the table moves no focus, because focus is in the field while typing.
- **A refetch** that removes a focused row follows the existing shared rule; no new rule.

## Rendered-screen review

- **Setup:** the local stack through `tools/dev-env.sh` with synthetic accounts and groups only, in a coordinator slot with no gate running; Russian, and English for the texts' lengths; light and dark themes; `ui-design-review:ui-review` plus ovc-verify's manual checks; no remote service; screenshots in the session's scratch folder only.
- **Widths:** 2560, 1920, 1440, 1024 and 390 px, plus ovc-verify's 1280, 800 and 360 px.
- **Screens and states:** Groups with 3 groups, with about 40 groups including archived ones, a search with several matches, a search with one archived match, no match, the empty state without groups, loading and a load failure; Needs checking with its Group choice open, an archived group present.
- **Checks:** the field and its label align with the table's edge and the header's "New group"; the 44 px phone target; the empty state's button; the announcement text; no sideways scroll.

## Verification tier and security trigger

- **Tier:** standard; one fresh reviewer with the standard checklist.
- **Security trigger under option 1A: not met.**
  - The search filters, in the browser, the list `GET /groups` already returns within the tutor's own scope, and it sends no request, adds no route or parameter, and resolves no identifier.
  - It keeps the search out of the address and the logs. It renders group names as the table already does, as text with `dir="auto"`.
  - The archived label is a translated text around the same name.
  - No threat of `docs/threat-model.md` maps to it: T-5 and T-6 concern server resolution and membership, which do not change.
- **Under options 1B, 2B or 4B** the plan is revised: 1B meets the trigger (API, T-5, T-6); 4B puts typed text in the address, which the plan would then map to the threat model's URL controls. Each adds a security-profile reviewer.
- Rechecked on the final diff: any new request, URL parameter or member data makes it met.

## Row amendments

Draft revision 23 of the interface rework plan already gives row R16 this plan's assessment; the trigger cell reads "not met for a client-side name search (no request, route or scope change); met if a server search or member names in `GET /groups` are added (T-5, T-6)". Option 1B is covered by that cell's own "met if" clause; option 4B amends the cell to add the search text in the address (the threat model's URL controls).

Under options 2A and 3A the content cell should read "Name search on the Groups list, and archived groups marked in the Needs checking group choice". The cell is amended by this change's own commit, under the revision the owner approves with this plan.

## Change checks as a CI change run

One `change` dispatch, in the development guide's exact form, with the jobs `frontend-checks,docs-checks,backend-checks,backend-tests:1,backend-tests:2,backend-tests:3,e2e:1,e2e:2,e2e:3,e2e:4,e2e:5,e2e:6,e2e:7,e2e:8,e2e:9,e2e:10,e2e:11,e2e:12`. The jobs cover `frontend/` source and `frontend/e2e/` (with the test-control backend tests) and the Markdown under `knowledge/`. Nothing else runs on the laptop; the merge gate is the coordinator's CI `full` run.

## Acceptance criteria

1. The Vitest cases and Playwright tests 1–9 pass in all three projects.
2. Test 6 proves that typing sends no `/api/v1/groups` request.
3. Tests 1 and 4 assert focus with `toBeFocused`.
4. `git grep -n "toLocaleLowerCase" frontend/src/features/schedule/AudiencePicker.tsx` prints nothing, and it imports `groupNameMatches`.
5. `git grep -n "archivedGroup" frontend/src/features/review/ReviewQueuePage.tsx` prints one line.
6. `git diff main -- knowledge/specs/api.md backend/` prints nothing under option 1A.
7. Every text key of the table exists in `texts.ru.ts` and `texts.en.ts` of its section, and `states.md` lists them.
8. `frontend-checks` passes, with the entry at most 185.0 KB quoted with its parts.
9. The readiness report's rendered-screen review table covers every screen, state, width and theme listed above.

## Observability impact

None: no request, event or diagnostic is added, and the search term is never logged.

## Entry-bundle impact

None expected: the Groups page, the review queue, the audience picker and their texts are lazy chunks. `frontend-checks` measures the entry.

## Known-limitations rows

None planned. «ё» and «е» are not folded, as in the audience picker; if the rendered review or the reviewer flags it, a row of sub-slice `UI` records it, or the shared rule folds both in this change.

## Risks

- **Expectation of member search:** the owner saw the mockup's «Название группы или ученик». Option 1 decides it explicitly, and the label never promises a match the search cannot deliver.
- **Interaction with R14:** R14 makes Groups a fluid page; the field's 420 px maximum keeps it from stretching. Whichever merges second reviews Groups at 1920 and 2560 px.
- **Shared rule in the audience picker:** moving its name test into `groupNameMatches` adds trimming there; the audience picker's existing tests run unchanged and prove its behaviour.
- **Announcement timing:** the count waits on the app clock, so tests wait on the live region's text, never on time.
