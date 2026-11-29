# Task plan: R8, Settings (`feat/redesign-settings`)

Status: revision 3, 2026-11-29, approved by the owner on 2026-11-29 («Одобрить (рекомендую)») with the answers Q1 = A, Q2 = A, Q3 = A and Q4 = A, including that R8 takes over the ProfileSettingsPage underline item from R2b (pending owner review of the amended documents). Branch `feat/redesign-settings`, cut from `main` at `76c133b`. Drafted by the local Codex CLI and verified by the coordinating agent. The draft was read at `180fba1`; the facts were rechecked at `af18670` (R1a) and at local `main` `76c133b`, and no commit between them touches Settings. Revision 1 had a standard planning review (failed: 4 major, 10 minor) and a security-profile one (approve after fixes: 1 major, 7 minor). Revision 2 resolves every finding, listed in the section "Revision 2: resolutions" below, which overrides any earlier sentence it contradicts. Its scoped re-review (approve after minor fixes: 9 minor, no major) is resolved in the section "Revision 3: corrections" at the end, which also overrides earlier sentences. No code is written before approval. After approval the plan is committed as `knowledge/plans/r8-settings.md` in the change.

## Problem

Settings currently presents its sections as a wrapping horizontal list. The approved redesign calls for section navigation beside a calmer profile form. The drawing omits existing features and depicts unsupported email editing; copying it literally would remove functionality or introduce new account contracts.

R8 applies the visual direction while retaining Teaching, account preferences, optional emails, exports and security actions.

## Scope in and out

**In:** all five Settings pages for tutors and four for students; desktop section navigation; profile composition, avatar fallback and actions; responsive layout; lazy translations; focus and refusal coverage; corresponding design and threat-model amendments.

**Out:** new routes, email editing, session lists, immediate theme saving, API/schema changes, backend behavior, export processing, retention changes, dependencies, global frame changes and PHONE redesign. Existing narrow-screen usability remains mandatory.

## Facts the plan relies on, with file:line checked on the current tree

The draft was read at `180fba1`; the facts below were rechecked at `af18670` and `76c133b`. Line numbers may shift by a few lines.

Paths below are repository-relative:

- `knowledge/plans/ui-rework.md:198` admits the Settings reference study; `:218` assigns R8 to `feat/redesign-settings`, depends on RM and marks its security trigger met. The admission and supplementary-review rules are at `:173`.
- `knowledge/plans/redesign.md:36` records the owner’s decisions: selected themes, no underlined actions, retained omitted Settings features, confirmed destructive menus and one primary action. `:260` defines R8’s scope and acceptance; `:169` names its account/file/export contracts and threats.
- `frontend/src/features/settings/SettingsNav.tsx:12` lists Profile, Account, Notifications, tutor-only Teaching and My data. `:20` renders wrapping navigation links. `frontend/src/routes/router.tsx:48` loads Settings pages lazily; `:90` and `:105` retain their existing addresses.
- `frontend/src/features/settings/ProfileSettingsPage.tsx:42` accepts JPEG/PNG/WebP and limits the client selection to 5,000,000 bytes. `:125` uploads with `context=avatar`, then `:134` binds through the profile update. `:158` currently shows text when no avatar exists; `:189` removes immediately. `:219` saves name and tutor-only bio/subjects; `:248` announces success without taking focus.
- `frontend/src/features/settings/AccountSettingsPage.tsx:129` saves language, timezone and theme together. `:227` changes the password; `:361` ends all sessions; `:445` deletes using the password. `:530` holds Account actions in the page header.
- `frontend/src/components/ui/Form.tsx:113` focuses action errors. `frontend/src/components/ui/Avatar.tsx:13` already supplies the public avatar address and an isolated initial fallback.
- `knowledge/design/web/pages.md:457` specifies Settings, including password clearing, confirmation focus and role consequences; `:587` applies it to students without tutor-only sections. `knowledge/design/web/tokens.md:131` defines the 240 px label column; `:169` distinguishes route links from ARIA tabs.
- `knowledge/specs/accounts.md:62` specifies sessions/passwords and excludes email changes from MVP. `knowledge/specs/files.md:158` specifies avatars; `:268` requires confirmed email and password for export requests.
- `docs/development.md:178`, `:183` and `:188` now map this scope to frontend checks, backend checks and test shards, and all end-to-end shards. These current rules supersede older check-job lists in the example plans.
- `frontend/scripts/bundle-budget.ts:32` sets the entry limit to 184,000 bytes.

