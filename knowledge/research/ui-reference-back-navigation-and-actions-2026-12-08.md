# Back navigation, actions with icons, filters and count badges: reference study, checked 2026-12-08

Status: agent research, checked 2026-12-08 from public first-party sources; decides nothing. Product behavior is volatile; recheck before relying on it. It supplies the reference study that the AGENTS.md UI work rule requires for the interface rework that the owner decided on 2026-12-08: a back button left of the heading of every nested page, actions drawn as a bordered button with an icon and one short word, the task bank's selection link drawn as a button with a count badge, applied filters drawn as removable chips with a reset control, and an inline clear control in search fields. "FP" marks a first-party source; numbers refer to the source list at the end. Each site's `robots.txt` was read before its pages, and every page used is allowed for all agents there; candidates whose `robots.txt` answered 404 or redirected to another host were not read, and they are listed under Unverified. No OVC data went into a search or a fetched address. Claims are paraphrased.

## Questions

1. Where does the back control of a nested page sit, is it an icon or a word, how is it named, and does it go to a fixed parent or through the browser history?
2. When does an action carry an icon and a label, when is an icon alone allowed, and how is an icon-only action named?
3. When is an action drawn as a text link rather than a button?
4. How are applied filters shown and removed, when is a clear-all control offered, and how is a search field cleared?
5. How is a count shown on a button and announced?

## OVC baseline

- Most nested pages show a back link, an arrow with a phrase such as "All students", as the first line under the page header (`frontend/src/components/ui/BackLink.tsx`), going to the fixed list the page belongs to or to the page a form was opened from ([navigation](../design/web/navigation.md)); some show it only once their data has loaded. The builder has breadcrumbs and no back link, and the basket and the own-task editor use a plain accent text link. On a phone, Messages already shows an icon-only 44 px back control left of the conversation's heading.
- Secondary actions are drawn as accent text with no border, `linkClass` for links and `textButtonClass` for buttons (`frontend/src/components/ui/Form.tsx`), often with a phrase as their text; about 65 source files use them.
- The task bank page shows the selection as a text link with its count after a comma (`frontend/src/features/bank/BankPage.tsx`); its applied filters are one line of text joined by "›", followed by a "Reset filters" button that stays visible and unavailable while nothing is applied. The students list has toggle chips for its filters and a "Reset search" text link. No search field has an inline clear control.
- Icon-only square buttons already exist: the 44 px `menuButtonClass` overflow and the red close button of [tokens](../design/web/tokens.md).

## How the compared products solve it

### GitHub Primer

- **Back navigation.** A page header may hold a back button as a leading action for local navigation; on narrow viewports a parent link is used instead, and the leading action is hidden there by default [1, 2]. The parent link takes an address, so it goes to a fixed parent [1]. Whether the back button is an icon or carries text, and how it is named, is not stated [1, 2].
- **Icon buttons.** An icon button shows an icon in place of a text label; every example sets an accessible label that describes the button's function, and an optional description adds a tooltip [3]. Buttons may carry a leading or trailing icon beside their label [4]. The pages read give no rule on when an icon alone is allowed [3, 4].
- **Disabled actions.** The button page advises avoiding disabled buttons, because they cannot be reached by keyboard [4].
- **Count on a button.** A counter adds a count to navigation elements and buttons, and a button has a count property for it [4, 5]; the counter is always used beside text that says what is counted [6].

### IBM Carbon

