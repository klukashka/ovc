# Task plan: heading focus while a page's feature texts load (`fix/feature-texts-heading-focus`)

Status: approved by the owner on 2026-11-30 with the decisions below; implemented in the change `fix/feature-texts-heading-focus`. The change adds nothing to `docs/`.

## Sources

- `AGENTS.md`, "Focus is never lost".
- `knowledge/design/web/navigation.md` (route change focus) and `knowledge/design/web/pages.md` (shared behavior).
- The known-limitations row that R4b added (`knowledge/reviews/slice-10-known-limitations.md`, "Other pages that render a separate `Page` while their feature texts load …", carried into FIN).
- R4b's fix: `TextsLoading` in `frontend/src/features/assignment/AssignmentPage.tsx:898-913`.
- The lazy page placeholder: `PageLoading` in `frontend/src/routes/LazyPage.tsx:10-25`.

## Problem

A route change moves focus to the new page's `h1` (navigation spec). Some route components render a loading placeholder `Page` while the feature's texts load, and then a different component that renders its own `Page`. When the texts arrive, React unmounts the placeholder's `Page` with its focused `h1` and mounts a new one. Focus is left on `body`, which breaks "Focus is never lost".

R4b fixed only the assignment page. Its placeholder hands focus to the new heading on unmount, the same hand-off that `LazyPage`'s placeholder uses: if the placeholder's `h1` had focus, it queues `focusHeadingIfLost` in a microtask.

## Facts the plan relies on (checked on `main` `96476e76`)

I checked every route component that calls `useFeatureTexts` (35 files) for what it returns while texts load and what it returns once loaded:

- **Remounts, so focus is lost** (the loading branch and the loaded branch are different element types at the route's root):
  - `frontend/src/features/review/ReviewPage.tsx:1106-1121`: while the texts load, or the email is unverified, `ReviewPage` returns `<Page>…</Page>`; once ready it returns `<ReviewContent …/>` (`:1122`), which renders its own `Page` (`:1033`/`:1068`). This page has no hand-off.
  - `frontend/src/features/homework/NewTaskPage.tsx:892-899`: `NewTaskPage` returns `<Page width="reading">…</Page>`, then `<NewTaskContent />` (`:900`), which renders its own `Page` (`:871`). This page has no hand-off.
  - `frontend/src/features/assignment/AssignmentPage.tsx:918-925`: `<TextsLoading/>`, then `<AssignmentContent/>`. Already fixed by R4b.
- **Keeps the same `Page` instance, so focus is kept** (both branches return `<Page>` from the same component at the same position, so React keeps the `Page` and its `h1`):
  - `GroupsPage.tsx:150/159`;
  - `IssuePage.tsx:842/851/858` and the later returns;
  - `StudentsPage.tsx:691/701`;
  - `LibraryPage.tsx:780/790`;
  - `NewLessonPage.tsx:584/593`;
  - `AccountSettingsPage.tsx:521`, `ProfileSettingsPage.tsx:395/406`, `MyDataPage.tsx:626/647`, `TeachingSettingsPage.tsx:403/424`, and `NotificationSettingsPage.tsx:246/267` (all `<Page><SettingsLayout>`).
- **Load inside one `Page`, so they are not affected**:
  - `body()` or `current()` helpers rendered inside the route's `Page`: `GroupPage.tsx:1254`, `StudentCardPage.tsx:1321`, `IssueAssignmentPage.tsx:577`, `InvitationPage.tsx:529`, `MyTutorsPage.tsx:75`, `UnsubscribePage.tsx:102`;
  - inline `texts.ready ? … : …` inside a `Page`: `HomeworkPage`, `IssuedPage`, `ReviewQueuePage`, `WelcomePage`, `ReclaimPage`, `BuilderPage`, `TodayPage`;
  - section components inside a page: the Home panels, `LessonWork`, `LessonIssues`, `RecentUpdates`, `StopStudying`, `QuickCreateLesson`.
- The R4b known-limitations row names `GroupsPage.tsx`, `IssuePage.tsx` and `ReviewPage.tsx`. By the check above, only `ReviewPage` loses focus; `GroupsPage` and `IssuePage` keep the same `Page`. The existing test `groups.spec.ts:319`, which holds the texts and asserts that the group page's heading keeps focus, shows the keep-same-`Page` pattern holding.
- `focusHeadingIfLost` and `focusIsLost` are in `frontend/src/components/ui/LoadState.tsx:37-46`. `headingHasFocus` is used by `LazyPage.tsx:13`.

## Decisions

1. **One shared placeholder.** Add `TextsLoadingPage` to `frontend/src/components/ui/LoadState.tsx`. It takes the texts state's `failed` and `retry` and an optional `width`. It renders a `Page` with `LoadFailed` or `DelayedLoading`. On unmount it hands focus over exactly as `LazyPage`'s `PageLoading` does, through one shared hook, `useHeadingHandOffOnUnmount`, that both use.
2. **Use it where the page remounts.** `AssignmentPage` drops its own `TextsLoading` for `TextsLoadingPage`. `NewTaskPage` and `ReviewPage` use it for their loading branch. `ReviewPage`'s unverified-email branch keeps its own `Page` with `ConfirmEmailPrompt`, placed with the same hand-off hook: that branch can also give way to `ReviewContent` when verification lands, the same remount.
3. **No change to pages that keep the same `Page`.** They already keep focus, and changing them adds risk without a fix.
4. **`LazyPage`'s `PageLoading`** calls the shared hook instead of its own copy. Its behaviour is unchanged.

## Owner decisions (2026-11-30)

1. **Scope of the fix: the shared placeholder and hand-off hook** for the three remounting pages (Assignment, NewTask, Review) and `LazyPage`; the other pages stay unchanged. Rejected: moving every texts placeholder in the inventory onto `TextsLoadingPage`, and copying R4b's local `TextsLoading` into the two pages.
2. **No regression tests for the pages that keep the same `Page`** beyond this plan's tests. Rejected: one focus test per such page.
3. **The R4b known-limitations row is resolved as fixed by this change**, with its page list corrected to the measured one. Rejected: leaving it open until a slice review.
4. **No end-to-end tests for Review and New task** (decided during implementation, when the planned tests turned out impossible). No in-app link reaches their texts-loading branch today:
   - every page that links to the review screen loads the `homework` texts itself first: the review queue, the issue page and the student card (`StudentCardPage.tsx:1203`);
   - the backend emits no `review` notification link: its link kinds are `student_card`, `my_tutors` and `assignment` (`backend/internal/domain/notifications.go`) and `my_data` (`backend/internal/domain/exports.go`), so Recent updates never links there;
   - the only opener of New task, the library's Create menu, renders only once the `homework` texts are ready.

   History can still reach the branch: reloading another page and pressing Back to a review screen loads the texts on the client, and the shared hook covers that case.

   Both pages are covered by the shared component test and by the existing `LazyPage` test, which runs through the same hook. Rejected: fixing only Assignment and `LazyPage`, and reaching the branch artificially through browser history.

## Verification tier and security trigger

- **Tier: standard.** It changes frontend focus behaviour in a shared component and three pages. One fresh standard reviewer checks the complete diff with the browser profile.
- **Security trigger: not met.** No authentication, authorization, upload, rendering of untrusted content, secret, logging or agent configuration is touched, and the change adds no request interception.

## Acceptance criteria

- `TextsLoadingPage` and `useHeadingHandOffOnUnmount` exist in `LoadState.tsx`. `LazyPage`, `AssignmentPage`, `NewTaskPage` and `ReviewPage` use them, and no local copy of the hand-off remains (`grep queueMicrotask(focusHeadingIfLost)` finds only the shared hook).
- The assignment page's end-to-end test that R4b added stays and keeps passing. Review and New task get no end-to-end test (owner decision 4).
- A component test of `TextsLoadingPage` (`frontend/src/components/ui/TextsLoadingPage.test.tsx`) asserts `document.activeElement` is the new heading after the placeholder unmounts while its `h1` had focus, and that focus is not moved when it was elsewhere.
- `frontend-checks` and the affected `e2e` specs pass in the change run.
- The R4b known-limitations row is resolved as fixed, with the measured page list and owner decision 4.

## Focus moves and their tests

| Move | Where | Test |
|---|---|---|
| Placeholder `h1` → loaded `h1` when the texts arrive | shared (Review, New task, Assignment) | component test `TextsLoadingPage.test.tsx`, `document.activeElement` |
| Same | Assignment | R4b's existing end-to-end test, `toBeFocused` |
| Same, for a lazily loaded page module | `LazyPage` | existing `frontend/src/routes/LazyPage.test.tsx`, through the same hook |
| Placeholder unmount with focus elsewhere → no move | shared | component test, `document.activeElement` |

## Implementation and test constraints

- No comments, no mocks. The component test drives the real router, `RouteFocus` and `Page` with a texts state the test controls.
- Arrange–Act–Assert with one Act per test (the arrival of the texts).

## Files and order of work

1. `frontend/src/components/ui/LoadState.tsx`: the hook and `TextsLoadingPage`; `frontend/src/components/ui/TextsLoadingPage.test.tsx`: the component test.
2. `frontend/src/routes/LazyPage.tsx`: use the hook.
3. `frontend/src/features/assignment/AssignmentPage.tsx`, `homework/NewTaskPage.tsx`, `review/ReviewPage.tsx`: use the placeholder.
4. `knowledge/reviews/slice-10-known-limitations.md`: the R4b row.
5. `knowledge/plans/feature-texts-heading-focus.md`: this plan.

None of these files is the lesson lobby or the threat model, which R9 is changing in parallel.

## Rendered-screen review

The placeholder looks the same as each page's current placeholder (a `Page` with `DelayedLoading`), so no screen changes. The readiness report states "not applicable" with that reason. If the reviewer disagrees, the three pages get a quick review at 1280, 800 and 360 px.

## Observability

None: no events change.

## Bundle

`LoadState.tsx` is already in the entry's static imports. The added component is small; `check:bundle` confirms the budget.

## Change checks

`frontend-checks` and the `e2e` specs the change affects, as the change-check table defines.

## Risks

- `ReviewPage`'s unverified-email branch also remounts when verification arrives. Decision 2 covers it with the hook, but no test exercises that path: it needs an email confirmation while a review screen is open, which no test does today. It is recorded as an open known limitation in `knowledge/reviews/slice-10-known-limitations.md`.