Reference: `knowledge/research/ui-reference-settings-2026-11-27.md`, especially `:24`, `:35`, `:43`, `:49`, `:82` and `:105`. It compares GitHub, Notion, Slack and Linear using dated first-party sources. Adopt section navigation, separate avatar updates and a single form Save; retain OVC’s confirmation and session semantics. External behavior was not rechecked; the study’s explicit uncertainties remain unverified.

## Decisions proposed

1. **Keep existing sections and addresses.** Preserve their current order. Security remains within Account; Language remains an account preference. Use ordinary navigation links with `aria-current="page"`, not ARIA tabs.
2. **Desktop composition.** Inside each route’s existing `Page`, introduce a Settings layout with a 218 px navigation column, 24 px gap and `minmax(0,1fr)` content column from 1024 px. Below 1024 px retain wrapping links above the section. Keep 44 px targets and existing stacked rows below 768 px. No nested focal cards or new sticky scrolling.
3. **Navigation and lifecycle.** Section activation changes the URL and focuses the destination heading through existing route behavior. Reload restores the addressed section; Back restores the previous address under existing navigation rules. Section changes discard unsaved forms as today; resizing neither remounts fields nor loses typing/focus. Keep loading and failures inside `Page`.
4. **Profile.** Show the avatar row, then vertically arranged name, tutor subjects and bio, with one right-aligned Save. Show the account’s email read-only with truthful confirmation status. No Change email control, session/device promise or tutor-only visibility hint for students.
5. **Avatar.** Reuse the shared initial fallback and the public avatar address (`files.md`: avatars are served without authentication by design), with an accessible photo description outside the decorative avatar. Upload remains separate from Save, retaining validation, busy coordination and refusals. Put Remove photo in a Photo actions menu with confirmation: Cancel initially focused; cancellation returns to the menu; success focuses the existing saved notice and displays the fallback.
6. **Preferences and security.** Keep language, searchable timezone and system/light/dark theme under Account’s Save. Keep password, sign-out-everywhere and account deletion flows and their existing menu placement. Preserve every Teaching and My data control.
7. **Save feedback.** Successful Profile and Account saves retain focus on Save and announce through the existing polite notice. Server refusals focus the inline alert, retain typed values and expose field errors; native invalid-field validation retains browser behavior. Do not introduce a new global error-summary pattern.
8. **Rendering and storage.** Render email, names and initials as isolated text. Introduce no storage key, URL data, telemetry or external request. Remove underlining from Settings actions and navigation while retaining native anchor semantics.

## Questions for the owner as multiple choice with a recommended option first

These are proposed approval questions, not recorded decisions.

- **Q1 — Section structure:** A **(recommended)** retain the five existing routes and Account’s security subsection; B split Security into a new route, requiring a revised route/focus plan; C another structure.
- **Q2 — Profile fields and theme:** A **(recommended)** read-only email in Profile, timezone and save-based theme in Account; B move timezone to Profile while retaining save-based theme, requiring revised save contracts; C another arrangement.
- **Q3 — Avatar removal:** A **(recommended)** confirmed Photo actions menu, applying owner decision 16; B omit removal from R8 pending a separate decision; C another behavior.
- **Q4 — Feedback:** A **(recommended)** retain polite Save success and focused inline server errors; B introduce focused success/error summaries, requiring a revised focus specification; C another pattern.

## Contracts, documents and threat model

Amend together:

- `knowledge/design/web/pages.md`: Settings layout, profile composition, photo confirmation, Save outcomes and narrow-width behavior.
- `navigation.md`: vertical Settings navigation, unchanged addresses and route semantics.
- `states.md`: approved English/Russian labels, hints and confirmation text.
- `tokens.md`: Settings navigation column and its breakpoint; retain existing row and theme rules.
- `docs/threat-model.md`: no change. No actor, asset, authority or data flow changes, and every control of T-1, T-2, T-13, T-14, T-18, T-34, T-37 and T-48 stays as written.

