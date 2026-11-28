# R2a `feat/redesign-shared-actions` — task plan, revision 2 (2026-11-27)

Status: approved by the owner on 2026-11-27. He chose the recommended option of every question, and the security-profile planning review changed no answer. Revision 2 folds in that review's corrections and the implementation's divergences, listed at the end. Umbrella: `knowledge/plans/redesign.md` revision 3, row R2a/R2b and section 3 item 6. Reference study: `ui-reference-actions-2026-11-27.md` `knowledge/research/ui-reference-actions-2026-11-27.md`, landing in this branch's commit (Q6). Baseline: `main` `a76ee13`.

## Problem

Underlined text marks almost every minor action and standalone link in OVC: about 130 uses of the shared `linkClass` and about 40 of `textButtonClass`. Thirteen feature files also define their own underlined classes. The owner's redesign decision removes underlines from actions and makes Back a muted arrow link. Underlines stay where they carry meaning, in links inside running text. At this baseline no rendered label shows a raw internal identifier.

## Outcome

Changing the shared classes and components restyles every consumer at once.

- A text button is still a `<button>`: no underline, `accent-text`, and a `hover` background on hover and focus.
- A standalone link has no underline at rest. Whether it underlines on hover is question Q2.
- A link inside running text keeps the underline (Q1).
- The error summary lists its links in `danger` without underline (Q3).
- Back is a new `BackLink` component: a left arrow and "Back to …" in `text-muted`, no underline, `text` on hover.

Behaviour stays the same everywhere:

- elements stay buttons or links (no swap);
- each confirmation and refusal path is unchanged;
- activating an error-summary link focuses its field;
- Cancel and Back restore the opener's focus.

A new class check makes "no underlined action" provable.

## Tier and security trigger

**Standard tier.** It is one change inside the interface rework stage's redesign rows, not a slice close.

**Security trigger: met, conservatively, as the umbrella states for R2.** The change restyles these surfaces without changing their semantics:

- legal links on public pages and the sign-up consent;
- token-page links on the invitation, password and verify-email pages;
- the Confirm email and Resend controls;
- Undo actions in confirmation flows.

Threats mapped, each expected not affected. Revision 2 corrects this mapping after the security-profile planning review.

- **T-14 and T-37:** Markdown and message links keep:
  - their parser and `safeAddress` sources;
  - `target="_blank"`;
  - `rel` (`noopener noreferrer`, plus `nofollow` in messages).

  Only their classes may change.
- **T-27:** the legal links of the sign-up and invitation forms keep `rel="noopener noreferrer"` alongside the token pages' `Referrer-Policy: no-referrer`. When R2b restyles one of them, it must keep `target` and `rel`.
- **T-28:** Back addresses stay the validated return addresses of `formRoute.ts`, or fixed list paths. `BackLink` reads no location state or query string itself.
- **T-31:** only the style of Resend changes; the server throttle stays.
- **T-41:** the underline rule is added beside the existing missing-class check and its "no className found" guard. It never replaces them and never exits before they run.

The threat model needs no change, because no trust boundary's behaviour changes. **Reviews:** one standard reviewer and one security-profile reviewer over the complete diff.

## Scope (R2a)

Shared parts only. Feature-local classes go to R2b, and Messages to R3.

1. **`components/ui/Form.tsx`**
   - `linkClass` loses `underline`; `hover:underline` is added if Q2 = A.
   - `textButtonClass` becomes `inline-flex min-h-11 items-center rounded-md px-3 text-small text-accent-text hover:bg-hover aria-disabled:opacity-60`, with the existing fine-pointer 40 px token rule.
   - A new `inlineLinkClass = 'text-accent-text underline'` for links inside sentences.
2. **`components/ui/BackLink.tsx` (new)**
   - It renders `<Link>` with `ArrowLeftIcon` (new in `icons.tsx`, an in-repo SVG).
   - Props: `to`, an optional `onClick` for the existing "leave" handlers, and `children`.
   - It is 44 px tall, or 40 px with a fine pointer from 1024 px, and its focus ring follows the tokens.
3. **Back-link consumers outside Messages** move to `BackLink` with their texts and handlers unchanged (Q4 = A):
   - New lesson and Issue assignment;
   - Lesson (`common.back`);
   - the assignment page, Issued, Review, the template page;
   - "Back to sign-in" on the auth pages.

   Messages' phone "Back to the list" stays with R3.
