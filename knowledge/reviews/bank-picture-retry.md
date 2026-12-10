# BANK same-address picture recovery verification

2026-12-10. Implementation in progress; no readiness verdict.

## Scope and authorization

The owner approved the [implementation plan](../plans/bank-picture-retry.md), including native offline limited to the regression browser context, documentation, independent standard/security reviews, rendered review and a new gate. Tier: standard. Security trigger: signed downloads, test fixture permissions and verification policy. Initial independent reviews found defects; a fresh scoped standard/full-security review confirmed their fixes with no new findings. Automated runtime checks have not run yet.

The prior candidate `2cdd9d11a99b56c4e5d3e3d1e601ba17aefcbcc9` on base `b4a32e441ee9c0556ef9b6350f02d4925f1df606` remains preserved on its original branch. Its tree was `b62c03505fe1c4cff922da98e480a0a7032e908d`. CI gate [48406828058](https://github.com/klukashka/ovc/actions/runs/48406828058) completed successfully, but rendered review subsequently found incomplete image recovery, so it was not integrated. Its claim was ended with the standard `merge-gate.sh release --run 48406828058` command, exit 0, retaining the run identity. That success does not certify this changed candidate. No source history was rewritten and main remains at the base. The replacement branch is `fix/bank-review-frontend-r6`, constructed by switching from main and squashing the prior change before this repair.

## Observed failure

On the production frontend build with synthetic data and a real isolated API/storage/database, an API outage caused the bank sheet's picture and metadata refresh to fail. After restart, Retry removed the metadata refusal but the image remained complete with naturalWidth === 0. Collapsing and re-expanding loaded the same exact address with naturalWidth === 480. The latter address equality was checked in memory, without logging the signed URL. Light and dark refusal states were inspected at 360/800/1280 px. The dark server test clock advanced from 12:15 to 12:16 within one five-minute signing window; the machine clock was unchanged. No fabricated response or intercepted response body was used. Browser internal cache behavior is not claimed diagnosed.

## Checks and review

- New CI change checks: not run.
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
