# BANK same-address picture recovery verification

2026-12-10. Implementation in progress; no readiness verdict.

## Scope and authorization

The owner approved the [implementation plan](../plans/bank-picture-retry.md), including native offline limited to the regression browser context, documentation, independent standard/security reviews, rendered review and a new gate. Tier: standard. Security trigger: signed downloads, test fixture permissions and verification policy. Initial independent reviews found defects; a fresh scoped standard/full-security review confirmed their fixes with no new findings. The first automated run failed as recorded below; the corrected diagnostic candidate is not yet executed.

The prior candidate `2cdd9d11a99b56c4e5d3e3d1e601ba17aefcbcc9` on base `b4a32e441ee9c0556ef9b6350f02d4925f1df606` remains preserved on its original branch. Its tree was `b62c03505fe1c4cff922da98e480a0a7032e908d`. CI gate [48406828058](https://github.com/klukashka/ovc/actions/runs/48406828058) completed successfully, but rendered review subsequently found incomplete image recovery, so it was not integrated. Its claim was ended with the standard `merge-gate.sh release --run 48406828058` command, exit 0, retaining the run identity. That success does not certify this changed candidate. No source history was rewritten and main remains at the base. The replacement branch is `fix/bank-review-frontend-r6`, constructed by switching from main and squashing the prior change before this repair.

## Observed failure

On the production frontend build with synthetic data and a real isolated API/storage/database, an API outage caused the bank sheet's picture and metadata refresh to fail. After restart, Retry removed the metadata refusal but the image remained complete with naturalWidth === 0. Collapsing and re-expanding loaded the same exact address with naturalWidth === 480. The latter address equality was checked in memory, without logging the signed URL. Light and dark refusal states were inspected at 360/800/1280 px. The dark server test clock advanced from 12:15 to 12:16 within one five-minute signing window; the machine clock was unchanged. No fabricated response or intercepted response body was used. Browser internal cache behavior is not claimed diagnosed.

## Checks and review

- New CI change checks: failed on candidate `0ae007b76bf8727f8c1a2c7bcdffed14d307c646`; see the recorded run below.
- Negative control on unfixed image recovery: not run.
- Initial standard review: failed on an undeclared test-fixture identifier (major), with Arrange–Act–Assert and coverage findings; fixed and confirmed by the scoped re-review; CI execution pending.
- Initial separate security review: failed on signed-address assertion output and lifetime diagnostic exemptions (both major); fixed and confirmed by the scoped full-security re-review; CI execution pending.
- New exact-tree full gate: not run.
- Integration and finish: not run.

## Rendered-screen review

Partially completed on the repaired production build; the complete BANK screen/state matrix remains pending. The observations below distinguish the unfixed candidate from the repaired build. The isolated manual-review API, preview, browser tab and compose project were stopped after diagnosis, preserving volumes and leaving other sessions' processes untouched. The separately approved screenshot omission does not accept this functional defect or replace the repaired-state review.

## Residual scope

The separate existing overlap of a student's homework status and deadline at 800 px is not changed or accepted by this plan. The owner has not answered its disposition question. The previously accepted omission of four transient busy states, Library Duplicate 409 and two builder bank-text load-failure placements remains limited to those states and must receive its separate durable record before BANK closure.

## Initial review follow-ups

Both independent reviews covered the complete staged/unstaged candidate against the base, including the new files. Their reports remain in private session scratch. The test-fixture identifier, assertion output, phase lifetime, test structure and missing terminal-event coverage were corrected before CI. The fresh scoped standard/full-security review passed without new blocker, major or minor findings. The diagnostic fix touches boundary 9/T-41 and received the full security profile in the scoped re-review. The signed-address assertion-output fix also touches the download/diagnostics boundary T-18/T-27. No reviewer ran a local check or certified the repaired runtime behavior.

The local documentation aid initially exited 127 because its pinned dependencies were absent. After a frozen install, it exited 1 with `docs/threat-model.md:620 error MD012/no-multiple-blanks Multiple consecutive blank lines [Expected: 1; Actual: 2]`. The extra blank line was removed. These local aids are not CI change-check or gate evidence.

After the Markdown correction, the sandboxed local aid passed link checking but could not launch its Chromium diagram renderer (exit 1). Running the same permitted aid with browser-launch access completed with exit 0: `6477 Total`, `2116 Unique`, `4701 OK`, `0 Errors`, `1776 Excluded`, followed by all six diagram-bearing documents. This is a local aid only; CI remains authoritative.

## Repaired picture observation and focus follow-up

The built-in browser inspected the repaired production build against the isolated real API, PostgreSQL and storage with synthetic accounts. Stopping only the API produced a failed Sheet image (`complete: true`, `naturalWidth: 0`). Restarting the API and clicking Retry loaded the exact same address, compared only in memory, with `naturalWidth: 480`; the selected task and disclosure remained. The shared test clock was still in the same signing window (12:16 to 12:16:01 UTC on the synthetic fixture date). Dark rendered recovery was inspected at 1280/800/360 px; the picture stayed within the available content width. This observation is not a three-engine automated result or completion of the whole rendered matrix.

The natural Retry-removal path left `document.activeElement` at BODY outside the still-open dialog. The owner approved the [minimal focus follow-up](../plans/bank-picture-sheet-focus.md); implementation and real E2E are included. The subsequent manual observation below exercises the repaired focus; automated E2E remains pending. The manual stack and owned browser tab were stopped, the viewport override reset, and only the owned compose project was removed with volumes preserved.

## Approved focus repair: observed result

The repaired build was exercised in the built-in browser against the same isolated real stack, first in dark theme and then in light theme. In each theme, stopping only the API, expanding the selected picture task, restarting the API and clicking Retry gave `naturalWidth: 0` then `480`, with exact address equality compared in memory. The actual active element after the notice disappeared was the open dialog's H2, “Из банка заданий”; selection and expanded content remained intact. Recovered light and dark screens were inspected at 360, 800 and 1280 px. At 360 px the image stayed within the scrollable content and the fixed heading and action remained available. These are manual observations in one browser, not three-engine E2E evidence. Screenshots were inspected in the session; this record does not claim that image files were archived.

The fresh scoped standard/full-security reviewer confirmed SEC-1, SEC-2, the undeclared fixture identifier, AAA structure, actual terminal-event coverage, repeated Retry and the approved focus code, with no new findings. The review's source verdict is passed; runtime readiness is still unverified. The reviewed tracked diff SHA-256 was `90ccd5d7f861746d39d803ac46f2bc5fcebcf7e96638bce704b74cad33b0196d`, and the new outage helper SHA-256 was `1c5597516c21fa19ee24ba749f5ee2ebbfa193e8cfd33818c902ac71bd0b3cda`; subsequent changes to this record add evidence only. No test execution is inferred from the static review.

Still pending: CI change checks, the unfixed-tree image-width negative control, three-engine focus and cleanup checks, the remaining BANK rendered matrix, and the exact-tree merge gate. The moved-focus and close-before-completion scenarios are implemented but are not claimed manually exercised here. After the focused review, the owned browser tab was closed and the viewport override reset; API and preview were stopped, followed by the owned compose project without deleting volumes.

## First repaired candidate: CI findings

[Change run 48617948728](https://github.com/klukashka/ovc/actions/runs/48617948728) tested commit `0ae007b76bf8727f8c1a2c7bcdffed14d307c646`, tree `e0f6d8aceae0e1c5a2da768d56ccec30f554f54f`, on base `b4a32e441ee9c0556ef9b6350f02d4925f1df606`. It failed. All three backend test shards and backend-checks passed; E2E reported 4455 passed and 30 failed. Twenty-nine failures are in the new BANK cases, and one is the existing WebKit Messages separator case. The run is a change check, not a merge gate; no merge or finish occurred.

The full logs were fetched through the main gate script with exit 0, with inherited GIT_CONFIG entries removed for that read-only command as the script requires. The archive SHA-256 is `ab320eb5cc8f793748491b24241aceefc4cc6acc311e5a8e81b164480615b984`; the SHA256SUMS file's SHA-256 is `d79f0b31f193753bac468cfdef77c324e72116da32920e36cfe64c3dc99446f1`. The previous source-review pass and manual observation do not supersede these failures.

- Frontend lint found six errors: unnecessary optional chaining in `bank-picture-outage.ts:107`, preferred optional chains in `diagnostic-expectations.ts:304,321`, and void shorthand callbacks in `scripts/diagnostic-expectations.test.ts:335,345,398`. Formatting, unit tests, build and subsequent frontend checks did not run after lint stopped the job. The new revision removes the unnecessary chain, uses equivalent optional-chain guards and explicit callback bodies; no rule or assertion changes.
- Multiple new browser cases report `route.continue: Route is already handled!` at `bank-picture-outage.ts:25`. The pinned Playwright 1.63 implementation shows that removing a handler can continue an in-flight route itself. The helper released its barrier and unregistered before awaiting its own continuation. The new revision uses a one-use handler and cached release Promise, waits for the entered continuation before unregistering, and propagates errors. It does not fabricate responses or weaken the terminal checks. Runtime proof remains pending.
- Two shared-picture cases per engine fail the fixture's `bank publish` command. Independently, the fixture's single tick on an unchanged clock can skip the minute-period `bank.picture_move` job: its due check compares the prior run plus the period to now. The new fixture advances the existing server test clock by 60 seconds before tick, before opening the browser or minting the signed addresses compared by the test. The recovery interval itself remains fixed. Actual import/publish private process logs are not in the fetched standard CI log archive, so the minute-period defect is not claimed to establish the cause of every historical publish refusal.
- Some new cases also report timeout, closed-page cleanup or expectation failures. Their causal relationship to the route defect has not been established individually; they remain unverified until corrected checks and review establish the terminal behavior.
- Existing `[webkit-3] e2e/messages.spec.ts:113` case “Enter on a chat list separator clamped by the window saves the 340 px default” expected `340`, received `300`, and exhausted its existing 5000 ms predicate deadline. This candidate does not change that test or the separator implementation. Its cause is not established, and this record neither accepts it nor labels it a proven flake.

The failed commit remains preserved on `fix/bank-review-frontend-r6`. The next candidate is being rebuilt without history rewriting on `fix/bank-review-frontend-r7`, with only the diagnosed fixture and lint corrections beyond that commit. Additional independent scoped standard/full-security review of those four fixture/lint corrections completed without new findings. It did not establish runtime success or explain the remaining automatic-refresh failures. No repeat CI or gate has yet been dispatched for these corrections; the negative control is still pending.

## Offline transition diagnostic authorization

On 2026-12-10 the owner instructed continuation after the [bounded diagnostic plan](../plans/bank-picture-offline-transition-diagnostic.md) and its approval question were presented. The authorization covers safe request-identity observation, one fresh combined standard/full-security reviewer, and one diagnostic change dispatch selecting frontend-checks and E2E shards 1, 6, 7, 10 and 11. It does not authorize another gate, a merge, an automatic repeat or acceptance of unexplained failures. The production source is unchanged from the first repaired candidate. At resumption, main and origin/main both remained at `b4a32e441ee9c0556ef9b6350f02d4925f1df606`, no open pull request was listed, and the recent CI runs were all completed.

The diagnostic implementation observes at most 64 enum-only events per scenario, with request ordinals and an overflow flag. It serializes a snapshot only when the observed scenario fails; the original and cleanup failures remain error causes. Image route-handler entry and continuation are observed directly. Refresh release markers describe calls to the existing shared helper, not its internal handler. Global afterEach cleanup remains outside this snapshot and retains its ordinary failure reporting. Observers are detached in finally. No application source changed relative to `0ae007b76bf8727f8c1a2c7bcdffed14d307c646`. The additional combined standard/full-security review and the authorized CI diagnostic are pending.

The local documentation aid before review returned exit 0: `6481 Total`, `2119 Unique`, `4704 OK`, `0 Errors`, `1777 Excluded`, and six diagram-bearing documents rendered. This is a local aid, not a change-check pass.

## Diagnostic reporter finding

The newly authorized combined standard/full-security review found a major diagnostic defect before any runtime dispatch: the pinned Playwright reporter serializes an Error's message, stack and cause, but not AggregateError.errors. The original wrapper could therefore replace the actual scenario failure with a generic aggregate message. The correction throws a single failure unchanged; for a scenario failure followed by cleanup failure it exposes the original scenario failure through cause and records a fixed cleanup_failed event, retaining both errors in the in-process aggregate. The second error's raw details remain only in that aggregate, not in the snapshot or CI reporter; cleanup still fails the scenario. No assertion, deadline, expected diagnostic or application behavior changes. Prettier write completed with exit 0; no runtime check or CI dispatch has occurred. The corrected source has not received a fresh independent review.

The owner explicitly approved the additional independent combined standard/full-security review on 2026-12-10, followed by the previously authorized single diagnostic CI dispatch. The review is in progress; the runtime attempt has not been used.

The authorized fresh scoped standard/full-security review passed with no new findings. It confirmed the original Error.cause reporter path in pinned Playwright 1.63.0, the fixed cleanup marker, safe bounded fields, unchanged production source and preserved assertions/deadlines. The six executable files were unchanged through its final hash refresh; bank-picture-outage.ts SHA-256 was `c71f581f07eaf3e11d1a398ec7f21a69378ad2f29efaed98afe5fae72fbb3378`. Runtime, actual fixture publication, cross-engine observations and the outside Messages failure remain unverified. The following selected CI run is diagnostic only; no gate or integration is authorized by this result.