4. **`components/ui/FormProblems.tsx`:** the summary links drop `underline` (Q3 = A).
5. **`components/frame/SignedInFrame.tsx`:** the Confirm email link uses `linkClass`.
6. **`components/frame/StudentConfirmation.tsx`:** Resend uses `textButtonClass`.
7. **`components/frame/PublicFrame.tsx`:** the legal footer links keep `hover:underline` and no underline at rest. They are already compliant; only the shared class is referenced.
8. **Running text keeps its underline:** `MessageBody.tsx`, `lib/markdown/Markdown.tsx` and the consent sentence in `SignUpPages.tsx` (that last one moves to `inlineLinkClass` in R2b) (Q1 = A).
9. **`frontend/scripts/tailwind-classes.ts` and `check-tailwind-classes.ts`**
   - `pnpm check:classes` fails when the bare `underline` token appears in a source file outside an allowlist kept in that script.
   - The allowlist holds `Form.tsx` (the `inlineLinkClass` definition), `MessageBody.tsx` and `Markdown.tsx`.
   - It also holds a named "pending R2b/R3" list of the 13 feature files, which R2b and R3 must empty.
   - `hover:underline` is allowed if Q2 = A.
10. **Documentation**
    - `knowledge/design/web/tokens.md`: an "Actions and links" rule: text button, standalone link, inline link, Back link, error summary, and no identifier labels.
    - `knowledge/design/web/pages.md`: the shared behaviour of the error summary and Back.
    - `knowledge/design/web/navigation.md`: the Back link's place and return-focus contract, unchanged in behaviour.
    - The threat-model rows above if a reviewer finds them affected; none is expected.
    - The R2a row of `knowledge/plans/ui-rework.md` / `redesign.md` mapping, if the stage's commit mapping needs it.

Not in R2a:

- the 13 feature-local underlined classes (R2b);
- Messages' `Quote` and `Conversation` links (R3 follow-up);
- any new action, menu or confirmation;
- any change to which element is primary.

## Acceptance criteria

1. `pnpm check:classes` passes on the branch.
2. `scripts/tailwind-classes.test.ts` gains tests, each with one Act. They fail on purpose against synthetic sources:
   - "an underline class outside the allowlist fails the class check";
   - "an underline class in an allowlisted file passes the class check";
   - "a hover underline passes the class check" (if Q2 = A).
3. Component tests in `components/ui/`:
   - "BackLink renders a link named by its text with a hidden arrow icon";
   - "BackLink runs its leave handler instead of navigating when one is given";
   - "activating an error-summary link focuses its field" (existing test kept, or added if missing).
4. Existing focus tests stay green unchanged:
   - Cancel and Back on New lesson and on Issue assignment return focus to the opener;
   - Undo in `ActionNotice` keeps its focus rules.
5. End-to-end, all projects, run by the CI gate:
   - `accessibility.spec.ts` gains "Back links are named links with a hidden icon and no underline at rest", which asserts the computed `text-decoration-line` of a Back link and a text button is `none`, and of a Markdown link is `underline`;
   - `legal.spec.ts`, `session.spec.ts`, `invitations.spec.ts`, `schedule` (New lesson) and the homework issue spec pass.
6. `pnpm typecheck`, `lint`, `format:check`, `test`, `build`, `check:bundle` and the docs check pass in CI. Locally, nothing heavy runs.
7. Rendered-screen review in the built-in browser on the local stack with synthetic data, light and dark, at 1280, 800 and 360 px:
   - New lesson, Issue, the assignment page, a builder block, a review page;
   - Home panels, sign-in, an invitation page, the error summary of a refused form;
   - the public footer, and the signed-in confirmation banner of each role.

   Findings come with their resolution, using the `ui-design-review:ui-review` skill. If the implementing agent lacks it, another agent with the skill runs the review.

## Order of work

1. Land the reference study.
2. Add the class check and its tests, so the allowlist lists every current file.
3. Change the shared classes.
4. Add `BackLink` and its icon, then migrate the Back consumers.
5. Update the error summary and the frame.
6. Write the documentation.
7. Run the component tests listed above only in a slot that the merge-gate rules allow, and at most light ones; CI runs the rest.
8. Run the reviews.
9. Do the rendered review.


## Risks

- **Visual breadth.** About 170 consumers change at once. Text buttons that sat inline in a sentence could lose the link cue: the plan's inventory found none, and the class check plus the rendered review guard this. A row that relied on the underline as its only cue gets the hover background instead.
- **Hover-only cue.** If Q2 = B, standalone links rely on colour and context alone. The 2.04 : 1 contrast against text matters only inside sentences, which Q1 keeps underlined.
- **Allowlist drift.** A file added to the "pending" list without an owner would hide debt, so the list names R2b or R3 per file and R2b's acceptance requires it empty.
- **Merge overlap with R1a** (frame files). R2a touches `SignedInFrame.tsx` and `PublicFrame.tsx` only in class names. Whichever lands second re-squashes.

