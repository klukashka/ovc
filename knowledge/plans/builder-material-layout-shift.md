# Keep the builder's layout still when a save brings a material's download address

Status: approved by the owner on 2026-12-01; a standard-tier fix of the open flaky-test entry of `[firefox-1] e2e/builder.spec.ts` pilot-2 step 5 in `knowledge/reviews/slice-10-known-limitations.md`.

## Problem

The pilot-2 step 5 record of the merge gate <https://github.com/klukashka/ovc/actions/runs/46531257424> (job `e2e (5)`) ends with a template save request, its answer 14 ms before the next click, and a click on «Добавить блок» that landed on an empty `div`. The add-block menu never opened.

- When a tutor chooses a material, the builder knows its title and file name but not its download address. The address arrives only with the template's save answer (`displayEntries` in `frontend/src/features/builder/display.ts`).
- Until then the material block (`MaterialEditor` in `frontend/src/features/builder/BlockCard.tsx`) renders no «Скачать» link.
- When the answer arrives, the link appears and pushes everything below it, «Добавить блок» included, one line down.
- The layout shift is a defect for people as well: a click aimed at the button can land on the card instead.

## Outcome

The material block's height does not change when the save answer brings the address. The «Скачать» line is always rendered as one link element, so React keeps the same node and focus never drops: until the address arrives it has no `href`, carries `role="link"`, `aria-disabled`, `tabIndex` 0 and a description «Станет доступно после сохранения шаблона», at reduced opacity and the same 44 px minimum height; then it gets its `href` and `download`. Step 5 and its record stay unchanged.

## Files

- `frontend/src/features/builder/BlockCard.tsx` and the builder texts: the always-rendered «Скачать» line and its description.
- `knowledge/design/web/pages.md`: the builder's material block line, pending owner review.
- `frontend/e2e/builder.spec.ts`: a test in the material picker group.
  - **Arrange:** hold the template save with the existing `holdSaves` helper (a `page.route` handler that only holds the request and continues it unchanged), choose a material, and wait for the unavailable «Download» link.
  - **Arrange, continued:** record the «Add block» position on the page (its box plus the scroll offset, so a scroll caused by the click does not count), then release the save and wait for the «Download» link.
  - **Act:** click «Add block».
  - **Assert:** the position on the page is unchanged and the button is expanded.
- `frontend/e2e/builder.spec.ts`: a second test, in which focus on the unavailable «Download» stays on it when the save answer makes it a link (`toBeFocused`).
- `knowledge/reviews/slice-10-known-limitations.md`: the entry is fixed, with the record's evidence.

## Tier and checks

- **Tier:** standard. The security trigger is not met: rendering of a control that already existed, with no trust boundary.
- **Review:** one fresh standard reviewer.
- **Change checks:** frontend-checks, the e2e job and docs-checks, run in CI.
- **Rendered-screen review:** the builder with a material block in both states, at 1280 px, in both themes.

## Acceptance criteria

1. The new test passes in CI's `e2e` job in Chromium, Firefox and WebKit.
2. Pilot-2 step 5 passes in the same run.
3. The rendered-screen review shows the unavailable «Скачать» and the link at the same height.
