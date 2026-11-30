# Task plan: a live lesson stays on the student's Home until it ends (`fix/home-live-lesson`)

Status: approved by the owner on 2026-11-30 with the decisions below and, after the security-profile planning review, the revised scope criterion and bounded rule; implemented in the change `fix/home-live-lesson`. The change adds nothing to `docs/`.

## Sources

- R4b's plan, `knowledge/plans/r4b-student-home.md`: D4 (the state line without "Live now", `:103`) and `:125`.
- The known-limitations row "A live lesson that runs past its scheduled end leaves the student's Home …" (`knowledge/reviews/slice-10-known-limitations.md:192`), carried into FIN as this separate task.
- The `/home` contract: `knowledge/specs/api.md:295-321`.
- The lesson states, the join window and the status job: `knowledge/specs/schedule.md:205-221`.

## Problem

A lesson is `live` from the tutor's join until the tutor ends it, or until the status job ends it `LessonEndGrace` (30 minutes) after its scheduled end (`schedule.md:205-217`, `backend/internal/domain/lesson_jobs.go:21`). The join window stays open for that grace too (`schedule.md:208`).

The student's `/home` drops the lesson at its scheduled end:

- the service skips every item whose `EndsAt()` is not after now (`backend/internal/services/schedule/home.go:100-102`), which `api.md:307` specifies as "has not ended";
- the student's Home also filters its seven-day list client-side by `ends_at` (`frontend/src/features/home/HomeLessons.tsx:29-31`, used at `:188`).

So for up to 30 minutes of an overrunning lesson, Home loses the lead card and its Join, while the lesson page still offers Join.

## Facts the plan relies on (checked on `main` `47427a57`)

- `StudentLessons` (`home.go:81-114`) reads the student calendar from the start of the student's local day (`home.go:88`). It counts today's lessons, then for each item whose end is after now picks the first one that is not cancelled as `Next` and adds items starting within seven days to `NextSevenDays`.
  - A lesson ended early by its tutor is still picked while its scheduled end is ahead: only `cancelled` is excluded.
  - A live lesson that started before the student's local midnight is not in the candidate read at all.
- The route builds `next_lesson` and `next_seven_days` from it (`backend/internal/api/home_routes.go:205-233`). Visibility and scope come from the student calendar, the same as `/calendar` (`api.md:315`).
- Home's lead card (`HomeLessons.tsx:98-112`): while the status is `live` and minutes remain before the scheduled end, it shows "{count} min left". Otherwise it shows "Started at {time}" or "Starts at {time}".
- Home refetches `/home` at the lead lesson's `ends_at` (`HomeLessons.tsx:165`, `refetchAt.ts:36-50`). After a passed instant it retries with a growing delay (`refetchAt.ts:20-33`).
- The tutor's Today is not affected:
  - `today_lessons` lists the tutor's lessons starting in the local day, ended ones included (`api.md:298`);
  - its lead prefers the `live` lesson (`LeadLesson.tsx:44-48`);
  - its state line already shows `lesson.status.live`, "Идёт сейчас" / "Live now", once a live lesson passes its scheduled end (`LeadLesson.tsx:85-91`).
- The existing live wording key is `lesson.status.live` ("Идёт сейчас", `frontend/src/lib/i18n/ru.ts:431`).
- The status job and the tutor's end emit `entity.changed`, which invalidates `/home` (live refetch mapping, `api.md:321`).

## Decisions (proposed)

1. **Contract** (`api.md:307` and the `next_seven_days` bullet): a lesson counts as not ended while it is `live` and less than `LessonEndGrace` (30 minutes) past its scheduled end, the join window's end; otherwise, while it is neither `cancelled` nor `ended` and its scheduled end is ahead of now. The bound keeps a lesson that the status job fails to end, or that a stopped worker leaves `live`, from staying on Home with a Join that the closed window refuses.
   - `next_lesson` is the first student calendar item that is not cancelled and not ended in this sense.
   - `next_seven_days` keeps such a live lesson too.
   - A lesson with status `ended` never counts, even before its scheduled end (owner decision 1).
