# BANK offline-to-online request diagnostic

Approved 2026-12-10: the owner instructed continuation after receiving this diagnostic scope and its approval question. This authorizes only the bounded diagnostic addition and one selected CI run below. Standard tier; security trigger: the E2E control/diagnostics boundary. This supplements the approved BANK picture/focus plan, whose native-offline mechanism must stop when it cannot establish the intended state.

## Evidence and problem

Change run 48617948728 tested 0ae007b76bf8727f8c1a2c7bcdffed14d307c646 and failed: 4455 E2E passed, 30 failed; backend jobs passed; frontend lint stopped on six findings. Seventeen new failures explicitly name the route-unregistration race. Six shared-picture cases failed fixture publication. Six automatic/repeated cases in Firefox/WebKit have timeout, width or diagnostic failures not individually explained by that race. One existing Messages separator case expected stored width 340 but observed 300. Full logs and checksums are preserved; no result is accepted by implication.

The route helper's resume/unregister/continue race and the missing minute-period worker preparation are corrected in the current r7 worktree, together with the six lint findings. These corrections are within the approved implementation scope. They do not establish the causes of all historical failures. Production code is unchanged from the manually verified r6 build.

## Limited diagnostic addition

Add passive, request-identity-bound observations only around the existing new BANK recovery scenarios in frontend/e2e/bank.spec.ts and builder-bank.spec.ts, with a helper in frontend/e2e/bank-picture-outage.ts. Observe the exact held image and automatic refresh requests: request observed; handler entered; offline applied; unchanged continuation started/completed; terminal success or failure; online restored; real response observed. For the image helper, handler entry and actual continuation are directly observable. For the shared HeldRequests refresh helper, record only caller-side release requested/completed plus native request/response/terminal events; these caller markers are not evidence of handler entry or completion. Do not change that shared helper or insert another interception handler. Events use fixed names and monotonically increasing local ordinals, at most 64 events per scenario, with a fixed overflow indicator. Classify a failure only as the known engine offline reason, known cancellation reason, other or absent. Do not retain or output raw failure messages, addresses, headers, bodies, tokens, participant data or source response content.

If an existing step fails, propagate its original failure and include only the bounded safe diagnostic snapshot in a structured diagnostic error. No caught error becomes success; cleanup still runs and cleanup failures remain failures. Observers are installed before the relevant requests, removed in finally, and hold no permissions to ignore diagnostics. Existing request-scoped expectations, exact terminal requirements and all assertions remain in force. No response mutation, route.abort, synthetic browser events, retries, extended timeout or new offline permission.

Record the final static review of the four existing fixture/lint corrections, then review the diagnostic addition under standard and security profiles. Because the current additional scoped reviewer is the last autonomous after-fix reviewer, this approval explicitly includes one fresh combined standard/security reviewer for the diagnostic addition and its integration with the corrections.

## One CI attempt

After the recorded review and local documentation aid, create a preserved one-commit candidate on current main without rewriting r6. Push in the permitted exact form. Dispatch one scope=change run selecting frontend-checks and e2e:1,e2e:6,e2e:7,e2e:10,e2e:11. These five existing shards cover the new BANK page/sheet scenarios in Chromium, Firefox and WebKit at the current unchanged test inventory. Verify the inventory against the runner's actual named results; a test not executed is not evidence. No test selection, project configuration or shard count changes. The selected shards retain their other existing tests, including the Messages separator case.

This is a diagnostic run, not acceptance or a gate. The owner accepts the remaining historical uncertainty only for this one observation on corrected test preparation. Preserve every prior result. Collect logs and SHA-256, classify each new failure and compare actual event order across engines. If the mechanism still cannot establish the state, or an unknown failure or incomplete cleanup occurs, stop without another dispatch and prepare the next concrete decision. Do not change the application merely to accommodate a fixture.

## Outcome and limits

A useful result names the exact point where a real held refresh becomes terminal relative to offline/online and unchanged continuation, or proves successful image recovery/focus with the existing assertions. Diagnostic evidence does not waive an unexplained failure. Shared-picture publication remains unverified until the corrected fixture actually succeeds; the prior generic operator error is not claimed fully diagnosed. The outside Messages failure remains open unless separately resolved or explicitly accepted.

No full backend repetition, full E2E dispatch, negative-control run, merge gate, merge/finish or BANK closure is authorized by this diagnostic decision. Local stack is stopped. Check other active sessions and gate claims before dispatch; no more than three working sessions, no concurrent heavy local work. After diagnosis, return to the previously approved negative control, complete rendered review and ordinary exact-tree gate only when their prerequisites are met under repository rules.

## Approved diagnostic reporter follow-up

On 2026-12-10 the owner explicitly approved one additional independent combined standard/full-security review of the prepared error-propagation correction, followed by the already authorized single selected CI diagnostic. The prior additional review found that the pinned Playwright reporter omits AggregateError.errors. A single failure is now thrown unchanged; combined scenario and cleanup failures retain the primary through cause and identify cleanup failure with a fixed event. Secondary error details stay in-process only. No extra runtime attempt, gate, merge or failure waiver is included.
