# Structured long forms, status by the heading and frame widths: reference study, checked 2026-12-08

Status: agent research, checked 2026-12-08 from public sources, first-party where available; decides nothing. Product behaviour is volatile; recheck before relying on it. Supplies the reference study that the AGENTS.md UI work rule requires for the frame-width change, the stepped Issue assignment page and the builder header status of 2026-12-08. "FP" marks a first-party source, "TP" a third-party one; numbers refer to the source list at the end. A fact marked "not verified" came only from a search snippet or could not be loaded.

## Scope and OVC baseline

The owner's feedback after the local demo of 2026-12-08:

- too much empty space on the left on a computer: the sidebar defaults to 232 px (`--container-sidebar`, `sidebarBounds.default`), signed-in pages have 56 px side padding (`desktop:px-14` in `SignedInFrame.tsx`), and forms such as Issue assignment, New lesson and New task are `reading` pages capped at 720 px (`--container-reading`), so they are a narrow strip;
- long forms such as Issue assignment are one ribbon of labels and fields with no structure: template search, audience, linked lesson, deadline, answer visibility, then the summary line and Issue and Cancel at the end;
- statuses such as «Сохранено» and «Готово к выдаче» in the builder are words in one row with Preview and Issue, below the title field, read left to right.

The owner then chose, by quiz on 2026-12-08: a 208 px sidebar and 32 px page padding; numbered step cards with a sticky summary that holds the primary action (variant A), the summary moving below the steps on phones; statuses as icons and pills next to the heading, with actions at the end of the heading row. Later the same day, the owner chose from screenshots of three placements to keep the lesson page's state pill in the join area's status line, the polite live region directly above the device check and Join, rather than beside the heading.

## A. Long creation forms

### Google Classroom, create assignment

- The settings are For (class, students or groups), grade category, grading period, points, due date and time (none by default), topic and attachments; Assign posts at once, and its arrow offers Schedule and Save draft [1].
- A third-party guide places the settings in a column on the right and Assign at the top right [2] (not verified first-party). The form has no step numbers or check marks.

### Microsoft Teams Assignments, new assignment

- One sequence of sections: title (the only required field), instructions and attachments, classes, points and rubric, students or groups, due date and timeline, calendars, where to post the notification; Assign, Save and Discard come after the last section [3]. No numbering is shown.

### GOV.UK Design System

- **Check answers:** answers grouped under section headings as summary lists of question, answer and a Change link whose hidden text names what it changes; an unanswered optional question says "Not provided"; the primary button, labelled with the action, ends the page [4].
- **Complete multiple tasks:** tasks grouped under `h2` headings, not numbered; "Completed" is plain text with no tag so it draws less attention, other states are coloured tags, and the guidance keeps the number of states small [5].
- **Question pages:** start with one question per page and test without a progress indicator first [6].

### Carbon, progress indicator

- Steps are completed (outlined circle with a check mark), current, not started, error and disabled; numbers are optional but make the progression clearer; vertical is preferred when possible [7].

### Shopify (Polaris and the admin)

- Layouts have a primary two-thirds and a secondary one-third column; two columns are recommended for editors and dense pages so edits can be previewed live [8][9]. The product page groups its settings into named sections [10].
- Published Polaris CSS caps the primary column at 662 px, the secondary at 240–320 px, and the page at about 998 px; a full-width page has no cap [33].

### Stripe Payment Links

- Create: choose a product, set options, then "Create link"; branding is edited in a separate visual editor [11][12]. A live preview beside the form is not verified.

### Atlassian and Primer form guidance

- Atlassian: a form takes its container's width, groups related fields into titled sections, and ends with one primary submit and a link-style cancel; buttons are start-aligned in single-page and multi-step forms [13].
- Primer: one stacked column by default, no columns only to shorten a form, the most important fields first, related fields grouped, dependent controls revealed progressively [14].

### What OVC adopts for the stepped form

