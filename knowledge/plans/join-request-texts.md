# Task plan: move the join-request texts out of the entry (`chore/join-request-texts-section`)

Status: approved by the owner on 2026-12-03 with the answer under Owner decisions, and with no separate preview, since its loading and failure states reuse the existing patterns. Written against `main` at `1b2a8926`; rechecked on the `main` the change is rebuilt on.

## Problem and goal

- **The budget.** The owner decided on 2026-12-03 to free room in the entry budget now. After R12 the entry is expected at 184.7 of 185.0 KB, measured with the largest language chunk.
- **The texts.** The `joinRequests` block of the global texts (`frontend/src/lib/i18n/ru.ts:278-302` and its `en.ts` twin, 23 strings) loads with every page. Only the Students page and the Today page's Needs attention use it.
- **The goal.** Move the block into a lazy feature section, as `studentList`, `groups` and `homeworkPanels` are. That frees about 0.38 KB gzip of the entry; the estimate is from the block's size in both language chunks.
- **No budget change.**

## Facts at `1b2a8926`

- **Users of the keys:** `features/students/JoinRequests.tsx` uses 20 of them; `JoinRequests` and `HomeJoinRequestList` are exported from `:437` and `:501`.
  - `JoinRequests` is rendered by `features/students/StudentsPage.tsx`, which already waits for its `studentList` section through `useFeatureTexts` (`:650`).
  - `HomeJoinRequestList` is rendered by `features/home/NeedsAttention.tsx:90`.
- **One key stays global:** `joinRequests.codeHint` is read by `features/home/InviteCard.tsx:30`, the tutor code card on Today, which does not load the section.
- **The section mechanism:** `lib/i18n/featureTexts.ts` (`useFeatureTexts(section, loaders)` loads both languages once and reports `ready` and `failed`), the section registry `FeatureSections` (`lib/i18n/resources.ts:26-47`) and the per-feature loader files such as `features/students/listTexts.ts`.
- **Key names:** a section's keys are addressed as `<section>.<key>` (for example `t('studentList.lists')`), so a section named `joinRequests` keeps every call site's key unchanged.

## Changes

1. **The new section `joinRequests`:**
   - `features/students/joinRequestTexts.ru.ts` and `.en.ts` hold the block's strings, except `codeHint`;
   - `features/students/joinRequestTexts.ts` holds the loaders;
   - the section is added to `FeatureSections`.
2. **Remove the block from `ru.ts` and `en.ts`.** `codeHint` moves to the global `teaching` group as `teaching.codeHint`, next to the code texts it explains, and `InviteCard.tsx:30` reads it there.
3. **The Students page** waits for both of its sections before it renders its lists. It follows the existing `studentList` pattern: loading and failure render inside the page's `Page`, as the focus rule requires.
4. **Needs attention on Today** loads the section with `useFeatureTexts('joinRequests', …)` in the component that renders `HomeJoinRequestList`.
   - While it loads, the join-request part shows the delayed-loading line inside its own section. If loading fails, it shows the load-failure line with Retry, as the Home panels do (`CheckedPanel.tsx`).
   - The rest of the page renders at once, and no focus moves.
5. **`check:bundle`** reports the new figure. The entry's limit stays 185 KB.
6. **Docs:**
   - `knowledge/design/web/states.md`, only if it names the global `joinRequests` block or a chunk column for these keys (rechecked at the branch cut);
   - `knowledge/architecture/detailed.md`, only if it lists the feature sections.

   No `docs/` change.

## Tier and trigger

- **Tier:** standard; one fresh standard reviewer.
- **Security trigger:** not met. The change moves texts between chunks, with no route, request, authorization, rendering of new data or configuration change.

## Acceptance criteria

1. `git grep -n "^  joinRequests: {" frontend/src/lib/i18n/ru.ts frontend/src/lib/i18n/en.ts` prints nothing, so no top-level `joinRequests` block remains (the nested `teaching.joinRequests` key is unrelated and stays), and `git grep -n "codeHint" frontend/src/lib/i18n` prints the two `teaching.codeHint` lines.
2. `FeatureSections` has `joinRequests`, and `tsc` (`frontend-checks`' typecheck) passes, which proves the Russian and English sections have the same keys.
3. **`check:bundle` in the change run's `frontend-checks`** prints the entry with the largest language chunk at least 0.3 KB below the figure of the last gate run on the same base.
   - The readiness report quotes both lines.
   - The limit line still says 185 KB.
4. The existing join-request tests pass unchanged in subject:
   - the Students page's Vitest and Playwright join-request tests;
   - Today's Needs attention join-request tests (`today.spec.ts`, `needsAttention.test.tsx`);
   - the InviteCard code-hint test.
5. **New Vitest:** "Needs attention shows its join requests once the join-request texts load, and the rest of the page renders before them", with the real section loaders. It has one Act, and focus is asserted unchanged with `document.activeElement`.
6. **Rendered-screen review** on the local stack, with a synthetic tutor holding one pending join request: Students and Today, ru and en, 1280 and 360 px, light and dark. The screens must look the same as before; the review records it. This needs a laptop slot.

## Observability, budget and risks

- **Observability:** none; no event or log changes.
- **Budget:** −0.3 to −0.4 KB of entry. The Students and Home chunks each gain one small dynamic import. The new section chunk is about 0.4 KB per language.
- **Risk: a brief loading line in Needs attention on a cold first load.** The section is small and both Home and Students preload it together with their other sections. The rendered review checks that no layout jump is visible.
- **Risk: an overlap with R15 and R12.** Neither touches `JoinRequests.tsx`, `InviteCard.tsx` or the `joinRequests` keys. The branch is cut after R15 merges.

## Owner decisions

Decided by the owner on 2026-12-03: A, `codeHint` moves to the global `teaching.codeHint`.

Decided by the owner on 2026-12-03: the failure-state test and its injected text loaders are dropped; the shared load-failure and Retry path is not retested here, and the loading-state test uses the real loaders.

## Owner question as asked

Where does the moved `codeHint` go?

- **A (recommended):** the global `teaching.codeHint`. It stays global because InviteCard sits on Today, which loads only the sections it needs.
- **B:** into a new `teachingCode` feature section with the other tutor-code texts. That frees a little more, but changes the InviteCard and settings loading too.
