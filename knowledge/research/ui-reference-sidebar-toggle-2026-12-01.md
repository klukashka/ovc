# Sidebar toggle position: reference study, checked 2026-12-01

Status: agent research, checked 2026-12-01 from public first-party sources; decides nothing. Product behavior is volatile; recheck before relying on it. An addendum to the [signed-in frame study](ui-reference-frame-2026-11-27.md) (row RS-frame), which covers the rail and the resizable panels but not where the control that collapses and expands the sidebar sits in each state. It supplies the reference study that the AGENTS.md UI work rule requires for row R18 (`feat/redesign-sidebar-toggle-position`) of the [interface rework plan](../plans/ui-rework.md#7-changes-in-order) and its [task plan](../plans/r18-sidebar-toggle-position.md). "FP" marks a first-party source; numbers refer to the source list at the end. Each site's `robots.txt` was read before its pages, and every page used is allowed for all agents there; one candidate design system page whose site disallows every path to all agents was not used. No OVC data went into a search or a fetched address.

## Question

Does the control that collapses a navigation sidebar stay at the same place when the sidebar is collapsed, and how do products name it and announce its state?

## OVC baseline

Since R1a, on a computer from 1024 px, the expanded sidebar has a 28 × 28 px "Collapse sidebar" button in its top row after the account menu, and the 64 px rail has a 44 × 44 px "Expand sidebar" button at its bottom ([navigation](../design/web/navigation.md#frames); `frontend/src/components/frame/Sidebar.tsx:414-416`, `:448-450`). Collapsing moves focus from one button to the other. Expanded rows are 32 px tall with a fine pointer and rail rows 44 px, so the account and section icons also move down by 6 to 90 px at each switch.

## How the compared products solve it

### Gmail

- The help page places one control at the top left that hides and shows the collapsible main menu, named "Show main menu" or "Hide main menu" by state [1].
- The page does not describe what the hidden menu shows.

### Material Design 3, wide navigation rail (Android Jetpack Compose reference)

- The wide navigation rail is collapsed by default and can be expanded; it may hold a header with a menu button, a floating action button or a logo, and "the header will always be at the top" [2].
- The reference's animated sample uses one header button for both states: its description is "Collapse rail" or "Expand rail" by state, its icon switches between a menu and a menu-open icon, it has a tooltip with the same text, and a comment requires that the button announce the rail's expanded or collapsed state for accessibility, which the sample sets as a state description [2].

### Visual Studio Code

- The title bar holds layout controls that toggle the main parts of the window, including the side bars and the panel; the page's examples name "Toggle Panel" and "Toggle Secondary Side Bar" [3].
- These controls sit in the title bar, outside the side bars, so their place does not depend on whether a side bar shows; the page does not state this in words [3].
- By default the Activity Bar moves with the Primary Side Bar [3].

### Linear

- The sidebar collapses with `[`, a click on the sidebar border or "Collapse" in the command menu, and expands with `[`, "the top-left sidebar icon" or "Expand" in the command menu [4].
- Collapsing and expanding by pointer therefore use different places: the border and the top-left icon [4].

### Notion

- Buttons `<<` and `>>` close and open the sidebar, and Cmd/Ctrl+\ toggles it [5].
- The page does not say where either button sits [5].

## Comparison

| Question | Gmail | Material 3 wide rail | VS Code | Linear | Notion | OVC (R18 preview) |
|---|---|---|---|---|---|---|
| One control for both states | Yes [1] | Yes [2] | Yes, a title-bar toggle [3] | No: border, then top-left icon [4] | Two named buttons [5] | Yes |
| Place | Top left [1] | Rail header, always at the top [2] | Title bar [3] | Border / top left [4] | Not documented [5] | Top left of the rail and the sidebar, 44 × 44 px at x 10, y 12 |
| Name by state | "Show main menu" / "Hide main menu" [1] | "Expand rail" / "Collapse rail" [2] | "Toggle …" [3] | "Collapse" / "Expand" commands [4] | `<<` / `>>` [5] | "Collapse sidebar" / "Expand sidebar" |
| State announced | Not documented | Required, expanded or collapsed [2] | Not documented | Not documented | Not documented | `aria-expanded` |
| Tooltip | Not documented | Same text as the name [2] | Hover names [3] | Not documented | Not documented | On the rail, the name, as since R1a |

## What OVC adopts

- **One control at a fixed top-left place in both states** → Gmail [1] and the Material 3 rail header [2]; VS Code reaches the same result by putting its toggles outside the side bar [3] → R18's toggle at the top left of the rail and of the sidebar.
- **A name that says the action, plus an announced state** → the Material 3 sample's "Collapse rail" / "Expand rail" with a required expanded or collapsed state [2] and Gmail's state-named labels [1] → "Collapse sidebar" / "Expand sidebar" with `aria-expanded`.
- **A tooltip that repeats the name** → the Material 3 sample [2] → the rail tooltip shows the toggle's name, as R1a already does.

## Where OVC differs and why

- **Linear's split controls** collapse at the border and expand at the top left [4]; this is the jump that R18 removes, and OVC's border already belongs to R1b's width separator.
- **No keyboard shortcut.** Notion, Linear and VS Code document shortcuts [3, 4, 5]; R1a decided none (its question Q2), and R18 keeps that decision.
- **Rows do not change height.** None of the pages documents row heights in the two states; OVC keeps every row at 44 px plus a 2 px gap in both forms so that no icon moves, which the owner's preview of 2026-12-01 chose at the cost of taller expanded rows.

## Unverified

- Gmail's collapsed menu (icons or hidden) and whether the control keeps its exact pixel position: not stated on the page [1].
- Whether VS Code's title-bar layout controls are shown by default on every platform: the page says they can be turned on from the title bar's context menu [3].
- Where Notion's `<<` and `>>` buttons sit [5].

## Sources

1. Gmail Help — Learn how to navigate around Gmail — <https://support.google.com/mail/answer/11555490?hl=en> — FP — checked 2026-12-01
2. Android Developers — `WideNavigationRail` (Jetpack Compose Material 3 reference) — <https://developer.android.com/reference/kotlin/androidx/compose/material3/WideNavigationRail.composable> — FP — checked 2026-12-01
3. Visual Studio Code — Custom layout — <https://code.visualstudio.com/docs/configure/custom-layout> — FP — checked 2026-12-01
4. Linear — Collapsible sidebar (changelog, dated 2023-01-12) — <https://linear.app/changelog/unpublished-collapsible-sidebar> — FP — checked 2026-12-01 — the address contains "unpublished"
5. Notion — Navigate with the sidebar — <https://www.notion.com/help/navigate-with-the-sidebar> — FP — checked 2026-12-01
