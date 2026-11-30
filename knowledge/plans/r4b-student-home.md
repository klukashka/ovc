# Task plan: R4b, the student's Home (`feat/redesign-student-home`)

Status: approved by the owner on 2026-11-30; implemented in the change `feat/redesign-student-home` (row R4b of the interface rework plan). Statements that this change adds to `docs/` stay pending owner review.

Written against `main` at `df5c181c` ("Separate classes from template expressions and refuse class text joined to an expression in the class check").

## Sources

- **Umbrella plan** `knowledge/plans/redesign.md`: section 3 items 6 (no underlined action links), 8 (notifications direction), 13 (no named presence), 14 (initials and existing avatar fields only), 15 (retain Recently checked, My tutors and every omitted Home feature) and 16 (one primary action, one focal panel); section 7 "R4a / R4b" (`redesign.md:235–239`: scope, checks, acceptance).
- **`knowledge/plans/ui-rework.md`** section 7, row R4b (`ui-rework.md:210`): trigger "met: `/home` scope, actionable state, refetch", depends on "R4a; a notifications change merged"; its change log (`ui-rework.md:325`) moves the pilot scenario amendments of R4a and R4b to the notifications change `feat/attention-interface`.
- **Reference study** `knowledge/research/ui-reference-today-and-home-2026-11-27.md`, checked 2026-11-27, row RS-today-and-home (`ui-rework.md:194`).
- **Mockup** `knowledge/design/web/prototype/redesign/student-home.html` (static, non-normative): greeting, tutor filter, a "Идёт сейчас" lead panel with time range, title, tutor, "Репетитор уже в комнате" and "Войти"; "Нужно сделать" with three rows (state word, "Сегодня, 27 нояб. · до 23:59"-style deadline, Продолжить / Исправить / Начать); "Непрочитанные сообщения" with a message preview; side column "Недавние изменения" (Moved, Cancelled), "Ближайшие 7 дней" starting after the live lesson, "Время Москвы".
- **Specifications:** `knowledge/design/web/pages.md` Home (`:503–540`) and Today (`:98–120`); `states.md` `homeworkPanels` section (`:255–280`) and Home pages (`:283–297`); `knowledge/specs/api.md` Home (`:293–321`); `knowledge/specs/homework.md` the seen marker (`:355–360`); `docs/threat-model.md` T-5, T-6, T-9, T-14, T-18, T-21, T-25, T-29, T-30, T-44 and the F1 home-pages paragraph (`:588`); `docs/requirements/non-functional.md` NFR-2.4 (`:20`), NFR-2.5 (`:21`).
- **Model plans:** `knowledge/plans/r7a-homework-library.md`, `knowledge/plans/r1a-sidebar-rail.md`.

## Problem

R4a gave the tutor's Today a clear hierarchy: one lead lesson panel with the only filled button, an actions block and a short history. The student's Home still renders the next lesson as an ordinary lesson-list row under a section heading, To do and Recently checked as plain link rows whose actions are underlined-on-hover text links, and its side column in the pre-notifications order (Next seven days, My tutors, Recent updates), under an accessible name, "This week and my tutors", that no longer covers Recent updates. Home's specification still promises "a countdown when under an hour" (`pages.md:509`) that the code never implemented. A returned assignment offers "Continue" instead of an action to fix it. And the known-limitations row carried into R4b (`slice-10-known-limitations.md:188`) records that a deadline about 30 hours ahead reads "(завтра)" on Home while Today calls it "послезавтра", because Home rounds elapsed seconds to days instead of counting calendar days in the viewer's timezone.

## Outcome

