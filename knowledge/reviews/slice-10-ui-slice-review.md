# Interface rework stage (UI) slice review

Status: review completed on 2026-11-27, and the owner answered every question the same day (see Owner decisions). Its follow-ups have merged, as listed under Carried work. This record and those follow-ups go to the task bank stage's list, and the supplementary slice review's record (row RX of the [interface rework plan](../plans/ui-rework.md#7-changes-in-order)) is the stage's closing record. Agent record, pending owner review.

## Scope

- **Base:** `76333b5` ("Record the sub-slice 10.3 slice review and close the sub-slice"), the commit that closed sub-slice 10.3. 10.3's review covered `50b9338..0dcfe21`. The commits after `0dcfe21` are:
  - 10.3's own follow-ups and closing record;
  - the commits in no list, which join the stage under `AGENTS.md`'s sub-slice rule;
  - the stage's changes.

  The reviewers' cumulative diff is therefore `0dcfe21..db28015`. `352b4a5` (R4, "Plan sub-slice 10.4 web push") is excluded, because 10.4's list names it.
- **Reviewed head:** `db28015` (E1d2), `main` when the review ran.
- **Owner decisions on the plan of this review (2026-11-26):**
  - Q1 = A: `a5d7d26` belongs to the stage's list.
  - Q2 = A: E1d1 and E1d2 are two commits of row E1d.
  - Q3 = A: the measurements were reviewed as recorded, with a re-run only on an inconsistency.
- **The stage's list (46 commits):**

  | Plan row or reason | Commit | Change |
  |---|---|---|
  | No list | `0f241f8` | Legal gaps analysis and documents outline |
  | 10.3 follow-up F | `195d190` | Frontend findings of the 10.3 review |
  | No list | `15317dc` | Proposal 0006 |
  | 10.3 follow-up R | `24226bd` | Gate reruns, breach and rule changes of the 10.3 review |
  | 10.3 closing record | `76333b5` | Close sub-slice 10.3 |
  | The plan's own commit | `cb5de04` | Plan the stage; proposal 0007 |
  | No list | `f6b202d` | ADR-0024 |
  | No list (Q1 = A) | `a5d7d26` | The agent decides on another reviewer after a re-review |
  | U0 | `b7798bb` | Name the sub-slices of slice 10 |
  | No list (plan revision) | `20876e3` | Add ADR-0024's implementation to the stage |
  | U1a | `7c71824` | Desktop prototype |
  | No list | `71987fd` | Drop the picomatch acceptance |
  | No list | `929afd4` | Phone page still while a press is held |
  | L0 | `0c656a0` | ADR-0024 contracts |
  | No list | `c1adb73` | Wait for Today's deadline refetch |
  | U1b | `5bd4c2f` | Stage contracts |
  | L3 | `cc4494c` | 90-day erasure, card data on discard |
  | No list | `5ae0449` | Budget, revenue model, business plan |
  | No list | `7b961ff` | Wait for effects in component tests |
  | U2 | `fac8d9c` | Shared interface rules; New lesson and Issue as routes |
  | L4 | `2e78af1` | Purge relabelling |
  | No list | `63f94d3` | go-smtp 0.25.1 |
  | E1a | `bbbf785` | Export archive writers |
  | E1b | `3db6ebc` | Export lifecycle |
  | M1 | `27e383b` | Messenger layout |
  | H1 | `3ac9562` | New task page |
  | No list | `330f53c` | Reserve the answer-visibility hint's space |
  | H2 | `0d37d62` | Answer drop zone |
  | M2 | `f402bb7` | Replies and pin |
  | E2 | `4fe2093` | My data page |
  | M3 | `ac6221d` | Read ticks |
  | No list | `4e3db81` | Busy marks for feature texts |
  | M4 | `e5faec4` | Search |
  | P1a | `f693902` | Undo and Add back |
  | P1b | `0c04893` | Tutor pages |
  | M5 | `95b7ff6` | Reactions |
  | P2 | `b1f81e3` | Student pages |
  | D | `fb2e6e7` | Dangerous actions, first part |
  | D | `e20562e` | Dangerous actions, second part |
  | E1c | `8de7154` | Export invalidation |
  | L1 | `40498f4` | Legal pages |
  | L2 | `88f8c13` | Invitation notice |
  | E1d | `a2fc07e` | E1d1, the student's export content |
  | No list | `655d2ee` | `fix/messages-reply-jump-abort` |
  | No list | `41af16b` | `fix/reclaim-route-leaks` |
  | E1d | `db28015` | E1d2, the tutor's export content |

- **Tier and trigger.** Tier: slice. Most changes met the security trigger, so the security reviewer ran in five families.
- **Measurements.** Reviewed as recorded (Q3 = A). No re-run was requested. The export reviewers asked for two confirmations, listed under findings.

## Reviewers and coverage

Thirteen reviewers ran in fresh contexts on 2026-11-27 against `db28015`, read-only. A fourteenth, backend (d), ran later the same day on an owner demo observation about cancelled requests, under the same rules. Each was given the scope above, its profiles, and its layer's rows of the [slice 10 known limitations](slice-10-known-limitations.md) as items to check.

| Reviewer | Profiles | Components |
|---|---|---|
| Frontend (a) | Correctness, browser, performance by reading, focus rule | U2, P1a, P1b, D, `195d190`; the owner-found library table finding |
| Frontend (b) | The same | Messages M1–M5 frontend, `655d2ee` |
| Frontend (c) | The same | H1, H2, P2, the flake fixes `330f53c`, `929afd4`, `c1adb73`, `7b961ff`, `4e3db81` |
| Frontend (d) | The same | E2, L1, L2 frontend, the diagnostics exception as test code |
| Backend (a) | Correctness, performance by reading | Chat M2–M5, the chat extractions of E1d1 |
| Backend (b) | The same | Export E1a–E1d2, `63f94d3` |
| Backend (c) | The same | L3, L4, L2 backend, `41af16b`, the backend contracts of H1, H2 and P1a |
| Security (1) | Full | Authorization, relationship scope, realtime frames: M2–M5, P1a, D, `41af16b`, `655d2ee` |
| Security (2) | Full | Data export: E1a–E1d2, E2, signed downloads, invalidation, the recorder, answer keys |
| Security (3) | Full | ADR-0024, retention, email: `f6b202d`, L0–L4, `41af16b` |
| Security (4) | Full | Uploads and untrusted rendering: H1, H2, M1, P1b tiles, L1 renderer and served content |
| Security (5) | Full | Agent configuration, verification policy, dependencies, harness: U0, `a5d7d26`, `24226bd`, `76333b5`, `71987fd`, `63f94d3`, the harness changes |
| Backend (d) | Correctness, observability | Client-cancelled requests: authentication, the query tracer, route error mappers, the request log |
| Development tooling | Correctness, ADR-0018 rerun, after-fix and budget rules | Policy edits, bundle check, harness, all 58 gate attempts since `76333b5` |

**Independence note.** The tooling reviewer reported that, while searching for the record of the 720 s allowance, it opened the coordinator's private pre-check of the known-limitations rows and saw one line of the coordinator's collected results. It states that it used neither and checked every finding against git and the gate log. Its findings agree with security (5) on the one point both cover.

## Integration boundaries and who reviewed them

| Boundary | Reviewers |
|---|---|
| Chat frames (reply, pin, read ticks, reactions) and the Messages client | Backend (a); frontend (b); security (1) |
| Export routes, download minting, My data | Backend (b); frontend (d); security (2) |
| Invalidation effects in tutoring, deletion, block, erasure | Backend (b), (c); security (2), (3) |
| Invitation page and email | Backend (c); frontend (d); security (3) |
| Upload intents of New task and the work page | Backend (c); frontend (c); security (4) |
| Shared routes and the dialogs of both roles | Frontend (a), (c); security (1) |
| Fake transport against the real API | Frontend (a); backend (c) |
| Browser diagnostics and the gate's kept output | Tooling; security (5); frontend (d) |
| Merge gate, attempt log, reruns, budget | Tooling; security (5) |

## Results

- **No blocker.**
- **Five major findings:**
  - two are one finding (the 720 s allowance, found by security (5) and the tooling reviewer);
  - the pin and unpin signal (frontend (b));
  - the New task drop guard (frontend (c));
  - the library row button (owner-found, confirmed by frontend (a)).
- **Minors and nits** are listed under findings.
- **Reviewers who disagree:**
  - **The New task drop guard.** Security (4) rated it a nit (usability); frontend (c) rated it major (data loss). Severity is the reviewer's, so it stands as major.
  - **The noopener diagnostics exception.** Frontend (d) judged the `requestfailed` handling correct; security (5) found a path where a failure after the tab's page attaches is not recorded. This is unverified; a targeted run settles it.

## Findings and their resolution

The proposed follow-up change for each finding is named in the last column. Every follow-up is a standard-tier change with its own reviews, and its reviewer confirms the finding is closed.

| # | Reviewer | Severity | Finding | Proposed resolution |
|---|---|---|---|---|
| 1 | Security (5), tooling | Major (T-41) | The owner's temporary 720 s gate allowance is in no repository file. ADR-0018 and `AGENTS.md` still require an owner question for a gate of 600 s or more. Fifteen passing gates of 600 s or more and the owner's answers are unrecorded; all eight gates of 2026-11-26 exceeded NFR-6.2's 600 s. | Records follow-up: list every gate of 600 s or more with the owner's answer, including the 728 s approval of `a2fc07e`. Record the allowance as an ADR-0018 amendment with an end condition (owner decision). |
| 2 | Frontend (b) | Major | Every pin or unpin sends `entity.changed channel`, which `liveRefetch.ts` handles with `evictChannel`. That removes the channel's row from every member's list for about 1 s, drops loaded continuation pages and re-reads every open conversation's whole history. This breaks pages.md's list contract. | Frontend follow-up: a channel frame for a still-readable channel invalidates the detail and the first page; eviction only after `404`. Alternatively, the backend distinguishes scope changes (owner decision). |
| 3 | Frontend (c) | Major | On New task, a file dropped outside the zone, or after the save locks the page, opens the file and discards the unsaved task. There is no window drop guard, unlike H2. | Frontend follow-up: shared `useFileDropGuard`, folder refusal, spec sentence, end-to-end test. |
| 4 | Owner; frontend (a) | Major | The library row button ("Открыть" / "Выдать") wraps letter by letter at about 800 px: `endCellClass` has `overflow-wrap:anywhere`, the column is `tablet:w-2/12`, and the button has no `whitespace-nowrap` or `shrink-0`. Other tables of the stage are not affected. Teaching settings' "Unblock" has the same older pattern. | Frontend follow-up: nowrap, shrink-0 and an actions cell class, applied to both tables. |
| 5 | Frontend (a), (b) | Minor | The "Delete this message?" dialog does not close on erasure (`shownUndeleted` checks only `deleted`), so known-limitations row 117 is inaccurate. | Frontend follow-up: `&& !item.erased`; correct row 117. |
| 6 | Security (1) | Minor (T-44) | Search results drop the reclaim cue the API returns. | Frontend follow-up: render the cue, component test, amend `pages.md:462` (owner wording). |
| 7 | Frontend (d) | Minor | Delete export logs `export_delete_failed` when an unmount cancels its re-read. | Frontend follow-up: the mounted and `CancelledError` guard. |
| 8 | Frontend (a) | Minor | An email erased while "Create a new invitation link?" is open loses focus. | Frontend follow-up: include `email_erased` in the dialog subject. |
| 9 | Frontend (c) | Minor | `UnconfirmedSections` renders `null` while feature texts load, with no busy mark. | Frontend follow-up, or carried with row 100. |
| 10 | Frontend (c) | Minor | The Home tutor filter loses focus when it switches between select and segments. | Frontend follow-up with a component test. |
| 11 | Frontend (c) | Minor | The New task "held back" safety path has no test. | Frontend follow-up: a test. |
| 12 | Frontend (b) | Minor | Own messages from another tab scroll a detached history window; history-window attachment addresses are never refreshed. | Frontend follow-up. |
| 13 | Frontend (a) | Minor | The Issue page replaces its h1 when the texts arrive (two `Page`s); `IssuePage` has the same older pattern. | Frontend follow-up: one `Page` with an inner switch. |
| 14 | Frontend (c), security (4) | Minor/nit | A client-side WebP over 8 MB gets "larger than 100 MB"; the New task drop zone accepts folders. | Frontend follow-up. |
| 15 | Backend (b) | Minor | A failed publication leaves the export `building` until recovery (up to 2 h 15 min), then records `too_long`. | Backend follow-up: fail with `error` in a fresh settlement context, or a residual next to ADR-0025 item 7 (owner decision). |
| 16 | Backend (a) | Minor | The sender purge logs `chat.message.unpinned` inside the transaction; row 95's reason is wrong (`AfterCommit` is available). | Backend follow-up: `AfterCommit` and a rollback test. |
| 17 | Security (2) | Minor (T-48) | Deleting or blocking a former group member does not withdraw the remaining members' ready exports holding that member's messages (unverified). | Backend follow-up with an integration test, or a T-48 residual (owner decision). |
| 18 | Security (2) | Minor (T-48/T-34) | An archive object outlives its `expires_at` by the hourly expiry job's lag; it is not downloadable. | Records follow-up: a T-48 residual (owner wording). |
| 19 | Security (5) | Minor (T-41) | The noopener diagnostics exception is not in T-41. | Records follow-up (owner wording). |
| 20 | Security (5) | Minor (unverified) | `browser-diagnostics.ts:205-216`: a request recorded as issued before its frame can fail after its page attaches and go unrecorded. | Targeted run first; then a harness follow-up with a unit case if confirmed. |
| 21 | Security (5) | Minor | `docs/development.md:220`'s local review summary still says at most one reviewer after fixes (row 74) and "10.1 to 10.5". | Records follow-up (owner wording). |
| 22 | Security (5), tooling | Minor | Known-limitations rows 72, 74 and 151 (`a5d7d26`) are labelled 10.4; by Q1 = A they belong to UI. | Records follow-up: relabel. |
| 23 | Tooling | Minor | The bundle is at 183.9 of 184.0 KB; global texts grew in nine commits against plan D12; row 84 is stale. | Carry into FIN as a precondition: move sections out of the entry or propose a budget change as its own change (owner decision). |
| 24 | Tooling | Minor | Two rows misquote the start load (E1a gate 4, M1); the real values were also under 6. | Records follow-up: correct both. |
| 25 | Tooling | Minor (unverified) | Merge reports outside the repository cannot show that each named its containers. Four passing gates ran on battery on the morning of 2026-11-23. The cause of `ovc-storage-1`'s exit 137 in M5's failed gate is unrecorded. | Records follow-up: the coordinator states each from its own records. |
| 26 | Backend (b) | Minor | Row 128 names only students; the tutor's lessons are keyset-paged too. The build-time record lacks a tree hash, and its "500 × 300" extrapolation cannot occur (`GroupMemberLimit` is 30). | Records follow-up. Run 2 ran on the staged tree, whose backend equals `db28015` (only Markdown changed after it); the record states this. |
| 27 | Frontend (c) | Minor | Rows 77 and 78 say "carried into 10.5 H3", but the H3 row of `slice-10.md` does not name them. | Records follow-up: add them to the H3 row. |
| 28 | Frontend (d) | Minor | My data and the invitation policy link have no Russian or 360 px end-to-end check. | Frontend follow-up, or a known limitation (owner decision). |
| 29 | Frontend (a) | Minor | Row 81's test shape (acting twice) recurs in `smoke.spec.ts`. | Owner question: add an `AGENTS.md` rule. |
| 30 | Owner demo; backend (d) | Minor (pre-existing, `98a623a` and `3285a1b`) | A request the client cancels while its token is authenticated logs `auth.authenticate.failed` at ERROR and answers 500 (`auth.go:166-186`); the query tracer logs every cancelled query as `db.query.failed` at WARN (`core/database.go:257-258`); route mappers answer a quiet 503, and the request log records the 5xx. No specification defines a cancelled request's status or levels. Not counted as a failed authentication. Whether a cancelled sign-in already used a throttle slot is unverified. | Backend follow-up: cancellation in `authenticationCode` at DEBUG, the tracer at DEBUG for cancellation, the request log marks an aborted request, the rule in `api.md` and `observability.md` (owner wording), an integration test over real HTTP; making authentication wait in the test may need an injected seam or an ADR-0009 extension (owner decision). |
| 31 | Owner demo | Minor (pre-existing, `eb254ac`, `3a01b9a`) | The lesson page's "Starting soon" status shows `DoorIcon` (`components/ui/icons.tsx:193`), a 14 px outline rectangle that reads as a missing-glyph box; it is an SVG, not a font glyph. | Frontend follow-up: an icon that reads as "starting soon" (a clock), with the status text unchanged. |
| 32 | Owner demo | Minor (pre-existing, `9ac434a`; unverified) | A lesson at 00:35 was not visible in the week view. `openingHour` (`WeekGrid.tsx:24-40`) opens one hour before the first lesson that has not ended, so a week whose night lesson has ended opens at a later lesson and the reader must scroll up; whether the hours area scrolls to 00:00 in Chromium was not checked. | Frontend follow-up: reproduce with a fixed clock in an end-to-end test, then fix the scroll or the opening rule against `pages.md`'s Week bullet. |
| 33 | Owner demo | Minor (pre-existing; UX, T-25 neighbourhood) | "Join the lesson" always opens a new tab (embedding off), and a blocked pop-up shows only the inline `popupRefused` line, so the owner could not enter the lesson. | Owner question: offer "Open the room here" in that message (the per-request join link then loads in the current tab, as ADR-0009 already allows), or leave it as is. It meets the security trigger, so it is planned on its own if chosen. |

Nits are listed in the reviewers' reports. The record keeps:

- the New task queue not bound to the session epoch;
- no test of markup in file names;
- legal front matter in the bundle;
- the pre-reclaim reactions shown without a cue;
- the erasure job's 1,000-card ceiling with no backlog warning;
- the legal publication gate depending on `deploy/` (add it to the pilot checklist);
- `memberOf` ignoring `former_student`;
- the `CardName` call sites;
- the reaction value not logged on removal, and the values held in three places;
- the delete-frees-slot assertion;
- the student memory path not re-measured at the head;
- `session.spec.ts`'s weak evidence;
- the ErrorSummary anchors;
- the search measurement's single-channel table;
- ADR-0018 saying nothing about a second evidence series after `main` moves.

## Known-limitations entries and their resolution

The reviewers' recommendations are below. Rows open for the owner are put to the owner as questions.

- **Close as fixed:**
  - 75 and 76 (unit flakes);
  - 85 (`homework.spec.ts:425`);
  - 86 (Issue layout shift);
  - 87 (delete frees the slot);
  - 89 (interim `/settings/data` links);
  - 98 (New task tiles);
  - 99 (`ending.spec.ts:341`);
  - 104 (read-ticks backfill);
  - 107 (reactions in exports);
  - 127 (closing instant at the purge);
  - the code part of 125 (one withdrawal per transaction);
  - 82 (button order, tutor and shared pages; P2's part is confirmed by frontend (c)).
- **Accept as recorded:**
  - 79, 80, 83 (U2);
  - 88, 92, 93, 121–124, 126, 132–134 (export);
  - 90, 91, 113, 116 (My data);
  - 94, 97, 129, 130 (Messages);
  - 96, 101–103, 105, 106 (chat);
  - 111, 112, 114, 118–120 (P1a, D);
  - 131 (`41af16b`);
  - the gate rows of L0, E1a (four), U2, M1, H1, H2, M2, M5 and E1d1. They are consistent with the rerun and after-fix definitions; correct the two start loads (finding 24) and record M5's container cause (finding 25).
- **Amend, then accept:**
  - 95 (unpin log reason, finding 16);
  - 117 (erasure, finding 5);
  - 128 (tutor too, finding 26);
  - the "reaction values in two places" row, which is three places.
- **Carry:**
  - 77, 78, 100 into 10.5 H3, named in the H3 row (finding 27; add finding 9 to 100 if not fixed);
  - 84 into FIN (finding 23);
  - the chat tests' real scheduler into 10.4 (move `manualScheduler` to a shared test package).
- **Relabel to UI:** 72, 74, 151 (finding 22). 74 is fixed by the records follow-up (finding 21).
- **Owner choice:**
  - 81 (the rule, finding 29);
  - 115 (fix the refetch path, finding 8).

## Gate record and consolidation

The tooling reviewer read all 58 gate attempts since `76333b5`: 41 passing full gates, 13 failed, 4 Markdown-only.

- Every merged tree equals a passing gate's tested tree.
- Every failed gate that was gated again has exactly one row, in the next gate's tree.
- Every rerun's own diff is unchanged apart from the rows.
- Every rerun has an owner approval.
- Every after-fix row matches its evidence; the log hashes match.
- Every full gate started at a one-minute load below 6; the highest was 5.72.

**Consolidation question carried from 10.3:**

- The median of the last three passing gates on mains power is 667.2 s, above both ADR-0018's 540 s and NFR-6.2's 600 s.
- The median of all 38 passing full gates is 590.5 s.
- By day the median was 590.4, 576.7 and 580.0 s, then 669.8 s on 2026-11-26. On that day the ABC lane grew from about 210 s to about 265 s, the end-to-end lane from about 360 s to about 420 s, and the end-to-end test count from 2,279 to 2,628.
- The reviewer recommends resuming the deferred gate speed-up (`chore/gate-under-600`) as its own change before FIN's first feature change, with the 720 s allowance recorded with an end date until then.

## Threats examined

- **Examined, with findings:**
  - T-41: findings 1, 19, 20, 21 and 22;
  - T-44: finding 6 and a nit;
  - T-48: findings 17 and 18;
  - T-34: finding 18.
- **Examined, not affected or not weakened:**
  - T-3, T-5, T-6, T-7, T-9, T-13, T-14, T-16, T-18, T-19, T-20, T-21, T-22, T-23, T-27, T-29, T-30, T-31, T-35, T-37, T-39;
  - T-48 except findings 17 and 18.
- **Not affected:** T-17.
- **Not reviewed:** T-25 (the lesson join), which this stage did not change.

## Owner decisions

The owner answered on 2026-11-27, choosing the recommended option of every question put to them:

- **The 720 s allowance (finding 1):** an ADR-0018 amendment with an end condition and the list of the 15 gates, in the records follow-up.
- **Pin and unpin (finding 2):** a frontend-only fix that evicts a channel only after `404`.
- **Gate speed-up:** `chore/gate-under-600` runs as its own change before FIN's first feature change.
- **Entry bundle (finding 23):** headroom is restored before FIN, by moving feature texts out of the entry.
- **Export left `building` (finding 15):** fixed in the backend follow-up.
- **A former member's messages in exports (finding 17):** the integration test is written first, and the gap is fixed if it confirms.
- **Archive object past `expires_at` (finding 18):** a T-48 residual.
- **My data and the policy link in Russian at 360 px (finding 28):** end-to-end checks in the frontend follow-up.
- **Row 81's test shape (finding 29):** an `AGENTS.md` rule, and the instances are fixed.
- **Row 115 (finding 8):** fixed in the frontend follow-up.
- **Finding 20:** one targeted harness run first.
- **Known-limitations entries:** the reviewers' list above is accepted as written.
- **The scratch branch `scratch/e1d2-on-route-fix`:** deleted with `-D`.

The owner answered the cancelled-request question (finding 30) the same day with the recommended option: it is fixed in the backend follow-up. The owner assigned the backend follow-up and the gate speed-up to one session, and the records follow-up, the frontend follow-up and the harness run to another.

## Carried work

The follow-ups the owner's decisions assigned, each with its commit on `main`:

- the frontend follow-up, findings 2–14, 28, 31 and 32: `a563aa3`;
- the backend follow-up, findings 15–17: `fc45cb2`, and finding 30: `db8edad`;
- the records follow-up, findings 1, 18, 19, 21–27 and the row amendments, with the `docs/` wording pending owner review: `dacd4e0`;
- the gate speed-up: `f1d6df5`, whose merge ended the 720 s allowance, recorded in `523b7ee`;
- the targeted harness run for finding 20 has not run; the case stays unverified in T-41 of the threat model.

## Closing record

This record does not close the interface rework stage. The visual redesign changes merged after this review started, so a supplementary slice review covers them, and its record (row RX of the interface rework plan) is the stage's closing record. This record, the supplementary review's record and the follow-ups of both reviews go to the task bank stage's list.