Retain `accounts.md`, `files.md`, API contracts and notification semantics unchanged. No new legal processing or consent/version change. Preserve upload/export diagnostics; add no event containing names, email, passwords, files or signed addresses.

## Texts

Keep existing section names, Save/Saved, password errors, role-specific deletion consequences, export notices and Teaching text.

Proposed lazy Settings additions:

| English | Russian |
|---|---|
| Change photo | Изменить фото |
| Photo actions | Действия с фото |
| Remove photo? | Удалить фото? |
| Your photo will be removed. Your initial will be shown instead. | Фото будет удалено. Вместо него будет показана первая буква имени. |
| Remove photo | Удалить фото |
| Email | Электронная почта |
| Confirmed / Not confirmed | Подтверждена / Не подтверждена |

Reuse existing equivalent keys where available. Avoid claims about email editing, devices or account restoration.

## Files and order of work

1. After review and approval, record `knowledge/plans/r8-settings.md`; refresh repository state and coordinate overlap with R2 feature actions.
2. Add `frontend/src/features/settings/SettingsLayout.tsx`; update `SettingsNav.tsx` and the five `*SettingsPage.tsx` consumers, including loading/error branches.
3. Restyle `ProfileSettingsPage.tsx`; implement its photo confirmation and read-only email. Adjust `SettingsRow.tsx` only if needed for the approved local layout.
4. Update `settingsTexts.en.ts`, `settingsTexts.ru.ts` and their typed loader surface if necessary; keep texts lazy.
5. Update the design documents and threat model listed above.
6. Extend `frontend/e2e/account-edge-cases.spec.ts`, `desktop-layout.spec.ts`, and add `settings-navigation.spec.ts`; adjust existing Settings suites only where the approved UI changes locators.
7. Complete rendered review, CI change checks, independent readiness reviews and the coordinator’s exact-tree merge gate.

One coherent R8 branch and commit; no new redesign row or split without approval.

## Bundle

No dependency or entry-level import is proposed. Estimate: under 2 KB additional gzip across lazy Settings code/texts; this is unmeasured, not a budget allowance.

Compare baseline and candidate build reports in CI. `check:bundle` must pass the existing 184,000-byte entry limit and other enforced budgets. Investigate accidental eager imports before proposing any budget change.

## Tests, named, Arrange-Act-Assert with one Act, no mocks

Run against the production frontend and real API/database. Each parameterized case is a separate test. Arrangement establishes state without asserting the behavior under test.

| Test | Arrange | One Act | Assert |
|---|---|---|---|
| “Settings sections navigate by keyboard and focus the heading” | Signed-in role; target link focused | Press Enter | Exact URL, current link, destination heading focused; correct role’s sections |
| “Reload keeps the addressed Settings section” | Open each allowed section | Reload | Same URL, current link and section heading shown (no focus claim: a first load does not move focus) |
| “Back restores the previous Settings section” | Navigate between two sections | Go back | Previous URL/current link; specified heading focus |
| “Settings reflow preserves typing and focus” | Typed, focused Profile field | Resize across 1024 px | Same value/focus; navigation changes orientation; no overflow |
| “Profile Save retains focus and announces success” | Valid changed fields | Save | Server read-back matches; Save focused; Saved announced |
| “A refused Profile save retains typing and focuses its error” | Tutor subjects “Математика, Математика” (a repeat the client does not remove; the API answers `422` `body.subjects` `invalid`) | Save | Alert focused; the Subjects field shows its error; the typed subjects are kept |
| “Account Save retains focus and persists preferences” | Changed timezone/theme | Save | Server read-back matches; Saved announced; Save focused |
| “Photo removal opens a confirmation on Cancel” | Account with avatar; menu open | Choose Remove photo | Confirmation, Cancel focused, avatar unchanged |
| “Cancelling photo removal preserves the avatar” | Confirmation open | Cancel | No removal; menu focused |
| “Confirming photo removal displays the initial and focuses its notice” | Confirmation open | Confirm | API avatar null; fallback visible; notice focused |
| “A student’s Profile shows only their own read-only email” | Student account | Open Profile | Own isolated email/status; no edit-email or tutor fields |

