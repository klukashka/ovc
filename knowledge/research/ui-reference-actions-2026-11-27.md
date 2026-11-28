# Actions, links and Back: reference study, checked 2026-11-27

Status: agent research, checked 2026-11-27 from public first-party sources; decides nothing. Design-system guidance is volatile; recheck before relying on it. Supplies the reference study that the AGENTS.md UI work rule requires for R2a (`feat/redesign-shared-actions`) and R2b (`feat/redesign-feature-actions`) of the umbrella redesign plan `knowledge/plans/redesign.md` (revision 3, approved by the owner on 2026-11-27 as a sequencing plan). Numbers refer to the source list at the end; every source is first-party.

## Scope and OVC baseline

The study covers how an interface distinguishes actions from navigation: buttons, link-styled ("text") buttons, standalone links, links inside running text, the error-summary list, and the Back link. It does not cover menus and dangerous actions, which the [destructive actions research](destructive-actions-2026-11-26.md) and `tokens.md` "Dangerous actions" already settle.

What OVC has at `main` `a76ee13`:

- `frontend/src/components/ui/Form.tsx` exports `linkClass` (accent text, underlined, 44 px tall) and `textButtonClass` (a `<button>` drawn as an underlined small link). About 130 places use `linkClass` and about 40 use `textButtonClass`, almost all standalone: "Back to the schedule", "Open the homework list", Undo in `ActionNotice`, Retry, Remove question.
- `FormProblems.tsx`: error-summary links in `danger`, underlined.
- `DataTable.tsx` row-name links and the `PublicFrame` footer links: no underline at rest, underline on hover.
- `SignedInFrame.tsx` (Confirm email link) and `StudentConfirmation.tsx` (Resend button): underlined.
- Running text: `MessageBody.tsx` and `lib/markdown/Markdown.tsx` (homework task text, review answers, legal pages) underline their links; `SignUpPages.tsx` underlines the terms links inside the consent sentence.
- Thirteen feature files redefine their own underlined link or text-button class (settings profile, lesson materials, month grid, material and template pickers, sign-in, invitation, group page, group issues, tutor list; Messages' `Quote` and `Conversation` belong to R3).
- Back links: `NewLessonPage.tsx` and `IssueAssignmentPage.tsx` render "Back to …" through `linkClass`; about 16 Back texts exist across features.
- No interface label shows a raw internal identifier at this commit (searched for identifier fallbacks in rendered text; `LessonMaterials.tsx` uses an identifier only as a React key).
- Contrast, from `tokens.md` values: `accent-text` against body `text` is 2.04 : 1 in light and 1.47 : 1 in dark; `text-muted` against `text` is 2.71 : 1 in light. None reaches the 3 : 1 that WCAG technique G183 requires for a link in running text distinguished by colour alone.

Owner's umbrella decision (plan section 3, item 6): no underlined action links anywhere; buttons, named icon buttons or menu items; Back is a muted arrow link without underline; underlining remains only inside message-text links; internal identifiers never appear as labels.

## Products compared

### GOV.UK Design System [1–3]

- Links are blue and underlined by default. A no-underline modifier exists and is allowed only where the context already shows the text is a link, such as a header or side navigation [2].
- Buttons are for actions such as saving or continuing. Use one default (primary) button per page; secondary buttons for secondary actions, used sparingly; a warning button for serious, hard-to-undo actions, used very sparingly, behind a confirmation, and never signalled by red alone. A Cancel link may sit beside a button in a button group. There is no link-styled button variant [3].
- Back link: a chevron and the text "Back" (or "Go back to [page]" in complex journeys), at the top of the page before `main` so the skip link passes it; never together with breadcrumbs; it returns to the previous page in the state the user last saw, and should work without JavaScript or be hidden [1].

### U.S. Web Design System [4, 5]

- Buttons draw attention to important actions; links navigate between pages. Less important actions may be styled as links: an "unstyled" button looks like a link but stays a button. Avoid too many buttons on a page [4].
- In most cases text links carry an underline or a bottom border and a consistent colour. A link without an underline needs at least 3 : 1 contrast against surrounding text and should underline on hover; users must not rely on colour alone [5].
- Buttons show a visible focus state; Space activates a button and Enter a link [4].

### GitHub Primer [6, 7]

- Links are not underlined by default; the `inline` property underlines them. A link surrounded by text must be underlined or reach 3 : 1 against that text; navigation lists may drop the underline if the link stays visually clear. The muted colour variant must not be the only differentiator [6].
- Do not use links to trigger actions; use a button. Button variants: default, primary, danger, invisible (transparent, for minimal interfaces and compound components) and link. One primary button per page where possible; danger is used sparingly and usually leads to a confirmation dialog [6, 7].
- Button content gives the accessible name; leading and trailing icons are decorative [7].
- No Back-link guidance on the pages read.

### Atlassian Design System [8, 9]

- Default links are underlined and coloured, which Atlassian calls an accessibility requirement when surrounded by text; the "subtle" appearance is for navigation or breadcrumbs, never inside body text. Link text must be descriptive; open new windows only when necessary [9].
- Buttons are for actions on the current page, links for navigation that changes the address; do not swap one for the other. One primary action per page or area. Avoid disabled buttons in favour of validation text [8; later sections read through a summary, so secondhand].

Material Design 3's button guidelines were also tried and could not be read: the pages render only through JavaScript [10]. It is listed as not checked, not as evidence.

## Where the products agree

1. Actions are buttons and navigation is links. Primer and Atlassian forbid links that trigger actions; USWDS allows a button drawn as a link for minor actions, which stays a `<button>`.
2. Links inside running text keep an underline, unless they reach 3 : 1 against the surrounding text (USWDS, Primer, Atlassian; GOV.UK underlines all body links).
3. Standalone links in navigation or other contexts that already read as links may drop the underline (GOV.UK, Primer, Atlassian). USWDS adds an underline on hover.
4. One primary action per view; destructive actions are rare, confirmed and not signalled by colour alone.
5. Back sits at the top, names its destination when the journey is complex, and returns to the previous state.

## What OVC adopts, and where it differs

| Topic | Proposal for R2a | Basis |
|---|---|---|
| Minor actions | A text button stays a `<button>`, drawn without underline: `accent-text`, a hover and focus background, 44 px target (40 px with a fine pointer from 1024 px under the existing tokens) | USWDS unstyled button, Primer invisible button; owner item 6 |
| Standalone links | No underline at rest; underline on hover (owner chose this on 2026-11-27, see the R2a plan) | GOV.UK, Primer, Atlassian navigation context; USWDS hover rule |
| Links in running text | **Differs from owner item 6 as worded:** keep the underline in message bodies and also in Markdown task, answer and legal text and in sentence-embedded links such as the sign-up consent, because `accent-text` reaches only 2.04 : 1 (light) and 1.47 : 1 (dark) against body text, below G183's 3 : 1 (owner chose this on 2026-11-27, see the R2a plan) | All four sources; WCAG 1.4.1 |
| Error summary | Links without underline in `danger`, as a bulleted list under its heading; activation still focuses the field | Standalone list context (Primer, Atlassian); GOV.UK keeps the underline, so OVC differs |
| Back | A muted arrow link: left arrow icon plus "Back to …" in `text-muted`, no underline, `text` on hover, first in the page under the header; destination named; behaviour unchanged (returns to the opener and its focus) | GOV.UK Back link, owner item 6 |
| Identifiers | No raw identifier as a label; the shareable tutor code and its Copy action stay | Owner item 6 |
| Primary action | Unchanged: one `accent` button per view | All four; `tokens.md` "One accent per screen" |

## Sources

1. GOV.UK Design System, Back link — https://design-system.service.gov.uk/components/back-link/ (checked 2026-11-27)
2. GOV.UK Design System, Links — https://design-system.service.gov.uk/styles/links/ (checked 2026-11-27)
3. GOV.UK Design System, Button — https://design-system.service.gov.uk/components/button/ (checked 2026-11-27)
4. U.S. Web Design System, Button — https://designsystem.digital.gov/components/button/ (checked 2026-11-27)
5. U.S. Web Design System, Link — https://designsystem.digital.gov/components/link/ (checked 2026-11-27)
6. GitHub Primer, Link (overview, guidelines, accessibility) — https://primer.style/product/components/link/ (checked 2026-11-27)
7. GitHub Primer, Button (overview, guidelines, accessibility) — https://primer.style/product/components/button/ (checked 2026-11-27)
8. Atlassian Design System, Button usage — https://atlassian.design/components/button/usage/ (checked 2026-11-27; the page is long and its later sections were read through a summary)
9. Atlassian Design System, Link usage — https://atlassian.design/components/link/usage/ (checked 2026-11-27)
10. Material Design 3, Buttons guidelines — https://m3.material.io/components/buttons/guidelines (tried 2026-11-27; renders only through JavaScript, not read)