| Choice | Products | OVC |
|---|---|---|
| Group fields into titled sections | Teams, GOV.UK, Atlassian, Primer, Shopify | Four step cards: Task, Who, When, Answers to the student |
| Number the steps; a check for completed ones | Carbon (numbers optional, check for completed) | Numbers in a circle, a check once complete; the check is hidden from assistive technology and the heading says ", done" |
| A side column with the settings or a summary | Classroom (TP), Shopify (secondary column) | A 300 px summary column from 1280 px, sticky, restating each choice with an icon, like GOV.UK's check answers |
| The primary action at the end of the flow | GOV.UK, Teams, Atlassian | Issue at the bottom of the summary, Cancel under it |
| Missing optional value said plainly | GOV.UK ("Not provided") | "No deadline" in the warning colour with the clock icon |
| One column on small screens | Primer, Polaris (secondary column stacks) | Below 1280 px the summary follows the steps, so on phones it stands below them with Issue at its end |

OVC differs from GOV.UK's one-question-per-page advice: the Issue page is a short tutor tool used many times a day, so one page with sections keeps every choice in view, and the summary replaces a separate check-answers page.

## B. Save status and object state next to a title

- **Google Docs:** since June 2020 the save status sits next to the document name and says whether the file is saved to the cloud or the device [15]; third-party reports describe a cloud with a check mark when saved and a sync icon while saving [16] (not verified first-party; the current help page documents only the "Last edit" control [17]).
- **Figma:** toolbar icons show when it is trying to save after a lost connection and when it is offline, with a tooltip confirming the state [18].
- **GitHub Primer StateLabel:** the state of an issue or pull request (Draft, Open, Merged, Closed) as an icon plus text, always with visible text; text contrast 4.5:1, icon 3:1 [19][20].
- **Atlassian Lozenge:** for workflow status; semantic colours, short sentence-case labels, never colour alone, non-interactive [21].
- **Carbon status indicator:** use at least two of colour, shape and symbol, always with text; status colours at 3:1 [22][23].
- **Shopify Polaris Badge:** tone from the meaning, an icon only when it reinforces it, progress explicit in the label, and no status only in an accessibility label when every user needs it [24].
- Linear, Notion and Material 3 badges: not verified [25].

### What OVC adopts for status

| Choice | Products | OVC |
|---|---|---|
| Save state as an icon by the title | Google Docs (cloud with a check), Figma (icon with tooltip) | A cloud-check icon after the heading, its word in the tooltip and in the kept `role="status"` live region; a cloud-up icon while saving |
| Object state as a pill with icon and word | Primer StateLabel, Atlassian Lozenge, Carbon, Polaris Badge | A pill with a 14 px icon and one word: «Готово», «Черновик», «{n} недочёта» |
| Never colour or tooltip alone for what everyone needs | Primer, Atlassian, Carbon, Polaris | A failure ("Not saved") stays a visible danger pill with Retry; a pill always has its word; the full readiness sentence is its description |
| Actions at the end of the heading row | GitHub issue and pull request headers, Google Docs | Preview and Issue at the end of the builder's heading row |

## C. Frame widths and form widths

| System | Side navigation | Content padding | Content or form cap |
|---|---|---|---|
| Primer PageLayout [26][27] | panes 240–320 px by size and width (default 256 px, 296 px from 1012 px) | 16 px, 24 px from 1012 px | container 1280 px by default; medium 768, large 1012 |
| Carbon UI shell [28][29][30] | 256 px expanded, 48 px rail (32 and 6 mini-units of 8 px; unit size not verified first-party) | — | — |
| Atlassian navigation [31][32] | 320 px default, resizable from 240 px; overlay below 1024 px | — | panel at least 320 px |
| Shopify Polaris [33] | 240 px | 24 px from 490 px (token reading not verified) | page about 998 px; narrow 662 px; full width uncapped |
| Material 3 [34][35] | drawer 360 dp (token file; spec page did not load) | not verified | — |
| Notion, Slack [36][37] | resizable by dragging; default not documented | — | — |

What OVC adopts: a 208 px default sidebar sits within the 200–320 px resizable range OVC already has and below the 240–256 px of Primer, Polaris and Carbon, which the owner chose to give the content more room; 32 px of side padding is close to Primer's and Polaris's 24 px while keeping OVC's 4 px spacing steps; a form with a summary column uses the 1232 px page container, comparable to Primer's 1280 px default container, while prose keeps the 720 px reading width and 68 ch running text, as Primer's advice against long lines and Polaris's narrow page width suggest.

