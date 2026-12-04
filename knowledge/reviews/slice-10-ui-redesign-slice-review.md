# Interface rework stage (UI) supplementary slice review of the visual redesign

Status: review completed on 2026-12-04. The owner answered all of its questions the same day (see Owner decisions); the follow-ups and the recorded local full gate are open. This record supplements the stage's [first slice review](slice-10-ui-slice-review.md) and is the stage's closing record, as rules 4 to 6 of the redesign rows in the [interface rework plan](../plans/ui-rework.md#7-changes-in-order) (row RX) require. This record and the follow-ups of its review go to the task bank stage's list. Agent record, pending owner review.

## What this review is

The stage's first slice review ran before the visual redesign changes merged, and its record maps the commits up to `db28015` only. It did not review the redesign rows' commits, and this record does not claim that it did. This review covers the redesign rows' commits only, under every slice review rule of `AGENTS.md` and [ovc-verify](../../.claude/skills/ovc-verify/SKILL.md). The interleaved commits of other lists were reviewed only where they meet a redesign commit, as integration boundaries.

- **Start commit:** `c3a32783` ("Record the interface rework stage's first slice review"), `main` when the reviewers started on 2026-12-04. The two commits RX depends on, the ADR-0018 rewording `8eff3e04` and the first review's record `c3a32783`, merged before it.
- **Tier and trigger:** slice tier, security trigger met (RM, RM2, R1b, R9, RS-sidebar-toggle's and RS-demo-feedback's commits change agent configuration and verification policy; R3a, R6a-api, R6b and R15 change backend contracts; R9 adds local media capture).
- **The list closed when the review started.** No redesign row was added, split or removed after `c3a32783`.

## Redesign rows' commits

Each redesign commit maps to exactly one row. "Row on `main` from" names the commit that first put the row into section 7 of the interface rework plan: the row was on `main` before the redesign commit merged, or was added by that same commit, so each meets the admission rule. RP is the rule's one exception: RM (`403cea06`) names its merged hash `1717a9f98607e9e02c040668b6c2d116200741f6`. Every commit below is an ancestor of `c3a32783` (`git merge-base --is-ancestor <commit> c3a32783` exits 0 for each). The changelog line of each named revision records the owner's approval date.

| Row | Commit | Row added by | Row on `main` from | Admission |
|---|---|---|---|---|
| RP | `1717a9f9` | revision 8 | `403cea06` | The named exception |
| RM | `403cea06` | revision 8 | `403cea06` | Added by the same commit |
| RS-frame | `15d580fc` | revision 9 | `15d580fc` | Added by the same commit |
| RS-messages | `b5757fdd` | revision 10 | `b5757fdd` | Added by the same commit |
| RS-today-and-home | `4d364597` | revision 11 | `4d364597` | Added by the same commit |
| RS-schedule | `1b3031f5` | revision 12 | `1b3031f5` | Added by the same commit |
| RS-students | `8e93003a` | revision 13 | `8e93003a` | Added by the same commit |
| RS-homework | `73833c17` | revision 14 | `73833c17` | Added by the same commit |
| RS-settings | `875fe7d2` | revision 15 | `875fe7d2` | Added by the same commit |
| RS-lesson-lobby | `8fc53baa` | revision 16 | `8fc53baa` | Added by the same commit |
| RS-welcome | `fea21923` | revision 17 | `fea21923` | Added by the same commit |
| RS-themes | `cf8b8479` | revision 18 | `cf8b8479` | Added by the same commit |
| R0 | `3743ebb6` | revision 8 | `403cea06` | Row on `main` before |
| R3a | `92cff97b` | revision 8 | `403cea06` | Row on `main` before |
| R3b | `b97b23fe` | revision 8 | `403cea06` | Row on `main` before |
| R2a | `d2d076e8` | revision 8 | `403cea06` | Row on `main` before |
| R4a | `44926207` | revision 8, 19 | `403cea06` | Row on `main` before |
| R5a | `82fc1df1` | revision 20 | `82fc1df1` | Split of R5 added by the same commit |
| R6a-api | `5087e5ff` | revision 21 | `5087e5ff` | Split of R6a added by the same commit |
| R6a-ui | `78aed720` | revision 21 | `5087e5ff` | Row on `main` before |
| R6b | `1774380e` | revision 8, 21, 22 | `403cea06` | Row on `main` before |
| R7a | `3e5ed370` | revision 8 | `403cea06` | Row on `main` before |
| R1a | `af186704` | revision 8 | `403cea06` | Row on `main` before |
| R8 | `0245c2f0` | revision 8 | `403cea06` | Row on `main` before |
| R7b | `93d21e05` | revision 8 | `403cea06` | Row on `main` before |
| R10 | `2e9a948b` | revision 8 | `403cea06` | Row on `main` before |
| R5b | `68ddfca4` | revision 20 | `82fc1df1` | Row on `main` before |
| R1b | `6ab0f0ce` | revision 8 | `403cea06` | Row on `main` before |
| R2b | `0676158a` | revision 8 | `403cea06` | Row on `main` before |
| R4b | `96476e76` | revision 8, 19 | `403cea06` | Row on `main` before |
| R9 | `2764d371` | revision 8 | `403cea06` | Row on `main` before |
| R11 | `64d0bfda` | revision 8 | `403cea06` | Row on `main` before |
| RM2 | `5c32b828` | revision 23 | `5c32b828` | Added by the same commit |
| RS-sidebar-toggle | `6a6cff76` | revision 25 | `6a6cff76` | Added by the same commit |
| RS-content-width | `da1ca622` | revision 23 | `5c32b828` | Row on `main` before |
| RS-welcome-theme-switch | `9156382b` | revision 23 | `5c32b828` | Row on `main` before |
| RS-groups-search | `a0fb30b3` | revision 23 | `5c32b828` | Row on `main` before |
| RS-builder-add-panel | `a83f5db3` | revision 23 | `5c32b828` | Row on `main` before |
| RS-messages-unread | `b1a6951f` | revision 23 | `5c32b828` | Row on `main` before |
| R16 | `1b2a8926` | revision 23 | `5c32b828` | Row on `main` before |
| R12 | `41dee4e2` | revision 23 | `5c32b828` | Row on `main` before |
| R15 | `e1df0197` | revision 23 | `5c32b828` | Row on `main` before |
| R13 | `534cf26f` | revision 23 | `5c32b828` | Row on `main` before |
| R14 | `d5660ebc` | revision 23 | `5c32b828` | Row on `main` before |
| RS-palette-vividness | `e5dbf876` | revision 23 | `5c32b828` | Row on `main` before |
| R17 | `98a88300` | revision 23 | `5c32b828` | Row on `main` before |
| RS-demo-feedback | `5e8dc84e` | revision 26 | `5e8dc84e` | Added by the same commit |
| R18 | `fa0006f7` | revision 25 | `6a6cff76` | Row on `main` before |
| R19 | `38b29b92` | revision 26 | `5e8dc84e` | Row on `main` before |

Forty-nine commits, one per row. No redesign row is without a commit, and no commit maps to the placeholder row RS.

## The stage's closing mapping

The first review's record mapped every commit up to `db28015`. The 130 commits after it, up to the start commit (`git rev-list db28015..c3a32783`, no merge commits), map to these lists:

- **UI (49):** the redesign rows' commits above.
- **FIN (2):**
  - `71e1cea6`, the finance stage plan's own commit, which section 2 of the [finance stage plan](../plans/fin.md) places in its list.
  - `500120d5`, because it holds the deliverable of the finance stage's row F1b: `knowledge/research/ui-reference-finance-2026-12-01.md`, the reference study the row's content names in section 7 of that plan. Section 2's list holds "rows F1a to F12", so the commit of one of them belongs to FIN. The same commit also adds the approved task plans of F1a to F12 and the reference study that F2a cites; the list does not name task plans on their own, so they follow the row commit that carries them.
- **BANK (79):** every other commit. These are the commits in no list, which join the earliest sub-slice whose slice review has not started. They also include the first review's follow-ups (`dacd4e0a`, `a563aa3c`, `fc45cb29`, `db8edadc`, `f1d6df5a`), the ADR-0018 rewording `8eff3e04` and the first review's record `c3a32783`. The task bank stage's record lists these commits in its scope and maps every commit on `main` after `c3a32783`.

| # | Commit | Subject | List | Row or reason |
|---|---|---|---|---|
| 1 | `dacd4e0a` | Record the interface rework stage's slow gates, the temporary 720 s allowance and the one-Act test rule | BANK | First review's follow-up |
| 2 | `4de0ac48` | Require a reference study and a rendered-screen review for UI work | BANK | No list |
| 3 | `60edbaa1` | Deny the design plugins' remote MCP tools in the project settings | BANK | No list |
| 4 | `512765dc` | Record a benchmark audit of OVC's screens and the owner's choices on it | BANK | No list |
| 5 | `a563aa3c` | Signal pin changes as their own channel_pin kind and fix the interface rework stage's frontend review findings | BANK | First review's follow-up |
| 6 | `1717a9f9` | Plan the visual redesign from the owner-approved mockups | UI | RP |
| 7 | `403cea06` | Keep the visual redesign changes in the interface rework stage through a supplementary slice review | UI | RM |
| 8 | `15d580fc` | Record a reference study of the signed-in frame's collapsible rail and resizable panels | UI | RS-frame |
| 9 | `b5757fdd` | Record a reference study of the messenger's chat list, bubbles, message menu and composer | UI | RS-messages |
| 10 | `4d364597` | Record a reference study of the tutor's Today and the student's Home with a needs-attention block | UI | RS-today-and-home |
| 11 | `1b3031f5` | Record a reference study of the schedule's views, quick-create popover and current-time marker | UI | RS-schedule |
| 12 | `8e93003a` | Record a reference study of the students list and the student card | UI | RS-students |
| 13 | `73833c17` | Record a reference study of the homework library's Create menu and the task builder | UI | RS-homework |
| 14 | `875fe7d2` | Record a reference study of the settings page's section navigation and profile form | UI | RS-settings |
| 15 | `8fc53baa` | Record a reference study of the pre-join lesson lobby with a local device check | UI | RS-lesson-lobby |
| 16 | `fea21923` | Record a reference study of the public welcome page | UI | RS-welcome |
| 17 | `cf8b8479` | Record a reference study of the light and dark palettes and their contrast handling | UI | RS-themes |
| 18 | `f1d6df5a` | Bring the merge gate under 600 s by consolidating end-to-end tests | BANK | First review's follow-up (gate speed-up) |
| 19 | `523b7ee4` | Record the end of the temporary 720 s gate allowance and the owner-ratified idle-machine breaches | BANK | No list |
| 20 | `63dd135b` | Close a socket whose write passes its deadline with 4429 before dropping the connection | BANK | No list |
| 21 | `fc45cb29` | Fail a failed export publication at once, log a purge's unpin after commit and withdraw the exports of a former member's readers | BANK | First review's follow-up |
| 22 | `db8edadc` | Log a client-cancelled request as aborted instead of as a server error | BANK | First review's follow-up |
| 23 | `a50faa4c` | Record the notifications rethink analysis and the owner's decision to replace the bell | BANK | No list |
| 24 | `46a381db` | Fix the notifications rethink analysis's list spacing and record the merge of its failed gate | BANK | No list |
| 25 | `7fe8b0c7` | Propose running the merge gate off the laptop, with research on hosted CI options and the owner's preference for GitHub | BANK | No list |
| 26 | `3743ebb6` | Adopt the warm paper and night ink palettes | UI | R0 |
| 27 | `92cff97b` | Redesign the chat list with filters, initials avatars and two-line rows with read ticks | UI | R3a |
| 28 | `db0e2497` | Add recent updates, the moved mark, cancelled lessons on Home and the join-request count | BANK | No list |
| 29 | `74375b3e` | Adopt GitHub hosting with a shadow CI on GitHub-hosted runners | BANK | No list |
| 30 | `b97b23fe` | Open the message menu from the bubble, react from its row, copy a message's text, insert emoji and send with a round button | UI | R3b |
| 31 | `a76ee13c` | Make the CI run the merge gate, with the local gate as a recorded fallback | BANK | No list |
| 32 | `ad54533b` | Build the listener on Linux and pass the checks on Ubuntu runners | BANK | No list |
| 33 | `08a1c2ee` | Record the owner's removal of git ask rules and narrow what agents run without asking | BANK | No list |
| 34 | `78cbb8f9` | Refuse instead of asking the owner in the guard hook and the settings | BANK | No list |
| 35 | `86fc4e7c` | Keep the chat filters on one horizontally scrolling line with the pressed filter in view | BANK | No list |
| 36 | `3fd3ceed` | Merge passing CI gates without asking and rerun once after a defect outside the change | BANK | No list |
| 37 | `868bfdd5` | Hand focus to the replacement of a row removed while its dialog is open | BANK | No list |
| 38 | `a7f3d639` | Keep the Messages composer in view from 768 px and name the tutor once in a student's group row | BANK | No list |
| 39 | `d2d076e8` | Draw minor actions as plain text buttons, keep underlines only in running text and add a muted arrow Back link | UI | R2a |
| 40 | `b6e586b7` | Keep the clicked row stale in the refused unblock tests | BANK | No list |
| 41 | `2868b9c2` | Rerun once without asking when only tests outside the change fail | BANK | No list |
| 42 | `90731a75` | Report the room's state when the restart test misses its in-another-tab notice | BANK | No list |
| 43 | `d4ce83af` | Replace the notification bell with recent updates, lesson marks and the Students count | BANK | No list |
| 44 | `d0b056e7` | Gate again without asking after a check-only failure fixed in the named lines | BANK | No list |
| 45 | `44926207` | Restyle Today around the lead lesson, a needs-attention block and recent updates | UI | R4a |
| 46 | `026b3b03` | Wait for the chat's read write before Back in the 360 px messages tests | BANK | No list |
| 47 | `1d9cbb61` | Remove the notification list routes and in-app action rows | BANK | No list |
| 48 | `9a76707a` | Give the stalled-write tests a 4 KiB server send buffer | BANK | No list |
| 49 | `d68b6353` | Widen the check-only rule to outside flaky tests and formatter output | BANK | No list |
| 50 | `fe5a2ccd` | Keep the stalled-write floods below the realtime queue bound | BANK | No list |
| 51 | `488c5f5c` | Revoke the session while the lesson admission waits on its write counter | BANK | No list |
| 52 | `2b2f2833` | Report the page when the held-join sign-out test misses the sign-in form | BANK | No list |
| 53 | `8a6324a8` | Move show-more focus even when the next page answers before a render | BANK | No list |
| 54 | `82fc1df1` | Redesign the schedule's toolbar and week grid, add List mode, a now-line and a live lesson tint | UI | R5a |
| 55 | `5087e5ff` | Add the students list's opt-in summary with the current lesson, chat summary and tab counts, and its open-work and no-lesson filters | UI | R6a-api |
| 56 | `e5a75e15` | Name the failing requests in two flaky end-to-end tests | BANK | No list |
| 57 | `9ba5c5fb` | Focus a deleted message only after its confirmation dialog has closed | BANK | No list |
| 58 | `ac92df48` | Focus the decline notice when the same update empties the request list | BANK | No list |
| 59 | `5d353174` | Keep end-to-end saves of one item within the frozen clock's save windows | BANK | No list |
| 60 | `78aed720` | Redesign the students list with a four-column table, instant search, open-work and no-lesson filters, tab totals and the Messages cell | UI | R6a-ui |
| 61 | `da370982` | Run every merge-gate.sh call of the gate workflow without GOTOOLCHAIN | BANK | No list |
| 62 | `c4d17130` | Wait for the Profile page before leaving it in the export-ready My data test | BANK | No list |
| 63 | `02de3b03` | Let the Students page settle before the group texts test leaves it | BANK | No list |
| 64 | `1774380e` | Redesign the student card with summary tiles, one email and phone card actions, and head the students page's requests block with its count | UI | R6b |
| 65 | `c8d8932c` | Name the undeclared error answers of a declared-failure phase | BANK | No list |
| 66 | `3e5ed370` | Redesign the homework library with one Create menu of task presets, the blank template under More, All folders as the tree root and headings that equal their tabs | UI | R7a |
| 67 | `af186704` | Collapse the sidebar to a 64 px icon rail with count badges, tooltips and an automatic rail from 1024 to 1279 px | UI | R1a |
| 68 | `180fba1a` | Load the sign-in page's module before signing out, so signing out fetches no code | BANK | No list |
| 69 | `76c133be` | Let the Students page settle before the group filter test changes the filter | BANK | No list |
| 70 | `db7725c9` | Keep timestamps from matching the answer-key sentinel in the assignment tests | BANK | No list |
| 71 | `e54b3ad2` | Record the lesson room restart tests' reads, answers and frames, and print them when one fails | BANK | No list |
| 72 | `0245c2f0` | Redesign Settings with a section list beside each section, a read-only email on Profile and a confirmed photo removal | UI | R8 |
| 73 | `f50b1aa5` | Give the purge and cleanup services the tests build the harness's field cipher and keys | BANK | No list |
| 74 | `93d21e05` | Redesign the homework builder with the title as heading, problems shown after an Issue attempt, grouped add-block choices, a block navigation and confirmed block deletion | UI | R7b |
| 75 | `d9878c94` | Keep the cleanup busy with a later account so the confirmation takes the newcomer's row first | BANK | No list |
| 76 | `2e9a948b` | Add a public Welcome page at the root and move Sign in to /login | UI | R10 |
| 77 | `c6b1ad08` | Let the assignment page settle after the socket is ready before the assignment tests answer | BANK | No list |
| 78 | `68ddfca4` | Let a tutor create a lesson from a free Schedule slot in an anchored quick-create dialog | UI | R5b |
| 79 | `67d29521` | Wait for the cancelled cleanup's connection to leave the pool before the recovery cancellation test asserts | BANK | No list |
| 80 | `6ab0f0ce` | Let tutors resize the sidebar and the Messages list, and switch Messages to one pane by available width | UI | R1b |
| 81 | `df5c181c` | Separate classes from template expressions and refuse class text joined to an expression in the class check | BANK | No list |
| 82 | `0676158a` | Move the feature pages' remaining text actions to the shared action classes | UI | R2b |
| 83 | `833d99d0` | Give the upload cleanup timeout test a settlement budget that covers the steps before the held Complete | BANK | No list |
| 84 | `96476e76` | Redesign the student's Home with one lead lesson card, row actions in To do and deadlines by calendar day | UI | R4b |
| 85 | `2fd18517` | Hand the heading focus over when a page's feature texts arrive, through one shared loading page | BANK | No list |
| 86 | `47427a57` | Keep a listen-only record of clicks, changes and template saves in pilot-2 step 5 and print it when the step fails | BANK | No list |
| 87 | `2764d371` | Let participants check their camera and microphone locally in the lesson lobby before joining | UI | R9 |
| 88 | `a16460ff` | Keep a live lesson on the student's Home for up to the end grace past its scheduled end | BANK | No list |
| 89 | `64d0bfda` | Research theming the BigBlueButton 4.0 room against the redesign's room drawings | UI | R11 |
| 90 | `903593e3` | Keep BigBlueButton live captions off so no participant's speech reaches a cloud speech recognition service | BANK | No list |
| 91 | `b9930aa9` | Remove tutor CRM research facts taken from paths its robots.txt disallows, and the references that relied on them | BANK | No list |
| 92 | `71e1cea6` | Plan the finance stage: cards without an account, an append-only ledger, the student's view, reports and reminders | FIN | The finance stage plan's own commit |
| 93 | `5c32b828` | Add the redesign rows R12 to R17 from the owner's review of the local demo | UI | RM2 |
| 94 | `9d778539` | Update react-router, cross-spawn, minimatch and ws for the advisories of 2026-12-01 | BANK | No list |
| 95 | `500120d5` | Add the approved task plans of the finance stage and their reference studies | FIN | Row F1b's study and the task plans of F1a to F12 |
| 96 | `b758c547` | Flood each stalled-write test socket once instead of in delivered chunks | BANK | No list |
| 97 | `aa346e5a` | Keep the builder's material block at its height when a save brings the material's download address | BANK | No list |
| 98 | `260c2d87` | Propose a shared task bank imported by the operator and tutors' own banks | BANK | No list |
| 99 | `3010657f` | Insert the task bank stage between the interface rework and finance stages | BANK | No list |
| 100 | `6a6cff76` | Plan the sidebar toggle at one fixed place in the rail and the expanded sidebar | UI | RS-sidebar-toggle |
| 101 | `da1ca622` | Record a reference study of content widths on wide screens | UI | RS-content-width |
| 102 | `9156382b` | Record a reference study of a theme switch on public pages | UI | RS-welcome-theme-switch |
| 103 | `a0fb30b3` | Record a reference study of searching a list of groups | UI | RS-groups-search |
| 104 | `a83f5db3` | Record a reference study of where a builder places its add-block control | UI | RS-builder-add-panel |
| 105 | `b1a6951f` | Record a reference study of unread markers and the empty conversation pane | UI | RS-messages-unread |
| 106 | `1b2a8926` | Add a name search to the Groups list and mark archived groups in the Needs checking group choice | UI | R16 |
| 107 | `41dee4e2` | Let a signed-out visitor choose the theme on the public pages | UI | R12 |
| 108 | `e1df0197` | Follow Telegram's conventions in Messages: an unread dot, three filters, a centred empty pane, a header with chat actions and a composer whose Send appears with something to send | UI | R15 |
| 109 | `f25a6a56` | Warm the linter once before every ESLint rule test | BANK | No list |
| 110 | `2cbbc3ff` | Move the join-request texts into a lazy feature section | BANK | No list |
| 111 | `534cf26f` | Put the builder's add-block bar at the end of the block list | UI | R13 |
| 112 | `0e6cfc66` | Run the realtime backpressure tests' stalled sockets over net.Pipe | BANK | No list |
| 113 | `d5660ebc` | Give each signed-in page a width type so lists, tables and the schedule fill wide screens while forms keep the reading width | UI | R14 |
| 114 | `2156feef` | Check out the candidate with its full history in frontend-checks | BANK | No list |
| 115 | `e5dbf876` | Record a reference study of vivid light and dark palettes with their contrast | UI | RS-palette-vividness |
| 116 | `90a958f6` | Navigate after React's effects pass so redirects call flushSync outside it | BANK | No list |
| 117 | `98a88300` | Make the palette more vivid in both themes with lifted dark levels, saturated accents and colour on current items and avatars | UI | R17 |
| 118 | `5e8dc84e` | Plan redesign row R19 from the owner's demo feedback of 2026-12-03 | UI | RS-demo-feedback |
| 119 | `fa0006f7` | Keep the sidebar toggle at one fixed place in the rail and the expanded sidebar | UI | R18 |
| 120 | `937a2445` | Update the documentation tools' dompurify to 3.5.0 to clear GHSA-qm7q-q8h9-jg8q | BANK | No list |
| 121 | `8ca80f35` | Count only the current document's reads as pending in the layout sweeps | BANK | No list |
| 122 | `7d05f476` | Add a light verification tier for style and text changes, narrow the reference study to layout changes, and narrow the security reviewer until the pre-release period ends | BANK | No list |
| 123 | `6d5b1095` | Bound the CI runner's Ubuntu package download and retry it once from a fallback mirror | BANK | No list |
| 124 | `38b29b92` | Apply the owner's demo feedback of 2026-12-03 to Messages, the Library and Welcome | UI | R19 |
| 125 | `8a62eef0` | Fix the WebKit flakes of Today's attention focus and the deleted builder template, and name page errors in the diagnostics failure | BANK | No list |
| 126 | `db250555` | Add stacked merge gates and declared reruns until the pre-release period ends | BANK | No list |
| 127 | `e189ec6a` | Hold the builder breadcrumbs' folder refetch in the test of a template deleted elsewhere | BANK | No list |
| 128 | `3408e632` | Record the measurement of the bounded Ubuntu package download and its harness exception | BANK | No list |
| 129 | `8eff3e04` | Place the gate speed-up in the task bank stage's scope in ADR-0018 | BANK | No list |
| 130 | `c3a32783` | Record the interface rework stage's first slice review | BANK | The first review's record |

## Reviewers and coverage

Nine reviewers ran in fresh contexts on 2026-12-04 against `c3a32783`, read-only. Each got the same brief: the scope above, `AGENTS.md`, its profiles, and its layer's entries of the [slice 10 known limitations](slice-10-known-limitations.md) as items to check, not verdicts. No reviewer was given an earlier review's conclusions. No reviewer ran a check, a scan, a build, a measurement or a CI dispatch on the laptop. Instead they read the recorded CI lines and named any run a finding would need. The rendered-screen review ran the local stack, as described below.

| Reviewer | Profiles | Redesign rows covered |
|---|---|---|
| Frontend (a) | Correctness, browser, performance by reading, focus rule | The frame, shared actions and tokens, Messages: R0, R1a, R1b, R2a, R2b, R3a, R3b, R14, R15, R17, R18, R19's Messages part |
| Frontend (b) | The same | Today, Home, Schedule, Students, the student card, Groups: R4a, R4b, R5a, R5b, R6a-ui, R6b, R16 |
| Frontend (c) | The same | Homework, Settings, the lesson lobby, public pages: R7a, R7b, R8, R9, R10, R12, R13, R19's Library and Welcome parts |
| Frontend, rendered screens | Rendered-screen review ([ovc-verify](../../.claude/skills/ovc-verify/SKILL.md#rendered-screen-review)) | Every screen the redesign changed, directly or through the shared tokens, components and the frame |
| Backend | Correctness, performance by reading | The backend parts of R3a, R6a-api, R6b, R15 |
| Security (authorization) | Full | Authorization, relationship scope and visibility on the routes and frames of R3a, R6a-api, R6b, R15, R16, and exports |
| Security (rendering) | Full | Untrusted content, public pages and redirects, the content security policy and framing, browser storage, the meeting provider and media capture: R3a, R3b, R9, R10, R11, R12, R15, R19, RP's prototypes |
| Security (agent configuration) | Full | Agent configuration and verification policy: RM, RM2, R1b, R9, RS-sidebar-toggle's and RS-demo-feedback's commits, R17's ADR-0010 change, the lint tightenings of R4a, R6b and R15 |
| Development tooling | Correctness, ADR-0018 rerun, after-fix and budget rules | The gate attempts of every redesign commit, the rows of kind `rerun`, `after-fix`, `fallback` and `harness`, the check and lint changes, the entry bundle |

The reference studies (`RS-*`), RP and RM2 are research, plans and policy. Frontend reviewers read the studies a row cites. The security reviewer for agent configuration read RP, RM, RM2 and the plan rows, and the security reviewer for rendering read R11's research.

**Rendered-screen review.**

- **Where it ran:** the local stack through `tools/dev-env.sh`, from the main checkout at `c3a32783`, as its own Compose project on non-default ports. The one-minute and five-minute load averages were 2.14 and 1.44 at the start.
- **Data:** synthetic only, created through the end-to-end test control surface and the real API: two tutors, four students (one with two tutors), an invited card, groups, lessons, templates, issues, messages and one submission.
- **What it covered:** Russian; the tutor, the student and signed-out visitors; the light and dark themes; widths 360, 800, 1024, 1280, 1427, 1440 and 1680 px. The design review skill `ui-design-review:ui-review` was applied locally, with no remote service.
- **Automated checks on every screen:** no horizontal overflow, no label wrapping letter by letter, no phone target under 44 px, and no contrast failure once the 120 ms theme transition settles.
- **Teardown:** the project's containers and volumes were removed, and the screenshots stay in the session's scratch folder.
- **Not covered:**
  - the data-loading error states;
  - the dark theme of Today, Messages, Students and Groups;
  - the lobby with a live camera, which the browser pane refuses (the refused state was reviewed);
  - the loading states, which were too fast to capture locally.

  These are unverified.

## Integration boundaries and who reviewed them

The commits below are in the task bank stage's or the finance stage's list. Each touches a screen or contract that a redesign commit also changes. The reviewers checked that the two fit together at `c3a32783`, without reviewing the other commit as a whole.

| Boundary | Commits outside the redesign rows | Reviewers | Result |
|---|---|---|---|
| Messages filters, composer and focus after the first review | `86fc4e7c`, `a7f3d639`, `868bfdd5` | Frontend (a); rendered | Fit, apart from finding 1 |
| Focus after a deleted message, a declined request and show-more | `9ba5c5fb`, `ac92df48`, `8a6324a8` | Frontend (b) | Fit |
| Pin signal and chat frames | `a563aa3c` | Frontend (a); backend; security (authorization) | Fit |
| Recent updates, the moved mark, the join-request count and the removed bell, under R1a's badges, R4a, R4b and R6b | `db0e2497`, `d4ce83af`, `1d9cbb61` | Frontend (a), (b); backend | Fit |
| Join-request texts in a lazy section, under R6b's requests head | `2cbbc3ff` | Frontend (b) | Fit |
| Class check and shared action classes | `df5c181c` | Frontend (a); tooling | Fit |
| Exports and a former member's readers, under R15's read state | `fc45cb29` | Backend; security (authorization) | Fit; exports carry `peer_read` null |
| Student Home's live lesson end grace and R4b | `a16460ff` | Frontend (b) | Fit |
| Focus on a page's feature texts and Today's attention flakes | `2fd18517`, `8a62eef0` | Frontend (b) | Fit |
| Sign-out module load, redirects and R10's `/login` | `180fba1a`, `90a958f6` | Frontend (c) | Fit |
| Builder material height and folder refetch under R7b, R13, R19 | `aa346e5a`, `e189ec6a` | Frontend (c) | Fit; a test nit in `e189ec6a` |
| Captions off and R9, R11 | `903593e3` | Frontend (c); security (rendering) | Fit |
| Gate speed-up, CI gate and verification-policy changes against the redesign commits' gate records | `f1d6df5a`, `523b7ee4`, `a76ee13c`, `3fd3ceed`, `2868b9c2`, `d0b056e7`, `d68b6353`, `7d05f476`, `db250555` | Tooling; security (agent configuration) | Fit, apart from findings 2 and 12 |
| Layout-sweep pending reads and R13's test | `8ca80f35` | Frontend (a) | Fit |

## Results

- **No blocker.**
- **Three major findings:**
  - two in the Messages composer, both from the rendered-screen review, at different widths (finding 1). Frontend (a) had already predicted this from reading the code and marked it unverified;
  - the missing recorded log lines of eleven gate rows (finding 2), which the owner accepted on 2026-12-04 as a recording deviation.
- **Minor findings and nits** are listed below.
- **Reviewers who disagree:**
  - **Lines 211 and 214 (R9's manual browser and Safari checks).** Frontend (c) would carry the manual checks to 10.4. Security (rendering) would carry them to 10.5, or have the owner accept them. The owner chose 10.5 on 2026-12-04.
  - **The controlled `MediaCapture` fake.** Frontend (c) found that its imports are in fact confined to the two allowed files. Security (agent configuration) found that the lint does not enforce this. Both hold: today's code complies, and the enforcement gap is finding 9.

## Findings and their resolution

The proposed follow-up change for each finding is named in the last column. Every follow-up is a standard-tier change in the task bank stage's list, with its own reviews, and its reviewer confirms that the finding is closed. Severity is the reviewer's.

| # | Reviewer | Severity | Finding | Proposed resolution |
|---|---|---|---|---|
| 1 | Rendered; frontend (a) | Major | At 800 × 600 in one pane with ten files queued, the composer's file chips wrap with no height limit (340 px). The history scroller shrinks to 0 px, Send sits at 579–624 px, and the Messages page scrolls by 24 px. At 1024 × 640 in two panes, each chip takes a row, the history is 0 px, Send sits at 827–867 px and the page overflows by 227 px. Cause: `UploadComposer.tsx:199` (`tablet:flex-wrap tablet:overflow-visible`) has no maximum height or scroll of its own, and the history absorbs all shrinkage in the fixed-height grid (`Conversation.tsx:1308-1313`, `MessagesPage.tsx:270`). R19 restyled these chips. | Frontend follow-up: from 768 px, give the chip list a maximum height and its own scroll, with an end-to-end check of ten queued files at 800 × 600 and 1024 × 640. |
| 2 | Tooling; frontend (b) | Major (T-41) | The gate rows at lines 268, 271–273, 284–287 and 290–292 lack the verbatim recorded lines and each log's SHA-256. ADR-0018 has required them since `a76ee13c` ("Evidence outlives GitHub's retention"); line 290 has a hash, the others do not. No local copy of the logs exists. Runs before about 2026-12-02 now answer HTTP 404 (for example 46162557732, 46264049807, 46531257424 and 46537481210), though GitHub keeps runs for 90 days; later runs, such as 47000576075, still answer. ADR-0018 notes that the agents' token can delete runs (T-41, T-49). The owner stated on 2026-12-04 that the owner deleted the old runs or recreated the repository, so no agent deleted them. Every `gate.yml` run before 2026-12-01 18:52 UTC is gone; the oldest listed run is 46719892183, and 125 runs remain. | Accepted by the owner on 2026-12-04 as a recording deviation: the eleven rows stay paraphrased, with no verbatim lines or log SHA-256, and can no longer be verified. The records follow-up adds this decision to each row. |
| 3 | Backend | Minor (performance, unverified) | `ListCardsCurrentLesson` (`queries/lessons.sql:433-446`) and the `no_lesson` filter (`relationships.sql:46-57`) scan each card's whole lesson history, with no lower bound on `starts_at`. The cost grows with page size times lessons per card. | Backend follow-up: a lower bound from `schedule.md`'s maximum duration plus the end grace, or a partial index on live and scheduled lessons, with `EXPLAIN (ANALYZE, BUFFERS)` evidence on a seeded tutor (100 cards, about 200 lessons each), run by the owner as a measurement. |
| 4 | Backend | Minor (correctness) | A live group lesson is matched by the current `group_members`, not the frozen `lesson_roster` that `schedule.md:277` and the card history use. A student removed mid-lesson shows no current lesson and passes `no_lesson`. A student added mid-lesson sees a live lesson they cannot join. | Backend follow-up: match on `lesson_roster`, with an integration test of a roster change during a live group lesson. |
| 5 | Frontend (b) | Minor | Schedule's now-line is placed in pixels (`WeekGrid.tsx:84`, 84 px an hour at `:37-38`) while the grid is sized in rem (`h-[126rem]`, `:117`). With a 20 px default font size, the line lands at the wrong hour. The tests pin pixels. | Frontend follow-up: place the line by percentage, and test it at a non-16 px root size. |
| 6 | Frontend (b) | Minor (focus) | A live refetch that removes a focused "Open lesson" link, in a Students row or a card tile that stays, leaves focus on the body (`StudentsPage.tsx:377-384`, `CardTiles.tsx:43-45`). No specification names a target. | Frontend follow-up: move focus to the row's name link or the card's heading, with the rule added to `pages.md` (owner wording). |
| 7 | Frontend (b) | Minor (focus) | The Groups list does not apply the shared rule for a removed focused row, although `pages.md` (Groups, live updates) and R16's task plan say it does: `GroupsPage.tsx` never calls `useFocusAfterRemovedRow`. The gap predates R16, but R16's search makes it easier to reach. | Frontend follow-up with a component test. |
| 8 | Frontend (b) | Minor (records) | The approved task plans of R4a, R5a, R6a-api, R6a-ui and R6b are not in the repository, though `ui-rework.md:343-345` cites them. | Records follow-up: add them from the coordinator's records, or state where each approval is recorded. |
| 9 | Security (agent configuration) | Minor (T-41) | The lint does not confine the controlled `MediaCapture` of `fakeMediaCapture.ts` to the two files that `AGENTS.md` and ADR-0009 item 17 allow: its import refusal covers only `src/**/*.test.{ts,tsx}` (`eslint.config.ts:587-601`), so a non-test helper could import it. Today's imports comply. | Tooling follow-up: refuse the import everywhere except the two files. |
| 10 | Security (agent configuration) | Minor | Rule 4 of the redesign rows (`ui-rework.md:182`) names only RM, RM2, RS-sidebar-toggle and RS-demo-feedback as agent-configuration commits. R1b and R9 also change `AGENTS.md` or ADR-0009 (items 16 and 17) and the lint configuration. | Records follow-up: name them in the rule (owner approval of the plan wording). |
| 11 | Tooling; security (agent configuration); frontend (a), (b); backend | Minor (records) | Entries of the redesign rows carry the sub-slice value `FIN`. These are the limitations at lines 189, 190, 192–196 and 198–200, and the gate rows at lines 268, 271–273, 284–287 and 290–292; all should say `UI`. The entries at lines 167–170, 191, 197 and 224 belong to no redesign row: their changes are in the task bank stage's list, so they should say `BANK`. | Records follow-up: relabel them. |
| 12 | Tooling | Minor (unverified) | The local gates of R0 (`3743ebb6`, 644.3 s), R3a (`92cff97b`, 708.3 s) and R3b (`b97b23fe`, 736.1 s) took 600 s or more after the 720 s allowance ended with `f1d6df5` (recorded by `523b7ee4`). No owner answer was recorded. | Accepted by the owner retroactively on 2026-12-04. The records follow-up records the acceptance next to these gates. |
| 13 | Tooling | Minor | The helpers `isLive` and `isCancelled` (`LeadLesson.tsx:55,69`, `TodayLessons.tsx:13,66`, `LessonParts.tsx:30,34`) exist only so the class check stops seeing a pattern. `AGENTS.md` forbids that. R1b has since fixed the check's class collector. | Frontend follow-up: inline them again. |
| 14 | Tooling | Minor | The stale exception `pendingInR3 = ['src/features/messages/Quote.tsx']` remains (`check-tailwind-classes.ts:41`). `Quote.tsx:92` still underlines at rest, and `tokens.md:161` still says "left to R3". | Frontend follow-up: remove the underline and the exception, and fix `tokens.md`. |
| 15 | Frontend (c) | Minor | The lobby listens only for `devicechange` (`mediaPreview.ts:206-209`). A track that ends during a check, because access was revoked or the camera unplugged, leaves the state `active`: a frozen preview, a stale meter, no "Check again", and a camera choice naming a missing device (`LessonLobby.tsx:50,168`). | Frontend follow-up: fail the check on the track's `ended` event, with a test through the controlled `MediaCapture`. |
| 16 | Frontend (c) | Minor (test) | `AddBlockChoices.test.tsx:58` ("at 100 blocks a press on a type inserts nothing") passes `unavailable={true}` directly. The 100-block rule (`BuilderPage.tsx:801`) is not tested for the add bar. | Frontend follow-up: a test through `BuilderPage`. |
| 17 | Frontend (c) | Minor (pre-existing, `9c063a8d`) | `BlockCard.tsx:740-751` cancels every `dragover` and `drop` without checking for `application/x-ovc-block`. `BuilderPage.tsx:609-624` never clears the dragged block on `dragend`. A cancelled block drag followed by an external drop moves the block and autosaves, and native text drops into fields are blocked. | Frontend follow-up. |
| 18 | Rendered | Minor | Settings › My data at 1280 px keeps its long explanation in the 240 px label column (`SettingsRow.tsx:69-80`, `SettingsSection fullWidth`). | Frontend follow-up. |
| 19 | Rendered | Minor | At 360 px the Students tab row wraps, with "Архив 0" alone on a second line, and names are cut at about 137 px. | Frontend follow-up. |
| 20 | Rendered; frontend (a) | Minor | Students controls: at 1024 px with the rail they take three rows and leave 382 px empty left of the search; at 1280 px, two rows; at 1427 and 1440 px, one row with the search shrunk to 162 and 175 px. This re-measures limitation line 207 after R14. | Frontend follow-up in the task bank stage, as the owner decided on 2026-12-04; it also resolves limitation line 207. |
| 21 | Rendered | Minor (specification) | The builder's add-block bar sticks to the window bottom from 1024 px, as R13's plan and the code do, but `pages.md:357` only says it "follows the last block". A focused field is scrolled above the bar, so focus is not hidden. | Records follow-up: name the sticky behaviour in `pages.md` (owner wording). |

**Nits kept by this record:**

- **Backend:** two transactions for the next and current lesson on the Students list (`tutoring_routes.go:375-386`); `PeerReadSeqs` run and discarded on every student export page (`chat.go:241`, `student_views.go:251`); repository types reaching the router; an assertion in Arrange (`students_summary_test.go:163-170`).
- **Frontend (a):** `dir="ltr"` instead of `dir="auto"` on preview text (`ChannelList.tsx:305`); limitation line 205 cites a test that R18 renamed; the presence revision costs O(rows × pages × items) per render.
- **Frontend (b):** "99+" shown for exactly 99 (`StudentsPage.tsx:412`).
- **Frontend (c):** the test hold `holdTheFolderRefetch` has no deadline of its own (from `e189ec6a`); the Create menu's group captions are not tied to their items; `ThemeSwitch` does not follow other tabs.
- **Security (agent configuration):** R9's sentence in `AGENTS.md` has no decision date; R15 and R16 changed their own rows with no revision line, covered by their approved task plans.
- **Security (rendering):** R11's research lists BigBlueButton overrides that `realtime-and-video.md:566` later forbids (needs a dated addendum); RP's prototypes load web fonts from a third-party host (not served; record this or self-host them).
- **Tooling:** R9's lint exemption for its own configuration file has no recorded reason in `docs/development.md`; the decision in gate row line 290 names candidate r14 on `ac92df48`, while the gated candidate was r16 `78aed720` on `5d353174`.
- **Rendered:**
  - the browser's native search-clear glyph in Groups and Students;
  - the lead lesson's time shown twice;
  - an empty Groups status column and a repeated "Следующий урок";
  - message menu items drawn as bordered buttons;
  - a bare `/settings` marks Settings current;
  - `/login`'s header link has no `aria-current`;
  - the student Home tutor switch wraps at 360 px;
  - long folder names wrap in the Library.

## Known-limitations entries and their resolution

The entries of the redesign rows, by their line in `slice-10-known-limitations.md` at `c3a32783`, with the reviewers' recommendations. The owner accepted this list on 2026-12-04, with the corrected sub-slice labels of finding 11.

- **Close as fixed:**
  - 191, fixed by R4b;
  - 193, fixed by `a16460ff`;
  - 196, fixed by `2fd18517`;
  - 204, fixed by `min-w-0` on the audience fieldsets;
  - 205, fixed; its test reference is updated by the records follow-up;
  - 206;
  - 210, fixed by R15, which removed the Unread chip; the rendered review confirmed the filters at 280 px in Russian;
  - 167, fixed by `d9878c94`; 168, fixed by `67d29521`; 169, fixed by `833d99d0` (its sibling's 200 ms budget is to watch);
  - 224, fixed by `8ca80f35`;
  - 268, fixed by R2b.
- **Accepted by the owner on 2026-12-04:**
  - 149 and 190;
  - 201, after the rendered recheck above;
  - 208, revisit at the next jsdom upgrade;
  - 209, already accepted by the owner;
  - 212 and 213, T-41 residuals decided with ADR-0009 item 17; 213 is extended by finding 9 until it is fixed;
  - 215;
  - 219 and 220.
- **Carry:**
  - 150 into the phone stage (`PHONE`);
  - 189 into the task bank stage's frontend follow-up, as a test of Today's focus move after an early Dismiss;
  - 192, 194, 195, 198, 202, 203 and 218 into FIN, as they say;
  - 199 and 200 into FIN, as they say, after a rendered recheck, since R19 changed the Library's width (unverified);
  - 207 into the task bank stage's frontend follow-up, with finding 20;
  - 216 and 217 into the remote activation, as they say;
  - 211 and 214, R9's manual checks in real browsers, into 10.5, before the pilot, as the owner decided on 2026-12-04.
- **Line 197.** It is accurate, but its change `2fd18517` is not a redesign row, so it is relabelled `BANK` and stays carried.
- **Gate rows** 268, 271–273, 284–287, 290–292, 296 and 302:
  - Their order, attempt counts, approvals and tested trees match the gate records.
  - 296 and 302 comply in full and are accepted.
  - The other eleven lack their recorded lines (finding 2), are accepted by the owner as a recording deviation, and are relabelled (finding 11). Lines 271–273 record the owner's one-time exceptions of 2026-11-28, which waived after-fix evidence. Security (agent configuration) recommends that T-41 list them.
  - Line 273's postscript is accurate, and finding 13 is carried into the task bank stage.

## Gate record

The tooling reviewer read the gate attempts of all 49 redesign commits:

- Every redesign commit merged on a passing gate whose tested tree equals the merged tree. The 12 early ones were local gates on 2026-11-27; the rest ran in CI.
- Each failed gate has its row in the change's own commit, before the next gate.
- Reruns, the caps and attempt counts match ADR-0018.
- No check was weakened without an owner decision. The rule changes of R2a, R1b, R4a, R6b, R9 and R15 tighten checks or are recorded exceptions.
- The entry bundle was 184.7 of 185.0 KB at R15. Its value at `c3a32783` is unverified: it is in CI run 47210968693's `check:bundle` line.

**The recorded local full gate of this slice review** ran on 2026-12-04, by the owner's decision of that day, as the local full gate of the polish change `fix/messages-gutter-image-button` (candidate `97f9e8fb`, base `6d149fbf`, tested tree `0e3714df19adbe3eb1a20b3132af3bb4eef5b3f3`), run by the owner with `main`'s `tools/merge-gate.sh`, as [ADR-0018](../../docs/decisions/0018-targeted-checks-and-merge-gate.md#ci-as-the-merge-gate) requires. It failed three times; the end lines below are quoted from the merge gate's log, and the failing lines from the logs named with their SHA-256:

1. **Attempt 1, an infrastructure error.** The worktree had no `bin/`, so `tools/check-tool-binaries.sh` failed in the `pre` phase and no check ran. The gate started on battery power.
   - `gate start: power: battery; load: 1.11 1.59 1.53; other containers: 0`
   - `time=2026-12-04T12:41:58Z base=6d149fbfbc29473fafbd2d8f9e8e3b8944a51e87 tree=0e3714df19adbe3eb1a20b3132af3bb4eef5b3f3 checks=full scope=full result=failed wall=2.1 phases=pre:0.9`
2. **Attempt 2, an infrastructure error.** The worktree had no environment files, so the storage tests refused to run. Four packages failed with 1192 failing test lines, all from the missing storage settings: `ovc/backend/cmd/internal/startup`, `ovc/backend/internal/adapters/storage`, `ovc/backend/internal/api` and `ovc/backend/internal/services/files`. Every other check passed. The owner then copied the owner's environment files into the worktree and approved the rerun by a multiple-choice question on 2026-12-04.
   - Lane A's log, SHA-256 `b35acd2a6d190517ea1c2d601b07849c3705016c299738901b3d1d85a99c78db`, line 2: `panic: OVC_DEV_STORAGE_ACCESS_KEY: and OVC_DEV_STORAGE_SECRET_KEY are required to run the storage tests; run them through tools/dev-env.sh`
   - `time=2026-12-04T12:49:06Z base=6d149fbfbc29473fafbd2d8f9e8e3b8944a51e87 tree=0e3714df19adbe3eb1a20b3132af3bb4eef5b3f3 checks=full scope=full result=failed wall=225.1 phases=pre:0.2,ABC:223.4`
3. **Attempt 3, the end-to-end tests under overload.** Lanes `pre`, A, B and C passed. The end-to-end tests failed in 521.4 s with 10 failed, 5 interrupted, 493 not run and 3383 passed, while the load rose from 3.34 at the start to 18.41 at the end. Eight of the failures are WebKit focus assertions, in `accessibility.spec.ts:757`, `:797`, `:835` and `:846`, `desktop-layout.spec.ts:134`, `:1415` and `:2286`, and `schedule.spec.ts:1774`; the others are `[chromium] students.spec.ts:1180` and `[firefox-4] lesson-lobby.spec.ts:179`. The five interrupted tests are WebKit tests in `groups.spec.ts`.
   - The end-to-end log, SHA-256 `d30dd7f3884a1c62cad1c023b8c904fbc394c7ad72258fb1a89d4bcde55b3f0f`, lines 3946, 3957, 3963 and 3964: `10 failed`, `5 interrupted`, `493 did not run`, `3383 passed (8.7m)`
   - `gate phase e2e end: load: 18.41 16.53 11.68`
   - `time=2026-12-04T13:12:16Z base=6d149fbfbc29473fafbd2d8f9e8e3b8944a51e87 tree=0e3714df19adbe3eb1a20b3132af3bb4eef5b3f3 checks=full scope=full result=failed wall=798.9 phases=pre:0.3,ABC:275.5,e2e:521.4`

The owner decided on 2026-12-04, by a multiple-choice question, to gate the polish change in CI instead (run 47341619320), and accepted as a deviation that the slice review's local full gate is recorded as run with its end-to-end tests failing under the laptop's overload. The polish change's own rows for these failed gates belong to that change. CI run 47341619320 failed on a test outside the change: `[chromium] schedule.spec.ts:802:5` ("pressing in the quick create title and releasing outside keeps it open", `toBeFocused` reported "inactive") in job e2e (3); its logs archive has SHA-256 `6fc5bd0ecca39ce184d2dd0556111985a66d123051414b7caecc081f241593e4`. The declared rerun 47343440179, for a flaky test outside the change, passed on the same tested tree `0e3714df` in 579 s of execution and 4 s of queue, and the polish change merged at `97f9e8fb`.

## Threats examined

- **Examined, with findings:**
  - T-41: findings 2, 9, 10 and 12, and lines 212, 213 and 271–273. Findings 2 and 12 are resolved by the owner's acceptance.
- **Examined, not weakened:**
  - T-49: the gate runs that answer 404 were removed by the owner, not by an agent's token (finding 2).
- **Examined, not affected or not weakened:**
  - T-5, T-6, T-9, T-14, T-18, T-20, T-21, T-28, T-29, T-30, T-37, T-44, T-48.
  - R9's local capture stays in the browser.
  - R10's `next` is honoured only at `/login`.
  - The browser storage keys hold no account data.
- **Not affected:**
  - T-3, T-7, T-8, T-10, T-11, T-16, T-19, T-25, T-27, T-34, T-39.
  - No redesign commit changes a dependency, `.claude/settings.json`, the hooks or `.github/`.
  - R11 proposes no transfer abroad.
- **Unverified:**
  - whether the planned readiness security reviewers of R1b and R9 ran, since no record names them.

## Owner decisions

The owner answered on 2026-12-04:

- **The runs that answer 404 (finding 2):** the owner deleted the old runs or recreated the repository; no agent deleted them. Every `gate.yml` run before 2026-12-01 18:52 UTC is gone, the oldest listed is 46719892183, and 125 remain.
- **The gate rows at lines 268, 271–273, 284–287, 290, 291 and 292 (finding 2):** accepted as a recording deviation, paraphrased with no verbatim lines or log SHA-256, and no longer verifiable.
- **The local gates of R0, R3a and R3b (finding 12):** 644.3, 708.3 and 736.1 s after the 720 s allowance ended, accepted retroactively.
- **R9's manual camera and microphone checks in real browsers (lines 211 and 214):** carried into 10.5, before the pilot.
- **The known-limitations entries:** the list above is accepted with the corrected sub-slice labels of finding 11, and the minor findings become follow-ups of the task bank stage.
- **The Students controls (finding 20):** fixed in the task bank stage's frontend follow-up.
- **The recorded local full gate of this slice review:** it runs as the gate of the polish change `fix/messages-gutter-image-button`. After it failed three times, the owner decided on 2026-12-04 to gate that change in CI instead, and accepted the local full gate as run with its end-to-end tests failing under the laptop's overload (see Gate record).

No owner question of this review remains open.

## Carried work

Each follow-up below goes to the task bank stage's list, and each names the findings of this review it resolves:

- **A frontend follow-up:** findings 1, 5, 6, 7 and 13 to 20, the test of limitation line 189, and limitation line 207.
- **A backend follow-up:** findings 3 and 4.
- **A tooling follow-up:** finding 9.
- **A records follow-up:** the owner's decisions on findings 2 and 12 in their rows, findings 8, 10, 11 and 21's wording; the test reference of line 205; the owner's decisions on lines 207, 211 and 214; and a reference to the recorded local full gate's merge report.

## Closing record

This record closes the interface rework stage once the review is resolved, its owner questions having been answered on 2026-12-04: each finding fixed in its follow-up, accepted by the owner, or carried into a named later sub-slice. It replaces the first record's former statement that the stage closed after that review's follow-ups. The first review's record (`c3a32783`), this record and the follow-ups of both reviews go to the task bank stage's list. The task bank stage's record lists the commits this record sends to it, and maps every commit on `main` after `c3a32783`.
