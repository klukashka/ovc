# Task plan: R4a — restyle Today around the live lesson, a needs-attention block and Recent updates

Status: revision 4, approved by the owner on 2026-11-27 (see Owner decision); implemented in the change `feat/redesign-today` (row R4a of the interface rework plan). Added to the repository on 2026-12-04 from the coordinating agent's records, as the supplementary slice review of the visual redesign asked (`knowledge/reviews/slice-10-ui-redesign-slice-review.md`, finding 8); the text is the approved revision, with only references to records outside the repository reworded. Labels such as "standard M1", "security MAJOR-1" or "Security 5" name the findings of this plan's planning reviews, which each section or table row describes; the review texts are not in the repository. Statements that this change adds to `docs/` stay pending owner review.

Revision 1, 2026-11-27, was written read-only at `main` `92cff97`. It implements row R4a `feat/redesign-today` of `knowledge/plans/redesign.md` (umbrella plan, revision 3; section 7 "R4a / R4b") and the owner's decisions of 2026-11-27 in its section 3, items 8, 13, 14, 15 and 16. No code is written before the owner approves this plan, and implementation starts only after N2 has merged (see Dependency).

## Problem and outcome

**Problem.** Today is a grid of per-kind panels of equal weight: today's lessons, the checklist and Needs checking in the main column, join requests with the tutor code, Upcoming deadlines and Unread messages in a 300 px side column. A live lesson looks like any other row, and what needs the tutor is spread over four panels. The approved mockup `knowledge/design/web/prototype/redesign/today.html` leads with the live lesson and gathers open actions into one "Needs attention" block, beside "Recent updates", a compact agenda and an invite card.

**Outcome.**

- A **lead lesson panel** at the top of the main column: the live lesson, or else the next of today's lessons, with the initials avatar of its audience, title, time range, a state line and the existing Join control as the page's only filled button.
- One **Needs attention** block below it, computed from `/home` state with no read state: join request rows with their actions, one aggregated "works await checking" row, one aggregated unread-chats row and one row per upcoming deadline; it stays on the page with "Nothing needs your attention" when empty.
- The side column holds **Recent updates** (N2's block, restyled), a compact **Today** agenda with "Schedule" and the Moved and Cancelled marks, and the **Invite a student** card with the tutor code and Copy.
- Every retained function stays: the first-run checklist and Dismiss, the unconfirmed-tutor states, Show more on join requests, "Decline and block" with its confirmation, Join gates and new-tab rule, refetch and focus behavior, and the phone one-column order.
- No backend, API, realtime or storage change.

## Dependency on the notifications change (N1, N2, N3)

The notifications change is planned in three changes (owner decision of 2026-11-27): N1 `feat/attention-contracts` adds `/home`'s `recent_updates`, the calendar items' `moved` and the Students count route (in its merge gate at the time of writing); N2 `feat/attention-interface` removes the bell, panel, page and global counter, adds the Students count, the `RecentUpdates` block on Today and Home and the lesson marks, and migrates the pilot steps (Q2 = A); N3 trims the backend.

- **R4a starts from `main` after N2 has merged.** `redesign.md` section 3 item 8 and section 7 make R4 wait for the notifications change; N2 also edits `TodayPage.tsx`, adds `features/home/RecentUpdates.tsx`, and rewrites the pilot steps and `today.spec.ts` scenarios R4a then restyles. Planning R4a against N2's approved plan (its revision 3 and the owner's answers, not in the repository) avoids reworking N2's functional choices; implementing it in parallel would put two writers on the same files.
- **R4a builds on N2's contracts and does not change them:** `recent_updates` (tutor kinds `invitation.accepted`, `relationship.ended`, `export.ready`, `export.failed`; 14 days; at most 10; links resolved in scope; no read state), the calendar item's `moved`, N2's Recent updates focus rules (a removed focused row follows the shared rule; a link that turns into plain text keeps focus on its row), and N2's live refetch on `notification.new`. R4a restyles N2's `RecentUpdates` component in place and keeps its tests passing; any text it moves stays in the lazy `home` feature texts.
- **N3 is independent of R4a:** it removes only backend routes and the `entity.changed notification` kind that N2 already stopped using. R4a may merge before or after N3; whichever merges second re-squashes onto `main`.
- **Before implementation** the implementer re-reads N2 as merged (its `pages.md` Today and Home sections, `RecentUpdates.tsx`, the migrated pilot suites) and states in the readiness report any difference from this plan. A difference that changes scope, a contract or a test named here goes to the owner as a plan revision before work continues.
- **Mockup items that the notifications direction overrides:** the mockup puts Cancelled and Moved lessons under Recent updates; under item 8 they are marks on lesson rows (the agenda here) and Recent updates holds only N2's informational kinds.

## Reference study

