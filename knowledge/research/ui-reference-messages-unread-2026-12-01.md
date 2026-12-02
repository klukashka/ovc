# Messages unread markers, composer and conversation header: reference study, checked 2026-12-01

Status: agent research, checked 2026-12-01 from public sources; decides nothing. Product behavior is volatile; recheck before relying on it. Supplies the reference study that the AGENTS.md UI work rule requires for a Messages follow-up after the owner's demo feedback of 2026-12-01: (a) with no chat open, the placeholder «Выберите чат» / "Choose a chat" should be centred in the right pane; (b) the «Непрочитанные» / "Unread" filter goes away, and unread chats are marked with a dot beside the row; (c) the owner's decision of the same day that Telegram is the standard for OVC's messenger, so that people are not confused, which brings the composer layout, the conversation header and the list-row conventions into scope. OVC adopts conventions and layout, never Telegram's branding, icons or exact visuals.

It extends [the Messages study of 2026-11-27](ui-reference-messages-2026-11-27.md), whose findings on filters, read ticks, menus and panes are not repeated here; "prior study [n]" refers to that file's source list. Telegram is the primary reference; WhatsApp, Slack, Microsoft Teams, Google Chat and VK Messenger are compared where they differ. Telegram facts come from telegram.org, its FAQ and blog, the official Telegram Desktop repository's changelog and English interface strings, and the App Store listing; no page needed signing in, and robots.txt of every site was checked before fetching. "FP" marks a first-party source, "TP" a third-party one; numbers refer to the source list at the end.

## Scope and OVC baseline

The screen is Messages for both roles: the channel list rows and filters, the empty conversation pane, the conversation header and the composer. The message list, the message menu and reactions are out of scope.

