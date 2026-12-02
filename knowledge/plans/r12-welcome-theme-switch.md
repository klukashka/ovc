# Task plan: R12, a theme switch on the public pages (`feat/redesign-welcome-theme-switch`)

Status: approved by the owner on 2026-12-01 with every recommended answer; committed in its own change. Row R12 of the [interface rework plan](ui-rework.md#7-changes-in-order) (revision 23), which depends on R10 and on the reference study row RS-welcome-theme-switch, merged at `9156382b`. Planned read-only at `main` `903593e3`; the facts below were rechecked at `9156382b`, where no file they cite had changed apart from two lines of `docs/threat-model.md` and one of `knowledge/design/web/pages.md` outside T-37 and the public frame. Statements this change adds to `docs/` stay pending owner review.

Implementation notes (2026-12-02): the two placements of decision 1 are one shared `SwitchPlacement` type in `frontend/src/components/frame/switchPlacement.ts`, which `LanguageSwitch.tsx` and `ThemeSwitch.tsx` both take, so `LanguageSwitch.tsx` changes too (its strip placement drops the side padding to 8 px and the group's own background); the signed-out header is its own component that reads the desktop breakpoint through `useMediaQuery` and renders one tree per layout, so that each keeps its decided tab order; when the viewport crosses 1024 px while a header control has focus, focus moves to the same control, found by its accessible name, in the other tree: a keyed, empty child of each layout records the focused header control in its layout-effect cleanup, which React runs while the old layout is still in the page, and a layout effect on the layout refocuses that control in the new one only when nothing else has focus; and the component tests that sign out while the frame stays mounted (`PublicFrame.test.tsx` and `signOut.test.tsx`) provide fixed media queries through `MediaQueriesContext`, as ADR-0009 item 16 allows; the page list of the shown-on test opens `/reset-password` without a token, which renders the same page with nothing to strip, and adds the other token pages, `/verify-email`, `/invite` and `/unsubscribe`, opened without a token; the reload test is named for what it proves, the choice applied again after a reload with no account write, and observes requests from before the choice.

## Problem

The public Welcome page at `/` (row R10, [task plan](r10-welcome.md)) offers no way to choose a light or dark theme. In the owner's review of the local demo of 2026-11-30 a visitor who is not signed in could only follow the system scheme, or whatever theme the last account used in that browser left behind.

The theme is an account preference chosen on Settings, Account ([FR-1.6](../../docs/requirements/functional.md), [tokens: theme selection](../design/web/tokens.md#theme-selection)). Nothing in the public frame writes it.

## Desired outcome

- Every page in the public frame (Welcome, Sign in, Sign up, the password and token pages, the legal pages and Not found for an anonymous visitor) shows a theme control in its header, after the language switch, as long as no one is signed in.
- Choosing a value applies it at once, without a reload or a request, and keeps it for the next visit in that browser through the existing `ovc.theme` key, which `/theme-init.js` already applies before first paint.
- At sign-in the account's theme replaces the visitor's choice, exactly as today.
- Focus stays on the pressed option. The header still fits 320 px without sideways scroll, with 44 px targets.

## Scope in and out

**In:**

- a `ThemeSwitch` component in `frontend/src/components/frame/`, rendered by `PublicFrame` after `LanguageSwitch`;
- one shared function that writes and applies a theme preference, used by the switch and by `applyAccountPreferences`;
- two outline icons for the dark and system options, beside the existing `SunIcon`;
- global texts for the control in `frontend/src/lib/i18n/ru.ts` and `en.ts` (the public frame is in the entry, so it cannot use the lazy Settings texts);
- the specification, token and threat model amendments listed below.

**Out:**

- the API, the account's stored theme and Settings, Account, which keeps its save-based field;
- seeding a new account's theme from the visitor's choice, which would change the sign-up request;
- the signed-in frame and its pages;
- a theme control on signed-in public pages, unless the owner chooses it (question Q3);
- clearing preference keys at sign-out, unless the owner chooses it (question Q4);
- new storage keys, cookies or Content Security Policy sources;
- the palette itself, which is row R17.

One branch, one commit. No split or new row is proposed.

## Facts checked at `903593e3`

Paths are repository-relative.

- `knowledge/plans/ui-rework.md:228` holds R12 ("met: public page, bounded browser storage"), `:222` its study row; `:177` names R12 to R17 as redesign rows.
- The study `knowledge/research/ui-reference-welcome-theme-switch-2026-12-01.md` recommends a three-value control in the public frame header after the language switch, local only while signed out, the account winning at sign-in. Its open points are the number of values, the control's form, signed-in public pages and the texts.
- The owner's static mockup (not a specification, untracked, `backend/tmp/mockup/ovc-updates.html` in the main checkout, tab "Welcome") draws two segments, «☾ Тёмная» and «☀ Светлая», after the language control, with no system option.
- `frontend/src/components/frame/PublicFrame.tsx`:
  - `:67` the header, `flex-wrap` with `gap-4`;
  - `:71`–`:82` the `LanguageSwitch`, which saves through `PATCH /api/v1/users/me` only when signed in (`:73`), guarded by attempt and session epoch (`:33`–`:62`);
  - `:83`–`:107` Sign out when signed in, otherwise the Sign in and Sign up links.
- `frontend/src/components/frame/LanguageSwitch.tsx:27`–`:45`: a `role="group"` labelled `language.label` with `aria-pressed` buttons of `min-h-11`; the pattern the new control follows.
- `frontend/public/theme-init.js:14`–`:19`: reads `ovc.theme`; `light` or `dark` is applied, any other value falls back to `prefers-color-scheme`, and `data-theme-preference` records `light`, `dark` or `system`.
- `frontend/src/app/accountPreferences.ts`: `:9` `resolvedTheme`, `:16`–`:26` `followSystemTheme` (follows system changes while the preference is `system`), `:28`–`:37` `applyAccountPreferences` writes `ovc.theme` and both attributes.
- `frontend/src/main.tsx:66`–`:79`: the account's preferences are applied once per adopted account; `followSystemTheme` is installed once.
- `frontend/src/lib/preferences/store.ts:1`–`:7`: `ovc.theme` is already a known key; `:21`–`:37` a refused write keeps the value for the open page and logs `preference_write_refused` with the error kind only.
- `frontend/src/app/context.ts:53`–`:65`: `MediaQueriesContext`, `fixedMediaQueries` and `useMediaQuery`, which component tests may fill with fixed values (ADR-0009 item 16).
- `frontend/src/components/ui/icons.tsx:45` `SunIcon`; there is no moon or system icon.
- `frontend/src/features/settings/settingsTexts.ru.ts:36`–`:41`: «Тема», «Как в системе», «Светлая», «Тёмная» (lazy Settings texts).
- `frontend/src/lib/i18n/ru.ts:8`–`:12`: the global `language` section.
- `frontend/src/routes/router.tsx:113`–`:146` and `frontend/src/routes/Gate.tsx:74`–`:82`: the guest and public audiences and anonymous Not found render `PublicFrame`; the legal pages render it signed in too.
- `knowledge/design/web/navigation.md:9` (public frame) and `:40` (public frame on phones) name only the logo, the language switch and the links.
- `docs/threat-model.md:84`, T-37: closed-set preference values; "The keys survive sign-out and account change, since nothing clears them"; the accepted residual that on a shared browser the next person sees the last account's language, theme, sidebar form and panel widths.
- `frontend/e2e/preferences.ts:3`–`:9` `knownPreferenceKeys`; `frontend/e2e/welcome.spec.ts:246` (language focus) and `:259` (320 px, measures only `header a, main a`).
- `frontend/scripts/bundle-budget.ts:32`: entry limit 184 KB. The R10 plan recorded 177.1 KB at `af18670`; the figure at `903593e3` is not measured and the change run reports it.

## Decisions

1. **Placement.** In `PublicFrame`'s header, after `LanguageSwitch` and before Sign in and Sign up, so every page in the public frame has it and the tab order is logo, language, theme, links. On phones (below the `desktop` breakpoint) the header takes exactly two rows at 360 and 320 px: row 1 holds the logo at the start and Sign in and Sign up at the end; row 2 holds the language group and the theme group side by side on one shared strip with a thin divider, still two separate groups with their own names; the language buttons' side padding drops from 12 px to 8 px on phones, and every label stays in full. The phone header's DOM order follows its visible order, so the phone tab order is logo, Sign in, Sign up, language, theme. Measured in Golos Text 14 px, row 1 needs 273 px and row 2 281 px against 288 px of usable width at 320 px; logo, language and theme in one row (376 px) or logo and theme above language and links (401 px) do not fit two rows with 44 px targets (the owner's choice of 2026-12-01 after the static preview, pending owner review).
2. **Values.** `system`, `light` and `dark`, matching the account preference, unless the owner chooses two (Q1).
3. **Control.** A `role="group"` labelled «Тема» with one `aria-pressed` button per value, styled like `LanguageSwitch`, in the form the owner chooses (Q2). Each button is at least 44 × 44 px below the fine-pointer desktop size, as in `LanguageSwitch.tsx:39`.
4. **Pressed state.** Read once at mount from the preference store and normalised to the closed set (anything else is `system`), then held in component state; it never reads the DOM.
5. **Choosing.** One function `applyThemePreference(preference, store, root, prefersDark)` in `accountPreferences.ts` writes `ovc.theme`, sets `data-theme-preference` and `data-theme`; `applyAccountPreferences` calls it instead of its own three lines. `prefersDark` comes from `useMediaQuery(darkSchemeQuery)`. `followSystemTheme` keeps following the system while the preference is `system`. No request is sent.
6. **Signed in.** The control renders only while the session is not signed in (Q3, recommended A). The account's theme stays a Settings choice.
7. **At sign-in.** Unchanged: `applyAccountPreferences` replaces the visitor's choice with the account's theme.
8. **At sign-out.** Unchanged unless the owner chooses otherwise (Q4).
9. **Focus.** Pressing a button keeps focus on it; the buttons never unmount on a choice.
10. **Icons.** `MoonIcon` and `SystemIcon` (a screen outline) join `icons.tsx` in the existing outline style (1.3 px strokes, `currentColor`), hidden from assistive technology; no emoji or typographic symbols stand in for them ([tokens](../design/web/tokens.md), Icons).

## Texts, Russian binding, English translation

| Key | Russian | English |
|---|---|---|
| `theme.label` (group name) | Тема | Theme |
| `theme.system` | Как в системе | Same as the system |
| `theme.light` | Светлая | Light |
| `theme.dark` | Тёмная | Dark |

The words equal the Settings texts (`settingsTexts.ru.ts:36`–`:41`), so the two places read alike. With icon segments (Q2 A) the option words are each button's accessible name and its `title`.

## Owner decisions

Decided by the owner on 2026-12-01 by a multiple-choice question: every question below answered with its recommended option (Q1 to Q4 A).

Open, each to be answered as a multiple-choice question:

- **Q1. Which values does the control offer?**
  - A (recommended): System, Light and Dark, the same three values as Settings; a visitor can return to following the system.
  - B: Light and Dark only, as the mockup draws; once used, the visitor cannot return to the system scheme without clearing site data.
- **Q2. What form does the control take, given the 320 px header?**
  - A (recommended): three icon buttons (screen, sun, moon) in one segmented group, each named by its word for assistive technology and in a tooltip; about 132 px wide.
  - B: three text buttons «Как в системе», «Светлая», «Тёмная»; the header wraps to a second row on phones and at 1024 px with the English labels.
  - C: one «Тема» button opening a menu of the three words; one more press for every change.
- **Q3. Does the control show on public pages while someone is signed in (the legal pages)?**
  - A (recommended): no; signed in, the theme stays a Settings choice and nothing new writes the account.
  - B: yes, and a choice is saved at once through `PATCH /api/v1/users/me` with the language switch's ordering, epoch guard and "not saved" alert; this differs from Settings' save-based theme.
- **Q4. Sign-out leaves the last account's theme in `ovc.theme`, so a visitor who is not signed in sees it. T-37 records this as an accepted residual. Change it in R12?**
  - A (recommended): no; keep the recorded residual. The new control lets the next visitor change it in one press, and the language, sidebar and panel keys behave the same way.
  - B: yes, for the theme only: every sign-out path resets `ovc.theme` to `system` and applies it; T-37 and its sign-out test change.
  - C: yes, for theme and language: both are reset at sign-out; the sign-in page's language then follows the browser.

## Contracts, documents and threat model

Amend in the change:

- **`knowledge/design/web/navigation.md`:** `:9` Public frame names the theme control after the language switch, shown only while no one is signed in, local only, replaced by the account's theme at sign-in; `:40` the phone header becomes two rows, logo and links, then the language and theme groups on one strip, with the tab order following the visible order.
- **`knowledge/design/web/tokens.md`, Theme selection (`:184`–`:186`):** a signed-out visitor chooses the theme in the public frame; the choice is stored under the same key and replaced by the account's preference at sign-in.
- **`knowledge/design/web/states.md`:** the four texts above, in a new "Public frame" section before [Phone frame](../design/web/states.md#phone-frame).
- **`docs/threat-model.md`, T-37 (pending owner review):** the theme key is now also written by a signed-out visitor through the public frame, still only one of the closed values `system`, `light` or `dark`, through the one preference store; no new key, cookie, request or policy source; the residual sentence is kept (Q4 A) or replaced by the reset (Q4 B or C). It cites the new storage test. T-14, T-18 and T-28 are examined and unchanged: the control renders fixed texts only, logs nothing new and touches no address.
- **`knowledge/plans/r12-welcome-theme-switch.md`:** this plan.

Unchanged: the API and its OpenAPI document, `accounts.md`, `theme-init.js`, `security-headers.ts`, `observability.md` and ADR-0009.

## Files and order of work

1. After approval, commit this plan on `feat/redesign-welcome-theme-switch`, cut from current `main`.
2. `frontend/src/app/accountPreferences.ts` (`applyThemePreference`) and `frontend/src/components/ui/icons.tsx` (`MoonIcon`, `SystemIcon`).
3. `frontend/src/components/frame/ThemeSwitch.tsx` and `ThemeSwitch.test.tsx`; `PublicFrame.tsx` renders it; `PublicFrame.test.tsx` gains its case.
4. `frontend/src/lib/i18n/ru.ts` and `en.ts` (`theme` section).
5. With Q4 B or C only: the sign-out paths in `PublicFrame.tsx:22`, `Sidebar.tsx` and `SignedInFrame.tsx`, through one shared function.
6. `frontend/e2e/welcome.spec.ts` (new tests and the changed 320 px test) and, with Q4 B or C, `frontend/e2e/session.spec.ts`.
7. The design documents and `docs/threat-model.md`.
8. Rendered-screen review, the CI change run, independent readiness reviews, then the coordinator's exact-tree gate.

## Tests: named, Arrange–Act–Assert with one Act, no mocks

**Vitest, `frontend/src/components/frame/ThemeSwitch.test.tsx`** (memory preference store, `fixedMediaQueries`, the real i18n instance, `document.documentElement`):

| Test | Arrange | One Act | Assert |
|---|---|---|---|
| `choosing Dark presses it, applies the dark theme and remembers the choice` | switch rendered, store empty, light scheme | click «Тёмная» | `aria-pressed` true on Dark only; `data-theme` and `data-theme-preference` are `dark`; store holds `dark` |
| `choosing System applies the scheme the media query reports` | store holds `light`, dark scheme | click «Как в системе» | `data-theme` `dark`, `data-theme-preference` `system`, store `system` |
| `the pressed button keeps focus after a choice` | switch rendered, Light focused | click «Светлая» | `document.activeElement` is the Light button |
| `a stored value outside the closed set shows System pressed` | store holds `sepia` | render the switch | System pressed; nothing written |

**Vitest, `frontend/src/components/frame/PublicFrame.test.tsx`:** new `the theme switch is absent while someone is signed in` (the existing signed-in harness at `:42`; assert no group named «Тема»). With Q3 B it is replaced by the ordering and epoch tests mirrored from `:106` and `:127`.

**Playwright, new in `frontend/e2e/welcome.spec.ts`** (production build, real backend, synthetic accounts; each parameterised case is its own test):

| Test | Arrange | One Act | Assert |
|---|---|---|---|
| `public theme switch: choosing Dark on Welcome applies it and keeps focus on Dark` | Welcome open, light scheme, Dark focused | press Enter | `html` `data-theme` and `data-theme-preference` `dark`; Dark `toBeFocused`; `aria-pressed` true |
| `public theme switch: a signed-out choice is applied again after a reload, with no account write` | Welcome, requests observed, Dark chosen | reload | `data-theme` `dark` on `html` once the document loads; no request to `/api/v1/users/me` with `PATCH` |
| `public theme switch: System under a light colour scheme applies the light theme` | Welcome, light scheme, Dark chosen | choose System | `data-theme` `light`, `data-theme-preference` `system` |
| `public theme switch: System follows a change of the colour scheme to dark` | Welcome, light scheme, System chosen | emulate the dark scheme | `data-theme` `dark` |
| `public theme switch: a signed-out choice stores only the known preference keys` | anonymous context | choose Dark on Welcome | `localStorage` keys within `knownPreferenceKeys`, `ovc.theme` is `dark`; `sessionStorage` empty; `document.cookie` empty |
| `public theme switch is shown on <page>` (`/login`, `/signup`, `/forgot-password`, `/privacy`, and the token pages `/reset-password`, `/verify-email`, `/invite` and `/unsubscribe` opened without a token: 8) | anonymous context | open the page | group «Тема» with three buttons visible |
| `the account's theme replaces a signed-out choice at sign-in` | account with theme `light` saved through the API; Dark chosen on `/login` | sign in through the form | `data-theme` `light`; `ovc.theme` `light` |
| `public theme switch is hidden on a public page while signed in` (Q3 A) | tutor signed in through the API | open `/privacy` | no group «Тема»; the language switch is visible |
| `the phone header takes two rows at <width>` (360 and 320 px: 2) | anonymous context at that width | open `/` | the header's height equals two rows (124 px within 2 px), the language and theme groups share the second row's top, and nothing scrolls sideways |
| `the phone header tabs from the links to the language and theme` | anonymous context at 360 px; focus on «Зарегистрироваться» | press Tab | «Русский» `toBeFocused` |

With Q4 B or C, new in `frontend/e2e/session.spec.ts`: `signing out resets the theme to the system scheme for the next visitor` (Arrange: account with theme `dark`, signed in; Act: sign out from the account menu; Assert: `/login`, `data-theme-preference` `system`, `ovc.theme` `system`), and C adds the same for language.

**Changed:** `frontend/e2e/welcome.spec.ts:259` "welcome at 320 px has no sideways scroll and 44 px targets" measures `header a, header button, main a`, so the three theme buttons and the two language buttons are held to 44 px; its count floor rises from 7 to 12. `welcome.spec.ts:246` (language focus) is unchanged.

**Kept unchanged and required to pass:** `account-edge-cases.spec.ts:528` "the system theme follows the colour scheme", `:540` "a fixed theme ignores the colour scheme", `:730` "stored keys are known preferences", `session.spec.ts:109` and `:130` (storage after sign-out), and every `colorScheme` test.

**Cost:** 20 new end-to-end tests × 3 engines = 60 runs, about 80–125 s serial across 12 shards. The readiness report quotes each job's execution time from the change run.

## Focus moves and their tests

| Move | Rule | Test |
|---|---|---|
| Choosing a theme | focus stays on the pressed button | `public theme switch: choosing Dark on Welcome applies it and keeps focus on Dark` (`toBeFocused`); `the pressed button keeps focus after a choice` (`document.activeElement`) |
| The viewport crosses 1024 px while a header control has focus | focus moves to the same control in the other layout | `narrowing below 1024 px keeps focus on the same header control` and `widening to 1024 px keeps focus on the same header control` in `PublicFrame.test.tsx` (`document.activeElement`); `a crossing after focus left the header for the page leaves focus on the page` for the case where no header control has focus; in a real browser, `the public header keeps focus on Dark when narrowing below 1024 px` and `the public header keeps focus on Dark when widening to 1024 px` in `welcome.spec.ts` (`toBeFocused`) |
| Sign-in after a choice | the existing route-change focus | the existing sign-in tests |
| Sign-out (Q4 B or C) | the existing route-change focus | the existing sign-out tests |

No other focus move is added.

## Rendered-screen review

Pending implementation, under `.claude/skills/ovc-verify/SKILL.md` "Rendered-screen review": the local stack through `tools/dev-env.sh`, synthetic accounts only, the built-in browser, never during a gate, an end-to-end run or a measurement; screenshots stay in the scratch folder.

- **Screens:** Welcome, Sign in, Sign up choice, Forgot password, Reset password after its token is stripped from the address, and Privacy anonymous; Privacy signed in (Q3 A: no control); Not found anonymous.
- **States:** each of System, Light and Dark pressed, in Russian and English; Dark pressed with a light system scheme and System pressed with a dark one; keyboard focus on a theme button.
- **Widths:** 1440, 1024 and 390 px, plus the skill's 1280, 800 and 360 px, and Welcome at 320 px and with 200 % text.
- **Themes:** light and dark for every screen, since the control switches them.
- **Skill:** local `ui-design-review:ui-review`, or `design:design-critique` with `design:accessibility-review`, with no remote connector.
- **Checks:** the phone header takes exactly two rows at 360 and 320 px without clipping; the pressed state is visible in both themes with at least 3:1 non-text contrast; each button's tooltip and name match; 44 px targets; tab order logo, language, theme, links on desktop and logo, Sign in, Sign up, language, theme on phones.
- **Record:** screen, state, role, width, theme, skill, finding and resolution.

## Verification tier and security trigger

**Standard tier. The security trigger is met:** the change adds a control to every public page and a new writer of browser storage on a page reached without a session (T-37's closed-set rule), and R12's row marks it met. T-27 examined: the control also appears on the token pages (password reset, email confirmation, invitation), where it sends no request, makes no navigation and leaves the address untouched, so a token-bearing address never reaches it. With Q3 B it also writes the account from a public page (T-1, T-2 session continuity, as the language switch does); with Q4 B or C it changes the sign-out paths. One fresh standard reviewer and one separate security-profile reviewer cover the complete diff.

## Change checks as a CI change run

`gh workflow run gate.yml --ref main -f sha=<40-hex commit> -f scope=change -f jobs=frontend-checks,docs-checks,e2e,backend-tests,backend-checks`

- `frontend-checks`: `typecheck`, `lint`, `format:check`, `test`, `build`, `check:classes`, `check:bundle` and the documentation checks;
- `docs-checks`: as in the R10 change run;
- `e2e`: all 12 shards;
- `backend-tests`: all 3 shards, which the `frontend/e2e/` row of the development guide requires;
- `backend-checks`: Gitleaks.

Dispatched only while no gate is claimed, queued or running. No local checks. The coordinator's CI `full` run is the merge gate.

## Acceptance criteria, checkable without asking a person

1. Every new and changed test named above passes in the change run on the candidate commit, and the kept tests pass unchanged.
2. `git grep -n "ovc.theme" frontend/src frontend/public` prints only `store.ts` and `theme-init.js`, as at `903593e3`; `git grep -n "localStorage" frontend/src` prints only `store.ts`.
3. `git grep -n "PATCH" frontend/src/components/frame/ThemeSwitch.tsx` prints nothing (Q3 A).
4. `check:bundle` passes with the entry at or below 185.0 KB, the limit the owner raised from 184 KB on 2026-12-01 for the react-router 8.5.3 security update (`docs/development.md`, `check:bundle`), and the readiness report quotes the figure.
5. The rendered-review table covers every listed screen, state, width and theme, with each finding resolved or recorded.
6. `navigation.md`, `tokens.md`, `states.md` and T-37 are amended in the change, and the `docs/` wording is marked pending owner review.

## Observability impact

None new. A refused storage write already logs `preference_write_refused` with its error kind only (`store.ts:35`); the value is never logged. No request, frame or server event is added (Q3 A).

## Entry-bundle impact

`PublicFrame` is reached from the entry through `Gate`, so the switch, two icons and the four global texts per language land in the entry and its language chunk. Estimate +0.4–0.7 KB gzip. If the entry would pass 185.0 KB, the icons are drawn with fewer path commands first; the budget is never raised.

## Known-limitations rows

None planned. Rows are added only under the after-fix and rerun rules. With Q4 A, T-37's accepted residual stays as recorded; it is not a new row.

## Risks

- **Header crowding.** Language, theme and two links on 320 px fit two rows only in the chosen arrangement, with 7 px to spare; a longer label or a wider font breaks it, so a new test asserts the phone header's height at 320 px (two rows) and that the language and theme groups share row 2; the changed 320 px test and the rendered review hold the 44 px targets and no sideways scroll.
- **Two writers of one key.** The visitor's choice and the account's preference both write `ovc.theme`; the account wins at every adoption (`main.tsx:66`–`:77`), and the switch is gone once signed in (Q3 A), so it never shows a stale pressed state.
- **System scheme changes.** Covered by `followSystemTheme` reading `data-theme-preference`, which the shared function sets.
- **Icon meaning.** A screen icon for "system" is the least familiar; the tooltip and the accessible name carry the word, and the rendered review checks it in both languages.
- **Shard balance.** New tests in `welcome.spec.ts` lengthen its shard; the readiness report compares per-shard times with the latest `main` run.