2. **Candidate window:** the read starts at `min(start of the local day, now − LessonEndGrace)`. The calendar query already admits a lesson that started up to the maximum lesson duration before its range start and still overlaps it (`backend/queries/lessons.sql`); the earlier start adds a live lesson whose scheduled end fell shortly before local midnight, which a read from the day start misses because it no longer overlaps the day. `today_lessons_count` still counts only lessons starting in the local day.
3. **Backend:** `StudentLessons` uses one predicate, `stillOn(item, now)`, for both `Next` and `NextSevenDays`. No query, index or schema change: the predicate runs over the student calendar read (`ListStudentCalendar`), which already applies scope and visibility, and only re-filters its rows by time and status; it never becomes a scope filter of its own.
4. **Frontend, Home:**
   - the seven-day filter keeps `live` items regardless of `ends_at`;
   - once a live lesson passes its scheduled end, the lead card shows no state line, so its own status word `lesson.status.live` ("Идёт сейчас" / "Live now") says it once, and Join stays (owner decision 4);
   - the refetch instant for a live lead past its end is `ends_at + 30 min`, the status job's latest end and the end of `stillOn`; earlier ends arrive through `entity.changed`. The 30 minutes is a named constant beside the page's other lesson timing, matching `LessonEndGrace`, and the page specification states it.
