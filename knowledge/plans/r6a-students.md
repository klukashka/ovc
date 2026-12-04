# Task plan: R6a, the Students list (`feat/redesign-students-api`, then `feat/redesign-students-ui`)

Status: revision 4, approved by the owner on 2026-11-28 (see Owner's answers); implemented in the changes `feat/redesign-students-api` and `feat/redesign-students-ui` (rows R6a-api and R6a-ui of the interface rework plan). Added to the repository on 2026-12-04 from the coordinating agent's records, as the supplementary slice review of the visual redesign asked (`knowledge/reviews/slice-10-ui-redesign-slice-review.md`, finding 8); the text is the approved revision, with only references to records outside the repository reworded. Labels such as "standard M1", "security MAJOR-1" or "Security 5" name the findings of this plan's planning reviews, which each section or table row describes; the review texts are not in the repository. Statements that these changes add to `docs/` stay pending owner review.

Revision 4, 2026-11-27, agent-written, read-only at `main` `a76ee13`.

- Revision 1 got a standard and a security-profile planning review. Both returned "approve after fixes".
- Revision 2 resolves every finding. The table at the end maps each finding to its fix.
- Revision 3 resolves the scoped re-review of revision 2 (two major, seven minor), in the same table.
- Revision 4 resolves the final scoped review of revision 3:
  - one major: "under way" now follows `schedule.md` and the end grace;
  - seven minor: the parity-test scope and Arrange, the change-check rows, the staleness causes, raw-query validation, stale wording, the e2e count.
  - Under AGENTS.md, whether a further reviewer runs is the owner's decision.
- It needs the owner's approval. No code is written before approval.

## Sources

- **Umbrella plan** `knowledge/plans/redesign.md` (revision 3):
  - section 3: item 1 (mockups accepted as drawn, with specifications and explicit decisions taking precedence), item 6 (no underlined actions), item 8 (pending requests counted on Students, built by N2), item 14 (initials and existing avatar fields only; scoped summaries and filters with explicit paginated contracts) and item 16 (one primary action);
  - section 7: R6a;
  - sections 8–9.
- **`knowledge/plans/ui-rework.md`:** section 7 rules, row R6a.
- **Reference study** `knowledge/research/ui-reference-students-2026-11-27.md`, checked 2026-11-27. It compares TutorBird/My Music Staff, Teachworks, Weekify and Google Classroom, and covers the mockup `students.html`.
- **Benchmark audit** `knowledge/research/ui-benchmark-audit-2026-11-27.md`, items 2, 3 and 11.
- **Contracts:**
  - `api.md`: `GET /students`, channels and unread counts;
  - `schedule.md`: Lessons on the tutoring pages;
  - `realtime-and-video.md`: the one active-member predicate;
  - `accounts.md`: relationship states, reclaim, removal, purge;
  - `observability.md`: safe fields;
  - `pages.md`: Students, and its Phone bullets;
  - `states.md`;
  - `docs/threat-model.md`: T-5, T-6, T-14, T-18, T-20, T-34, T-44.
- **Code:**
  - backend `tutoring_routes.go` (`listCards`), `services/tutoring/cards.go` (`CardsIn`, shared with the data export), the queries `ListTutorRelationships`, `CountOpenAssignments`, `ListCardsNextLesson`, the view `active_channel_members`;
  - frontend `features/students/StudentsPage.tsx`, `JoinRequests.tsx`, `StateBadge.tsx`, `GroupDots.tsx`, `listTexts.*`;
  - the other `GET /students` callers, `schedule/AudiencePicker.tsx` and `groups/api.ts` (MemberPicker);
  - `schedule/LessonList.tsx` (`NextLessonLine`, shared with `GroupsPage`);
  - `library/LibraryPage.tsx` (`SearchField` with `replace: true`).

## Problem

**Today's list:**

- a six-column table (Name, Email, State, Groups, Next lesson, Open assignments) whose cells break words;
- search only on a button or Enter;
- Group as the only filter;
- no tab counts;
- a lesson under way reads as "No lesson scheduled", because a next lesson excludes it.

**The approved mockup:**

- avatar-led rows;
- a Next lesson cell reading "Live now 18:00–19:00" with Join;
- an open-work count;
- the last message time with an unread count;
- instant search, the chips Has open work and No lesson beside Group, and tab counts.

## Split into two changes

The `ui-rework.md` rules allow a split.

- **R6a-api** (`feat/redesign-students-api`): the contract, backend and backend tests.
  - Its commit carries the next `ui-rework.md` revision (the number after `main`'s latest at that time). That revision replaces row R6a with R6a-api and R6a-ui, each with its branch, trigger cell and "Added by", and makes R6b depend on R6a-ui. Its changelog line records the owner's approval date of this plan.
  - It amends `api.md`, `schedule.md`, `realtime-and-video.md` and `threat-model.md`.
- **R6a-ui** (`feat/redesign-students-ui`): the frontend, `pages.md`, `states.md` and the e2e tests. It depends on R6a-api.
- **Precondition for both:** the stage's supplementary slice review has not started when each merges. If it has, the change goes back to the owner.

## R6a-api: contract and backend

### Opt-in summary

`GET /students` gains `summary=1`. Only the Students page sends it.

**Without it,** the route answers exactly as today:

- the pickers (`AudiencePicker`, MemberPicker), which search on every debounced keystroke, and the data export's `CardsIn` pay no new cost;
- `next_lesson` keeps its meaning everywhere.

**With `summary=1`,** each item also carries:

- **`current_lesson`:** the card's lesson under way now, earliest by `(starts_at, id)`, else `null`. A lesson is under way when its status is `live`, or when it is `scheduled` with `starts_at <= now`. This is the existing definition of "under way" in `schedule.md`, and the status job bounds it by ending the lesson `LessonEndGrace` (30 minutes) after `ends_at`.
  - It uses the same candidate set as `next_lesson`: own one-to-one lessons by `tutor_id`, and group lessons through `group_members.tutor_id` for groups the card belongs to.
  - A shared student's lesson with another tutor never counts.
  - **Drift protection:** sqlc has no shared fragments, so each query states the candidate predicate itself. Parity tests 40 and 41 pin two things in the same arranged cases: `no_lesson` matches exactly the cards whose `current_lesson` and `next_lesson` are both `null`, and `open_work` matches exactly the cards with `open_assignments > 0`.
- **`chat`:** `{last_message_at, unread_count} | null`.
  - **Source:** `active_channel_members`, the one active-member predicate, with `user_id` the calling tutor and `channels.relationship_id = ANY(page card ids)`. `channels.relationship_id` is unique and tied to `tutor_id`, so another tutor's direct channel with a shared student can never match. This route is added to the predicate's list of access paths in `realtime-and-video.md`.
  - **`last_message_at`** is the time of the channel's newest message, deleted or erased messages included. It is `channels.last_activity_at` when `last_seq > 0`, else `null`; only a send moves that column. It is not a field of `GET /channels`, and the specification says so.
  - **`unread_count`** is `min(last_seq − last_read_seq, 99)`, as `GET /channels` computes it.
  - **No content:** no body, preview, sender, channel identifier or message identifier.
  - **Per state:**
    - invited: `null` (no channel);
    - provisional and active: shown;
    - ended: shown from the read-only channel, consistent with `channel_id`;
    - reclaim_pending: shown from the tutor's own member row, never the account's;
    - a discarded card is not listed;
    - the replacement invited card made by a removal or a purge has no channel and shows `null`, so an erase-pending predecessor never surfaces.
- **`counts`** in the response, on the first page only (no `cursor`): `{active, invited, ended}`.
  - **Query:** one grouped count of the tutor's non-discarded cards (`relationships_tutor_list_idx`), with the state mapping of `CardFilter.States` (`active` includes `provisional` and `reclaim_pending`).
  - **Ignores `q`, `group` and the chips,** so each number names its tab's whole set.

### New filters

`open_work=1` and `no_lesson=1`, combinable with `state`, `group`, `q` and each other.

- **Accepted values:** for `summary`, `open_work` and `no_lesson`, only an absent parameter or exactly `1`. An empty value, `0`, `true`, any other value or a repeated parameter answers `422 validation_failed` at `query.summary`, `query.open_work` or `query.no_lesson`. Huma's scalar binding cannot tell an empty value from an absent one and takes the first of repeated values, so a resolver on the route's input reads the raw query for these three names.
- **Scope:** `open_work` states the exact `CountOpenAssignments` condition, pinned by parity test 41:
  - `submissions.tutor_id` and `issues.tutor_id` are the caller;
  - the issue is `active` with `erase_pending_since IS NULL`;
  - the status is one of the four open statuses.
- **`no_lesson`** matches `active` and `provisional` cards with neither a current nor a next lesson, pinned by parity test 40. With `state=invited` or `state=ended` it answers an empty page, not an error.
- **Pagination:** unchanged keyset order. The filters are correlated `EXISTS` checks inside the keyset scan, which may read every card of the tutor. That is bounded by the tutor's own cards (NFR-3.1), and the plan says so instead of claiming an index.

### Cost

Without `summary=1`, nothing changes.

With it, the route adds at most three batched queries per page:

- current lesson;
- chat summary;
- counts, first page only.

No NFR-2.1 claim is made, because that NFR is defined on the reference deployment.

## R6a-ui: the page

### 1. Rows (Q2)

A semantic table with four columns:

- **Student:**
  - the avatar from `account.avatar_id` only when `account` is non-null (as `CardShowsAccount` decides), otherwise initials derived from `display_name` as text, grapheme-safe;
  - the display name as the card link;
  - one subtitle line with the state badge (none for plain `active`), the groups' names and colour dots, and, below 768 px, the email.
- **Next lesson:**
  - with a `live` `current_lesson`, "Идёт сейчас" and its time range, in the `live` tone with the dot, and per Q3;
  - with a `scheduled` lesson under way, its time range as today's lesson, without a status word;
  - otherwise the next lesson's date and time;
  - otherwise "No lesson scheduled" for `active` or `provisional`, blank for others.
- **Open work:** the existing number.
- **Messages** (Q6): the compact time of `last_message_at` and an unread badge when above 0, blank when `chat` or `last_message_at` is `null`.
- **Names:** cells use `whitespace-nowrap` and truncation with the full text in the accessible name (audit item 2). Every name renders as React text.

### 2. Search and filters

- **Instant search** (Q7): 300 ms after typing stops, on the injected scheduler. Enter applies at once. The Search button goes.
  - No request is sent for an unchanged or whitespace-only term.
  - Only the latest query's result renders.
  - Typing and Enter update the address with `replace`, reusing the `SearchField` pattern of `LibraryPage`, so history never fills with fragments of names or emails.
  - Clearing the term, or reducing it to whitespace, removes `q`.
  - Back therefore no longer restores an earlier typed search, and `pages.md` says so.
  - An address change never resets the field while the user is typing.
- **Group:** stays a select and now applies on change.
- **Chips** (Q4): "Has open work" (`open_work=1`) and "No lesson" (`no_lesson=1`).
  - They are pressed-state buttons in a group named "Filters".
  - Each toggle pushes one address entry, so Back undoes it.
- **Live status:** after a search, chip or group change only, never on first load or Show more, a polite status says "Shown: {n}" for the loaded rows, adding "more below" when `next_cursor` exists, or "Nobody matches the filters". It names no one.
- **Clearing:** "Clear search" and the empty state's "Clear filter" clear the term, the group and both chips, and move focus to the field.
- **Bad filter values:** a hand-edited value other than `1` gets the server's 422. The page then shows "This filter cannot be used." with "Show the list without filters", like the existing refusals for an unavailable group and a long search.

### 3. Tabs and requests

- **Tab labels** (Q5): «Действующие 4», «Приглашённые 1», «Архив 3», from `counts`.
- **Requests block:** keeps its behavior and notices, restyled as "New requests · {n}".

### 4. Refetch

The list keeps its existing live refetch on the frames it follows, and keeps `refetchOnWindowFocus: false`.

The list follows only `relationship` and `lesson` frames, so some values can go stale while the page stays open:

- the Messages cell, because the list does not follow `message.new`;
- Open work and the `open_work` chip, because it does not follow `issue` or `submission` frames;
- the current and next lesson and the `no_lesson` chip, because a lesson passing its start sends no frame.

The counts change only with relationships, which the list follows. Stale values refresh on the next refetch, filter change or visit. This staleness is accepted and recorded in `pages.md` with these causes.

No new subscription is added.

### 5. Phone

- The `pages.md` Phone bullet is amended:
  - tabs with counts on one row of 44 px targets fitting at 360 px;
  - the field at full width, then the Group select, then the chips;
  - no Search button;
  - the table keeps the Student and Next lesson columns, with Open work and Messages shown under the name.
- Everything else of the phone design stays deferred to PHONE.

### 6. Unchanged

- "Add student" in the header;
- the empty states, apart from the wording for chips;
- the unconfirmed-tutor prompt;
- every lifecycle state.

**Divergence recorded:** the Groups list keeps "next lesson" as scheduled-only (`NextLessonLine`), so audit item 3's "one vocabulary" is met on Students now and carried to R6b, the card, and to the group page.

## Tier and trigger

- **Tier:** standard for both changes.
- **Security trigger:** met for both.
  - T-5/T-6: new filters, counts and summaries on a scoped list.
  - T-34/T-44: card names and avatars.
  - T-14: untrusted names in new markup.
  - T-20: instant search cost.
  - Chat-derived data reaches a new route.
  - T-41: the `ui-rework.md` revision.
- **Readiness reviews:** each change gets a standard and a security-profile reviewer, both mandatory.
- **Threat model** (with R6a-api): T-5/T-6 gain a line that the students list's filters, counts, current lesson and chat summary are evaluated inside the tutor's own relationships, issues, lessons and active channel memberships.

## Acceptance criteria and named tests

Each test has one Act and uses real flows only.

**R6a-api, backend integration tests** (real API over HTTP, real PostgreSQL, the fake meeting provider for live), in `backend/internal/api/`:

1. "the students list counts each tab over the tutor's own cards only".
   - **Arrange:** two tutors sharing a student, plus cards in every state.
   - **Act:** `GET /students?summary=1&q=x`.
   - **Assert:** the tutor's own totals, unaffected by the other tutor or by `q`.
2. "counts are absent on a later page".
2a. "counts are absent without summary".
3. "open_work omits a shared student whose open work is only the other tutor's".
4. "open_work lists a card with open work in the tutor's own issue".
5. "no_lesson lists an active card without lessons".
6. "no_lesson omits a card whose lesson is live" (the tutor joined through the fake provider).
7. "the other tutor's live lesson with a shared student neither shows as current_lesson nor stops no_lesson".
7a. "the other tutor's next lesson with a shared student neither shows as next_lesson nor stops no_lesson".
8. "current_lesson is the live lesson while it is live".
8a. "a started lesson nobody joined is the current lesson and stops no_lesson".
8b. "a scheduled lesson past its end but inside the end grace is still the current lesson".
9. "after the live lesson ends, current_lesson is null and next_lesson is the next scheduled one".
10. "a group's live lesson is the current lesson of each member card".
11. "the chat summary of an active card carries the last message time and the tutor's unread count".
11a. "an active card whose channel has no message has a null last_message_at".
12. "messages in the other tutor's direct channel with a shared student do not change the summary".
13. "an invited card's chat summary is null".
14. "after a provisional link's removal the replacement invited card's summary is null".
15. "an ended card keeps its chat summary from the read-only channel".
16. "a reclaim_pending card shows only the tutor's own member row in its summary".
17. "the raw response with summary holds no body, preview, sender or channel identifier keys".
18. "summary, open_work and no_lesson accept only 1", with subtests for empty, `0`, `true` and repeated values of each, each answering `422` at its own location.
19. "no_lesson with state=ended answers an empty page".
20. "the filters page through 30 cards in pages of 10 without gaps or repeats". Its Act is one helper call that follows the cursor chain to the end.
21. "without summary the response equals today's shape", which pins the pickers and the export.

**R6a-ui, Vitest** (`StudentsPage.test.tsx`, fake transport, manual scheduler), one Act each:

- **22.** Typing a term sends one request 300 ms after the last key.
- **23.** Enter sends the request at once.
- **24.** A whitespace-only change sends no request.
- **25.** Typing replaces the address entry rather than pushing.
- **26.** A chip toggle sets `aria-pressed` and pushes `open_work=1`.
- **27.** Clear search clears the term, group and chips and focuses the field.
- **28.** The live status says "Shown: 2" after a chip change.
28a. The live status stays silent on first load.
- **29.** A name and a group name with markup render as text.

**R6a-ui, e2e** (`students.spec.ts`, real stack):

- **30.** "a live lesson's row reads Live now with its time".
- **31.** "Has open work lists only the card with open work".
- **32.** "a reload keeps the No lesson filter".
- **33.** "tab counts show each tab's total".
- **34.** "the Messages cell shows the last message time and the unread count".
- **35.** "Back after a chip toggle restores the list without it". This replaces today's Back-after-search test.
- **36.** "choosing a group applies it and keeps focus on the choice". This replaces the Search button tests near lines 1104, 1157 and 1175, each listed in the readiness report with its replacement.
- **37.** "a hand-edited open_work value shows the unusable-filter notice".
- **38.** **Every suite that touches the Students page stays green:** students, join-requests, empty-states, invitations, reclaim, card-retention, ending, live-updates, groups, accessibility, desktop-layout (1440 and 360) and the pilot suites. The implementation finds each one by grep. Their assertions are updated to the new cells, never loosened.

**Accessibility** (both themes):

- **39.** The chips are a named group of pressed-state buttons, Group is a labelled select, and the status is polite.

**R6a-api, parity tests** (backend integration):

For both parity tests:

- **Arrange** reads the unfiltered page and asserts nothing about it.
- **Act** is the filtered request.
- **Assert** compares the two sets.

- **40.** "among active and provisional cards, no_lesson matches exactly those whose current and next lesson are null". A `reclaim_pending` card and an `ended` card with no lesson are cases that `no_lesson` omits by design. The other cases:
  - cards with no lesson;
  - a live lesson;
  - a started lesson nobody joined;
  - a scheduled lesson past its end inside the grace;
  - a next lesson;
  - a past lesson;
  - a shared student's lessons with the other tutor.
- **41.** "open_work matches exactly the cards with open assignments above 0". The cases:
  - each open status;
  - a closed issue;
  - an issue marked for erasure;
  - the other tutor's issue for a shared student.

**Change checks:** CI `change` dispatches of the guide's rows for the touched paths.

- **For R6a-api,** the guide's rows by their first column:
  - the `backend/` Go row: `gofmt`, `go vet`, golangci-lint, the Go tests, and `api:check`, because routes and schemas change;
  - the `backend/migrations/`, `backend/queries/`, `backend/sqlc.yaml`, `internal/testdb` row, because queries change: `sqlc diff` and the whole `go test -race ./...`;
  - the generated OpenAPI document or client row, because `frontend/src/lib/api/schema.ts` is regenerated: `frontend-checks` and all `e2e` shards;
  - **affected specs,** listed separately because a shard holds no fixed spec: students, the group member picker (groups) and the schedule audience picker (schedule);
  - the "Anything" row: the documentation checks and Gitleaks.
- **For R6a-ui:** the `frontend/` source, `frontend/e2e/` and "Anything" rows, including `check:bundle`. No budget is raised.

**Rendered-screen review**, with `ui-design-review:ui-review` (R6a-ui):

- **42.** Coverage:
  - tutor, light and dark;
  - widths 1440, 1280, 1024, 800 and 360, plus 640 and 180 px for 200 % text;
  - states: requests, every lifecycle state, live lesson, empty tab, no matches with chips, long names with markup.

## Specifications to amend (pending owner review)

**R6a-api:**

- `api.md`: `GET /students`, with `summary`, `current_lesson`, `chat`, `counts`, the filters and their validation;
- `schedule.md`: the current lesson definition beside next lessons;
- `realtime-and-video.md`: the access-path list of the active-member predicate;
- `threat-model.md`: T-5/T-6;
- `ui-rework.md`: the revision splitting R6a.

**R6a-ui:**

- `pages.md`: Students, its Phone bullet, and the empty wording for chips;
- `states.md`: the live wording in the Next lesson cell.

## Observability

- No new events.
- Access records name only the route template.
- The proxy replaces query strings, so `q` is never logged.
- The new flags are booleans, safe as fields.

## Cost and budgets

- **Entry chunk:** Students is a lazy route. New strings go into `features/students/listTexts.*`, and the live wording into that section, not the shared `lessons.*` texts. CI's bundle job measures the entry. Without headroom the strings are trimmed or moved. Any raise of the budget would need a separate owner decision, recorded with its own reason.
- **e2e** (R6a-ui): +8 tests (30–37) and the two-theme accessibility test 39 in `accessibility.spec.ts`, each in three browser projects. The projection is compared with the duration of the latest CI `e2e` shard before implementation. R6a-api adds no e2e test.
- **Gate:** CI is the merge gate since `a76ee13`. Readiness uses CI `change` dispatches. NFR-6.2's 10 minutes still bounds the full local run and the fallback local gate.

## Risks

- **Scope leaks through shared students:** pinned by tests 1, 3, 7 and 12, by parity tests 40–41, and by the active-member predicate.
- **Counts that differ from the filtered rows:** by design, and stated in the specification.
- **Instant-search cost:** debounce, no unchanged requests, stale results ignored, the opt-in summary, and counts on the first page only.
- **Divergent "next lesson" vocabulary on the Groups list:** recorded above and carried forward.

## Questions for the owner

- **Q1, split:**
  - **A:** one change.
  - **B (recommended):** R6a-api, then R6a-ui, each reviewed and merged on its own.
- **Q2, row layout:**
  - **A (recommended):** a semantic table with four columns, restyled to the mockup.
  - **B:** card-like rows without table headers.
- **Q3, live lesson in the row.** The mockup draws Join.
  - **A (recommended):** "Идёт сейчас" with its time linking to the lesson page, with no Join button.
    - It keeps R6a read-only.
    - It avoids a join control inside a paginated list that refetches and can remount rows, which would close an in-flight join tab, as R4a had to handle.
    - Join is one click away on the lesson page.
    - This departs from the drawn mockup.
  - **B:** a Join button in the live row, using the existing join control and its gates. This makes the change larger, and needs the join lifecycle and focus rules for rows.
- **Q4, filters:**
  - **A (recommended):** Has open work and No lesson as server-side chips beside Group.
  - **B:** instant search only, with Group as today.
- **Q5, tab counts:**
  - **A (recommended):** all three tabs, on the first page.
  - **B:** Active only.
  - **C:** none.
- **Q6, Messages cell:**
  - **A (recommended):** the last message time and the tutor's unread count from the direct channel.
  - **B:** leave it out of R6a.
- **Q7, search:**
  - **A (recommended):** instant search after 300 ms, Enter at once, address replaced while typing, no Search button.
  - **B:** keep the Search button.

## Owner's answers (2026-11-28, approved revision 4)

- **Q1 B:** two changes, R6a-api then R6a-ui.
- **Q2 A:** a semantic table with four columns.
- **Q3, a variant of A:** a live row shows «Идёт сейчас» and its time, with a button «Открыть урок».
  - The button only navigates to the lesson page.
  - It is no join control and calls no join gates, so the reasoning about join tabs holds.
  - R6a-ui tests that it is a link-styled button whose activation lands on `/lessons/{id}`, with no join request.
- **Q4 A:** the chips «Есть открытые задания» (`open_work=1`) and «Нет урока» (`no_lesson=1`), server-side, beside Group and search.
- **Q5 A, Q6 A, Q7 A.**
- **Q8 A:** no further plan reviewer.
- **Extra requirement for R6a-ui:** the chevron of the «Все группы» select stays inside the field's border at every width and in both themes.
  - A layout e2e test compares the select's bounding box with its indicator's at 1440, 1024, 800 and 360 px, light and dark.
  - The rendered review checks it.

## Review findings and their resolution

| Finding | Severity | Resolution |
|---|---|---|
| Security 1: member predicate and channel key unnamed | major | Chat summary via `active_channel_members`, `user_id` the tutor, `relationship_id = ANY(cards)`; access-path list amended |
| Security 2 and standard 2: unreachable "leave" test, missing shared-student and per-state cases | major | Per-state summary defined; tests 7 and 11–17 use real flows only |
| Standard 1: multiple Acts | major | Every criterion split to one Act (tests 1–37) |
| Standard 3: no cross-tutor test for lessons; group live lesson; shared fragment | major | Tests 7 and 10; one SQL fragment for current, next and `no_lesson` |
| Standard 4: "{n} students" not computable | major | "Shown: {n}" of loaded rows plus "more below"; speaks only after a change |
| Standard 5: other callers and the export pay the cost; Groups vocabulary | major | Opt-in `summary=1`; test 21 pins today's shape; the Groups divergence recorded |
| Standard 6: address and Back rule | major | Typing replaces; chips push; Group on change; test 35 replaces the old Back test |
| Standard 7: phone section and replaced tests | major | Phone bullet amended; each replaced test named (36, 38) |
| Standard 8: budgets out of date, NFR claim | major | CI gate and dispatches; entry via the CI bundle job; NFR claim dropped |
| Standard 9: split must follow the row rules | major | R6a-api carries the revision; no hard-coded number; R6b depends on R6a-ui; specs mapped per change |
| Standard 10: Q3 against the mockup without a reason | major | Q3 states the reasons and the departure from the mockup |
| Security 3: filters drift from their numbers | minor | Shared SQL fragments for `open_work` and lessons |
| Security 4: parameter validation | minor | Only exactly `1`; test 18; empty page for invited or ended (test 19) |
| Security 5: names and avatars | minor | Avatar only from a non-null account; grapheme-safe initials; text rendering; test 29 |
| Security 6: instant-search cost | minor | No unchanged requests, stale results ignored, replace while typing, counts on the first page only |
| Security 7 and standard minor: last-activity definition | minor | Same definition as `GET /channels`; the same unread formula |
| Standard minors | minor | Unusable-filter notice (test 37); chip-aware empty wording; Group as a labelled select; refetch policy; limbo lesson; index wording |
| Re-review 1: a shared SQL fragment is impossible with sqlc | major | Each query states its own predicate; parity tests 40–41 pin `no_lesson` and `open_work` against the fields |
| Re-review 2: `last_activity_at` is neither the last message time nor a `GET /channels` field | major | Field renamed `last_message_at`, `null` without messages; test 11a |
| Re-review 3: change-check rows | minor | Rows listed by first column, including `api:check`, the generated client row and all e2e shards |
| Re-review 4: remaining multi-Act tests | minor | Tests 2/2a, 7/7a and 28/28a split; test 20's Act is one cursor-following helper |
| Re-review 5: search address and `summary` validation | minor | Enter replaces; whitespace removes `q`; Back no longer restores typed searches, stated in `pages.md`; `summary` validated in test 18 |
| Re-review 6: focus refetch | minor | Kept off; staleness accepted and recorded |
| Re-review 7: a started lesson nobody joined | minor | Counts as `current_lesson`; test 8a |
| Re-review 8: split changelog | minor | The revision's changelog line records the approval date |
| Re-review 9: budget wording | minor | Strings trimmed or moved; any raise needs a separate owner decision; NFR-6.2 for local runs; comparison with the shard duration |

## Order

1. Owner approval of the plan and Q1–Q7.
2. R6a-api: implement, CI checks, both readiness reviews, merge.
3. R6a-ui: implement, CI checks, both readiness reviews, rendered review in a slot, merge.