- **One lead panel.** The next lesson becomes Home's single focal panel, styled like Today's lead panel (bordered surface card, initials avatar in the tutor's colour, time range, title, tutor label, the status and Moved words, and one state line), with Join below the lesson link inside the card. The section keeps its heading "Следующий урок" / "Next lesson" and exactly one link (to the lesson page).
- **At most one filled button on Home; Join whenever it is shown.** (With no tutor yet, the code entry's submit button is the filled one; Home then has no lesson and no Join.)
- **Compact work lists.** To do rows keep every field and gain a secondary bordered action: "Начать" / "Start", "Продолжить" / "Continue", or the new "Исправить" / "Fix" for returned work. Recently checked keeps every field, denser.
- **Side column** reads Recent updates, Next seven days, My tutors, named "Последние события, неделя и мои репетиторы" / "Recent updates, this week and my tutors".
- **Calendar-day deadline hints** on every student page and on Today's Needs attention, from one shared helper.
- **Everything else survives:** server-side scope and filter refusal, the Join gates and held-tab lifecycle, Recently checked's "New" badge, the no-tutor, pending-request, provisional and reclaim states, the loading/refetch rules and every focus rule.

No backend, route, schema, OpenAPI, storage key or dependency changes.

## Scope

**In:** Home's composition and side-column order; the lead panel and its state line; To do and Recently checked density and the Fix action; the calendar-day deadline helper and its consumers (D9); RU/EN texts; `pages.md`, `states.md`, the T-14 entry and the F1 home-pages paragraph of the threat model; the known-limitations row 188 and a new row for the tutor's deadline hints; the tests below.

**Out:** backend, SQL, OpenAPI and the `/home` contract; an unread-messages block or any message read (D8); any change to how the next lesson is selected (the server's `next_lesson`); named presence, lobby, device checks, embedded rooms, recordings (items 13, R9, R11); the frame, sidebar, palette and tokens; Today, except swapping Needs attention's inline day arithmetic for the shared helper with unchanged output; `relativeHint` for elapsed times (Recent updates, "oldest {time}"); the tutor's deadline hints; the pilot scenarios, which the notifications change migrated; the phone redesign (PHONE), apart from the side-column order; other changes' flaky tests.

## Facts the plan relies on (checked on `main` `df5c181c`)

**Dependencies, confirmed with git.**

- `git merge-base --is-ancestor <commit> df5c181c` exits 0 for all three: `44926207`, `d4ce83af` and `db0e2497` are ancestors of `df5c181c`.
- `44926207` (2026-11-28) "Restyle Today around the lead lesson, a needs-attention block and recent updates" is R4a: adds `features/home/LeadLesson.tsx`, `NeedsAttention.tsx`, `InviteCard.tsx`, `needsAttention.test.tsx`; restyles `TodayPage.tsx`, `TodayLessons.tsx`, `RecentUpdates.tsx`; adds the Today keys to `panelTexts.{en,ru}.ts`; rewrites `pages.md` Today and the `states.md` Today texts; amends T-14; adds known-limitations rows 186, 187 and 188 (the last carried into R4b); changes the route wording of pilot scenario 2 step 10 (Today's checking aggregate). It does not touch `HomePage.tsx`, `HomeLessons.tsx`, `TodoPanel.tsx` or `CheckedPanel.tsx`.
- `d4ce83af` (2026-11-28) "Replace the notification bell with recent updates, lesson marks and the Students count" and `db0e2497` (2026-11-27) "Add recent updates, the moved mark, cancelled lessons on Home and the join-request count" form the notifications change `feat/attention-interface`. `db0e2497` is its backend: `recent_updates` in both `/home` answers (`backend/internal/api/home_routes.go`, `schemas/notifications.go`, `services/notifications/inbox.go`), migration `00049_lesson_moved_at.sql` and `moved` on calendar items, cancelled lessons in `next_seven_days`, the join-request count, and the contract tests `attention_contracts_test.go`. `d4ce83af` is its frontend and documents: removes `features/notifications/` (bell, panel, page) and `e2e/notifications.spec.ts`/`notifications.ts`; adds `features/home/RecentUpdates.tsx` and `recentUpdateTexts.*`; renders Recent updates on Home (`HomePage.tsx`) and the Moved/Cancelled marks in `HomeLessons.tsx`/`LessonParts.tsx`; adds the Students count; and amends `pilot-scenarios.md` (17 lines: scenarios 1 and 2, scenario 4 step 1, the FR-13 coverage row) with their suites. The pilot scenario amendments therefore belong to the notifications change, not to R4b; R4b keeps them passing.

**Home today.**

| Fact | Source |
|---|---|
| Home's main column: refetch notice, tutor filter (two or more tutors), then next lesson, To do, Recently checked; side column: Next seven days, My tutors, Recent updates | `frontend/src/features/home/HomePage.tsx:161–217` |
| The side column's accessible name is the global key `home.aside`, "This week and my tutors" / "Неделя и мои репетиторы", passed as `PageColumns`'s required `asideLabel` string | `HomePage.tsx:162`; `frontend/src/lib/i18n/en.ts:86`, `ru.ts:91`; `frontend/src/components/ui/PageColumns.tsx:11`, `:22` |
| Today's side column instead renders its own `aside` whose `aria-label` is a lazy key, set only once the texts load | `frontend/src/features/home/TodayPage.tsx:87–91` |
| `PageColumns` puts the columns side by side from the `wide` breakpoint (1280 px) with a 300 px side column; Today alone uses 1024 px | `PageColumns.tsx:17`; `frontend/src/styles.css:22`, `:66`; `knowledge/design/web/tokens.md:44`; `pages.md:103` |
| The tutor filter: refusal, unknown value without a read, failed new choice, all handled in `HomePage`; a fourth tutor turns its segments into a select | `HomePage.tsx:102–141`; `pages.md:534–535`; `frontend/src/features/home/TutorFilter.test.tsx:149` |
| On refusal or a failed new choice, Next seven days is hidden while My tutors and Recent updates stay | `HomePage.tsx:208–215`; `pages.md:515` |
| The next lesson is rendered as a one-item `LessonList` whose `rowAction` is `NextLessonJoin`; the row is one `Link` to `/lessons/{id}` with, in order, when, title, audience, tutor, status and Moved; `LessonList` passes no heading for the next lesson, so the removal hook falls back to the page heading | `frontend/src/features/home/HomeLessons.tsx:93–125`; `frontend/src/features/schedule/LessonList.tsx:58–95`; `frontend/src/components/ui/liveRows.ts:119` (`replacementInList() ?? pageHeading()`); `pages.md:523` |
| `NextLessonJoin` reads `GET /lessons/{id}` under `lessonKey` only in the window or live, shows the load failure when the first read fails, and renders `JoinControl` keyed by the lesson id with its default `filled` emphasis | `HomeLessons.tsx:28–66`; `frontend/src/features/schedule/JoinControl.tsx:33`, `:101–102` (`data-part="join"`, `data-emphasis`) |
| A student gets Join only while `live` with `room_open`; inside the window, or live with a closed room, "The room opens when your tutor joins" | `frontend/src/features/schedule/roomState.ts:30–43` |
| Today's lead panel passes `room_open: live` to `JoinControl`, a tutor-side shortcut that must not be reused for a student | `frontend/src/features/home/LeadLesson.tsx:118` |
| Today's lead state line: "{m} min left" only while the server status is `live`, else "Starts at" / "Started at"; its clock `useTodayClock(lessons)` restarts its effect whenever the `lessons` array identity changes and schedules an immediate `refresh` that sets state | `LeadLesson.tsx:13–38`, `:85–91` |
| No-tutor state: the code entry's `SubmitButton` uses `primaryButtonClass` (filled) | `frontend/src/features/tutors/CodeEntry.tsx:106`; `frontend/src/components/ui/Form.tsx:230–240` |
| `Avatar` with `avatarId` null renders a `span` with the first grapheme and the palette tint, or a neutral tint without a colour; it renders an `img` only for a non-null `avatarId` | `frontend/src/components/ui/Avatar.tsx:14–50` |
| Home refetches `/home` at the next lesson's `ends_at` with bounded retries | `HomeLessons.tsx:107`; `frontend/src/features/home/refetchAt.ts:36–50`; `pages.md:536` |
| Next seven days keeps cancelled lessons until their start, with marks | `HomeLessons.tsx:24–26`, `:127–161`; `pages.md:513` |
| To do: up to five rows, title link (`data-row-link`), reclaim cue, tutor, state word, deadline with `relativeHint`, and an action "Start" for `not_started` else "Continue" (so `returned` shows "Continue"), named for screen readers by the title | `frontend/src/features/home/TodoPanel.tsx:37–73` |
| To do's "All homework, {count} to do" counts across tutors and links to `/homework` without the filter | `TodoPanel.tsx:94–100`; `knowledge/specs/api.md:309`, `:319` |
| To do and Recently checked use the shared removal hook with the panel heading as fallback | `TodoPanel.tsx:82–87`; `frontend/src/features/home/CheckedPanel.tsx:71–76` |
| Recently checked: title link, "New" badge (`role="img"`, name "New feedback") from `feedback_new`, reclaim cue, tutor, checked date, `feedback_excerpt` as `dir="auto"` text, corrected-file line; no points | `CheckedPanel.tsx:18–64`; `knowledge/specs/homework.md:358`; `pages.md:537` |
| Home sends no `feedback-seen`; only the assignment page does | `pages.md:537`; `docs/threat-model.md:588` |
| Both panels and the empty next lesson wait for the lazy `homeworkPanels` texts; the panel texts' keys `start`, `continue`, `startsAt`, `startedAt`, `minutesLeft`, `states.returned` exist | `TodoPanel.tsx:125–129`, `CheckedPanel.tsx:103–107`, `HomeLessons.tsx:80–91`; `frontend/src/features/home/panelTexts.en.ts:1–49` |
| The student `/home` answer has no `unread_channels` (tutor-only) | `backend/internal/schemas/home.go:87–97`; `api.md:301`, `:306–315` |
| Recent updates: at most ten, 14 days, no read state, ignores `?tutor=` | `api.md:316`; `knowledge/specs/notifications.md:70–` |
| A student already linked to a tutor cannot send that tutor another join request (`409 already_linked`) | `api.md:130` |
| The e2e helper `seedStudentThroughCode` links a student by code with `enterTutorCode` (exported), `tutorCodeWith` and `acceptRequestOf` (module-private) | `frontend/e2e/tutoring.ts:202`, `:288`, `:451`, `:465–475` |
| `relativeHint` rounds elapsed seconds to minutes, hours or days | `frontend/src/lib/format/relative.ts:8–19` |
| Its deadline consumers: Home To do, and the student `DeadlineHint` used by the Homework list, the assignment page and the lesson page's work; the tutor's `LessonIssues` and a private copy in `IssueParts.tsx` | `TodoPanel.tsx:60`; `frontend/src/features/assignment/parts.tsx:45–62` (used at `HomeworkPage.tsx:125`, `AssignmentPage.tsx:712`, `LessonWork.tsx:27`); `features/homework/LessonIssues.tsx:31`; `features/homework/IssueParts.tsx:93–118` |
| Today's Needs attention already counts calendar days in the account's timezone, inline | `frontend/src/features/home/NeedsAttention.tsx:87–88`, `:138–145` |
| Calendar primitives exist: `localDateOf(instant, timeZone)` and `daysBetween(from, to)` | `frontend/src/lib/time/localDates.ts:78`, `:130` |
| Work lists refresh their clock every 60 s | `frontend/src/features/assignment/parts.tsx:17–30` |
| The fake server's clock starts at 2026-11-01T00:00Z (03:00 in Moscow, the fake accounts' timezone); the manual scheduler exposes `pendingDelays()` | `frontend/src/lib/api/fakeTransport.ts:819`, `:1194–1196`, `:2511`, `:2548` |
| Home is a lazy route; feature text shapes come from the English catalogue | `frontend/src/routes/router.tsx:46`; `frontend/src/lib/i18n/resources.ts:33` |
| `check:bundle` limits the entry with the largest language chunk to 184 KB gzip and the student Home's first load to 250 KB (NFR-2.4), and checks that no student page reaches tutor-only folders | `frontend/scripts/bundle-budget.ts:32`, `:94–97`, `:238–246`, `:364–371`; `docs/requirements/non-functional.md:20` |
| Last entry figure recorded in the repository: 177.1 KB of 184.0 KB, `frontend-checks` of change run 46281897497 at `af18670`; `r1b-panel-resizing.md:664` notes it is no longer current | `knowledge/plans/r8-settings.md:205`, `r5b-schedule-quick-create.md:253`, `r1b-panel-resizing.md:664` |
| Spec and code disagree: `pages.md:509` promises "time with a countdown when under an hour"; `HomeLessons.tsx` shows no countdown | resolved by D4 |

**Tests the change relies on or must keep passing.**

- `frontend/e2e/home.spec.ts`: the Home suite (`:136–`), notably "a student with two tutors sees each lesson on Home with its tutor label" (`:144`, whose `:155–156` read `region(page, 'Next lesson').getByRole('link')`), "a refused tutor value…" (`:202`), "cancelled lessons remain…" (`:247`, whose `:271` reads the panel's one link), "focus moves to the lesson that takes the place of a cancelled focused next lesson" (`:369`), "focus moves to the page heading when the filter disappears with focus on it" (`:472`), "Home makes only its listed requests" (`:499`), the markup test (`:570`), "Join on Home" (`:743–1017`), "Home stacks its panels in order with the tutor filter and Join at the full width and shows markup as text" (`:1027`, which asserts Join's width equals the Next lesson region's within 1 px), "an accepted request appears in Recent updates and opens My tutors" (`:1084`), "a moved lesson is marked in the next lesson and seven-day accessible names" (`:1100`, whose `:1120` matches the panel link's name with `/Moved practice.*Moved/`).
- `frontend/e2e/lesson-room.spec.ts:113` (`nextLessonOnHome(page).getByRole('link')`), `frontend/e2e/desktop-layout.spec.ts:777–830` (Home's side column follows the main column on a phone, full-width filter, 44 px targets), `frontend/e2e/assignment.spec.ts:837` and `:861` (To do focus after removal), `assignment.spec.ts:1698` (pilot-2 step 14, Recently checked on a phone), `frontend/e2e/schedule.spec.ts:2285` (pilot-3 step 4, Home's To do), `frontend/e2e/join-requests.spec.ts:579` (code sent from Home).
- `frontend/src/features/home/homePage.test.tsx` (harness `showHome` with `FakeAuthServer`, a manual scheduler and a memory router that registers `/home`, `:160–218`; `refetchHome`, `:220`; the live lesson fixture `liveLesson`, `:45–`), `RecentUpdates.test.tsx` (`:194` seven-day row focus), `TutorFilter.test.tsx`, `needsAttention.test.tsx` (`:443` "Due tomorrow:").
- Backend: `TestHomeScope` (`backend/internal/api/home_test.go`), `TestHomeTutorFilter`, `TestHomeUnconfirmedCaller`, `TestHomeAccessRecord` (`home_rules_test.go`), `TestRecentUpdatesListOnlyInformationalKindsOfTheLast14Days`, `TestRecentUpdatesStopAtTen`, `TestRecentUpdatesIgnoreTheStudentTutorFilter`, `TestRecentUpdatesHideHomeworkRowsOfAnUnreadableSubmission` (`attention_contracts_test.go`), `TestAnswerKeyContract` (`submission_contract_test.go`).

## Decisions

- **D1. Composition.** `Page` with the display heading "Главная" / "Home" and its summary, the confirmation/provisional notices and the tutor filter stay as they are. Main column: refetch notice, tutor filter, lead panel, To do, Recently checked. Side column: Recent updates, Next seven days, My tutors (D7). `PageColumns` and its 1280 px breakpoint stay; Today's 1024 px exception is not carried over (at 1024 px the rail frees width, but a 300 px side column would still squeeze the main column). DOM order equals reading and tab order; no CSS reordering. The mockup's greeting with the student's name and its "Время Москвы" note are not adopted (the stable heading is a focus target; times are already in the account's timezone).
- **D2. Lead panel structure.** Source is only `home.next_lesson`; the client selects nothing from `next_seven_days` and does not use `useLeadLesson`. `HomeLessons.tsx` replaces the one-item `LessonList` with a Home-local `LeadPanel` that mounts only when `next_lesson` is not null:
  - a `section` labelled by the unchanged "Next lesson" heading (outside the card);
  - a one-item `ul` whose `<li key={next.id}>`, with `data-row={next.id}` and `data-part="lead-card"`, **is the card** (Today's `rounded-lg border border-border bg-surface p-5`); its children, in order: exactly one `Link` to `/lessons/{id}` (a direct child, so `:scope > a` still finds it), then the state line `p` (D4), then `NextLessonJoin` (D3);
  - the `Link` holds, in order, an `aria-hidden="true"` wrapper around the `Avatar`, then the existing parts in today's order: `lessonWhen`, `LessonTitle`, audience label, `TutorLabel`, `LessonStatusWord`, `LessonMovedWord` (from `LessonList.tsx`/`LessonParts.tsx`), so the title stays before the status and Moved words and the accessible name keeps naming Cancelled/Moved (`home.spec.ts:1120`) and never changes by the minute;
  - the `Avatar` gets `name={item.tutor?.name ?? ''}`, `colour={item.tutor?.colour ?? null}` and `avatarId={null}`: initials in the tutor's colour, the neutral avatar when the item carries no tutor, never an `img`, no avatar read and no lookup in `home.tutors` by name;
  - the removal hook keeps today's fallback: `useFocusAfterRemovedRow(list, [id], ':scope > a', null)`, so a removed lead with no replacement sends focus to the page heading, as `pages.md:523` specifies;
  - shared `LessonList`, `LeadLesson`, `JoinControl` are not modified; a needed change to them sends the plan back to the owner.
- **D3. Join.** `NextLessonJoin` is unchanged: its own `lessonKey` query only in window/live, `room_open` from the detail read (never derived from `live`), the first-read failure, `key={item.id}`, default `filled` emphasis. Join sits inside the card as the `li`'s last child, after the state line, so a refetch, a phase change, a text load or a resize never changes its element type or ancestors (otherwise the held tab closes, T-25). "Full width on the phone" means Join's border box equals the card's content box (the card's `clientWidth` minus its computed left and right padding) within 1 px; criterion 2 measures exactly that.
- **D4. State line.** A `p` inside the card after the lesson link and before Join, outside the link, with Today's wording: "Начнётся в {time}" / "Starts at {time}" before start, "Начался в {time}" / "Started at {time}" when the start passed and the server status is not `live`, "Осталось {count} минут" / "{count} min left" while the server status is `live` before the scheduled end, and "Начался в {time}" / "Started at {time}" after it; there is no "Live now" wording, because `/home` no longer lists the lesson once its scheduled end has passed. Minute changes are silent (no live region) and keep focus. Time comes from `useTodayClock(lessons)` with a **stable** array: inside `LeadPanel`, `const lessons = useMemo((): readonly CalendarItem[] => [next], [next]);`, so the clock's effect restarts only when the item changes and its immediate `refresh` does not loop. The line renders only once `homeworkPanels` has loaded and renders nothing before; it never wraps Join. `pages.md:509`'s countdown sentence is replaced by this rule.
- **D5. To do actions.** Five server rows, their order, title link, reclaim cue, tutor label, state word and deadline stay. The action maps the status: `not_started` "Начать" / "Start", `draft` "Продолжить" / "Continue", `returned` "Исправить" / "Fix" (new key `homeworkPanels.fix`); every action opens `assignmentAddress(submission_id)` and keeps the screen-reader title (`sr-only` `dir="auto"`). The action is a `Link` styled with `quietButtonClass` (secondary, bordered, 44 px; item 6: no underlined action link), never filled. No whole-row overlay link. "All homework, {count} to do" keeps its cross-tutor count and filterless address; no count is added to the heading, because the count is not the filtered tutor's.
- **D6. Recently checked.** Only spacing and type change: five rows, date, excerpt as `dir="auto"` text, corrected-file line, reclaim cue, "New" with its name "New feedback", the results link, `data-row`/`data-row-link` and the removal hook stay. No points. Home never sends `feedback-seen`.
- **D7. Side column** and its name: Recent updates, Next seven days, My tutors. Shared `RecentUpdates` unchanged (no read state, no polling, server retention); it stays across tutors and on refusal. Next seven days keeps the lead lesson when the server lists it and offers no Join; cancelled/Moved marks, the 50 cap and frozen-roster visibility unchanged. The phone order follows (lead, To do, Recently checked, Recent updates, Next seven days, My tutors), which amends, for the order only, the `pages.md` "Phone, interface rework stage" bullet (`:540`); the phone design itself stays deferred to PHONE. The accessible name changes by value of the existing global key `home.aside`: "Последние события, неделя и мои репетиторы" / "Recent updates, this week and my tutors". It stays global because `PageColumns` needs the string before any lazy text loads. Fallback if the entry would exceed 184 KB: Today's pattern (`TodayPage.tsx:87–91`, an `aside` whose `aria-label` is a lazy key set once the texts load), which on Home means either its own `aside` or an opt-in optional `asideLabel` in `PageColumns`; either is a divergence from this plan put to the owner first.
- **D8. No unread block.** Home adds no unread list, preview or read. The shell's existing `/channels/unread` and `/assignments?status=todo&limit=1` reads stay.
- **D9. Calendar-day deadline hints.** New `calendarDayHint(instant: string, language: Language, timeZone: string, now: number): string` in `frontend/src/lib/format/relative.ts`: `daysBetween(localDateOf(now, timeZone), localDateOf(Date.parse(instant), timeZone))` formatted with `Intl.RelativeTimeFormat(localeOf(language), { numeric: 'auto' })` in `day` units ("сегодня", "завтра", "послезавтра", "вчера"; "today", "tomorrow", "in 2 days", "yesterday"). Consumers: Home's To do (`TodoPanel.tsx:60`, now passing `me.timezone`), the student `DeadlineHint` (`parts.tsx:45–62`), and Today's Needs attention deadlines (`NeedsAttention.tsx:138–145`, same output as today). `relativeHint` stays for elapsed times and is not changed; the tutor's deadline hints keep it and get a known-limitations row. The absolute date and time stay beside the hint; `null` keeps "Без срока" / "No deadline". The due-soon and overdue state words keep their absolute-time rules (`states.ts`). The hint follows the existing 60 s tick; an exact switch at midnight is not promised. A deadline a few hours ahead now reads "сегодня" instead of "через 3 часа", as on Today.
- **D10. Loads and refetch.** `Page` and its heading are never replaced. First-load failure, failed refetch with kept data, a new filter choice keeping the previous answer, a failed new choice, and the refusal with its unfiltered refetch behave as specified (`pages.md:534–536`). A lazy text load never unmounts Join or the side column. No new Retry path.
- **D11. Safe rendering.** Titles, names, labels and excerpts stay React text nodes isolated with `dir="auto"` or `bdi`; no new sentence interpolates a user-written value (the action's accessible name is the fixed word plus an isolated title, as today). Links come from typed identifiers. No raw HTML, storage key, analytics, external image or dependency.

## Owner decisions

Decided by the owner on 2026-11-30:

- Home gets no unread-messages block: no message preview and no new read (D8).
- The side column reads Recent updates, Next seven days, My tutors, as on Today; the phone order follows, amending the phone deferral in `pages.md` for the order only (D7).
- The lead lesson shows Today's state line, refreshed quietly every minute, in place of the countdown `pages.md:509` promised (D4).
- Every student deadline hint and Today's Needs attention use the shared calendar-day helper; the tutor's deadline hints get a known-limitations row carried into the finance stage (`FIN`) (D9).
- The next lesson stays in Next seven days, with no second Join (D7).

Decided by the owner on 2026-11-30 after the rendered-screen review:

- While the student has no tutor, My tutors with the code entry comes first in the side column; with a tutor, the order above stays (D7).
- The state line has no "Live now" wording: `/home` stops listing a live lesson at its scheduled end, so the wording could never show. A known-limitations row records that an overrunning live lesson leaves Home, carried into the finance stage; the `/home` contract change is a separate task (D4).
- Three earlier defects on the screens this change touches are fixed here: Recent updates rows show the global focus outline (no `outline-none`); My tutors' Messages link and every table's row link are 44 px tall below 1024 px (`max-desktop:` instead of `max-tablet:`, and the Library row icon's matching offset in `frontend/src/features/library/LibraryTable.tsx`); the tutor name breaks at word boundaries (`break-words` instead of `[overflow-wrap:anywhere]`).
- To do actions stack under the row on phones and sit at the row's end from 768 px, never shrinking; the row's text takes the full width on phones, and the tutor name is capped at its container's width, so a long unbroken title or name wraps instead of overflowing.

Revised by the owner's decision of 2026-11-30, after the change checks showed that following Fix from Home left focus on no element: the assignment page replaced its texts-loading page with the loaded one, so the heading that the route change had focused left the document. Criterion 7 stays. The assignment page's texts-loading placeholder hands focus to the loaded page's heading when it unmounts, as the lazy page's loading placeholder does, and only when focus was on its own heading; `AssignmentPage.test.tsx` › "focus on the heading while the texts load moves to the loaded page heading" asserts `document.activeElement`.

## Texts

New or changed keys only; every other text is kept from its catalogue. Visible names and titles stay isolated elements.

| Key or element | Русский | English | Section |
|---|---|---|---|
| `homeworkPanels.fix`, action of a returned To do row (with the title as hidden text) | Исправить | Fix | lazy `homeworkPanels` |
| `home.aside`, the side column's accessible name (changed value) | Последние события, неделя и мои репетиторы | Recent updates, this week and my tutors | global (needed before lazy texts) |
| Lead state line (reused keys `homeworkPanels.startsAt`, `startedAt`, `minutesLeft`) | Начнётся в {time} / Начался в {time} / Осталось {count} минут | Starts at {time} / Started at {time} / {count} min left | existing |
| Deadline hint examples (Intl, no catalogue key) | вчера / сегодня / завтра / послезавтра | yesterday / today / tomorrow / in 2 days | — |

Kept: "Следующий урок" / "Next lesson", "Нужно сделать" / "To do", "Недавно проверенные" / "Recently checked", "Делать нечего" / "Nothing to do", "Проверенных работ пока нет" / "Nothing checked yet", "Урок не запланирован" / "No lesson scheduled", "Последние события" / "Recent updates", Join, waiting ("Комната откроется, когда подключится репетитор" / "The room opens when your tutor joins"), refusal, "Новое" / "New", "Новый отзыв" / "New feedback", confirmation, no-tutor and pending-request texts.

## Contracts, documents and threat model

| File | Change (pending owner review) |
|---|---|
| `knowledge/design/web/pages.md` Home | A "Student Home redesign (R4b)" paragraph: composition (D1), lead card with its single link, state line and Join inside it (D2–D4, replacing `:509`'s countdown), at most one filled button (Join whenever shown), Fix (D5), Recently checked (D6), side-column order and name (D7), no unread block (D8), calendar-day hints (D9); the Computer layout (`:538`) and Phone (`:539`) bullets follow the new order; "Recent updates (side column, after My tutors…)" (`:515`) reworded to its new place; the "Phone, interface rework stage" bullet (`:540`) gains "except the order of the side-column blocks, which R4b changes" |
| `knowledge/design/web/states.md` | `homeworkPanels` table: row actions "Start / Continue / Fix" — "Начать / Продолжить / Исправить"; Home pages: `home.aside` value; a sentence that student deadline hints count calendar days in the account's timezone |
| `docs/threat-model.md` T-14 and status line | After the existing Home sentence, rendering only: "The student Home redesign (R4b) renders the lead lesson card, To do, Recently checked, Recent updates and My tutors as fixed catalogue text beside titles, tutor names and feedback excerpts isolated as text, and the lead's initials avatar as text with no image (`frontend/e2e/home.spec.ts`, the markup test; 2026-11-30, pending owner review)." |
| `docs/threat-model.md:588`, the F1 home-pages paragraph | Half-sentence after "…feedback excerpts from `GET /home` render as text (T-14; …)": "; the R4b redesign adds no points (T-30; `frontend/src/features/home/homePage.test.tsx`, "marks only new feedback in Recently checked, with no points"), no `feedback-seen` write on Home (T-30; `frontend/e2e/home.spec.ts`, "opening Home with new feedback shows the badge and sends no feedback-seen write") and no message read or preview (T-18; `frontend/e2e/home.spec.ts`, "Home makes only its listed requests"); 2026-11-30, pending owner review" |
| `knowledge/reviews/slice-10-known-limitations.md:188` | Resolved: the commit, the unit cases of criterion 11 and the component tests of criterion 12 ("a To do deadline 44 hours ahead on the next Moscow date reads tomorrow" and its `DeadlineHint` twin), with the browser test of criterion 12 as the wiring check; a new row for the tutor's deadline hints (`LessonIssues.tsx`, the private copy in `IssueParts.tsx`), carried into FIN |
| `knowledge/plans/r4b-student-home.md` | This plan |

`docs/` wording is limited to the T-14 sentence, the F1 half-sentence and the status line, each marked pending owner review. Unchanged: `api.md`, `notifications.md`, `homework.md`, `schedule.md`, `navigation.md`, `tokens.md`, `pilot-scenarios.md`, `docs/requirements/`. T-25 needs no wording: its design slice step D6 sentence already covers Join on Home, and criteria 5 and 6 prove it still holds.

## Verification tier and security trigger

**Standard tier. Security trigger met**, as the `ui-rework.md` row states: the change re-renders the scoped `/home` answer (T-5, T-6, T-44), restyles actionable controls (Join, work actions) and untrusted content (T-14), and moves the rows that live refetches remove (focus, held tabs). Not trivial; not a slice review. Readiness: one fresh standard reviewer and one fresh security-profile reviewer over the complete diff, plus the frontend Rendered-screen review section.

**Threats.**

- **T-5 / T-6** examined, not affected: no new read; the tutor filter, its refusal and its never-repeated value are unchanged (criterion 13, `TestHomeTutorFilter`, `TestHomeScope`).
- **T-9 / T-30** examined, not affected: no field added; no points; Home sends no `feedback-seen` (criteria 8 and 14, `TestAnswerKeyContract`).
- **T-14** affected: new markup around user text; amendment above; markup test (criterion 9).
- **T-18** examined, not affected: no message read or preview (criterion 10).
- **T-21 / T-25 / T-29** examined: Join gate (criterion 6), held-tab lifecycle (criterion 5), frozen-roster refusal, account change and live refetch unchanged (existing Join on Home tests); the clock cannot loop requests (criterion 5b).
- **T-44** examined, not affected: unconfirmed and provisional states unchanged (existing tests).
- **T-19 / T-37** not affected: no logging, storage, outbound call or dependency.
- **T-34** not affected. **T-41** not affected: no agent configuration or verification policy change.

## Use of the reference study

The study (`ui-reference-today-and-home-2026-11-27.md`, checked 2026-11-27; not re-checked here, so no current product behaviour is claimed) is used as follows:

| Study point | R4b adopts | OVC differs |
|---|---|---|
| Lesson and Join lead the page (Preply, source 11) | One lead panel; Join the only filled button whenever shown | OVC's own window, `room_open` gate and new tab; no lobby or presence (item 13) |
| Capped, computed work lists (Classroom Due soon and To-do, sources 1, 5) | Five To do rows with a clear next action per status | Server caps and empty states stay; empty panels are not hidden |
| Separate "what needs me" from "what happened" (Linear, sources 8, 9) | To do and Recently checked apart from Recent updates | No triage verbs |
| Short expiring history (Teams, GitHub, sources 16, 17) | Recent updates kept as merged, 14 days, no read state | — |
| Counts on objects (Teams, Telegram, sources 18, 19) | Messages keeps its sidebar count | No unread block on Home (D8) |
| Open points "lead in the next seven days" and "countdown without presence" | The lead stays in Next seven days (D7); the state line (D4) | "Репетитор уже в комнате" and message previews are not adopted |

From the mockup R4b adopts the lead card, compact work rows with Start / Continue / Fix and the side-column order; it drops named presence, the unread preview, the greeting with a name, Moved/Cancelled as history rows (they are lesson marks) and the omission of Recently checked and My tutors.

## Acceptance criteria

Each criterion names its test; each test follows Arrange–Act–Assert in three blank-line-separated phases with one Act; no mocks; focus moves are asserted with `toBeFocused` (Playwright) or `document.activeElement` (component tests).

1. `home.spec.ts` › "Home keeps the lead lesson, To do and Recently checked in the main column and Recent updates, Next seven days and My tutors beside it": at 1280 px, the side column's top is level with the main column's and its boxes are in that order; DOM order equals visual order; the `aside` is named "Recent updates, this week and my tutors". Act: `openHome`. Plus `home.spec.ts` › "a student with no tutor sees My tutors with the code entry first in the side column": a student with no relationship at 1280 px; Act: `openHome`; Assert: the side column's headings read My tutors, Recent updates, Next seven days.
2. `home.spec.ts` › "Home stacks its panels in order with the tutor filter and Join at the full width and shows markup as text" (`:1027`), updated: `panels` gains `region(page, 'Recent updates')` after Recently checked; `nextLessonWidth` is replaced by the lead card's content width (`[data-part="lead-card"]`'s `clientWidth` minus its computed `padding-left` and `padding-right`, read with `evaluate`), and Join's width must equal it within 1 px (D3); every other assertion unchanged. `desktop-layout.spec.ts:796` stays green unchanged.
3. `home.spec.ts` › "the lead lesson card shows the tutor, title, time range and state with one link to the lesson": exactly one `link` in `region(page, 'Next lesson')`, its name containing title and tutor, with the title before any status word; the state line, outside the link, reads "Starts at {time}". Act: `openHome`. The panel's one-link reads at `:155–156`, `:271`, `:390`, `:1120` and `lesson-room.spec.ts:113` stay green unchanged.
4. `home.spec.ts` › "Join is the only filled button on Home and Next seven days offers no second Join": Arrange a student with two tutors (so the filter's buttons are in `main`), a lesson of one tutor that the tutor has joined (live, room open), listed in Next seven days; Act: `openHome`; Assert: `main.locator('a.bg-accent, button.bg-accent')` has count 1 and that element lies inside `[data-part="join"][data-emphasis="filled"]`, and `region(page, 'Next seven days').getByRole('button')` has count 0 while its list holds the lead's row.
5. `homePage.test.tsx` › "a live lead's minutes left drop by one after a minute while a held Join tab stays open and keeps focus": Arrange `showHome()` with the live `liveLesson` (server status `live`, room open), press Join with paused lesson writes as at `:313`, read the state line's count; Act: advance the manual scheduler by 60 s; Assert: the line reads one minute fewer, the tab is not closed, `document.activeElement` is the same button. Existing "Join on Home" tests (`home.spec.ts:751`, `:802`, `:823`, `:851`, `:888`, `:927`, `:959`) and `homePage.test.tsx:313` pass unchanged.

   5b. `homePage.test.tsx` › "the lead clock advancing one minute reads /home and the lesson at most once each and keeps focus": Arrange `showHome()` with a next lesson, record the fake transport's requests after the first render, focus the lead link; Act: advance the manual scheduler by 60 s; Assert: at most one further `GET /home` and at most one further `GET /lessons/{id}` were recorded, `expect(shown.scheduler.pendingDelays()).not.toContain(0)`, and `document.activeElement` is the same link (D4's stable array).
6. `homePage.test.tsx` › "a live next lesson with a closed room shows the waiting text and no Join": Arrange the fake with `next_lesson.status = 'live'` and the lesson detail `room_open: false`; Act: render Home; Assert: "Next lesson" holds no button named "Join" and shows "The room opens when your tutor joins".
7. `home.spec.ts` › "Fix on a returned assignment opens its assignment page with the heading focused": Arrange issues and returns a submission through the API; Act: click the link named "Fix {title}"; Assert: URL `/homework/{submissionId}` and the page's `h1` `toBeFocused`. Plus `homePage.test.tsx` › "To do offers Start, Continue and Fix by status, each named with its title" (one render as Act, three rows asserted; Testing Library role queries with full-string or RegExp names, never `exact`). Existing `assignment.spec.ts:837` and `:861` pass unchanged.
8. `home.spec.ts` › "opening Home with new feedback shows the badge and sends no feedback-seen write": Arrange issues, answers and submits a submission and publishes a review with feedback through the API (as `:1027` arranges), and installs a request recorder; Act: `openHome`; Assert: the "New feedback" badge (`getByRole('img', { name: 'New feedback' })`) is visible in Recently checked, and only then that the recorder holds no `POST …/feedback-seen`. Existing `homePage.test.tsx:440–458` passes.
9. Existing markup test (`home.spec.ts:570`) passes with added Arrange and assertions. Arrange adds a third tutor with a markup name, linked to the student by code through a new exported helper in `frontend/e2e/tutoring.ts` built from `enterTutorCode`, `tutorCodeWith` and `acceptRequestOf` (as `seedStudentThroughCode` does; a join request to an already linked tutor is refused with `409 already_linked`), so Recent updates holds the accepted request labelled by that name. Assert that the lead link and the To do action's hidden title contain the markup title as text, that the Recent updates and My tutors regions contain that tutor's markup name as text (each in an isolated text node), that the tutor filter still renders as segments with three tutors, that the lead card's avatar contains no `img`, and that `main` holds no `img` or `b`. The T-14 sentence claims no more than this test proves.
10. Existing "Home makes only its listed requests" (`:499`) passes unchanged (no message read, no new route).
11. `frontend/src/lib/format/relative.test.ts` (new): `test.each` over cases, each with fixed `instant`, `now`, `timeZone`, `language` and one call as Act: "thirty hours ahead across two local dates is the day after tomorrow" (Moscow, RU "послезавтра", EN "in 2 days"), "a later hour of the same local date is today", "the previous local date is yesterday", "a deadline across a month and a year boundary", "a 23-hour day still counts one calendar day" and "a 25-hour day still counts one calendar day" (America/New_York, both 2026 DST changes), "the same instant counts different days in Moscow and New York".
12. Discriminating component tests at the fake's fixed clock (2026-11-01T00:00Z, 03:00 in Moscow): `homePage.test.tsx` › "a To do deadline 44 hours ahead on the next Moscow date reads tomorrow" (Arrange a `not_started` row with `deadline_at` `2026-11-02T20:00:00Z`, 23:00 in Moscow; Act: render Home; Assert: the row contains "(tomorrow)", where the rounding of elapsed time gave "(in 2 days)"), and `frontend/src/features/assignment/DeadlineHint.test.tsx` (new) › "a deadline 44 hours ahead on the next Moscow date reads tomorrow" (Act: render `DeadlineHint` with that deadline and `now` inside a memory router that registers its route, under the signed-in session of a Moscow account; same assertion). Wiring checks in the browser: `home.spec.ts` › "a To do deadline two Moscow dates ahead reads in 2 days" (Arrange work whose deadline is 12:00 Moscow time on `addDays(localDate(now, 'Europe/Moscow'), 2)`; Act: `openHome`; Assert: the row contains "(in 2 days)") and `assignment.spec.ts` › "a Homework list deadline two Moscow dates ahead reads in 2 days" (same arrangement; Act: open `/homework`). `needsAttention.test.tsx:443` ("Due tomorrow:") passes unchanged.
13. Existing filter tests pass (`home.spec.ts:164`, `:184`, `:472`; `homePage.test.tsx:292–438`; `RecentUpdates.test.tsx`; `TutorFilter.test.tsx`), and `home.spec.ts:202` gains, inside its existing loop, a record of `region(page, 'Recent updates')` being visible for each refused value, asserted beside the existing `shown` checks (the refused value stays absent).
14. Backend contract tests unchanged and passing (deferred to the merge gate unless the dispatch runs them): `TestAnswerKeyContract`, `TestHomeScope`, `TestHomeTutorFilter`, `TestHomeUnconfirmedCaller`, `TestHomeAccessRecord`, `TestRecentUpdatesListOnlyInformationalKindsOfTheLast14Days`, `TestRecentUpdatesStopAtTen`, `TestRecentUpdatesIgnoreTheStudentTutorFilter`, `TestRecentUpdatesHideHomeworkRowsOfAnUnreadableSubmission`.
15. `pnpm check:bundle` passes: entry at most 184 KB, the student Home first load at most 250 KB, no student page reaches `src/features/review/` or `src/features/homework/`; the readiness report quotes the before and after lines.
16. The pilot suites touching Home pass unchanged: `schedule.spec.ts:2285` (pilot-3 step 4) and `assignment.spec.ts:1698` (pilot-2 step 14), with every pilot suite in the full `e2e` run.
17. The `change` dispatch passes (`frontend-checks`, `docs-checks`, all 12 `e2e` shards, all 3 `backend-tests` shards, `backend-checks`), and the Rendered-screen review below is in the readiness report with every finding resolved.

## Focus moves and their tests

| Event | Focus goes to | Test |
|---|---|---|
| A cancellation replaces the focused lead lesson | the replacement lesson's link | existing `home.spec.ts:369` (`toBeFocused`) |
| The focused lead goes with no replacement | the page heading (fallback unchanged, D2) | existing rule `pages.md:523`, `liveRows.ts:119`; covered by `liveRows.test.tsx` |
| The focused lead's Join ends or is refused (`not_found`) | the page heading | existing `home.spec.ts:888`, `:927`; `JoinControl.test.tsx` |
| The state line changes minute | stays on Join / on the lead link | criteria 5 and 5b (`document.activeElement`) |
| A focused To do row goes / the last one goes | the replacement row's link / the To do heading | existing `assignment.spec.ts:837`, `:861` |
| A focused Next seven days row goes | shared rule, heading when empty | existing `RecentUpdates.test.tsx:194` |
| A focused Recent update goes or loses its link | shared rule / its own row | existing `RecentUpdates.test.tsx:99–193` |
| The tutor filter disappears with focus | the page heading | existing `home.spec.ts:472` |
| A tutor is chosen | the pressed choice keeps focus | existing `homePage.test.tsx:389` |
| A code is sent from Home | the pending-request notice | existing `join-requests.spec.ts:579` |
| Fix (or Start, Continue) is followed | the assignment page's heading, kept while the page's texts load | criterion 7 (`toBeFocused`) and `AssignmentPage.test.tsx` › "focus on the heading while the texts load moves to the loaded page heading" (`document.activeElement`) |

R4b adds no dialog. Recently checked rows only restyle; their removal keeps the shared hook (`liveRows.test.tsx`).

## Implementation and test constraints

- Explicit return types on every function, including callbacks passed as object properties (`onChoose`, `queryFn`), `useMemo` factories (`(): readonly CalendarItem[] => [next]`), `map` callbacks returning elements and test helpers.
- Arrays or objects passed to hooks with effect dependencies (`useTodayClock`) are memoised; a fresh literal per render restarts the effect and, with `useTodayClock`'s immediate `schedule(0, refresh)`, loops renders on a zero-delay timer.
- Optional chains and conditions only where the type is nullable (`item.tutor` is `| null`; `next_lesson` is `CalendarItem | null`); prefer optional chaining over `a && a.b`.
- `exactOptionalPropertyTypes`: an optional prop is omitted, never passed as `undefined` (for example `emphasis` is left off `JoinControl`, as today).
- Testing Library queries use role and a RegExp or full string name, never the `exact` option (Playwright's `exact: true` stays allowed and is already used in `home.spec.ts`).
- One `expectFailure` entry per expected failure in a test; never two identical entries.
- Tailwind classes are never glued to a template expression: a space separates a literal class from an interpolated one, and whole class literals are used (`check:classes`).
- No `showModal` in component tests (jsdom lacks it); no dialog is added anyway.
- Component tests render through a memory router that registers the rendered route (`/home` for Home, the Homework route for `DeadlineHint`); a navigation's destination is tested in Playwright, or the test router registers the destination route.
- No comments, docstrings or lint suppressions; no copied mockup HTML or inline styles; no weakened assertion or raised budget.

## Files and order of work

1. `frontend/src/lib/format/relative.ts` (`calendarDayHint`) and new `relative.test.ts` (criterion 11).
2. `frontend/src/features/home/TodoPanel.tsx` (actions, Fix, quiet buttons, `calendarDayHint`), `panelTexts.en.ts`, `panelTexts.ru.ts` (`fix`); `frontend/src/features/assignment/parts.tsx` (`DeadlineHint`) and new `DeadlineHint.test.tsx`; `frontend/src/features/assignment/AssignmentPage.tsx` (texts-loading placeholder hands focus to the loaded heading) and `AssignmentPage.test.tsx`; `frontend/src/features/home/RecentUpdates.tsx` (row focus outline), `frontend/src/features/tutors/TutorList.tsx` and `frontend/src/components/ui/DataTable.tsx` (44 px targets below 1024 px), the tutor name in `frontend/src/features/assignment/parts.tsx` (`break-words`); `frontend/src/features/home/NeedsAttention.tsx` (helper, same output).
3. `frontend/src/features/home/HomeLessons.tsx` (`LeadPanel`, state line, unchanged `NextLessonJoin`), `CheckedPanel.tsx` (density), `HomePage.tsx` (side-column order), `frontend/src/lib/i18n/en.ts`, `ru.ts` (`home.aside` value).
4. Tests: `frontend/src/features/home/homePage.test.tsx`, `frontend/e2e/home.spec.ts`, `frontend/e2e/assignment.spec.ts` (criterion 12), `frontend/e2e/tutoring.ts` (the exported linking helper of criterion 9); locator-only updates elsewhere if a spec addresses the moved elements.
5. Documents: `knowledge/design/web/pages.md`, `states.md`, `docs/threat-model.md` (T-14, `:588`, status line), `knowledge/reviews/slice-10-known-limitations.md`, this plan.
6. Writing formatters only on the laptop (`prettier --write` on TypeScript; Markdown edited by hand); rendered-screen review on the local stack in a coordinator slot; fixes.
7. One commit; push the branch in the exact allowed form; `change` dispatch of every job; standard and security readiness reviewers; after-fix rules for findings; the coordinator gates and merges.

## Rendered-screen review

Built-in browser, local stack through `tools/dev-env.sh`, synthetic accounts only, never during a gate or e2e run; processes stopped afterwards; screenshots in the session's scratch folder only; no remote design service. Role: student (Today as tutor for the regression rows). Russian; widths 1280, 800 and 360 px, plus 1024 px with the rail for the column boundary; light and dark.

| Screen | States |
|---|---|
| Home lead card | before the window, window (waiting), live with open room, live with closed room, after scheduled end, cancelled replacement, no next lesson, detail-read failure |
| Home To do / Recently checked | not started, draft, returned (Fix), due soon, overdue, no deadline, reclaim cue; checked with excerpt, New, corrected file; both empty |
| Home states | no tutor (the code entry's filled button is the only filled one), pending request, provisional, reclaim_pending, refused filter, failed new choice, first load and failure, failed refetch, lazy texts loading |
| Home side column | Recent updates filled and empty with a plain row, Next seven days with Cancelled and Moved, My tutors; long Russian and right-to-left names |
| Other student pages | Homework list, an assignment page and a lesson page's work, deadline hints only |
| Today (regression) | Needs attention deadlines and the lead panel |

Checked: every action does what its label says; one focal panel and at most one filled button; Join at the card's content width on the phone; no clipping, overflow or letter-by-letter wrap; 44 px targets below 1024 px; visible focus. Skill: `ui-design-review:ui-review`, or `design:design-critique` with `design:accessibility-review`; if none is installed the review is `blocked`, never passed. The readiness report carries the table of screen and state, role, width and theme, skill, finding and resolution.

## Observability

Frontend only: no new event, log or diagnostic, no new request (criterion 5b bounds the clock's reads). The `/home` access record keeps the role and part counts only (`TestHomeAccessRecord`); Join keeps its existing rule that the join address never reaches the query cache, storage, history or diagnostics (T-25 sentence, `JoinControl.test.tsx`). No titles, feedback, deadlines or filter values are logged.

## Bundle

New code and texts live in Home's lazy chunk and the lazy `homeworkPanels` section, except the changed value of the global `home.aside` (a few bytes in each language chunk) and `calendarDayHint` in `lib/format/relative.ts`, whose chunk placement the build decides. The last entry figure recorded in the repository is 177.1 KB of 184.0 KB (`frontend-checks` of change run 46281897497 at `af18670`, quoted in `r8-settings.md:205` and `r5b-schedule-quick-create.md:253`); later merges changed the entry graph (`r1b-panel-resizing.md:664`), so the current figure at `df5c181c` is unknown and is measured in R4b's `change` run, before and after (criterion 15). If the entry would exceed 184 KB, D7's fallback (Today's lazy `aria-label`, `TodayPage.tsx:87–91`) is proposed to the owner; if Home would exceed 250 KB, the scope shrinks. A budget change is a separate owner decision.

## Change checks

The diff touches `frontend/` source, `frontend/e2e/` and Markdown, so by `docs/development.md` (change-check table) it needs `frontend-checks`, `docs-checks`, all 12 `e2e` shards, all 3 `backend-tests` shards (test-control start-up and absence tests) and `backend-checks` (Gitleaks): a `change` dispatch of every job. A failing e2e test outside the change follows ADR-0018's rules.

**Expected e2e growth:** six new Playwright tests in `home.spec.ts` (criteria 1, 3, 4, 7, 8 and 12) and one in `assignment.spec.ts` (criterion 12), each one sign-in and one page load like the existing Home tests, and added assertions in three existing tests (`:202`, `:570`, `:1027`); every project of `frontend/playwright.config.ts` runs them. No time figure is projected here; the `change` run's `e2e` job execution time is compared with ADR-0026's CI check budget, and an overrun goes to the owner as a multiple-choice question.

## Known limitations

- Row 188 (`slice-10-known-limitations.md:188`): resolved by R4b for every student page and Today, citing the tests of criteria 11 and 12.
- New row: the tutor's deadline hints (`LessonIssues.tsx`, the private copy in `IssueParts.tsx`) still round elapsed time, carried into FIN.
- Row 185 (remembered focus after a click on empty space, Today and Home): unchanged, stays open for FIN; R4b does not touch the shared hook.
- Rows 186 and 187 are Today-only and stay as they are.
- No `rerun`, `after-fix`, `fallback` or `harness` row exists for R4b; none is expected before its first `change` run.

## Risks

- **Held Join tab:** any change of Join's element type or ancestors across a refetch, phase change, text load or resize closes the pending tab; D3 fixes the structure and criterion 5 tests it.
- **Render loop:** a fresh array passed to `useTodayClock` loops renders on a zero-delay timer; D4 memoises it and criterion 5b bounds the reads and checks that no zero-delay timer stays pending.
- **One link per panel:** `home.spec.ts:155–156`, `:271`, `:390`, `:1120` and `lesson-room.spec.ts:113` call `getByRole('link')` on the panel; a second link breaks them and the focus rule (D2).
- **Accessible name order:** the avatar initial must stay `aria-hidden` and the title before status and Moved (`:1120`).
- **Filter semantics:** the cross-tutor To do count and Recent updates must not look filtered; no count in headings (D5, D7).
- **Hours become days:** under D9 a deadline three hours ahead reads "сегодня"; the absolute time stays beside it, and the due-soon word still marks urgency.
- **Phone density:** compact rows must keep 44 px targets and long Russian titles (rendered review at 360 px); Join narrows by the card's padding (D3, criterion 2).
- **Entry budget:** the global `home.aside` value grows the entry slightly; criterion 15 and D7's fallback.
- **Scope:** the deadline helper adds three student screens to the rendered review and one e2e test; the state line adds a minute timer to Home.