Retain existing named real-path coverage: avatar upload/removal and non-image refusal; password dialog close/reopen clearing; wrong password and deletion throttle; sign-out across browsers; timezone/system/fixed theme; email switches; Teaching code/unblock; export request, download, deletion and password clearing.

Update the existing avatar-removal test’s Arrange for its new confirmation. Do not weaken assertions. Add separate refusal or focus cases wherever the final diff introduces an uncovered transition.

## Rendered-screen review

Pending implementation. Apply `ovc-verify` and local `ui-design-review:ui-review` in the built-in browser, using synthetic data only.

Review every Settings section for both roles in Russian, both themes, at 1440, 1280, 1024, 800, 360 and 320 px. Include 200% text resizing, keyboard navigation, long email/name, initials/uploaded avatar, pending/refused saves, confirmation dialogs, unconfirmed accounts, populated/empty Teaching and export states.

Record each screen/state/width, finding and resolution. Screenshots remain in scratch; no remote design service.

## Tier, trigger and threats

**Standard tier; security trigger met.** This changes rendered account, avatar, export and deletion surfaces, as R8 explicitly states.

- **T-1/T-2:** retain password checks, throttling, session ending and dialog clearing.
- **T-13/T-14:** preserve upload validation and the public avatar address (`files.md`); render personal fields as text.
- **T-34/T-48:** retain deletion consequences, export confirmation, expiry and download behavior.
- **T-18/T-37:** no external processing, new persistence or policy relaxation.

Apply a fresh security-profile planning review before approval; fresh standard and separate security-profile reviews over the implementation diff before readiness. These reviews are pending.

## Change checks as CI change runs

Use the current table, not the examples’ older job lists:

`gh workflow run gate.yml --ref main -f sha=<40-hex commit> -f scope=change -f jobs=frontend-checks,docs-checks,e2e,backend-tests,backend-checks`

This covers the frontend checks; the documentation checks, which the draft's job list left out although the change amends `knowledge/` and `docs/`; all twelve end-to-end shards; all three backend-test shards, required by end-to-end changes; and Gitleaks, under `backend-checks`. Dispatch only outside a claimed/queued/running gate. Record run URLs, result lines and durations against ADR-0026.

No local checks are authorized by this drafting task. The coordinator’s later CI `full` run remains the merge gate.

## Acceptance criteria checkable without asking a person

1. Named navigation tests pass for every allowed role/section; addresses remain unchanged.
2. Computed navigation width is 218 px from 1024 px; narrow layouts have no horizontal overflow.
3. Save, refusal, resize and confirmation tests assert focus with `toBeFocused`.
4. Existing account, avatar, Teaching, email and export suites pass without weakened assertions.
5. Profile has one Save, read-only email, no email-edit control and no tutor fields for students.
6. Bundle and CI change checks pass; rendered-review evidence covers the stated matrix.
7. Updated specifications describe the implemented behavior; threat-model wording is marked pending owner review.

## Risks

Nested navigation reduces form width; test long Russian labels and existing 240 px settings rows. Layout wrappers can remount fields or disturb dialog focus. Photo confirmation overlaps R2 action work. Shared avatar reuse may affect accessibility or chunk ownership. CI duration and bundle growth remain unmeasured. Remote state and supplementary-review admission must be refreshed before implementation.

## Verification of the Codex draft (2026-11-29, at `af18670`)

Confirmed:

- **Sections:** `SettingsNav.tsx` lists Profile, Account, Notifications, Teaching (tutors only) and My data as wrapping `NavLink`s.
- **Avatar:**
  - removal is immediate (`ProfileSettingsPage.tsx` `save({ avatar_id: null })`);
  - the avatar notice takes focus;
  - the profile save announces through `LiveNotice` without taking focus.
- **Specs:**
  - the 240 px row column and the "Account actions" header menu are in `pages.md` Settings;
  - the mockup `settings.html` draws the sections Профиль, Уведомления на почту, Безопасность, Мои данные and Язык; timezone in Profile; and email with «Изменить», which has no contract;
  - the study `ui-reference-settings-2026-11-27.md` adopts the 218 px list, one Save, a separate avatar flow and destructive actions in menus, and leaves sections, timezone and read-only email as open points (Q1, Q2).

