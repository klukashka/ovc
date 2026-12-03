# Task plan: R19, the owner's demo feedback of 2026-12-03

Status: revision 2 (2026-12-03) records, in "Implementation divergences" below, where the implementation on `feat/redesign-demo-feedback` departs from revision 1, approved by the owner on 2026-12-04 (pending owner review); revision 1 (2026-12-03) was approved by the owner on 2026-12-03 with its four previews and the answers recorded under "Decisions" below, including the pending attachment's thumbnail. It is committed in its own change, `docs/ui-rework-r19-demo-feedback`, together with:

- its study;
- revision 26 of the [interface rework plan](ui-rework.md#7-changes-in-order), which adds rows R19 and RS-demo-feedback;
- the amendment of `AGENTS.md` and ADR-0011 that names R12 to R19 among the redesign rows.

That commit maps to row RS-demo-feedback. The implementation on `feat/redesign-demo-feedback` maps to R19.

**Reference studies:**

- Part 1: the [messages unread study](../research/ui-reference-messages-unread-2026-12-01.md) (RS-messages-unread).
- Parts 2 and 3: the [demo feedback study](../research/ui-reference-demo-feedback-2026-12-03.md) (RS-demo-feedback).
- Part 4: the [welcome study](../research/ui-reference-welcome-2026-11-27.md) (RS-welcome).

**Previews:** static pages in the gitignored `backend/tmp/mockup/demo-feedback-2026-12-03/`, one per part, each in light and dark themes at 1440 and 390 px. The number in each file name is a sequence number of the preview, not a row of the plan.

- Part 1: `r19-composer-alignment.html`.
- Part 2: `r20-attachment-chips.html`.
- Part 3: `r21-library-width.html`.
- Part 4: `r22-welcome-buttons.html`.

The previews use the tokens from before R17. R17 merged the vivid palette afterwards, and no part depends on colour values. The part 2 preview draws an image thumbnail, which the owner's decision on thumbnails below replaces with a type tile.

## Problem

The owner reviewed the local demo at `e5dbf876` on 2026-12-03. Measurements were taken on that stack with synthetic data, at 1440 px in the dark theme.

1. **Composer alignment.** In the Messages composer:
   - the attach glyph is 16 px and the Emoji glyph 20 px;
   - both 40 px buttons sit at the bottom of a 44 px one-line field (`items-end`), so each glyph's centre is 5 px below the text line's centre;
   - the placeholder starts 24 px after the paperclip;
   - at coarse-pointer widths the 44 px buttons fill with `hover` on hover, which is the grey square the owner saw.
2. **Pending attachments.** A chosen file shows as the text «kr.pdf Загружен» and a bordered button «Убрать файл».
3. **Library width.** From the `wide` breakpoint the Library is a 300 px folder column plus a 40 px gap. The table starts at x = 628 of a 1096 px article, with empty space under a few folders. The column repeats what the table rows and the folder path already show.
4. **Welcome buttons.** On the public header, «Войти» and «Зарегистрироваться» are text links in the accent colour, underlined on hover.

## Decisions

The owner decided on 2026-12-03, by multiple-choice questions over the previews:

- **Library:** option A. No folder column on a computer. The folder path sits on the search row and starts at «Все папки». Folders stay the first rows of a table that takes the content width.
- **Welcome:** option A.
  - In the header, «Войти» is a secondary button and «Зарегистрироваться» a primary one.
  - The hero keeps the primary «Создать аккаунт» and adds a secondary «Войти».
  - The design tokens record an exception to "one primary button per view": the public header's sign-up may repeat the page's primary action.
- **Attachments:** a failed chip offers both «Повторить» and ✕.
- **Thumbnails:** no thumbnail of a pending image (the answer «Иконка типа до отправки»).
  - A file not yet sent has no download address, so a thumbnail could only come from a local object URL (`blob:`).
  - The Content Security Policy limits `img-src` to `'self'` (`frontend/security-headers.ts:7`, [API conventions](../specs/api.md#conventions)), and T-37 records that limit.
  - An image therefore gets the same 40 px type tile as other files, with an image glyph and its extension. The policy, the API conventions and T-37 stay unchanged, and the sent message shows the picture as it does today.
- **Batching:** the four parts are one redesign row, R19, implemented as one change.

## Outcome and design

### 1. Composer alignment

- **Buttons.** Attach and Emoji become bare icon buttons inside the field:
  - 40 × 44 px with a fine pointer from `desktop`, 44 × 44 px otherwise;
  - no fill at rest or on hover; hover changes the glyph from `icon` to `text`;
  - the focus outline is unchanged.
- **Glyphs.** Both glyphs are 20 px; `AttachIcon` gets a 20 px viewport size, the size of Emoji's glyph.
- **Textarea.** It uses `py-[11px] px-1`, so that one 22 px line is centred in the 44 px row.
- **Alignment.** The row stays `items-end`, so when the field grows to several lines the glyphs stay centred on the last line.
- **Unchanged:** DOM order, tab order, names and the R15 rules for Send.

### 2. Attachment chips

The list «Вложения» becomes a tray above the field, keeping its role and name. Each item is a chip, at most 248 px wide (232 px at phone width), containing:

- **A 40 px type tile** coloured by type, showing the extension, with an image glyph for images; no object URL is created.
- **The name.**
  - The base truncates with an ellipsis and the extension always shows.
  - The full name is in `title`, and the text renders with `dir="auto"` as today.
- **A status line:**
  - while waiting or uploading: «Загрузка… n %», a progress ring and a 3 px bar at the chip's bottom edge; the native `progress` keeps its accessible name;
  - when ready: the size and type, for example «180 КБ · PDF», with the status «Загружен» kept as text for assistive technology;
  - when failed: «Ошибка» and «Повторить {name}», a text button that re-queues the same `File`; the alert and its focus stay as in `UploadFailure`.
- **A round ✕**, 24 px visible with a 44 px hit area, named «Убрать {name}». After a removal, focus moves as `useFocusAfterRemovedRow` defines today.

The tray wraps from `tablet` and scrolls sideways below it.

New texts go in `texts.ru.ts` and `texts.en.ts`, written with single braces like the other Messages texts (`namedTyping`, `texts.en.ts:132`):

- `removeNamedFile`: «Убрать {name}» / "Remove {name}";
- `retryNamedUpload`: «Повторить {name}» / "Retry {name}";
- `uploadingPercent`;
- `uploadFailedShort`.

Sizes use the existing `fileSize(bytes, language)` (`frontend/src/features/messages/Attachments.tsx:192`).

**Retry and the queue.** Today `UploadQueue.transfer` deletes the `File` from the queue's map after every outcome (`UploadQueue.ts:118-121`).

- A failed item now keeps its `File` until it is removed, or until `clear()` or `stop()` runs. `clear()` and `stop()` already drop every file on a change of account or conversation.
- `retry(key)` re-enters through `pump()` only. It keeps the `current()` and `stopped` checks, the cap of ten files and the four concurrent uploads.
- A retry is a new upload request, bounded by the server's existing size, type and rate limits (T-13, T-20).

### 3. Library width

- **Removed:** `FolderTree` (`LibraryPage.tsx:160-185`), its navigation «Папки», and the `wide:grid-cols-[var(--container-aside)_minmax(0,1fr)]` grid at `:849`.
- **Kept:** below `desktop`, the folder select `FolderChoice` (`:186-219`, «Папка», every folder by its path) stays as today. The 390 px preview did not draw it; the phone layout is otherwise unchanged.
- **The search row** holds the folder path («Путь к папке») at its start and the search field, at most 360 px wide, at its end.
  - At the root the path reads «Все папки»; inside a folder it reads «Все папки › bio».
  - Each ancestor in the path is a link.
- **The root's label.** «Все папки» replaces the path's current root «Библиотека», since the tab and the heading already say «Библиотека». The Move dialog's destination list keeps «Библиотека».
- **Unchanged:** the table rows, their actions and nested-folder navigation through folder rows.

### 4. Welcome buttons

- **Header.** `PublicFrame.tsx` `SignInLinks` (`:36-50`):
  - «Войти» uses `quietButtonClass` (`Form.tsx:13`), the secondary style;
  - «Зарегистрироваться» uses `primaryButtonClass` (`Form.tsx:11`);
  - both are 36 px high with a fine pointer from `desktop` and stay `Link`s;
  - the phone header keeps its two rows: the logo and both buttons, then language and theme.
- **Hero.** `WelcomePage.tsx:20`: the primary «Создать аккаунт» is followed by a secondary «Войти» link with `quietButtonClass` to the sign-in address.

## Files

- **Messages:**
  - `frontend/src/features/messages/UploadComposer.tsx`;
  - `UploadQueue.ts` (`retry(key)`, a failed item keeps its file);
  - `Conversation.tsx:1120`;
  - `EmojiPicker.tsx:70`;
  - `texts.ru.ts`, `texts.en.ts`, `translations.ts`;
  - `frontend/src/components/ui/icons.tsx`.
- **Library:** `frontend/src/features/library/LibraryPage.tsx`, and the library texts if the path's root label changes key.
- **Welcome:** `frontend/src/components/frame/PublicFrame.tsx`, `frontend/src/features/welcome/WelcomePage.tsx`.
- **Documents:**
  - `knowledge/design/web/pages.md`: Messages, the composer and attachments; Library, the layout without the folder column and the path's root; Welcome, the hero actions;
  - `knowledge/design/web/navigation.md:9` and `:40`: the public frame's sign-in and sign-up become buttons;
  - `knowledge/design/web/tokens.md:60`: the exception to one primary button per view.

## Tests

### New

- **Component tests:**
  - "the composer's attach and Emoji buttons have no fill at rest";
  - "a chosen PDF shows a chip with its name, size and a button named Remove kr.pdf";
  - "a chosen image shows a type tile and no img element";
  - "an uploading file shows its percentage";
  - "Retry re-queues a failed file";
  - "Retry after the conversation changes uploads nothing";
  - "removing a chip moves focus to the next chip, or to the field when it was the last" (extending the current test).
- **`desktop-layout.spec.ts`:**
  - "the composer's glyphs share the text line's centre within 1 px" at 1440 and 390 px, a three-line draft included;
  - "the Library table fills the article's width at 1440 px".
- **`library.spec.ts`:** "the folder path names the open folder after All folders".
- **`welcome.spec.ts`:**
  - "the public header's sign-up is a primary button link to /signup and sign-in a secondary button link to /login";
  - "the hero offers Create account and Sign in".

### Changed

- **`library.spec.ts:440-475`:**
  - the test "choosing a folder in the tree keeps focus on its tree item" becomes the same check through a folder row and the path;
  - the folder tree's root test is replaced by the path's root test;
  - `:594` moves to a folder row.
- **The remove button's new name «Remove {name}»:** `MessagesPage.test.tsx:1829`, `message-attachments.spec.ts:308` and `upload-transport.spec.ts:220` and `:227`.
- **Kept as they are:** the waits on the status text "Uploaded" (`MessagesPage.test.tsx:1793`, `:1828`, `message-attachments.spec.ts:158`, `:359`, `:382`, `:443`, `message-copy-retention.spec.ts:40`, `upload-transport.spec.ts:217`).

No assertion is loosened.

## Acceptance criteria

1. **Composer alignment.** The `desktop-layout.spec.ts` alignment test passes in every engine: each glyph's vertical centre equals the centre of the textarea's first line within 1 px for one line, and of its last line for three lines.
2. **Attachment chips.** The component tests above pass, and the upload e2e tests pass with the new names.
3. **Library width.** At 1440 px the Library table's width equals the article's content width, and no navigation named «Папки» or "Folders" exists.
4. **Welcome buttons.** `welcome.spec.ts` finds, in the header, a `link` named «Зарегистрироваться» whose class list holds `bg-accent` and a `link` named «Войти» whose class list holds `border-border-strong`, and, in the hero, the links «Создать аккаунт» and «Войти».
5. **Change checks.** A `change` run of every CI job passes, including the bundle check. The entry bundle budget holds, since the new texts are in the Messages and Library feature sections.
6. **Rendered-screen review.** It runs in light and dark at 1440, 1920 and 390 px, on the local stack with synthetic data, with `ui-design-review:ui-review`, and its findings are resolved. It covers:
   - Messages: empty, typed, multiline, hover, focus, the four chip states, a long name, five files and read-only;
   - Library: root, folder, empty, search and nested folders;
   - Welcome: header and hero, in Russian and English.

## Tier, trigger, threats and observability

- **This change** (`docs/ui-rework-r19-demo-feedback`): standard tier. The security trigger is met through T-41, because it amends `AGENTS.md` and ADR-0011. One standard and one security-profile reviewer run.
- **The implementation** (`feat/redesign-demo-feedback`): standard tier, with one standard reviewer.
- **Its security trigger:** met.
  - Chips render untrusted file names (T-14), as plain text with `dir="auto"`, with no new sink.
  - Retry adds a new upload request, which the server bounds (T-13, T-20).
  - The public page changes (as R10), and the targets of its links do not change.
- **Its security reviewer:** one runs with the full security profile.
- **Threat model:** unchanged, because no boundary, policy, storage key, route or contract changes. T-37 is unchanged by the thumbnail decision.
- **Observability:** no new log event. A failed upload keeps its existing logging and alert.

## Risks

- **Removing the folder column** removes one-click access to a sibling folder from inside a nested folder. On a computer, the path's links and the root's folder rows keep every folder reachable in at most one click per level. On phones the folder select still jumps to any folder.
- **Retry** re-sends the `File` that the failed item keeps. If the browser can no longer read it, Retry shows the original error again, and the chip keeps ✕.
- **Bundle:** the entry bundle is close to its budget. The new texts stay in lazy feature sections, and the change checks' bundle step measures it.

## Implementation divergences (revision 2, approved by the owner on 2026-12-04)

The implementation departs from revision 1 in these points, each found while building or in its reviews:

- **Progress:** an uploading chip shows "Uploading… n %" and the 3 px bar, without the progress ring of the preview.
- **Failed chip:** the status line shows the refusal itself (for example "File is larger than 25 MB") with "Retry", instead of «Ошибка», so the reason stays visible; the line wraps when the refusal is long. When the queue restarts the upload, Retry moves focus to the chip's remove button, so focus is never lost when Retry disappears; when the queue refuses (the file is gone, or the queue is stopped or no longer current), Retry stays and keeps focus.
- **Type tile:** the tile uses the accent colour and the extension, as the sent file cards do, instead of a colour per type, and an image shows its extension rather than an image glyph.
- **Field padding:** the textarea uses 10 px vertical padding below 768 px, where a line is 24 px, and 11 px from 768 px, where it is 22 px, so one line is centred in 44 px at both sizes.
- **Retry target:** "Retry" keeps a 44 px target (40 px with a fine pointer from 1024 px) through negative margins, so the chip's line grows by at most a few pixels; below 768 px the list adds 8 px at its bottom so Retry's focus ring is not clipped by the sideways-scrolling list.
- **Public header buttons:** 40 px with a fine pointer from 1024 px instead of 36 px, because the design tokens require buttons to be at least 40 px there; below 768 px they use 8 px side padding, small text and a 6 px gap, so the logo and both buttons fit on one row at 320 px.
- **Library path at the root:** below 1024 px the path is hidden at the root, where the folder drop-down already names "All folders"; inside a folder it shows at every width.
- **Library focus:** a folder created while a search is shown has no row, so focus returns to "More library actions", which opened the dialog, instead of a folder row; the test at `library.spec.ts:584` asserts that.
- **Texts:** the Library's unused text key for the folder column's name is removed; the new Messages keys are `removeNamedFile`, `retryUpload`, `retryNamedUpload` and `uploadingPercent`, and no `uploadFailedShort` exists.
