# Task plan: a light verification tier, a narrower reference-study rule and the pre-release review relaxations

Status: approved by the owner on 2026-12-03 with the recommended answer to every question (Q1 to Q6 A); agent-written. Branch `docs/light-tier-and-reference-scope`, cut from `main` at `98a88300`. Revision 2 applied a security-profile plan review of revision 1, which found that the excluded text families missed whole security-governed sections, that `styles.css` at-rules and `className` changes could hide or add content, that the pull request template cannot be pushed by an agent, and several weaker criteria; every finding is applied below. Revision 3 added the owner's further decisions of 2026-12-03 that change only rules: the narrowed security reviewer, no security-profile plan review, and their end with the pre-release period, with a roadmap item that restores the rules. Batched gates and reruns without a known-limitations row need a change of `tools/merge-gate.sh` and of the guard hook and are planned as a separate change; until it merges, the gate and its bookkeeping stay as they are.

## Problem

Small interface polish costs as much as a feature: a reference study of three products, a fresh independent reviewer, CI runs and a merge gate; and every change that meets the security trigger, a frontend layout change included, takes a second, security-profile reviewer and a security-profile plan review. On 2026-12-03 the owner decided to (1) batch small fixes into one change (already practised, no rule change), (2) need no reference study for polish inside an existing layout, (3) add a light verification tier without an independent reviewer for changes that touch only stylesheets and interface texts, keeping the change checks, the rendered-screen review and the merge gate, and (4) until the pre-release period ends, run the per-change security-profile reviewer only for a listed set of trust-boundary families and drop the security-profile plan review, with a full security review of the whole codebase before the period ends. This plan implements (2), (3) and (4).

## Facts from the repository (checked at `98a88300`)

- **Styling.** No CSS modules exist. The one stylesheet is `frontend/src/styles.css` (Tailwind 4: `@import`s, the `@theme` tokens, the light and dark palette blocks, base rules). Almost all spacing, alignment and colour choices are Tailwind classes in `className` attributes of `.tsx` files. `frontend/scripts/palette.test.ts` checks palette contrast from `styles.css`; `pnpm check:classes` checks the classes used in `.tsx` files against the built stylesheet but accepts any class Tailwind generates, arbitrary values included.
- **Texts.** Interface texts are in `frontend/src/lib/i18n/{ru,en}.ts` and in 21 per-feature pairs `frontend/src/features/**/{texts,*Texts}.{ru,en}.ts`; the loaders `texts.ts` / `*Texts.ts` and the files `schedule/lobbyTexts.ts` and `schedule/materialTexts.ts` hold code or a privacy claim and are outside the text glob. `lib/i18n/resources.test.ts` checks key parity and ICU validity. Component tests and Playwright specs assert many texts as hard-coded strings. Text values reach the page only as React-escaped text (no `Trans`, no `dangerouslySetInnerHTML`, never an `href`).
- **Legal texts** (`frontend/src/legal/`) are checked by `frontend/scripts/check-legal-texts.ts` and, for `ru/consent.md`, by `backend/internal/domain/consent_text_test.go`. **Email texts** are in `backend/internal/services/notifications/templates/` and `*_emails.go`.
- **Security-governed wording** (threat model, `knowledge/specs/accounts.md`, `api.md`, `knowledge/design/web/pages.md`, `states.md`, `navigation.md`) sits in the same files as ordinary labels, by key section.
- **Pushes.** The guard hook refuses an agent's push of a branch, or of `main`, whose `.github/` differs from `main` (`docs/development.md:282`), so this change leaves `.github/pull_request_template.md` alone.
- `knowledge/reviews/ai-development-setup.md:8` says "three verification tiers".

## Owner questions

**Q1. Do Tailwind class changes in `.tsx` files count as stylesheet changes?** Without them the light tier covers only `styles.css` values and texts, and most polish stays standard.

- **A (recommended):** yes, by an allowlist. A `.tsx` file qualifies only if it is neither added, deleted nor renamed, is not a test (`*.test.tsx`, `frontend/e2e/`), and every changed line differs from its old line only inside a static `className="…"` string literal (no template literal, no `cn(...)` or conditional expression, no element or attribute added or removed), where every added or removed class belongs to the allowed families: padding, margin, gap and space; font size, weight and family, line height, letter spacing; text alignment; text, background, border, ring, outline, fill and stroke colours from the token palette (never `transparent`); border width and radius; shadow; flex and grid alignment (`items-*`, `justify-*`, `content-*`, `self-*`, `place-*`); underline and decoration; each with or without a responsive, theme or state variant, and never with an arbitrary value or property (`[`). Every other class (display, visibility, size, opacity, transform, position, z-index, order, overflow, `content`, and anything in doubt) makes the change standard.
- **B:** no; `.tsx` files are markup, only `styles.css` counts.

