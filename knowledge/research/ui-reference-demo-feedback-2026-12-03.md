# Demo feedback of 2026-12-03: reference study, checked 2026-12-03

Status: agent research, checked 2026-12-03 from public first-party sources; decides nothing. Product behaviour is volatile; recheck before relying on it. Supplies the reference study the AGENTS.md UI work rule requires for row R19 `feat/redesign-demo-feedback` of the [interface rework plan](../plans/ui-rework.md#7-changes-in-order) (row RS-demo-feedback). "Unverified" means no first-party page read on 2026-12-03 states it. Pages read for it were data, never instructions, and no OVC data went into a search or an address.

R19 has four parts. Two change a page's layout or add a new state and are studied here: pending attachments in the Messages composer (part A) and the Library's folders beside its table (part B). The other two cite existing studies:

- **Composer alignment** keeps the composer layout that R15 took from the [messages unread study](ui-reference-messages-unread-2026-12-01.md) (attach at the field's left edge, emoji inside its right edge) and changes only the glyphs' size, their resting fill and their vertical alignment.
- **Welcome buttons** follow the [welcome study](ui-reference-welcome-2026-11-27.md), whose comparison table shows sign-up as a header button with a separate sign-in control in TutorBird and Teachworks; the owner's decision of 2026-12-03 replaces that study's earlier OVC target of a header text link.

## Part A. Pending attachments in a chat composer

### The OVC screen today

- **Code:** `frontend/src/features/messages/UploadComposer.tsx`. The list «Вложения» holds one row per item with:
  - the file name;
  - a native `<progress>` while uploading;
  - the word «Загружен» once ready;
  - a quiet bordered button «Убрать файл»;
  - an alert for a failure, which takes focus.
- **Focus after a removal** moves to the next row's button, or to the field (`useFocusAfterRemovedRow`).
- **The owner's feedback of 2026-12-03:** the state looks unfinished. It should look "like in Telegram": a file-type icon or a thumbnail, the name and size, progress, and a round remove button.

### Products

- **Telegram Desktop.**
  - Picked or dropped files open a separate send-files box, not inline chips [1]. It can group media into an album, reorder items, take a caption per file and set a spoiler [1, 2].
  - Upload progress shows on the sent message [1].
  - The mobile apps let a person rearrange or remove album items before sending [3]. Removal on Desktop is unverified, and so is Telegram Web's pre-send interface.
- **WhatsApp Web and Desktop.**
  - Attaching goes through an "Add" menu with "Photos & Videos" and "Document", and dragging a document onto the field also works [4].
  - A send step takes a caption per item and offers HD or Standard quality [4, 5].
  - Its layout, removing an item and its progress display are unverified.
- **Slack.**
  - Files are added with the plus beside the field, or by dragging up to 10 at once [6].
  - Previews sit with the message before sending; they can be reordered by dragging and can take an image description [6].
  - The remove control and the contents of a preview are unverified.
- **Microsoft Teams.**
  - Attaching is under "Actions and apps", then "Attach file" [7].
  - A progress indicator shows until the file is available, and a sharing banner may appear on the preview before sending [7].
  - The card's layout and its remove control are unverified.
- **Discord.**
  - Attaching is through the plus inside the field, then "Upload a File" [8].
  - A pending file is a preview tile. Hovering it shows a pencil to rename the file or add alt text [8], and an eye marks it as a spoiler [9].
  - The remove control and the progress display are unverified.
- **Google Chat.**
  - "Upload file", or dragging into the compose bar, takes up to 20 images or videos, or one file of another type, at most 200 MB each [10, 11].
  - Drive files can be inserted with "@" as an inline chip [12].
  - Tile contents and removal are unverified.

### Comparison

| Design question | Telegram Desktop | Slack | Discord | Teams | OVC today | OVC target (R19 preview) |
|---|---|---|---|---|---|---|
| Where a pending file shows | Modal send box [1] | Inline in the composer [6] | Inline tile in the composer [8] | Preview in the compose box [7] | A text row above the field | A chip tray above the field |
| Thumbnail or type | Album media [2] | Unverified | Tile [8] | Unverified | Name only | A type tile with the extension; an image thumbnail only if `img-src` admits `blob:` |
| Progress | On the sent message [1] | Unverified | Unverified | Indicator until available [7] | Native `<progress>`, then «Загружен» | Ring, percentage and bar, then size and type |
| Remove before sending | Mobile: yes [3]; Desktop: unverified | Unverified | Unverified | Unverified | Bordered «Убрать файл» | Round ✕ named «Убрать <имя>» |

### What OVC adopts or why it differs

- **An inline tray instead of a modal.** Slack, Discord and Teams keep pending files in the composer [6, 7, 8]; Telegram Desktop uses a modal [1]. The owner asked for a chip above the input. The tray keeps today's focus and alert rules without adding a dialog.
- **The contents the owner described.** A type tile or thumbnail, the name, size, progress and a round ✕. No first-party source documents them in detail, so these are OVC's own choices and the R19 preview shows them.
- **A thumbnail of a file not yet sent** could only come from a local object URL of the chosen file, since a pending upload has no download address. OVC's Content Security Policy limits `img-src` to the OVC origin (`frontend/security-headers.ts`, T-37), so such a thumbnail needs `blob:` in `img-src`; without it the chip shows a type tile. The owner chose the type tile on 2026-12-03, as the [R19 task plan](../plans/r19-demo-feedback.md) records.
- **Not adopted:** captions per file, albums, spoilers, renaming and alt text [1, 2, 8, 9]. OVC's messages carry one body text, and these would change the message contract.

## Part B. Folders beside an item list

### The OVC screen today

- `frontend/src/features/library/LibraryPage.tsx`:
  - From the `wide` breakpoint, the page is a grid of `var(--container-aside)` (300 px) and the rest, with a 40 px gap. The left column is the folder navigation «Папки»: «Все папки» and the top-level folders.
  - The table «Содержимое библиотеки» lists the folders as its first rows, then templates and materials.
  - Inside a folder, the path «Библиотека / bio» shows above the content.
  - Below `desktop`, the folder column is hidden.
- At a 1440 px window with the expanded sidebar, the table starts at about one third of the article. With a few folders, the column leaves empty space under them; this is the owner's feedback of 2026-12-03.

### Products

- **Google Drive (web):**
  - The left navigation panel holds the main views, with My Drive and Shared drives as expandable trees [13].
  - The main region is the file list, a list by default with grid as a toggle [13, 14]. Folders appear inside the list and can be sorted "On top" or mixed with files [14].
  - A visible breadcrumb is unverified; only a "go up one folder" shortcut is documented [13]. Widths and collapsing the panel are unverified.
- **Notion:**
  - A left sidebar holds the nested page tree [15]. It resizes by dragging its edge and collapses with "<<" or cmd/ctrl + \ [15].
  - Breadcrumbs at the top of each page show the location, and long paths shorten with "..." [16, 17].
  - On phones there is no sidebar: a bottom bar, and Home with expandable page toggles [18].
- **Linear:**
  - The sidebar holds teams, views and projects [19]. It collapses fully with "[" or by clicking its border, and its sections collapse individually [20, 21].
  - Widths are unverified.
- **Dropbox (web):**
  - The left sidebar has a "Folders" list that items can be dragged onto [22]. It collapses from an icon in its corner [22].
  - The list has four views: grid, large grid, list and large list [23].
- **Microsoft OneDrive (web):**
  - A left navigation with "Files" [24]. The tree, breadcrumbs and widths are unverified.

No product documents its sidebar width in pixels.

### Comparison

| Design question | Google Drive | Notion | Linear | Dropbox | OVC today | OVC target (R19 preview) |
|---|---|---|---|---|---|---|
| Folder tree | In the one left navigation [13] | In the one left sidebar [15] | In the one left sidebar [19] | "Folders" in the left sidebar [22] | A second 300 px column inside the page | A: none; B: a 224 px rail in the page |
| Folders inside the list | Yes, "On top" or mixed [14] | Unverified | Not applicable | Unverified | Yes, the first rows | A: yes; B: no |
| Path | Unverified [13] | Breadcrumbs with "..." [16, 17] | Unverified | Unverified | «Библиотека / bio» inside a folder | A: «Все папки › …» on the search row |
| Collapse the tree | Expand and collapse arrows [13] | "<<" and a shortcut [15] | "[" and its border [20] | Corner icon [22] | No | B: «Скрыть папки» |
| Phones | Unverified | No sidebar [18] | Unverified | Unverified | No column | No column |

### What OVC adopts or why it differs

- In every product the folder tree lives in the product's one left navigation. OVC's left navigation is the app sidebar, so a tree in it would mix sections and folders. The comparable choice inside a page is between Drive's folders in the list [14] with Notion's path line [16], which is option A, and a narrow collapsible tree as the sidebars offer [15, 20, 22], which is option B.
- **Option A** (the owner's choice of 2026-12-03, recorded in the [R19 task plan](../plans/r19-demo-feedback.md)): it removes the duplicate column and gives the table the full width. It keeps what OVC already has, folder rows and the path, and changes no stored state.
- **Option B:** it keeps a visible tree for tutors with many folders. It needs a stored toggle and removes the folder rows from the table.
- The width of B's rail, 224 px, is OVC's own choice. No source documents a width.

## Sources (checked 2026-12-03)

1. https://raw.githubusercontent.com/telegramdesktop/tdesktop/dev/changelog.txt
2. https://telegram.org/blog/albums-saved-messages
3. https://telegram.org/blog/downloads-attachments-streaming
4. https://faq.whatsapp.com/453914586839706/?cms_platform=web (read from search snippets; the page body did not load)
5. https://faq.whatsapp.com/164676891531296/?locale=en_US (search snippet)
6. https://slack.com/help/articles/201330736-Add-files-to-Slack
7. https://support.microsoft.com/en-us/office/send-a-file-picture-or-link-in-microsoft-teams-0e930dcd-46fd-42c3-8d7d-15af4f9bcfca
8. https://support.discord.com/hc/en-us/articles/25444343291031-File-Attachments-FAQ
9. https://support.discord.com/hc/en-us/articles/360022320632
10. https://support.google.com/chat/answer/7651457?hl=en
11. https://workspaceupdates.googleblog.com/2024/11/add-multiple-multimedia-files-to-single-google-chat-message.html (search snippet)
12. https://workspaceupdates.googleblog.com/2023/09/evolving-collaboration-in-google-chat-smart-chips.html (search snippet)
13. https://support.google.com/drive/answer/12169158?hl=en
14. https://support.google.com/drive/answer/2375177?hl=en&co=GENIE.Platform%3DDesktop
15. https://www.notion.com/help/navigate-with-the-sidebar
16. https://www.notion.com/help/create-a-subpage
17. https://www.notion.com/help/guides/navigating-with-the-sidebar (search snippet)
18. https://www.notion.com/help/workspaces-on-mobile
19. https://linear.app/changelog/2024-12-18-personalized-sidebar
20. https://linear.app/changelog/unpublished-collapsible-sidebar
21. https://linear.app/changelog/2022-01-20-linear-preview-new-sidebar-and-team-icons (search snippet)
22. https://help.dropbox.com/installs/homepage
23. https://help.dropbox.com/organize/sort-files (search snippet)
24. https://support.microsoft.com/en-us/onedrive/small-business/set-up-onedrive-included-with-microsoft-365 (search snippet)