## Sources

1. https://support.google.com/edu/classroom/answer/6020265?hl=en (FP, loaded)
2. https://edu.gcfglobal.org/en/google-classroom/creating-assignments-and-materials/1 (TP, search snippet only)
3. https://support.microsoft.com/en-us/education/create-an-assignment-in-microsoft-teams (FP, loaded)
4. https://design-system.service.gov.uk/patterns/check-answers/ (FP, loaded)
5. https://design-system.service.gov.uk/patterns/complete-multiple-tasks/ (FP, loaded)
6. https://design-system.service.gov.uk/patterns/question-pages/ (FP, loaded)
7. https://carbondesignsystem.com/components/progress-indicator/usage/ (FP, loaded)
8. https://unpkg.com/@shopify/polaris@9.14.0/src/components/Layout/README.md (FP old package docs, search snippet only)
9. https://shopify.dev/docs/apps/design-guidelines/layout (FP, loaded)
10. https://help.shopify.com/en/manual/products/add-update-products (FP, loaded)
11. https://docs.stripe.com/payment-links/create (FP, loaded)
12. https://docs.stripe.com/payment-links/customize (FP, loaded)
13. https://atlassian.design/components/form/usage (FP, loaded)
14. https://primer.style/product/ui-patterns/forms/ (FP, loaded, truncated)
15. https://workspaceupdates.googleblog.com/2020/06/new-save-status-online-offline-google-docs.html (FP, loaded)
16. https://9to5google.com/2020/05/27/google-docs-document-status/ and https://www.androidpolice.com/2020/06/09/google-docs-sheets-and-slides-now-show-whether-your-file-is-saved-online-or-locally/ (TP, search snippets only)
17. https://support.google.com/docs/answer/190843?hl=en (FP, loaded)
18. https://help.figma.com/hc/en-us/articles/360040328553 (FP, loaded)
19. https://primer.style/product/components/state-label/ (FP, loaded)
20. https://primer.style/product/components/state-label/accessibility/ (FP, loaded)
21. https://atlassian.design/components/lozenge/usage (FP, loaded)
22. https://carbondesignsystem.com/components/tag/usage/ (FP, loaded)
23. https://carbondesignsystem.com/patterns/status-indicator-pattern/ (FP, loaded)
24. https://shopify.dev/docs/apps/build/app-home/migrate-from-polaris-react/badge (FP, loaded)
25. https://linear.app/docs/configuring-workflows (FP, returned 404)
26. https://primer.style/product/components/page-layout/ (FP, loaded, no pixel values)
27. https://raw.githubusercontent.com/primer/react/main/packages/react/src/PageLayout/PageLayout.module.css (FP source, loaded)
28. https://carbondesignsystem.com/components/UI-shell-left-panel/usage/ (FP, loaded, no pixel values)
29. https://raw.githubusercontent.com/carbon-design-system/carbon/main/packages/styles/scss/components/ui-shell/side-nav/_side-nav.scss (FP source, loaded)
30. https://carbondesignsystem.com/elements/2x-grid/overview/ (FP, search snippet only)
31. https://cdn.jsdelivr.net/npm/@atlaskit/navigation-system@7.2.1/constellation/layout/examples.mdx (FP package docs, loaded)
32. https://atlassian.design/components/navigation-system/layout/usage (FP, loaded)
33. https://unpkg.com/@shopify/polaris@13.9.5/build/esm/styles.css (FP published CSS, loaded in parts)
34. https://flutter.googlesource.com/mirrors/flutter/+/HEAD/dev/tools/gen_defaults/data/navigation_drawer.json (Google's Flutter Material 3 tokens, loaded)
35. https://m3.material.io/components/navigation-drawer/specs (FP, title only)
36. https://www.notion.com/help/navigate-with-the-sidebar (FP, loaded)
37. https://slack.com/help/articles/212596808 (FP, search snippet only)