## Owner's answers (2026-11-27)

The owner chose the recommended option of every question:

- **Q1 = A:** underlines stay in running text: message bodies, Markdown (task text, answers, legal pages) and links inside sentences. This deviation from umbrella item 6 ("underlining remains only inside message-text links") is accepted.
- **Q2 = A:** standalone links have no underline at rest and an underline on hover.
- **Q3 = A:** error-summary links are a bulleted list in `danger` with no underline; activation still moves focus to the field.
- **Q4 = A:** R2a adds `BackLink` and moves every Back link outside Messages to it.
- **Q5 = A:** `check:classes` enforces the underline allowlist with a named pending-R2b/R3 list, with tests.
- **Q6 = A:** the reference study lands in the R2a branch's single commit.

Approval: the plan counts as approved once the security-profile planning review changes none of these answers. It changed none.

## Revision 2: planning review corrections and implementation divergences

### Corrections from the security-profile planning review

No owner answer changed.

- **Threat mapping:** corrected as above. T-28 is the open redirect; T-34 is personal data retained after deletion and is not affected.
- **Back links:** all 15 call sites move to `BackLink`, with their texts, targets and handlers unchanged:
  - the form pages with the form-route leave: `NewLessonPage`, `IssueAssignmentPage`, `NewTaskPage`;
  - the gone state of `NewTaskPage`;
  - `LessonPage` and `AssignmentPage`;
  - `StudentCardPage` (two) and `GroupPage`;
  - `IssuePage` (two) and `ReviewPage` (two);
  - Forgot password's "Back to sign-in" in `PasswordPages` (two states). It points to `/`, which carries no token.

  `NotFoundPage`'s "Go home" is not a Back link and keeps `linkClass`.
- **`PublicFrame.tsx`:** it holds no legal links. Its Sign out button and its Sign in and Sign up links already have no underline at rest and an underline on hover, and stay unchanged.
- **Class check mechanism.** The rule runs over `classUses`, which charges each class to the file whose `className` uses it. The allowlist is therefore a list of consumer files, in two groups:
  - **Running text:** `MessageBody.tsx`, `Markdown.tsx`, `SignUpPages.tsx` (the consent's `LegalLink`) and `CheckEmail.tsx` (divergence 8).
  - **Pending, 11 files:**
    - for R2b: `ProfileSettingsPage`, `LessonMaterials`, `MonthGrid`, schedule `MaterialPicker`, `SignInPage`, `InvitationPage`, `GroupPage`, `TemplatePicker` and `TutorList`;
    - for R3: `Quote` and `Conversation`.

  The rule's outcomes:
  - a pending file that no longer underlines anything fails as stale;
  - an arbitrary `text-decoration` value fails everywhere;
  - `hover:underline`, `underline-offset-*` and `no-underline` pass. `LibraryPage`, `GroupIssues` and `DataTable` use only `hover:underline`, so they are not on the pending list.

### Implementation divergences

1. **No `inlineLinkClass` in R2a.** No R2a consumer needs it, and `lib/markdown` should not import `components/ui`. R2b adds it when it restyles a running-text consumer.
2. **The text button keeps `min-h-11`,** like every shared button class. Revision 1's "40 px with a fine pointer" note matched no existing button class, so it was dropped.
3. **`BackLink`'s handler prop is `onLeave`, not `onClick`.** When it is given, the click is prevented and only the leave runs, exactly as before.
4. **`Conversation.tsx`'s link class becomes two literals instead of a template,** so the class check can see its `underline`. Messages render the same.
5. **The end-to-end test is two public tests in `accessibility.spec.ts`:**
   - "the Back link is a named link with a hidden arrow and no underline at rest", on Forgot password;
   - "a legal link inside the sign-up consent sentence stays underlined".

   No public page shows a text button, so its missing underline is proven by the class check alone.
6. **The error summary's links get `hover:underline` in `danger`,** following the standalone-link rule of Q2.
7. **`pages.md` is unchanged.** The shared rules for actions, the error summary and Back are in `tokens.md` (Shared interface rules) and `navigation.md` (Rules). The page sections already name each page's back link and its behaviour, and none of that changes.
8. **One more running-text link,** which the standard review found and the revision 1 inventory missed: the check-email page's "Sign in" link after "You can already sign in while…". It keeps its underline, and `CheckEmail.tsx` joins the running-text list.
