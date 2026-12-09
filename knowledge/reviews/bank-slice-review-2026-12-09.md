# Task bank stage (BANK) slice review

Status: review run on 2026-12-09; the owner answered every question below on 2026-12-09, choosing option A each time (see Owner decisions taken during the review). This is the slice review and closing record of slice 10's task bank stage, row BX of the [task bank stage plan](../plans/task-bank.md#7-changes-in-order). This record and the follow-ups of its review go to the finance stage's list, as section 2 of the [finance stage plan](../plans/fin.md) states. Agent record, pending owner review.

## What this review is

The slice review of the task bank stage under every slice review rule of `AGENTS.md` and [ovc-verify](../../.claude/skills/ovc-verify/SKILL.md). Its scope is the stage's own list: the commits that the interface rework stage's supplementary review record ([RX](slice-10-ui-redesign-slice-review.md)) sent to `BANK`, and every commit on `main` after RX's start commit up to this review's start commit. RX reviewed the commits it sent here only where they met a redesign commit, so this review is their first slice review.

- **Start commit:** `cfed0e50` ("Keep an empty bank's notice on the task bank page, dimmed and inert, until the other bank's search settles"), `main` when the reviewers started on 2026-12-09. Every row of section 7 of the stage plan except B7 had merged before it, and so had the rewording of section 2 of `fin.md` (`b35f011e`), the precondition of row BX.
- **Out of scope:** B7, the import of the institute's tasks, an operator action that waits for the lawyer's opinion.
- **Tier and trigger:** slice tier, security trigger met (B1, B2, B3a to B6 touch authorization, answer-key visibility, uploads and downloads, `ovc-admin` and agent configuration; many commits sent by RX change agent configuration and verification policy). The scope holds one light commit, `73a0983f`.

## Scope