`knowledge/research/ui-reference-today-and-home-2026-11-27.md` (on `main`, row RS-today-and-home of `knowledge/plans/ui-rework.md`) compares Google Classroom, Linear, Preply, Slack, GitHub, Microsoft Teams and Telegram. R4a adopts: a state-computed, self-clearing attention block (Classroom's Recently due and To review); the lesson with Join as the page's lead, active only near the lesson (Preply); counts on objects, not a global badge (Teams, Telegram); a short history with no triage verbs (Teams and GitHub retention, shortened, item 8); "what needs me" apart from "what happened" (Linear's Priority versus other updates, as two blocks). It differs, as the study records, by having no triage or read state, no message previews on Today, no named presence, no lobby on Today (R9), relationship-scoped aggregation only, and by retaining the checklist and every other omitted feature. The study's open points are settled below, by the owner's answers to Q1–Q5, or left to R4b where they concern Home only.

## Decisions

1. **Page order (computers ≥ 1024 px).** Title row: the greeting "Today" stays the page heading (`h1`) with the local date and, when there are lessons today, "· {n} lessons today" from `today_lessons_count` on the line below (the drawn "Good evening, Anna" is not adopted: the title stays stable for focus and route announcements, and greetings by time of day are new copy the specifications do not hold). Main column: the refetch notice when shown, the lead lesson panel, the first-run checklist while shown, the Needs attention block. Side column (300 px, the existing width): Recent updates, Today agenda, Invite a student. Below 1024 px and on phones: one column in that order (main, then side), as the existing phone rule orders panels; the dedicated phone design stays deferred to `PHONE`, with 320 px reflow, 200 % text and 44 px targets mandatory.
2. **Lead lesson panel (Q1).** Shows the first of today's lessons that is `live`; else the first that is `scheduled` with its start still ahead or inside its join window; else no panel (the agenda's empty state "No lessons today" with "Open the schedule" covers it). Content: the audience's initials avatar (R3a's `Avatar`, the student card's or group's colour; no account avatar fetch), the audience label and the lesson title isolated with `dir="auto"`, the time range, and a state line: "Live now · {m} min left" while `live` (minutes to the scheduled end from the calendar item and the injected scheduler clock, recomputed each minute, floor at 0, "Live now" alone after the scheduled end), "Starts at {time}" before it. The control is exactly the existing Today Join control (the lesson page's join button with "Joining…", "Open again" and "The lesson is open in another tab", new tab only, pre-opened tab rules, the refusal texts), or "Room opens at {time}" outside the window. No participant presence ("… is already in the room" is not drawn; item 13). The state line is not a live region: the minute update announces nothing and never moves focus.
3. **Only one filled button (Q3).** The lead panel's Join is the only filled (`accent`) button on Today. Accept and Decline in attention rows, Copy on the invite card and Show more are secondary buttons; "Decline and block" stays the menu's `danger` item with its confirmation dialog, unchanged.
4. **Needs attention block (Q2).** Heading "Needs attention" (`h2`, the list heading for focus rules) and one list, in this order:
   1. one row per visible join request from `/home`'s `join_requests` (five, then "Show more" from `next_cursor` exactly as today, focus to the first new row's Accept): avatar, "{name} wants to join", the sending time, the email, then Decline and Accept with their accessible names ("Decline {name}", "Accept {name}") and the "More actions for {name}" menu; the decision notice ("Request accepted. …", "Request declined. …") appears in the block and takes focus, as in the panel today; `not_found`/`not_editable` and `email_not_verified` keep their alerts and texts;
   2. one aggregated checking row while `needs_checking.count > 0`: "{count} works await checking" ("99+" above 99), then the display names of the first two queue items and "and {k} more" when the count is larger, then "oldest {relative time}" from the first item's `submitted_at` (the queue is oldest first), linking to `/homework/review`; it replaces the five per-item rows on Today, which stay on the review queue page;
   3. one aggregated unread row while `unread_channels.unread_total > 0`: "{n} unread chats", then the labels of the first two unread channels and "and {k} more", linking to `/messages?filter=unread` (R3a's filter); never a message preview;
   4. one row per upcoming deadline (the existing 3-day, five-row read): "Due {relative day}: {title}" with the audience and "{submitted} of {total} submitted", linking to the issue page;
   then the block's links "Open review queue" (when the checking row shows) and "All issued work" (when a deadline row shows) move into their rows' links; the block shows "Nothing needs your attention" when all four sources are empty. Each row's sources and refusals stay as today: an unconfirmed tutor gets the join-request confirmation prompt row ("Confirm your email to answer join requests.") and no checking or deadline row, and Today requests no route closed to them.
5. **Recent updates.** N2's block, moved to the top of the side column and restyled as drawn: an event word as a muted label ("Accepted", "Ended", "Export ready", "Export failed", texts from N2), the row's label and link, and the time relative to now. No row action, no read state, its empty text and focus rules exactly as N2 specifies.
6. **Today agenda.** Heading "Today" with "Schedule" (a link styled as a muted secondary link without underline, to `/schedule`); today's lessons as compact rows: time, audience label, duration, the status word ("live now", "Cancelled", "Moved" from N1/N2's marks, ended), each row a link to its lesson page. A row other than the lead lesson that is inside its join window keeps the existing Join control as a secondary button on its own line; the lead lesson's row shows no second Join. Empty: "No lessons today" with "Open the schedule".
7. **Invite a student card.** The join-requests panel's tutor code with Copy becomes its own side-column card: "Invite a student", the existing explanatory sentence, the code and Copy (secondary). The unconfirmed tutor sees "The code starts working once you confirm your email". The "nothing moves when the requests arrive" rule moves with it: the card reserves its loading state until the code has first loaded.
8. **Retained behavior.** The checklist with its steps, Dismiss and focus rules; the refetch notice placement (top of the main column); every panel's failure and retry rules, now per block; the coalesced `/home` live refetch; the Show more and `/home` refetch merge rules (change X3); focus rules: when a refetch removes the focused attention row, focus follows the shared rule with "Needs attention" as the list heading, and goes to that heading when the last row goes (the block stays with its empty sentence); an aggregated row whose text changes keeps focus (same link element); when the lead panel's lesson changes (its lesson ends or another becomes live) and focus was on its Join control, focus moves to the panel's heading if a panel remains, else to the agenda heading; a held join tab stays open across refetches.
9. **Texts.** New texts in the lazy `home` feature texts (ru and en), not the entry chunk: "Needs attention", "Nothing needs your attention", "{name} wants to join", "{count} works await checking", "and {k} more", "oldest {time}", "{n} unread chats", "Due {day}: {title}", "{submitted} of {total} submitted", "Live now · {m} min left", "Live now", "Starts at {time}", "· {n} lessons today", "Invite a student". Russian plural forms through the existing plural helper.

