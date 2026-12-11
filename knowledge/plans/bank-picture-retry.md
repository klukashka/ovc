# BANK same-address picture recovery

Approved by the project owner on 2026-12-10: implementation and verification with native offline limited to the test browser context. The separate student deadline/status overlap is not included.

## Problem and evidence

Candidate `2cdd9d11a99b56c4e5d3e3d1e601ba17aefcbcc9` remains unchanged and unmerged, on main `b4a32e441ee9c0556ef9b6350f02d4925f1df606`. A real isolated API outage produced BankSheet image failure and refresh refusal. After restart, Retry removed the notice but the image remained complete with naturalWidth === 0. Collapsing and reopening loaded the same exact address with naturalWidth === 480. Both themes were observed. The dark clock from 12:15 to 12:16 stays inside one deterministic five-minute signing window. Refresh preserves list/task/block identity; Pictures uses stable image keys, so unchanged src does not initiate another resource load. Historical browser internals are not claimed diagnosed.

## Desired behavior and scope

A successful address refresh can retry an image even when the signed URL is unchanged. Only the picture subtree is remounted; filters, answers, check results, expanded solutions, selections and task disclosure state stay intact. One automatic retry per failed address remains bounded. A repeated image failure must leave an explicit user Retry available rather than hide the problem merely because metadata was fetched. Clear the image failure only after actual image load; keep it distinct from metadata failure. Removed tasks, superseded results and unmounted pages cannot receive stale image callbacks. Preserve existing focus behavior for automatic refresh and manual Retry removal.

Do not alter signed URLs, authorization, expiry windows, no-referrer, origin checks, application timeouts or existing assertions. No layout/region change and no remote design tool. No work on the separate student deadline overlap in this change.

## Files and implementation order

1. Record the approved plan, its contracts and test mechanism before implementation. Preserve existing candidate and gate history.
2. Change bank/search.ts and the bank view pipeline (BankPage.tsx, BankSheet.tsx, BankTaskSection.tsx, TaskBlocks.tsx): one picture revision per actual successful refresh commit, not per awaiting callback; image load/error bookkeeping scoped to current results; bounded automatic retry and explicit manual retry. A narrowly optional image-load callback in assignment/StudentBlocks.tsx may be added only if required to observe the real load; unchanged consumers retain existing behavior and are included in regression scope.
3. Add real browser regressions in e2e/bank.spec.ts and builder-bank.spec.ts, plus narrowly shared helper/strict diagnostic expectations. Use a real API/PostgreSQL/storage fixture and existing frozen server clock; do not synthesize response data.
4. Update knowledge/design/web/pages.md, the BANK plan/review and known-limitations records, and docs/threat-model.md T-27/boundary mapping (wording pending owner review). Record the approved narrowly scoped offline fixture exception in ADR-0009/AGENTS; no general mocking permission.
5. Run selected CI change checks, standard and separate security reviews, real built-in rendered review at 360/800/1280 px in both themes, and a new exact-tree gate. Existing gate 48406828058 covers only the old tree and cannot certify the fix. Resolve its outstanding claim through the normal gate lifecycle before new dispatches, never remove the lock by hand.

## Approved regression mechanism

Approved mechanism: native BrowserContext.setOffline(true/false), scoped only to these BANK failure/recovery regressions. Hold the initial real image request using the existing allowed unchanged route continuation, put only that browser context offline, then release it unchanged. Observe real image/search failure, restore connectivity, and use Retry as the single Act. No route.abort, fulfill, fetch, fabricated HTTP responses, request mutation or global network changes. Always restore the context in finally. The owner approved this narrow test scope on 2026-12-10; its engine behavior is unverified until CI. If the mechanism cannot establish the intended state, stop rather than weaken assertions or introduce an unapproved fallback. Exact expected diagnostic events are allowed only for the bounded outage; other errors remain failures.

Alternative: a new fixture-owned API stop/start controller preserving its database, storage, port and test clock. This avoids browser network emulation but expands deployment.ts lifecycle and cleanup work. It is not part of the recommended implementation unless the owner selects it.

## Acceptance and verification

Standard tier; security trigger applies to signed downloads, test control/fixture behavior and any verification-policy record. One fresh standard and one separate fresh security-profile reviewer, with the normal after-fix rules.

Named regression cases cover BankPage and BankSheet: Retry after a failed picture reloads the same address with naturalWidth greater than zero; input/selection/disclosure state persists; focus follows existing Retry rules. Separate cases prove a successful automatic refresh reloads a failed same-address picture without duplicate refreshes, a repeated failure has a usable explicit Retry without an automatic loop, and stale load/error callbacks cannot change new result state. An unfixed-tree negative control must fail on the naturalWidth requirement, not merely a changed key or a mock event. All evidence runs are CI and follow existing dispatch/claim rules.

Change checks cover frontend static/build/format/unit checks, required E2E shards, documentation and Gitleaks; choose the full job set if policy/helper paths are unlisted. The final gate is full. No local automated check is authorized by this plan. Local manual stack runs alone and is stopped before CI/gate work. Other sessions are checked before dispatch; no more than three working sessions and one gate at a time.

## Existing owner decisions

The separately approved omission of screenshots for four busy states, Library Duplicate 409 and two builder text-load-failure placements remains exactly that scope. This new image defect is not waived. Preserve its separate repository record immediately after integration, before BANK closes; record the actual resulting commit identity and original reviewed candidate without silently widening the exception. No failed test or gate is accepted by this plan.

## Execution detail: strict diagnostic lifecycle

The approved strict diagnostic expectations require a revocable, request-scoped phase instead of the existing lifetime pathname allowance. Its implementation includes `frontend/e2e/fixtures.ts`, `frontend/e2e/browser-diagnostics.ts`, `frontend/e2e/diagnostic-expectations.ts` and the associated state-machine tests in `frontend/scripts/diagnostic-expectations.test.ts`, consumed by the BANK outage helper. This implements the existing exact-request/outage-phase criterion; it grants no additional network operation, response substitution or exemption for other tests. The real shared-picture fixture in `frontend/e2e/bank.ts` supplies answer/check preservation coverage. The independent security review confirmed this scope interpretation. All these paths belong to the final diff and its checks and scoped security re-review.

## Approved focus follow-up

The owner approved the [sheet Retry focus follow-up](bank-picture-sheet-focus.md) on 2026-12-10 after manual review reproduced lost focus outside the open modal. It adds the optional RefetchFailed focus callback and the BankSheet heading target, preserving other callers and deliberately moved focus. It is included in this candidate and its checks and scoped re-review.

## Approved real API outage replacement

The owner approved the [real API outage fixture plan](bank-picture-real-api-outage.md) on 2026-12-10 after diagnostic run 48635356850 proved that native browser offline does not reliably establish the intended held-request failure across engines. That plan supersedes the browser-offline mechanism above; the original failures and method remain recorded as history, not current implementation authority. Application recovery and focus criteria remain unchanged.
