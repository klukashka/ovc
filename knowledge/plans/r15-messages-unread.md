# Task plan: R15, Telegram-like Messages: header, composer, list rows, unread dot and empty pane (`feat/redesign-messages-unread`)

Status: approved by the owner on 2026-12-01 with every recommended answer; committed in its own change. Row R15 of the interface rework plan's redesign rows ([ui-rework.md](ui-rework.md#7-changes-in-order), draft revision 23), added from the owner's review of a local demo on 2026-11-30 and widened by the owner's decision of 2026-12-01 that Telegram's conventions are the standard for Messages, so that people are not confused. Adopted are Telegram's conventions and layout, never its branding, icons or exact visuals. The row's description in `ui-rework.md` changes to this plan's title in the same change. Planned against `main` at `903593e3`; the branch is cut from `main` when code starts. Statements this change adds to `docs/` stay pending owner review.

**Reference study:** [ui-reference-messages-unread-2026-12-01.md](../research/ui-reference-messages-unread-2026-12-01.md), row RS-messages-unread, which merges before this change as the AGENTS.md UI work rule requires. It covers the unread mark and the empty pane (Telegram, WhatsApp, Slack, Microsoft Teams, Google Chat, VK Messenger) and, with Telegram as the primary reference, the composer, the conversation header and the list rows. Checked against that section, the plan differs from the study's recommendations in three places, each left to the owner: the study keeps Send always present, quieter while empty, where the owner's decision hides it (Q10); the study lets the «Действия чата» menu wait for a second item (Q11); and the study makes the name inside the `h2` the link, where this plan keeps the `h2` outside a stretched link so that the heading focused when a chat opens stays a heading (decision 6). The study confirms from Telegram's own interface strings the empty-pane wording style, the header's second line and the Enter and Shift+Enter rules; it lists as unverified that Send replaces another button once the field has text and where attach and emoji sit, which this plan takes from the owner's decision of 2026-12-01. The coordinator's static mockup (`backend/tmp/mockup/ovc-updates.html`, untracked, screen "msg") is an illustration, not a specification.

**Recheck at `1b2a8926`** (the `main` this change starts from). The facts below hold, with these moves:

- `ChannelList.tsx` line 2 with the sender prefix is at `:278-291` (`texts.you` at `:281-283`);
- `Conversation.tsx` focuses the composer at `:788`;
- the composer hint is at `texts.ru.ts:131`;
- `ChannelDetail` is at `schemas/chat.go:62-68`;
- `pages.md`'s Messages section starts at `:454`, with filters, rows and list at `:458-460`;
- `states.md`'s filter rows are at `:478-481`;
- the "Send stays a text button" entry is at `ui-rework.md:319`.

The phone bottom bar is already hidden while a conversation is open (`SignedInFrame.tsx:216-217`), so the owner's bottom-bar decision needs only its test. The entry budget of `check:bundle` is 185 KB since 2026-12-01.

**As built, differences from the decisions below:**

- **Send visibility** leaves out "a send is busy". The draft stays until a send succeeds, so keeping "busy" would hold Send on screen through the reload and break decision 9.
- **The member count** uses four plural keys (`memberCountOne`, `memberCountFew`, `memberCountMany`, `memberCountOther`) instead of one `memberCount`.
- **«Участники»** in the header menu shows while the group's presence lists members.
- **The header-menu Playwright test** is two tests, one Act each.
- **Rewritten tests.** Each keeps its subject:
  - `desktop-layout.spec.ts` checks the composer inside the window and Chat actions at 44 px;
  - after widening, focus is expected on Chat actions, which survives the layout change.

## Problem

- With no chat open in two panes, «Выберите чат» sits at the top left of the right pane (`MessagesPage.tsx:300-303`).
- The list carries a fourth filter, «Непрочитанные», with a count pill (`ChannelFilters.tsx:57-74`), and each unread row repeats a count pill without a text alternative (`ChannelList.tsx:293-296`). The owner asked for a dot instead.
- The conversation header is a heading, presence or member list, and an underlined «Карточка ученика» or «Группа» link beside the search button (`Conversation.tsx:1014-1027`, `:1147-1186`), unlike the messengers people know.
- The Send button is always shown, aria-disabled when it cannot act (`Conversation.tsx:1080-1093`), and the composer row orders attach, emoji, field, Send (`UploadComposer.tsx:89-121`), unlike Telegram's attach at the field's left, emoji inside its right and Send at the far right, shown only once there is something to send.