Corrected:

- **Change run:** `docs-checks` added; the draft's list omitted it.
- **Refusal test:** its Arrange relied on eleven subjects, which the client refuses before sending (`maxSubjects = 10`). It now names a real API refusal.
- **Reload test:** no longer claims heading focus on a first load.

Not verified by this pass: the external behaviour the reference study cites. It is dated 2026-11-27 and stays as the study records it.

## Revision 2: resolutions

This section is normative. Where an earlier sentence contradicts it, this section wins.

### R2b overlap and the class check (standard M1)

- `frontend/scripts/check-tailwind-classes.ts` lists `src/features/settings/ProfileSettingsPage.tsx` in `pendingInR2b`. The check fails a listed file that no longer underlines anything.
- R8 removes the Remove photo underline, so R8 takes over this item from R2b's scope and removes the file from `pendingInR2b` in the same change.
- The script joins the Files list.
- R2b's own plan, not yet written, must leave Settings out. The coordinator records that in R2b's row note when it plans R2b.
- `r2a-shared-actions.md` is a merged plan and stays as written.

### Estimates the umbrella plan requires (standard M3)

- **Entry size.** The entry and its static imports measured 177.1 KB of 184.0 KB (6.9 KB headroom) in `frontend-checks` of change run 46281897497 at `af18670`. Settings is a lazy route chunk, and its texts are a lazy section. The entry should grow by less than 0.2 KB, for the `Avatar` size variant only. The Settings chunk and texts should grow by less than 2 KB gzip. `check:bundle` must pass, and the readiness report quotes the new figure.
- **E2E cost.** 14 new or rewritten end-to-end tests (listed below) across three browser projects make about 42 runs.
  - Comparable Settings tests take about 2–3 s each, so that is about 100–130 s of serial time.
  - Over 12 shards, that adds roughly 10–20 s of wall time to a gate whose shards took 3.4 to 7.6 min in run 46281897497.
  - The `change` run's job times are compared with the CI check budget of ADR-0026. A multiple-choice question goes to the owner if the projection exceeds it.

### Existing tests whose assertions change (standard M4)

Wording decided:

- The photo control reads «Загрузить фото» while there is no photo and «Изменить фото» while there is one.
- The line «Фото не загружено.» is replaced by the initial in the avatar circle and the hint «Можно оставить инициалы».
- An uploaded photo keeps its accessible name «Фото: {name}». It is not decorative, so the shared `Avatar` gets a 96 px size with an `alt` for this use.