What OVC has today, implemented under `frontend/src/features/messages/` (R3a [plan](../plans/r3a-message-list.md), [pages.md, Messages](../design/web/pages.md#messages)):

- **Filters** (`ChannelFilters.tsx`, `filters.ts`): four pressed-state buttons All / Students (Tutors for a student) / Groups / Unread in a group named "Chat filters", on one horizontally scrolling line. Unread carries an accent pill with `unread_channels` from the first channel page, "99+" above 99, hidden at zero; its accessible name is "Unread, {count}" / «Непрочитанные, {count}». The filter is kept in the address as `?filter=unread` and in each row link; an unknown value falls back to All.
- **API:** `GET /channels?filter=` accepts `all`, `direct`, `group` or `unread`, the last meaning channels with a message after the caller's read marker at query time, applied before pagination ([api.md](../specs/api.md), R3a item 2). `GET /channels/unread` feeds the sidebar's Messages count separately.
- **Other users of the Unread filter:** Home's Needs attention unread aggregate links to `/messages?filter=unread` (`features/home/NeedsAttention.tsx`, [pages.md](../design/web/pages.md) Needs attention); the fake chat client and the end-to-end suites `messages.spec.ts`, `accessibility.spec.ts` and `today.spec.ts` exercise it; the empty sentence "No unread chats" and the rule for the open chat under Unread (R3a item 8) exist only for it.
- **Rows** (`ChannelList.tsx`): initials avatar; line 1 the label, bold while `unread_count > 0`, a presence dot in direct chats and the compact time at the end; line 2 the preview with its sender ("You" for the caller's own, the tutor's name before a student's group-row preview), "Email not confirmed" and "Read-only" cues, and at the end an accent pill with the unread count ("99+" from 99) or, on the caller's own last direct message, the read ticks. The pill and the ticks share that slot and never show together. The pill has no visually hidden text, so a screen reader hears a bare number inside the row link; the ticks do have "Sent"/"Read". The row pill caps at `>= 99` while the filter pill caps at `> 99`, so 99 unread reads "99+" in a row and "99" on the filter. No pinned chats exist.
- **Colours** (`frontend/src/styles.css`): accent `#56632f` on white `#ffffff` is 6.52:1, on the page background `#f5f1e8` 5.78:1, on the read-only row's `#e9e3d6` 5.10:1; dark accent `#a7b47a` on `#24211b` is 7.22:1 and on `#2f2b24` 6.34:1 (computed with the WCAG relative-luminance formula for this study).
- **Empty pane** (`MessagesPage.tsx`): with no chat open in the two-pane layout, the right pane holds a plain `<p className="pl-7">` "Choose a chat" at its top left; in the one-pane layout (below the 480 px conversation minimum plus the list, change "switch Messages to one pane by available width") no placeholder renders, which stays correct.
- **Conversation header** (`Conversation.tsx`): the channel label as an `h2` that takes focus when a conversation opens ([pages.md](../design/web/pages.md#messages) Focus); no avatar. Under it, `PresenceSummary`: "Online" for a direct chat while the peer is online (OVC has no last-seen time), for a tutor's group the list of members each with "· Online" (a `details` "Members" on phones), and nothing for a student's group. Then the tutor's name in a student's chat, "Email not confirmed", an underlined text link «Карточка ученика» / "Student card" to `/students/{id}` or "Group" to `/groups/{id}`, and the icon button "Search in this chat" (`aria-expanded`), which opens `SearchPanel` and returns focus to itself on close. On phones the header sits beside "Back to the list". No header menu. The underlined card link predates the owner's decision of 2026-11-27 (redesign plan item 6) that actions are not underlined.
- **Composer** (`Conversation.tsx` field, `UploadComposer.tsx`, `EmojiPicker.tsx`): one row, left to right: "Attach files" icon button (hidden while editing or for an unconfirmed account, which sees "Confirm your email to send files"), the emoji picker button, the text field (one to eight lines, placeholder "Message"), and the round accent Send button (`type="submit"`, accessible name "Send", or a text "Save" plus "Cancel" while editing). Send is always rendered and is marked `aria-disabled` only while busy, in a read-only chat or during an edit conflict; pressing it on an empty draft shows the validation message for an empty body. From 768 px Enter sends and Shift+Enter adds a line, described to assistive technology by the hint "Enter sends, Shift+Enter adds a line"; below 768 px Enter adds a line and only the button sends. Escape cancels an edit or a reply. No voice or video messages.

### Candidate layout: the coordinator's static mockup

A static mockup for the owner, not a specification, at `backend/tmp/mockup/ovc-updates.html` (untracked, read on 2026-12-01), screen "msg", annotated with four edits (wider work area, centred hint, dot instead of the Unread filter, brighter dark theme with coloured avatars). What it draws:

- Filters: three chips «Все» / «Ученики» / «Группы», then the search field; no Unread chip and no count anywhere in the list.
- Unread rows: bold name, and in the right column under the time a 10 px accent circle with a 3 px soft-accent halo; the only text alternative is a `title="Не прочитано"` attribute on the `span`. A read row has a regular-weight name, the time and no dot.
- Empty pane: a grid cell with `place-items: center` holding a 64 px rounded tile with a speech-bubble emoji, «Выберите чат» at 18 px in the text colour, and a muted second line «Слева — ученики и группы». Below 900 px the pane is hidden.
- Contrast of its dot: light accent `#4f6a1e` on white 6.15:1 and on `#f2eee5` 5.31:1; dark `#b8d36a` on `#1d2028` 9.74:1 (computed).
- It draws no conversation header or composer, so it says nothing about sections 2 and 3 below.

## Telegram, the primary reference

### Chat list rows

- **Elements:** the English interface strings of Telegram Desktop build a row's preview as a sender part plus the message (`lng_dialogs_text_with_from`), with a "you" sender part for one's own messages (`lng_from_you`) [21]; Telegram Desktop shows who is online straight from the chat list (1.7.9) [1].
- **Unread form:** a count badge per chat; the app badge can count unread chats instead of messages (Desktop 1.5) [1], and iOS 5.0 can count only unmuted chats with unread messages [2]. Groups with unread mentions get an "@" badge (1.1.20) [1]. Muted chats show a quieter badge: topics never opened get "a lighter, less distracting color" (4.4) [1], and a report on Telegram's tracker expects a grey badge for a muted chat [4] (TP, user report).
- **Mark as unread:** marking a chat unread is a chat-list context item (`lng_context_mark_unread`) [21], present since Desktop 1.3.9 [1], by a swipe on macOS and iOS [2], backed by an API method [3].
- **Pinned chats:** pinned chats stay at the top of the list; one pins by pressing and holding a chat and choosing Pin [22]; Desktop pins from the right-click menu (1.0.0) and reorders them by dragging (1.0.5) [1].
- **Filter:** Unread is a chat type a folder can include (prior study [2]); there is no fixed Unread chip.
- **Bold name for unread:** not confirmed from a Telegram source; Telegram's documented cue is the badge. The bold-name convention is documented by Slack [7] and Teams [10, 11].

### Empty conversation pane

- Telegram Desktop's string for the pane with no chat open is "Select a chat to start messaging" (`lng_willbe_history`) [21]. Its placement (centred in the pane) was not confirmed from a text source.

### Conversation header

- **Second line:** a person's status is online or a last-seen form, exact (today at a time, a date and time) or approximate (recently, within a week or a month, a long time ago) (`lng_status_*`) [21]; the FAQ ties exact times to the person's privacy setting [22]. A group's second line is its member count, with the online count appended when known (`lng_chat_status_members`, `lng_chat_status_members_online`) [21].
- **Opening the info:** the FAQ tells people to open a chat's info page; on Android one taps the name in the header, on iOS the photo at the top right [22]. The chat context menu names the destination as the profile for a person and the group info for a group (`lng_context_view_profile`, `lng_context_view_group`) [21].
- **Search and menu:** Desktop has search in a chat, redesigned in 5.1.4 [1], worded as searching messages in a chat (`lng_dlg_search_in`) [21]; actions such as starting a recording sit in the "..." menu (prior changelog entries [1]). The exact header icon order was not confirmed from a text source.

### Composer

- **Send and record:** the field has a write-a-message placeholder and the send control is named Send (`lng_message_ph`, `lng_send_button`) [21]. With an empty field the slot holds the record button: one taps and holds the microphone for a voice message and taps once to switch to a round video message, and a swipe up locks recording [22]; Desktop's tip says hold to record audio, click to switch to video (`lng_record_voice_tip`) [21]. Holding Send opens scheduling, send-when-online and silent sending [22]; Desktop added send-when-online to the Send button's context menu (4.8.1) [1]. That Send replaces the record button once the field has text is the owner's observation and matches these sources, but no text source states the swap.
- **Enter:** Desktop offers a setting to send with Enter, with Ctrl+Enter or, on macOS, with Cmd+Enter (`lng_settings_send_*`) [21]; Shift+Enter enters a new line (a Linux fix in 5.0.3) [1].
- **Attach and emoji:** Desktop has an attach menu (polls, music, bots, 2020s entries) and an emoji panel [1]; their positions (attach at the field's left edge, emoji inside the field at its right) are the owner's observation and were not confirmed from a text source.
- The App Store listing describes features, not the interface [23].

## How the others differ

### WhatsApp (Web, Desktop, mobile)

- Filter: All, Unread and Groups chips above the list (prior study [6]).
- Unread form: a count next to a chat; the number beside Archived counts chats with unread messages [5]. A chat can be marked unread from its menu [5]. The green colour of the count was not confirmed: help pages fetched for it rendered no body [6].
- Composer: a microphone next to the text box; on mobile one holds it to record and slides left to cancel, and on the web one clicks it, speaks and confirms with a check mark (search-result excerpts; the page body did not render) [25].
- Header and empty pane: not confirmed from a source.

### Slack (desktop)

- Unread form: bold name; a numbered badge only for mentions and direct messages [7]; muted channels lose the bold but still badge on a mention [8]; focus mode shows "a subtle dot" instead of badges, drops the bold, and shows the count on hover [9].
- Filter: no Unread chip; a separate Unreads view (prior study [12]).
- Composer: Enter sends; the paper-plane Send icon has a schedule arrow beside it; "Add a file" and "Add an emoji" sit below the field, not beside it [24]. No record button in the send slot.
- Empty pane: none; Slack always opens a conversation.

### Microsoft Teams (chat)

- Unread form: bold name [10, 11]; muted chats keep the bold and add nothing to the badge count [11]; mark as unread from More options [11]; a dot badge only in the mobile Catch up view [12].
- Filter: Unread, Chats, Channels and Meeting chats filter buttons [10].

### Google Chat (web)

- Unread form: a conversation marked unread gets a dot "next to it in your conversation list" [13]; Home has an Unread option, toggled by "u" [13, 14].
- Composer: Enter sends and Shift+Enter adds a line [14].
- Header: the space name or the header dropdown at the top leads to Manage members [26]; Ctrl+M opens the conversation menu with members, pinning, notifications, history and blocking [14].

### VK Messenger

- User folders for personal, work or study chats [15, 16] (TP); its help page on unread chats rendered garbled text [17], so everything else is unverified.

### Guidance

- WCAG 2.2 SC 1.4.1 Use of Color: colour must not be "the only visual means of conveying information" [18]; a dot is a shape, so its presence is not a colour-only cue, and the bold label is a second cue.
- WCAG 2.2 SC 1.4.11 Non-text Contrast: a graphical object needed to understand the content needs 3:1 against adjacent colours [19].
- NN/g on empty states: an empty container should say what the area is for and how to fill it [20] (TP, research).

## Comparison

### Rows and unread

| Question | Telegram | WhatsApp | Slack | Teams | Google Chat | Mockup | OVC today |
|---|---|---|---|---|---|---|---|
| Avatar, time at right, preview with sender | Yes; own-message prefix [21] | Unverified | Not compared | Not compared | Not compared | Yes | Yes |
| Unread form | Count badge; "@" for mentions [1] | Count [5] | Bold; badge for mentions and DMs [7] | Bold [10, 11] | Dot when marked unread [13] | Bold plus dot | Bold plus count pill |
| Quiet variant | Lighter or grey for muted [1, 4] | Unverified | Focus mode dot [9] | Muted: bold, no count [11] | Not described | None | None |
| Unread filter | Folder type (prior [2]) | Chip (prior [6]) | Unreads view (prior [12]) | Filter button [10] | Home toggle [13] | None | Chip with count |
| Pinned chats | At the top, pin from menu [1, 22] | Unverified | Not compared | Not compared | Not compared | None | None |
| Mark as unread | Yes [1, 21] | Yes [5] | Yes (prior [12]) | Yes [11] | Yes [13] | No | No |
| Text alternative of the mark | Not documented | Not documented | Not documented | Not documented | Not documented | `title` only | None for the count |

### Empty pane, header and composer

| Question | Telegram | Others | OVC today |
|---|---|---|---|
| Empty pane | "Select a chat to start messaging" [21]; placement unverified | Slack none; others not covered | "Choose a chat", top left |
| Header second line, person | Online or last seen, exact or approximate [21, 22] | Not compared | "Online" only, no last seen |
| Header second line, group | Member count, plus online count [21] | Not compared | Tutor: member list with online; student: nothing |
| Header opens info | Tap name (Android) or photo (iOS) [22]; profile or group info [21] | Google Chat: space name or dropdown to members [26] | Separate underlined "Student card" / "Group" link |
| Header menu | "..." menu [1] | Google Chat: Ctrl+M menu [14] | None |
| Search in header | Search messages in a chat [1, 21] | Not compared | Icon button with `aria-expanded` |
| Empty-field slot | Record button; tap switches voice and video [21, 22] | WhatsApp: microphone [25]; Slack: Send icon, no record [24] | Send, always present |
| Enter | Choice of Enter, Ctrl+Enter or Cmd+Enter; Shift+Enter new line [1, 21] | Slack: Enter sends [24]; Google Chat: Enter sends, Shift+Enter new line [14] | Enter sends from 768 px, Shift+Enter new line |
| Attach and emoji place | Owner's observation: attach left edge, emoji inside the field at right | Slack: both below the field [24] | Attach, emoji, field, Send in a row |

## Options for OVC

### 1. List rows and the unread marker

- **Option 1A, dot only at the end of line 2 (recommended).** Replace the count pill with an accent dot in the same slot, so it still alternates with the read ticks; keep the bold label; add a visually hidden "Unread" / «Не прочитано» inside the row link. Matches the owner's request and the mockup, Google Chat's dot [13] and Slack's focus-mode dot [9]; the total stays visible as the sidebar's Messages count from `GET /channels/unread`. It differs from Telegram's count badge [1] by the owner's explicit request, while keeping Telegram's place for the marker (end of the row, under the time) and the rest of the row.
- **Option 1B, Telegram's count badge** (today's pill). The closest to Telegram, but it does not meet the "dot" wording of the feedback; if kept, the pill needs the visually hidden "{count} unread" it lacks today.
- **Option 1C, dot left of the avatar.** Costs width in a 280–480 px list and reads like a presence mark; not recommended.
- **Already matching Telegram:** avatar, time at the right, preview with "You" or the sender, read ticks on one's own last direct message.
- **Telegram conventions not adopted now:** pinned chats [22] and Mark as unread [21] each need a new API contract and a stored per-member state; they belong in a proposal if the owner wants them. A muted variant needs mute, which OVC lacks.
- **Accessibility:** the dot is at least 8 px, in `--color-accent` on the row background (5.10:1 or better in both themes, above 1.4.11's 3:1 [19]) without relying on a halo; the bold label stays as a second cue under 1.4.1 [18]; the text alternative is real text inside the link, because a `title` on a `span`, as in the mockup, is not reliably exposed to screen readers or touch users.

### 2. Empty pane

Centre the sentence in the right pane both ways as the mockup does, keeping it a non-focusable paragraph so focus rules do not change. Telegram's wording "Select a chat to start messaging" [21] suggests "Choose a chat to start messaging" / «Выберите чат, чтобы начать переписку», or today's shorter "Choose a chat"; a muted second line naming where chats are follows NN/g [20] but should avoid "left", which flips in a right-to-left language. A decorative tile is `aria-hidden` and uses an in-repo glyph, not an emoji whose look varies by platform or Telegram's illustration.

### 3. Conversation header

- **Option 3A, Telegram's layout with a link (recommended).** A row of avatar (initials, decorative), the label and a second line, then on the right the search icon button and a "Chat actions" menu button ("⋮"). The `h2` stays the focus target on opening; inside it the label is a link to the card (`/students/{id}` for a tutor's direct chat, `/groups/{id}` for a group), with the avatar inside the link and a visually hidden suffix, so its accessible name reads "Anna, student card" / «Анна, карточка ученика» or "Grammar club, group". It is a link, not a button, because it navigates to an existing page, which Back undoes, and it opens in a new tab; a button would be right only if it opened an in-place info panel, which OVC does not have. The separate underlined «Карточка ученика» link goes, which also meets item 6. Where the caller has no card or group page to open (to be confirmed for a student's chats), the label stays plain text.
- **Option 3B, header as a button opening an info panel**, as Telegram Desktop opens a side column. Closest to Telegram, but it needs a new panel with its own focus contract (focus into the panel, Escape returns to the header button) and duplicates the card page; not now.
- **Second line:** a direct chat shows "Online" or nothing, as today; Telegram's last-seen time [21, 22] is not adopted, because it would publish activity times that OVC does not collect or show today (a new presence disclosure under the [threat model](../../docs/threat-model.md) that needs its own decision). A group shows "{count} members" for the tutor, with "{online} online" when known, and moves today's full member list into the group card or a menu item; for a student, a group count would disclose roster size, which R3a forbids for students, so the student's group second line stays empty unless the owner decides otherwise.
- **Menu content:** "Chat actions" holds the card or group destination as a menu item as well as the header link (for discoverability), and later items; with only one item a menu is heavier than a link, so the menu can wait until it has two items.
- **Search:** keep the icon button "Search in this chat" with `aria-expanded` and its focus return; Telegram has the same place [1].
- **Focus:** opening a conversation still moves focus to the `h2` (pages.md Focus); the link inside it is the next Tab stop; returning from the card by Back follows the route-change rules of [navigation.md](../design/web/navigation.md) (a route change remounts the page); the plan states and tests where focus lands. The menu follows the existing menu rules: focus moves to its first item, Escape returns focus to "Chat actions".

### 4. Composer

- **Layout (recommended):** attach at the field's left edge, emoji inside the field's box at its right edge, Send at the far right, as the owner observed in Telegram. OVC today has attach, emoji, field, Send; moving the emoji button into the field's frame is a visual change only and keeps its accessible name and tab order (attach, field, emoji, Send) or (attach, emoji, field, Send); the plan picks one and tests it.
- **The slot when the field is empty.** OVC has no voice or video messages, so Telegram's record button has nothing to do; the choices are:
  - **Option 4A, Send always present (recommended).** Send stays rendered in the same place, visually quieter while there is nothing to send and full accent once there is text or a ready attachment; pressing it with nothing to send keeps today's empty-body message. It stays a reachable Tab stop with the stable name "Send", Enter keeps working from 768 px, a screen reader always finds it, and nothing disappears under focus. Marking it `aria-disabled` with a reason while empty is an equivalent variant; plain `disabled` is not, because it removes the button from the tab order and from discovery.
  - **Option 4B, Send appears only with text.** The literal Telegram look without the record button. After a send the field empties and the button vanishes, so focus on it is lost, which the AGENTS.md focus rule forbids unless focus is moved to the field first; a screen-reader or switch user does not find Send until typing; an attachment-only message needs Send to appear when files are ready; the field's width jumps as the button comes and goes. Not recommended. The owner chose this option on 2026-12-01 for row R15 of the interface rework plan, whose task plan governs.
  - **Option 4C, an empty slot reserved for a future record button.** Only if voice messages are planned; they would be a new feature with storage, upload and privacy consequences of their own.
- **Enter:** keep Enter sends and Shift+Enter adds a line from 768 px, with the existing hint in `aria-describedby`; Telegram's Ctrl+Enter or Cmd+Enter choice [21] is not adopted now (a new preference); below 768 px Enter keeps adding a line, as on touch keyboards.

### Consequences of removing the Unread filter

- Frontend: `ChannelFilter` loses `unread`; the filter row keeps All / Students (Tutors) / Groups, which fits 280 px without scrolling; `filterUnread`, `filterUnreadCount` and `emptyUnread` leave both text files; R3a item 8 and its tests go; `channelFilter` already maps an old `?filter=unread` bookmark to All. Pane-switch focus (pages.md) that returns lost list focus to the pressed filter is unaffected.
- Home: the Needs attention unread aggregate must link to `/messages` instead of `/messages?filter=unread`, with `pages.md` and `needsAttention.test.tsx` updated; otherwise it silently lands on All.
- API, keep it unused: `filter=unread` stays in `api.md`, the `unread_only` query argument and its integration subtest; no backend change, but a documented surface with no client.
- API, remove it: drop `unread` from the enum in `api.md` and the server's parser, the `unread_only` argument of `ListChannelsOfMember`, the `unread` subtest of `TestChannelListFilterReturnsExactlyItsSetAcrossPages` and its fake-client branch; a request with `filter=unread` then gets the existing unknown-value refusal. `unread_channels` on the channel page loses its last list consumer either way; the sidebar keeps `GET /channels/unread`.

## What OVC adopts

- Telegram's row anatomy: avatar, label, time at the right, preview with "You" or the sender, a marker at the end of the row [1, 21] → already R3a; the marker becomes a dot (option 1A) by the owner's request, with bold kept as in Slack [7] and Teams [10, 11].
- No Unread chip → Slack (prior [12]) and Google Chat [13] keep unread out of the filter row → the owner's feedback.
- A centred empty-pane sentence in Telegram's wording style [21], following NN/g [20] → the owner's feedback.
- Telegram's header: avatar, label, status line, the header opening the chat's info, search and a "⋮" menu [1, 21, 22] → option 3A, with a link to the existing card page instead of an info panel.
- Telegram's composer layout: attach left, emoji at the field's right, Send at the far right [21, 22] → option 4A, with Send always present; the owner chose option 4B for R15.

## Where OVC differs and why

- A dot instead of Telegram's count badge: the owner asked for a dot.
- No record button in the send slot: OVC has no voice or video messages; Send stays present for keyboard and screen-reader users and to keep focus (AGENTS.md "Focus is never lost").
- No last-seen time and no group roster for students: presence stays "Online" only, and students learn nothing about other members (ADR-0005 relationship scope, R3a acceptance).
- No pinned chats, no Mark as unread, no mute: each would need a new contract.
- A link to the card page instead of an info panel: the card page already exists and is the single place for a student's details.
- A text alternative is specified for every marker, where none of the products documents one (WCAG 1.4.1 [18]).
- No Telegram branding, icons, illustrations or colours: OVC keeps its own tokens and in-repo icons.

## Open points for the task plan

- Row marker 1A, 1B or 1C; the dot's size and its alignment with the ticks.
- API: keep `filter=unread` unused or remove it.
- Empty-pane wording, and whether a second line is shown (role-dependent, without a direction word).
- Header: whether the "Chat actions" menu ships now or waits for a second item; the accessible-name suffix wording in both languages; a tutor's group second line ("{count} members") versus today's member list, and where that list moves.
- Composer: tab order of emoji relative to the field; the visual of an empty-draft Send (quiet versus `aria-disabled` with a reason).

## Unverified

- Telegram: bold names for unread chats; the look of a chat marked unread; the muted grey badge on Desktop and Web; the centred placement of the empty-pane text; the header icon order; the swap of the record button for Send when the field has text; the positions of attach and emoji (owner's observations).
- WhatsApp Web: the green count, the empty pane, the header, the send/microphone swap.
- Teams and Google Chat: the empty conversation pane; Google Chat's unread form for ordinary conversations.
- VK Messenger: everything beyond user folders.

## Sources

1. Telegram Desktop — changelog.txt in the official repository — <https://raw.githubusercontent.com/telegramdesktop/tdesktop/dev/changelog.txt> — FP — checked 2026-12-01 — release notes, not current UI descriptions.
2. Telegram — Introducing Telegram 5.0 for iOS (blog) — <https://telegram.org/blog/telegram-5-ios> — FP — checked 2026-12-01.
3. Telegram — messages.markDialogUnread (API documentation) — <https://core.telegram.org/method/messages.markDialogUnread> — FP — checked 2026-12-01.
4. Telegram — "The unread badge icon is blue for globally muted chats in the search section" (bug tracker) — <https://bugs.telegram.org/c/10014> — TP (user report on the first-party tracker) — checked 2026-12-01 — iOS, fixed in 9.5.3.
5. WhatsApp — search-result excerpts of Help Center pages on archiving chats, notifications and marking chats unread — <https://faq.whatsapp.com/1426887324388733/?cms_platform=web> — FP — checked 2026-12-01 — excerpts only.
6. WhatsApp — How to mark a message as read or unread (Help Center) — <https://faq.whatsapp.com/4387000164859366/?locale=en_US&cms_platform=web> — FP — checked 2026-12-01 — body did not render; confirms nothing.
7. Slack — Guide to Slack notifications — <https://slack.com/help/articles/360025446073-Guide-to-Slack-notifications> — FP — checked 2026-12-01 — badge colour in the sidebar not stated.
8. Slack — Mute channels and direct messages — <https://slack.com/help/articles/204411433-Mute-channels-and-direct-messages> — FP — checked 2026-12-01 — search-result excerpt.
9. Slack — Use focus mode in Slack — <https://slack.com/intl/en-gb/help/articles/51416500176147-Use-focus-mode-in-Slack> — FP — checked 2026-12-01.
10. Microsoft — Explore the new chat and channels experience in Microsoft Teams — <https://support.microsoft.com/en-us/office/the-new-chat-and-channels-experience-in-microsoft-teams-c6f38016-d59c-4226-b0f3-caef4e60f91e> — FP — checked 2026-12-01.
11. Microsoft — Hide, unhide, mute, add a chat to Favorites, or mark a chat as unread in Microsoft Teams — <https://support.microsoft.com/en-us/office/hide-unhide-mute-add-a-chat-to-favorites-or-mark-a-chat-as-unread-in-microsoft-teams-9aee02ef-713d-495b-8a73-9762d8e4b066> — FP — checked 2026-12-01.
12. Microsoft — Catch up on all your conversations in one place — <https://support.microsoft.com/en-us/teams/chat/catch-up-on-conversations> — FP — checked 2026-12-01 — mobile feature.
13. Google — Mark a conversation or thread as read or unread (Google Chat Help, Computer) — <https://support.google.com/chat/answer/9965883?hl=en&co=GENIE.Platform%3DDesktop> — FP — checked 2026-12-01.
14. Google — Use Google Chat with a screen reader — <https://support.google.com/chat/answer/7652236> — FP — checked 2026-12-01 — the conversation header is not described.
15. VK — "«VK Мессенджер» получил крупное обновление" (Habr) — <https://habr.com/ru/amp/publications/698376> — TP — checked 2026-12-01 — folders only.
16. VK — "VK Мессенджер получил папки" (Lifehacker) — <https://lifehacker.ru/vk-messendzher-poluchil-papki/> — TP — checked 2026-12-01 — default folders not listed.
17. VK — VK Messenger help article on unread chats — <https://vk.ru/faq20309> — FP — checked 2026-12-01 — text garbled when fetched; confirms nothing.
18. W3C — Understanding SC 1.4.1 Use of Color (WCAG 2.2) — <https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html> — FP (standard) — checked 2026-12-01.
19. W3C — Understanding SC 1.4.11 Non-text Contrast (WCAG 2.2) — <https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html> — FP (standard) — checked 2026-12-01.
20. NN/g — Designing Empty States in Complex Applications: 3 Guidelines — <https://www.nngroup.com/articles/empty-state-interface-design/> — TP (research) — checked 2026-12-01.
21. Telegram Desktop — English interface strings, `Telegram/Resources/langs/lang.strings` in the official repository — <https://raw.githubusercontent.com/telegramdesktop/tdesktop/dev/Telegram/Resources/langs/lang.strings> — FP — checked 2026-12-01 — strings show what exists and its wording, not where it is placed.
22. Telegram — Telegram FAQ — <https://telegram.org/faq> — FP — checked 2026-12-01 — first 100 000 characters read; Enter and unread badges not covered.
23. Telegram — Telegram Messenger on the App Store — <https://apps.apple.com/us/app/telegram-messenger/id686449807> — FP — checked 2026-12-01 — feature description only, no interface details.
24. Slack — Send and read messages — <https://slack.com/help/articles/201457107-Send-and-read-messages> — FP — checked 2026-12-01 — Shift+Enter and the header not covered.
25. WhatsApp — How to send voice messages (Help Center) — <https://faq.whatsapp.com/779704622749936/?locale=en_US> — FP — checked 2026-12-01 — body did not render; search-result excerpts only.
26. Google — Add or remove someone in a space (Google Chat Help, Computer) — <https://support.google.com/chat/answer/7653881?hl=en&co=GENIE.Platform%3DDesktop> — FP — checked 2026-12-01.