**Q2. Which text changes qualify?**

- **A (recommended):** changed string values in `frontend/src/lib/i18n/{ru,en}.ts` and `frontend/src/features/**/{texts,*Texts}.{ru,en}.ts`, with no key added, removed or renamed, no ICU placeholder, plural or select form changed, and no changed key in an excluded family below. A text that a test asserts as a hard-coded string needs the test changed, which makes the change standard.
- **B:** texts only in per-feature files, never in `lib/i18n/{ru,en}.ts`.
- **C:** no texts; styles only.

**Q3. A GitHub label and the pull request template for the new tier?**

- **A (recommended):** neither now. `tools/github-settings.json` keeps `tier:trivial`, `tier:standard` and `tier:slice`, and the template keeps "(trivial, standard or slice)": a `.github/` change must be pushed by the owner, and light changes are merged locally without pull requests. Both are recorded as known gaps in this plan's Risks and in the T-41 cell.
- **B:** a second, owner-pushed change adds `tier:light` and the template wording.

**Q4. Does a light change need an owner-approved plan?** `AGENTS.md` asks for one for anything beyond a trivial fix.

- **A (recommended):** yes, a short one: the list of changes (a batch is allowed), the screens, the static preview the owner already approves today, and the statement that every path and key is in light scope. Approval of the preview and the list is the plan approval; no planning review.
- **B:** no plan; the owner sees the readiness report and merge report only.

**Q5. Where do the pre-launch security review and the restore item live?**

- **A (recommended):** a new item in the roadmap's "Before the pilot" section (`docs/roadmap.md`), pending owner review, naming both the review and the restoration of the rules, and referenced from ADR-0011's amendment and `AGENTS.md`; the item is the repository's record of what must happen when the period ends.
- **B:** a proposal in `docs/proposals/` that the owner accepts when the period ends.

**Q6. Do the light tier and the narrower study rule end with the pre-release period too?**

- **A (recommended):** no, they are permanent, as the owner decided. They stay narrow after launch because the light tier never applies to a change that meets the security trigger and excludes every security-governed text, and the study rule only affects design effort. The pre-launch review checks that the light tier's exclusions still match the specifications at that point.
- **B:** yes, they end with the period and are decided again then.

The rest of this plan assumes A for each question.

## Rule 1: the light tier

- **Scope.** A change is light only if every changed path is one of:
  - `frontend/src/styles.css`, where only the values of existing custom properties inside `@theme` and the light and dark palette blocks change: no at-rule (`@import`, `@plugin`, `@config`, `@source`, `@font-face`, `@custom-variant`), selector, `url(`, `content`, `display`, `visibility`, `opacity`, `clip` or new property is added, removed or changed;
  - a `.tsx` file under the `className` allowlist of Q1 A;
  - the text files of Q2 A, string values only, outside the excluded families;
  - `knowledge/design/web/tokens.md` where it records the same token values, and quotes in `knowledge/design/web/*.md` of texts that are themselves in light scope; never `knowledge/design/web/prototype/` or `pilot-scenarios.md`, and never a requirement sentence.
- **Excluded text families** (always standard; listed in the skill): the whole sections `errors.*`, `fieldErrors.*`, `forgotPassword.*`, `resetPassword.*`, `checkEmail.*`, `verifyEmail.*`, `signIn.*`, `signUp.*`, `session.*`, `invitation.*`, the invitation page texts, `addStudent.*`, `limits.*`, `notFound.*`, `outcome.*`, `confirmationPrompt.*`, `legal.*`, `opensInNewTab`, `relationshipState.*`, `reclaimTexts.*`, `myDataTexts.*`, `unsubscribeTexts.*`, `emailSettingsTexts.*`; in `settingsTexts`, sign-out-everywhere and account deletion with `deleteAccountConsequence.*`; in `features/students/cardTexts.*`, the email-change, regenerate and removed texts; the join-request texts of `features/tutors/texts.*` and `students/joinRequestTexts.*`; every key that names the consequence of a destructive or irreversible action (`*Consequence`, `*Confirm`, lesson end, restart, cancel and series end); the `cue` and `reclaimed` keys; the homework issue policy notes and held-back warnings, `revealed.*`, and every score, points or `not_scored` key; the neutral labels that hide another party ("Group lesson", "Former student", "Deleted account", "not available"); and any text that says who can see something or how a link, code or invitation works (for example `notesHint`, `displayNameHint`). Anything in doubt is excluded.
- **Never light:** a change that meets the security trigger; any other path, including TS or TSX logic or markup, tests, `frontend/public/`, `frontend/src/legal/`, the text loaders, `lobbyTexts.ts`, `materialTexts.ts`, backend email templates and `*_emails.go`.
- **What it runs:** the change checks of its rows (the `frontend/` source row, plus the documentation checks when Markdown changes), the rendered-screen review of `ovc-verify` over every screen and state whose style or text changed, at all three widths and in both themes when a colour or token changed, and the merge gate.
- **What it skips:** the independent reviewer. The readiness report lists every changed path, every changed class and every changed text key with the reason each is in scope; that is self-classification, never an independent review.
- **Mechanical check before the gate.** Before `claim`, the coordinator runs `git diff --name-only main..<branch>`, compares it with the path list and quotes the output in the merge report; any path outside it sends the change back as standard.
- **Traceability.** The commit message body of a light change holds the line `Verification tier: light.`; the coordinator keeps it in a rebuilt `-r<k>` commit. `git log --grep 'Verification tier: light'` lists them; the slice review's security reviewer re-checks each in its scope and records the result in the slice review record; a misclassified commit is a slice review finding fixed under the after-fix rule.
- **After fixes:** rerun the checks and the rendered-screen review of the affected screens; a fix outside light scope makes the change standard, with its reviewer over the complete diff.