152 commits (`git rev-list db28015..cfed0e50` less the 51 commits that RX's record maps to `UI` and `FIN`), all in the task bank stage's list.

### The commits RX's record sent to BANK

RX's record maps these 79 commits to `BANK`, among them the first `UI` review's follow-ups, the gate speed-up `f1d6df5a` (placed in this stage by `8eff3e04`), the ADR-0018 rewording `8eff3e04` and the first `UI` review's record `c3a32783`. This record lists each once.

| # | Commit | Subject | List | Reason |
|---|---|---|---|---|
| 1 | `dacd4e0a` | Record the interface rework stage's slow gates, the temporary 720 s allowance and the one-Act test rule | BANK | Sent by RX's record: First review's follow-up |
| 2 | `4de0ac48` | Require a reference study and a rendered-screen review for UI work | BANK | Sent by RX's record: No list |
| 3 | `60edbaa1` | Deny the design plugins' remote MCP tools in the project settings | BANK | Sent by RX's record: No list |
| 4 | `512765dc` | Record a benchmark audit of OVC's screens and the owner's choices on it | BANK | Sent by RX's record: No list |
| 5 | `a563aa3c` | Signal pin changes as their own channel_pin kind and fix the interface rework stage's frontend review findings | BANK | Sent by RX's record: First review's follow-up |
| 6 | `f1d6df5a` | Bring the merge gate under 600 s by consolidating end-to-end tests | BANK | Sent by RX's record: First review's follow-up (gate speed-up) |
| 7 | `523b7ee4` | Record the end of the temporary 720 s gate allowance and the owner-ratified idle-machine breaches | BANK | Sent by RX's record: No list |
| 8 | `63dd135b` | Close a socket whose write passes its deadline with 4429 before dropping the connection | BANK | Sent by RX's record: No list |
| 9 | `fc45cb29` | Fail a failed export publication at once, log a purge's unpin after commit and withdraw the exports of a former member's readers | BANK | Sent by RX's record: First review's follow-up |
| 10 | `db8edadc` | Log a client-cancelled request as aborted instead of as a server error | BANK | Sent by RX's record: First review's follow-up |
| 11 | `a50faa4c` | Record the notifications rethink analysis and the owner's decision to replace the bell | BANK | Sent by RX's record: No list |
| 12 | `46a381db` | Fix the notifications rethink analysis's list spacing and record the merge of its failed gate | BANK | Sent by RX's record: No list |
| 13 | `7fe8b0c7` | Propose running the merge gate off the laptop, with research on hosted CI options and the owner's preference for GitHub | BANK | Sent by RX's record: No list |
| 14 | `db0e2497` | Add recent updates, the moved mark, cancelled lessons on Home and the join-request count | BANK | Sent by RX's record: No list |
| 15 | `74375b3e` | Adopt GitHub hosting with a shadow CI on GitHub-hosted runners | BANK | Sent by RX's record: No list |
| 16 | `a76ee13c` | Make the CI run the merge gate, with the local gate as a recorded fallback | BANK | Sent by RX's record: No list |
| 17 | `ad54533b` | Build the listener on Linux and pass the checks on Ubuntu runners | BANK | Sent by RX's record: No list |
| 18 | `08a1c2ee` | Record the owner's removal of git ask rules and narrow what agents run without asking | BANK | Sent by RX's record: No list |
| 19 | `78cbb8f9` | Refuse instead of asking the owner in the guard hook and the settings | BANK | Sent by RX's record: No list |
| 20 | `86fc4e7c` | Keep the chat filters on one horizontally scrolling line with the pressed filter in view | BANK | Sent by RX's record: No list |
| 21 | `3fd3ceed` | Merge passing CI gates without asking and rerun once after a defect outside the change | BANK | Sent by RX's record: No list |
| 22 | `868bfdd5` | Hand focus to the replacement of a row removed while its dialog is open | BANK | Sent by RX's record: No list |
| 23 | `a7f3d639` | Keep the Messages composer in view from 768 px and name the tutor once in a student's group row | BANK | Sent by RX's record: No list |
| 24 | `b6e586b7` | Keep the clicked row stale in the refused unblock tests | BANK | Sent by RX's record: No list |
| 25 | `2868b9c2` | Rerun once without asking when only tests outside the change fail | BANK | Sent by RX's record: No list |
| 26 | `90731a75` | Report the room's state when the restart test misses its in-another-tab notice | BANK | Sent by RX's record: No list |
| 27 | `d4ce83af` | Replace the notification bell with recent updates, lesson marks and the Students count | BANK | Sent by RX's record: No list |
| 28 | `d0b056e7` | Gate again without asking after a check-only failure fixed in the named lines | BANK | Sent by RX's record: No list |
| 29 | `026b3b03` | Wait for the chat's read write before Back in the 360 px messages tests | BANK | Sent by RX's record: No list |
| 30 | `1d9cbb61` | Remove the notification list routes and in-app action rows | BANK | Sent by RX's record: No list |
| 31 | `9a76707a` | Give the stalled-write tests a 4 KiB server send buffer | BANK | Sent by RX's record: No list |
| 32 | `d68b6353` | Widen the check-only rule to outside flaky tests and formatter output | BANK | Sent by RX's record: No list |
| 33 | `fe5a2ccd` | Keep the stalled-write floods below the realtime queue bound | BANK | Sent by RX's record: No list |
| 34 | `488c5f5c` | Revoke the session while the lesson admission waits on its write counter | BANK | Sent by RX's record: No list |
| 35 | `2b2f2833` | Report the page when the held-join sign-out test misses the sign-in form | BANK | Sent by RX's record: No list |
| 36 | `8a6324a8` | Move show-more focus even when the next page answers before a render | BANK | Sent by RX's record: No list |
| 37 | `e5a75e15` | Name the failing requests in two flaky end-to-end tests | BANK | Sent by RX's record: No list |
| 38 | `9ba5c5fb` | Focus a deleted message only after its confirmation dialog has closed | BANK | Sent by RX's record: No list |
| 39 | `ac92df48` | Focus the decline notice when the same update empties the request list | BANK | Sent by RX's record: No list |
| 40 | `5d353174` | Keep end-to-end saves of one item within the frozen clock's save windows | BANK | Sent by RX's record: No list |
| 41 | `da370982` | Run every merge-gate.sh call of the gate workflow without GOTOOLCHAIN | BANK | Sent by RX's record: No list |
| 42 | `c4d17130` | Wait for the Profile page before leaving it in the export-ready My data test | BANK | Sent by RX's record: No list |
| 43 | `02de3b03` | Let the Students page settle before the group texts test leaves it | BANK | Sent by RX's record: No list |
| 44 | `c8d8932c` | Name the undeclared error answers of a declared-failure phase | BANK | Sent by RX's record: No list |
| 45 | `180fba1a` | Load the sign-in page's module before signing out, so signing out fetches no code | BANK | Sent by RX's record: No list |
| 46 | `76c133be` | Let the Students page settle before the group filter test changes the filter | BANK | Sent by RX's record: No list |
| 47 | `db7725c9` | Keep timestamps from matching the answer-key sentinel in the assignment tests | BANK | Sent by RX's record: No list |
| 48 | `e54b3ad2` | Record the lesson room restart tests' reads, answers and frames, and print them when one fails | BANK | Sent by RX's record: No list |
| 49 | `f50b1aa5` | Give the purge and cleanup services the tests build the harness's field cipher and keys | BANK | Sent by RX's record: No list |
| 50 | `d9878c94` | Keep the cleanup busy with a later account so the confirmation takes the newcomer's row first | BANK | Sent by RX's record: No list |
| 51 | `c6b1ad08` | Let the assignment page settle after the socket is ready before the assignment tests answer | BANK | Sent by RX's record: No list |
| 52 | `67d29521` | Wait for the cancelled cleanup's connection to leave the pool before the recovery cancellation test asserts | BANK | Sent by RX's record: No list |
| 53 | `df5c181c` | Separate classes from template expressions and refuse class text joined to an expression in the class check | BANK | Sent by RX's record: No list |
| 54 | `833d99d0` | Give the upload cleanup timeout test a settlement budget that covers the steps before the held Complete | BANK | Sent by RX's record: No list |
| 55 | `2fd18517` | Hand the heading focus over when a page's feature texts arrive, through one shared loading page | BANK | Sent by RX's record: No list |
| 56 | `47427a57` | Keep a listen-only record of clicks, changes and template saves in pilot-2 step 5 and print it when the step fails | BANK | Sent by RX's record: No list |
| 57 | `a16460ff` | Keep a live lesson on the student's Home for up to the end grace past its scheduled end | BANK | Sent by RX's record: No list |
| 58 | `903593e3` | Keep BigBlueButton live captions off so no participant's speech reaches a cloud speech recognition service | BANK | Sent by RX's record: No list |
| 59 | `b9930aa9` | Remove tutor CRM research facts taken from paths its robots.txt disallows, and the references that relied on them | BANK | Sent by RX's record: No list |
| 60 | `9d778539` | Update react-router, cross-spawn, minimatch and ws for the advisories of 2026-12-01 | BANK | Sent by RX's record: No list |
| 61 | `b758c547` | Flood each stalled-write test socket once instead of in delivered chunks | BANK | Sent by RX's record: No list |
| 62 | `aa346e5a` | Keep the builder's material block at its height when a save brings the material's download address | BANK | Sent by RX's record: No list |
| 63 | `260c2d87` | Propose a shared task bank imported by the operator and tutors' own banks | BANK | Sent by RX's record: No list |
| 64 | `3010657f` | Insert the task bank stage between the interface rework and finance stages | BANK | Sent by RX's record: No list |
| 65 | `f25a6a56` | Warm the linter once before every ESLint rule test | BANK | Sent by RX's record: No list |
| 66 | `2cbbc3ff` | Move the join-request texts into a lazy feature section | BANK | Sent by RX's record: No list |
| 67 | `0e6cfc66` | Run the realtime backpressure tests' stalled sockets over net.Pipe | BANK | Sent by RX's record: No list |
| 68 | `2156feef` | Check out the candidate with its full history in frontend-checks | BANK | Sent by RX's record: No list |
| 69 | `90a958f6` | Navigate after React's effects pass so redirects call flushSync outside it | BANK | Sent by RX's record: No list |
| 70 | `937a2445` | Update the documentation tools' dompurify to 3.5.0 to clear GHSA-qm7q-q8h9-jg8q | BANK | Sent by RX's record: No list |
| 71 | `8ca80f35` | Count only the current document's reads as pending in the layout sweeps | BANK | Sent by RX's record: No list |
| 72 | `7d05f476` | Add a light verification tier for style and text changes, narrow the reference study to layout changes, and narrow the security reviewer until the pre-release period ends | BANK | Sent by RX's record: No list |
| 73 | `6d5b1095` | Bound the CI runner's Ubuntu package download and retry it once from a fallback mirror | BANK | Sent by RX's record: No list |
| 74 | `8a62eef0` | Fix the WebKit flakes of Today's attention focus and the deleted builder template, and name page errors in the diagnostics failure | BANK | Sent by RX's record: No list |
| 75 | `db250555` | Add stacked merge gates and declared reruns until the pre-release period ends | BANK | Sent by RX's record: No list |
| 76 | `e189ec6a` | Hold the builder breadcrumbs' folder refetch in the test of a template deleted elsewhere | BANK | Sent by RX's record: No list |
| 77 | `3408e632` | Record the measurement of the bounded Ubuntu package download and its harness exception | BANK | Sent by RX's record: No list |
| 78 | `8eff3e04` | Place the gate speed-up in the task bank stage's scope in ADR-0018 | BANK | Sent by RX's record: No list |
| 79 | `c3a32783` | Record the interface rework stage's first slice review | BANK | Sent by RX's record: The first review's record |

### The commits after RX's start commit

The 73 commits of `git rev-list c3a32783..cfed0e50` (no merge commits). The stage's rows are B0 to B6; "No list" marks a commit in no list, which joins the earliest sub-slice whose slice review had not started, this one. `0f8a48aa` changes the finance stage's task plans but is no row of that stage, whose list names rows F1a to F12 and, from this review on, the commits after this review's start commit.

| # | Commit | Subject | List | Row or reason |
|---|---|---|---|---|
| 1 | `cff68056` | Refit the Messages composer when the field's own width changes | BANK | No list (Messages composer refit) |
| 2 | `6d149fbf` | Record the supplementary slice review of the visual redesign and close the interface rework stage | BANK | RX's record, the interface rework stage's closing record |
| 3 | `97f9e8fb` | Narrow the Messages gutter to 24 px on computers and give quiet and menu buttons a visible hover and pressed fill | BANK | No list (the polish change that carried RX's recorded local full gate) |
| 4 | `9dd062f4` | Accept WebKit's notice of a fetch cancelled by a navigation in the e2e diagnostics | BANK | No list |
| 5 | `4b3b1f0d` | Relabel slice 10's known limitations, record the owner's decisions and local full gate of the redesign's slice review, and add four redesign task plans | BANK | RX's records follow-up |
| 6 | `fd08d674` | Refuse the controlled capture outside its two tests and drop the redesign's stale class-check exemptions | BANK | RX's tooling and frontend follow-up (findings 9, 13, 14) |
| 7 | `958f03b3` | Cap the composer chips at two scrolling rows, keep the week grid at its hour labels, fail the device check on an ended track and take only block drops in the builder | BANK | RX's frontend follow-up (findings 1, 5, 15, 16, 17) |
| 8 | `d5c1f103` | Keep focus when a live refetch removes Open lesson or a Groups row, and rearrange the Students controls and full-width Settings sections | BANK | RX's frontend follow-up (findings 6, 7, 18, 19, 20) |
| 9 | `bf1d61f0` | Plan the task bank stage of slice 10 from proposal 0009 | BANK | B0 |
| 10 | `318a0ef1` | Study how comparable products present a task bank page, for the task bank stage | BANK | BR1 |
| 11 | `b66a49fb` | Study how comparable products present a task basket and variant building, for the task bank stage | BANK | BR2 |
| 12 | `7e4ffc7a` | Study how comparable products edit bank tasks and save questions to a bank, for the task bank stage | BANK | BR3 |
| 13 | `20f9aef7` | Study how comparable products pick bank tasks inside an editor and warn before publishing, for the task bank stage | BANK | BR4 |
| 14 | `be71bbfc` | Update cross-spawn to 7.1.2 for GHSA-w3gc-668g-rf8f | BANK | No list (dependency advisory) |
| 15 | `842da43a` | Record the task bank decision, its requirements and threats, and the bank's signed-address and authorization rules | BANK | B1 |
| 16 | `b3752491` | Let agents run the documentation check locally before pushing a Markdown change | BANK | No list |
| 17 | `35fd9941` | Name R1b and R9 in the redesign review's agent configuration rule and describe the builder's sticky Add block bar | BANK | RX's records follow-up (findings 10, 21) |
| 18 | `a7a62923` | Match a live group lesson on its frozen roster and index a card's open lessons for the Students list | BANK | RX's backend follow-up (findings 3, 4) |
| 19 | `2846a223` | Specify the task bank's data, routes, files, operator commands and screens, and extend the search lock exception to the bank | BANK | B2 |
| 20 | `325f1029` | Accept the browser's own favicon read in the lobby device check test | BANK | No list |
| 21 | `992701ce` | Order a sibling tab's socket refresh after another tab's sign-out | BANK | No list |
| 22 | `7dec25c8` | Add the own task bank: taxonomy tables, own tasks with their routes, downloads, shared library limits, export and purge | BANK | B3a |
| 23 | `df66bf6d` | Plan B3c, the task bank's source links, copies, basket and variants, and split its stage-plan row into B3c-a and B3c-b | BANK | B0's plan revision (B3c task plan, row split) |
| 24 | `46727e55` | Plan B4, the task bank's operator tooling, and split its stage-plan row into B4-a and B4-b | BANK | B0's plan revision (B4 task plan, row split) |
| 25 | `8cc8bc03` | Move the minimatch@10 override to 11.0.10 for GHSA-3924-r96c-gp9w | BANK | No list (dependency advisory) |
| 26 | `fd668af4` | Add the shared task bank's reads, search over both banks with its bounds, Check, Solution and shared task downloads | BANK | B3b |
| 27 | `46bc8e07` | Put the task bank's search field and Show button on a fixed first row above the filter selects | BANK | No list (bank page design) |
| 28 | `472d3a48` | Plan B5a, the task bank's shared and own bank pages and own-bank task editor, with the owner's chosen layouts | BANK | B0's plan revision (B5a task plan) |
| 29 | `b35f011e` | Name the task bank stage as the finance stage's predecessor in the finance plan | BANK | The stage insertion's follow-up (section 2 of `fin.md`) |
| 30 | `0ea6620b` | Draw the lesson lobby's device select with the shared chevron and refuse native select arrows in a test | BANK | No list |
| 31 | `0f8a48aa` | Record the owner's chosen layouts for the finance stage's screens in their task plans | BANK | No list (finance task plans' layouts; not a FIN row) |
| 32 | `1800abcd` | Release each api test server's handler when its test ends and stop the api tests past a 2 GiB live heap | BANK | No list |
| 33 | `07819a67` | Link bank copies to their shared sources and copy shared and own tasks into templates and the own bank | BANK | B3c-a |
| 34 | `bdc55bed` | Add the task bank's operator import, publication, taxonomy and exam-structure commands with the worker's picture move | BANK | B4-a |
| 35 | `7a312a8e` | Keep a server-side basket of bank tasks and build template variants from it, by draw or as a full exam variant | BANK | B3c-b |
| 36 | `fa1f8088` | Add the shared and own task bank pages with Check and Solution, and the own-bank task editor | BANK | B5a |
| 37 | `ee6cf3c9` | Take shared bank tasks down and restore them through ovc-admin, replacing every linked copy with a notice on a legal takedown | BANK | B4-b |
| 38 | `826e6b05` | Add the task bank's collect actions, the selection page with its variant dialog, Save to bank in the builder and the Issue page's warning about copied answers | BANK | B5b |
| 39 | `bffc9b93` | Add the builder's task bank sheet with its entry in the add bar, and keep the bank link of a duplicated linked block | BANK | B6 |
| 40 | `73a0983f` | Centre the tutor's name on the avatar in the student's tutor tables | BANK | No list |
| 41 | `b454c017` | Draw the Students section as one person and Groups as three people | BANK | No list |
| 42 | `cdf762d2` | Mark choice options on the review page with coloured circles and squares instead of words | BANK | No list |
| 43 | `85ae85e4` | Show Move up and Move down as square arrow icon buttons in the builder and the bank basket | BANK | No list |
| 44 | `46808c2a` | Narrow the sidebar's default to 208 px and the signed-in page padding to 32 px on computers | BANK | No list |
| 45 | `ed32b4e1` | Draw every close control as one red square close button and move the More sheet's and the phone preview's Close to their header | BANK | No list |
| 46 | `1b9d7d95` | Drag builder blocks and basket entries by the pointer with a lifted card, a landing placeholder and edge autoscroll | BANK | No list |
| 47 | `04175324` | Show the Issue page as four numbered steps with a summary beside them | BANK | No list |
| 48 | `33473510` | Keep the previous bank's list on the task bank page, dimmed and inert, until the other bank's search settles | BANK | No list |
| 49 | `62e2b1dd` | Draw the schedule's now-line only across today's column in the week view | BANK | No list |
| 50 | `81a91451` | Wait for in-flight loads before two flaky reload tests, and mark the builder busy while its bank texts load | BANK | No list |
| 51 | `57628a02` | Give button labels their own text-button type token | BANK | No list |
| 52 | `21752ddb` | Wrap past tutors' names by words on phones by moving the end date under the name | BANK | No list |
| 53 | `5f58fc08` | Show New task as five numbered steps with a summary beside them | BANK | No list |
| 54 | `d55bced2` | Keep task pictures in proportion when their height is capped | BANK | No list |
| 55 | `39d5e80c` | Show the builder's save state and readiness pill beside its heading, with Preview and Issue at the header's end | BANK | No list |
| 56 | `702d08f0` | Count the lesson room's room_open only from lesson reads sent after the join or Restart answered | BANK | No list |
| 57 | `3956515f` | Show New lesson as three numbered steps with a summary beside them | BANK | No list |
| 58 | `c3bef84f` | Show homework states, to-check counts and Withdrawn as status pills, and the assignment save state as an icon | BANK | No list |
| 59 | `ce5c5603` | Inset the highlight of hovered list rows by 12 px while keeping their text on the heading's edge | BANK | No list |
| 60 | `555b1d33` | Move the lesson, schedule, account and invitation texts into lazy feature sections | BANK | No list |
| 61 | `82c62e5f` | Draw the OVC wordmark as an owl emblem whose pupils blink and startle, loaded on demand behind the text wordmark | BANK | No list |
| 62 | `8ae4baa3` | Show submission, review and lesson states as status pills | BANK | No list |
| 63 | `24179e5a` | Show the Week grid's current time as a pill that hides the hour label it covers | BANK | No list |
| 64 | `ffb4286f` | Put a back button before the heading of every nested page | BANK | No list |
| 65 | `0c4547d8` | Show the task bank's filters as removable chips and its selection count as a badge | BANK | No list |
| 66 | `7be1c207` | Give every search field a search icon and a clear button, and reset filters with an icon button | BANK | No list |
| 67 | `8c6b8ee7` | Give homework, review and assignment actions an icon and one word, and delete in dense rows with a trash icon | BANK | No list |
| 68 | `2ae9b1ea` | Give builder actions an icon and one word, delete options, answers and pictures with a trash icon, and mark picker folders with a folder icon | BANK | No list |
| 69 | `ef7c665b` | Give actions on Today, Home, schedule, students, groups, library, messages, settings and tutors an icon and one word | BANK | No list |
| 70 | `c5c9d7e4` | Give public page actions an icon and one word, and retire the text button and the back link | BANK | No list |
| 71 | `e47ba8b3` | Give every list one shared centred show-more button, with the count of shown tasks on the task bank | BANK | No list |
| 72 | `2c8fcb73` | List the tutor's own-bank tasks in the Library with Open, Duplicate, Move and Delete (B5c) | BANK | B5c |
| 73 | `cfed0e50` | Keep an empty bank's notice on the task bank page, dimmed and inert, until the other bank's search settles | BANK | No list |

## Reviewers and coverage

Twelve reviewers ran in fresh contexts on 2026-12-09 against `cfed0e50`, read-only. Each got the same brief: the scope of the task bank stage's list, `AGENTS.md`, its profiles, and its layer's entries of the [slice 10 known limitations](slice-10-known-limitations.md) as items to check, not verdicts. No reviewer was given an earlier review's conclusions. No reviewer ran a check, a scan, a build, a measurement or a CI dispatch. They read the recorded CI lines and named any run a finding would need. Only the rendered-screen review ran the local stack, as described below. The security reviewer is subdivided into four trust-boundary families plus agent configuration, because the stage touches more than one family.

| Reviewer | Profiles | Components covered | Why |
|---|---|---|---|
| Backend (bank) | Correctness, performance by reading | B3a `7dec25c8`, B3b `fd668af4`, B3c-a `07819a67`, B3c-b `7a312a8e`, B4-a `bdc55bed`, B4-b `ee6cf3c9` and the backend part of B5c `2c8fcb73`: `services/bank`, `services/bankimport`, `repositories/bank_takedown.go`, `queries/{bank,banktakedown,bankimport}.sql`, migrations `00052`, `00054`, `00056`, `00057`, the library caps, listing and purge parts, the export's bank reads | Every backend file of the bank rows; B5a, B5b, B6 and the follow-ups change no backend file |
| Backend (other) | Correctness, performance by reading | The non-bank backend commits of the stage's list: `a563aa3c`, `63dd135b`, `fc45cb29`, `db8edadc`, `db0e2497`, `ad54533b`, `1d9cbb61`, `a16460ff`, `903593e3`, `a7a62923`, and the test-only series `9a76707a`, `fe5a2ccd`, `b758c547`, `0e6cfc66`, `488c5f5c`, `f50b1aa5`, `d9878c94`, `67d29521`, `833d99d0`, `1800abcd` | The realtime gateway, chat pin, exports, request cancellation, notifications, Home, Students and the BigBlueButton adapter changed outside the bank rows |
| Frontend (bank) | Correctness, browser, performance by reading, focus rule | B5a `fa1f8088`, B5b `826e6b05`, B6 `bffc9b93`, the frontend part of B5c `2c8fcb73`, follow-ups `46bc8e07`, `33473510`, `0c4547d8`, `cfed0e50`, and the bank parts of `1b9d7d95`, `85ae85e4`, `e47ba8b3`, `81a91451`: `features/bank`, the builder's bank sheet and Save to bank, the Library's own-bank rows | The bank's pages, sheet, selection page and variant dialog |
| Frontend (carried) | The same | The 38 commits of the first and supplementary interface rework reviews sent to this stage that change `frontend/`, and the follow-ups after `c3a32783` (`cff68056`, `97f9e8fb`, `9dd062f4`, `fd08d674`, `958f03b3`, `d5c1f103`, `325f1029`, `992701ce`, `0ea6620b`, `702d08f0`); whole-tree scans of `frontend/e2e` | The redesign review's follow-ups and the carried frontend commits that are not bank rows |
| Frontend (polish) | Correctness, browser, performance by reading (entry bundle included), focus rule | The polish batch: `73a0983f`, `b454c017`, `cdf762d2`, `85ae85e4`, `46808c2a`, `ed32b4e1`, `1b9d7d95`, `04175324`, `62e2b1dd`, `81a91451`, `57628a02`, `21752ddb`, `5f58fc08`, `d55bced2`, `39d5e80c`, `3956515f`, `c3bef84f`, `ce5c5603`, `555b1d33`, `82c62e5f`, `8ae4baa3`, `24179e5a`, `ffb4286f`, `7be1c207`, `8c6b8ee7`, `2ae9b1ea`, `ef7c665b`, `c5c9d7e4`, `e47ba8b3`: shared `components/ui`, the frame's emblem, the builder drag | Shared components, icons and header slots changed across many screens; the light commit `73a0983f` |
| Frontend, rendered screens | Rendered-screen review ([ovc-verify](../../.claude/skills/ovc-verify/SKILL.md#rendered-screen-review)) | Every screen the stage changed directly or through shared components: shared and own bank, the own-task editor, the selection page and variant dialog, the builder's sheet and Save to bank, Issue, the Library's own-bank rows, New lesson, New task, Today, Schedule, Students, issued and review pages, Settings › My data, the sidebar and More sheet, Messages composer, student Home, Homework and My tutors, public pages; the redesign review's rendered findings | The slice review's rendered-screen requirement |
| Security (authorization) | Full | Audience and refusal of every bank route, own-bank scope, shared reads, Check and Solution, basket, source links, copy keys and fingerprints, the issue snapshot, download mint scope, `GET /library` (B5c), exports; the backend commits `db0e2497`, `1d9cbb61`, `fc45cb29`, `a16460ff`; 68 queries of `bank.sql` | Authorization, relationship and own-bank scope, answer-key and score visibility |
| Security (uploads) | Full | Own-bank pictures, the `bank_import` upload context, the operator's staged pictures and the worker's move, copies of pictures, retention and release after takedown, purge, rendering of untrusted bank text and pictures, `frontend/public/` and the content security policy after the polish batch | Uploads, downloads of pictures, untrusted content |
| Security (`ovc-admin` and takedown) | Full | `internal/admin`, `cmd/ovc-admin`, `services/bankimport` (import, publication, structures, takedown, move), settings and `.env.example` entry of `OVC_BANK_STORAGE_BYTES`, migrations `00054`–`00057`, the test control surface diff | `ovc-admin`, the end-to-end test control surface, the legal takedown |
| Security (download addresses) | Full | The `bank_task` and `shared_task` reference kinds: token layout, mint and serve rules, copies re-binding, disposition, referrer and cache headers, address refresh on the bank page, sheet and editor; B1 to B6 and the refresh follow-ups | Tokens in links, ADR-0009 item 1, ADR-0027 decision 9 |
| Security (agent configuration) | Full | Every scope commit touching `AGENTS.md`, `.claude/`, ADR-0009, ADR-0011, ADR-0018, ADR-0026, ADR-0027, `docs/development.md`, `docs/threat-model.md`, `.github/`, `tools/`, `frontend/eslint.config.ts`, `frontend/scripts/` or a lockfile: settings, the guard hook, policy changes, B1 and B2 policy text, CI workflow, lint confinement, four dependency changes, the light commit | Agent configuration, verification policy, the threat model, dependencies |
| Development tooling | Correctness, ADR-0018 rerun, after-fix, declared-rerun, stack and budget rules, ADR-0026's CI budget | `1800abcd`, `fd08d674`, `c5c9d7e4`, `0ea6620b`, `24179e5a`, `f25a6a56`, `da370982`, `2156feef`, `6d5b1095`, `8cc8bc03`, `be71bbfc`, `9d778539`, `992701ce`, `b3752491`; `gate.yml`, `tools/merge-gate.sh` and its self-tests, `bundle-budget.ts`; the gate attempts of every commit in the list against the merge gate log, the gate table rows 308–373 and `suspected-flaky.md` | The gate record, the `rerun`, `after-fix`, `fallback` and `harness` rows, check and lint changes, the entry bundle |

**Rendered-screen review.**

- **Where it ran:** the local stack through the main checkout's `tools/dev-env.sh`, from the review worktree at `cfed0e50`, as its own Compose project on non-default ports, with `OVC_TEST_CONTROL=1`, the fake meeting provider, the database mail sink and the production frontend build. The one-minute and five-minute load averages were 1.79 and 1.43 at the start and never reached 6.
- **Data:** synthetic only, created through the end-to-end test control surface, the real API and `ovc-admin bank`: three tutors (one with an empty own bank, one an ended tutor with a long name), three students, a group with three lessons, a subject taxonomy, 28 shared tasks (one with a picture) and an exam structure of three lines, own-bank tasks in a folder, a basket of four, two templates (one built from the bank) and their issues. The chat seed failed, so Messages history was empty.
- **What it covered:** Russian; the tutor, the student and signed-out visitors; the light and dark themes; widths 360, 800, 1024, 1280 and 1440 px, and 800 × 600 and 1024 × 640 for the composer. The design review skill `ui-design-review:ui-review` was applied locally, with no remote service.
- **Automated checks on every screen:** horizontal overflow, clipped elements, icon controls without a name, letter-by-letter wraps, phone targets under 44 px below 768 px, and text contrast in both themes. Focus moves were read from `document.activeElement`.
- **Teardown:** the project's containers, volumes and network were removed; the screenshots stay in the session's scratch folder.
- **Not covered, unverified:** loading and error states; the own-task editor, New task and New lesson at 360 and 800 px; Messages, Groups and Settings other than My data in the dark theme; Messages with history; emblem poses beyond rest and loading; the variant dialog's draw mode with counts; the Issue page's block links and the issue submitted to the end; the past-tutor overflow with a short name; Firefox and Safari.
- **Polish commits without a readiness report's rendered review section:** `85ae85e4`, `1b9d7d95`, `ed32b4e1` and `57628a02`. The screens they change were covered by this review.

## Integration boundaries

| Boundary | Commits | Reviewers | Result |
|---|---|---|---|
| Bank and library caps, folders and the B5c listing order | B3a, B3c-a, B3c-b, B5c | Backend (bank); security (authorization) | Fit |
| Bank and the tutor export and purge | B3a, B3c-b, B4-b | Backend (bank); security (authorization); security (uploads) | Fit, with rows 232, 241 and 242 |
| Bank and the homework issue snapshot | B3c-a, B3c-b, B6 | Backend (bank); security (authorization) | Fit; no link, source name or key reaches a student |
| `bank-picks` and the builder's template autosave | B3c-b, B6 | Backend (bank); frontend (bank) | Fit, with rows 263–265 and finding FE-B3 |
| Lock order of tutor writes, copies, publication and the takedown batches | B3c-a, B4-a, B4-b | Backend (bank); security (`ovc-admin` and takedown) | Fit by reading, with row 254 |
| Legal takedown and copies, exports and download addresses | B4-b | Security (`ovc-admin` and takedown); security (download addresses); backend (bank) | Fit, with rows 252, 253, 255 and 256 |
| Import, the files service, the worker's picture move and durable cleanup | B4-a, B4-b | Security (uploads); security (`ovc-admin` and takedown); backend (bank) | Fit, with finding SEC-U1 |
| The API upload route and the `bank_import` context | B3b, B4-a | Security (uploads) | Fit |
| `ovc-admin bank` and the local filesystem | B4-a | Security (uploads); security (`ovc-admin` and takedown) | Fit |
| Download tokens and the `bank_task` and `shared_task` references; copies re-binding to `template` and `bank_task` | B1 to B6 | Security (download addresses); security (authorization) | Fit, with finding SEC-D1 |
| Bank pages and the typed API client | B5a, B5b, B6 | Frontend (bank) | Fit |
| The Library and own-bank rows | B5c | Frontend (bank); backend (bank); security (authorization); rendered | Fit, with row 277 |
| Selection page, variant dialog and templates | B5b | Frontend (bank); rendered | Fit, with findings FE-B2 and FE-B5 and row 262 |
| Builder and the bank sheet, Save to bank | B6, `81a91451` | Frontend (bank); rendered | Fit, with findings FE-B3, FE-R3 and FE-R6 |
| Shared pointer drag in the builder and the basket | `1b9d7d95`, B5b | Frontend (polish) for the builder; frontend (bank) for the basket | Fit, with finding FE-P1 |
| The removed-row and removed-control focus hooks and the bank pages | `8a62eef0`, `d5c1f103`, B5a, B5b | Frontend (carried) | Fit |
| Page header slots, `SearchField`, `ShowMoreButton` and the migrated lists, bank lists included | `ffb4286f`, `7be1c207`, `e47ba8b3` | Frontend (polish); frontend (bank); rendered | Fit, apart from finding FE-R1 |
| The owl emblem, the frames, the bundle budget and the content security policy | `82c62e5f` | Frontend (polish); tooling; security (uploads) | Fit, with finding FE-P3 |
| Feature texts moved out of the entry chunk and the loading states | `555b1d33` | Frontend (polish) | Fit, with row 273 |
| Realtime write path and `channel_pin` with the frontend parser | `63dd135b`, `a563aa3c` | Backend (other); frontend (carried) | Fit, apart from finding BE-O1 |
| Export lifecycle and the invalidation audience | `fc45cb29` | Backend (other); security (authorization) | Fit |
| Notifications rethink, recent updates and the join-request count | `db0e2497`, `1d9cbb61` | Backend (other); frontend (carried); security (authorization) | Fit |
| Student Home's live lesson and its end grace | `a16460ff` | Backend (other); frontend (carried) | Fit, with nit FE-C7 |
| Untrusted bank text and the one Markdown renderer | B5a, B5b, B6 | Security (uploads); frontend (bank) | Fit |
| The CI harness and `merge-gate.sh evidence-record` | `da370982`, `2156feef`, `6d5b1095` | Tooling | Broken: finding TL1 |
| `merge-gate.sh claim --rerun-of` and `suspected-flaky.md` | `db250555` | Tooling | Incomplete records: finding TL3 |
| The `ci` attempt history and the gate table | every gated commit | Tooling; security (agent configuration) | Fit, with findings TL4 and TL5 |
| `check:bundle` and the entry budget | `9d778539`, `992701ce`, polish batch | Tooling; frontend (polish) | Fit; the size at `cfed0e50` is unverified |
| The guard hook, settings and the push and dispatch policy | `74375b3e`, `a76ee13c`, `78cbb8f9`, `08a1c2ee`, `60edbaa1` | Security (agent configuration) | Fit, with finding SEC-C3 |
| Lint confinement and ADR-0009 item 17 | `fd08d674` | Security (agent configuration); frontend (carried) | Fit |

## Findings and resolutions

Severity is the reviewer's. No blocker. Three major findings: TL1, TL2 and FE-R1.

**Reviewers who disagree:**

- **Row 252.** Backend (bank), security (authorization) and security (uploads) recommend acceptance, uploads with a recorded T-51 residual; security (`ovc-admin` and takedown) recommends a carry into 10.5 before the pilot import; security (download addresses) recommends a fix in this stage. Owner question Q6.
- **Row 253.** Backend (bank) and security (`ovc-admin` and takedown) recommend acceptance; security (uploads) recommends a fix before the first real import, or a carry into 10.5. Owner question Q6.
- **Row 255.** Backend (bank) and security (authorization) recommend acceptance; security (`ovc-admin` and takedown) recommends a carry into 10.5. Owner question Q6.
- **Rows 263 and 277.** Frontend (bank) recommends acceptance of both without new wording unless row 254 stays open; security (authorization) recommends carrying both into 10.5 with one wording. Owner question Q8.
- **Row 266.** Frontend (bank) recommends acceptance; security (uploads) recommends acceptance with corrected wording; security (download addresses) recommends a fix with the test of finding SEC-D1, not acceptance with the current wording.

### Backend (bank)

| ID | Severity | Finding | Location | Resolution |
|---|---|---|---|---|
| BE-B1 | Minor (specification disagreement) | A full variant draws each exam-structure line by exam, subject and line only and ignores the line's `topic_ids`, which `homework.md:201` and `data-model.md:638` describe as the topics it draws from | `backend/queries/bank.sql:465-468`; `backend/internal/services/bank/builds.go:234-253` | Owner question Q5 |
| BE-B2 | Minor (performance, unverified) | A basket read, add, reorder and build run about three statements per entry while holding the tutor's user and profile locks, about 300 statements for 100 entries | `bank/basket.go:38-50`; `bank/bank.go:93-99`; `bank/shared.go:71-97` | Known limitation, row added; its batching fix shares rows 232 and 233's resolution (owner question Q10) |
| BE-B3 | Nit (performance) | Bank search runs a `websearch_to_tsquery` round trip and the scope check before its rate limit | `bank/search.go:333-347` | Kept by this record; no change |
| BE-B4 | Nit (operability) | A worker stop during a picture write fails the picture for good, as `files.md:203` specifies | `bankimport/move.go:118-120,150-153,169-174` | Kept by this record; no change unless the owner wants restarts not to cost a re-import |
| BE-B5 | Minor (records) | Rows 232, 233 and 234 name carry targets (B3b, B5a, B6) that merged without fixing them | `knowledge/reviews/slice-10-known-limitations.md:232-234` | Owner question Q10 |

### Backend (other)

| ID | Severity | Finding | Location | Resolution |
|---|---|---|---|---|
| BE-O1 | Minor (specification and code disagree) | The specification still says every pin change sends `entity.changed channel` to the active members; since `a563aa3c` it sends `entity.changed channel_pin` | `knowledge/specs/realtime-and-video.md:84` | Fixed in this record's commit |
| BE-O2 | Nit (performance) | `ExportInvalidationAudience`'s new branch reads every message the account sent through `messages_sender_id_idx`, which lacks `channel_id`, once per deletion or block | `backend/queries/exports.sql:97-100` | Kept by this record; a covering index only if the pilot measurements show the cost |
| BE-O3 | Nit (test hygiene) | One test still closes its server with plain `t.Cleanup(server.Close)`; the same as TL6 | `backend/internal/api/body_internal_test.go:67-68` | Minor follow-up proposed (backend-tests) |

### Frontend (bank)

| ID | Severity | Finding | Location | Resolution |
|---|---|---|---|---|
| FE-B1 | Minor (focus) | A refused chip removal leaves a pending focus move armed, which later moves focus from «Показать» to a chip | `frontend/src/features/bank/BankPage.tsx:121-133,147` | Minor follow-up proposed (frontend) |
| FE-B2 | Minor (focus) | «Обновить» in the variant dialog after a `409` removes the focused button, and focus falls to the body | `frontend/src/features/bank/VariantDialog.tsx:366-380` | Minor follow-up proposed (frontend) |
| FE-B3 | Minor (feedback) | «Сохранить в банк» does nothing when the bank texts failed to load | `frontend/src/features/builder/BuilderPage.tsx:384,708-713,746-752,986-988` | Minor follow-up proposed (frontend), with row 264 |
| FE-B4 | Minor (correctness) | An address refresh also aborts a pending "Show more" and clears a shown refusal | `frontend/src/features/bank/search.ts:53-58`; `BankPage.tsx:373-376`; `BankSheet.tsx:394-398` | Minor follow-up proposed (frontend), with row 257 and SEC-D2 |
| FE-B5 | Nit | A variant build sends a new `Idempotency-Key` per submit, so a retry after a lost response creates a second template | `frontend/src/features/bank/VariantDialog.tsx:313` | Kept by this record; consistent with the Library's blank template |
| FE-B6 | Nit | The selection count is announced on every load, not only after an add or remove | `frontend/src/features/bank/BankPage.tsx:423-425` | Kept by this record |

### Frontend (carried)

| ID | Severity | Finding | Location | Resolution |
|---|---|---|---|---|
| FE-C1 | Minor (records) | Rows 165 and 166 are still open although `702d08f0` fixed their mechanism | `slice-10-known-limitations.md:165-166`; `roomState.ts`, `roomEntry.ts:171,178` | Owner question Q10 (mark fixed by `702d08f0`, reopened on recurrence) |
| FE-C2 | Minor (records) | Row 186 still names `fix/webkit-focus-after-mutation`, which merged as `868bfdd5` without resolving it; later code likely closes the race, untested | `slice-10-known-limitations.md:186`; `JoinRequests.tsx`; `liveRows.ts` | Owner question Q10 |
| FE-C3 | Minor (records and layout) | Row 230 is not fixed and its destination has passed: the refusal text's request code still overflows the composer chip | `frontend/src/features/messages/UploadComposer.tsx:21,83` | Minor follow-up proposed (frontend) |
| FE-C4 | Minor (correctness) | `tutorWroteLast` identifies the tutor by display name; a co-member with the same name, or a rename, mislabels the chat list row | `frontend/src/features/messages/ChannelList.tsx:274,342-345`; `schema.ts:2115-2128` | Owner question Q10 (API flag or known limitation) |
| FE-C5 | Minor (records) | Rows 155, 163, 175, 184, 187 and the 2026-12-08 part of 226 are carried with no named sub-slice; row 225's "probably fixed" is unproven after 226 recurred | `slice-10-known-limitations.md` | Owner question Q10 |
| FE-C6 | Nit (tests) | `settledComposerRows` waits three animation frames instead of an explicit condition with a deadline | `frontend/e2e/desktop-layout.spec.ts:2568-2580` | Kept by this record |
| FE-C7 | Nit (constants) | The 30-minute lesson end grace is defined twice and mirrors a backend value | `frontend/src/features/schedule/lessonTiming.ts:9`; `fakeTransport.ts:189` | Kept by this record |
| FE-C8 | Nit (records) | Row 152 omits `library.spec.ts:400`, which declares the same WebKit-on-Linux expectation | `slice-10-known-limitations.md:152` | Kept by this record; noted under row 152 below |
| FE-C9 | Nit (tests) | A test asserts the aborted folder request only when the hold releases, while row 229 says the abort always happens | `frontend/e2e/builder.spec.ts:657` | Kept by this record |

### Frontend (polish)

| ID | Severity | Finding | Location | Resolution |
|---|---|---|---|---|
| FE-P1 | Minor (test coverage) | Row 270 says Playwright cannot raise `pointercancel` or a lost capture, but `desktop-layout.spec.ts:67-101` already does; a regression committing a cancelled block drag passes every test | `frontend/src/components/ui/reorderDrag.ts:353-357,400-403` | Minor follow-up proposed (frontend): two builder end-to-end tests and the row's wording corrected; owner question Q10 decides now or `FIN` |
| FE-P2 | Nit (consistency, WCAG 1.4.13) | Move up and Move down show their names through the native `title`, unlike every other icon control's `Tooltip` | `BlockCard.tsx` about 801-822; `BasketPage.tsx` about 141-163 | Kept by this record |
| FE-P3 | Minor (performance and behaviour, unverified) | The signed-in emblem's `MutationObserver` watches the whole body for the session and startles on re-rendered alerts | `frontend/src/components/frame/Emblem.tsx:102-115,195-211` | Known limitation, row added; the measurement named by the reviewer (Messages interaction latency, `82c62e5f^` against `82c62e5f`) is carried with it |
| FE-P4 | Nit | `Tooltip` swallows the first Escape; no current placement fails | `frontend/src/components/ui/Tooltip.tsx:49-63` | Kept by this record |

### Frontend, rendered screens

| ID | Severity | Finding | Location | Resolution |
|---|---|---|---|---|
| FE-R1 | Major | At 360 px with a past tutor whose name is long, «Мои репетиторы» is 382 px wide: the «Сообщения» link is cut at the right edge and the tab bar shifts; in the current-tutor table it overflows over the name. The icon added by `ef7c665b` makes the `whitespace-nowrap` link about 140 px in a `w-1/3` column of about 109 px | `frontend/src/features/tutors/TutorList.tsx:196,283` | The owner chose Q13 A on 2026-12-09; fixed by `fix/tutor-list-messages-link-overflow-r3` (pending merge) |
| FE-R2 | Minor | At 360 px the homework section tab row wraps, with «На проверке» or «Проверенные» alone on a second line; the fourth tab «Банк заданий» causes it for tutors | `frontend/src/features/homework/IssueAssignment.tsx:137-141`; `features/assignment/HomeworkPage.tsx:71`; `components/ui/Tabs.tsx:30-34` | Minor follow-up proposed (frontend) |
| FE-R3 | Minor | After «Сохранить в банк» the notice and its «Открыть» link render 1,199 px above the viewport; a sighted user sees nothing happen | `frontend/src/features/builder/BuilderPage.tsx:913-922` | Minor follow-up proposed (frontend) |
| FE-R4 | Nit | The saved notice ends with a double period when the title ends with one | `frontend/src/features/bank/bankTexts.ru.ts:151` | Minor follow-up proposed (frontend) |
| FE-R5 | Minor | «Сохранить в банк» does not prefill subject, section and topic for a block copied from the shared bank | Save to bank dialog | Owner question Q10 (specification first) |
| FE-R6 | Minor | The builder's bank sheet leaves room for about 1.5 results at 1280 × 800; selects leave ragged gaps there and on the bank page at 800 px | Builder bank sheet; bank page | Owner question Q10 |
| FE-R7 | Nit | «Создать вариант из 0 заданий» looks enabled before subject and exam are chosen | `frontend/src/features/bank/VariantDialog.tsx:526-535` | Kept by this record |
| FE-R8 | Nit | Solution shows «70 ± 0» for zero tolerance | Bank task Solution | Kept by this record |
| FE-R9 | Nit | An operator picture's alt text is its generated file name | Bank task pictures | Kept by this record |
| FE-R10 | Nit | Own-bank cards are headed «Задание N»; the tutor's title is only at the end of the meta line | Bank list | Kept by this record |
| FE-R11 | Nit | «Показать» is both the sheet's search button and each task's preview toggle | Builder bank sheet | Kept by this record |
| FE-R12 | Nit | The Issue page's «Выдать» is `aria-disabled` until a student is chosen, New task's is not | Issue page; New task | Kept by this record |
| FE-R13 | Nit | The Library at 360 px shows the folder twice, as a select and as a breadcrumb | Library | Kept by this record |

The rendered review re-verified the redesign review's rendered findings: 1 and 2 (composer chips), 3 (Settings › My data), 4 (Students tab row), 5 and 6 (Students controls) and 8 (native search cancel) are fixed; the nits "lead lesson time shown twice" and "Ближайший урок against Следующий урок" are still present and stay as kept nits.

### Security (authorization)

| ID | Severity | Finding | Location | Resolution |
|---|---|---|---|---|
| SEC-A1 | Minor (test coverage, T-50, T-9) | The student-schema convention test does not forbid `bank_linked` and `source_name` | `backend/internal/conventions/student_schemas_test.go:28-32` | Minor follow-up proposed (backend-tests) |
| SEC-A2 | Minor (test coverage, T-5) | No test sends another tutor's `folder_id` to the own-task move, duplicate or save; `TestEveryBodyIdentifierRouteHasADenialCase` does not require them | `backend/internal/api/bank_own_tasks_test.go:146-182`; `tutoring_test.go:464-476` | Minor follow-up proposed (backend-tests) |
| SEC-A3 | Minor (records) | Row 234 still says "Carried into B6", which merged without changing the server-side position mapping | `slice-10-known-limitations.md:234`; `backend/internal/services/bank/links.go` | Owner question Q10 |

### Security (uploads)

| ID | Severity | Finding | Location | Resolution |
|---|---|---|---|---|
| SEC-U1 | Minor (correctness, T-13 rendering effect) | An operator picture with no recorded dimensions (unknown size or above 50 MP) is accepted at import; every later save of a copy answers `404`, and the pages render the full picture | `backend/internal/services/files/operator_pictures.go:44-48`; `backend/queries/templates.sql:74`; `services/library/templates.go:640-644,816-833`; `services/bank/copies.go:182-206` | Minor follow-up proposed (backend): refuse a non-previewable picture at import, with a test |
| SEC-U2 | Minor (test coverage, T-13) | No test proves that imported pictures lose their metadata on the import path, WebP included | `backend/internal/services/files/operator_pictures.go:52-66`; `api/bank_import_test.go` | Minor follow-up proposed (backend-tests) |
| SEC-U3 | Minor (threat model status) | T-13, T-35 and T-48 still say "pending implementation in B4"; T-51's residuals omit retained taken-down content and row 252's staged pictures | `docs/threat-model.md:62,86,97,100` | Owner question Q11 |
| SEC-U4 | Nit (specification) | The `bank_import` row says a WebP picture may reach 8 MiB; the code bounds every operator picture at 5 MB | `knowledge/specs/files.md:15` | Fixed by the records follow-up `docs/bank-review-records` |

### Security (`ovc-admin` and takedown)

| ID | Severity | Finding | Location | Resolution |
|---|---|---|---|---|
| SEC-AD1 | Minor (threat model accuracy) | T-48's task bank status is stale; B3c-b and B4-b implemented the rest | `docs/threat-model.md:97` | Owner question Q11 |
| SEC-AD2 | Nit (operability) | Two concurrent `--run` continuations of one run can both proceed; counters double and `lines_done` can move backwards | `backend/internal/services/bankimport/importing.go:152-169,264` | Kept by this record |
| SEC-AD3 | Nit (test coverage) | The takedown copy-path table omits the `draw` and `full` builds, which share the basket build's code | `backend/internal/api/bank_takedown_test.go:84-150` | Kept by this record |

### Security (download addresses)

| ID | Severity | Finding | Location | Resolution |
|---|---|---|---|---|
| SEC-D1 | Minor (test coverage) | No test renders a bank picture or drives the address refresh; no test mints a `shared_task` address as a student, an unconfirmed tutor or a blocked tutor | `frontend/src/features/bank/search.ts:139`; `taskView.ts:122`; `OwnTaskEditor.tsx:326-343`; `backend/queries/bank.sql:231-239` | Minor follow-up proposed (frontend and backend-tests); closes row 266 |
| SEC-D2 | Minor (correctness) | The builder's bank sheet has no switching guard on the refresh timer; a refresh during a bank switch leaves the list empty | `frontend/src/features/bank/BankSheet.tsx:237,325,379-382` | Minor follow-up proposed (frontend), with row 257 and FE-B4 |
| SEC-D3 | Minor (T-20 availability, unverified) | A picture-dense search page can exceed the 24 in-flight downloads per address over HTTP/2, and the failed-picture refresh cannot recover it within the token window | `frontend/src/features/assignment/StudentBlocks.tsx:68-70`; `search.ts:162-168` | Known limitation, row added; the HTTP/2 run named by the reviewer goes to 10.5 with the pilot's front |
| SEC-D4 | Nit (specification drift) | The `/attachments/{id}` row omits the `bank_task` and `shared_task` kinds | `knowledge/specs/api.md:383` | Fixed by the records follow-up `docs/bank-review-records` |

### Security (agent configuration)

| ID | Severity | Finding | Location | Resolution |
|---|---|---|---|---|
| SEC-C1 | Minor (records) | Row 151's promise to fix four CI-switch findings in the first CI-gated follow-up was broken; all four remain | `tools/check-workflows.sh:525`; `.github/workflows/gate.yml:898-904`; `tools/check-workflows-test.sh:288-305` | Owner question Q7 |
| SEC-C2 | Minor (records) | Row 148 is carried with no named sub-slice; row 147 is still pending the owner's decision | `slice-10-known-limitations.md:147-148` | Owner question Q7 |
| SEC-C3 | Minor (T-41, T-49 documentation) | Git forms that run other commands (`rebase -x`, `bisect run`, `submodule foreach`, `-c core.hooksPath=…`, `lfs push`) pass the push guard unchecked, and neither T-41 nor the inventory lists them | `.claude/hooks/guard_secrets.py:578-588,697,839-841`; `knowledge/reviews/ai-development-setup.md` | Owner question Q11 |
| SEC-C4 | Nit | The engineering plugin's Datadog and PagerDuty servers are not denied; the refusal text recommends script loops the hook cannot see | `.claude/settings.json`; `guard_secrets.py:1677-1684` | Owner question Q11 |

### Development tooling

| ID | Severity | Finding | Location | Resolution |
|---|---|---|---|---|
| TL1 | Major | Every CI evidence series is unrecordable: the evidence job reuses its nonce as the `::stop-commands::` token, so GitHub masks the result line's nonce as `***`, and `merge-gate.sh` refuses the run; the self-test uses unmasked logs | `.github/workflows/gate.yml:1211-1234`; `tools/merge-gate.sh:2458,3237-3239`; `tools/check-merge-gate.sh:2615-2622` | The owner decided on 2026-12-09: fixed by `fix/ci-evidence-stop-token`, recorded in a `harness` row, gated by an owner-run local gate, pending merge |
| TL2 | Major | The CI check budget was never recorded: ADR-0026 still says "to be recorded" for the median and the limit, so the at-or-above-limit listing and the consolidation trigger cannot fire | `docs/decisions/0026-github-hosting-and-ci.md:69-70` | The owner decided on 2026-12-09: the limit is re-derived in ADR-0026 in this record's commit from runs 46127527699, 46128429997 and 46132106555, median 623 s, limit 780 s; the median of the last three passing full gates is 749 s, above 90 % of 780 s, so the consolidation question is owner question Q4 |
| TL3 | Minor | Seven of nine `flaky-outside` declared reruns have no entry in `suspected-flaky.md`; one may be a recurrence of row 225 | `knowledge/reviews/suspected-flaky.md` | Owner question Q12 |
| TL4 | Minor | Row 372's defect-outside rerun was gated before its row existed (`feat/bank-import-r8`, run 47818099384, passed and released); the row says "recorded here before it runs" | `slice-10-known-limitations.md:372` | Fixed by the records follow-up `docs/bank-review-records` |
| TL5 | Minor | Rows 310 and 312 claim the diagnosed-and-fixed rule but do not meet its later ADR wording; both predate it and match the owner's answer of the time | `slice-10-known-limitations.md:310,312` | Owner question Q9 |
| TL6 | Nit | `1800abcd` leaves one plain `t.Cleanup(server.Close)`; the same as BE-O3 | `backend/internal/api/body_internal_test.go:67-68` | Minor follow-up proposed (backend-tests), with BE-O3 |
| TL7 | Minor (records) | Fetched gate logs are not kept where ADR-0018 and the development guide put them (`~/Library/Caches/ovc-e2e/ci-logs/` does not exist), so the hashes of rows other than 370–373 cannot be re-verified; `merge-gate.sh` does not enforce the location | `docs/decisions/0018-targeted-checks-and-merge-gate.md:245`; `docs/development.md:241` | Owner question Q10 |
| TL8 | Nit | `fd08d674` leaves the class check's pending-exception mechanism as dead code | `frontend/scripts/check-tailwind-classes.ts` | Kept by this record |

## Known limitations re-verified

By line in `slice-10-known-limitations.md` at `cfed0e50`.

| Row | Reviewers | Verdict |
|---|---|---|
| 141 | Tooling; security (agent configuration) | Accepted by the owner on 2026-11-27 (`docs/decisions/0018-targeted-checks-and-merge-gate.md:201`); listed among the passing gates of 600 s or more |
| 147 | Tooling; security (agent configuration) | Needs owner decision (Q7); document defect fixed by `46a381db` |
| 148 | Tooling; security (agent configuration) | Needs owner decision (Q7); `tools/go.mod:412` still pins yaml/v4 rc.6, actionlint absent |
| 151 | Tooling; security (agent configuration) | Still open, none of the four fixed; needs owner decision (Q7) |
| 152 | Frontend (carried) | Still accurate, also covers `library.spec.ts:400`; needs owner decision (Q10, acceptance recommended) |
| 153 | Frontend (carried) | Fixed by `868bfdd5` |
| 154 | Frontend (carried) | Fixed by `8a6324a8` |
| 155 | Frontend (carried) | Still open → needs a named sub-slice (Q10, `BOOK` recommended) |
| 156 | Frontend (carried) | Fixed by `5d353174` |
| 157 | Frontend (carried) | Still open → carry to `BOOK`, as recorded |
| 158 | Frontend (carried) | Fixed by `8ca80f35`, reopened on recurrence; needs owner decision (Q10) |
| 159 | Frontend (carried) | Fixed by `b6e586b7` |
| 160 | Frontend (carried) | Fixed by `026b3b03` |
| 161 | Frontend (carried) | Fixed by `9ba5c5fb` |
| 162 | Frontend (carried) | Fixed by `ac92df48` |
| 163 | Frontend (carried) | Still open → needs a named sub-slice (Q10) |
| 164 | Backend (other) | Still open → carry to `BOOK`, as recorded |
| 165, 166 | Frontend (carried) | Fixed by `702d08f0`, reopened on recurrence; needs owner decision (Q10) |
| 167 | Backend (other) | Fixed by `f50b1aa5` and `d9878c94` |
| 168 | Backend (other) | Fixed by `67d29521` |
| 169 | Backend (other) | Fixed by `833d99d0`, under the owner's timeout exception of 2026-11-30 |
| 170 | Frontend (carried) | Fixed by `aa346e5a`, with the record from `47427a57` |
| 171 | Security (agent configuration); tooling | Fixed by `f25a6a56`; recurrence after 2026-12-03 unverified |
| 172 | Security (agent configuration); tooling | Fixed by `da370982`; the next evidence run exposed TL1, which reopens the CI evidence path |
| 173 | Frontend (carried) | Fixed by `c4d17130` |
| 174 | Frontend (carried) | Fixed by `02de3b03` |
| 175 | Frontend (carried) | Still open → needs a named sub-slice (Q10) |
| 176 | Frontend (carried) | Fixed by `76c133be` |
| 177 | Frontend (carried) | Fixed by `c6b1ad08` |
| 178, 179 | Backend (other) | Fixed by `0e6cfc66` (superseding `9a76707a` and `fe5a2ccd`) |
| 180 | Frontend (carried) | Carried into 181, which is fixed |
| 181 | Frontend (carried) | Fixed by `702d08f0` |
| 182 | Frontend (carried) | Fixed by `180fba1a` |
| 183 | Frontend (carried) | Fixed by `db7725c9` |
| 184 | Frontend (carried) | Still open → needs a named sub-slice (Q10) |
| 185 | Backend (other) | Fixed by `488c5f5c` |
| 186 | Frontend (carried) | Stale; needs owner decision (Q10) |
| 187 | Frontend (carried) | Still open → needs a named sub-slice (Q10, `BOOK` recommended) |
| 188 | Frontend (carried) | Still open → carry to `FIN`'s slice review, as recorded |
| 191 | Frontend (carried) | Fixed by R4b |
| 197 | Frontend (carried) | Still open → carry to `FIN`, as recorded |
| 221 | Backend (other) | Fixed by `0e6cfc66` (superseding `b758c547`) |
| 222 | Security (agent configuration) | Fixed by `8eff3e04` |
| 223 | Security (agent configuration) | Fixed by `b35f011e` |
| 224 | Frontend (carried) | Fixed by `8ca80f35` |
| 225 | Frontend (carried); tooling | Unproven after 226's recurrence and a probable recurrence in run 48271179593; needs owner decision (Q10, Q12) |
| 226 | Frontend (carried) | Mitigated by `81a91451`; the fixture-rule gap needs a named sub-slice (Q10) |
| 227, 228 | Frontend (carried) | Fixed by `8a62eef0` |
| 229 | Frontend (carried) | Fixed by `e189ec6a`; the row overstates the abort (FE-C9) |
| 230 | Frontend (carried) | Still open → minor follow-up (FE-C3), or carry to `FIN` (Q10) |
| 231 | Backend (other) | Not resolvable by reading; needs owner decision (Q10, acceptance recommended with the measurement moved to the pilot deployment slice) |
| 232 | Backend (bank) | Still open; needs owner decision (Q10: accept, or carry to 10.5 with BE-B2) |
| 233 | Backend (bank) | Still open; needs owner decision (Q10: carry to 10.5 with BE-B2, or accept) |
| 234 | Backend (bank); security (authorization) | Still open, status stale; needs owner decision (Q10: accept, or carry to 10.5) |
| 235 | Backend (bank) | Owner accepted on 2026-12-07; stands |
| 236 | Backend (bank); security (uploads); security (download addresses) | Fixed by `7a312a8e` |
| 237 | Backend (bank) | Fixed by `7a312a8e` |
| 238 | Backend (bank); security (authorization) | Still accurate; needs owner decision (Q10, acceptance recommended) |
| 239 | Backend (bank) | Still accurate; needs owner decision (Q10, acceptance recommended) |
| 240 | Backend (bank); security (authorization) | Still accurate; needs owner decision (Q10, acceptance or a cheap test) |
| 241, 242 | Backend (bank) | Still accurate; needs owner decision (Q10, acceptance recommended) |
| 243 | Backend (bank); security (authorization) | Still accurate; needs owner decision (Q10: accept, or carry to 10.5) |
| 244, 245 | Backend (bank) | Still accurate; needs owner decision (Q10, acceptance recommended) |
| 246, 247 | Backend (bank); security (uploads); security (`ovc-admin` and takedown) | Owner accepted on 2026-12-07; stands |
| 248, 249 | Backend (bank); security (`ovc-admin` and takedown) | Fixed by `ee6cf3c9` |
| 250, 251 | Backend (bank); security (uploads); security (`ovc-admin` and takedown) | Fixed by `ee6cf3c9` |
| 252 | Backend (bank); security (authorization, uploads, `ovc-admin` and takedown, download addresses) | Still accurate; needs owner decision (Q6) |
| 253 | Backend (bank); security (uploads); security (`ovc-admin` and takedown) | Still accurate; needs owner decision (Q6) |
| 254 | Backend (bank); security (`ovc-admin` and takedown) | Accepted as recorded; stands |
| 255, 256 | Backend (bank); security (authorization); security (`ovc-admin` and takedown) | Still accurate; needs owner decision (Q6) |
| 257 | Frontend (bank); security (uploads); security (download addresses) | Still open → minor follow-up with FE-B4 and SEC-D2 (Q10) |
| 258, 259, 260 | Frontend (bank) | Still accurate; needs owner decision (Q10, acceptance recommended) |
| 261 | Frontend (bank) | Fixed by `1b9d7d95` |
| 262 | Frontend (bank) | Still open → minor follow-up (Q10) |
| 263 | Backend (bank); frontend (bank); security (authorization) | Still accurate; needs owner decision (Q8) |
| 264 | Frontend (bank) | Still open → minor follow-up with FE-B3 (Q10) |
| 265 | Frontend (bank); security (download addresses) | Still accurate; needs owner decision (Q10, acceptance recommended) |
| 266 | Frontend (bank); security (uploads); security (download addresses) | Still open, rationale inaccurate → fixed by SEC-D1's test (Q10) |
| 267 | Frontend (bank) | Still accurate; needs owner decision (Q10: accept, or tighten cheaply) |
| 268, 269 | Frontend (bank); frontend (polish) | Still accurate; needs owner decision (Q10, acceptance recommended) |
| 270 | Frontend (bank); frontend (polish) | Partly inaccurate → the `pointercancel` and lost-capture tests are FE-P1's follow-up; the rest needs owner decision (Q10, acceptance recommended) |
| 271 | Frontend (carried) | Still open → needs a named sub-slice (Q10, `FIN` or `BOOK`) |
| 272 | Frontend (carried) | Still accurate; needs owner decision (Q10, acceptance recommended) |
| 273 | Frontend (polish) | Still accurate; needs owner decision (Q10: accept, or carry to 10.5's performance work) |
| 274, 275, 276 | Frontend (polish) | Still accurate; needs owner decision (Q10, acceptance recommended) |
| 277 | Backend (bank); frontend (bank); security (authorization) | Accurate for the Library, inaccurate for "the bank page alike"; needs owner decision (Q8) |
| 308–373, the stage's gate rows (54) | Tooling | Consistent with the merge gate log; every released run has a row, a declaration or a passing result; log hashes re-verified for 370–373, others unverified (TL7); exceptions 309, 314, 318, 322, 323, 357, 365 and 373 and rows 310 and 312 need owner decision (Q9); row 372's wording (TL4) |

## Threats

| Threat | Status | Reviewers | Notes |
|---|---|---|---|
| T-5 Cross-scope access | Examined | Security (authorization); security (download addresses) | Own-bank scope, folders, materials, basket, downloads, exports, the notification commits; test gaps SEC-A2 and SEC-D1 |
| T-6 Students reaching tutor resources | Examined | Security (authorization) | Students reach no bank route; the issue snapshot holds no links |
| T-9 Answer keys and scores | Examined | Security (authorization) | No keys in listings or basket reads; SEC-A1 |
| T-13 Malicious uploads | Examined | Security (uploads); security (`ovc-admin` and takedown) | SEC-U1, SEC-U2; status text stale (SEC-U3) |
| T-14 Script injection | Examined | Security (uploads); security (`ovc-admin` and takedown); frontend (bank) | Markup refused at import; one Markdown renderer with https-only links |
| T-16, T-37 Framing and content security policy | Examined, not affected | Security (uploads); security (`ovc-admin` and takedown) | Policy unchanged; static favicon; same-origin dynamic import |
| T-18 Logging | Examined | Security (authorization); security (download addresses); security (agent configuration) | Identifiers and counts only; the pre-push personal-data scan |
| T-19 Secrets | Examined, not affected | Security (agent configuration); security (`ovc-admin` and takedown) | No new secret setting; the hook fails closed |
| T-20 Resource exhaustion | Examined; one item unverified | Security (authorization); security (uploads); security (`ovc-admin` and takedown); security (download addresses) | Bank storage bound, search slots and limits read, not measured; SEC-D3 unverified |
| T-21 Purge | Examined | Security (authorization) | Own tasks, basket and links removed |
| T-22 Operator misuse | Examined | Security (`ovc-admin` and takedown); security (uploads) | Audits, escaping, no storage credentials; SEC-AD2 |
| T-27 Tokens through `Referer`, history and logs | Examined | Security (download addresses); security (authorization); security (uploads) | `no-referrer` tested on bank answers; no address persisted or logged |
| T-30 Self-check outcomes | Examined, not affected for students | Security (authorization) | Check is tutor-only and stores nothing |
| T-34 Personal data after deletion | Examined, not affected | Security (uploads); security (`ovc-admin` and takedown) | Tombstones hold source keys only |
| T-35 Served files | Examined | Security (uploads); security (download addresses) | Common download route, generated names; status text stale (SEC-U3) |
| T-36 Test control surface | Examined, not affected | Security (`ovc-admin` and takedown) | No diff in scope |
| T-38 | Not affected | Security (agent configuration) | |
| T-39 Dependencies | Examined | Security (agent configuration) | Registry sources with integrity, release age, no new lifecycle scripts |
| T-40 Published API description | Not affected | Security (authorization) | Bank routes published by design |
| T-41 Agent tooling and policy | Examined, with findings | Security (agent configuration); tooling; security (download addresses) | SEC-C3 (git forms), TL1 (fails closed, not a bypass); policy text agrees with the code |
| T-44 Unconfirmed tutors | Examined | Security (authorization) | `403` on every bank route; own Library task rows by the owner's B5c choice |
| T-48 Exports | Examined | Security (authorization); security (`ovc-admin` and takedown); security (uploads) | Withdrawal implemented and tested; status text stale (SEC-AD1) |
| T-49 CI attempt history and pushes | Examined | Security (agent configuration); tooling | Attempt accounting held; `.github` pushes stay with the owner |
| T-50 Shared answer keys | Examined | Security (authorization); security (download addresses) | Keys only on Solution; copies never carry `shared_task` addresses; row 234's warning gap |
| T-51 Imported operator content | Examined | Security (`ovc-admin` and takedown); security (uploads); security (download addresses); security (authorization) | Residuals rows 252, 253, 255; retained taken-down content not recorded (SEC-U3) |
| T-13, T-22, T-35 for the authorization family; T-50 for the takedown family | Not examined in that family | Security (authorization); security (`ovc-admin` and takedown) | Covered by the other families above |

## Passing gates of 600 s or more

ADR-0026's check budget asks a slice review to list every passing gate at or above the limit. The limit was not recorded until this review (finding TL2), so this record lists every passing CI gate of the stage's commits of 600 s or more of execution time, and marks those at or above the re-derived limit of 780 s. Times are the `ci` records' execution times without queue time. Besides these 90 CI gates, the stage holds one local gate of 600 s or more: the recorded local full gate of `f1d6df5a`, 738.3 s.

| Commit | Branch | Run | Scope | Execution (s) |
|---|---|---|---|---|
| `ad54533b` | fix/ci-linux-build-r9 | <https://github.com/klukashka/ovc/actions/runs/46127527699> | full | 623 |
| `78cbb8f9` | chore/refuse-instead-of-ask-r3 | <https://github.com/klukashka/ovc/actions/runs/46132106555> | full | 623 |
| `a7f3d639` | fix/messages-followups-r6 | <https://github.com/klukashka/ovc/actions/runs/46157693302> | full | 692 |
| `b6e586b7` | fix/teaching-settings-unblock-flake-r3 | <https://github.com/klukashka/ovc/actions/runs/46165042957> | full | 693 |
| `026b3b03` | fix/messages-back-read-flake-r5 | <https://github.com/klukashka/ovc/actions/runs/46184665331> | full | 643 |
| `1d9cbb61` | chore/notifications-trim-r8 | <https://github.com/klukashka/ovc/actions/runs/46192169481> | full | 672 |
| `d68b6353` | chore/check-only-with-outside-flakes-r11 | <https://github.com/klukashka/ovc/actions/runs/46198593427> | full | 701 |
| `488c5f5c` | fix/lesson-recheck-admission-race-r8 | <https://github.com/klukashka/ovc/actions/runs/46203685844> | full | 623 |
| `e5a75e15` | fix/flake-diagnostics-bundle-r6 | <https://github.com/klukashka/ovc/actions/runs/46234276349> | full | 689 |
| `9ba5c5fb` | fix/webkit-message-delete-focus-r5 | <https://github.com/klukashka/ovc/actions/runs/46239999271> | full | 667 |
| `ac92df48` | fix/webkit-join-decline-focus-r4 | <https://github.com/klukashka/ovc/actions/runs/46247209288> | full | 668 |
| `da370982` | fix/evidence-gotoolchain-r4 | <https://github.com/klukashka/ovc/actions/runs/46254103584> | full | 856 (at or above 780 s) |
| `c8d8932c` | fix/undeclared-answer-diagnostics-r4 | <https://github.com/klukashka/ovc/actions/runs/46277467106> | full | 714 |
| `180fba1a` | fix/signin-preload-r9 | <https://github.com/klukashka/ovc/actions/runs/46285843840> | full | 715 |
| `76c133be` | fix/groups-filter-settled-r6 | <https://github.com/klukashka/ovc/actions/runs/46287174995> | full | 746 |
| `e54b3ad2` | fix/restart-room-record-r4 | <https://github.com/klukashka/ovc/actions/runs/46295842205> | full | 709 |
| `d9878c94` | fix/cleanup-confirmation-order-r2 | <https://github.com/klukashka/ovc/actions/runs/46303313807> | full | 641 |
| `c6b1ad08` | fix/assignment-open-settled-r2 | <https://github.com/klukashka/ovc/actions/runs/46309189187> | full | 664 |
| `833d99d0` | fix/upload-cleanup-settlement-r1 | <https://github.com/klukashka/ovc/actions/runs/46418250098> | full | 699 |
| `47427a57` | fix/builder-step5-record-r1 | <https://github.com/klukashka/ovc/actions/runs/46446679299> | full | 637 |
| `a16460ff` | fix/home-live-lesson-r4 | <https://github.com/klukashka/ovc/actions/runs/46462332792> | full | 613 |
| `903593e3` | fix/bbb-cloud-speech-off-r3 | <https://github.com/klukashka/ovc/actions/runs/46495890557> | full | 733 |
| `b9930aa9` | docs/weekify-robots-cleanup | <https://github.com/klukashka/ovc/actions/runs/46519225494> | full | 713 |
| `9d778539` | fix/frontend-advisories-2026-12-01-r4 | <https://github.com/klukashka/ovc/actions/runs/46755563758> | full | 2363 (at or above 780 s) |
| `b758c547` | fix/stalled-write-single-flood-r1 | <https://github.com/klukashka/ovc/actions/runs/46857889557> | full | 1682 (at or above 780 s) |
| `aa346e5a` | fix/builder-material-layout-shift-r6 | <https://github.com/klukashka/ovc/actions/runs/46872716841> | full | 1276 (at or above 780 s) |
| `260c2d87` | docs/task-bank-proposal-r6 | <https://github.com/klukashka/ovc/actions/runs/46876502578> | full | 1564 (at or above 780 s) |
| `3010657f` | chore/bank-stage-insertion-r5 | <https://github.com/klukashka/ovc/actions/runs/46909183014> | full | 1574 (at or above 780 s) |
| `2cbbc3ff` | chore/join-request-texts-section-r3 | <https://github.com/klukashka/ovc/actions/runs/47074778232> | full | 718 |
| `0e6cfc66` | fix/stalled-write-net-pipe-r2 | <https://github.com/klukashka/ovc/actions/runs/47085352152> | full | 948 (at or above 780 s) |
| `90a958f6` | fix/redirect-outside-effects-r4 | <https://github.com/klukashka/ovc/actions/runs/47133091342> | full | 951 (at or above 780 s) |
| `937a2445` | chore/docs-tooling-dompurify-3-5-0-r1 | <https://github.com/klukashka/ovc/actions/runs/47181913038> | full | 787 (at or above 780 s) |
| `8ca80f35` | fix/messages-sweep-pending-read-r8 | <https://github.com/klukashka/ovc/actions/runs/47185002283> | full | 3345 (at or above 780 s) |
| `7d05f476` | docs/light-tier-and-reference-scope-r7 | <https://github.com/klukashka/ovc/actions/runs/47195589977> | full | 1579 (at or above 780 s) |
| `6d5b1095` | chore/e2e-system-packages-timeout-r4 | <https://github.com/klukashka/ovc/actions/runs/47201331533> | full | 1747 (at or above 780 s) |
| `8a62eef0` | fix/webkit-flakes-r6 | <https://github.com/klukashka/ovc/actions/runs/47267173539> | full | 715 |
| `db250555` | chore/stacked-gates-and-declared-reruns-r5 | <https://github.com/klukashka/ovc/actions/runs/47269198281> | full | 1111 (at or above 780 s) |
| `e189ec6a` | fix/builder-folders-refetch-race-r1 | <https://github.com/klukashka/ovc/actions/runs/47271744311> | full | 766 |
| `9dd062f4` | fix/webkit-navigation-cancel-notice-r5 | <https://github.com/klukashka/ovc/actions/runs/47350890682> | full | 791 (at or above 780 s) |
| `4b3b1f0d` | docs/bank-records-follow-up-r6 | <https://github.com/klukashka/ovc/actions/runs/47356802776> | full | 782 (at or above 780 s) |
| `fd08d674` | fix/redesign-review-tooling-r3 | <https://github.com/klukashka/ovc/actions/runs/47359797285> | full | 783 (at or above 780 s) |
| `958f03b3` | fix/redesign-review-behaviour-r2 | <https://github.com/klukashka/ovc/actions/runs/47370966991> | full | 858 (at or above 780 s) |
| `d5c1f103` | fix/redesign-review-focus-and-students-r9 | <https://github.com/klukashka/ovc/actions/runs/47374004412> | full | 722 |
| `be71bbfc` | fix/cross-spawn-7-1-2-r1 | <https://github.com/klukashka/ovc/actions/runs/47451551817> | full | 644 |
| `842da43a` | docs/bank-decisions-r5 | <https://github.com/klukashka/ovc/actions/runs/47453862670> | full | 605 |
| `b3752491` | docs/local-docs-check-r1 | <https://github.com/klukashka/ovc/actions/runs/47455260669> | full | 626 |
| `a7a62923` | fix/students-current-lesson-roster-and-bound-r8 | <https://github.com/klukashka/ovc/actions/runs/47473266505> | full | 703 |
| `325f1029` | fix/lobby-favicon-read | <https://github.com/klukashka/ovc/actions/runs/47500499391> | full | 843 (at or above 780 s) |
| `7dec25c8` | feat/bank-own-tasks-r9 | <https://github.com/klukashka/ovc/actions/runs/47511654185> | full | 722 |
| `8cc8bc03` | fix/minimatch-11-0-10-r1 | <https://github.com/klukashka/ovc/actions/runs/47639922592> | full | 611 |
| `fd668af4` | feat/bank-shared-read-r6 | <https://github.com/klukashka/ovc/actions/runs/47641028469> | full | 748 |
| `46bc8e07` | docs/bank-filters-layout | <https://github.com/klukashka/ovc/actions/runs/47796719677> | full | 876 (at or above 780 s) |
| `07819a67` | feat/bank-copies-r8 | <https://github.com/klukashka/ovc/actions/runs/47815181521> | full | 639 |
| `bdc55bed` | feat/bank-import-r9 | <https://github.com/klukashka/ovc/actions/runs/47821051289> | full | 733 |
| `7a312a8e` | feat/bank-basket-r7 | <https://github.com/klukashka/ovc/actions/runs/47828375335> | full | 641 |
| `fa1f8088` | feat/bank-pages-r7 | <https://github.com/klukashka/ovc/actions/runs/47843704797> | full | 787 (at or above 780 s) |
| `ee6cf3c9` | feat/bank-takedown-r4 | <https://github.com/klukashka/ovc/actions/runs/47847044945> | full | 760 |
| `bffc9b93` | feat/builder-bank-entry-r6 | <https://github.com/klukashka/ovc/actions/runs/47946392249> | full | 883 (at or above 780 s) |
| `73a0983f` | fix/tutor-row-alignment | <https://github.com/klukashka/ovc/actions/runs/47955019600> | full | 1217 (at or above 780 s) |
| `b454c017` | feat/nav-icons-people-r1 | <https://github.com/klukashka/ovc/actions/runs/47983815084> | full | 629 |
| `cdf762d2` | feat/review-choice-marks-r1 | <https://github.com/klukashka/ovc/actions/runs/47985999794> | full | 1204 (at or above 780 s) |
| `85ae85e4` | feat/reorder-arrow-buttons-r3 | <https://github.com/klukashka/ovc/actions/runs/47990783708> | full | 662 |
| `46808c2a` | feat/frame-widths-r5 | <https://github.com/klukashka/ovc/actions/runs/47993040310> | full | 960 (at or above 780 s) |
| `ed32b4e1` | feat/close-button-r4 | <https://github.com/klukashka/ovc/actions/runs/47995880960> | full | 831 (at or above 780 s) |
| `1b9d7d95` | feat/tactile-block-drag-r5 | <https://github.com/klukashka/ovc/actions/runs/48000267394> | full | 676 |
| `04175324` | feat/issue-steps-summary-r6 | <https://github.com/klukashka/ovc/actions/runs/48023815421> | full | 686 |
| `33473510` | fix/bank-switch-flicker | <https://github.com/klukashka/ovc/actions/runs/48066132383> | full | 1065 (at or above 780 s) |
| `62e2b1dd` | fix/now-line-today-column-r1 | <https://github.com/klukashka/ovc/actions/runs/48074485432> | full | 1623 (at or above 780 s) |
| `81a91451` | fix/reload-waits-for-in-flight-loads-r5 | <https://github.com/klukashka/ovc/actions/runs/48082028704> | full | 1045 (at or above 780 s) |
| `57628a02` | feat/text-button-token-r4 | <https://github.com/klukashka/ovc/actions/runs/48086383430> | full | 1136 (at or above 780 s) |
| `21752ddb` | fix/past-tutors-name-wrap-r2 | <https://github.com/klukashka/ovc/actions/runs/48093788541> | full | 1457 (at or above 780 s) |
| `5f58fc08` | feat/new-task-steps-r2 | <https://github.com/klukashka/ovc/actions/runs/48099206444> | full | 1624 (at or above 780 s) |
| `d55bced2` | fix/picture-aspect-ratio-r6 | <https://github.com/klukashka/ovc/actions/runs/48105865731> | full | 1152 (at or above 780 s) |
| `39d5e80c` | feat/builder-header-status-r4 | <https://github.com/klukashka/ovc/actions/runs/48114836900> | full | 1117 (at or above 780 s) |
| `702d08f0` | fix/lesson-room-restart-read-order-r2 | <https://github.com/klukashka/ovc/actions/runs/48131147915> | full | 765 |
| `3956515f` | feat/new-lesson-steps-r5 | <https://github.com/klukashka/ovc/actions/runs/48134377342> | full | 773 |
| `c3bef84f` | feat/status-pills-homework-r5 | <https://github.com/klukashka/ovc/actions/runs/48137494276> | full | 667 |
| `ce5c5603` | fix/row-hover-inset-r2 | <https://github.com/klukashka/ovc/actions/runs/48148998294> | full | 745 |
| `555b1d33` | chore/entry-texts-to-sections-r4 | <https://github.com/klukashka/ovc/actions/runs/48152280810> | full | 987 (at or above 780 s) |
| `24179e5a` | fix/now-pill-hides-hour-r1 | <https://github.com/klukashka/ovc/actions/runs/48168232934> | full | 710 |
| `ffb4286f` | feat/back-button-r14 | <https://github.com/klukashka/ovc/actions/runs/48171142595> | full | 797 (at or above 780 s) |
| `0c4547d8` | feat/bank-filters-r4 | <https://github.com/klukashka/ovc/actions/runs/48182958857> | full | 708 |
| `7be1c207` | feat/search-fields-r1 | <https://github.com/klukashka/ovc/actions/runs/48188208410> | full | 801 (at or above 780 s) |
| `8c6b8ee7` | feat/homework-actions-r2 | <https://github.com/klukashka/ovc/actions/runs/48193089677> | full | 622 |
| `2ae9b1ea` | feat/builder-actions-r2 | <https://github.com/klukashka/ovc/actions/runs/48197926055> | full | 701 |
| `ef7c665b` | feat/everyday-actions-r3 | <https://github.com/klukashka/ovc/actions/runs/48204869508> | full | 667 |
| `c5c9d7e4` | feat/public-actions-r4 | <https://github.com/klukashka/ovc/actions/runs/48213863564> | full | 676 |
| `e47ba8b3` | feat/show-more-r4 | <https://github.com/klukashka/ovc/actions/runs/48219961317> | full | 749 |
| `2c8fcb73` | feat/bank-library-rows-r2 | <https://github.com/klukashka/ovc/actions/runs/48265689732> | full | 724 |
| `cfed0e50` | fix/bank-empty-own-switch-r2 | <https://github.com/klukashka/ovc/actions/runs/48273928934> | full | 976 (at or above 780 s) |

## Follow-up changes

Each is a standard-tier change on its own branch off `main`, names the finding it resolves, and goes to the finance stage's list.

| Change | Resolves | State when this record was written |
|---|---|---|
| `fix/ci-evidence-stop-token` (rebuilt as `-r2`) | TL1 | Candidate with a `harness` row; the owner pushes it and runs its local gate, as he approved on 2026-12-09 |
| `fix/tutor-list-messages-link-overflow` (rebuilt as `-r3`) | FE-R1 | Candidate, by the owner's choice of Q13 A: below 768 px the «Сообщения» link sits in the tutor cell under the name and the subjects and ended lines, the tutor column keeps two thirds and its by-word wrap, the past table hides its action column on phones, and from 768 px its Subjects and Ended columns take 2/12 each beside a 160 px action column. The current table's actions column is 208 px from 768 px, so the link fits beside a widened sidebar. Its first form hid the icon on phones and still overlapped the name; the second sized the action columns at 160 px and broke ordinary names mid-word; the third left the current table's actions column at 3/12, where the link overlapped Subjects with a wide sidebar |
| This record's commit | TL2, BE-O1 | The re-derived limit in ADR-0026 and the corrected `realtime-and-video.md` line |

By the owner's answers, the four minor follow-ups of Q10 (frontend, backend, backend tests and records, the latter with Q5, Q6, Q8, Q9, Q10's remaining entries and Q12) and the two changes of Q11 (the threat model, and the hook and deny rules, which the owner pushes) run in this stage before it closes; the CI consolidation of Q4 and the tooling change of Q7 are rows of the finance stage's plan.

## Owner decisions taken during the review

- 2026-12-09: TL1 is fixed with a stop-commands token of its own, the nonce lines outside the stopped block, a self-test over a masked log and a `harness` row; the owner pushes the candidate.
- 2026-12-09: the CI check budget's limit is re-derived from the first three full gates after the switch and recorded in ADR-0026, pending owner review.
- 2026-12-09: the owner runs the local `harness` gate of `fix/ci-evidence-stop-token`.
- 2026-12-09: the owner chose option A for each of Q4 to Q13 below, as recommended.

## The recorded local full gate

The slice tier's one recorded local full gate runs on `main`'s tip once this record and the follow-ups above have merged. The guard hook refuses `merge-gate.sh gate` to agents, so the owner runs it on an idle machine from a clean checkout of `main`, with `main`'s copy of the script from a scratch folder; its command line, tested tree and result go to the review's closing merge report.

## Owner questions

The owner answered every question on 2026-12-09 with option A; Q13 was answered first, the others in one answer the same day.

**Q4. CI consolidation.** The CI check budget's limit is now 780 s (median 623 s of runs 46127527699, 46128429997 and 46132106555), so 90 % is 702 s. The median of the last three passing full gates is 749 s (run 48273928934 at 976 s, the Library's bank rows at 724 s, the shared show-more button at 749 s), above that line, so ADR-0018 and ADR-0026 put the consolidation question to the owner.

- **A (recommended):** a consolidation change of the slowest jobs, named in `FIN`'s plan and merged before `FIN`'s first feature change, with before and after CI execution times recorded.
- **B:** consolidate only once TL1's harness fix has merged and three more full gates confirm the median, deciding at `FIN`'s slice review.
- **C:** no consolidation now; list every gate at or above 780 s in its merge report and revisit at 10.5.

**Owner's answer (2026-12-09): A.**

**Q5. Full variant topics: specification or code.** `homework.md:201` says each exam-structure line draws from its topics, and `data-model.md:638` stores non-empty `topic_ids`, but a full variant draws each line by exam, subject and line only (`bank.sql:465-468`, `builds.go:234-253`), so an own task filed under another topic of the subject can be drawn for that line. B3c's plan supports the code.

- **A (recommended):** change `homework.md` to say a full variant draws each line by its line number only and that `topic_ids` is shown, not filtered.
- **B:** change the code to filter by the line's `topic_ids`, with an integration test.
- **C:** keep both as they are and record the disagreement as a known limitation.

**Owner's answer (2026-12-09): A.**

**Q6. Legal takedown rows 252, 253, 255 and 256.** Row 252: a legal takedown leaves the task's pending import update and staged pictures, so contested bytes can still reach storage, never served. Row 253: one stored item that fails today's limits stops a legal takedown loudly. Row 255: takedown batches do not re-check the state after a concurrent restore, so they can remove links and withdraw exports of legitimate later copies. Row 256: no test of the restore race. Operator content is not imported yet.

- **A (recommended):** carry 252, 255 and 256 into 10.5, before the pilot import: fail the task's staged pictures and drop its pending update in the legal state commit, add a per-batch legal-state check with its test; accept 253, revisited whenever a limit is tightened; record the residuals in T-51.
- **B:** fix 252, 255 and 256 now in a follow-up of this stage, and accept 253.
- **C:** accept all four, with their residuals recorded in T-51 and the operator procedure "never restore during a running takedown".

**Owner's answer (2026-12-09): A.**

**Q7. Rows 147, 148 and 151.** Row 147: `main` was fast-forwarded to `a50faa4` on a failed documentation gate on 2026-11-27; the document defect is fixed by `46a381db`, and the guard hook now refuses to push `main` without a passed `ci` finish line. Row 148: actionlint is absent because `tools/go.mod` pins yaml/v4 rc.6. Row 151: four minor findings of the CI switch's re-review, none fixed (presence-only install check, pnpm pinned from one tree and run in another, a suffix-matching `-g` selection, a self-test that acts six times).

- **A (recommended):** accept 147; carry 148 and 151 into `FIN` as one named tooling change, re-checking whether an actionlint release now builds.
- **B:** accept all three.
- **C:** accept 147, and fix 148 and 151 now in a follow-up of this stage.

**Owner's answer (2026-12-09): A.**

**Q8. Rows 263 and 277.** `POST /bank/templates/{id}/bank-picks` answers the same `409 conflict` for a stale template version and for a shared task under a running legal takedown (263); the Library's Duplicate of an item with a legally taken-down link answers `409` with the generic "data has changed" text (277). Both match `api.md`. Row 254 (a takedown stalled at one tutor's batch) stays accepted, so the state can last. Row 277's "from the bank page alike" is inaccurate: the bank page has no Duplicate.

- **A (recommended):** accept 263; in the frontend follow-up, map a Duplicate `409` to one neutral Library text ("A block of this item was copied from a shared task that is no longer available. Try again in a few minutes."), and correct 277's wording.
- **B:** accept both as recorded, with 277's wording corrected.
- **C:** carry both into 10.5 with an API reason on the `409` and one wording for both screens.

**Owner's answer (2026-12-09): A.**

**Q9. Gate exceptions to ratify.** Rows 309, 314, 318, 322 and 323 admitted changed diffs without after-fix evidence; row 357 merged on a local gate of everything but the end-to-end tests plus one CI end-to-end run; row 365 ran no `harness` local gate, and its `dpkg --configure -a` repair is unverified; row 373's lock was removed by hand, with ten substitute change runs. Each carries the owner's recorded words. Rows 310 and 312 claim the diagnosed-and-fixed rule, predate its ADR wording of 2026-11-28 and match the owner's answer of the time.

- **A (recommended):** ratify the eight exceptions and accept 310 and 312 as consistent with the owner's answer at the time, recorded as no precedent.
- **B:** ratify all but 365, which first needs its repair proven by a `harness` run.
- **C:** ratify them one by one, naming the rows not ratified.

**Owner's answer (2026-12-09): A.**

**Q10. Minor follow-ups and the remaining entries.**

(a) Timing of the minor follow-ups. A frontend follow-up: FE-B1, FE-B2, FE-B3 with row 264, FE-B4 and SEC-D2 with row 257, row 262, FE-C3 (row 230), FE-P1 (row 270's two tests), FE-R2, FE-R3, FE-R4 and SEC-D1's frontend test (row 266). A backend follow-up: SEC-U1. A backend-tests follow-up: SEC-A1, SEC-A2, SEC-U2, SEC-D1's mint denial rows, BE-O3 and TL6. A records follow-up: SEC-U4, SEC-D4, TL4, and the row statuses decided here.

- **A (recommended):** all four now, in this stage, before it closes.
- **B:** the frontend and backend follow-ups now; the backend-tests and records follow-ups carried into `FIN`.
- **C:** all carried into `FIN`.

**Owner's answer (2026-12-09): A.**

(b) Carries without a named sub-slice and stale statuses: rows 155, 163, 175, 184, 187, 225 and 226's fixture-rule gap, and 271; rows 158, 165 and 166 as fixed and reopened on recurrence; row 186 (likely closed by `ac92df48` and `8a62eef0`, untested); rows 232, 233 and 234 and BE-B2's new row (batching of per-entry reads); row 231 (an unmeasured Students plan); TL7 (gate logs not kept at the documented location).

- **A (recommended):** carry 155, 163, 175, 184, 187, 225, 226 and 186 into `BOOK`, 271 into `FIN`; mark 158, 165 and 166 fixed, reopened on recurrence; carry 232, 233, 234 and BE-B2's row into 10.5 as one batching change; accept 231 with its measurement moved to the pilot deployment slice; for TL7, accept the unverifiable hashes and have the records follow-up name the log location in each new row.
- **B:** as A, but accept 232, 233, 234 and BE-B2's row instead of carrying them.
- **C:** carry every entry in this list into `FIN`.

**Owner's answer (2026-12-09): A.**

(c) Acceptance of the entries the reviewers recommend accepting: rows 152, 238, 239, 240, 241, 242, 243, 244, 245, 258, 259, 260, 265, 267, 268, 269, the rest of 270, 272, 273, 274, 275 and 276, and the new rows of FE-P3 (emblem observer, unmeasured) and SEC-D3 (picture density over HTTP/2, unmeasured).

- **A (recommended):** accept them all, with 243 and 273 revisited at 10.5's measurements.
- **B:** accept them all except 240 and 267, which get their cheap tests in the backend-tests and frontend follow-ups.
- **C:** carry them all into 10.5.

**Owner's answer (2026-12-09): A.**

(d) Product choices: FE-C4 (the chat list matches the tutor by display name), FE-R5 (Save to bank does not prefill the source task's place) and FE-R6 (the builder's bank sheet shows about 1.5 results at 1280 × 800).

- **A (recommended):** FE-C4 as a known limitation now, with a `sender_is_tutor` flag in `FIN`; FE-R5 and FE-R6 as `FIN` changes, each starting with its specification wording, FE-R6 with a reference study if it changes the sheet's layout.
- **B:** fix FE-C4 now with the API flag; FE-R5 and FE-R6 to `FIN`.
- **C:** accept all three as known limitations.

**Owner's answer (2026-12-09): A.**

**Q11. Threat model and agent configuration wording (`docs/`, pending owner review).** T-13 (`docs/threat-model.md:62`), T-35 (`:86`) and T-48 (`:97`) still say "pending implementation in B4"; B3c-b and B4-b implemented them. T-51 (`:100`) does not record that a taken-down task's content and pictures stay with no erasure path other than a restore, nor row 252's staged pictures. T-41 and the inventory in `knowledge/reviews/ai-development-setup.md` do not list the git forms that run other commands past the push guard (`rebase -x`, `bisect run`, `submodule foreach`, `-c core.hooksPath=…`, `lfs push`). The engineering plugin's Datadog and PagerDuty servers are not denied, and the hook's refusal text recommends script loops it cannot see.

- **A (recommended):** one documentation change updating T-13, T-35, T-48, T-51 and T-41 and the inventory, marked pending owner review; the hook change that treats those git forms as relevant, the deny rules of the two servers and the refusal text's wording as a separate change the owner pushes.
- **B:** the documentation change only; record the hook gap as a T-41 residual.
- **C:** the documentation change and the hook change together, in one change the owner pushes.

**Owner's answer (2026-12-09): A.**

**Q12. Suspected-flaky entries.** Nine declared reruns for a flaky test outside the change ran; only run 47988757806 has a `suspected-flaky.md` entry. Known from logs: 47449527290 (`[chromium] e2e/lesson-lobby.spec.ts:85`) and 47638475003 (`[webkit-4] e2e/messages.spec.ts:89`). Probable but unverified: 48217895230 (`TestTheGatewaysTimersRunOnItsScheduler`) and 48271179593 (`[webkit] message-attachments.spec.ts:374`, the test of row 225, which would make it a second occurrence and, under ADR-0018, a fix task). The others are 47307281857, 47341619320, 48110311586 and 48126924498.

- **A (recommended):** add entries for every run whose failing test its retained log names, mark the rest as unknown, and open a fix task for `message-attachments.spec.ts` if its recurrence is confirmed.
- **B:** add only the two entries confirmed from logs.
- **C:** add no entries and accept the gap in this record.

**Owner's answer (2026-12-09): A.**

**Q13. How the «Сообщения» link fits on My tutors at phone widths (finding FE-R1).** Sizing the action columns at 160 px removes the overflow, but leaves about 50 px for a name at 320 px and 92 px at 360 px, so ordinary names break mid-word, against the owner-approved by-word wrap of 2026-12-08 and the "two thirds" line of `pages.md`.

- **A (recommended):** below 768 px the link moves into the tutor cell, under the name and the subjects and ended lines; the tutor column keeps two thirds and its by-word wrap, the past table's action column is hidden on phones, and from 768 px the past table's Subjects and Ended columns take 2/12 each so that a 160 px action column fits; `pages.md` gets the phone wording, pending owner review.
- **B:** keep the 160 px action columns and amend `pages.md`, accepting names that break mid-word on phones.
- **C:** hide the icon below 768 px and tighten the link's padding so that the word fits the one-third column, with a phone exception in `pages.md`.

**Owner's answer (2026-12-09): A.**