- **Icon buttons.** An icon beside a label relates directly to the action and is used sparingly; an icon-only button is for standardized, recognizable icons or tight space such as a toolbar, always has a tooltip, and a danger button is never icon-only [7]. Labels are a verb and a noun, except common single words such as Done, Close, Cancel, Add and Delete [7]. The button page was partly summarized by the fetch tool past its first 40 000 characters; the claims in this item rest on that summary.
- **Links and buttons.** Buttons are not used for navigation; a link is used when the action takes the user to another page [7].
- **Filters.** Applied filter keywords are shown as dismissible tags with a close icon; Tab reaches the close icon and Enter or Space removes the tag [8]. Each filter category offers a way to clear all its applied filters, and several applied categories offer one control that clears them all; a closed filter menu shows how many filters are applied and allows clearing without opening it [9]. Whether the clear-all control appears only while a filter is applied is not stated [9].
- **Search.** An inline close icon appears once the user has typed and clears the field; Escape also clears it [10].
- **Back navigation and counts:** not stated on the pages read.

### Microsoft Fluent 2

- **Labels.** A single verb is usually best, with a noun only when it adds clarity; sentence case and no end punctuation; standard words for common actions [11].
- **Links and buttons.** Buttons are for important actions such as submitting or moving to the next step; navigating to another place uses a link [11].
- **Disabled actions.** A disabled button shows a tooltip that says what is unavailable and why [11].
- **Close.** "Close" is the tooltip of the X button, and an X is never paired with a separate Close button [11].
- **Search.** The search box's clear button appears only while the box holds text [12].
- **Filters.** Tags show values a person picked, and dismissing a tag undoes that choice; tags are not truncated, and overflow is shown as "+n" [13]. A clear-all control is not stated [12, 13].
- **Counts.** Badges show system information people cannot change; when a badge is attached to another component, that component's accessible name carries the badge's information, and badges take no focus [14].
- **Back navigation:** not stated on the pages read.

## Comparison

| Question | Primer [1–6] | Carbon [7–10] | Fluent 2 [11–14] | OVC proposal |
|---|---|---|---|---|
| Back control | Leading back button on wide screens, parent link on narrow; fixed parent | Not stated | Not stated | 44 px square ← left of the heading at every width, named by its parent ("Back to Students"), going to the fixed parent route |
| Icon with label | Leading or trailing icon allowed | Icon relates to the action, used sparingly, after the label | Not stated | Every action has a leading icon and one short word |
| Icon alone | Allowed, with an accessible label and optional tooltip | Only standard icons or tight space, always a tooltip, never for danger | Not stated; X named "Close" | Only ← × ↑↓ ··· search, clear, edit and delete, with a tooltip and an accessible name |
| Label length | Not stated | Verb and noun, or one common word | One verb, a noun only if needed | One short word |
| Link or button | Not stated | Link for going to another page | Link for going to another place | A control that changes data is a button; one that opens another page stays a link but takes the button's shape; links inside prose stay text links |
| Disabled actions | Avoid them | Not stated | Tooltip says why | Hide an action that does nothing when the reason is obvious; keep it unavailable with its reason otherwise |
| Applied filters | Not covered | Dismissible tags with their own close | Dismissible tags, "+n" overflow | Chips with their own × |
| Clear all | Not covered | One control per category and one for all | Not stated | One reset icon button, shown only while a filter is applied |
| Search clear | Not covered | Inline × after typing; Escape clears | Clear button only while text is present | Inline × only while the field holds text |
| Count on a button | Counter on a button, always beside text saying what is counted | Not stated | Component's name carries the badge's information | Badge after the word; the button's accessible name includes the count; a polite status announces changes |

## What OVC adopts

- **A fixed-parent back control at the start of the header** → Primer's leading back action and parent link [1, 2] → every nested page gets a ← square before its heading that goes to its parent route, never through the browser history, so a page opened from a link or after a reload still has a defined back target.
- **Icon-only buttons always named and with a tooltip** → Primer [3], Carbon [7], Fluent's "Close" X [11] → each icon-only button keeps its former text as its accessible name and shows it as a tooltip.
- **Short labels** → Carbon [7] and Fluent [11] → one word per action.
- **Icons only where recognizable** → Carbon [7] → icon-only is limited to the listed standard actions; danger actions other than delete keep their word.
- **Links stay links for navigation** → Carbon [7] and Fluent [11] → a control that opens another page stays an `<a>` element; only its drawing changes.
- **Removable chips, a clear-all control and an inline search clear** → Carbon [8, 9, 10] and Fluent [12, 13] → applied filters show as chips with their own ×, one reset control clears them all, and search fields get a × that appears only while they hold text.
- **A count named with its subject** → Primer [6] and Fluent [14] → the selection button reads «Подборка» with a numeric badge, and its accessible name includes the count.

