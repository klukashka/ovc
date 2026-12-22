# Finance stage review (FX)

Review baseline on clean main at `8e237dff`, tree `49b8bb8d192a448818f5e44ecf8367dfcddc2e46`. The [redesign review](slice-10-ui-redesign-slice-review.md) sent F0 and F1b directly to FIN. [BX](bank-slice-review-2026-12-09.md) retained 0f8a48aa. Its closing record and follow-ups belong here. All 99 commits after cfed0e50 through the start of FX follow those two earlier rows. Unassigned commits enter FIN under [section 2](../plans/fin.md#2-verification-tier-and-security-trigger). The FX record and its follow-ups go to BOOK.

## Review responsibilities

| Surface | Dependency and boundary | Review lead | Evidence requested at review start |
|---|---|---|---|
| Cards, membership, groups and lessons | Activation, reclaim and deletion change participants and private accounts, then schedule, reminders and visibility | Backend with security | Real database races and negative role projections |
| Accounts, ledger, pricing, attendance, payment marks | Worker snapshots and manual changes share locks, idempotency and balance projections | Backend with security | Migrations 64–75, retry, reversal, totals and contention |
| Receipts and attachments | Link generation through current grant, lifecycle, quota and cleanup | Security with backend | Revocation, quota, deletion and no accidental exports |
| Personal records, reports, notes and exports | Frontend cache and export must respect viewer and session | Frontend with backend and security | Both roles, session turnover, files, pagination and report boundaries |
| Notifications, mail and chat | Relationship changes, sender status and time zones affect payloads, mail and labels | Backend and frontend with security | Real sockets, sink, local midnight, deleted user and namesakes |
| Assignments, bank, program and shared UI | Bank and builder copies reach grading and student renderers, tokens and controls affect all screens | Frontend with backend and security | Full rendered inventory, keyboard and narrow screens, copies, keys and access |
| Login, legal, external provider and deployment | Identity links, redirects, consent and release operations cross service boundaries | Security with backend and tooling | Access, callback, operations and redaction checks |
| Test infrastructure, dependencies, agent rules and documentation | Changes to checks affect every lane and evidence record | Tooling with security | FT findings, FC measurements, each exception and the local full gate |

Correctness applies throughout. Browser and performance profiles apply to both application layers. This is a planning aid, not verification evidence.

## Inventory

| No. | Commit | Stage | Assignment | Subject |
|---|---|---|---|---|
| 1 | 71e1cea6 | FIN | F0 | Plan the finance stage: cards without an account, an append-only ledger, the student's view, reports and reminders |
| 2 | 500120d5 | FIN | F1b | Add the approved task plans of the finance stage and their reference studies |
| 3 | c870175d | FIN | Stage scope | Give the CI evidence job a stop-commands token of its own so its nonces stay unmasked |
| 4 | 36388745 | FIN | BX record | Record the task bank stage's slice review and re-derive the CI check budget limit |
| 5 | 6a82e8c6 | FIN | Stage scope | Refuse an operator picture without recorded dimensions at bank import |
| 6 | 1c99729f | FIN | BX decisions | Record the owner's answers to the task bank stage's slice review in the specifications, known limitations, suspected-flaky tests and finance plan |
| 7 | b4a32e44 | FIN | Stage scope | Move My tutors' Messages link under the tutor's name on phones so the tables fit |
| 8 | 146b6ad5 | FIN | Stage scope | Update Go runtime and tools to fix reported vulnerabilities |
| 9 | 954a2399 | FIN | Stage scope | Fix task bank recovery and record prior gate evidence |
| 10 | f74a14c2 | FIN | Stage scope | Record the BANK frontend rendered review exception |
| 11 | 3b957c27 | FIN | Stage scope | Cover task bank scope, stripped picture metadata and address refusals |
| 12 | 9932fe0d | FIN | Stage scope | Schedule the separate phone stage after beta launch |
| 13 | 2e651208 | FIN | Stage scope | Place message time beside the last line and add group bubble tails |
| 14 | 32509651 | FIN | Stage scope | Keep student homework status and date in their columns |
| 15 | af13e7fa | FIN | Stage scope | Refine the typography hierarchy and text colours |
| 16 | 7e7237db | FIN | Stage scope | Record the Messages rendered review exception |
| 17 | 47b50356 | FIN | Stage scope | Record typography rendered evidence and declared Firefox failures |
| 18 | 5d3f97e7 | FIN | Stage scope | Tighten Git command guard checks and deny unused remote tools |
| 19 | 14ff5d67 | FIN | Stage scope | Clarify answer file choices and detach prompt pictures in place |
| 20 | 4a5857f9 | FIN | Stage scope | Allow students to answer an eligible file question with text |
| 21 | e3efa753 | FIN | Stage scope | Use a transparent detach button on prompt pictures |
| 22 | 75def688 | FIN | Stage scope | Refine assignment media controls and reorder blocks from the outline |
| 23 | 9bc795d9 | FIN | Stage scope | Keep Safari menus usable and restore focus after dialogs |
| 24 | 5fefe74e | FIN | Stage scope | Keep panel width menu clicks working in Safari |
| 25 | bf8aa6b0 | FIN | Stage scope | Open student work from the profile and unify recipient separators |
| 26 | 12a44eda | FIN | Stage scope | Insert blocks inline and navigate assignments from the right outline |
| 27 | 4b46df06 | FIN | Stage scope | Enforce optional answer file extensions across the bank, templates and issued work |
| 28 | ef4792df | FIN | Stage scope | Score structured answers by a tutor-defined error scale |
| 29 | 61392ec5 | FIN | Stage scope | Show the shared save indicator and clarify automatic score restoration in tutor reviews |
| 30 | 5b4d4be0 | FIN | Stage scope | Add matching, ordering, gap filling and tables to homework and the task bank |
| 31 | fe2b9c76 | FIN | Stage scope | Render task prompt tables and preserve code and whole words |
| 32 | df3525ad | FIN | Stage scope | Support position-based digit answers with optional complete-answer grading |
| 33 | 424691d8 | FIN | Stage scope | Grade instrument readings and absolute uncertainties as exact decimal pairs |
| 34 | 8db2fcd7 | FIN | Stage scope | Apply explicit Spanish and French exam spelling rules to short answers |
| 35 | e9c963dc | FIN | Stage scope | Validate exam resources and prepare bank staging for operator files |
| 36 | b1a30c58 | FIN | Stage scope | Award partial credit for a single multiple-choice error |
| 37 | 7084376d | FIN | Stage scope | Limit shared bank filters to published exam lines |
| 38 | b48951c2 | FIN | Stage scope | Verify operator resource bindings before publishing shared tasks |
| 39 | 5174da86 | FIN | Stage scope | Restrict shared picture access to currently published task blocks |
| 40 | cf54defc | FIN | Stage scope | Keep protected task resources in copies and issued work and provide accessible download icons |
| 41 | e0df18d7 | FIN | Stage scope | Limit FIPI task previews to the isolated local demo and record attribution rules |
| 42 | e6ccd7d7 | FIN | Stage scope | Filter and prioritize shared tasks by collection with stable paging |
| 43 | 101f1576 | FIN | Stage scope | Add private tutor programs with explicit lesson publication and inline materials |
| 44 | c70a03b2 | FIN | F1a | Define finance contracts for lessons without accounts, ledgers and receipts |
| 45 | b1893e82 | FIN | Stage scope | Load icon hints on demand and preserve keyboard focus across pointer actions |
| 46 | bb5573f2 | FIN | Stage scope | Add verified Yandex ID and VK ID sign-in with explicit consent and recovery |
| 47 | dc3b69ab | FIN | Stage scope | Defer the first pointer hint import until hover persists |
| 48 | 6a399511 | FIN | Stage scope | Add three local Codex design review skills and document their trust boundary |
| 49 | 1f9bd430 | FIN | Stage scope | Toggle versioned bank bookmarks and present task checks and solutions together |
| 50 | bdb2c9a4 | FIN | Stage scope | Update transitive semver dependencies and record gate failures before FC |
| 51 | 1a5a7215 | FIN | Stage scope | Wait for sign-in resources and close deleted student cards before socket teardown |
| 52 | d8b1798f | FIN | Stage scope | Upgrade Vite to 8.3.7, defer editor labels and wait for the invitation font |
| 53 | 00fd2944 | FIN | Stage scope | Record the one-time FC transition after the Vite upgrade |
| 54 | 604a29e9 | FIN | Stage scope | Record the project preference for GPT-6.3 Astra |
| 55 | 881de842 | FIN | Stage scope | Preserve focus and synchronize browser checks with loaded lists, dialogs and image requests |
| 56 | dd751c46 | FIN | Stage scope | Isolate Docker Hub pulls and verify Compose image digests in CI |
| 57 | 41449391 | FIN | FC | Balance Playwright projects across twelve CI shards and retain both FC gate failures |
| 58 | 4ba4da67 | FIN | FT | Verify pnpm setup and Playwright evidence and isolate the gate fixture |
| 59 | 5724fe2e | FIN | F2a | Withhold relationship content and channel notifications until student verification |
| 60 | fa282101 | FIN | F2 | Schedule lessons on unlinked cards and hand over future lessons safely |
| 61 | 21128287 | FIN | Stage scope | Restore the fourteen-day dependency policy and record the pre-deployment review |
| 62 | 77b8e496 | FIN | F3 | Let tutors schedule lessons for invited students without accounts |
| 63 | b6d2e1e0 | FIN | Stage scope | Isolate the operator-only VK Cloud rehearsal and verify its loopback profile |
| 64 | b717bc02 | FIN | F4a | Open tutor ledgers, preserve their history across card changes and guard pricing |
| 65 | d213d577 | FIN | F4b | Freeze lesson attendance and post idempotent charges and mark corrections |
| 66 | 83d4b6fa | FIN | F4c | Record tutor payments, corrections, fines, reversals and balance transfers with scoped ledger updates |
| 67 | f5a63cae | FIN | F5a | Manage tutor finances on student cards, lessons and groups |
| 68 | 27ac5d2d | FIN | Stage scope | Record acceptance and serve reviewed legal documents for the free public beta |
| 69 | 3ef44aa8 | FIN | F5b | Show tutors searchable balances and finish lesson finance reads across navigation |
| 70 | 35ac8b42 | FIN | Stage scope | Style OVC notification emails with responsive bilingual templates and inline illustrations |
| 71 | 670d4ae4 | FIN | Stage scope | Use OVC alone as the product name in project documentation |
| 72 | 51bfca9b | FIN | Stage scope | Partition API race tests in CI and record the one-time harness verification |
| 73 | a3cb921d | FIN | F6a | Expose shared student ledgers and process payment marks with scoped notifications |
| 74 | 1bfefc9a | FIN | Stage scope | Exercise keyboard navigation to the student chat hint |
| 75 | 47db979b | FIN | Stage scope | Pause optional email after verified hard bounces and complaints |
| 76 | 5dbbc855 | FIN | Stage scope | Verify the stale lesson price after the initial finance read |
| 77 | f941d607 | FIN | Stage scope | Batch homework withdrawal notifications by recipient |
| 78 | 411dab83 | FIN | Stage scope | Define operating exceptions and release checks for the free beta |
| 79 | 1cc03cba | FIN | Stage scope | Clamp the series limit to the final day of its target month |
| 80 | 30f8079a | FIN | Stage scope | Display each revealed structured answer part separately |
| 81 | 519a5feb | FIN | F6b | Bind payment receipts to marks and ledger entries with revocable viewer grants |
| 82 | e8c0b7cd | FIN | F7a | Show students their balances and lesson history and let them report payments with receipts |
| 83 | c08da1be | FIN | F7b | Let tutors review payment reports and attach receipts before reversal |
| 84 | 0f75c3a7 | FIN | F8a | Add tutor income and expense records, private receipts and monthly finance reports |
| 85 | d31df1f6 | FIN | F8b | Show tutors monthly reports and manage income and expenses with receipts |
| 86 | aa111ac5 | FIN | Stage scope | Introduce the responsive OVC tutor tour and verify public header navigation |
| 87 | 2f1540b6 | FIN | Stage scope | Limit each tutor to one active lesson room while retaining background recovery |
| 88 | ad5fdfd9 | FIN | F9a | Notify tutors of payment marks and limit low-balance reminders by audience and UTC day |
| 89 | e3ceebfc | FIN | F9b | Send opted-in tutors a morning summary of lessons and low balances in local time |
| 90 | 7d2322c1 | FIN | F10 | Keep private lesson notes visible only to the owning tutor |
| 91 | c1f59425 | FIN | F11 | Export role-scoped finance history and monthly reports without receipts |
| 92 | 66f64781 | FIN | F12 | Cover seven finance journeys and wait for the invited student’s home page |
| 93 | 3bce709d | FIN | Stage scope | Update the jsdom HTML parser to address GHSA-wp8c-jm64-5g84 |
| 94 | 30b94e49 | FIN | FB1 | Prefill the bank location from the latest published template source |
| 95 | c82a9b0e | FIN | Stage scope | Prepare BBB lesson entry and stabilize settings and chat reload checks |
| 96 | 6bc1ff51 | FIN | FB2 | Fit two complete bank results in the builder and align bank filters |
| 97 | fdebdda3 | FIN | Stage scope | Rate-limit INFO diagnostics for saturated meeting end hints |
| 98 | 3e072942 | FIN | Stage scope | Retry WebSocket connections that do not become ready within ten seconds |
| 99 | 1dd61219 | FIN | FB3 | Identify the last chat sender by tutor account instead of display name |
| 100 | 73e3f585 | FIN | Stage scope | Reserve ten student seats per video room and cap BigBlueButton at eleven participants |
| 101 | 8e237dff | FIN | Stage scope | Define demand and idle checks for a dedicated video host |

## FC ancestry

All commands below exited 0.

```text
git merge-base --is-ancestor 41449391 5724fe2e
git merge-base --is-ancestor 41449391 fa282101
git merge-base --is-ancestor 41449391 77b8e496
git merge-base --is-ancestor 41449391 b717bc02
git merge-base --is-ancestor 41449391 d213d577
git merge-base --is-ancestor 41449391 83d4b6fa
git merge-base --is-ancestor 41449391 f5a63cae
git merge-base --is-ancestor 41449391 3ef44aa8
git merge-base --is-ancestor 41449391 a3cb921d
git merge-base --is-ancestor 41449391 519a5feb
git merge-base --is-ancestor 41449391 e8c0b7cd
git merge-base --is-ancestor 41449391 c08da1be
git merge-base --is-ancestor 41449391 0f75c3a7
git merge-base --is-ancestor 41449391 d31df1f6
git merge-base --is-ancestor 41449391 ad5fdfd9
git merge-base --is-ancestor 41449391 e3ceebfc
git merge-base --is-ancestor 41449391 7d2322c1
git merge-base --is-ancestor 41449391 c1f59425
git merge-base --is-ancestor 41449391 66f64781
git merge-base --is-ancestor 41449391 30b94e49
git merge-base --is-ancestor 41449391 6bc1ff51
git merge-base --is-ancestor 41449391 1dd61219
```

## Full CI execution times

The coordinator log excludes queue time from execution. FT ran locally.

| Interval | Runs | Median |
|---|---|---|
| Before FC | [49887022679](https://github.com/klukashka/ovc/actions/runs/49887022679) (940 s), [49944407087](https://github.com/klukashka/ovc/actions/runs/49944407087) (766 s), [50050635364](https://github.com/klukashka/ovc/actions/runs/50050635364) (645 s) | 766 s |
| FC | [50119689918](https://github.com/klukashka/ovc/actions/runs/50119689918) (718 s) | 718 s |
| After FC | [50143353916](https://github.com/klukashka/ovc/actions/runs/50143353916) (834 s), [50159702985](https://github.com/klukashka/ovc/actions/runs/50159702985) (586 s), [50191242916](https://github.com/klukashka/ovc/actions/runs/50191242916) (904 s) | 834 s |
| At FX start | [50945652225](https://github.com/klukashka/ovc/actions/runs/50945652225) (763 s), [51013091300](https://github.com/klukashka/ovc/actions/runs/51013091300) (916 s), [51021178427](https://github.com/klukashka/ovc/actions/runs/51021178427) (967 s) | 916 s |

The last median exceeds 90% of 780 s (702 s). The before and after sets describe different changes and do not measure causation. The tooling reviewer compared the multisets of project, file and title in 49787950156 and 50119689918. Both contained 4,587 results (1,599 Chromium, 1,503 Firefox and 1,485 WebKit).

## Evidence review

The review covers the clean main revision above. The local demo checkout has unrelated modifications. It supplied no code for this review. Each corrective change passed its own full CI gate. A previous passing gate for the baseline does not cover this record.

- The tooling review classified 130 historical entries (80 reruns, 35 after-fix, seven fallbacks, eight harness). This is structural coverage. Some original logs and decisions are still unverified.
- For F6b the coordinator recovered the step logs from the retained archives. SHA-256 matched the recorded failed job step (50608824064) and all three evidence steps. On the original tree 50610551954 and 50611192175 recorded one and nine passes. On the changed tree 50613276506 recorded ten passes. This does not establish reproduction. The [superseded full gate](https://github.com/klukashka/ovc/actions/runs/50618830406) succeeded for b9f73baa on f941d607 according to GitHub. The local claim was released. This is not the final receipts revision.
- For F8b the archive digest and job digest for 50700764830 match. The two evidence job digests match. Run 50742244125 recorded a failing reproduction and 50744181597 recorded ten passes.
- Deferred to 10.5 by owner decision, still unverified. The six browser-state failure rows in the [limitations register](slice-10-known-limitations.md) require evidence that a later successful [full gate](https://github.com/klukashka/ovc/actions/runs/50050635364) cannot replace. The local authorizations explicitly exclude that substitution.
- Open history gaps: local finish records for 1bfefc9a, 5dbbc855, f941d607, 1cc03cba and 30f8079a were not found in the primary journal. That does not establish that checks were skipped. No second journal was found in the session scratch directories. Missing flaky-test declarations remain unverified. FT's 1,182 s was accepted by the owner before the FT merge. The Docker harness journal confirms a full local pass in 1,110.4 seconds and a successful finish for dd751c46, tree 9267e707d58cd0551bacd9f7eb6da13f9b768bcc. Mains power was uninterrupted and no sleep was recorded. The owner accepted this overrun for dd751c46 alone during FX, after its merge.

## Findings and dispositions

| ID | Severity | Evidence and effect | Status |
|---|---|---|---|
| FX-BE1 | Major | Migrations 66 and 67 leave old live and ended lessons without attendance. ReportForecast in backend/queries/finance_report.sql infers participants for them. PendingCharges requires attendance rows. This can overstate projected earnings and pending lesson count in the report and export. | 4836f386 restricts inference to scheduled lessons. API and export checks passed. |
| FX-BE2 | Minor | Student export recalculates all balances for each page in services/finance/export_student.go. | 10.5 by owner decision. Measure separately from the per-page access check. |
| FX-BE3 | Minor | services/finance/charge.go and posting.go issue multiple queries per participant. | 10.5 by owner decision. Query growth identified statically. Latency unmeasured. |
| FX-BE4 | Major, evidence | lesson_job_items_test.go:133 saw no waiter at the second lock in runs 50542449948 and 50796476169. | 10.5 by owner decision. Both observations retained without relaxing the tests. Cause unverified. |
| FX-FE1 | Minor | Records.tsx does not refresh expiring receipt addresses at the four-minute interval used in other lists. | d34f0631 passed the full gate on 5c33f560. |
| FX-FE2 | Minor | PaymentsPage.tsx and CardFinance.tsx retry the existing pages after a failure fetching the next one. | d34f0631 passed the full gate on 5c33f560. |
| FX-AUTH | Major, coverage | Production and fake external identity providers lack a shared contract suite under the testing rules. | 4b757378 adds a shared loopback TLS suite and separates scenarios. No live provider exercised. |
| FX-FILES | Minor | Requests mixing an owned program with an unavailable material or lesson can return conflict or an empty list. | 0da8b6f4 checks scope before version. An unavailable resource returns 404. A stale version returns 409. |
| FX-IMAGE | Major | The preview worker runs a local tag for the final image. The base digest does not pin the installed conversion packages or the resulting image. | 4abafce1 pins the final image ID and verifies the container before opening the object. Live verification remains necessary before enabling conversion. |
| FX-CI | Minor | release-age.test.ts allows reverting the two restored 14-day values before deploy exists. | Values currently match the decision. Regression protection goes to 10.5. |
| FX-PREVIEW | Minor | A partial job.cid can prevent later preview conversions. | 4abafce1 checks the job name, label and image before removal. Lost ownership data can require manual cleanup. |

## Rendered-screen review

Goal: a tutor chooses the month for the report or records, then records an operation on an unambiguous date. The following is a secondary review of retained synthetic F8b screenshots using the local ui-review checklist. The three tutor components MonthlyReport, Records and RecordDialog and styles.css have no diff from d31df1f6 to the review baseline. This does not prove that the complete application is unchanged.

| Screen and state | Role | Width and theme | Finding and resolution |
|---|---|---|---|
| Income and expenses after save | Tutor | 360 and 1280 light, 800 dark, Russian | The native field says December 2026. The language differs from the app in all three samples. Replaced in the calendar candidate. |
| Report, filled | Tutor | 360 light, Russian | The text between the arrows reads Декабрь 2026. Keep the label consistent across tabs. |
| Add record, new | Tutor | 360 dark, Russian | The date field fits and the native file input label is in English. The popup itself is outside the screenshot. |

Other screens, fresh interactions, assistive technology, loading and error states and local performance measurements are unverified here. The mock-up is outside the application and is not evidence of runtime behavior.

## Independent review coverage

- Backend correctness and performance: ledger and projection, lifecycle, roles, worker and export. Findings FX-BE1 through FX-BE4. Static analysis only. Query and memory measurements outstanding.
- Frontend correctness, browser and performance: report periods, marks, history, cache, pagination, focus, notes and live events. Partial static coverage. The short financial name target and uncertain write cases remain open in the limitations register.
- Tooling: CI topology, API split, test inventory, evidence series and harness records. Missing evidence remains an open question. FT (4ba4da67) fixed four recorded findings. The [dependency trial](fin-ft.md#dependency-decision) failed to build actionlint v1.7.12 with go.yaml.in/yaml/v4 v4.0.0-rc.6 (exit 1).
- Security, identity and money: T-1 through T-7, T-14, T-15, T-17, T-18, T-20, T-21, T-23, T-24, T-27 through T-29, T-31, T-32, T-34, T-44, T-48, T-52 and T-53 examined in the reviewed paths. Student ledger access, replay guards, summary construction and export boundaries reviewed. The provider coverage gap identified at baseline was addressed in 4b757378.
- Security, files: T-5, T-6, T-13, T-14, T-18, T-20, T-21, T-27, T-34, T-35, T-41, T-44, T-48, T-50 through T-53 examined for files, grants, receipt cleanup, import and storage. Actual operator content unverified.
- Security, tooling: T-13, T-14, T-17 through T-19, T-22, T-31, T-36, T-38 through T-41 examined for CI, dependency policy, administrative CLI and conversion. No light-tier marker in the 99-commit range. Runtime operator configuration unverified.

The documentation gate cannot certify outstanding runtime work.

The separate video and assignments reviewer examined T-9, T-10, T-12, T-19, T-25, T-26, T-30, T-36, T-38, T-50 and T-51 for answer visibility, enrollment, room seats, provider hints, resource grants and the local relay. T-11 recording delivery is unaffected. Actual provider configuration and T-49 repository settings are unverified. For identity and money alone the reviewer found T-8, T-16, T-33, T-37, T-42, T-43 and T-45 through T-47 unaffected. T-42 and T-43 apply to 411dab83 and 47db979b across the wider inventory. Independent verification of the operational controls remains outstanding. For T-49, c870175d, dd751c46 and 4ba4da67 changed gate.yml. FC changed Playwright test distribution. 51bfca9b changed the gate scripts. The tooling evidence above covers job selection and selected retained logs. It does not demonstrate a full review of workflow privileges, logs and artifacts.

## Follow-up decisions

The scope closes at the start revision for inventory purposes. The video host changes d4fc19ea and 12cc64dc landed later and belong to the next review. The owner approved separate corrections for the forecast, payment history and calendar, followed by provider contract tests, program material authorization and preview ownership. The owner scheduled CI consolidation before the first BOOK feature with unchanged coverage. The median at review start was 916 seconds. The last three follow-up gates through 4abafce1 had a median of 881 seconds, above the 702-second threshold for an owner decision. The owner assigned the outstanding historical evidence, T-42, T-43 and T-49 verification, FX-CI and the remaining F7b coverage gaps to 10.5 in the [limitations register](slice-10-known-limitations.md). The initial local gate failed. The final local result appears below.

### F5a and F7a refusal coverage

Static review of Operation.tsx and MarkDialog.tsx found separate focus handling for an uncertain submission and a definitive failure. An uncertain submission focuses retry. MarkDialog.tsx focuses the alert on a reported failure. The retained F7a disconnection review in the register showed key reuse. The closing review has not repeated the isolated lost-response scenarios for F5a and F7a or forced a server 422 through the student form. Replay tests cannot establish browser behavior after a committed write loses its response. The owner carried the two lost-response checks to 10.5. The alert path received static review under Q6.

### Additional rendered-screen review

The owner authorized a selective local Chromium review with synthetic data. The local build combined the three finance patches on 8e237dff. The first pass found a 16 px offset with the anchored dialog on phones. The second pass used an unanchored phone sheet. The desktop dialog remains anchored to its trigger.

| Screen | Conditions | Observation |
|---|---|---|
| Report and record month controls | Tutor, Russian and English, light and dark, 320, 360, 800 and 1280 px | Localized month names, selected month visible. |
| Record date | Same matrix | Leap day selection and keyboard focus return checked. The smallest measured day target was 44.56 by 44 px. No horizontal overflow across the 64 captures. |

After moving the calendar labels into both lazy language bundles, a third pass repeated the same matrix. This sample does not cover every student and tutor form, error state or assistive technology. It predates the video host change. Receipt refresh can coincide with a pending next-page request. If that request fails, automatic refresh may wait until the next interval. Manual retry remains available.

### Change checks before the gate

- [Calendar, first run](https://github.com/klukashka/ovc/actions/runs/51031767727). The initial bundle exceeded the unchanged 186 KB cap. The expired-receipt scenario waited for a formatted date without first blurring the edited field in all three engines. [Candidate bfa628c2](https://github.com/klukashka/ovc/actions/runs/51033985249) loads labels with the finance and payments sections, explicitly blurs the field and checks the formatted date before upload and after session renewal.
- [Forecast, first run](https://github.com/klukashka/ovc/actions/runs/51031810785). The second room returned 409 tutor_room_busy. [Candidate 0de5db5b](https://github.com/klukashka/ovc/actions/runs/51034417745) drains meeting cleanup before starting the next lesson.
- [History 36e73164](https://github.com/klukashka/ovc/actions/runs/51031796213) tests refresh, explicit retries and focus after pagination.
- [Calendar retry](https://github.com/klukashka/ovc/actions/runs/51043547375). On bfa628c2 Firefox failed to load a module in bank-basket.spec.ts:736. The cause is unknown. The owner approved one repeat of shard 9. It passed. The calendar patch was unchanged when rebuilt on 12cc64dc. The [full gate](https://github.com/klukashka/ovc/actions/runs/51046969141) passed on 5c33f560 at the first attempt, 1,083 seconds execution and four seconds in queue. The coordinator accepted tree c279a02d7affebfbd46ef77c560bf86cdcbd4821. The execution exceeded 780 seconds. The owner approved the fast-forward from 12cc64dc to 5c33f560. Finish confirmed the tree and the published main matched the candidate.
- [History correction](https://github.com/klukashka/ovc/actions/runs/51036155972). Adding the explicit timer cleanup return type resolved the lint failure. The bundle then exceeded 186 KB. [719c86fd](https://github.com/klukashka/ovc/actions/runs/51043562747) checks document visibility without an additional vendor export and passed change checks.
- After the calendar merge, the coordinator compared stable patch IDs against the reviewed commits. The [history](https://github.com/klukashka/ovc/actions/runs/51055889281) and [external sign-in](https://github.com/klukashka/ovc/actions/runs/51055902087) change checks passed on d34f0631 and aefbe4d3 respectively. The sign-in contract uses a loopback TLS server.
- [Program material checks](https://github.com/klukashka/ovc/actions/runs/51055915953) passed on ff673348. The tests cover missing scope, version conflicts, publication, duplicates and readable empty lists.
- [Preview checks on 77cb1f6e](https://github.com/klukashka/ovc/actions/runs/51055931041) reported G204 for both Docker invocations. Following owner approval and independent review, [8a3c3fba](https://github.com/klukashka/ovc/actions/runs/51060949887) passed with two source-anchored exclusions documented in the [development guide](../../docs/development.md). This evidence does not cover live conversion on the deployment engine.
- [Full history gate](https://github.com/klukashka/ovc/actions/runs/51064093805) passed on d34f0631 at attempt 1 with 876 seconds execution and three seconds in queue. The execution exceeded the 780-second target. The coordinator accepted tree 30e3cae687c3cff9a24b96171fa97e2eac199cd1.

### Published follow-ups

Each full gate passed on its first attempt. The coordinator verified the tested tree against main with finish before publishing each fast-forward. All five execution times exceeded the 780-second target. These commits and the calendar correction belong to the BOOK review inventory.

| Base | Published | Full gate | Execution (s) | Queue (s) | Tested and merged tree |
|---|---|---|---|---|---|
| 5c33f560 | d34f0631 | [51064093805](https://github.com/klukashka/ovc/actions/runs/51064093805) | 876 | 3 | `30e3cae687c3cff9a24b96171fa97e2eac199cd1` |
| d34f0631 | 4836f386 | [51068564531](https://github.com/klukashka/ovc/actions/runs/51068564531) | 848 | 4 | `f875913b61a2c8fa707f998344f2e7a8b5954a9c` |
| 4836f386 | 4b757378 | [51072066173](https://github.com/klukashka/ovc/actions/runs/51072066173) | 893 | 4 | `9066de8229b2fcda523452d50f22e9ddc18263d5` |
| 4b757378 | 0da8b6f4 | [51075619983](https://github.com/klukashka/ovc/actions/runs/51075619983) | 881 | 5 | `1e694dddd38cf7511765865ae8f83e25654a7715` |
| 0da8b6f4 | 4abafce1 | [51079286106](https://github.com/klukashka/ovc/actions/runs/51079286106) | 790 | 4 | `261266814ed732c339e95c6e02915c4221113c43` |

### Local full gate on 2026-12-22

The journal records an interrupted attempt at 14:46:47 UTC after 9.9 seconds on the same tree. Its cause is unknown. The subsequent run ended at 15:10:23 UTC. The owner ran the full list on published 4abafce1 in an isolated repository with base 0da8b6f4. Tree 261266814ed732c339e95c6e02915c4221113c43 matched the published revision. The gate failed after 1,396.3 seconds on mains power without sleep. Initial load was 4.45, final load 23.27. Two additional containers were present (the demo PostgreSQL and storage services at preparation). Load alone does not establish causation. All commands outside E2E passed. The E2E log SHA-256 is `88b815a3ba4bedb6f027a79db7bf1309b65b35c6dc5002d75eef3821b1b0895b`.

Of 5,102 browser tests, 5,098 passed. Each of the four scenarios passed in both other engines.

| Engine | Location in frontend/e2e | Observation |
|---|---|---|
| WebKit | finance-student.spec.ts:335 | The mark button was inactive after submission. The balance assertion did not run. |
| WebKit | homework.spec.ts:877 | The snapshot showed focus on Library. Diagnostics recorded a cancelled GET /api/v1/library. |
| Firefox | students.spec.ts:1323 | The search field still contained the query after clearing. |
| WebKit | students.spec.ts:1874 | The Messages link was inactive after Tab from the heading. |

The causes remain unverified. The earlier CI pass does not resolve this local failure.

### Local follow-up on 75b0d312

[Change checks](https://github.com/klukashka/ovc/actions/runs/51096089763) and the [full gate](https://github.com/klukashka/ovc/actions/runs/51100103459) passed. The full gate took 937 seconds with four seconds in queue. Finish confirmed tree `adc4fcc798e1346cfbf9e9321651cc5040764aca` on base 4abafce1. The owner approved publication. This follow-up belongs to the BOOK inventory.

The local journal records an interruption at 16:29:07 UTC after 1,429.7 seconds and a failed run at 17:41:49 UTC after 1,484.4 seconds on 2026-12-22. Both used the published tree. The latter ran on mains power without sleep with two other containers, initial load 2.83 and final load 28.04. The load does not establish causation. All commands outside E2E passed. E2E log 26.log SHA-256 `64b829e5000fadadfcf025125c1eb2ee54a3df0b31bd12d3b448583e927a5c7c`.

The four previously failing scenarios and the added cancellation check passed in all three engines. Of 5,105 tests, 5,100 passed. FX remained open at this point.

| Engine | Scenario | Observation |
|---|---|---|
| Firefox | lesson-lobby.spec.ts:509 (assertion at line 518) | Open again was absent after five seconds. The snapshot still showed Join lesson and a running device check. |
| Chromium | finance-tutor.spec.ts:1322 | Cancelled POST /api/v1/finance/balances/search. |
| WebKit | students.spec.ts:1645 | Cancelled GET /api/v1/students. |
| Chromium and Firefox | bank.spec.ts:516 | Both recorded a cancelled POST /api/v1/bank/shared/search. |

### Local follow-up on d46b2bd2

[Change checks](https://github.com/klukashka/ovc/actions/runs/51128793142) and the [full gate](https://github.com/klukashka/ovc/actions/runs/51133365094) passed at the first attempt. Execution took 967 seconds with 37 seconds in queue. Finish confirmed tree `d40ea7422b171473d2e6beaa7e5a95ddd02c8ee3` on base 75b0d312. The owner approved publication. This follow-up belongs to the BOOK inventory.

The owner-run local full gate on that tree failed at 19:48:13 UTC on 2026-12-22 after 402.1 seconds on mains power without sleep. Two other containers were present. Initial load was 3.22 and final load was 9.83. The backend race tests passed. OSV exited 1 on tools/docs/pnpm-lock.yaml for es-toolkit 1.52.0 ([GHSA-mc5p-3gj7-h877](https://github.com/advisories/GHSA-mc5p-3gj7-h877), corrected in 1.53.1). Log 8.log SHA-256 `989e43c2ac021451118bbbf83637e18812263e29d0e8940351d815af620ce584`. The remaining lane C checks and E2E did not run. This run did not reach the five previously failing cases.

### Final local verification and FIN closure

The separate [dependency gate](https://github.com/klukashka/ovc/actions/runs/51162978021) passed for cd26f59b, which updated the documentation lockfile to es-toolkit 1.53.2. This post-baseline commit enters the BOOK inventory. The owner ran the full local gate in an isolated repository on published commit `cd26f59be777efba252d55f00f846964b8633617` with parent d46b2bd2. The tested tree `f5bcdef2f19d98ec4c7aa1c9349c403d973ed926` matched published main.

- `gate start: power: mains; load: 1.39 2.46 2.57; other containers: 2`
- The owner confirmed there were no concurrent checks, builds, tests or measurements. The machine stayed awake on mains power.
- At 21:50:03 UTC on 2026-12-22 the full gate passed. Preparation took 0.7 seconds, parallel lanes 443.6 seconds and E2E 923.8 seconds. All 5,105 browser tests passed, including the five previous failures. The dependency scan passed with no exclusions added.
- Total wall time was 1,369.7 seconds. The owner accepted this NFR-6.2 overrun for FX alone. The last three passing local full gates on mains took 1,110.4, 1,182.0 and 1,369.7 seconds, with a median of 1,182.0 seconds. No passing battery gate intervened. The 600-second limit and the decision to consolidate checks before the first BOOK feature remain in force.

This record closes FIN on publication. The [limitations register](slice-10-known-limitations.md) preserves the deferred work for 10.5. The owner assigned the remaining interface checks, F2 card cases, F2a message access and banner, export and sign-in cancellation, lesson restart and actionlint compatibility to 10.5. The original reminder rule stands. BOOK inherits this closing record and subsequent changes outside the FIN inventory. The local result applies only to the tree identified above.