## Rule 2: the reference study

In the UI bullet of `AGENTS.md`, the study stays required for a new page, dialog or sheet and for a change of a page's layout, defined as the page's columns, the order of its regions and which regions it has. Polish inside an existing layout needs none: spacing, alignment, colours, the look of buttons and links, icons and texts. The owner's static visual preview before UI code is unchanged (Q4 A names it as a light change's plan).

## Rule 3: the pre-release period

- **Definition.** The pre-release period ends at the first of two events: OVC is first deployed to real users (the pilot deployment of ADR-0013, a lessons-only alpha or any earlier deployment that real users reach, as ADR-0017 uses "the first deployment"), or the owner records in the repository that the first version's development is finished. It does not end when a slice or sub-slice closes. The wording sits next to the existing "Once OVC is deployed" rules and uses the same term, "until the pre-release period ends", in every file.
- **Relaxations while it lasts** (this change: the two below; the CI harness change adds batched gates and reruns without a row under the same term). The security trigger itself, its definition and every consequence not named here stay: a change that meets it is never trivial or light, and the slice review's security reviewer runs as today ("stage closing reviews stay as they are").

## Rule 4: the narrowed security reviewer and no security plan review

- **Per-change security-profile reviewer.** Until the pre-release period ends, a standard change gets the separate security-profile reviewer only when it touches one of these trust-boundary families: authentication, sessions and tokens (links included); server-side authorization and relationship scope on routes and WebSocket frames, and answer-key and score visibility; uploads and downloads; secrets, the meeting provider and its callbacks, email content and the SMTP channel, outbound network calls; `ovc-admin` and the end-to-end test control surface; dependencies; agent configuration and verification policy (`AGENTS.md`, `.claude/`), and the threat model; and the content security policy and framing. Every other change that meets the trigger (frontend rendering and interface changes, logging, redaction, rate limits, redirects, purge and deletion unless they touch a family above; in doubt, the family applies) gets the one standard reviewer, who applies the standard checklist's security section in full and reports a blocker when the change touches a family above without a security-profile reviewer.
- **Recheck and after-fix rule** follow the same families: the recheck before readiness adds a security-profile reviewer only when the final diff touches a family; a re-review applies the full security profile when the fixed finding concerned security, as today.
- **Plans.** Until the period ends, a slice or task plan gets no security-profile planning review; the owner's approval suffices. A slice plan keeps its one standard reviewer.
- **What does not change.** Rules enforced in code and tests stay exactly as they are: server-side authorization and relationship scope, scores and keys never reaching students, secret handling, the guard hook and every test. The threat model is still updated by every change that touches a trust boundary.
- **Before the period ends** (roadmap item, Q5 A): a full security review of the whole codebase against the threat model, one fresh security-profile reviewer per trust-boundary family over the tree at that point, recorded under `knowledge/reviews/`, with its findings fixed or accepted by the owner before the first deployment to real users; then a change restores the per-change security-profile reviewer for every change that meets the trigger and the security-profile plan review, and removes the CI harness change's relaxations, by deleting each "until the pre-release period ends" clause. The roadmap item lists every file that holds such a clause.
- **Threat model.** T-41's cell records the relaxation, its end and the pre-launch review: a frontend change that meets the trigger can merge with one reviewer until then, which is the risk the owner accepted; the slice review's security reviewer and the pre-launch review are the later independent looks.

