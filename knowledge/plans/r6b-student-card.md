# Task plan: R6b, the student card (`feat/redesign-student-card`)

Status: revision 4, approved by the owner on 2026-11-28 (see Owner's answers); implemented in the change `feat/redesign-student-card` (row R6b of the interface rework plan). Added to the repository on 2026-12-04 from the coordinating agent's records, as the supplementary slice review of the visual redesign asked (`knowledge/reviews/slice-10-ui-redesign-slice-review.md`, finding 8); the text is the approved revision, with only references to records outside the repository reworded. Labels such as "standard M1", "security MAJOR-1" or "Security 5" name the findings of this plan's planning reviews, which each section or table row describes; the review texts are not in the repository. Statements that this change adds to `docs/` stay pending owner review.

Revision 4, 2026-11-28, agent-written.

- Read-only at `main` `a76ee13`, with R6a-api `8390b29` and R6a-ui `c068de3` queued.
- Revision 1 had a standard and a security-profile planning review. Both said "approve after fixes": the standard reviewer raised 6 majors, the security reviewer 8 minors.
- Revision 2 resolves every finding (table at the end).
- Revision 3 resolves the scoped re-review of revision 2: 4 majors and 6 minors, in the same table.
- Revision 4 resolves the last scoped review of revision 3: 1 major and 4 minors ("Revision 4 findings").
- Whether another reviewer runs after that major is the owner's decision (Q7).
- It needs the owner's approval.
- No code is written before approval.

## Sources

- **Umbrella plan** `knowledge/plans/redesign.md` (revision 3):
  - section 3 items 1, 6, 14 and 16;
  - section 7 R6a/R6b acceptance;
  - section 7 budgets.
- **`knowledge/plans/ui-rework.md`:**
  - section 7 rules;
  - row R6b (depends on R6a-ui since revision 20);
  - the «Новые заявки · n» restyle deferred from R6a (coordinator, 2026-11-28).
- **Reference study** `knowledge/research/ui-reference-students-2026-11-27.md`, checked 2026-11-27.
  - It covers the card header and menu, the summary tiles, the notes placement, the phone header and the requests block, so no new study is needed.
  - Departure recorded: the study says the tiles "reuse the existing next_lessons and issue reads". R6b instead adds server-scoped counts, because umbrella item 14 forbids counts taken from one loaded page.
- **Benchmark audit**, items 3, 7 and 12.
  - Audit item 7's back-link position is out of scope and deferred to PHONE.
- **Code:**
  - frontend: `StudentCardPage.tsx`, the existing `CardSummary` (back link and avatar line), `JoinRequests.tsx` and `JoinRequestList`, `HomeJoinRequestList` (Today), `components/ui/ActionMenu.tsx`, `useReturnFocus`, `app/liveRefetch.ts` and `keepLessons`;
  - backend: the card route (`tutoring.Card` and `schedule.CardNextLessons` in separate read transactions), `GET /join-requests/count`;
  - R6a-api: `ListCardsCurrentLesson` and `CountOpenAssignments`.

## Problem

The approved mockup and the audit ask for five things:

1. **Summary tiles:** the next or live lesson, open work, groups.
2. **One action per intent:** the email shown once, one lesson action, secondary actions in a menu.
3. **The live lesson:** a live lesson reads as current, not as "No lessons scheduled" (audit item 3).
4. **The phone header:** one row of actions (audit item 7).
5. **The requests block:** the deferred «Новые заявки · n» head on the Students page.

## Desired outcome

### 1. Header and email

- **Desktop:**
  - the heading;
  - "Schedule a lesson" as the one primary action where it is offered today;
  - "Messages" and "Issue assignment" as secondary buttons;
  - "Card actions", unchanged.
- **The line under the heading:**
  - the avatar, from `account.avatar_id` only when `account` is non-null, otherwise grapheme-safe initials of `display_name`;
  - one email: `card.email ?? account.email`, as today; with a null `account`, only the card's own email;
  - the state badge;
  - the group dots.
- **Account details block:** it no longer repeats that email. It shows the account's email only when it differs from the line's email, labelled "Account email" (audit item 12).
- **Below 768 px** (Q4): the primary action stays visible.
  - "Card actions" holds, in order, "Messages", "Issue assignment", "Name and email…", the separator, then the dangerous item. The dangerous item stays last, in `danger`, with its confirm dialog opening on Cancel.
  - **No shared component change.** `ActionMenu` is a disclosure of plain buttons with no `menu` or `menuitem` roles, and it stays so.
    - "Issue assignment" becomes an ordinary item whose `onChoose` calls `open(issueAssignmentAddress(), 'card-issue-menu', preset)`. It passes the same one-to-one preset as the header button, as `LibraryTable`'s row menu does for "Issue".
    - The phone item set comes from `useMediaQuery(phoneLayoutQuery)`.
    - `useReturnFocus('card-issue-menu', menuButton)` is called in `CardActions` at every width, so a return after crossing 768 px still focuses "Card actions".
    - When the window narrows past 768 px with focus on the header's "Messages" or "Issue assignment", the control unmounts and focus moves to the "Card actions" button.
    - "Messages" becomes an ordinary item whose `onChoose` navigates to the chat.
    - The items keep today's conditions: "Messages" only with `channel_id`, "Issue assignment" only when the card can be issued to.
  - **Focus on return:** coming back from the Issuing page without saving moves focus to the "Card actions" button, through `useReturnFocus(card-issue-menu, menuButton)`. A saved issue still lands on "Assignment issued.".
  - **Messages is an ordinary route,** so browser Back to the card focuses the page heading, as `navigation.md` defines for every route change. The phone conversation's own "Back to the list" goes to the chat list, not to the card.
  - The back link's position stays as it is until PHONE.

### 2. Summary tiles (`CardTiles`)

- **Which cards get tiles:**
  - shown for `active`, `provisional` and `ended` cards;
  - for `reclaim_pending` per Q6;
  - never for `invited`.
  - These states come from `card.state`. A card whose student account was deleted shows initials and the card's own email.
- **Lesson tile:**
  - `current_lesson` is not filtered by the card's state. A one-to-one lesson under way when the relationship ended keeps its status and its relationship, so an ended card shows it until the status job ends it.
  - A group lesson under way at the ending does not show: ending removes the student from the groups, and group lessons are reached through `group_members`.
  - a `live` `current_lesson` shows «Идёт сейчас» / "Live now", its time and «Открыть урок» / "Open lesson" (Q3), a link built only from the lesson id that never joins;
  - a `scheduled` lesson under way shows its time only;
  - otherwise the first of `next_lessons`;
  - otherwise «Уроков нет» / "No lessons scheduled".
- **Open work tile:**
  - «Открытых: {n}, нужно проверить: {m}» / "Open: {n}, needs checking: {m}", with plural forms, following the `states.md` wording «Нужно проверить» / "Needs checking";
  - with nothing open: «Открытых заданий нет» / "No open assignments".
  - Submitted work stays checkable on an ended card, so the counts can be above zero there.
- **Groups tile:** the group names with token-palette colours, or «Групп нет» / "No groups".
- **Untrusted text:** names and titles render as React text with `dir="auto"`. Colours come only from token classes, never from inline styles. The tiles never read `notes`.
- **Headings:** each tile is a section with an `h2`, keeping heading order. The only focusable element in the tiles is «Открыть урок».

### 3. Tabs, Overview and notes

- **Tabs:** Overview, Lessons and Homework stay, as address links.
  - The Overview tab stays because it holds the next three lessons and the open assignments. The mockup drops it; R6b keeps it.
  - Its empty "No lessons scheduled" state loses its "New lesson" button, because the header holds "Schedule a lesson" (audit item 12).
  - `useFocusHeadingWhenFilled` is kept.
- **Notes** (Q2): the side column stays, with the existing autosave, status and failure rules.
- **Files:** none, deferred.

### 4. Requests block on the Students page (Q5)

- **Heading prop:** `JoinRequestList` gains an optional heading prop. Only `JoinRequests`, on the Students page, passes it. Today's `HomeJoinRequestList` keeps «Заявки на занятия» / "Join requests".
- **The heading on Students:** «Новые заявки · {n}» / "New requests · {n}".
  - `{n}` comes from `GET /join-requests/count`, under the `joinRequestsKey` family, so decisions and live frames refetch it.
  - At the cap the count reads "100+".
  - The count query runs only when `me.state === 'active'`, mirroring `useReceivedJoinRequests`; for a non-active tutor the block is hidden anyway.
  - A count of 0 shows no number.
  - After the last decision, while the block stays until the page is left, the heading reads «Новые заявки».
  - The heading keeps its role as the focus target after the last row goes, and the region keeps its name from it.
- **Locator updates:** every spec that locates the Students page's region by its old name moves to a name regex covering both. These are `join-requests`, `live-updates`, `session`, `realtime`, `account-edge-cases` and `joinRequestsGate`. Today's specs are unchanged.

### 5. Live data

- **Refetch on work frames:** `liveRefetch` adds `studentCardsKey` to the `issue` and `submission` frames, so the open-work tile agrees with the Overview list.
- **Writes:** `keepLessons` keeps `current_lesson`, `open_assignments` and `awaiting_review` from the previous read when a write answers a card without them, so an edit during a live lesson keeps the lesson tile.

## API (pending owner review)

`GET /students/{id}` gains three fields:

- **`current_lesson`:** read in `schedule.CardNextLessons`'s read transaction with R6a-api's `ListCardsCurrentLesson` for the one id. It is absent when there is none.
- **`open_assignments` and `awaiting_review`:** read inside `tutoring.Card`'s existing read transaction through `repos.Homework.OpenAssignments` for the one id, as the students list reads open assignments. No new service and no third read transaction.
  - `CountOpenAssignments` gains a second column: `count(*) FILTER (WHERE submissions.status = 'submitted' AND issues.has_manual_questions) AS awaiting_review`. This matches every other "needs checking" query: the progress, the review queue and the issue lists.
  - Both counts therefore share one WHERE clause: `submissions.tutor_id` and `issues.tutor_id` are the tutor, the issue is `active` with `erase_pending_since IS NULL`, and the status is open.
  - The students list ignores the new column.

The route stays tutor-only. Nothing is shown to students.

## Observability

- No new events.
- A failure still logs `students.get.failed` with its kind.
- Counts, titles and names are never logged.

## Tier and trigger

- **Tier:** standard.
- **Security trigger:** met. It touches:
  - T-5/T-6: the new scoped counts and the current lesson;
  - T-14: untrusted text in new markup;
  - T-34/T-44: avatars and emails with a null account;
  - T-41: the `ui-rework.md` revision, which also updates the R6b row's trigger cell to T-5, T-6, T-14, T-34/T-44 and T-41, matching the R6a rows.
- **Readiness reviews:** a standard and a security-profile reviewer, both mandatory.
- **Threat model:** T-5 adds the card's counts and current lesson next to R6a's line.
- **Split** (Q1): A, one change.
- **`ui-rework.md` revision:** R6b's own commit adds revision 21 (or the next number at merge):
  - the R6b row's content cell names the requests-block restyle;
  - "Added by" reads "revision 8, dependency changed by revision 20, content by revision 21";
  - a status line;
  - a changelog line with the owner's approval date;
  - all added before the supplementary slice review starts.

## Acceptance criteria and named tests

Each test has one Act and uses real flows.

**Backend integration tests:**

1. "the card's current_lesson is the live lesson while it is live", using the fake provider join.
2. "the card's current_lesson never shows the other tutor's live lesson with a shared student".
3. "the card's open_assignments and awaiting_review count only the tutor's own issues for a shared student".
4. "a submitted submission counts as open and as needing checking".
5. "withdrawn and erase-pending issues count in neither number".
6. "an ended card keeps its submitted work in both counts".
6a. "an ended card shows a one-to-one lesson under way at its ending as current_lesson". The ending is in Arrange; the card read is the Act.
6b. "automatically checked work counts in neither number". The `has_manual_questions` predicate is a defensive alignment with the review queue: a submission without manual questions is `checked` at submit, so no real flow can prove the predicate on its own.
7. "a reclaim-pending card's counts include only the tutor's own work".

**Vitest** (`StudentCardView.test.tsx`; `fakeTransport` and `transportContract.ts` gain the three fields):

- **8.** "an active card shows the three tiles".
- **9.** "an invited card shows no tiles".
- **10.** "an ended card whose student account is deleted shows initials and only the card's own email".
- **11.** "the email appears once on an active card".
- **12.** "below 768 px, Messages and Issue assignment are menu items above the separator, and the dangerous item is last". The width is set through `MediaQueriesContext` with `fixedMediaQueries`, which is injection, not a mock.
- **13.** "the live tile's Open lesson is a link to /lessons/{id}".
- **14.** "a details edit during a live lesson keeps the lesson tile" (`keepLessons`).
- **15.** "a submission frame refetches the card's counts".

**e2e** (real stack):

- **16.** "the card's lesson tile reads Live now with its time during a live lesson".
- **17.** "Open lesson on the card goes to the lesson page without a join request", observed with `page.on('request')`.
- **18.** "the open work tile counts open work and work needing checking".
- **19.** "at 360 px, coming back from Issue assignment without saving focuses Card actions" (`toBeFocused`).
19a. "at 360 px, Messages from Card actions opens the chat". The Act is choosing the item; the assertion is the chat heading.
19b. "browser Back from a chat opened from Card actions focuses the card heading" (`toBeFocused`). Arrange opens the chat through the menu and waits for its heading; the Act is `page.goBack()`.
- **20.** "the Students page's requests block reads New requests with its count".
- **21.** **Suites that stay green**, found by grep at implementation, with locators updated only by name regex:
  - students, join-requests, card-retention, ending, reclaim, invitations, live-updates, session, realtime, account-edge-cases, today;
  - desktop-layout (the card at 1440 and 360) and accessibility;
  - explicitly `student card › notes typed and reloaded before the save keep nothing in storage or the address`.

**Accessibility** (both themes):

- **22.** The tile headings are in order. The "Card actions" items are named buttons in the stated order. The existing accessibility checks pass.

**Change checks:** CI dispatches of these guide rows, by first column:

- "Anything";
- `backend/` Go code;
- the `backend/queries/` row (the count query);
- the generated OpenAPI document or client;
- `frontend/` source;
- `frontend/e2e/`.

**Rendered-screen review** (`ui-design-review:ui-review`, Russian, synthetic data):

- tutor, light and dark;
- widths 1440, 1280, 1024, 800 and 360 px, and 640 px as the 200 % text equivalent of 1280;
- cards: active, live lesson, provisional, reclaim-pending, invited, invited with the email erased, ended with an open link, ended with the student deleted;
- loading and error states;
- the requests block with requests, and after the last decision.

## Specifications to amend (pending owner review)

- `pages.md`:
  - Student card: the header, email, tiles, Overview, phone header and focus, plus the provisional card's line "the account's name and email", amended to the new email rule;
  - Students: the requests head.
- `states.md`: the tile texts.
- `api.md`: `GET /students/{id}`.
- `schedule.md`: the current lesson on the card.
- `docs/threat-model.md`: T-5.
- `ui-rework.md`: revision 21.

## Files

- **Frontend:**
  - `frontend/src/features/students/StudentCardPage.tsx`, plus a new `CardTiles.tsx`;
  - `JoinRequests.tsx` and the `JoinRequestList` heading prop;
  - `app/liveRefetch.ts`;
  - card and join-request texts;
  - `lib/api/fakeTransport.ts`, `transportContract.ts` and the regenerated `schema.ts`.
- **Backend:**
  - the card route;
  - `services/schedule/tutoring_pages.go` (`CardNextLessons`);
  - `repositories` homework `OpenAssignments`, which gains the second count;
  - `queries/issues.sql`, regenerated with sqlc.
- **Tests:** the files named above.
- **Specifications:** listed above.

## Cost and budgets

- **Entry chunk:** the card stays a lazy route, and its texts stay in the card's lazy section.
  - The new requests-block strings go into the global, eager `joinRequests` texts in `lib/i18n/{ru,en}.ts`, about 60 bytes.
  - The latest recorded entry is 181.6 KB of 184.0 KB. That figure is the `fix/ui-review-frontend` measurement in the known-limitations file, taken before R6a.
  - R6a-ui's CI bundle job replaces it once it runs. 60 bytes fit the remaining 2.4 KB.
  - Without headroom the strings are trimmed or moved. A budget raise would need a separate owner decision.
- **e2e:** +7 tests, each in three projects, about 35–45 s of worker time.
  - Over the 12 CI `e2e` shards that is about +3–4 s of wall time per shard.
  - The latest recorded full local gate took 738.3 s (`f1d6df5`), so a local fallback gate would move to about 775 s. Any local gate of 600 s or more goes to the owner.
  - The CI gate projection is the latest shard time plus about 3 s, compared against 600 s.
- **Vitest:** +8 cases.

## Risks

- **Card dialogs and live-change focus rules must not move.** The existing card suites pin them.
- **The requests-block heading is a focus target.** Its text change is limited to the Students page by the prop.
- **`keepLessons` and the frame changes** are pinned by Vitest tests 14 and 15.

## Questions for the owner

- **Q1, split:**
  - **A (recommended):** one change.
  - **B:** API and UI as two changes.
- **Q2, notes:**
  - **A (recommended):** keep the side column.
  - **B:** a Notes tab, as drawn.
- **Q3, the live tile:**
  - **A (recommended):** «Идёт сейчас» with «Открыть урок», which only navigates, as in R6a.
  - **B:** a Join control under the existing gates, as drawn.
- **Q4, the phone header:**
  - **A (recommended):** the primary action stays visible; Messages and Issue assignment move into "Card actions", and focus returns to "Card actions".
  - **B:** leave it as is until PHONE.
- **Q5, the requests block:**
  - **A (recommended):** «Новые заявки · n» on the Students page only, through a heading prop; Today keeps «Заявки на занятия».
  - **B:** the same heading on Today too.
- **Q6, tiles on a reclaim-pending card:**
  - **A (recommended):** show them, with the tutor's own work and lessons only (no account data), consistent with the list.
  - **B:** hide them until the owner of the email chooses.
- **Q7, another planning reviewer** after the last review's major finding (test 19a had two Acts, now split):
  - **A (recommended):** no further planning reviewer. The fix splits one test, and both readiness reviewers will review the implementation.
  - **B:** one more scoped reviewer before approval.

## Review findings and their resolution

| Finding | Severity | Resolution |
|---|---|---|
| Standard M1: no non-embedded heading; no count source; locators | major | Heading prop passed only by `JoinRequests`; `/join-requests/count` under `joinRequestsKey`; cap, 403 and post-decision texts; locator list (§4); Q5 reworded |
| Standard M2: phone menu infeasible; Issue focus contract | major | `ActionMenu` link and navigating items; return focus to "Card actions"; test 19; item order (§1) |
| Standard M3: tiles stale on work frames; `keepLessons` drops fields | major | `studentCardsKey` on issue/submission frames; `keepLessons` keeps the new fields; tests 14 and 15 (§5) |
| Standard M4: per-state rules | major | Tiles from `card.state`; ended counts; Q6 for reclaim-pending; tests 6, 7, 9, 10 |
| Standard M5: budgets | major | Cost section gives entry and e2e figures and the comparison rule |
| Standard M6: read path, service, observability | major | `current_lesson` in `CardNextLessons`'s transaction; `CardWorkCounts` homework method; observability section |
| Standard minors 1–11 | minor | Split tests; vocabulary from `states.md`; Overview kept; study departure noted; email rule; audit item 7 deferred; review states and skill; `CardTiles` name; revision 21 rules; rows by first column; Q5 reworded and Q6 added |
| Security 1: card-route test for the other tutor's lesson | minor | Test 2 |
| Security 2: `awaiting_review` drift | minor | Second column on `CountOpenAssignments` |
| Security 3: null-account email and states | minor | Email rule in §1; test 10; rendered-review states |
| Security 4: private notes test | minor | Named in criterion 21; the tiles never read `notes` |
| Security 5: phone focus moves | minor | §1 return focus; tests 12 and 19 |
| Security 6: untrusted text and colours | minor | §2: `dir="auto"`, token classes, link from the id only |
| Security 7: request count source | minor | `/join-requests/count`, its cap and 403 (§4) |
| Security 8: observability | minor | Observability section |

## Revision 3 findings

| Finding | Severity | Resolution |
|---|---|---|
| Re-review 1: `ActionMenu` has no `menuitem` role; a link item is wrong | major | No shared component change; ordinary items through `onChoose` (§1); criterion 22 reworded |
| Re-review 2: no mechanism for returning from Messages | major | A return from Messages focuses the page heading per `navigation.md`; test 19a |
| Re-review 3: an ended card can have a `current_lesson` | major | Rule stated in §2; tests 6 and 6a |
| Re-review 4: budgets incomplete | major | Entry source and the eager text bytes; gate projection given now (Cost) |
| Re-review 5: `cardInScope` misnamed | minor | Counts read inside `tutoring.Card`'s transaction |
| Re-review 6: `awaiting_review` predicate | minor | Adds `issues.has_manual_questions`; test 6b |
| Re-review 7: phone opener | minor | `card-issue-menu` opener; item conditions kept |
| Re-review 8: count for an unconfirmed tutor | minor | Query only for active tutors; 0 shows no number |
| Re-review 9: provisional email line | minor | Listed in the `pages.md` amendments |
| Re-review 10: trigger cell | minor | Revision 21 updates it |

## Owner's answers (2026-11-28, revision 4 approved)

The owner chose the recommended option on every question:

- **Q1 A:** one change.
- **Q2 A:** the notes stay in the side column.
- **Q3 A:** «Открыть урок» only navigates to the lesson.
- **Q4 A:** on phones, Messages and Issue assignment move into "Card actions".
- **Q5 A:** «Новые заявки · n» on Students only.
- **Q6 A:** reclaim-pending cards show their tiles.
- **Q7 A:** no further planning reviewer.

The change is implemented stacked on R6a-ui `c068de3` and is rebuilt on `main` after R6a merges.

## Revision 4 findings

| Finding | Severity | Resolution |
|---|---|---|
| Last review 1: test 19a had two Acts | major | Split into 19a and 19b; browser Back named; e2e +7 and the cost updated |
| Last review 2: test 6b cannot fail | minor | Renamed; the predicate stated as a defensive alignment |
| Last review 3: ended cards and group lessons | minor | §2 says one-to-one; group lessons do not show; 6a built on a one-to-one lesson |
| Last review 4: phone issue item preset and width gating | minor | §1 gives the preset, the media query hook and the return-focus placement; test 12 uses injected media queries |
| Last review 5: focus when crossing 768 px | minor | §1 sends focus to "Card actions" |

## Order

1. Owner approval of this plan and Q1–Q7.
2. Implementation on `main` after R6a-ui merges.
3. CI.
4. Readiness reviews.
5. Rendered review in a slot.
6. Merge.