## Affected components and specifications

- `frontend/src/features/home/`: `TodayPage.tsx` (layout), `TodayLessons.tsx` (split into the lead panel and the agenda), `TutorHomeworkPanels.tsx` (checking and deadline rows into the block), the join-request panel component (rows into the block, code into the card), `UnreadMessages.tsx` (aggregated row), N2's `RecentUpdates.tsx` (restyle only), `panelTexts.*` / the home feature texts; new `NeedsAttention.tsx`, `LeadLesson.tsx`, `InviteCard.tsx` if extraction keeps files small. `components/ui/Avatar.tsx` reused unchanged.
- `knowledge/design/web/pages.md` Today section (rewritten to the new structure, the superseded per-panel bullets folded in, pending owner review); `states.md` (new texts); `navigation.md` only if N2's Today links need restating (expected none).
- `knowledge/design/web/pilot-scenarios.md`: no step changes expected (N2 migrated the bell steps); selector-level updates to the pilot suites only. If a step's wording names a panel R4a removes ("the join requests panel"), the step's text is updated in place with the same meaning.
- No change to `backend/`, `knowledge/specs/api.md`, `realtime-and-video.md`, the OpenAPI document or the generated client. No change to `docs/` (FR-15.1/15.2 are satisfied as N2 leaves them; the threat model is expected unchanged, confirmed by the security reviewer).

## Tests (AAA, no mocks; fakes and the real stack only)

**Component tests** (`frontend/src/features/home/todayPage.test.tsx` and a new `needsAttention.test.tsx`, through the fake transport):

- `the lead panel shows the live lesson with its minutes left and the only filled button`;
- `the lead panel falls back to the next lesson of today and shows Room opens at outside the window`;
- `the minutes-left line updates on the scheduler clock without moving focus`;
- `the checking row aggregates the count, two names, the remainder and the oldest time`;
- `the unread row links to the Unread filter and shows no message preview`;
- `an empty attention block says Nothing needs your attention`;
- `an unconfirmed tutor sees the confirmation row and no checking or deadline row`;
- `a refetch that removes the focused attention row moves focus by the shared rule` (`document.activeElement`);
- `a refetch that ends the lead lesson moves focus from its Join to the agenda heading` (`document.activeElement`);
- `the agenda shows Moved and Cancelled marks and no second Join for the lead lesson`.

