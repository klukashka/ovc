# Close control of sheets and dialogs: reference study, checked 2026-12-08

Status: agent research, checked 2026-12-08 from public first-party sources; decides nothing. Product behavior is volatile; recheck before relying on it. It supplies the reference study that the AGENTS.md UI work rule requires for the layout part of change `feat/close-button`: the phone frame's "More" sheet loses its bottom "Close" row and gets a close button in its top end corner, and the builder preview's phone form moves its Close from after the frame to its header. "FP" marks a first-party source; numbers refer to the source list at the end. Each site's `robots.txt` was read before its pages, and every page used is allowed for all agents there; one candidate whose `robots.txt` answered 404 and one whose `robots.txt` redirected to another host were not read. No OVC data went into a search or a fetched address.

## Question

Where does the control that closes a sheet or a dialog sit, is it an icon or a word, how is it named for assistive technology, and is it ever coloured?

## OVC baseline

Before this change OVC draws its close controls in four ways ([navigation](../design/web/navigation.md#frames), [pages](../design/web/pages.md)):

- the phone "More" sheet ends with a full-width "Close" row with a cross icon, under "Sign out" (`frontend/src/components/frame/PhoneFrame.tsx`);
- the builder preview has a quiet "Close" button in its header on a computer and a full-width one after the frame on a phone (`frontend/src/features/builder/PreviewDialog.tsx`);
- quick lesson creation and the builder's task bank sheet have a borderless or quiet 44 × 44 px cross button at the end of the header (`frontend/src/features/schedule/QuickCreateLesson.tsx`, `frontend/src/features/bank/BankSheet.tsx`), and the chat search panel a borderless cross at the end of its field row (`frontend/src/features/messages/SearchPanel.tsx`);
- the library's upload prompt ends with a quiet "Close" button in its footer, and a refused picture upload in the builder shows a text button "Close" beside its alert.

## How the compared products solve it

### GitHub Primer, Dialog

- The close callback fires when the user activates the "X" in the dialog's top-right corner [1].
- The dialog's title is also its accessible name; a separate close-button part exists, and the page read does not state that button's own label [1].
- Footer buttons are a separate, optional feature, with a `danger` type for the action buttons only; no colour is given for the close control [1].

### Microsoft Fluent 2, Dialog

- A dialog's header can hold its title and a dismiss icon, above the body and an optional footer [2].
- A modal dialog may have a close button in the top right when it has no Cancel button; a non-modal dialog has one there by default; an alert dialog is dismissed only through its footer buttons [2].
- No accessible name, size or colour is stated for the dismiss icon [2].

### Bootstrap 5.3, Modal

- The page advises including modal headers with dismiss actions whenever possible, or another explicit dismiss action [3].
- Its examples put an icon-only close button (`btn-close`) in the header, named `aria-label="Close"`, and several also repeat a text "Close" button in the footer [3].
- No size or colour is stated for the close button; Escape and a click on the backdrop close the modal unless turned off [3].

### W3C WAI-ARIA Authoring Practices, modal dialog example

- The example has no icon close button: its dialogs end with a text "Close" button, or with Add and Cancel [4].
- Escape closes the dialog; the dialog is named by its title through `aria-labelledby` [4].

### Pages read without usable text

Apple's Human Interface Guidelines page on sheets [5], Material Design 3's bottom sheet and dialog guidelines [6] and Android's Compose bottom sheet page [7] were allowed and read, but the first two returned only a script-rendered title and the third says nothing about a close control; they support no claim here.

## Comparison

| Question | Primer [1] | Fluent 2 [2] | Bootstrap [3] | WAI-ARIA example [4] | OVC after `feat/close-button` |
|---|---|---|---|---|---|
| Place | Top-right corner | Header, top right | Header | Bottom of the dialog | Top end corner (header end); inline at the end of the row for the search panel and a refused upload |
| Icon or word | Icon, X | Icon | Icon, plus an optional footer word | Word | Icon, cross |
| Accessible name | Not stated | Not stated | `Close` | Visible text | The former visible label (`Close`, `Close new lesson`, `Close search`) |
| Colour | Not stated | Not stated | Not stated | Not stated | `danger` outline and icon, owner's decision of 2026-12-08 |
| Bottom close row | No | Only alert dialogs, through footer buttons | Optional repeat in the footer | Yes | Removed from the "More" sheet and the phone preview |

## What OVC adopts

- **One close button in the top end corner** → Primer's top-right X [1], Fluent's header dismiss icon [2] and Bootstrap's header close button [3] → the "More" sheet's close button moves to the end of its account row at the top, the phone preview's Close joins its header as on a computer, and the library's upload prompt replaces its footer Close with the same button at the end of its heading row. OVC lays out the end edge logically, so the corner is the top right in a left-to-right language.
- **An icon-only button named by its former label** → Bootstrap's `aria-label="Close"` [3] → each close button keeps its accessible name, so speech, voice control and the end-to-end tests that find it by name are unchanged.
- **Escape, the scrim and the close button all close** → Bootstrap [3] and the WAI-ARIA example [4] → unchanged in OVC.

## Where OVC differs and why

- **The close button is red.** None of the pages read colours the close control [1, 2, 3, 4]; the owner chose on 2026-12-08 a `danger` outline and icon on the shape of the shared 44 px square menu button, with the ordinary hover and pressed fills, so that every close control looks the same and is found at a glance. The `danger` icon keeps at least 3.9:1 against every background and pressed fill it sits on (tokens: [Colour contrast](../design/web/tokens.md)).
- **No repeated text Close at the bottom.** Bootstrap's examples and the WAI-ARIA example keep a text Close at the bottom [3, 4]; OVC keeps one close control per sheet or dialog, because the "More" sheet and the phone preview would otherwise show two.
- **Inline close buttons stay where they are.** The chat search panel and a refused picture upload are not dialogs; their close button stays at the end of their own row.

## Unverified

- Apple's and Material's current guidance on sheet close buttons and drag handles: the pages read returned no text [5, 6].
- The accessible name of Primer's and Fluent's close buttons [1, 2].

## Sources

1. GitHub Primer — Dialog — <https://primer.style/product/components/dialog/> — FP — checked 2026-12-08
2. Microsoft Fluent 2 — React Dialog, usage — <https://fluent2.microsoft.design/components/web/react/core/dialog/usage> — FP — checked 2026-12-08
3. Bootstrap — Modal, v5.3 — <https://getbootstrap.com/docs/5.3/components/modal/> — FP — checked 2026-12-08
4. W3C WAI-ARIA Authoring Practices Guide — Modal Dialog Example — <https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/examples/dialog/> — FP — checked 2026-12-08
5. Apple Human Interface Guidelines — Sheets — <https://developer.apple.com/design/human-interface-guidelines/sheets> — FP — checked 2026-12-08, no text returned
6. Material Design 3 — Bottom sheets, guidelines; Dialogs, guidelines — <https://m3.material.io/components/bottom-sheets/guidelines>, <https://m3.material.io/components/dialogs/guidelines> — FP — checked 2026-12-08, no text returned
7. Android Developers — Bottom sheets (Compose) — <https://developer.android.com/develop/ui/compose/components/bottom-sheets> — FP — checked 2026-12-08, no close-control content