## Files to change

1. `AGENTS.md`: the UI bullet (rule 2); a **Light** item in "Pick a tier" between Trivial and Standard (short form, "never light" cases, the commit line; the paths and families live in the skill); the Standard item, the "After fixes" bullet and the "Plans" bullet get the pre-release clause of rule 4 with the family list; a sentence defining the pre-release period next to the "Once OVC is deployed" rules; "After fixes" gets one sentence for light changes; the "Plan before code" bullet names a light change's short plan (Q4 A). Marked "decided by the owner on 2026-12-03, pending owner review".
2. `docs/decisions/0011-tiered-verification.md`: the Reviewed line, "three tiers" to "four tiers", a **Light** item, a "Until the pre-release period ends" section (rule 3, rule 4, the pre-launch review and restoration, pointing at the roadmap item), a sentence in Alternatives and in Consequences, each marked "decided by the owner on 2026-12-03, pending owner review".
3. `docs/decisions/README.md`: ADR-0011's row names the light tier and the pre-release relaxation.
4. `.claude/skills/ovc-verify/SKILL.md`: the description, a Light row in the tier table and the pre-release clause in the Standard row, a "Light scope" subsection (paths, the `styles.css` and `className` rules, the excluded families, the readiness listing, the coordinator's path check, the commit line), the Planning reviews paragraph (no security-profile plan review until the period ends), the Standard dispatch paragraph (dispatch the security reviewer only for the families), and the slice security reviewer's re-check of light commits.
5. `.claude/skills/ovc-verify/references/standard.md`: the last Security bullet reports a blocker when a change meeting the trigger was classified as trivial or light, or, until the period ends, touches a family of rule 4 without a security-profile reviewer.
6. `.claude/skills/ovc-verify/references/security.md`: line 5's "before design approval" gets the pre-release exception.
7. `docs/development.md`, Local review: four tiers, one clause for the light tier, one for the pre-release security reviewer.
8. `docs/threat-model.md`: T-41's control cell (the light tier skips only the reviewer, only within the listed scope, never for a change meeting the trigger; its classification is self-classification until the coordinator's path check and the slice review re-check it; no `tier:light` label or template wording yet; the reference study is narrowed to layout changes; rule 4's relaxation, its end and the pre-launch review) and a dated entry in the Status line.
9. `docs/roadmap.md`: the "Before the pilot" item of Q5 A.
10. `knowledge/reviews/ai-development-setup.md`: "four verification tiers".
11. `knowledge/plans/light-tier-and-reference-scope.md`: this plan.

No `.github/` file and no file outside this list changes.

## Tier and security trigger

Standard tier. The trigger is met: agent configuration and verification policy (T-41), and the excluded families map to T-1, T-2, T-3, T-4, T-5, T-6, T-7, T-8, T-9, T-13, T-17, T-18, T-20, T-23, T-27, T-30, T-32, T-33, T-44 and T-48. Policy reductions decided by the owner and recorded in ADR-0011. Reviews: the security-profile plan review of revision 1 (done; rules 3 and 4 were added afterwards and, under rule 4 itself once approved, need no further plan review, but the readiness security reviewer covers them); one standard and one security-profile reviewer over the complete diff (agent configuration is one of rule 4's families).

## Acceptance criteria

1. `grep -c 'light tier' AGENTS.md` ≥ 2; `grep -n 'never light' AGENTS.md .claude/skills/ovc-verify/SKILL.md` prints a line in each.
2. `grep -n 'four tiers' docs/decisions/0011-tiered-verification.md` prints a line; `grep -c '2026-12-03' docs/decisions/0011-tiered-verification.md` ≥ 2.
3. `grep -n '^| Light' .claude/skills/ovc-verify/SKILL.md` prints one row; `grep -n 'Verification tier: light' .claude/skills/ovc-verify/SKILL.md AGENTS.md` prints a line in each; `grep -c 'resetPassword\|notesHint\|arbitrary value\|@plugin' .claude/skills/ovc-verify/SKILL.md` ≥ 4.
4. `grep -n 'trivial or light' .claude/skills/ovc-verify/references/standard.md` prints a line.
5. `grep -n 'light tier' docs/development.md docs/decisions/README.md` prints a line in each; `grep -rn 'three tiers\|three verification tiers' AGENTS.md docs knowledge/reviews/ai-development-setup.md .claude` prints nothing.
6. `grep -n 'light tier' docs/threat-model.md` prints the T-41 row and the Status line.
7. `grep -n 'columns' AGENTS.md` prints the UI bullet, which also names spacing, alignment, colours, icons and texts.
8. Each changed paragraph or table row of `docs/` holds "pending owner review": `git diff main -U0 -- docs/ | grep '^+[^+]' | grep -vc 'pending owner review'` prints 0.
9. `git diff main --name-only` lists exactly the eleven files above; `git rev-list --count main..HEAD` prints 1.
10. `grep -c 'until the pre-release period ends' AGENTS.md docs/decisions/0011-tiered-verification.md .claude/skills/ovc-verify/SKILL.md` prints at least 1 for each file; `grep -n 'pre-release period' docs/roadmap.md docs/threat-model.md` prints a line in each; the roadmap item names `AGENTS.md`, ADR-0011, `SKILL.md`, `references/standard.md`, `references/security.md`, `docs/development.md` and `docs/threat-model.md`.
11. `grep -n 'first version' AGENTS.md docs/decisions/0011-tiered-verification.md` prints the definition of the period's end in each.
12. `grep -n 'content security policy' .claude/skills/ovc-verify/SKILL.md` prints the family list.
13. The `change` dispatch of `frontend-checks`, `backend-checks` and the three `backend-tests` shards passes (documentation checks and the `.claude/` row), with its result lines quoted in the readiness report.

## Order of work

1. Owner approval with Q1–Q6 through the coordinator.
2. Branch, edits 1–11 by hand (no prettier on Markdown), one commit.
3. Ask the coordinator for a slot; push `git push origin refs/heads/docs/light-tier-and-reference-scope:refs/heads/docs/light-tier-and-reference-scope`; dispatch the `change` run.
4. Standard and security-profile readiness reviewers in parallel; fixes under the after-fix rule; readiness report to the coordinator, who runs a `full` gate (`AGENTS.md` and `.claude/` are outside the Markdown-only scope).

## Risks

- **Misclassification without a reviewer** (T-41): the allowlists, the excluded families with "doubt means standard", the readiness listing, the coordinator's path check, the commit line and the slice review's re-check.
- **Style hiding or adding content**: no at-rules, selectors, `content`, display or visibility in `styles.css`; only allowlisted class families, no arbitrary values; the rendered-screen review shows the result.
- **Missing GitHub label and template wording** (Q3 A): an accepted gap until an owner-pushed change adds them.
- **Hard-coded test strings** make many text changes standard; accepted, since a test change needs a reviewer.
- **Rule length**: `AGENTS.md` gets the short form; details live in the skill.
- **Fewer security looks before launch** (rule 4): a frontend change that meets the trigger, or a logging or rate-limit change outside the families, merges with one reviewer. Accepted by the owner; offset by "in doubt, the family applies", the standard reviewer's blocker, the slice review's security reviewer and the pre-launch full review.
- **The period's end is missed**: the roadmap item lists every clause to delete, and the first-deployment checklist items of the roadmap already precede any deployment; the owner's declaration is recorded in the repository, never only in a conversation.
- **Two changes touch the same documents**: the CI harness change amends `AGENTS.md` and ADR-0018 after this one merges and rebases its wording on it.

## Observability

No executable component changes; no observability impact.

## Changes made by the readiness reviews

The standard and security-profile readiness reviews of the implementation found no blocker; their findings made the implemented rules stricter or clearer than the sections above, and where the two differ the implemented files govern:

- The residual risk of rule 4 names, besides frontend rendering and interface changes, the backend changes of logging, redaction and correlation (T-18), rate limits (T-20), purge and deletion (T-34) and redirects that touch no listed family, in T-41 and in ADR-0011's consequences.
- The first family reads "authentication, sessions and tokens, those in links included".
- A scoped re-review after fixes still applies the full security profile when the fixed finding concerned security; the pre-release narrowing covers readiness and the recheck before readiness.
- ADR-0011's standard-tier and planning sentences point at the pre-release section; the security profile says the slice review's security reviewer is unchanged; the slice-plan column of the skill's profile table carries the pre-release exception.
- `styles.css` light changes are limited to `--color-*`, `--font-*`, `--radius-*`, `--shadow-*` and the line-height and font-weight sub-properties of `--text-*`; breakpoints, containers, spacing, text sizes and motion are never light.
- Negative margin and space classes are never light, and the rendered-screen review of a light change confirms that every excluded-family text on a changed screen and every text a changed class or colour touches stays visible and legible in both themes.
- The whole `tutors.*` section of `lib/i18n` is an excluded family, replacing the join-request texts of `features/tutors/texts`, which hold none.
- The slice review's security reviewer runs whenever a slice holds a light commit, so every light commit is re-checked; T-41 says that the coordinator's pre-gate check covers paths only.