## Desired outcome

- **Empty pane:** «Выберите чат» centred in two panes, with a muted hint (Q3), not focusable.
- **List:** filters All, Students (Tutors for a student), Groups; an unread row keeps its bold label and shows an accent dot, with the visually hidden word «Не прочитано»; rows follow Telegram where it fits (Q5, Q6). Today's unread aggregate links to `/messages`; an old `?filter=unread` address opens All.
- **Header:** avatar, name, and a second line (presence for a direct chat, the member count for a tutor's group chat, Q7 for a student's); for a tutor the header area opens the student card or the group page, and a header menu holds the same destination and, for a group, the members.
- **Composer:** one field shell with attach at its left edge and Emoji inside at its right; Send at the far right, present only while there is text or an attachment, or while editing (Save). Enter sends and Shift+Enter makes a new line on computers, as today; on the phone frame Enter makes a new line and Send sends, as today.
- Accessibility: Send reachable by keyboard, focus never left on a removed element, named header controls.

## Scope in and out

**In:** the above; removal of the Unread filter from the interface and, under Q2 = A, from the API; `pages.md`, `states.md`, `api.md` (Q2 = A); tests; the rendered-screen review.

**Out:** Telegram's branding, icons, colours, voice messages and call buttons; "Mark as unread", mute, pinned chats, drafts in the list, last-seen times (OVC stores none); a member count for students unless Q7 = B; `unread_count` and `unread_channels` in `GET /channels` (unchanged); the sidebar count; list width and palette (R14, R17); the phone frame's own design (PHONE stage), beyond keeping it working with the same components.

## Facts checked at `903593e3`

### List and empty pane

- `filters.ts:1-10` the four-value `ChannelFilter`, the parser mapping unknown values to `all`, and `channelFilterSearch`. `ChannelFilters.tsx:19-25`, `:57`, `:62`, `:70-74` labels, values, `filterUnreadCount` and the pill.
- `ChannelList.tsx:39-42` `knownUnread`, which feeds only the filter pill; `:214-222` empty sentences (`emptyUnread` `:216-217`); `:229` row links; `:242` bold label while unread; `:280-289` line 2 with the sender prefix (`texts.you` or `sender_label`, `:282-283`) for every row kind; `:293-296` the pill; `:297-306` the read ticks with hidden "Sent"/"Read", shown only without a pill; `:256` the time at the end of line 1.
- `MessagesPage.tsx:268-270` the two-pane grid with a fixed height from 768 px; `:300-303` the placeholder, none in one pane.
- `features/home/NeedsAttention.tsx:15`, `:121` link to `/messages?filter=unread`. `lib/api/fakeChat.ts:717`, `:724` accept and apply `unread`. `lib/api/schema.ts:4418` generated enum. Messages and Today are lazy (`router.tsx:20-21`).
- Accent `#56632f` light, `#a7b47a` dark (`styles.css:86`, `:168`), at least 5.10:1 on every row background (study).

### Header

- `Conversation.tsx:1014-1018` the `h2` (`tabIndex={-1}`), the focus target on opening a chat; `:1019-1027` `PresenceSummary`; `:1150-1155` heading and summary, with Back on narrow layouts; `:1157-1186` the tutor name for a student's group chat, "Email not confirmed", the «Карточка ученика» link to `/students/{relationship_id}` (`:1165-1169`), the «Группа» link to `/groups/{group_id}` (`:1170-1174`), and the search button (`:1175-1186`).
- `PresenceSummary.tsx:22-41` a tutor's group chat lists members with "online" (a `details` disclosure on the phone); `:43-45` a direct chat shows "online" when the peer is online; a student's group chat shows nothing.
- `ChannelDetail` (`schemas/chat.go:62-69`) carries `relationship_id`, `group_id` and `members` for the tutor only; `members` is tutor-only and absent for students (`api.md:191`). No member count reaches a student.
- Texts: `card` «Карточка ученика» / "Student card", `group` «Группа» / "Group", `members` «Участники» (`texts.ru.ts:107-108`, `:125`).

### Composer

