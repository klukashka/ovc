# Task plan: R5b, the schedule's quick-create popover (`feat/redesign-schedule-quick-create`)

Status: approved by the owner on 2026-11-29; implemented in the change `feat/redesign-schedule-quick-create` (row R5b of the interface rework plan). Statements that this change adds to knowledge/ design documents stay pending owner review.

## Sources

Facts are checked at `db7725c`; they also hold at `main` `e54b3ad`, which differs from `db7725c` only in `frontend/e2e/lesson-room.spec.ts`, `frontend/e2e/room-record.ts` and the known-limitations file, none of them used here.

- **Umbrella plan** `knowledge/plans/redesign.md`:
  - section 3, item 12 (`:51`: List and a quick-create popover with audience, title, duration and More options carrying the values to New lesson; amends U2's slot decision; New lesson stays the full form) and item 16 (`:55`: one primary action; explicit decisions override drawings);
  - section 4, the New lesson row (`:125`);
  - section 6, the contracts row "R5 schedule" (`:166`: `pages.md` Schedule and New lesson, `states.md`, `schedule.md`; T-5/T-6; T-18 none; existing events and timezone authority stay; no client-side permission decisions);
  - section 7, "R5" (`:241`–`:246`): acceptance "A free slot opens the popover with audience/title/duration; assert open focus, full validation, More options value transfer and focus, and creation refusal displayed inside the popover. Escape and outside click return focus to the slot's lesson or toolbar as specified in the amended contract; successful creation follows its specified focus destination. The server validates audience scope and every creation rule, including after live access changes"; the split sentence (`:246`) "R5b meets the trigger".
- **`knowledge/plans/ui-rework.md`** section 7, row R5b (`:212`): trigger "met: lesson creation, T-5/T-6 audience scope", depends on R5a, added by the twentieth version of that plan. R5a merged at `82fc1df`.
- **Reference study** `knowledge/research/ui-reference-schedule-2026-11-27.md` (row RS-schedule, `ui-rework.md:195`), checked 2026-11-27, comparing Google Calendar, Microsoft Outlook, Preply and Teachworks from first-party sources. It covers the popover, so no new study is written in this change. Its open points (`:99`–`:111`) are answered by D1 to D12 and the owner decisions below. External behavior was not rechecked; the study's "Unverified" items stay unverified.
- **Mockup** `knowledge/design/web/prototype/redesign/schedule.html` (non-normative): a 324 px popover beside the selected slot, a dashed selection showing «20:00–21:00», heading «Новый урок», an icon close button «Закрыть создание урока», student, title prefilled with the student's name (not adopted), a duration select (60/45 min), then «Ещё параметры» (quiet, left) and «Создать» (primary, right).
- **Specifications:**
  - `knowledge/design/web/pages.md`: Schedule (`:107`), Week (`:112`, ending with the U2 slot rule "Clicking a free slot pre-fills "New lesson" … because the free slots are kept out of the Tab order and the accessibility tree"), Week targets (`:113`: the time grid only at 1024 px and wider with a fine pointer), New lesson page (`:123`: prefill kept in page memory bound to the account and lost on reload; `date` also in the address; focus rules; error summary), Overlap warning (`:131`), Interface rework stage desktop contracts (`:701`);
  - `knowledge/design/web/tokens.md`: elevation (`:40`), `scrim` "The dimmed page behind a modal overlay" (`:71`), dialog and form buttons (`:148`: primary first, on the left, then quiet Cancel), error summary (`:149`: more than three fields; "Forms of three fields or fewer show inline messages only"), long forms are pages (`:170`: New lesson and Issue are routes at every width, "so resizing never switches between a dialog and a page");
  - `knowledge/design/web/states.md`: schedule and lesson texts (`:20`–`:58`), "Lesson scheduled" (`:52`);
  - `knowledge/specs/schedule.md`: titles (`:80`: the New lesson page prefills «Lesson» / «Lesson {group}», never the card's display name, "which is the tutor's own and never reaches students"), scheduling limits and the refusal order of `POST /lessons` (`:85`–`:89`), local input converted by the server (`:105`), overlap response (`:195`);
  - `knowledge/specs/api.md:59` (a repeated `Idempotency-Key` returns the first result; the key is stored with the created row) and `:160` (`POST /lessons`: "a repeated key returns the first result in the same shape, read again, also when the body differs");
  - `docs/threat-model.md:65`, T-18: "The New lesson and Issue pages keep their presets (audience names, lesson titles and the lesson prefill) only in the page's memory for one visit, bound to the signed-in account"; the residual that `GET /api/v1/students` carries the typed search in its query string.
- **Code at `db7725c`** (`frontend/src/features/schedule/` unless stated):
  - `WeekGrid.tsx`: `SlotChosen = (date, start) => void` (`:13`); 30-minute slots (`:15`); each `DayColumn` (`:90`) is `overflow-x-auto overflow-y-hidden` and renders slot buttons with `tabIndex={-1}`, `aria-hidden="true"` and `data-slot="{date}T{HH:MM}"` (`:111`–`:121`), only when `onSlot` is not null;
  - `SchedulePage.tsx`: `CalendarBody` (`:193`) renders `WeekGrid` only for `view=week` with `timeGridQuery` (≥1024 px, fine pointer), otherwise `Agenda` or `MonthGrid`; `scheduleNewLessonOpener` (`:253`); `tutorCanSchedule` (`:284`) gates the header «Новый урок» (`:303`) and `onSlot` (`:368`); `openDialog(prefill)` (`:299`) calls `useOpenFormRoute(me.id)`; `useReturnFocus` (`:285`); `useLessonScheduled()` feeds a `LiveNotice` (`:262`, `:341`);
  - `newLesson.ts`: `LessonPrefill {date, start, audience?, durationMinutes?, weekdays?}`, `newLessonAddress(date?)`;
  - `components/ui/formRoute.ts`: presets live in module memory keyed by a visit identifier and bound to the account (`keptPreset`/`presetFor`); history state holds only `origin` and `visit`;
  - `NewLessonPage.tsx`: `defaultTitle` (`:49`); `lessonRefusal` (`:55`); `DurationPresets` 45/60/90 (`:44`, `:180`); `lessonBody` (`:267`); `serverFields` (`:296`: title, date, start, duration_minutes, weekdays, count, end_date, description); one `idempotencyKey` per form (`:339`), reused for «Schedule anyway»; `title`/`titleEdited` (`:342`–`:343`); `POST /api/v1/lessons` then `invalidateQueries(calendarKey)` (`:397`–`:401`); `useFeatureTexts('newLessonForm', …)` with `DelayedLoading`/`LoadFailed` while the texts load (`:668`–`:676`); `lessonPrefillOf` (`:607`), which accepts any number as `durationMinutes` and parses no title;
  - `api.ts:49`: `lessonDurationLimits = { minimum: 15, maximum: 240, step: 5 }`;
  - `lib/i18n/featureTexts.ts`: `useFeatureTexts` returns `{ready, pending, failed, retry}`; a loaded section is shared by every later consumer;
  - `AudiencePicker.tsx`: `GET /students?state=active` paged (`:121`), groups (`:129`), the search field rendered at once; choosing collapses to the name and a Change button, which takes focus;
  - `OverlapWarning.tsx`: an alert that takes focus on each new error; `components/ui/Form.tsx` `FormAlert` focuses itself (`:113`);
  - `components/ui/Dialog.tsx`: the shared `ModalDialog` (`showModal`, `busy` blocks Escape and close, focuses `initialFocus` once right after `showModal()`, `returnFocus`, full-screen below 768 px through `max-tablet:` classes); it does not close on a backdrop click; it is imported only by lazy feature chunks;
  - `styles.css` `@theme`: layout widths as `--container-*` tokens (`:62`–`:70`), `--color-scrim` (`:97`, `:132`);
  - `lib/time/timezoneCities.ts`: `cityOf` (genitive, `:12`) and `cityNameOf` (`:16`); Schedule shows no zone today;
  - texts: lazy section `newLessonForm` (`newLessonTexts.{ts,en.ts,ru.ts}`: `defaultTitle`, `defaultGroupTitle`, `durationPresets`, `minutes`, `submit` «Создать урок», `audienceRequired`, `audienceChanged`); language chunks `lib/i18n/{en,ru}.ts`: `schedule.newLesson`, `schedule.scheduled` «Урок запланирован», `newLesson.*` (`lessonTitle`, `titleHint`, `duration`, `audience`, `search`, `scheduleAnyway`, `tooMany`).
- **Tests at `db7725c`:**
  - `frontend/e2e/schedule.spec.ts`: "schedule › a free slot prefills New lesson" (`:477`), "schedule › New lesson opened from a free slot returns focus to New lesson on Back" (`:648`, which asserts `toBeFocused` in its Arrange), "schedule › at 16:00 the week of today opens an hour earlier…" (`:421`, the clock pattern: `control.advance` to `moscowInstant(date, '16:00')`, then `page.clock.install`), "pilot-3 › step 3 Pavel schedules a Monday lesson at 10:00 his time for Anna and issues her an assignment" (`:1495`, which clicks `[data-slot="{monday}T10:00"]` and creates the lesson on the full page);
  - backend, unchanged by this change: `lesson_visibility_test.go:406` `TestLessonRoutesDenyASecondTutorSharingTheStudent` (a second tutor sharing the student gets `404` for the first tutor's card and for the first tutor's group on `POST /lessons`, identical to a random identifier's answer); `lessons_test.go:126` `TestAudienceStatesAndTheRefusalOrder` (another tutor's card, discarded, invited, ended, reclaim-pending, archived group, refusal order), `:257`, `:296`, `:313`; `identifier_spellings_test.go:31`–`:32` (random audience identifiers);
  - `frontend/playwright.config.ts` assigns spec files to four groups by their sorted index (`:14`–`:20`), so a new spec file reshuffles every group.

## Problem

A free slot of the week grid opens the full New lesson page. Item 12 of the redesign asks for a quick-create popover beside the slot with audience, title and duration, and More options carrying those values and the slot into the existing page. U2's slot rule in `pages.md` must be replaced, and the popover must keep server authority, audience scope, timezone authority, title privacy and the focus rules.

## Outcome

- **Opening.** For an active tutor, once the popover's texts have loaded (D2), clicking a free slot in the week grid (≥1024 px, fine pointer, as today) opens a modal dialog named «Новый урок» beside the slot. The dialog shows the chosen date and start as text («пт, 4 дек., 14:30»), with no zone, as Schedule shows none. Focus goes to the audience search. A decorative, `aria-hidden` selection outline marks the slot's range in the grid while the dialog is open, as the mockup draws it.
- **Fields.** Audience (the existing `AudiencePicker`), title (prefilled as on New lesson, with the hint «Ученики видят название»), duration (the numeric field with 45/60/90 presets, see Owner decisions). Date, start, repeat, description and materials are not in the popover; they are on New lesson through More options.
- **Actions.** «Создать урок» (primary, first) and «Ещё параметры» (quiet), plus the icon button «Закрыть создание урока» in the dialog header.
- **Creating.** One-off `POST /lessons` with the slot's local date and start, the audience, the title and the duration, through the same body and refusal handling as New lesson. A `201` refreshes the calendar, closes the dialog, focuses the header «Новый урок» and announces «Урок запланирован» politely (D5).
- **Refusals** stay inside the dialog (D6, D7).
- **More options** opens `/schedule/new?date=…` with the audience, the title (only when edited), the duration, date and start in the account-bound page memory, focuses its heading, and returns to «Новый урок» when left, as today.
- **Dismissing.** Escape, the close button and an outside click discard the draft and focus «Новый урок».
- The header «Новый урок» stays the keyboard, screen-reader and narrow-width path to creation; free slots stay out of the Tab order and the accessibility tree.

No route, API, schema, backend code, dependency or authorization changes. The server decides scope, state, time and every limit.

## Decisions

- **D1. Modal dialog, reused.** The popover is the shared `ModalDialog` with two opt-ins; existing consumers are unchanged:
  - **an anchor:** `position: fixed` coordinates from the slot's bounding box, right of the slot or left of it when it does not fit, clamped to the viewport with a 16 px margin, and a scrollable body when taller than the viewport. The width is a new theme token `--container-quick-create: 324px` in `styles.css` (`w-quick-create`), listed in `tokens.md`'s layout widths;
  - **outside-click closing:** the dialog closes only when a `pointerdown` and the following `click` both fall outside the dialog's border box, compared by pointer position with `getBoundingClientRect()`. Only a `pointerdown` with `isPrimary` true and `button === 0` sets the "started outside" flag; every `pointerdown` first resets it, `pointercancel` resets it, and every `click` resets it after it is handled. A `click` with `detail === 0` (a keyboard-generated click, reported at 0,0) never closes. So a click on the dialog's padding, a press inside (for example in the title field) released outside, a right click outside and Enter or Space on a control all keep it open.

  The backdrop is transparent, so the grid stays visible; this is an explicit exception to the `scrim` token (`tokens.md:71`), recorded there. `shadow-raised` (dark: `border-strong`) applies as `tokens.md:40` allows. The dialog is rendered by `SchedulePage`, outside the grid and its clipping `DayColumn`, so it survives the grid's unmount. The page behind is inert while it is open (native `showModal`). No new dependency.

  The clamping is a small pure function, but it is layout glue, not intricate logic in the sense of AGENTS.md's unit-test rule; it gets no unit test and is proven in the browser (criteria 2a and 2b). jsdom has no layout, so `Dialog.test.tsx` proves neither clamping nor outside clicks.
- **D2. Texts and focus.** The popover's texts are in the lazy `newLessonForm` section. `SchedulePage` mounts a small child component, `QuickCreateTexts`, only for an active tutor (`tutorCanSchedule`), whatever the layout; it calls `useFeatureTexts('newLessonForm', newLessonFormTextLoaders)`, reports `ready` to `SchedulePage` through a callback in an effect and renders nothing. `SchedulePage` passes `onSlot` to the grid only once the section is ready; until then the grid renders no free-slot buttons. `featureTexts.ts` does not change. If the load fails, the grid stays without free slots and the header «Новый урок» stays the path: its page shows its own `LoadFailed` with Retry, as today. So the dialog never opens before its texts exist, and `ModalDialog`'s one-time `initialFocus` always finds the search field. Opening focuses the audience search: the audience is the required, scoped first field, as Preply's student step comes first in the study (`:81`); Google focuses the title, but there it is the only required field. Choosing an audience focuses its Change button, as the picker does today. Dismissal and success focus the header «Новый урок» (`returnFocus`), since the free slot cannot take focus; if it is gone, `returnFocusTo` falls back to the page heading. While a request runs (`busy`), Escape and outside clicks do nothing, and the close button and «Ещё параметры» are `aria-disabled`.
- **D3. Title.** The default is `defaultTitle` of New lesson («Урок», or «Урок {group}» for a group), never a card's display name. The card name is the tutor's own and never reaches students (`schedule.md:80`, T-5); lesson titles reach students' emails and reminders, so the default is also a T-18 control. Changing the audience changes only an untouched title; any edit, including clearing it, marks it edited. An empty title is refused by the server (`422` at `body.title`) and shown under the field. The title input has `autoComplete="off"`, `maxLength={titleLimit}` (120, `LessonFields.tsx:5`) and `dir="auto"`. The dialog's heading «Новый урок» is a level-2 heading, so it never matches the New lesson page's level-1 heading (`newLessonHeading`, `schedule.spec.ts:92`).
- **D4. One request path.** `lessonBody`, `defaultTitle`, `lessonRefusal`, `serverProblems` and the send/overlap flow move from `NewLessonPage.tsx` into a small shared module (`lessonCreate.ts`) used by both forms, so they cannot diverge. It imports neither the materials picker nor the series fields.
- **D5. Idempotency and success.** One `Idempotency-Key` per opened popover, kept for every attempt of that draft, «Всё равно запланировать» included, as New lesson does. The server stores the key only with a created row (`api.md:59`), so a refused attempt can be repeated with the same key, and a lost response cannot create a second lesson for the same draft. A new popover gets a new key; More options hands no key over. Success is decided by the `201` response alone, and nothing shown on success comes from the draft: the announcement is the fixed «Урок запланирован», and the grid shows the lesson as the refetched calendar returns it. Schedule keeps one scheduled `LiveNotice` (`SchedulePage.tsx:341`), which carries only the lesson-scheduled message; Schedule's separate «Загрузка» loading status notice stays as it is. The scheduled notice's message is the latest of two sources, the New lesson page's form result (`useLessonScheduled`) and a quick-create success, and it is reset to null whenever quick create opens, so a second quick create announces again. Residuals, shared with New lesson and accepted by the owner:
  - if a response is lost and the tutor edits and retries, the server returns the first lesson, created with the earlier values, and the edits are not applied; the tutor sees the server's lesson in the grid;
  - if a response is lost and the tutor reopens the popover or uses More options, the new key can create a second lesson; the overlap refusal (`409 lesson_overlap`) catches it when the time is the same, unless the tutor confirms.
- **D6. Validation.** Three fields, so inline messages only, no error summary (`tokens.md:149`). A missing audience is checked before sending, as on New lesson. The shared `lessonRefusal` (`NewLessonPage.tsx:55`–`:70`) passes any refusal with field problems to `refusalText`, which answers the generic `errors.validation_failed` (`Refusal.tsx:21`–`:23`) in a self-focusing `FormAlert`; the popover does not use that branch:
  - a `422` whose problems are all on the popover's own fields (`title`, `duration_minutes`) shows each message under its field, shows no `FormAlert`, and focuses the first such field, in the order title, duration;
  - a problem on a field the popover lacks (`date`, `start`, `weekdays`, `count`, `end_date`, `description`) shows that field's own `fieldMessage` text in the focused `FormAlert`, never the generic text. The popover's own values cannot cause one: the slot's date and start always parse (the server refuses them only when they do not, `services/schedule/creation.go:314`–`:319`), a start inside a daylight-saving gap is shifted forward, not refused (`schedule.md:114`), and the popover sends no series fields or description. The branch is a defensive mapping with no reachable end-to-end case.

  Non-field refusals (`lesson_in_past`, `too_many`, `audience_not_active`/`not_found` as «audienceChanged», `rate_limited` with `Retry-After`) use `FormAlert`, which takes focus. An `email_not_verified` refusal cannot occur for an active tutor; the shared `Refusal` handles it as on New lesson.
- **D7. Overlap.** The existing `OverlapWarning` renders inside the dialog, takes focus, and «Всё равно запланировать» repeats the same body with `allow_overlap: true` and the same key; it keeps focus while busy. A plain resubmit after editing sends no `allow_overlap`.
- **D8. Handoff.** `LessonPrefill` gains `title?: string`, present only when the tutor edited the title, so its presence marks it edited. `lessonPrefillOf` parses it strictly (a string of at most `titleLimit` characters, else ignored), and carries `durationMinutes` only when it is an integer within `lessonDurationLimits`' minimum and maximum and on its step. `NewLessonForm` starts `title` from the prefill and `titleEdited` as `prefill.title !== undefined`. More options closes the dialog and calls `openNewLesson(newLessonAddress(date), scheduleNewLessonOpener, prefill)`: only `date` enters the address, history state holds only `origin` and `visit`, and nothing enters Web Storage. The audience name and an edited title travel through the account-bound page memory that T-18 already names (`threat-model.md:65`). Reload of New lesson keeps only the address date and the defaults, as today.
- **D9. Reflow.** The draft is React state of the dialog in `SchedulePage`, so a resize never remounts it. When the window crosses below 1024 px (or the pointer becomes coarse), the grid unmounts and the anchor is gone: the dialog keeps its values and focus and centres itself; below 768 px it fills the screen, as `ModalDialog` does. It stays a dialog at every width and never becomes the New lesson page; that page stays the long form, and `tokens.md:170` gains a sentence saying the quick-create dialog is a short form that keeps this rule. View, date and address are unchanged. A route change or a sign-out unmounts the page and discards the draft; a `401` on Create leaves through sign-in.
- **D10. Live data.** A live calendar refetch while the dialog is open re-renders the grid but not the dialog; the anchor position is recomputed on resize and scroll, clamped to the viewport. An audience that ended, was archived or left scope meanwhile is refused by the server (`409 audience_not_active` or `404`) and shown as «audienceChanged» inside the dialog; the client makes no eligibility decision.
- **D11. Selected slot.** `WeekGrid` gains an optional `selected?: {date, start, durationMinutes}` prop for the outline; without it the grid renders as today, so its other consumers and tests are unchanged. `SlotChosen` also passes the slot element for the anchor.
- **D12. No keyboard shortcut, no new event.** The study's shortcut point is answered with none. No frontend diagnostic is added; the backend's lesson-create and overlap events are unchanged.

## Owner decisions

Decided by the owner on 2026-11-29:

- **Popover kind:** a modal dialog (the shared `ModalDialog` with an anchor), the page inert, focus on the audience search, an outside click closes it; its transparent backdrop overrides the `scrim` rule of `tokens.md:71` for this dialog only, recorded there.
- **Overlap:** the overlap list and «Всё равно запланировать» stay inside the popover, as on New lesson.
- **Resize below 1024 px:** the dialog keeps the draft and focus, centres itself (full screen below 768 px) and stays a dialog.
- **Duration:** the numeric field with 45/60/90 presets and a 60 min default, as on New lesson.
- **Focus after dismissal and success:** the header «Новый урок» in both cases, as the U2 slot path returns today (the umbrella's `redesign.md:245` leaves the target to this contract; free slots cannot take focus).
- **Threat model:** no change to `docs/threat-model.md`; T-18's existing text covers the handoff (the New lesson presets in account-bound page memory), and the popover adds no actor, asset, route, data flow or authority. The mapping stays in this plan and the readiness report.
- **Idempotency residuals of D5:** shared with New lesson and accepted, recorded as one row (Minor) in `knowledge/reviews/slice-10-known-limitations.md` in this change, naming both forms.
- **Order:** R5b is implemented after R8 and R7b merge and after R1b, and is gated one change at a time.

## Components and specifications

| Area | Change | Specification amended in the same change (pending owner review) |
|---|---|---|
| `components/ui/Dialog.tsx` | optional anchor and outside-click closing (D1); existing consumers unchanged | — (component contract) |
| `styles.css` | `--container-quick-create: 324px` | `tokens.md` layout widths; the `scrim` exception (`:71`); the short-form sentence (`:170`) |
| new `features/schedule/QuickCreateLesson.tsx` | slot text, picker, title, duration, actions, refusals, overlap | `pages.md` Schedule: a new "Quick create" bullet; the Week bullet's U2 slot sentence replaced |
| new `features/schedule/lessonCreate.ts` | the shared body, default title, refusal and send/overlap flow (D4) | — |
| `features/schedule/NewLessonPage.tsx` | uses `lessonCreate.ts`; `lessonPrefillOf` parses `title` and bounds `durationMinutes`; initial `title`/`titleEdited` from the prefill | `pages.md` New lesson page: the prefill list gains the title |
| `features/schedule/newLesson.ts` | `LessonPrefill.title?` | — |
| `features/schedule/SchedulePage.tsx` | the `QuickCreateTexts` child (D2), `onSlot` only when ready, dialog host, the one scheduled `LiveNotice` (D5) and focus | `pages.md` Schedule, including that a click on another free slot behind the transparent backdrop only dismisses the open dialog and opens none |
| `features/schedule/WeekGrid.tsx` | optional `selected` outline; the slot element in `SlotChosen` | `pages.md` Week |
| `features/schedule/newLessonTexts.{en,ru}.ts` | new keys in the lazy section | `states.md` schedule texts |
| `knowledge/specs/schedule.md:80` | the title rule also names the quick-create popover; the server rules are unchanged | `schedule.md` |
| `knowledge/reviews/slice-10-known-limitations.md` | the accepted D5 residual row | — |

`navigation.md`, `api.md`, the requirements, ADRs, the backend and `pilot-scenarios.md` do not change: scenario 3 step 3 (`pilot-scenarios.md:96`) names the Schedule and `POST /lessons`, not the slot or the page, so only its suite's locators change.

## Verification tier and security trigger

Standard tier. Security trigger **met**, as `ui-rework.md:212` and `redesign.md:246` state: a new client of the lesson creation route (`POST /lessons`), with tutor-scoped audience identifiers and names in client memory and untrusted names and titles rendered.

Threats:

- **T-5, T-6:** examined. The picker reads only `GET /students` and groups, both server-scoped; the server resolves the audience within the tutor's scope (`404`) and its state (`409 audience_not_active`) on every attempt (D10). Existing backend proof, unchanged: `TestLessonRoutesDenyASecondTutorSharingTheStudent` (another tutor's card and group answer `404` like a random identifier), `TestAudienceStatesAndTheRefusalOrder` (states and refusal order, scope before state) and `identifier_spellings_test.go` (random identifiers). The default title keeps the tutor's own card name from students (D3, `schedule.md:80`); criteria 1 and 11b.
- **T-18:** examined. Names and an edited title stay in React state and travel to New lesson only through the account-bound page memory T-18 names (D8, `threat-model.md:65`); nothing enters the address, history state, Web Storage or a log; criterion 9. The default title, emailed to students, never carries a card name (D3); criterion 11b. The picker's search keeps T-18's existing residual on `GET /api/v1/students` query strings, unchanged.
- **T-14:** examined. Audience names, group names in the default title and overlap titles render as text (`dir="auto"`) or input values; criterion 11.
- **T-20:** examined. Lesson writes keep the 120-per-hour limit and the per-tutor caps under the server; the popover sends one request per press, never retries on its own, and blocks repeated presses while busy (criterion 8).
- **T-34, T-44:** examined. No display name in titles (D3); a provisional link is schedulable one-to-one only, decided by the server.
- **T-29:** not affected. Sign-out unmounts the page; a `401` leaves through sign-in (criterion 10c).

Readiness: fresh standard and separate security-profile reviewers over the complete diff.

## Acceptance criteria

Each test has one Act and no mocks; Arrange uses the real API, worker and database and asserts nothing about the behavior under test (it waits on explicit conditions instead); focus is asserted with `toBeFocused`. Tests that expect a refused request declare it with `diagnostics.expectFailure`. A held request uses only a `page.route` handler that later calls `route.continue()` with no arguments (ADR-0009 item 9). All new end-to-end tests go into `frontend/e2e/schedule.spec.ts` (no new spec file, so the four spec groups are not reshuffled) at the default 1280 × 720 unless named.

1. "schedule › a free slot opens quick create beside it with the slot's date and time and focus on the audience search" (Act: click the slot; assert the dialog named «Новый урок», the date and time text, the duration default, the title «Урок», the search focused). Rewrites `:477`.
2. Dismissal, three tests, each asserting no lesson via the API and «Новый урок» focused: "schedule › Escape closes quick create and focuses New lesson"; "schedule › the close button closes quick create and focuses New lesson"; "schedule › a click outside quick create closes it and focuses New lesson".
   - 2a. Placement: "schedule › quick create opened on a Sunday slot stays inside the viewport" and "schedule › quick create opened on the 23:30 slot stays inside the viewport" (each asserts the dialog's bounding box within the viewport with the 16 px margin).
   - 2b. Outside-click rule: "schedule › pressing in the quick create title and releasing outside keeps it open" (Act: `mouse.down` in the title field, `mouse.move` outside, `mouse.up`); "schedule › a click on quick create's padding keeps it open" (Act: click inside the border box outside every control); "schedule › after a right click outside quick create, Enter in its title creates the lesson" (Arrange: open, choose Anna, right-click outside the dialog, focus the title; Act: press Enter; assert one lesson by the API, the dialog closed and «Новый урок» focused).
3. "schedule › quick create saves a lesson, closes, announces it and focuses New lesson" (Act: Create; assert the API read-back of date, start, duration, title and audience, the block in the grid, «Урок запланирован» in the polite notice, «Новый урок» focused).
4. "schedule › quick create without an audience shows its message under the search and focuses the search" (no summary, no request).
5. "schedule › quick create shows a server title refusal under the title and keeps the dialog open" (Arrange: choose Anna, clear the title; Act: Create; assert the `422` message under the title, the title focused, no `role="alert"` element in the dialog and no generic validation text, no lesson).
6. "schedule › quick create on today's 09:00 slot at 16:00 shows the past-lesson refusal inside it" (Arrange: the shared clock advanced to 16:00 Moscow time on a weekday `date`, `page.clock.install` at `control.now()`, as `:421` does; open `[data-slot="{date}T09:00"]`, choose Anna; Act: Create; assert the `lesson_in_past` alert focused, the dialog open, no lesson).
7. "schedule › quick create shows the overlap warning with focus" and "schedule › Schedule anyway in quick create saves exactly one lesson" (assert one new lesson by the API and the dialog closed), mirroring `:491` and `:513`.
8. Busy, each with a held `POST` started in Arrange:
   - 8a. "schedule › while quick create saves, Escape keeps it open" (assert the dialog open, the close button and «Ещё параметры» `aria-disabled`, Create busy and focused);
   - 8b. "schedule › while quick create saves, a click outside keeps it open" (assert the dialog open, the chosen audience, title and duration kept, and no second request).
9. Handoff:
   - 9a. "schedule › More options carries the audience, edited title, duration, date and start into New lesson and focuses its heading" (Act: More options; assert the five values, the heading focused, the URL with `?date=` only, and no title or name in `location.href`, `history.state`, `localStorage` or `sessionStorage`);
   - 9b. "schedule › More options keeps an untouched title as the default" (Arrange: choose a group in the popover; Act: More options; assert «Урок {group}»);
   - 9c. "schedule › an untouched title carried by More options follows a new audience on New lesson" (Arrange: as 9b, then Change; Act: choose another group; assert «Урок {other group}»).
10. 10a. "schedule › Back from New lesson opened by More options focuses New lesson" (rewrites `:648`; its Arrange waits for the page heading instead of asserting its focus); 10b. "schedule › reloading New lesson opened by More options keeps only the date" (no audience, title «Урок»); 10c. "schedule › every session signed out while quick create is open leaves through sign-in and creates nothing", modelled on `my-data.spec.ts:282`.
11. 11a. "schedule › a group name with markup prefills the quick create title as literal text" (the input value equals the literal name; no element is created). 11b. "schedule › choosing a student in quick create keeps the title Урок and saves no part of the card's name" (Arrange: a card named «Анна Петрова», choose it; Act: Create; assert the saved title by the API is exactly «Урок» and contains neither «Анна» nor «Петрова»; the field value before Create is checked in 11c). 11c. "schedule › choosing a student in quick create keeps the title field at Урок" (Act: choose the card; assert the title value exactly «Урок»).
12. "schedule › choosing a student in quick create collapses the picker and focuses Change" (Act: choose Anna; assert the collapsed name and Change focused).
13. "schedule › a card ended while quick create is open is refused inside it" (Arrange: open, choose Anna, end the relationship through the API; Act: Create; assert the «audienceChanged» alert focused, the dialog open, no lesson).
14. "schedule › quick create keeps its values and focus when the window narrows to 800 px" (Arrange: open, choose Anna, edit the title, focus duration; Act: resize to 800 × 900; assert the dialog open and centred, the values, duration focused, view and date unchanged in the address).
15. "schedule › while quick create's texts load, the week grid offers no free slot" (Arrange: hold the request for the `newLessonForm` Russian texts chunk with a `page.route` handler; Act: open the week; assert the grid rendered and zero `[data-slot]` elements; the handler then releases the hold with `route.continue()` without arguments before the test ends). The chunk's file is read from the build manifest (`buildManifestPath` of `frontend/scripts/bundle-budget.ts`) as the entry for `src/features/schedule/newLessonTexts.ru.ts`, the way `language.spec.ts` recognises its chunks through `bundle-budget.ts` (`:8`, `:25`), never from a hard-coded hash.
16. `accessibility.spec.ts` › "the quick create dialog is a named modal dialog with its slot in text and the grid inert in the {theme} theme" (light and dark).
17. `pilot-3 › step 3` passes with locators updated to the popover (choose Anna and «Create lesson» inside the dialog). Its `expect(newLessonHeading(page)).toBeHidden()` (`schedule.spec.ts:1517`), vacuous once no page opens, becomes "the dialog «New lesson» is closed"; the scenario assertions (the 10:00–11:00 block, the issued assignment) are unchanged.
17a. "schedule › a second quick create announces Lesson scheduled again" (Arrange: create one lesson through quick create, wait for «Урок запланирован», open quick create on another slot and wait for the notice to be empty, choose Anna; Act: Create; assert «Урок запланирован» in the polite notice).
18. Every other existing test passes unchanged: `schedule.spec.ts` (the New lesson button path, overlap, picker, presets, Week/List/Month, the R5a tests, pilot-1 step 6), `lesson-form-layout.spec.ts`, `desktop-layout.spec.ts`, `lesson-room.spec.ts`, `accessibility.spec.ts`, `WeekGrid.test.tsx`, `CalendarBody.test.tsx`, `SchedulePage.test.tsx`, `Dialog.test.tsx`, and every backend test named under T-5/T-6.
19. `pages.md` Schedule and New lesson page, `states.md` schedule texts, `tokens.md` (layout widths, the `scrim` exception, the short-form sentence) and `schedule.md` titles are amended, the U2 slot sentence is replaced, and the new wording is marked pending owner review.
20. `check:bundle` passes with the entry at most 184.0 KB; the readiness report quotes the entry figure and the Schedule, New lesson and `newLessonForm` text chunk sizes against the baseline run.
21. Change run: `frontend-checks`, `docs-checks`, `e2e`, `backend-tests` and `backend-checks` pass. `docs/development.md`: the "Anything" row (`:178`, Gitleaks under `backend-checks`, documentation checks for Markdown), the `frontend/` source row (`:183`, `frontend-checks` and all 12 `e2e` shards) and the `frontend/e2e/` row (`:188`, which adds the backend tests of the test-control refusals, so all 3 `backend-tests` shards).
22. The rendered-screen review below is complete, each finding fixed or recorded.

## Focus moves and their tests

| Move | Target | Test |
|---|---|---|
| Open | audience search | 1 |
| Choose an audience | Change | 12 |
| Missing audience | audience search | 4 |
| Server field refusal | first refused field | 5 |
| Non-field refusal | alert | 6, 13 |
| Overlap | warning | 7 |
| Busy | stays on Create | 8a |
| Enter in the title after a right click outside | «Новый урок» after creating | 2b |
| Escape / close / outside | «Новый урок» | 2 |
| Success | «Новый урок» | 3 |
| More options | New lesson heading | 9a |
| Back from the page | «Новый урок» | 10a |
| Resize below 1024 px | stays on the focused field | 14 |

## Texts

New keys in the lazy `newLessonForm` section; the rest is reused (`schedule.newLesson`, `newLessonForm.submit`, `newLesson.titleHint`, `newLesson.duration`, `newLessonForm.durationPresets`, `newLessonForm.audienceRequired`, `newLessonForm.audienceChanged`, `newLesson.scheduleAnyway`, `schedule.scheduled`).

| Key | English | Russian |
|---|---|---|
| `quick.moreOptions` | More options | Ещё параметры |
| `quick.close` | Close new lesson | Закрыть создание урока |
| `quick.slot` | {date}, {time} | {date}, {time} |

Date and time use the existing `calendarFormat.ts` formatters in the profile timezone. No zone is shown, as on Schedule today, so no city table enters the chunk.

## Files

- `frontend/src/components/ui/Dialog.tsx`
- `frontend/src/styles.css`
- `frontend/src/features/schedule/QuickCreateLesson.tsx` (new, with the `QuickCreateTexts` child of D2), `lessonCreate.ts` (new), `NewLessonPage.tsx`, `newLesson.ts`, `SchedulePage.tsx`, `WeekGrid.tsx`, `newLessonTexts.en.ts`, `newLessonTexts.ru.ts`
- `frontend/e2e/schedule.spec.ts`, `accessibility.spec.ts`
- `knowledge/design/web/pages.md`, `states.md`, `tokens.md`; `knowledge/specs/schedule.md`
- `knowledge/reviews/slice-10-known-limitations.md` (the accepted D5 residual row)
- `knowledge/plans/r5b-schedule-quick-create.md` (this plan)

`frontend/src/lib/i18n/featureTexts.ts` and `docs/threat-model.md` do not change.

## Order

1. Extract `lessonCreate.ts` from `NewLessonPage.tsx` with no behavior change; add `title` to the prefill and bound `durationMinutes`.
2. `ModalDialog` anchor and outside-click opt-ins; the `styles.css` token.
3. `QuickCreateLesson.tsx`, its texts, the texts preload, the `SchedulePage`/`WeekGrid` wiring, the selection outline and focus.
4. End-to-end tests; rewritten `:477`, `:648` and the pilot-3 step 3 locators.
5. Specifications and the known-limitations row.
6. Rendered-screen review in a coordinator slot on the local stack.
7. Commit, push the branch in the exact form, `change` run, standard and security readiness reviewers; then the coordinator's gate.

## Risks

- **Anchoring.** A slot near the right or bottom edge, a scrolled hours area or an automatic-rail window (1024–1279 px) can push the dialog off-screen; D1 clamps it, criteria 2a prove both edges, and the rendered review checks the rest.
- **Shared extraction.** Moving the send flow out of `NewLessonPage.tsx` could change New lesson; its existing tests (overlap, busy, picker, presets, pilot-1 step 6) must pass unchanged, and the extraction lands first.
- **Bundle.** `lessonCreate.ts` must not import the materials or series code; the texts chunk now loads on Schedule for active tutors (a few hundred bytes); chunk sizes are compared in the readiness report.
- **Texts failure.** When the texts chunk fails, free slots stay absent with no message on Schedule; the header path still works and shows its own Retry. The rendered review records it.
- **Gate time.** About 28 new or rewritten end-to-end tests across three engines (about 84 runs at 2–4 s, 170–340 s serial, roughly 15–30 s over 12 shards). The `change` run's job times are compared with the CI check budget of ADR-0026, and a multiple-choice question goes to the owner if the projection exceeds it.
- **Stage mapping.** R5b's row was admitted by the twentieth version of `ui-rework.md`; whether its commit maps to the supplementary UI review or to FIN follows the admission rule of `ui-rework.md` section 7 at merge time, which the coordinator refreshes then.

## Rendered-screen review

Recorded in the change's readiness report; the reviewed screens, states and widths and each finding's resolution are listed there.

- **States:** the grid while the texts load (no free slots) and after a texts failure (no free slots; the header path's New lesson page with `LoadFailed` and Retry); open on a middle, right-edge (Sunday), bottom (23:30) and top slot; the picker's results, empty search, loading and load failure; audience chosen; long audience and group names; markup and bidirectional names; missing audience; server refusal; past slot; overlap with «и ещё n»; busy; changed audience; success with the notice; More options arrival on New lesson.
- **Widths and themes:** 1440 (expanded sidebar), 1280 (expanded and collapsed), 1024–1279 (automatic rail), then a resize with the dialog open to 800 and 360 px; Russian, light and dark; 200% text zoom; reduced motion.
- **Checks:** clipping, the 324 px width with Russian labels, the transparent backdrop's legibility over the grid, visible focus, 44 px targets for the close button and presets where the pointer is coarse, the selection outline's contrast, the inert background.

## Observability

No new event. The backend keeps its lesson-create and overlap diagnostics; the frontend adds no logging of drafts, searches, names, titles or keys.

## docs/ wording

None: the change edits no file under `docs/`.

## Known limitations

- The D5 idempotency residual, shared with New lesson: one row (Minor) in `knowledge/reviews/slice-10-known-limitations.md`, accepted by the owner on 2026-11-29.
- Any failed gate gets its `rerun` or `after-fix` row in the change's own commit, with the sub-slice column as the R5a rows use it.
- The keyboard path through the header «Новый урок» is a specified decision (U2, the study), not a limitation.

## Entry-bundle impact

Entry 177.1 KB of 184.0 KB (6.9 KB headroom), measured in `frontend-checks` of change run 46281897497 at `af18670`; no commit since touches the entry graph of this change. `Dialog.tsx`, the schedule code and the `newLessonForm` texts are lazy (`router.tsx:38`–`:39`; the section loader in `newLessonTexts.ts`), and `styles.css` gains one token, so the entry should not measurably grow. The Schedule chunk should grow by about 2–4 KB gzip (the popover, the shared create module, and `AudiencePicker`/`OverlapWarning` unless Vite puts them in a shared chunk). Measured by the change run's check:bundle; the entry stays within its 184 KB budget, and the dialog and schedule code stay in lazy chunks.

## Checks

A `change` dispatch of `frontend-checks`, `docs-checks`, `e2e`, `backend-tests` and `backend-checks`, outside any claimed, queued or running gate. No local checks.