## Where OVC differs and why

- **The back control is icon-only at every width.** Primer switches to a text parent link on narrow screens [1, 2]; OVC keeps one square at every width, named and tooltipped with its parent, so the header keeps one shape and the heading never wraps under a long link. The owner chose this on 2026-12-08.
- **Every action carries an icon.** Carbon uses icons sparingly [7]; the owner chose on 2026-12-08 that every action has an icon, so that actions are found by shape and never read as running text.
- **The reset control is hidden while no filter applies.** Carbon does not say whether it hides it [9]; OVC hides an action that would do nothing when the reason is obvious, an owner rule of 2026-12-08, which also follows Primer's advice against disabled buttons [4].
- **Escape does not clear a search field.** Carbon clears the field on Escape [10]; in OVC Escape already closes the surrounding sheet or dialog, so only the × clears the field.

## Unverified

- Shopify Polaris, the GOV.UK Design System, the Atlassian Design System, GitLab Pajamas and Elastic EUI were not read: their `robots.txt` redirected to another host or answered 404.
- The Salesforce Lightning Design System pages were allowed but returned no text.
- How Primer's back button and Carbon's tag close icon and search clear are named for assistive technology [2, 8, 10].
- How Primer's counter is announced: its accessibility page returned only its first paragraph [6].
- Carbon's button guidance past the first 40 000 characters of its page rests on the fetch tool's summary [7].

## Sources

1. GitHub Primer — PageHeader — <https://primer.style/product/components/page-header/> — FP — checked 2026-12-08
2. GitHub Primer — PageHeader, guidelines — <https://primer.style/product/components/page-header/guidelines/> — FP — checked 2026-12-08
3. GitHub Primer — IconButton — <https://primer.style/product/components/icon-button/> — FP — checked 2026-12-08
4. GitHub Primer — Button — <https://primer.style/product/components/button/> — FP — checked 2026-12-08
5. GitHub Primer — CounterLabel — <https://primer.style/product/components/counter-label/> — FP — checked 2026-12-08
6. GitHub Primer — CounterLabel, accessibility — <https://primer.style/product/components/counter-label/accessibility/> — FP — checked 2026-12-08, first paragraph only
7. IBM Carbon — Button, usage — <https://carbondesignsystem.com/components/button/usage/> — FP — checked 2026-12-08, partly summarized
8. IBM Carbon — Tag, usage — <https://carbondesignsystem.com/components/tag/usage/> — FP — checked 2026-12-08
9. IBM Carbon — Filtering pattern — <https://carbondesignsystem.com/patterns/filtering/> — FP — checked 2026-12-08
10. IBM Carbon — Search, usage — <https://carbondesignsystem.com/components/search/usage/> — FP — checked 2026-12-08
11. Microsoft Fluent 2 — Button, usage — <https://fluent2.microsoft.design/components/web/react/core/button/usage> — FP — checked 2026-12-08
12. Microsoft Fluent 2 — SearchBox, usage — <https://fluent2.microsoft.design/components/web/react/core/searchbox/usage> — FP — checked 2026-12-08
13. Microsoft Fluent 2 — Tag, usage — <https://fluent2.microsoft.design/components/web/react/core/tag/usage> — FP — checked 2026-12-08
14. Microsoft Fluent 2 — Badge, usage — <https://fluent2.microsoft.design/components/web/react/core/badge/usage> — FP — checked 2026-12-08