- `Conversation.tsx:79-89` `sendsOnEnter`: Enter without Shift, Alt, Ctrl, Meta or composition sends, never on the phone frame; `:131` hint «Enter — отправить, Shift+Enter — новая строка».
- `:1080-1093` Send is an `ActionButton`, round 44 px icon (40 px on fine pointers from 1024 px) named "Send", aria-disabled with a reason when unavailable or in conflict; while editing it is the text button Save, followed by Cancel.
- `:738-790` `submit`: an empty body without attachments sets `emptyBody`; on success it clears the draft, then `await reload()`, then focuses the composer (`:787`), so Send is removed while focused before focus moves.
- `UploadComposer.tsx:89-121` the row: attach (`ActionButton`, hidden while editing or unconfirmed), then `emoji`, then `field` (textarea, Send, Cancel); `focusFallback={composer}` for removed upload items.
- `ui-rework.md:316` records the owner's 2026-11-24 decision with M1 that Send stays a text button; R3b replaced it with the round icon button by the owner's decisions of 2026-11-27 (`pages.md`, Messages, composer item).

### Tests that change

- Unread filter and Today's link: Vitest `MessagesPage.test.tsx:2647`, `:2662`, `:2675`; `needsAttention.test.tsx:277-283`. Playwright `messages.spec.ts:1608`, `:1625`, `:1640`, `:1661-1696` (worker seed `seedFilterActors(deployment, 31)`, `:1594-1600`: 31 unread group chats and a read direct chat for the tutor); `accessibility.spec.ts:376` (texts at `:401`), `:486`; `today.spec.ts:265`, `:985`.
- «Карточка ученика» / «Группа» header links: `messages.spec.ts:506-509`; `desktop-layout.spec.ts:1411-1413` ("direct: Student card is 44 px high"), `:1421-1423` (the Group link).
- Send on an empty or unavailable composer, to recheck one by one (each either types a draft in Arrange or asserts absence): `ending.spec.ts:262`, `:416`; `desktop-layout.spec.ts:1722`; `MessagesPage.test.tsx:769`, `:788`, `:795`, `:1192`, `:1332`, `:1423`, `:1529`, `:2135`; `OfflineBanner.test.tsx:120`, `:153-157`. Uses after typing stay valid: `messages.spec.ts:1044`, `message-attachments.spec.ts:78`, `e2e/messages.ts:99`, `MessagesPage.test.tsx:1155`, `:1158`, `:1735`, `:1787`, `:1793`, `:2280`, `:2343`.
- Backend: `chat_channel_filters_test.go:92`, `:151` (the `unread` cases), `:117` (unknown filter).

### Documents