**e2e** (`frontend/e2e/today.spec.ts`, replacing, not adding to, the panel-specific tests it supersedes; net growth of at most two tests, measured in the readiness report against the merge gate's 600 s budget):

- `Today leads with the live lesson and joins it in a new tab` (fake provider, shared fake clock);
- `accepting a request in Needs attention moves focus to the notice and the row leaves` (`toBeFocused`);
- `the last attention row going moves focus to the Needs attention heading` (`toBeFocused`);
- `the unread row opens Messages on the Unread filter`.
- Updated selectors, same assertions: `join-requests.spec.ts` (pilot-2), `invitations.spec.ts` (pilot-1), `ending.spec.ts`, `review.spec.ts`, `live-updates.spec.ts`, `realtime.spec.ts` and `realtime.ts` (`todayQueryPaths` unchanged), `session.spec.ts`, `account-edge-cases.spec.ts`, `accessibility.spec.ts`, `desktop-layout.spec.ts`, `smoke.spec.ts`; the list is re-derived from `rg` at implementation and every touched file is named in the readiness report.

## Acceptance criteria (checkable)

1. The named component tests and e2e tests pass; the pilot suites pass against the real stack.
2. `rg -n "bg-accent" frontend/src/features/home` lists only the lead panel's Join and the badges the tokens allow; a component test asserts exactly one filled button on Today with a live lesson.
3. `git diff main --stat -- backend frontend/src/lib/api knowledge/specs docs` prints nothing.
4. `pnpm check:bundle` passes with the entry at or below its value on `main` at the start (new texts are lazy); the readiness report records both values.
5. The rendered-screen review table is in the readiness report: Today as a tutor with a live lesson, a next lesson outside its window, no lessons, a full attention block (requests, checking, unread, deadlines), an empty block, Recent updates filled and empty, an unconfirmed tutor, a first-load failure and a refetch failure; ru; 1440, 1280, 1024, 800 and 360 px; light and dark (both because R0's tokens are new); `ui-design-review:ui-review`; synthetic data through the test control routes on the local stack.
6. `pages.md` Today and `states.md` describe what is built, marked pending owner review.
7. `git diff main -- AGENTS.md .claude docs/decisions` prints nothing.

## Tier, trigger and threats

- **Tier: standard.** **Security trigger: met** (authorization display of join requests and scoped aggregates, rendering of untrusted labels and titles, the Join path's new-tab rule, focus and refetch behavior on a page fed by realtime frames). Fresh standard and security-profile readiness reviewers; this plan gets both planning reviews before the owner.
- **Threats examined:** T-5 and T-6 (only `/home`'s already scoped data; aggregated names are the tutor's own card labels; no other tutor's or student's data), T-14 (labels, titles and names rendered as text with `dir="auto"` or `<bdi>`, no HTML), T-21 (no message previews), T-25 (Join unchanged: new tab, pre-opened tab rules, no embedding), T-33 (join request rows and counts come from the same hold- and suppression-filtered reads), T-37 (no storage, no new script source), T-20 (the minute timer is one interval per page, cleared on unmount; no new requests).
- **Expected not affected:** T-9 and T-30 (no answer keys or scores on Today), T-18 (no outbound request), T-28 (no redirect), T-34 (no deletion path). The security reviewer confirms or corrects each.

## Observability

No new log events: R4a is a frontend restyle over existing reads. The browser diagnostics of the e2e harness stay clean (no request failure, no console error) on every touched spec; the readiness report states it.

## Order of work

1. Planning reviews (standard and security profile, fresh), fixes, owner approval with Q1–Q5.
2. Wait for N2 to merge; refresh `main`; re-read N2's merged Today; record differences.
3. Implement the components and texts; update `pages.md` and `states.md`.
4. Component tests, then e2e changes; change checks in a coordinator slot.
5. Rendered-screen review on the local stack; fixes.
6. Readiness reviews (standard, security), fixes under the after-fix rule, merge gate by the coordinator.

## Risks

- **Overlap with N2** (same files): mitigated by starting only after N2 merges.
- **Aggregated checking row hides per-item detail** on Today (late badge, review in progress, reclaim cue): those stay on the review queue page one click away; Q2 lets the owner keep per-kind panels instead.
- **e2e budget**: selector updates across about a dozen specs; tests are replaced rather than added; the whole-suite row runs.
- **Countdown drift**: computed from the scheduled end, not the provider's actual end; wording says "min left" of the scheduled time, and after the end shows "Live now" alone.
- **R1a (rail and panels)** changes the frame, not Today's content; whichever merges second re-squashes; the rendered review covers the rail width at 1024–1279 px if R1a is on `main`.

## Owner questions

**Q1. What leads Today?**

- **A (recommended):** the live lesson; else the next of today's lessons with its join state; nothing when no lesson remains today.
- B: only a live lesson; otherwise the agenda leads.

**Q2. How are open actions shown?**

- **A (recommended):** one "Needs attention" list as drawn: join request rows, one aggregated checking row, one aggregated unread row, deadline rows; empty sentence when nothing.
- B: keep the per-kind panels (Needs checking with five rows, join requests, deadlines, unread) restyled, under one heading.

**Q3. Which buttons are filled?**

- **A (recommended):** only the lead lesson's Join; Accept and Decline are secondary buttons side by side.
- B: Accept is also filled (as drawn).

**Q4. The live lesson's time line?**

- **A (recommended):** "Live now · {m} min left" to the scheduled end, updated each minute, not announced.
- B: "Live now" with the time range only, no countdown.

**Q5. Where does the tutor code go?**

- **A (recommended):** its own "Invite a student" card in the side column, as drawn.
- B: keep it under the join requests (today's placement); moving it to Students or Settings is a later change.

## Revision 2 after the planning reviews (2026-11-27)

**Where revision 2 and the body differ, revision 2 wins.** The standard planning review (0 blocker, 4 major, 10 minor, 5 nit) and the security-profile planning review (0 blocker, 2 major, 4 minor, 2 nit) both asked for changes. Every finding is taken in below.

### Pilot-2 step 10 and the Today review tests (standard M1)

Under Q2 = A the per-item checking rows leave Today. Pilot-2 step 10, "Maria opens Anna's work from Today" (`frontend/e2e/assignment.spec.ts:1531–1551`, `knowledge/design/web/pilot-scenarios.md:75`), becomes: Today's checking row, then Anna's row on the review queue, then the review. The step's wording is updated in place with that path; the step test is a pilot step test and keeps acting and asserting in turns.

`frontend/e2e/review.spec.ts:572–628` is rewritten, not re-selected:

- the deadline-row focus tests stay;
- the per-item checking focus tests are replaced by one test of the aggregated row: a count change keeps focus on it, and its removal follows the block's focus rule.

Under Q2 = B both stay as they are.

### Join request rows: the shared component in an embedded mode (standard M2, nit n3)

The rows stay in `features/students/JoinRequests.tsx`'s shared `JoinRequestList`, which gains an **embedded mode** used only by Today:

- no own heading; the "Needs attention" heading is passed as the list heading for its focus hooks;
- no "No new requests." sentence (the block's empty sentence covers it);
- Show more, the decision notice, the refusal alerts and the "Decline and block" dialog stay directly after the request rows, inside the block;
- Accept stays first and keeps `data-first-in-row`, so tab order, Show more focus and removal focus are unchanged;
- on Today, Accept is a secondary button (an `acceptEmphasis` prop). The Students page passes nothing and renders exactly as on `main`.

The block holds two lists, both under the block heading:

1. the request sub-list (the shared component's `<ul>`);
2. a second `<ul>` with the checking, unread and deadline rows.

**Composite focus rule:** when a refetch or decision removes the last request row, focus goes to the first row of the second list, else to the "Needs attention" heading. The shared component takes this target through a prop (`afterLastRemoved`). Students keeps its heading fallback.

Coverage of the shared component:

- `students.spec.ts` and `join-requests.spec.ts` stay green, with no assertion changed on Students;
- the rendered review adds the Students page's request list, at one width per theme, to prove it unchanged;
- R6a, which later restyles Students, is told of the new props in this change's readiness report.

### Focus contracts (standard M3, security MINOR-2)

- **Dismiss** moves focus to the "Needs attention" heading, the next block in the main column. `pages.md:121` is updated, and `today.spec.ts:215` and `:805` are renamed and retargeted.
- **The lead panel has a visible `h2`:** "Live now" while `live`, "Next lesson" otherwise, with `tabIndex={-1}`. The minutes left and the audience follow on the panel's lines.
- **One Join entry per lesson.** Join state is held per lesson id in one entry owned by `TodayPage`, through the existing `roomEntry.ts` logic, which is not moved, copied or bypassed. That state covers the in-flight join, the pre-opened tab, "Open again" and the refusal. The lead panel and the agenda render buttons bound to that entry. Consequences:
  - when a lesson moves from the agenda to the lead panel, its held tab, state and focus survive;
  - if the moving control had focus, focus goes to the same lesson's control in its new place;
  - a lesson that leaves Today entirely closes its pre-opened tab, as `pages.md:113` requires today.

  New component test: `a lesson moving from the agenda to the lead panel keeps its held tab and focus`.
- **Focus fallback is unchanged:** focus on a removed Join still goes to the page heading (`pages.md:113`). Revision 1's change of that target is withdrawn, so no focus contract changes.
- **A `not_found` from Join in the lead panel** behaves exactly as on Today now: "You can't join this lesson", no button, focus to the page heading.
- **Lesson status changes** (scheduled → live, the Join button appearing) are announced through the existing mechanism (`pages.md` Shared behavior, around line 695). Only the minute count is silent. The minutes-left component test asserts both.
- **A scheduled lesson whose start has passed** (still in phase `window`, `lessonTiming.ts:26–35`) shows "Started at {time}", never a past "Starts at".

### Size and time estimates (standard M4)

- **Entry:** 181.6 KB of 184.0 KB, measured on 2026-11-27 on R3a's tree (`main` `46a381d` plus R3a). The entry is re-measured at implementation start, after N2.
  - R4a's new code stays in the lazy Today route (`router.tsx:19`), and its texts go in a lazy feature section.
  - `today.*` keys that become unused leave the global language chunk.
  - Estimate: 0 KB entry growth or less. AC4 requires the entry at or below its start value, with both values recorded.
- **e2e:** zero net test growth, targeting 0 added seconds; the readiness report lists the per-test durations of replaced and added tests from `--reporter=list`.
  - Projected gate wall time: the last recorded gate (R3a, 708.3 s) plus that delta.
  - A gate of 600 s or more goes to the owner, as every gate does now that the 720 s allowance has ended.

### No interpolation of user-written text (security MAJOR-1)

No user-written name, label or title is placed inside a translated sentence:

- every row renders its fixed text and each name, label or title as separate elements, each name or title in its own `<bdi>`;
- name lists are built with `Intl.ListFormat(locale).formatToParts`, each `element` part in its own `<bdi>` and the `literal` parts as text;
- the texts become templates with named slots ("{names} and {k} more", "Due {day}:", "wants to join"), filled by elements, never by string concatenation.

New component test, `attention rows render markup and a right-to-left override in names and titles as isolated text`. It feeds a name and a title holding `<b>`, `<img onerror>` and U+202E, then asserts:

- no element was created from them;
- each sits in its own `bdi`;
- the fixed text around them reads in order.

### Retained security tests (security MAJOR-2, standard m9)

These tests are kept. Where they assert a panel R4a removes, they are extended to the new blocks; they are never deleted:

- `today.spec.ts:367` and `:414`, markup shown as text, extended to the attention rows, the lead panel, the agenda and the invite card;
- `:241`, no message preview, now on the unread row;
- `:270`, only listed requests;
- `:185`, an unconfirmed tutor requests no closed route;
- `:421`, an account change clears the page;
- `:612`, Join opens a new tab without an opener, now from the lead panel;
- `:647`, a cancelled lesson shows no control, now in the agenda;
- `:671`, only the next lesson's Join is filled, now "only the lead panel's Join is filled";
- `:447`, the unread focused-row removal, rewritten for the aggregated row;
- `:772`, the 360 px Join and Accept/Decline layout, retargeted;
- `:215` and `:805`, the Dismiss target;
- `todayPage.test.tsx:243` and `:384`, the T-44 evidence cited at `docs/threat-model.md:584`.

New acceptance criterion: each test above exists after the change, under its name or a named successor, and passes. The readiness report gives a table of old name → new name → assertion kept.

### Minor findings

- **Unconfirmed tutor (standard m1).** Revision 1's confirmation row is withdrawn; behavior stays as on `main`. An unconfirmed tutor sees no request rows and no checking or deadline row, and Today requests no route closed to them. The invite card says "The code starts working once you confirm your email". The block shows its empty sentence unless an unread row applies.
- **The checking row (standard m2).**
  - "oldest" comes from the first item's `first_submitted_at`, which orders the queue (`queries/reviews.sql`); with a null value the "oldest" part is left out.
  - The names are the first two **distinct** card display names, resolved through the existing label resolvers.
  - When the count is capped (`HomeCountCap`), the row says "{names} and more" instead of a number.
  - The unread row uses the same rule; its `unread_total` counts unread channels, capped at 100 (`home_routes.go:148`).
- **Deadlines (standard m3).**
  - When `upcoming_deadlines.count` exceeds the rows shown, the block keeps an "All issued work" link after the deadline rows.
  - The timed `/home` refetch at the earliest deadline (`refetchAt.ts`, `TodayPage.tsx:124`) is retained.
  - The `GET /groups` read for a group's colour dot is retained, done only when a group deadline is listed.
- **AC2 (standard m4)** becomes: `rg -n "primaryButtonClass|dangerFilledButtonClass" frontend/src/features/home frontend/src/features/students/JoinRequests.tsx` lists only the lead panel's Join and the confirmation dialog's danger button, plus a component test that counts filled buttons on Today with a live lesson and expects exactly one.
- **Texts (standard m5).** New Today texts go in the lazy `homeworkPanels` section, or in the home section N2 creates if it does, chosen when N2's merge is re-read. Global `today.*` keys that become unused are removed. `joinRequests.*` stays global, because Students shares it.
- **Documents (standard m6, security MINOR-3).** The change updates:
  - `pages.md`: the Today section, Shared behavior's "Pages with live refetch" (around line 664), the Dismiss target (line 121) and the Today phone paragraph (line 129);
  - `states.md`: texts added and superseded texts removed;
  - `pilot-scenarios.md:75`;
  - `knowledge/architecture/detailed.md`'s live refetch mapping, where it names Today's panels;
  - `docs/threat-model.md` T-14, pending owner review: the Today sentence at line 60 is restated for the new blocks (fixed text and isolated user text, no interpolation). This is the change's only `docs/` edit, part of the approved plan. AC3 becomes `git diff main --stat -- backend frontend/src/lib/api knowledge/specs` prints nothing, and `git diff main --stat -- docs` lists only `docs/threat-model.md`.
- **Rendered review (standard m8).** AC5 adds:
  - 320 px reflow and 200 % text;
  - the delayed loading state;
  - the Join states (Joining…, Open again, a refusal, `not_found`);
  - the "Decline and block" dialog, the decision notices, Show more and its failure;
  - the Students request list unchanged.
- **Label resolvers (security MINOR-1).** Aggregated names, the unread labels and the lead panel's avatar and audience reuse the existing resolvers (`unreadChannelLabel`, `AudienceLabel`) for deleted, former and removed students. Initials come only from the resolved label, and a non-person label kind shows the person glyph (T-34, T-44).
- **Threats (security MINOR-4).**
  - **Added as examined:** T-44 (the unconfirmed-tutor rule; the reclaim cue leaves Today with the per-item rows and stays on the queue), T-16 (no framing change), T-29 (Join path; the umbrella R4 row names it), T-27 (no token link on Today) and T-48 (no My data path touched).
  - **T-34:** deleted and purged parties show only the resolved labels; Today keeps no data after a refetch removes it.

### Nits

- **n1.** `Avatar` predates R3a; R3a only extended it.
- **n2.** The invite card's loading reservation is dropped: the code arrives in the same `/home` read. The `pages.md:104` rule is restated as superseded.
- **n4.** "· {n} lessons today" leaves out cancelled lessons (`today_lessons_count`); the agenda lists them with their mark. `pages.md` says so.
- **n5.** In the e2e test "Today leads with the live lesson and joins it in a new tab", the lead panel's presence is a wait in Arrange, and the Act is the join.
- **Security nit 2.** `/messages?filter=unread` is built from R3a's typed filter constant, never from a string.

### Reviews

Six major findings were fixed, so one fresh scoped re-review of this revision runs before the owner sees the plan. It applies the standard checklist and the full security profile to revision 2.

## Revision 3 after the scoped re-review (2026-11-27)

**Where revision 3 and the earlier text differ, revision 3 wins.** The scoped re-review found 0 blockers, 1 major, 11 minor and 5 nits. Every finding is taken in below.

### Join controls are not lifted; a lesson that changes place gives up its join (re-review MJ-1, security MINOR-2)

Revision 2's "one Join entry per lesson owned by `TodayPage`" is withdrawn. `JoinControl` (`features/schedule/JoinControl.tsx`) and `roomEntry.ts` stay unchanged, and student Home's use of them stays untouched. Each Join control lives where it is rendered, in the lead panel or on an agenda row, keyed by lesson id. The join URL never leaves `roomEntry.ts`, which R4a does not edit.

**A lesson moving between the agenda and the lead panel** unmounts its control and mounts a new one. The existing unmount behavior then applies, as when a lesson leaves its row today:

- the pre-opened tab is closed;
- "Open again" and any refusal are reset;
- if the control had focus, focus goes to the page heading (`pages.md`, the Join bullet of Today).

A move happens only when the lead lesson ends or is cancelled while another of today's lessons is inside its join window, and that is rare. It is accepted, and it is recorded in `pages.md` as Today's rule.

New component test: `a lesson moving into the lead panel closes its held tab and moves focus to the page heading`. Its Arrange step holds a tab from the agenda row; its Act is the refetch that ends the lead lesson.

The **lead rule** keeps moves rare. The lead stays on the first `live` lesson; otherwise it is the first scheduled lesson that is in its window or still ahead. Once a lesson is the lead, it stays the lead while it is `live` or in its window, even if an earlier-starting lesson enters its window.

### Minor findings

- **One Act per test.** Each two-Act test is split in two:
  - the aggregated checking row becomes `a count change keeps focus on the checking row` and `the checking row leaving moves focus by the block rule`;
  - the minutes-left test becomes `the minutes-left line updates on the scheduler clock` and `the minute update leaves focus where it was`.
- **Focus across the block's two lists.** The rules below apply to removals by a live refetch:
  - in the request sub-list, the shared rule applies, and when the last request row goes, focus moves to the first row of the second list, else to the "Needs attention" heading;
  - in the second list, focus moves to the row that took the removed row's place, else to the previous row, else to the last row of the request sub-list, else to the "Needs attention" heading.

  A decision is not covered by these rules: its notice takes focus, as today. `review.spec.ts:633` and `:652`, the deadline focus tests, are retargeted from the "Upcoming deadlines" heading, which goes, to the "Needs attention" heading and the rows above.
- **Announcements.** Revision 2's "existing mechanism" claim is withdrawn. On `main`, Today announces no lesson status change, and only the lesson page does. R4a keeps that, so Today announces neither the status change nor the minutes. `pages.md` states it for Today.
- **AC2 and Accept.**
  - AC2 becomes the component test alone: with a live lesson, Today renders exactly one filled button, the lead panel's Join, counted by `primaryButtonClass` together with `data-emphasis`.
  - The `acceptEmphasis` prop is dropped: Accept is already unfilled on `main`, so Q3 = A changes nothing. Q3 = B would fill Accept on Today only.
- **Old → new test table.** These are added: `todayPage.test.tsx:254`, `:271` and `:297` (the held tab, the T-25 evidence), and `:330` (Dismiss). The body's test of the focus fallback is withdrawn, because the fallback is unchanged.
- **e2e growth, stated honestly.**
  - Added: 4 tests (lead join, accept focus, last-row focus, unread link).
  - The re-review's two splits add none in e2e: they are component tests.
  - Retargeted in place: every listed test.
  - Estimated wall cost: 4 × about 3 s of worker time over the gate's parallel workers, about +1–2 s.
  - Projected gate: about 710 s, which goes to the owner as every gate of 600 s or more does.
  - The readiness report replaces these estimates with measured `--reporter=list` durations.
- **Interpolation (scope of the rule).** Visible row text never places a user-written name, label or title inside a translated sentence. The existing accessible names and dialog titles keep their templates ("Accept {name}", "Decline and block {name}?"): they are attribute or heading text rendered as text, never HTML, unchanged from `main`. The T-14 wording says exactly that.
  - Name lists drop `Intl.ListFormat`, which produced "Anna and Boris and 3 more". The checking row shows the count, "from", and up to two distinct names, each in a `<bdi>`, with ", …" when more students are involved. The unread row does the same with labels.
- **Resolvers.** Calendar audiences go through `audienceLabel`, not `AudienceLabel`. The review rows use the queue items' display labels, the unread rows `unreadChannelLabel`.
  - New component test: `a deleted or removed party shows its resolved label and the person glyph, never initials of another field`.
- **Markup test.** The `:367` extension also covers Recent updates. Renamed tests update their citations in `docs/threat-model.md` (T-44 at line 584, and T-14) in the same change.
- **Texts in the shared component.** The embedded mode of `JoinRequestList` adds no text, so no new keys reach it. New Today texts stay in Today's lazy section.
- **Checking row cap and wording.**
  - The cap is the queue's `ReviewQueueCountCap`.
  - The row reads "{count} works await checking", with "99+" above 99 as for every count, then "from" and the names. It never does arithmetic between works and students.

### Nits

- **`pages.md` citations.** They are re-derived at implementation, and the readiness report quotes each edited bullet.
- **`today.spec.ts:414`.** It is a line inside the `:367` test, not a test of its own; the table lists only `:367`.
- **T-29.** It is described from `docs/threat-model.md` itself at implementation, not as "the Join path".
- **Threat-model status line.** The T-14 and T-44 amendments add an entry to the threat model's status line, pending owner review.
- **Lead panel heading.** The `h2` reads "Lesson now" while live and "Next lesson" otherwise. The state line carries the time ("{m} min left", "Starts at {time}", "Started at {time}"), so the heading does not repeat it.

### Reviews

The re-review's major finding concerned T-25 and is fixed here. As the after-fix rule allows, one more fresh reviewer runs with the full security profile and the standard checklist, scoped to revision 3. It is the last reviewer the coordinating agent runs on its own. Any blocker or major finding it reports goes to the owner as a question.

## Revision 4 after the final re-review (2026-11-27)

**Where revision 4 differs from the text above, revision 4 wins.** The final re-review (`r4a-plan-rereview-2.md`) found 0 blocker, 0 major, 6 minor and 4 nit findings. It confirmed MJ-1 resolved against `roomEntry.ts` and `JoinControl.tsx`. Every minor finding is taken in below. No further reviewer runs.

- **What unmount closes (minor 1).**
  - While a join is in flight, a moved control's pre-opened tab is closed and the late answer is dropped (`roomEntry.ts:81–96, 114–117`).
  - Once the room is open in its tab, the room tab stays open; the new control offers Join again.
  - The moved-lesson component test holds the join in flight with `pauseLessonWrites()`, and a second test asserts the open-room case: the tab stays open, the new control shows Join, and focus goes to the page heading.
- **The lead rule, unambiguous (minor 2).** The current lead keeps precedence while it is `live` or inside its join window. A new lead is chosen only when the current lead leaves Today, ends (status or scheduled end), or is cancelled; it is then the first `live` lesson, else the first scheduled lesson that is in its window or still ahead.
  - The clock-driven change is named: a lead nobody joined, reaching its scheduled end.
  - A lesson joined from the agenda while the lead is still in its window stays on the agenda, and its join completes. New component test: `a lesson joined from the agenda stays there while the lead is current and its join completes`.
- **The lead panel is keyed by lesson id (minor 3).** Its control carries the lesson id as its React key. New component test: `when the lead lesson is cancelled while its join is in flight, the next lead's control starts idle and the old tab is closed`.
- **Announcements (minor 4).** Today follows the shared rule (`pages.md:695`):
  - a lead lesson becoming `live`, and its Join button appearing, are announced once through Today's polite status region;
  - the minute count is never announced.

  Component test: `the lead lesson going live is announced once and the minutes are not`. This replaces revision 3's "Today announces nothing".
- **Checking-row focus tests are e2e (minor 5).** `review.spec.ts:597` and `:613` are replaced by two e2e successors with `toBeFocused`:
  - `a count change keeps focus on the checking row`;
  - `the checking row leaving moves focus by the block rule`.

  e2e added: these two plus the four of revision 3; e2e removed: the two they replace; net +4. The projection is unchanged (about 710 s, which goes to the owner).
- **Lead-panel time states (minor 6).** In a `live` lesson after its scheduled end, the state line shows "Live now" alone. Component tests:
  - `a scheduled lesson after its start shows Started at {time}`;
  - `a live lesson after its scheduled end shows Live now without minutes`.

### Nits

- The text list in decision 9 and option A of Q4 now read: heading "Lesson now" or "Next lesson"; state line "{m} min left", "Starts at {time}", "Started at {time}" or "Live now".
- A label-kind audience passes an empty name to `Avatar`, so it shows the person glyph.
- Focus that lands "on a row" lands on the row's link, or, for a join-request row, on its Accept button.
- Under Q3 = B, Accept on Today would be filled through a Today-only prop; under A (recommended) nothing changes.

### Review record

| Review | Findings | Outcome |
|---|---|---|
| Standard planning review | 0 blocker, 4 major, 10 minor, 5 nit | resolved in revisions 2–4 |
| Security-profile planning review | 0 blocker, 2 major, 4 minor, 2 nit | resolved in revisions 2–4 |
| Scoped re-review (standard and security) | 0 blocker, 1 major, 11 minor, 5 nit | resolved in revisions 3–4 |
| Final scoped re-review (security and standard) | 0 blocker, 0 major, 6 minor, 4 nit | resolved in revision 4 |

The plan is ready for the owner. The owner answers Q1–Q5.

## Owner decision (2026-11-27, multiple-choice questions)

Revision 4 approved: Q1 = A, Q2 = A, Q3 = A, Q4 = A, Q5 = A. Implementation starts after N2 merges.
