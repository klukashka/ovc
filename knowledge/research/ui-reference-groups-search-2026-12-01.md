# Searching a list of groups: reference study, checked 2026-12-01

Status: agent research, checked 2026-12-01 from public first-party sources; decides nothing. Product behavior is volatile; recheck before relying on it. Supplies the reference study that the AGENTS.md UI work rule requires for R16 `feat/redesign-groups-search` of the [interface rework plan](../plans/ui-rework.md) (row RS-groups-search, revision 23). "FP" marks a first-party source, "TP" a third-party one; numbers refer to the source list at the end.

## Scope and OVC baseline

The owner's feedback after the local demo of 2026-11-30: the Groups page has no search on the list of groups. This study covers the Groups list and every place where a tutor picks or filters by a group.

### Backend contract

- `GET /groups` (tutor) returns `{groups: [GroupSummary]}`: every group of the tutor, archived ones included, groups that are not archived first, unpaginated ([API: groups](../specs/api.md), pagination rule). `GroupSummary` is `{id, name, colour, archived_at, member_count, members, next_lesson}`, where `members` holds only **the first five members** in the order they were added.
- A tutor has at most 200 groups, archived ones included, so the list stays unpaginated and bounded; a group has at most 30 members ([accounts: groups](../specs/accounts.md#groups)).
- The route has no `q` parameter. By contrast, `GET /students` has a server `q` parameter, and the Students page's "instant search" (R6a-ui, [interface rework plan](../plans/ui-rework.md)) is a server search debounced by 300 ms and kept in the address (`frontend/src/features/students/StudentsPage.tsx`), because that list is keyset paginated.

### Where groups are listed, picked or filtered (code at `903593e3`)

| Place | Code | Control | Search | Notes |
|---|---|---|---|---|
| Groups list `/groups` | `features/groups/GroupsPage.tsx` | table: name, members, next lesson, state | **none** | no filter either; archived groups are mixed in after active ones, marked in the state column |
| Students list, group filter | `features/students/StudentsPage.tsx` (`GroupFilter`) | native `select`, "All groups" plus every group, archived ones labelled | **none** (native type-ahead only) | hidden while the tutor has no groups |
| Needs checking, group filter | `features/review/ReviewQueuePage.tsx` | native `select`, "All groups" plus every group | **none** (native type-ahead only) | archived groups listed without a label |
| Audience picker: New lesson, quick create, Issue assignment, New task | `features/schedule/AudiencePicker.tsx` | search field over one list of students and groups | **yes**: client-side, case-insensitive substring of the group name, debounced 300 ms together with the students' server `q` | archived groups excluded; groups without members excluded where an audience needs members |
| Messages channel list | `features/messages/ChannelList.tsx`, `filters.ts` | "All / Students / Groups / Unread" filter ("Tutors" for a student) plus a search field | **yes**: server `q` on channels | group chats are channels here, not `GroupSummary` rows |
| Issued list, Today's needs attention | `features/homework/IssuedPage.tsx`, `features/home/NeedsAttention.tsx` | group names as audience labels only | not applicable | no picker |

Gaps: the Groups list itself, and the two native group filters on Students and Needs checking.

### Candidate OVC layout: the coordinator's mockup

An uncommitted static mockup that the coordinator built for the owner on 2026-12-01 (`backend/tmp/mockup/ovc-updates.html` in the main checkout; a mockup, not a specification) draws the Groups screen as: the heading "Группы" with the primary "Новая группа" at the right; under it one search field about 420 px wide with the placeholder «Название группы или ученик» ("Group name or student"); then a table with the columns Group (colour avatar initial and name), Students (members' first names) and Next lesson. Its note calls it a search over groups and the students in them. It shows no state column, no active or archived filter, no result count and no empty-result state.

The mockup's student match does not fit the current contract: `GroupSummary.members` carries only the first five of up to 30 members, so a client-side match on student names would miss members six to thirty. Matching students needs either every member's name in `GET /groups` or a server `q`.

## How the compared products solve it

### Google Classroom (class list)

- The homepage's Classes module displays the active class cards [1]; the page read describes no search or filter over classes [1].
- Archived classes leave the active list: they sit in a separate area, reached from the navigation menu's "Archived classes" or a collapsed section, and can be restored [2].
- Class cards can be reordered by the teacher [3].

### Slack (channel browser)

- The channel browser lists public channels; the user can "search for a channel by its name or description" and open one to preview and join it [4].
- Search results have a Channels tab that can be filtered and sorted by channel type (public, private or archived) [5].

### Microsoft Teams (teams list)

- Typing a team or channel name in the global search box and choosing "Teams and Channels" opens it directly [6].
- The "See all your teams" view lets the user search for a team by name, sort A–Z or Z–A, and filter by archived teams, team type, membership type, visibility type and whether channels are hidden or shown [7].
- The combined chat and channel list has filters for unread messages, chats, channels and meeting chats [8].

### Moodle (groups)

- Groups exist per course with group modes ("separate groups", "visible groups"); the Groups overview table may be filtered to particular groupings or groups, and group modes let teachers filter submissions, activities and the gradebook by group [9].
- The page read describes no free-text search over groups [9].

### Telegram and WhatsApp (chat lists)

- Telegram's chat folders split a long chat list; a folder can include or exclude whole chat types or pick chats one by one [10].
- WhatsApp's chat filters All, Unread and Groups sit at the top of the chat list, one tap to switch [11].
- Neither page read documents its search box; both apps have a search field above the chat list (observed product behavior, not verified from these pages).

## Comparison

| Design question | Google Classroom | Slack | Microsoft Teams | Moodle | Telegram / WhatsApp | OVC today | Coordinator's mockup |
|---|---|---|---|---|---|---|---|
| Free-text search over the list | Not described [1] | Name or description [4] | Name, in the teams view and global search [6, 7] | Not described [9] | Search field (unverified); filters [10, 11] | None on Groups; yes in the audience picker | One field, group name or student |
| Matches members | — | Description, not members [4] | Name only [7] | — | — | Picker: group name only | Yes, student names |
| Archived items | Separate area [2] | Archived as a channel type filter [5] | "Archived teams" filter [7] | — | — | Mixed in, state column | Not shown |
| Type or state filters | — | Public, private, archived [5] | Type, membership, visibility [7] | Grouping filter [9] | Unread, Groups, folders [10, 11] | Messages: Students or Tutors, Groups, Unread | None |
| Sort | Manual reorder [3] | Sort in results [5] | A–Z, Z–A [7] | — | — | Active first, then creation | Not shown |

Pattern: every product with a long list of groups-like objects offers a name search on that list (Slack, Teams), and moves archived items out of the main list or behind a filter (Classroom, Slack, Teams). Searching by member is not a documented pattern in these products.

## Options for R16

1. **Client-side instant filter on the unpaginated list** (recommended for the group name). `GET /groups` already returns all of at most 200 groups, so filtering in the browser needs no API change, no new authorization surface and no extra request: a search field above the table, case-insensitive substring match on the name with the same rule as the audience picker's `matches` (`toLocaleLowerCase`, trimmed), results immediately or after a short debounce, a result count announced politely and an empty-result state with a "Clear search" action. Optionally kept in the address (`?q=`) so Back restores it, as on Students.
2. **Server `q` on `GET /groups`** (name and member names), like the Students list's server search. Needed only if the search must match student names (the mockup's placeholder): it changes the API contract, touches relationship scope (T-5, T-6) and needs integration tests; or, alternatively, `GET /groups` returns every member's display name (up to 30 per group, 6,000 names at the limit) so option 1 can match members client-side, which enlarges every Groups response.
3. **Hybrid**: option 1 for names now; a member match later through option 2 if the owner keeps "or student". The task plan must pick the placeholder text accordingly ("Group name" versus "Group name or student"), so the field never promises a match it cannot deliver.

For the two native filters (Students, Needs checking): a native `select` already supports type-ahead by first letters and suits a few groups; with many groups a searchable combobox (filtering the same `GET /groups` data client-side) is the counterpart of option 1. The Needs checking filter should label archived groups as the Students filter does.

Related, from the comparison: an Active / Archived split on the Groups list (Classroom's separate area [2], Teams' archived filter [7]) would shorten the list that search runs over; it is a separate decision for the task plan.

## Open points for the task plan

- Name-only search (option 1) or name and student (option 2 or 3), and the placeholder text that matches the choice.
- Whether archived groups are searched together with active ones, hidden behind an Active / Archived tab, or shown under a heading.
- Whether the search is kept in the address and how focus behaves: focus stays in the field while typing; "Clear search" returns focus to the field.
- Whether the Students and Needs checking group filters become searchable comboboxes, and from how many groups.
- The empty-result text and the live announcement of the result count, in Russian and English.

## Unverified

- Whether Google Classroom's homepage has a class search; the homepage help read describes none.
- Telegram's and WhatsApp's search boxes; not described on the pages read.
- Moodle's group selector menu in activities and any group search on its Groups page; the overview page read does not describe them.

## Sources

1. Google Classroom — Navigate your Classroom homepage — <https://support.google.com/edu/classroom/answer/17231999?hl=en> — FP — checked 2026-12-01 — no search or filter described.
2. Google Classroom — Archive or delete a class — <https://support.google.com/edu/classroom/answer/6149813?hl=en&co=GENIE.Platform%3DDesktop> — FP — checked 2026-12-01 from the search result summary, not opened.
3. Google Classroom — Reorder your class cards — <https://support.google.com/edu/classroom/answer/7450896?hl=en> — FP — checked 2026-12-01 from the search result title, not opened.
4. Slack — Join a channel — <https://slack.com/help/articles/205239967-Join-a-channel> — FP — checked 2026-12-01 — filters and archived channels not mentioned.
5. Slack — Use channel management tools / search results Channels tab — <https://slack.com/help/articles/360047512554-Use-channel-management-tools> — FP — checked 2026-12-01 from the search result summary, not opened.
6. Microsoft Teams — Search for messages and more in Microsoft Teams — <https://support.microsoft.com/en-us/teams/chat/search-for-messages-and-more-in-microsoft-teams> — FP — checked 2026-12-01.
7. Microsoft Teams — Show, hide, or favorite a channel in Microsoft Teams — <https://support.microsoft.com/en-us/office/show-hide-or-favorite-a-channel-in-microsoft-teams-91a37043-acea-49b0-9dfc-aec37b2e92b8> — FP — checked 2026-12-01.
8. Microsoft Teams — Explore the new chat and channels experience — <https://support.microsoft.com/en-US/teams/teams-channels/explore-the-new-chat-and-channels-experience-in-microsoft-teams> — FP — checked 2026-12-01.
9. Moodle — Groups overview (MoodleDocs 5.3) — <https://docs.moodle.org/en/Groups_overview> — FP — checked 2026-12-01.
10. Telegram — Chat Folders (blog, 2020-03-30) — <https://telegram.org/blog/folders> — FP — checked 2026-12-01 — search not described.
11. WhatsApp — Find messages faster with chat filters (blog, 2024-04-16) — <https://blog.whatsapp.com/find-messages-faster-with-chat-filters> — FP — checked 2026-12-01 — search not described.
