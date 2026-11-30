# Task plan: R2b, feature actions (`feat/redesign-feature-actions`)

Status: approved by the owner on 2026-11-30; implemented in the change `feat/redesign-feature-actions` (row R2b of the interface rework plan). Statements that this change adds to `knowledge/` design documents stay pending owner review. Facts checked at `main` `df5c181c`.

## Sources

- **Umbrella plan** `knowledge/plans/redesign.md`: section 3 items 6 (`:45`) and 16 (`:55`); section 5 rows "Action rules versus sample details" (`:149`) and "Links outside messages" (`:152`); section 7 "R2a / R2b" (`:217`–`:221`: scope `:219`, acceptance `:221`); section 8 item 4 (`:291`).
- **`knowledge/plans/ui-rework.md`** section 7, row R2b (`:206`): trigger "met: token and legal links, downloads, confirmations", depends on R2a; the Settings profile page's underline item (`ProfileSettingsPage.tsx`) moved to R8 by the owner's decision of 2026-11-29, so R2b leaves Settings out. R8 has merged and removed that file from the pending list.
- **R2a plan** `knowledge/plans/r2a-shared-actions.md` (merged as `d2d076e8`): the owner's answers (`:141`–`:152`), the pending-list mechanism (`:171`–`:180`), divergences 1 (no `inlineLinkClass`, `:184`), 3 (`BackLink` takes `onLeave`, `:186`), 5 (text buttons proven by the class check alone, `:188`–`:192`) and 7 (`pages.md` unchanged, `:194`).
- **Reference study** `knowledge/research/ui-reference-actions-2026-11-27.md`, checked 2026-11-27 (GOV.UK `:25`–`:29`, USWDS `:31`–`:35`, Primer `:37`–`:42`, Atlassian `:44`–`:47`, agreement `:51`–`:57`, OVC adoption table `:59`–`:69`). It names R2b as its second consumer (`:3`).
- **Specifications:** `knowledge/design/web/tokens.md` "Shared interface rules" › "Actions, links and Back" (`:151`–`:157`) and Components › "Text button" (`:138`); `knowledge/design/web/pages.md` Month (`:131`), lesson Materials (`:198`–`:199`), Accept invitation (`:49`), Groups and group page (`:279`), Issue assignment template picker (`:377`), My tutors (`:578`); `docs/threat-model.md` T-27 (`:74`), T-35 (`:84`).
- **R2a's rendered-screen review** (2026-11-28, of R2a's commit `05001f6`; its record is not in the repository, so facts 14 and 18 restate its two items for R2b): one should-fix (the student confirmation banner's Resend alignment) and one nice-to-have (the sign-up pages' "Уже есть аккаунт? Войти" against check-email's underlined "Войти").
- **Structure** follows the merged task plans `r7a-homework-library.md` and `r1a-sidebar-rail.md`.

## Problem

R2a changed the shared `linkClass` and `textButtonClass` and added a class check that refuses an underline at rest outside running text. Eight feature files still define their own underlined link or text-button classes. They sit on the check's named pending list `pendingInR2b`, which R2b must empty. One more standalone link, the invitation page's privacy policy link, is underlined at rest through the shared `LegalLink`, but the class check charges that class to `SignUpPages.tsx`, a running-text file, so the check cannot see it.

## Outcome

- The four feature text buttons (Month "+{n} more", the two pickers' path entries, the invitation page's sign-out) use `textButtonClass`: no underline, a `hover` background, the shared focus ring.
- The standalone feature links (Sign in's two links, lesson material titles, the group member name, the tutor list's Messages links, the invitation's privacy policy link) have no underline at rest and an underline on hover.
- Links inside sentences keep their underline (the sign-up consent, the acceptance line, the check-email "Sign in", Markdown, message bodies).
- A text button that starts a line under left-aligned text starts its label flush with that text (D11): the student confirmation banner's "Send the link again" (the R2a should-fix), the tutor's "Sign out to use a student account" on the invitation page and, from 768 px, the student's "Use another account" when Accept is hidden. The pickers' root path entry keeps its padding (D11).
- Elements, addresses, handlers, `target`, `rel`, `referrerPolicy`, refs, keys, ARIA attributes and focus moves are unchanged.
- `pendingInR2b` is removed; the class check keeps every guard and the running-text and `pendingInR3` lists.

## Scope

In scope:

| File | Today (`df5c181c`) | After |
|---|---|---|
| `frontend/src/features/auth/SignInPage.tsx` | local `linkClass` with `underline` (`:18`), used by Forgot password? and Sign up (`:177`–`:184`) | the local constant is deleted; `linkClass` is imported from `Form.tsx` (the import at `:5` gains it) |
| `frontend/src/features/auth/InvitationPage.tsx` | local `textButtonClass` with `underline` and `aria-disabled:no-underline` (`:50`–`:51`), used by `SignOutInPlace` (`:93`–`:104`); the privacy link renders `<LegalLink to="/privacy">` (`:84`–`:91`) | the local constant is deleted; `textButtonClass` joins the existing `Form.tsx` import (`:9`–`:22`, which already imports `linkClass`); `SignOutInPlace` takes a required `className: string` (D11): `TutorExplanation` (`:365`) passes `flushTextButtonClass`, `AcceptPanel` (`:440`) passes `textButtonClass` while Accept shows and `tabletFlushTextButtonClass` while it is hidden; the privacy link passes `placement="standalone"` |
| `frontend/src/features/auth/SignUpPages.tsx` | `LegalLink` (`:93`–`:107`) always `text-accent-text underline`; used in the consent sentence (`:126`) and the acceptance line (`:142`) | `LegalLink` takes a required `placement: 'sentence' \| 'standalone'`; both existing calls pass `placement="sentence"`; the `Link`, `target`, `rel` and hidden "(opens in a new tab)" stay in one place |
| `frontend/src/features/schedule/LessonMaterials.tsx` | title anchor `inline-flex min-h-11 items-center break-words text-accent-text underline` (`:108`) | `` `${linkClass} break-words` ``; `linkClass` joins the `Form.tsx` import (`:6`–`:12`) |
| `frontend/src/features/schedule/MonthGrid.tsx` | "+{n} more" button `inline-flex min-h-11 items-center rounded-sm px-2 text-small text-accent-text underline` (`:73`) | `textButtonClass` (new `Form.tsx` import) |
| `frontend/src/features/schedule/MaterialPicker.tsx` | path entry buttons `inline-flex min-h-11 items-center text-accent-text underline` (`:111`) | `textButtonClass` (D11: no start margin); joins the import at `:6` |
| `frontend/src/features/homework/TemplatePicker.tsx` | the same path entry class (`:101`) | `textButtonClass`, as in the material picker; joins the import at `:6` |
| `frontend/src/components/frame/StudentConfirmation.tsx` | Resend `ActionButton` with `className={textButtonClass}` (`:24`–`:26`) under the banner sentence (`:23`), added by R2a | `` className={`${textButtonClass} -ms-3`} `` (D11); the R2a should-fix |
| `frontend/src/features/groups/GroupPage.tsx` | `MemberLabel` link `block truncate py-3 text-strong text-accent-text underline desktop:py-0` (`:617`) | `block truncate py-3 text-strong text-accent-text hover:underline desktop:py-0` (D3) |
| `frontend/src/features/tutors/TutorList.tsx` | card link `self-start text-accent-text underline max-tablet:inline-flex max-tablet:min-h-11 max-tablet:items-center` (`:98`); table `MessagesLink` `inline-flex min-h-11 items-center px-2 text-small whitespace-nowrap text-accent-text underline` (`:189`) | card: `underline` becomes `hover:underline`, the box unchanged (D3); table: `` `${linkClass} text-small whitespace-nowrap tablet:px-2` ``, and the past table's tutor, ended and actions columns each `w-1/3` on phones with their tablet widths kept, so the past row's link fits at 360 px without a sideways scroll; `linkClass` imported from `Form.tsx` (new import) |
| `frontend/scripts/check-tailwind-classes.ts` | `pendingInR2b` (`:41`–`:50`), merged with `pendingInR3` at `:64` | `pendingInR2b` deleted; `pending: pendingInR3` |

Screens reached transitively: the signed-in frame's confirmation banner of an unverified student (`SignedInFrame.tsx:113`), on every signed-in page; Sign in (`/login`); Accept invitation (signed out, tutor, student, invalid); Schedule Month; the lesson page's Materials and its Attach material dialog; New lesson and Edit lesson "This and following" (`MaterialsField`, `NewLessonPage.tsx:466`, `LessonDialogs.tsx:345`); Issue assignment's template picker (`IssueAssignmentPage.tsx:147`); the group page's members; the student's Home (`TutorList`, `HomePage.tsx:92`) and My tutors (`CurrentTutorTable`, `PastTutorTable`, `MyTutorsPage.tsx:17`).

Out of scope: Settings (moved to R8, merged); Messages' `Quote.tsx` and `Conversation.tsx` (R3); the builder's own `features/builder/MaterialPicker.tsx` (not on the list, no underline); any new action, menu or confirmation; which element is primary; texts and translations; backend, API, schemas, authorization, signed-address lifetimes and security headers; `Form.tsx`, `BackLink`, Markdown and the focus hooks; dependencies, lint, test harness or budget settings.

## Facts the plan relies on (checked at `main` `df5c181c`)

1. `frontend/src/components/ui/Form.tsx:10` `linkClass = 'inline-flex min-h-11 items-center text-accent-text hover:underline'`; `:17`–`:18` `textButtonClass = 'inline-flex min-h-11 items-center rounded-md px-3 text-small text-accent-text hover:bg-hover aria-disabled:opacity-60'`. No `inlineLinkClass` exists (R2a divergence 1).
2. `frontend/scripts/check-tailwind-classes.ts`: the empty-analysis guard `:31`–`:34`; `runningTextFiles` `:35`–`:40` (`MessageBody.tsx`, `Markdown.tsx`, `SignUpPages.tsx`, `CheckEmail.tsx`); `pendingInR2b` `:41`–`:50`, exactly the eight files above; `pendingInR3` `:51`–`:54`; the stale-pending explanation `:58`; missing classes `:61`, `:66`–`:69`; joined classes `:74`–`:79`. The rule charges each class to the file whose `className` uses it, following imported constants and both branches of a conditional (`scripts/tailwind-classes.test.ts:43`, `:83`, `:123`), so `LegalLink`'s classes count against `SignUpPages.tsx`.
3. `grep -n underline` over the eight files finds exactly the nine uses in the scope table (`SignInPage.tsx:18`, `InvitationPage.tsx:51`, `LessonMaterials.tsx:108`, `MonthGrid.tsx:73`, `MaterialPicker.tsx:111`, `TemplatePicker.tsx:101`, `GroupPage.tsx:617`, `TutorList.tsx:98`, `:189`); `SignUpPages.tsx:102` is the `LegalLink` class.
4. `InvitationPage.tsx` renders `PrivacyPolicyLink` in the ready state (`TutorProfile`, `:79`) and beside the invalid-link alert (`:531`–`:537`). `SignOutInPlace` is used for a tutor (`TutorExplanation`, `:365`) and a student (`AcceptPanel`, `:440`); after sign-out `SignedOutPanel` focuses Create account through `useFocusWhenLost` (`:53`–`:61`, `:310`–`:311`).
5. `LessonMaterials.tsx:90`–`:112`: the anchor's `href` is `materialAddress` (`features/schedule/materials.ts:38`), which calls `downloadAddress` (`lib/files/downloadAddress.ts:23`, accepting only `/api/v1/files/{attachment}` on this origin with one `t`); `referrerPolicy="no-referrer"`; a picture (`opensAsPicture`, `materials.ts:42`) gets `target="_blank"`, `rel="noopener noreferrer"` and the hidden `signUp.opensInNewTab`.
6. `MonthGrid.tsx:38`–`:44`: after "+{n} more" the effect focuses the fourth lesson link (`lessonsShownPerDay = 3`, `:11`); the button unmounts once the day is expanded (`:66`).
7. Both pickers' `FolderPath` (`MaterialPicker.tsx:78`–`:120`, `TemplatePicker.tsx:68`–`:110`) render ancestors as `<button type="button">` and the current step as a focusable `<span tabIndex={-1} aria-current="location">`; opening a step focuses the current step (`MaterialPicker.tsx:247`–`:258`, `:323`, `:336`; `TemplatePicker.tsx:228`–`:238`, `:272`, `:283`).
8. `GroupPage.tsx:612`–`:624`: `MemberLabel` links `/students/{relationship_id}` with `display_name` as its text; `GroupPage.tsx` already imports `linkClass` (`:30`). `GroupPage.test.tsx:191`–`:221` renders `MemberLabel` and queries `.text-text-muted` for the account name, which the change does not touch.
9. `TutorList.tsx:95`–`:102` and `:181`–`:194`: Messages links go to `/messages/{channel_id}` and are absent when `channel_id` is `null`. `TutorList` is used only on Home (`HomePage.tsx:92`); My tutors uses the two tables.
10. Every touched page is a lazily loaded route (`routes/router.tsx:27`, `:39`–`:47`, `:62`–`:74`). The exception is `StudentConfirmation.tsx`: `SignedInFrame.tsx:43` imports it, `routes/Gate.tsx:6` imports `SignedInFrame`, and `Gate.tsx` is a first-load module (`scripts/bundle-budget.ts:40`, `firstLoadModules`). `-ms-3` and `tablet:-ms-3` appear nowhere in `src/` today, so each adds one rule to the global stylesheet. `scripts/bundle-budget.ts:95` also limits a student's Home first load to 250 KB.
11. Existing tests that guard the touched behaviour (kept unchanged): `invitations.spec.ts:291` (tutor sign-out keeps the invitation and focuses Create account), `:399` (the privacy link from an emailed, a copied and an invalid invitation: `href="/privacy"`, `target="_blank"`, `rel="noopener noreferrer"`, empty referrer, opener cleared, no token in the address), `:671` and `:689` (phone, Russian policy link), `:713` (phone: Accept and "Use another account" stacked at full width, via `stackedAtFullWidth`, `:653`–`:662`); `legal.spec.ts:177` (the invitation form's consent and terms links without the token); `accessibility.spec.ts:80` and `:93` (Back link and consent link computed decoration); `schedule.spec.ts:1642` (Month "+{n} more": 44 px targets, the fourth lesson focused); `lesson.spec.ts:1030`, `:1050`, `:1071`, `:1094`, `:1226`, `:1263`, `:1278`, `:1305`; `homework.spec.ts:773` (opening a folder in the template picker focuses the current path step) and the two picker tests after it; `groups.spec.ts:290` (44 px member targets at 360 px), `:412`; `desktop-layout.spec.ts:796` (Home's tutor Messages link and My tutors' Messages are 44 px targets on a phone); `ending.spec.ts:431`; `features/schedule/materials.test.ts:33`; `scripts/tailwind-classes.test.ts:223`–`:285`.
12. No test covers an ancestor path entry of the template picker; the material picker has one (`lesson.spec.ts:1050`).
13. `knowledge/design/web/tokens.md:138` still describes the text button as "`text-muted` label with no box; `text` on hover", which contradicts the shared rule at `:152` (`accent-text`, `hover` background); `:157` names `pendingInR2b`. `pages.md`, `navigation.md` and `states.md` contain no underline wording.
14. `knowledge/reviews/slice-10-known-limitations.md:237` says the rendered-screen review of R2a's `05001f6` had "one should-fix … carried into R2b", without describing it; no file in the repository records it. R2a's rendered-screen review described it: in the student confirmation banner (unverified student, every width, both themes) "Отправить ссылку ещё раз" carries the text button's 12 px side padding, so its label starts 12 px right of the banner text above it, while the tutor's banner link sits flush; it proposes that a standalone text button under left-aligned text cancel its start padding in that consumer (for example a negative start margin) and that R2b check the same alignment on its other consumers.
15. `frontend/scripts/bundle-budget.ts:31` sets `entryLimit = 184 * kilobyte`. The last entry figure recorded in the repository is 177.1 KB at `af18670` (`knowledge/plans/r10-welcome.md:97`, `r5b-schedule-quick-create.md:253`); later merged changes (R1b, R10, R5b and others) touched the entry graph, so the current figure is unknown here.
16. `frontend/src/components/frame/SignedInFrame.tsx:107`–`:124` `ConfirmationBanner`: a `section` named "Подтверждение email" / the `frame.confirmationLabel` text (`ru.ts:54`) holding one `flex flex-wrap items-center gap-x-3 gap-y-1` row (`:111`); a student gets `StudentConfirmation` (`:113`); a tutor gets the sentence and `<Link to="/verify-email" className={linkClass}>` (`:116`–`:119`), which has no side padding. `StudentConfirmation.tsx:23` renders the sentence `frame.studentConfirmationBody` (`ru.ts:57`–`:58`) and `:24`–`:26` the Resend `ActionButton` with `textButtonClass` (`px-3`), so a wrapped Resend's label starts 12 px right of the sentence, and an unwrapped one 24 px after it (gap plus padding) against the tutor link's 12 px. No test covers the banner's layout; `invitations.spec.ts:211`–`:212` reads its text.
17. `frontend/src/features/schedule/LessonParts.tsx:375`: a lesson block is `border-l-4 … px-2`, so its text starts 12 px inside the Month cell; the old "+{n} more" (`px-2`) started 8 px in, and `textButtonClass` (`px-3`) starts it at 12 px, in line with the blocks above. `InvitationPage.tsx` `TutorExplanation` (`:360`–`:368`) stacks the notice and the sign-out in a `flex-col items-start` section; `AcceptPanel` (`:434`–`:441`) puts the sign-out in a row after Accept from 768 px and, on a phone, stacked at the column's full width, which `invitations.spec.ts:713` checks through `stackedAtFullWidth` (`:653`–`:662`). Each picker's path is an `ol` whose first item is the root (`MaterialPicker.tsx:88`–`:92`, `TemplatePicker.tsx:78`–`:82`), under the dialog's search field; at the root it is the unpadded current-step `span`.
18. The R2a review's nice-to-have for R2b: the sign-up pages' "Уже есть аккаунт? Войти" (`signUp.haveAccount`, `ru.ts:183`) is a whole-line link with `linkClass` in its own paragraph (`SignUpPages.tsx:41`–`:45`, `:260`–`:264`), with no underline at rest, while check-email's "Войти" follows the sentence `checkEmail.signInMeanwhile` in the same paragraph with `` `${linkClass} underline` `` (`CheckEmail.tsx:94`–`:97`).

## Decisions

1. **Shared classes, no new primitives.** Text buttons use `textButtonClass`; standalone links use `linkClass` where its box equals the existing box, with layout additions as separate literal tokens after a space (never glued to `${`). No `inlineLinkClass` is added: no running-text consumer changes its class (owner decision 3).
2. **Semantics stay.** Path entries and "+{n} more" stay `<button type="button">`; route links stay React Router `Link`; material titles stay `<a>`. No `onClick` navigation replaces a link.
3. **Where a link owns a box that `linkClass` would break, only `underline` becomes `hover:underline`.** `GroupPage.tsx:617` needs `block truncate` for the one-line ellipsis that `tokens.md` "Table" requires of member names and `py-3`/`desktop:py-0` for its phone target (`groups.spec.ts:290`); `inline-flex` would stop the ellipsis. `TutorList.tsx:98` is 44 px only below 768 px (`desktop-layout.spec.ts:796`) and compact in the desktop card. Both then follow the standalone-link rule (no underline at rest, underline on hover) with their own boxes, as `DataTable.tsx` `rowLinkClass` already does.
4. **`LegalLink` gets a placement.** `LegalLink` gains `readonly placement: 'sentence' | 'standalone'` (required, so every call states it) and draws `className={placement === 'sentence' ? 'text-accent-text underline' : linkClass}`, with `linkClass` joining the existing `Form.tsx` import (`SignUpPages.tsx:13`). `ConsentField` and `AcceptanceLine` pass `sentence`; `PrivacyPolicyLink` passes `standalone`. `to`, `target="_blank"`, `rel="noopener noreferrer"` and the hidden "(opens in a new tab)" stay in the one component, so T-27's attributes keep a single source. The component has an explicit `ReactElement` return type as today.
5. **The class check is tightened, not changed.** `pendingInR2b` and its spread are deleted and `underlineProblems` receives `{ runningText: runningTextFiles, pending: pendingInR3 }`. No algorithm, guard, allowlist entry or explanation text changes; no `no-underline` is added to mask anything.
6. **Focus and lifecycle are untouched.** Refs, keys, `aria-current`, `aria-disabled`, `aria-busy`, handlers, effects and mount boundaries stay as they are. R2b adds no programmatic focus move.
7. **Labels stay names.** Display names, titles and folder names stay text nodes from the current contracts; identifiers remain keys and address parts only.
8. **Documentation lives in `tokens.md`, as R2a decided (divergence 7).** `pages.md`, `navigation.md` and `states.md` are unchanged.
9. **E2E coverage is added only where the class check cannot see** (the `LegalLink` placement, charged to a running-text file) or where a focus move of a restyled control has no test (the template picker's path entry); one public-page pair proves the shared link class at rest and on hover in all three browsers; T5 and T6 prove the start alignment of D11, which no class check can see. Text buttons are otherwise proven by the class check, as R2a divergence 5 accepted.
10. **One change.** If the implementation finds another underlined action outside this scope, or the alignment of D11 needs more than a start margin in a consumer, work stops and the plan is amended with the owner's approval.
11. **A text button under left-aligned text starts flush with it (the R2a should-fix).** The fix lives in the consumer, not in `textButtonClass`, because the same class sits in rows, cells and beside other buttons where the padding is right. A consumer whose text button starts a line under left-aligned text adds `-ms-3` (a logical start margin equal to `px-3`) after the shared class, separated by a space; the label then starts where the text above starts, and on a shared line it stands one 12 px gap after the text, like the tutor's link (fact 16), while the hover background reaches into the gap. Per consumer of `textButtonClass` in R2b's scope:
    - `StudentConfirmation.tsx` Resend: `-ms-3` (the should-fix).
    - `InvitationPage.tsx` `SignOutInPlace`: it takes a required `readonly className: string` and passes it to its `ActionButton`. Two module constants sit beside the imports: `flushTextButtonClass` (the text button class followed by `-ms-3`) and `tabletFlushTextButtonClass` (the text button class followed by `tablet:-ms-3`), each a whole class after a space, so the class check resolves them.
      - `TutorExplanation` passes `flushTextButtonClass`, because the button stands under the notice.
      - `AcceptPanel` passes `textButtonClass` while Accept shows. From 768 px it follows Accept in a row. On a phone it fills the column, where a negative margin would make it wider than the column and break `invitations.spec.ts:713`.
      - While Accept is hidden (`email_not_verified` or `invitation_email_mismatch`, `InvitationPage.tsx:435`–`:439`), `AcceptPanel` passes `tabletFlushTextButtonClass`. From 768 px the button then starts a line alone under the refusal; on a phone it stays the full-width stretched item with no margin. The condition reuses the expression that hides Accept, held in one `const`.
    - Picker path (`MaterialPicker.tsx`, `TemplatePicker.tsx`): no margin. `FolderPath` sits inside `flex max-h-64 flex-col gap-3 overflow-y-auto` with no side padding (`MaterialPicker.tsx:310`, `TemplatePicker.tsx:266`), so `-ms-3` would clip the root entry's hover fill and focus outline at the scroll box's edge. The root label therefore starts 12 px right of the search field. This is accepted: the path is a row of buttons separated by "/", in which the padding marks each target. The scroll box gets `-m-1 p-1`, so the root entry's 2 px focus outline with its 2 px offset is not clipped at the box's edge. The rendered review checks the root entry at rest, on hover and with keyboard focus.
    - `MonthGrid.tsx` "+{n} more": no margin; with `px-3` its label already lines up with the lesson blocks' text (fact 17).
    The rendered-screen review checks this alignment on every one of them at every width. The reference study supports the rule: USWDS's "unstyled" button looks like a link but stays a button (`ui-reference-actions-2026-11-27.md:33`), so a minor action under text reads as a link-like control and starts where the text starts.
12. **The R2a nice-to-have for R2b is not taken.** "Уже есть аккаунт? Войти" is one link whose label is the whole line, in a paragraph of its own: a standalone link, so `linkClass` (no underline at rest) is right by `tokens.md:153`. Check-email's "Войти" follows a sentence inside the same paragraph: running text, underlined by `tokens.md:154`. The difference follows the rule rather than breaking it. The review's note that `SignUpPages.tsx` "moves to `inlineLinkClass`" in R2b came from an early version of the R2a plan; R2a's divergence 1 withdrew it, and owner decision 3 keeps it out.

## Owner decisions

The owner decided on 2026-11-30:

1. **Scope and treatment.** R2b changes the eight files of `pendingInR2b` and the invitation's privacy link through `LegalLink`'s placement. Shared classes are used where the box matches. The group member name and the Home tutor card's Messages link keep their boxes and only swap `underline` for `hover:underline` (D3). Text buttons that start a line under left-aligned text start flush with it (D11), except the pickers' path.
2. **Threat model.** No amendment: no trust boundary's behaviour changes, and T-27 (`docs/threat-model.md:74`) already states the invitation privacy link's contract (plain address, new tab, `noopener noreferrer`). The threat mapping is recorded in this plan and in the readiness report.
3. **No `inlineLinkClass`.** No running-text consumer changes, and R2a's divergence 1 defers it to the change that restyles one.

## Contracts, documents and threat model

- `knowledge/design/web/tokens.md`:
  - `:138` Components › "Text button": replaced by "Text button: `accent-text` label with no underline and a `hover` background on hover, as the shared rule [Actions, links and Back](../design/web/tokens.md#shared-interface-rules) defines (redesign change R2b, pending owner review)."
  - `:153` Standalone link: add "the invitation page's privacy policy link is a standalone link that still opens in a new tab (`LegalLink` with `placement="standalone"`); a link that keeps its own box, such as a group member's name cut with an ellipsis, adds `hover:underline` to that box (redesign change R2b, pending owner review)".
  - `:152` Text button: add "A text button that starts a line under left-aligned text cancels its start padding in that consumer (`-ms-3`), so its label starts with the text, as the student confirmation banner's Resend does; in a row, a cell or beside another button it keeps its padding (redesign change R2b, pending owner review)."
  - `:157` Enforcement: "the pending lists: the feature files left to R2b (`pendingInR2b`) and the Messages files left to R3 (`pendingInR3`)" becomes "the pending list of the Messages files left to R3 (`pendingInR3`); R2b emptied and removed the feature list (pending owner review)".
- `knowledge/reviews/slice-10-known-limitations.md:237`: the row's resolution cell gains the carried should-fix and its resolution by R2b (see Known limitations rows).
- `knowledge/plans/r2b-feature-actions.md`: this plan.
- `docs/`: no change (owner decision 2).
- Not changed: `pages.md`, `navigation.md`, `states.md`, `knowledge/specs/*`, the API, `ui-rework.md` and `redesign.md` (the row already names this branch).

Threat mapping (each examined; none affected in behaviour):

- **T-27** (`docs/threat-model.md:74`): the invitation privacy link keeps `/privacy`, `target="_blank"` and `rel="noopener noreferrer"` in `LegalLink`; the token page keeps `Referrer-Policy: no-referrer`; proven by `invitations.spec.ts:399`, `:689` and `legal.spec.ts:177`, unchanged.
- **T-35** (`:84`): lesson material anchors keep `materialAddress`, `referrerPolicy`, the picture's new tab and the download otherwise; `materials.test.ts:33`, `lesson.spec.ts:1305`.
- **T-14** (`:61`): names, titles and folder names stay React text nodes with their current `dir` attributes; no raw HTML.
- **T-28** (`:75`): no redirect or `next` handling changes; `BackLink` untouched.
- **T-5 / T-6** (`:52`, `:53`): addresses still use `relationship_id` and `channel_id` from scoped responses; the server decides access.
- **T-37** (`:83`): no script, storage or CSP change.
- **T-18 / T-19** (`:65`, `:66`): no new logging or telemetry.
- **T-31** (`:78`): the confirmation banner's Resend changes only its margin; the server's throttle and the request are unchanged.
- **T-41** (`:87`): the class check gets stricter (a list removed); its guards and tests stay.

## Texts

No new key and no changed translation.

| Purpose | Russian | English | Key |
|---|---|---|---|
| Sign-in link | Забыли пароль? | Forgot password? | `ru.ts:164`, `en.ts:158` |
| Sign-in link | Зарегистрироваться | Sign up | `ru.ts:165`, `en.ts:159` |
| Student's sign-out on the invitation | Войти под другим аккаунтом | Use another account | `invitationTexts.ru.ts:12`, `.en.ts:10` |
| Tutor's sign-out on the invitation | Выйти, чтобы войти как ученик | Sign out to use a student account | `invitationTexts.ru.ts:16`, `.en.ts:13` |
| Busy sign-out | Выход… | Signing out… | `ru.ts:52`, `en.ts:48` |
| Privacy link | Политика конфиденциальности | Privacy policy | `page.privacy`, `ru.ts:144`, `en.ts:138` |
| Hidden new-tab note | (откроется в новой вкладке) | (opens in a new tab) | `ru.ts:191`, `en.ts:184` |
| Month expand | Ещё {count} | +{count} more | `ru.ts:544`, `en.ts:533` |
| Material picker path root and name | Библиотека; Путь к папке | Library; Folder path | `materialTexts.ts:42`–`:43`, `:28`–`:29` |
| Template picker path root and name | Библиотека; Путь к папке | Library; Folder path | `homework/texts.ru.ts:52`–`:53`, `texts.en.ts:49`–`:50` |
| Tutor Messages link | Сообщения | Messages | `section.messages`, `ru.ts:68`, `en.ts:63` |

## Reference study

`knowledge/research/ui-reference-actions-2026-11-27.md`, checked 2026-11-27, the reference study of R2a (`feat/redesign-shared-actions`); no new study is needed, since R2b applies the decided rules to more consumers and changes no screen layout. Used as follows:

- Actions are buttons and navigation is links (agreement 1; Primer, Atlassian; USWDS "unstyled" button): path entries, "+{n} more" and sign-out stay buttons drawn as text buttons (D2).
- Standalone links may drop the underline where the context reads as a link, with an underline on hover (agreement 3; USWDS hover rule): Sign in, material titles, member names, Messages links, the privacy link.
- Links inside running text keep the underline (agreement 2; all four sources, WCAG 1.4.1): the consent and acceptance sentences keep `LegalLink`'s sentence placement (D4).
- Where OVC differs it already differs by R2a's owner answers (the error summary, the widened running-text rule); R2b adds no new difference. Material Design 3 stays "not checked" (`:49`).

## Tests (named; Arrange–Act–Assert, one Act each; no mocks)

Playwright, in existing specs; each test has three phases separated by blank lines and one Act; Arrange only waits on explicit conditions; no `route.fulfill`, no request change, no `showModal` shim, no `vi.mock`; every callback has an explicit return type, including `evaluate` callbacks; `diagnostics.expectFailure` is not needed by any of them.

- `accessibility.spec.ts` (Russian, `test.use({ locale: 'ru-RU' })` at `:11`):
  - **T1** "the sign-in page's standalone links have no underline at rest": Arrange `page.goto('/login')` and wait for the link "Забыли пароль?"; Act one `page.evaluate((): readonly string[] => …)` reading `getComputedStyle(…).textDecorationLine` of `main a[href="/forgot-password"]` and `main a[href="/signup"]`, scoped to `main` because the public frame's header also links `/signup` (`PublicFrame.tsx:100`–`:105`, already `hover:underline`); Assert `toEqual(['none', 'none'])`.
  - **T2** "a standalone sign-in link underlines on hover": Arrange `/login` and the visible "Забыли пароль?" link; Act `link.hover()`; Assert `expect.poll((): Promise<string> => link.evaluate((element): string => getComputedStyle(element).textDecorationLine)).toBe('underline')`.
  - **T3** "the invitation's privacy policy link has no underline at rest while the consent link keeps it": Arrange `seedVerifiedUser(deployment, 'Мария', 'ru')`, `createCard(deployment, maria, 'Борис', null)` (import added from `./tutoring.ts`), `page.goto(card.link)`, `page.waitForURL('**/invite')`, click "Создать аккаунт" and wait for the consent link (`/^обработку моих персональных данных/`); Act one `page.evaluate((): { readonly policy: Drawn; readonly consent: Drawn } => …)` over `main a[href="/privacy"]` and `main a[href="/consent"]`, where `Drawn` is `{ readonly decoration: string; readonly target: string | null; readonly rel: string | null }`; Assert `toEqual({ policy: { decoration: 'none', target: '_blank', rel: 'noopener noreferrer' }, consent: { decoration: 'underline', target: '_blank', rel: 'noopener noreferrer' } })`.
- `homework.spec.ts` (English, beside `:773`):
  - **T4** "a path entry in the template picker moves focus to the current path step": Arrange `pavelWithAnna`, `createFolder(…, 'Algebra')`, `createReadyTemplate(…, 'Fractions', folderId)`, `openCardIssueDialog(page, pavel, annaCard, 'Algebra')`, click the folder button "Algebra" and wait for `[aria-current="location"]` filtered by "Algebra"; Act click `getByRole('list', { name: 'Folder path' }).getByRole('button', { name: 'Library', exact: true })` inside `issueDialog(page)` (Playwright's own `exact`, not Testing Library's); Assert `[aria-current="location"]` `toBeFocused()` and `toHaveText('Library')`, and the folder button "Algebra" is visible again.

- `accessibility.spec.ts`, in a describe with `test.use({ viewport: { width: 360, height: 780 } })`:
  - **T5** "the student confirmation banner's Send the link again starts flush with the banner text": Arrange `seedVerifiedUser(deployment, 'Мария', 'ru')`, a `newTestAccount('Борис', 'student')`, `registerStudentWithCode(deployment, boris, await tutorCode(deployment, maria), 'ru')` (imports added from `./tutoring.ts`), `signInThroughTheApi(page, boris)`, `page.goto('/home')`, and wait for the button "Отправить ссылку ещё раз" inside the region "Подтверждение email"; Act one `banner.evaluate((section): { readonly textStart: number; readonly labelStart: number } => …)` reading the sentence paragraph's `getBoundingClientRect().left` and the button's `left` plus its computed `paddingInlineStart`; Assert `Math.abs(labelStart - textStart)` `toBeLessThanOrEqual(1)`. At 360 px the button always wraps under the sentence, which is the state of the finding.
- `invitations.spec.ts` (Russian phone describe at `:668`, 360 px):
  - **T6** "the tutor's sign-out on the invitation starts flush with the notice above it": Arrange `seedVerifiedUser(deployment, 'Мария', 'ru')`, `seedVerifiedUser(deployment, 'Павел', 'ru')`, `createCard(deployment, maria, 'Борис', null)`, `signInThroughTheApi(page, pavel)`, `page.goto(card.link)`, `page.waitForURL('**/invite')`, wait for the button "Выйти, чтобы войти как ученик"; Act one `page.evaluate((): { readonly noticeStart: number; readonly labelStart: number } => …)` over the notice found by its text "В аккаунте репетитора нельзя заниматься как ученик.…" (`invitationTexts.ru.ts:14`–`:15`; the test takes the element whose text starts so, inside `main`) and that button (left plus `paddingInlineStart`); Assert the difference is at most 1 px.
  - The root path entry of the pickers is checked in the rendered-screen review, not by a test: the pickers' existing focus tests stay, and one layout test per picker would add two more journeys for a 12 px offset.

No component test is added: jsdom applies no Tailwind CSS, so a decoration test would prove nothing, and the dialogs need a real browser. If the implementation needs one, its test router registers every route it renders, it queries with anchored regular expressions instead of Testing Library's `exact`, and it passes no explicit `undefined` to optional props.

Every test listed in fact 11 passes unchanged; no assertion is removed or loosened.

**E2E cost:** 6 new tests, 18 runs over the three projects; comparable public-page, frame and picker tests take about 2–6 s each, so roughly +40 to +90 s of serial time, measured in the change run against the CI check budget of ADR-0026.

## Focus moves

R2b adds none; each move a restyled control makes keeps its `toBeFocused` test:

| Move | Test |
|---|---|
| Month "+{n} more" → the first newly shown lesson | `schedule.spec.ts:1642` |
| Material picker: opening a folder → its name in the path | `lesson.spec.ts:1030` |
| Material picker: a path entry → the step it opens | `lesson.spec.ts:1050` |
| Template picker: opening a folder → the current path step | `homework.spec.ts:773` |
| Template picker: a path entry → the current path step | T4 (new) |
| Invitation sign-out in place → Create account | `invitations.spec.ts:291` (the student's "Use another account" is the same `SignOutInPlace` and `useFocusWhenLost`) |
| Group member menu Cancel/Escape → the member's menu | `groups.spec.ts:412` |
| My tutors Stop studying cancelled → the menu button | `ending.spec.ts:431` |

Busy sign-out, link activation and hover keep focus where it is.

## Files and order of work

1. `frontend/src/features/auth/SignUpPages.tsx` (`LegalLink` placement), `InvitationPage.tsx`, `SignInPage.tsx`.
2. `frontend/src/components/frame/StudentConfirmation.tsx` (D11); `frontend/src/features/schedule/LessonMaterials.tsx`, `MonthGrid.tsx`, `MaterialPicker.tsx`; `frontend/src/features/homework/TemplatePicker.tsx`; `frontend/src/features/groups/GroupPage.tsx`; `frontend/src/features/tutors/TutorList.tsx`.
3. `frontend/scripts/check-tailwind-classes.ts` (D5).
4. `frontend/e2e/accessibility.spec.ts` (T1–T3, T5), `frontend/e2e/homework.spec.ts` (T4), `frontend/e2e/invitations.spec.ts` (T6); `prettier --write` on the changed TypeScript files only.
5. `knowledge/design/web/tokens.md`; `knowledge/reviews/slice-10-known-limitations.md:237` (the R2a row's resolution); `knowledge/plans/r2b-feature-actions.md`. Markdown is edited by hand.
6. Rendered-screen review in a slot the coordinator gives; fixes.
7. One commit; push in the exact form; one `change` dispatch; standard and security-profile readiness reviews over the complete diff; after-fix rule.

## Change checks

By `docs/development.md:176`–`:193`: `frontend/` source → `frontend-checks` (typecheck, lint, format check, unit tests, build, `check:classes`, `check:bundle`) and all 12 `e2e` shards; `frontend/e2e/` → also all 3 `backend-tests` shards (test-control start-up, refusal and absence); Markdown → the documentation checks in `frontend-checks`; anything → Gitleaks in `backend-checks`. So the `change` dispatch runs every CI job. Nothing heavy runs on the laptop; every result is pending implementation until that run.

## Acceptance criteria

1. `grep -c pendingInR2b frontend/scripts/check-tailwind-classes.ts` prints 0, and `check:classes` passes in `frontend-checks` of the change run.
2. `grep -n underline` over the eight scope files plus `SignUpPages.tsx`, with `hover:underline` filtered out, prints only `SignUpPages.tsx`'s sentence branch of `LegalLink`.
3. T1 to T6 pass in all three projects.
4. Every test named in fact 11 passes with no changed assertion; `git diff main -- frontend/e2e` shows only the additions of T1–T6 and their import lines.
5. `grep -n 'placement="standalone"' frontend/src/features/auth/InvitationPage.tsx` prints one line, and `grep -c 'placement="sentence"' frontend/src/features/auth/SignUpPages.tsx` prints 2.
6. `grep -n pendingInR2b knowledge/design/web/tokens.md` prints nothing, and `grep -c "redesign change R2b" knowledge/design/web/tokens.md` prints 3 (the Components Text button line, the shared Text button rule and the Standalone link rule).
7. `grep -n "feat/redesign-feature-actions" knowledge/reviews/slice-10-known-limitations.md` prints line 237, whose resolution cell states the carried should-fix and its resolution by R2b, naming the change and its branch but no commit hash, which the merge report gives.
8. `check:bundle` passes with the entry at most 184.0 KB, and the readiness report quotes the figure from the change run.
9. The readiness report's Rendered-screen review covers every screen, state, role, width and theme listed below, with each finding's resolution.
10. The change run passes every job.
11. **Banner alignment (the R2a should-fix):** T5 passes in all three projects; `grep -c -- "-ms-3" frontend/src/components/frame/StudentConfirmation.tsx` prints 1; T6 passes; for the invitation's sign-out, `grep -c "tablet:-ms-3" frontend/src/features/auth/InvitationPage.tsx` prints 1, `grep -c "tabletFlushTextButtonClass" frontend/src/features/auth/InvitationPage.tsx` prints 2 (its definition and `AcceptPanel`'s use while Accept is hidden) and `grep -c "flushTextButtonClass" frontend/src/features/auth/InvitationPage.tsx` prints 2 (its definition and `TutorExplanation`'s use); the readiness report's Rendered-screen review records, for each of the four `textButtonClass` consumers of D11 and the banner, the label's start against the text or edge above it at 1280, 800 and 360 px, each flush or with its D11 reason.
12. **T-27 attributes in one place:** `grep -n 'target="_blank"' frontend/src/features/auth/InvitationPage.tsx` prints nothing, `grep -c 'target="_blank"' frontend/src/features/auth/SignUpPages.tsx` prints 1, and `grep -c 'rel="noopener noreferrer"' frontend/src/features/auth/SignUpPages.tsx` prints 1.

## Rendered-screen review

On the local stack through `tools/dev-env.sh`, synthetic accounts only, in the built-in browser, Russian, at 1280, 800 and 360 px, light and dark (the text button's `hover` fill is a colour), each at rest, on hover and with keyboard focus:

| Screen | Role and states |
|---|---|
| Sign in (`/login`) | signed out; a credentials refusal |
| Accept invitation | signed out, ready with the sign-up form open (privacy link beside the underlined consent); invalid link; tutor explanation with "Sign out to use a student account"; student Accept with "Use another account" (full width on a phone); a student refused with `email_not_verified` and one with `invitation_email_mismatch` (Accept hidden, "Use another account" alone, at 800 and 1280 px flush with the column edge, that is with the refusal text and CheckEmail's button above it); busy sign-out |
| Schedule Month | tutor; a day with five lessons before and after "+{n} more"; student; also at 768 px, the narrowest width that shows Month (`SchedulePage.tsx:211`, `:215`), and one English pass at 768 and 1280 px, because "+{count} more" is longer than "Ещё {count}" |
| Lesson page Materials | tutor and student; a PDF and a picture row; a long title |
| Attach material | root and a nested folder with the path entries; the root entry "Библиотека" at rest, on hover and with keyboard focus (hover fill and focus outline not clipped) |
| New lesson and Edit lesson "This and following" | the materials field's picker with a path |
| Issue assignment | template picker root and a folder with the path entries; the root entry at rest, on hover and with keyboard focus |
| Group page | members with a long name cut with an ellipsis; archived group |
| Student Home and My tutors | a tutor card's Messages link; a tutor without a chat; current and past tables |

Skill: `ui-design-review:ui-review`, or `design:design-critique` with `design:accessibility-review`, plus the manual checks of ovc-verify (labels do what they say, nothing clipped or wrapping letter by letter, phone targets at least 44 px, spacing by the tokens). The confirmation banner of an unverified student and of an unverified tutor (for comparison) is reviewed on Home at all three widths, in both themes, with the Resend label's start measured against the sentence (D11), and the banner's Resend with keyboard focus at 360 px, its focus outline fully visible. Screenshots stay in the session's scratch folder; no remote design service; every process the review started stops before any gate or run.

## Tier, trigger and threats

**Standard tier**: one change inside the interface rework stage's redesign rows, not a slice close. **Security trigger met**, as the `ui-rework.md` row states: it restyles legal links on a token page, the confirmation Resend (T-31) (the invitation's privacy link, with the consent and agreement links sharing its component), lesson download anchors, and controls next to confirmation flows (the group member menu, Stop studying), and it changes the class check, a verification tool (T-41). Threats as mapped above. Reviews: a standard and a security-profile readiness review over the complete diff; the after-fix rule of AGENTS.md.

## Observability

No executable behaviour changes, so no event, field or level changes. No logging or telemetry is added; nothing logs names, titles, invitation tokens or download addresses. Browser diagnostics in the end-to-end fixture stay strict (no new expected failures).

## Bundle

Expected change of the entry: about 0 KB gzip. All touched modules except `StudentConfirmation.tsx` are lazily loaded page chunks (fact 10). `StudentConfirmation.tsx` is first-load through `SignedInFrame.tsx` and `Gate.tsx`, but only its class string grows by six characters. `-ms-3` and `tablet:-ms-3` each add one small rule to the global stylesheet. `Form.tsx` is unchanged and only gains importers, and no dependency or global text is added. The student's Home first-load budget of 250 KB (`scripts/bundle-budget.ts:95`) is affected in the same negligible way and is quoted from the same run. The current entry figure is not recorded in the repository (fact 15) and is measured by `check:bundle` in the change run's `frontend-checks`, quoted with its parts. If the entry grows by more than 0.2 KB, an unintended eager import is looked for first; the budget is never raised.

## Known limitations rows

No new row is planned. The existing R2a row at `slice-10-known-limitations.md:237` is resolved by R2b: its resolution cell, which today ends "its one should-fix is carried into R2b", gains (the commit hash is in the merge report, not in the row): "Carried should-fix: in the student confirmation banner, Send the link again carried the text button's 12 px start padding, so its label started 12 px right of the banner text above it while the tutor's link sat flush. Resolved by R2b (`feat/redesign-feature-actions`): `StudentConfirmation.tsx` cancels the start padding with `-ms-3`, proven by the end-to-end test 'the student confirmation banner's Send the link again starts flush with the banner text', and the same alignment was applied or checked on R2b's other text buttons." The row's nice-to-have for R2b is answered by D12 and needs no entry. A `rerun`, `after-fix`, `fallback` or `harness` row is written only if such an event occurs, with the evidence the rules require.

## Risks

- **Box shifts from `textButtonClass`.** It adds `px-3` and `rounded-md`: path entries sit 12 px further from their "/" separators and the root label 12 px right of the search field (accepted in D11), and "+{n} more" gains 4 px on each side in a narrow Month cell. D11 cancels the start padding where a text button starts under text, except in the pickers' clipping scroll box; the student's "Use another account" keeps its padding beside Accept and stays a full-width flex item on a phone, which `invitations.spec.ts:713` checks; with Accept hidden it takes `tablet:-ms-3`, which applies only from 768 px, where it starts a line alone, so the phone layout is untouched. A negative margin on a stretched or wrapped item can overflow its container: T5, T6 and the rendered review at 360 px check it, and no page may scroll sideways.
- **A standalone link the class check cannot see.** `LegalLink`'s classes count against a running-text file, so its standalone branch is proven by T3, not by the check.
- **Overlap with R3** (`pendingInR3` stays) and with later redesign rows that touch the same files (R4b Home, R6b group page): whichever lands second re-squashes.
- **E2E time** grows by 6 tests, 18 runs over three projects; measured in the change run.
