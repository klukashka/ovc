# FC browser distribution

Candidate rebuilt on `1a5a7215` from `e78dfd41` on `1f9bd430`. Standard tier with a separate security review for verification policy (T-41). No rendered application change. The owner publishes the branch under the [finance plan](../plans/fin.md). No change to workflow commands, worker limits, retry policy, deadlines, test inventory, device presets or tag exclusions.

## Before FC

The three latest passing full gates at initial preparation measured [1,205 s](https://github.com/klukashka/ovc/actions/runs/49615389803), [764 s](https://github.com/klukashka/ovc/actions/runs/49622867122) and [743 s](https://github.com/klukashka/ovc/actions/runs/49626059575). The median exceeds the 702 s review threshold. The first run included 486 s of internal queueing. On the last run the slowest browser job took 705 s including 613 s in its run step. Backend tests also took up to 700 s including setup, so balancing browsers alone cannot guarantee a faster gate.

The last run's twelve list logs contain 4,587 passes across 52 spec files. Group whole files in descending registration count, putting each in the smallest group and swapping files to narrow the spread. The resulting groups have 380 to 387 registrations each before Playwright's shard boundaries. Future files use a stable path hash. More project switches may cost extra setup.

## Rebuilt candidate

The [initial change run](https://github.com/klukashka/ovc/actions/runs/49651826835) failed the frontend dependency scan on GHSA-rfgr-cjwv-66j6 in the unchanged lockfile. All twelve browser jobs passed with the same 4,587 results (1,599 Chromium, 1,503 Firefox and 1,485 WebKit), comparing engine, file and full title with multiplicity. The longest run step fell from 613 to 444 s. The longest browser job rose from 705 to 741 s. Job time outside run steps rose from 1,256 to 1,586 s in total. Dependency and browser installation alone rose from 726 to 1,078 s, including a system package retry on shard 9. This sample does not establish a faster gate.

The last three successful full gates before rebuilding took [743 s](https://github.com/klukashka/ovc/actions/runs/49626059575), [671 s](https://github.com/klukashka/ovc/actions/runs/49759780370) and [712 s](https://github.com/klukashka/ovc/actions/runs/49787950156). The median is 712 s. The latest baseline has the same test inventory after the semver update and the two browser lifecycle fixes. Its longest browser job took 673 s including a 578 s run step. The twelve jobs spent a combined 1,201 s outside their run steps. The rebuilt candidate needs its own coverage and timing comparison.

The [second change run](https://github.com/klukashka/ovc/actions/runs/49790931362) on `3719fcd2` failed lint on the return type of the test helper and failed one of 4,587 cases. Firefox reported a JetBrains Mono download failure in the external registration test. All other test results matched the baseline. The owner approved adding the explicit type and waiting for the invitation code and its font before leaving Today. The security review identified a potential exposure of the code in a single-element locator preview on timeout (T-18 and T-19). The test uses collection evaluation and returns only readiness booleans across this logging boundary. A previous [diagnostic run](https://github.com/klukashka/ovc/actions/runs/49783710578) observed completion about 5 ms before the settings transition. The cause of the previous interruptions remains uncertain. The new assertion checks the font result without changing deadlines, retries or the console policy.

## Acceptance

Check the project matrix in Vitest and compare all twelve CI logs with the baseline as multisets of engine, relative file and full title. Remove only the group number for this comparison. Failure matching retains the complete project name. Compare the slowest browser job and aggregate job setup costs before accepting the change. A missing result or a regression requires investigation before merge. The full gate and finish remain mandatory. FX records the first three passing full gates after integration.

## Readiness review

The standard and security reviewers found a coverage gap for mixed-case spec suffixes. The security reviewer also found missing dollar-sign escaping in full-path patterns. Both fixes touch the verification boundary T-41. Chromium accepts a case-insensitive spec suffix with a lowercase TypeScript extension. Firefox and WebKit keep the original case-sensitive suffix rule. The path test exercises dollar signs in both the root and the relative path. The review also clarified the F10 student JSON contract and marked documentation wording pending owner review. Local documentation checks are an editing aid only.

The scoped standard and security re-review found no remaining major issue. Its minor finding was addressed by distinguishing student detail and JSON export (null) from lists, calendar items, frames and the student workbook (field omitted).