| Test | Today | After R8 |
|---|---|---|
| `account-edge-cases.spec.ts:531` (avatar removal) | Act: click «Удалить фото»; assert «Фото не загружено.» | Replaced by "Confirming photo removal displays the initial and focuses its notice" (Act: confirm in the dialog; assert the API's `avatar_id` is null, the initial shown, the notice focused); the menu and dialog opening move to Arrange |
| `account-edge-cases.spec.ts:551` (non-image refusal) | asserts «Фото не загружено.» stays | asserts the initial and the hint stay, and the refusal is focused |
| `accessibility.spec.ts:144` | img named «Фото: …» | unchanged: the photo keeps that name |
| Tests that locate the upload control by «Загрузить фото» | label | unchanged while there is no photo; tests that upload a second photo use «Изменить фото» |
| `signup.spec.ts:344` (pilot-1 step 3, bio on Profile) | Profile form | locators only; its step assertions are unchanged |
| `desktop-layout.spec.ts:157–161` and `:1289–1330` (Profile and Account cases) | row layout | locators only; the 240 px row assertions stay |

No other assertion changes. Criterion 4 names the suites that must pass: `session.spec.ts`, `session-cookie.spec.ts`, `session-transport.spec.ts`, `teaching-settings.spec.ts`, `email-settings.spec.ts`, `my-data.spec.ts`, `account-edge-cases.spec.ts` and `signup.spec.ts`.

### The photo-removal dialog (security major; standard minors 1 and 2)

- The dialog «Удалить фото?» opens on «Отмена». Its body says: «Фото будет удалено, вместо него появится первая буква имени. Это нельзя отменить.» It makes no restore claim, since the file gets a `storage_delete` row.
- While the removal request runs, the dialog cannot be closed and «Действия с фото» is unavailable. «Действия с фото» is also unavailable while an upload or a profile save is in flight, so a later avatar bind cannot race the removal.
- A refusal shows inside the dialog as an alert and takes focus; the avatar is unchanged. A `401`, because the sessions ended elsewhere, leaves through sign-in as every request does.
- Cancel and Escape close the dialog with no request and return focus to «Действия с фото». Success closes it onto the photo notice, which takes focus.
- Accepted residual: `avatar_id: null` removes whatever photo is current. If another tab uploaded a photo after the dialog opened, that photo is removed. The API has no conditional removal, and this is the account holder's own action.

### Layout, focus and widths (standard minors 3, 4, 5, 6, 7; security minor 6)

- The page header (the `h1` and, on Account, the «Действия с аккаунтом» menu) stands above both columns.
- The 218 px section list and the section sit below it from 1024 px. The layout is one CSS-only tree with no duplicated or swapped subtree, and the dialogs render outside the responsive wrapper. A resize therefore never remounts a field, a link or an open dialog.
- `tokens.md`: the sentence calling Settings sections "links styled as tabs" becomes "a section list of links, vertical from 1024 px", and the 218 px column joins the layout widths.
- `pages.md` Phone: the section links include My data, as `SettingsNav` already does.
- The shared `components/ui/Avatar.tsx` gains a 96 px size and joins the Files list. Its consumers are covered by the rendered review.

### More tests (standard minors 2, 3, 5, 8; security minors 1, 7)

The 14 end-to-end tests counted above:

1. "Settings sections navigate by keyboard and focus the heading", one per role.
2. "Reload keeps the addressed Settings section".
3. "Back restores the previous Settings section".
4. "Settings reflow preserves typing and focus".
5. "a focused Settings section link keeps focus across 1024 px".
6. "the Settings section list is 218 px beside the section at 1024 and 1440 px".
7. "Profile Save retains focus and announces success".
8. "A refused Profile save retains typing and focuses its error".
9. "Account Save retains focus and persists preferences".
10. "Photo removal opens a confirmation on Cancel".
11. "Cancelling photo removal preserves the avatar and returns focus to Photo actions".
12. "Escape in the photo removal dialog preserves the avatar and returns focus to Photo actions".
13. "every session signed out while the photo removal dialog is open leaves through sign-in and removes nothing", modelled on `my-data.spec.ts:282`.
14. "a student's Settings list has no Teaching link and /settings/teaching shows Not found".

The rewritten `:531` test is counted inside "Confirming photo removal…".

Two width checks at 1024 px in Russian:

- "the Teaching blocked-students table keeps Unblock on one line at 1024 px";
- "the My data export row keeps its action on one line at 1024 px".

Two component tests on the existing `FakeAuthServer` fake, since an end-to-end test cannot fail these requests without forbidden interception:

- `ProfileSettingsPage.test.tsx` › "a refused photo removal shows its alert inside the dialog with focus and keeps the avatar";
- `AccountSettingsPage` › "a refused Account save focuses its alert and keeps the chosen values".

Criterion 2 is proven by test 6. Criterion 7 becomes: "`pages.md` Settings and Student Settings, `navigation.md` Settings addresses, `states.md` Settings texts and `tokens.md` layout widths are amended in the change".

### Email and rendering (security minors 3, 4, 5)

- The read-only email renders in `<bdi>` (`dir="auto"`), wraps a long address, and never appears in the title, an address or diagnostics.
- «Подтверждена» / «Не подтверждена» comes from the current `Me` (`email_verified`).
- The page titles stay the fixed keys (`page.settingsProfile` and so on).
- No threat-model row changes; see Contracts.

### Study point on deletion (standard minor 9)

The study's "a sentence toward My data before deletion" is not adopted in R8. The deletion dialog's text is `docs/`-reviewed legal-adjacent wording, and R8 changes appearance only. The point stays open for a later change.

### Files added by revision 2

- `frontend/scripts/check-tailwind-classes.ts`
- `frontend/src/components/ui/Avatar.tsx`
- `frontend/src/features/settings/ProfileSettingsPage.test.tsx`
- an `AccountSettingsPage` component test

The `docs/threat-model.md` edit is dropped.

## Revision 3: corrections

### The full end-to-end test list and its cost (re-review minor 1)

Each line is one test. Parameterised cases count separately.

1. "Settings sections navigate by keyboard and focus the heading": one per allowed role and section. That is 5 for the tutor (Profile, Account, Notifications, Teaching, My data) and 4 for the student, so 9.
2. "Reload keeps the addressed Settings section": one per role, on Account, so 2.
3. "Back restores the previous Settings section": 1.
4. "Settings reflow preserves typing and focus": 1.
5. "a focused Settings section link keeps focus across 1024 px": 1.
6. "the Settings section list is 218 px beside the section": at 1024 px and at 1440 px, so 2.
7. "Profile Save retains focus and announces success": 1.
8. "A refused Profile save retains typing and focuses its error": 1.
9. "Account Save retains focus and persists preferences": 1.
10. "Photo removal opens a confirmation on Cancel": 1.
11. "Cancelling photo removal preserves the avatar and returns focus to Photo actions": 1.
12. "Escape in the photo removal dialog preserves the avatar and returns focus to Photo actions": 1.
13. "Confirming photo removal displays the initial and focuses its notice": 1, rewriting `account-edge-cases.spec.ts:531`.
14. "while a photo removal is held, Escape leaves the dialog open and Photo actions is unavailable": 1. The removal `PATCH` is held by a `page.route` handler that later calls `route.continue()` with no arguments, as ADR-0009 item 9 allows.
15. "every session signed out while the photo removal dialog is open leaves through sign-in and removes nothing": 1.
16. "a student's Settings list has no Teaching link": 1.
17. "a student opening /settings/teaching sees Not found": 1.
18. "A student's Profile shows only their own read-only email": 1. It proves criterion 5.
19. "the Teaching blocked-students table keeps Unblock on one line at 1024 px": 1.
20. "the My data export row keeps its action on one line at 1024 px": 1.

That is 30 tests, about 90 runs across three engines. At about 2–3 s each, it adds about 180–270 s of serial time. Over 12 shards that is roughly 15–25 s of wall time. The comparison with the ADR-0026 budget stays as in revision 2.

### Test fixes (re-review minors 2, 3, 4, 5, 8)

- **Two Acts.** Test 14 of revision 2 is split into tests 16 and 17 above.
- **Busy and race controls.** Test 14 above covers them.
- **Component tests.** `frontend/src/lib/api/fakeTransport.ts` joins the Files list:
  - `FakeAccountSeed` gains an optional avatar identifier, so Photo actions can appear in a component test;
  - both component tests use `failNextAccountRead()` as the refusal, since `writeAccount` reads the account first and so answers `503`.
- **Success focus.** It uses Account's pattern after a password change: a keyed `FocusedNotice` rendered after the dialog closes. `FormNotice`'s own rule would leave focus on Photo actions. Test 13 asserts the notice is focused.
- **Criterion 4** also names `accessibility.spec.ts` and `desktop-layout.spec.ts`.

### Texts (re-review minor 6)

| Key | English | Russian |
|---|---|---|
| upload photo (no photo) | Upload photo | Загрузить фото |
| change photo (a photo) | Change photo | Изменить фото |
| photo actions | Photo actions | Действия с фото |
| initial hint | Without a photo, your initial is shown. | Без фото показывается первая буква имени. |
| removal title | Remove photo? | Удалить фото? |
| removal body | Your photo will be removed and your initial shown instead. This cannot be undone. | Фото будет удалено, вместо него появится первая буква имени. Это нельзя отменить. |
| removal confirm | Remove photo | Удалить фото |
| email label | Email | Электронная почта |
| email state | Confirmed / Not confirmed | Подтверждена / Не подтверждена |

These replace the earlier Texts table and the hint «Можно оставить инициалы».

### Phone bullet (re-review minor 9)

Adding My data to the `pages.md` Phone bullet corrects the specification to match existing code (`SettingsNav.tsx` already lists it). It is not a phone redesign, and the wording is marked pending owner review.