- `pages.md:449-451` (filters, rows, list), `:111` (Today's link), and the Messages conversation items for the header, the composer and focus; `states.md:467-470`; `api.md:188`; `docs/threat-model.md:54` T-6: "Chat filters resolve only the caller's active memberships, and only the closed filter value enters the page address".

## Decisions

1. **Row mark (Q1 = A).** While `unread_count > 0` the end of line 2 shows an `aria-hidden` 10 px accent circle (`data-unread=""`, no halo) instead of the pill; the label stays bold; a `sr-only` «Не прочитано» follows the label, so the row reads "Anna, Unread, 22:41, …".
2. **Filters.** `ChannelFilter` becomes `'all' | 'direct' | 'group'`; the pill, `knownUnread` and `emptyUnread` go. An old `?filter=unread` is an unknown value: All, nothing sent, address kept (Q4 = A).
3. **API (Q2 = A).** `unread` leaves the enum (`chat_routes.go:22`), `domain/chat.go:93`, `repositories/channels.go:235-237`, `queries/channels.sql:203` and sqlc output, and the fake client; a stale request gets `422 validation_failed`.
4. **Empty pane (Q3 = A).** `[data-messages-part="placeholder"]` fills its grid cell, centred, with `texts.choose` and the role's hint, both plain paragraphs.
5. **List rows, Telegram where it fits (Q5 = A, Q6 = A).** Read ticks move to line 1 before the time; the dot alone takes the end of line 2. In a direct chat the preview drops the "You:" / sender prefix (the ticks mark one's own message); group rows keep the sender prefix and a student's tutor label.
6. **Header.** One row: Back (narrow layouts), a 40 px `Avatar` (`aria-hidden`), then a block with the `h2` (unchanged focus target) and a second line: for a direct chat "online" when the peer is online, else "Email not confirmed" for a provisional link, else nothing; for a tutor's group chat «{n} участников» from `members` with ", {m} в сети" when any is online (plural forms from `Intl.PluralRules`); for a student's group chat the tutor's name (Q7 = A). The second line, the stretched link and the menu are chosen by the viewer's role from the session, never by whether `members`, `relationship_id` or `group_id` happen to be present. For a tutor, a stretched link over the avatar and text block, no underline, keeps its accessible name «Карточка ученика» or «Группа» and its target from the channel detail; the `h2` stays outside the link, so heading focus is unchanged. At the end: the search button, then for a tutor a menu button «Действия чата» / "Chat actions" whose items are the card or group link and, in a group chat, «Участники», which opens the existing member list with presence in a disclosure under the header. A student gets no stretched link and no menu.
7. **Header menu.** Built on the message menu's behaviour (`MessageMenu.tsx`): opening focuses the first item; Escape and choosing «Участники» close onto the menu button (the disclosure then follows it in reading order); an outside pointer closes without moving focus; a link item navigates, and route focus applies.
8. **Composer.** A field shell (the border moves from the textarea to the shell, with a `:focus-within` ring) holds attach at its left edge, the auto-growing textarea, and Emoji inside at its right; DOM and tab order: attach, field, Emoji, Send. Send renders only while `draft.trim() !== ''`, an upload item exists, a send is busy, or a conflict needs choosing; while editing Save and Cancel always render. When shown but unable to act (offline, read-only with a kept draft, waiting uploads) it stays aria-disabled with its reason, as today. Enter on an empty field keeps today's `emptyBody` notice (Q8 = A).
9. **Focus when Send leaves.** A layout effect in the conversation moves focus from Send to the composer in the commit that removes Send (a successful send clearing the draft), before `reload()`; the existing composer focus after reload then finds it there. Send appearing never moves focus. A removed upload item keeps `focusFallback`.

## Texts, Russian binding, English translation

| Key | Русский | English |
|---|---|---|
| `unreadMark` (hidden) | Не прочитано | Unread |
| `chooseHintTutor` | Откройте переписку с учеником или группой | Open a conversation with a student or a group |
| `chooseHintStudent` | Откройте переписку с репетитором или группой | Open a conversation with a tutor or a group |
| `chatActions` | Действия чата | Chat actions |
| `memberCount` (plural) | {n} участник · {n} участника · {n} участников | {n} member · {n} members |
| `onlineCount` | {m} в сети | {m} online |
| `filterUnread`, `filterUnreadCount`, `emptyUnread` | removed | removed |

`choose`, `card`, `group`, `members`, `send`, `composerHint` are kept. All load with the Messages chunk.

## Owner decisions

After the static preview of 2026-12-01 the owner approved R15 with two changes: the open chat's row is highlighted in the list, as in Telegram, with `aria-current="page"` on its link and the `accent-soft` fill of R17, and the empty pane's hint names no direction (the texts above). He accepted the preview's other choices: chat search stays in the header, Send is an up-arrow icon, an open conversation on a phone hides the bottom bar, and the group menu item reads «Карточка группы» (`groupCard`, English "Group card") instead of «Группа». Each needs a test: the selected row carries `aria-current="page"` and only it does; the bottom bar is absent while a conversation is open at 360 px; the menu item's accessible name.

**The open row's fill.** `accent-soft` does not exist on `main` at `1b2a8926`, because R17, which defines it, has not merged. By the coordinator's decision of 2026-12-03, R15 adds `--color-accent-soft` to `styles.css` and `tokens.md` with R17's planned values, light `#E2EBCA` and dark `#39421B`; R17 owns the final values and reconciles them when it merges. Contrast on `accent-soft` against today's palette (WCAG):

| Foreground | Light `#E2EBCA` | Dark `#39421B` |
|---|---|---|
| `text` | 12.84 | 8.82 |
| `text-muted` | 4.74 | 4.36, fails 4.5 |
| `accent-text` | 6.30 | 5.99 |
| `accent` (dot, focus ring) | 5.27 | 4.80 |
| `icon` (read ticks, 3:1) | 4.20 | 3.59 |

So on the selected row only, the preview line and the time use `text` in both themes, and every text on `accent-soft` passes. R17 rechecks `text-muted` on `accent-soft` with its lifted palette before it restores `text-muted` on the selected row.

Decided by the owner on 2026-12-01 by a multiple-choice question: every question below answered with its recommended option (Q1 to Q11 A; Q10 A keeps Send hidden while there is nothing to send).

**Q1. The unread mark on a row.** A (recommended): a dot only, bold name kept, hidden word "Unread". B: a dot with the count beside it. C: a dot left of the avatar.

**Q2. The API's `filter=unread`.** A (recommended): remove it from the API, the query and the fake client. B: keep it documented and unused.

**Q3. The empty pane.** A (recommended): «Выберите чат» centred with the role's muted hint. B: centred, no hint. C: as A, plus a 64 px tile with an in-repo icon hidden from assistive technology.

**Q4. An old `/messages?filter=unread` address.** A (recommended): open All, keep the address. B: replace it with `/messages`.

**Q5. Read ticks in a row.** A (recommended, Telegram): before the time on line 1, so ticks and the dot never share a slot. B: at the end of line 2, alternating with the dot (the study's option 1).

**Q6. The sender prefix in direct rows.** A (recommended, Telegram): none; group rows keep it. B: keep "You:" and the name in every row, as R3a decided.

**Q7. A student's group header second line.** A (recommended): the tutor's name, no count, since students receive no roster information (T-6). B: a member count, adding a count to the student's channel detail and amending T-6.

**Q8. Enter on an empty field.** A (recommended): keep today's "Enter a message" notice. B: do nothing, as Telegram does.

**Q9. Where the members list goes.** The R3a and M1 rules show a tutor's group members inline in the header. A (recommended): the second line shows the count, and the list opens from «Участники» in the header menu. B: keep the inline list under the header.

**Q10. Send while there is nothing to send.** The owner decided on 2026-12-01 that Send appears only once there is something to send, as in Telegram. The reference study, whose Telegram section confirms the Enter rules but not the hidden Send from any text source, notes the costs: a screen-reader user does not find a Send button before typing, the row's layout shifts as Send appears, and focus must move to the field in the same commit as each send. A (recommended, the owner's decision): Send hidden while the field is empty and nothing is attached, the field keeping its width, Enter sending as today, focus moved to the field in the commit that clears the draft, and the field's accessible description naming Enter as the way to send. B: Send always present and quiet, with `aria-disabled` and a reason while there is nothing to send.

**Q11. The header menu now.** The study suggests the «Действия чата» menu waits until it holds a second item, because the header name already links to the card. A (recommended): ship the menu now for the tutor, holding the card or group link and «Участники» for a group, so Q9's members list has its place. B: no menu yet; the header name is the only link, and the members list stays inline.

The owner's decision of 2026-12-01 that Send appears only with text amends the always-present round Send of R3b in `pages.md`; the 2026-11-24 text-button decision (`ui-rework.md:316`) was already replaced by R3b, so it needs no question.

## Contracts, documents and threat model

- `pages.md#messages`: filters, rows (dot, ticks on line 1, prefixes), list; the empty pane; the header (layout, second line, stretched link, menu, member disclosure); the composer (shell order, Send visibility, unchanged Enter rules); focus (Send removal, header menu); `:111` Today's link.
- `states.md`: Unread filter rows removed; rows for the unread mark, the hint, the member and online counts, «Действия чата».
- `api.md:188` (Q2 = A); the OpenAPI document and generated client (`api:check`). Q7 = B would add a field and is not planned.
- `docs/threat-model.md`: no wording change under the recommended answers. T-5 examined: the header link and menu use only `relationship_id` and `group_id` the tutor's channel detail already returns within scope; no new route, field or identifier. T-6 examined: the student's header gains no member, count or presence information (Q7 = A); its clause stays true for three filters. T-14 examined: the label renders as text in `dir="auto"`, the avatar initial as R3a decided. T-18 examined: no new address value; an old one is ignored. T-20 examined: one predicate fewer, no new request. Q7 = B would amend T-6.

## Files and order of work

1. Backend (Q2 = A): `queries/channels.sql` and sqlc output, `repositories/channels.go`, `domain/chat.go`, `api/chat_routes.go`, `api/chat_channel_filters_test.go`; OpenAPI; `pnpm api:generate`.
2. Frontend list: `filters.ts`, `ChannelFilters.tsx`, `ChannelList.tsx`, `MessagesPage.tsx`; `features/home/NeedsAttention.tsx`; `lib/api/fakeChat.ts`.
3. Frontend conversation: `Conversation.tsx` (header, menu, Send visibility, focus effect), `UploadComposer.tsx` (shell order), `EmojiPicker.tsx` (anchor inside the shell), `PresenceSummary.tsx` (counts line, disclosure), `texts.en.ts`, `texts.ru.ts`.
4. Tests below; the listed existing tests updated without weakening.
5. `pages.md`, `states.md`, `api.md`, the R15 row of `ui-rework.md`; this plan.
6. Measure the new specs and the Messages chunk early; rendered-screen review; CI change run; readiness reviews.

## Tests (Arrange–Act–Assert, one Act each, no mocks)

**Go:** remove the `unread` cases at `chat_channel_filters_test.go:92`, `:151`; new `TestChannelListRejectsTheRetiredUnreadFilter`.

**Vitest** (`MessagesPage.test.tsx` unless named):

- List: "an unread row shows the dot and the hidden word Unread and no count"; "a read own direct last message shows its ticks before the time and no prefix" (Q5, Q6); "a group row keeps the sender prefix"; "the chat filters are All, Students and Groups"; "an old Unread address shows All and sends no filter" (beside `:2647`); `:2662` deleted; `:2675` rewritten under Groups with the same assertions.
- Empty pane: "with no chat open in two panes the placeholder shows the tutor's hint and is not focusable"; the same for a student.
- Composer: "an empty composer shows no Send"; "typing a character shows Send after the field"; "a queued attachment shows Send with an empty field"; "editing shows Save and Cancel with an empty field"; "the composer orders attach, field, Emoji and Send"; "Shift+Enter inserts a line break and sends nothing"; "a successful send moves focus from Send to the composer before the history reloads" (asserts `document.activeElement` while the reload is held by the fake transport).
- Header: "a tutor's direct header names the student card link and shows online on its second line"; "a tutor's group header shows the member and online counts"; "a student's group header shows the tutor's name and no count, link or menu"; "opening Chat actions focuses its first item"; "Escape closes Chat actions onto its button"; "Members in Chat actions opens the member list and closes onto the button".
- `needsAttention.test.tsx:277` expects `/messages`.

**Playwright:**

- `messages.spec.ts` "a student's group header shows the tutor's name and no count, presence, chat actions or card link": a real student account in a group chat of the seeded tutor; the header's second line is the tutor's name; no member count, no online count, no «Действия чата» button and no link named «Карточка ученика» or «Группа» is present.

- `messages.spec.ts` "chat list filters and rows" (read-only worker seed): `:1608` "choosing Groups lists only group chats and keeps focus on the filter"; `:1625` "Show more under Groups focuses the first new group chat"; `:1640` the student's three filters; `:1661` "the Groups filter makes only its listed requests"; new "each unread row shows the dot and is named Unread, and the read direct row shows neither" (dot box at least 8 px); new "an old Unread address opens Messages on All".
- New, own seeds, 1280 px: "with no chat open the placeholder is centred in the conversation pane" (centre within 2 px of the container's content box on both axes); "Send appears with text and Enter sends while focus stays in the composer"; "sending with the Send button leaves focus in the composer" (`toBeFocused`); "the header menu's first item takes focus and Escape returns it to Chat actions" (`toBeFocused`); "the header opens the student card" (click on the name; URL `/students/{card}`).
- `messages.spec.ts:506` keeps its assertion (the stretched link keeps its name and target); `desktop-layout.spec.ts:1411-1423` keep "Student card" and "Group" and assert 44 px for the menu button too.
- `accessibility.spec.ts:401` three buttons; `:486` becomes "the three chat filters fit on one line of the narrowest chat list"; new per theme "the conversation header names Chat actions and its menu items".
- `today.spec.ts:265` expects `/messages`; `:985` "the unread row opens Messages on All".
- The Send tests listed under Facts: those asserting an unavailable Send on an empty field (`ending.spec.ts:262`, `:416`; `MessagesPage.test.tsx:769-795`; `OfflineBanner.test.tsx:120-157`) type a draft in Arrange where the subject is the disabled state, or assert no Send where the subject is the empty read-only composer; none loses an assertion of its subject.
- Cost: about nine new Playwright tests over three engines, roughly +100 to +160 s serial; measured first and projected against a recent gate's per-group durations.

## Focus moves and their tests

- Send removed while focused → composer, in the same commit: Vitest "a successful send moves focus …", Playwright "sending with the Send button leaves focus in the composer".
- Send appearing → none.
- Header menu: open → first item; Escape → «Действия чата»; «Участники» → closes onto the button; outside pointer → unchanged; a link item → route focus to the new page's `h1` (existing rule). Tests above with `toBeFocused` and `document.activeElement`.
- Opening a chat still focuses the `h2` (the stretched link sits beside it): existing tests keep asserting it.
- The removed Unread button disappears at build time; history-driven filter focus (`ChannelList.tsx:56-62`) and pane-switch focus keep their tests (`MessagesPage.test.tsx:2725`, `messages.spec.ts:245`). The placeholder is not focusable.

## Rendered-screen review

Pending implementation, per ovc-verify: local stack through `tools/dev-env.sh`, synthetic data, the built-in browser, never during a gate or end-to-end run; `ui-design-review:ui-review` with no remote connector.

- Screens: tutor and student Messages with no chat open; a tutor's direct chat (online, offline, provisional), a tutor's group chat (menu open, members open), a student's direct and group chat; the composer empty, with text, with an attachment, editing, offline, read-only with a kept draft; list rows unread, read with ticks, read-only unread, long Russian labels, empty filters.
- Widths 1440, 1024 (two panes) and 390 (one pane; phone frame composer and header still work). Light and dark; Russian, English once at 1440.
- Record: screen, state, width, theme, finding, resolution, in the readiness report; screenshots in the scratch folder.

## Verification tier and security trigger

Standard tier. The security trigger is met: channel-list scope and filters, the API query surface (Q2 = A), and the header's links to the student card and group page (T-5, T-6). A security-profile planning review runs before approval, and standard and security-profile reviewers review the complete diff.

## Change checks as a CI change run

`gh workflow run gate.yml --ref main -f sha=<40-hex commit> -f scope=change -f jobs=frontend-checks,docs-checks,e2e,backend-tests,backend-checks`

`frontend-checks` with `api:check`, `check:classes`, `check:bundle`; `docs-checks`; `e2e`, all 12 shards; `backend-tests`, all 3 shards; `backend-checks` with `sqlc diff` and Gitleaks. Dispatched only while no gate is claimed, queued or running; no local checks; the coordinator's CI `full` run is the merge gate.

## Acceptance criteria

1. `git grep -n "'unread'" frontend/src/features/messages` prints nothing; under Q2 = A `git grep -n -i "unread_only\|ChannelFilterUnread" backend` prints nothing and `TestChannelListRejectsTheRetiredUnreadFilter` passes.
2. The named Vitest tests pass.
3. The named Playwright tests pass in Chromium, Firefox and WebKit, focus asserted with `toBeFocused`.
4. `git grep -n "underline" frontend/src/features/messages/Conversation.tsx` finds no header link class.
5. `check:bundle` passes with the entry within 0.1 KB of its figure before the change; the report quotes both.
6. `git grep -n "Непрочитанные, {count}\|filter=unread" knowledge/design knowledge/specs` prints nothing; `pages.md` describes the header, composer and focus rules above.
7. The rendered-screen review table covers every screen, width and theme listed.

## Observability impact

None: no event or field changes; access records keep route templates (`observability.md:59`, `:62`); a stale `filter=unread` is an ordinary validation refusal.

## Entry-bundle impact

None expected: Messages and Today are lazy and the frame is untouched; the Messages chunk grows by the menu and shrinks by the filter. Budget 185.0 KB (`bundle-budget.ts:32`); entry growth above 0.1 KB is a defect to find before readiness.

## Known-limitations rows

None planned; rows only under the after-fix and rerun rules.

## Risks

- **Scope:** header, composer and list in one row make a larger diff than the original R15; if the Playwright projection or review load is too high, the coordinator may split the header and composer into a row R15b by a plan revision, with the owner's approval.
- **Changed accessible names and visibility:** unread row names gain "Unread"; Send is absent on an empty field; tests are updated to their subject, never weakened.
- **Differences from the study:** the study's Telegram section differs from this plan in three places, the hidden Send (Q10), the menu's timing (Q11) and the header link's form (decision 6); the owner's answers settle them before approval.
- **`unread_channels`** keeps a count query per first page with no interface reader; left for a later contract change.
- **Phone frame:** Enter does not send there, so Send must appear with text; covered by the 390 px review and the existing phone tests.