5. **Page specification:** the R4b paragraph of `knowledge/design/web/pages.md` (D4's state line) states that no state line shows past the scheduled end and drops the sentence that `/home` stops listing a live lesson. The R4b plan is left as a historical record; this plan supersedes D4's exclusion.
6. **Known limitations:** the R4b row is resolved as fixed by this change.

## Owner decisions (2026-11-30)

1. **A lesson the tutor ended before its scheduled end leaves `next_lesson` and `next_seven_days` at once.** A lesson with status `ended` never counts as not ended. Rejected: keeping it until its scheduled end.
2. **While a live lesson overruns, Home refetches `/home` at `ends_at + 30 min`, and the `entity.changed` frames refetch it earlier.** Rejected: frames only.
3. **The candidate read is widened as Decision 2 says**, so a live lesson whose scheduled end fell shortly before the student's local midnight stays on Home within the end grace. Rejected: leaving it as a limitation.
4. **Past the scheduled end the lead card shows no state line**, decided after the rendered-screen review found the card's status word and the planned state line both reading «Идёт сейчас»: the status word and Join stay. Rejected: keeping the duplicate, and another wording for the state line.

## Verification tier and security trigger

- **Tier: standard.** It is a backend service rule, a contract wording and a frontend state line.
- **Security trigger: met, conservatively.** `/home`'s relationship scope is a trust boundary, and the change alters which lessons the route returns. The scope itself is unchanged: `StudentLessons` reads only through `ListStudentCalendar`, the tested visibility copy, and the new predicate and window only re-filter its rows.
- **Threats:** T-6 (a group the student left), T-21 (a removed participant), T-44 (a discarded provisional link) and T-10 (join scope, unchanged); T-5 only through the `?tutor=` filter.
  - A live lesson's roster is frozen at go-live (`schedule.md:23-28`). A student removed from the group, or whose relationship ended, during a live lesson still sees it on `/calendar` and on Home, with Join refused by the join scope (`404`). T-21 already records Home as such an entry point, and `frontend/e2e/home.spec.ts:1117` and `:1156` prove it.
  - This change lengthens that exposure by at most `LessonEndGrace` past the scheduled end. That is within T-21's existing wording, so no threat model edit is made.
- One standard reviewer and one security-profile reviewer review the implementation. R9's T-41 is not touched.

## Acceptance criteria and tests

Backend integration tests (the real API over HTTP, the real worker through `Tick(now)`, PostgreSQL, the fake meeting provider and the fake clock), in a new `backend/internal/api/home_live_lesson_test.go`:

1. After the tutor joins, the clock moves past the scheduled end: `GET /home` as the student keeps `next_lesson` on that lesson, with `status: live`, and `next_seven_days` contains it.
2. The clock moves to `ends_at + 30 min` and `Tick` runs the status job: `next_lesson` moves to the following lesson, or `null`.
3. A lesson never joined is dropped at its scheduled end, as today.
4. A lesson the tutor ended early leaves `next_lesson` and `next_seven_days` at once (owner decision 1).
5. Scope, past the scheduled end:
   - **Not returned:** a student outside the lesson's audience sees nothing; a live lesson whose link became `reclaim_pending` during the lesson is absent; a live lesson of a tutor outside `?tutor=` is absent. A provisional link discarded during the lesson deletes its roster rows, and `/home` reads the same `ListStudentCalendar` query that `/calendar` and the existing visibility copy tests cover, so no separate test is added for it.
   - **Returned, as `/calendar` returns it:** the live lesson of a member removed from the group during it, and of a relationship ended during it. For both, `POST /lessons/{id}/join` answers `404`.
   - The live items of `/home` equal those of `/calendar` over the same range, for the member and for the removed member, so the predicate never acts as a scope filter.
6. A live lesson more than `LessonEndGrace` past its scheduled end (the status job not run) is no longer `next_lesson`.
7. A live lesson that ended shortly before the student's local midnight stays `next_lesson` after it, within the end grace, and `today_lessons_count` does not count it.

Frontend:

- A component test of the lead card: a `live` item whose `ends_at` has passed keeps "Live now" in the card and shows no state line, without a read of `/home`, and Home reads `/home` again only once the end grace has passed (owner decision 2); the fake server of the component tests follows the same rule.
- Two e2e tests in `frontend/e2e/home.spec.ts`, using the fake clock and the fake meeting provider: after the tutor joins and the server clock and the page clock pass the scheduled end, Home shows the lead card with "Live now" and Join and keeps the lesson in Next seven days; and when the tutor then ends the lesson, the card leaves Home without a reload.

All of these follow AGENTS.md: Arrange–Act–Assert with one Act, no mocks, deterministic waits. The change checks are `backend-checks`, `backend-tests`, `frontend-checks` and the affected `e2e` specs.

## Files and order of work

1. `knowledge/specs/api.md` (`/home` student bullets), `knowledge/design/web/pages.md` (Home lead state line).
2. `backend/internal/services/schedule/home.go`, plus the integration test file.
3. `frontend/src/features/home/HomeLessons.tsx` (filter, state line, refetch instant), plus its component test; `frontend/e2e/home.spec.ts`.
4. `knowledge/reviews/slice-10-known-limitations.md` (resolve the R4b row); `knowledge/plans/home-live-lesson.md`.

R9's files are not touched: the lesson lobby, ADR-0009 and the threat model's T-41.

## Rendered-screen review

Home's lead card at 1280, 800 and 360 px in Russian: a live lesson past its scheduled end shows "Идёт сейчас" once, in the card, and Join. It runs on the local stack with synthetic data, with the time moved through the test control routes.

## Observability

No new events. The `/home` access record keeps its part counts.

## Risks

- If the refetch instant stayed at `ends_at`, the retry after a passed instant (`refetchAt.ts:21-33`: 1 s, then 30 s doubling to a 600 s cap) would keep reading `/home` while a live lesson overruns. Decision 4 moves it to `ends_at + 30 min`, where `stillOn` ends, so each student makes at most two reads there, besides the coalesced `entity.changed` reads.
- `next_seven_days` can now hold a lesson whose scheduled end has passed. The seven-day list's own rendering must show it as live, not as past; its status word comes from the lesson's status, not from the time, and the first e2e test asserts that row's «Live now».
