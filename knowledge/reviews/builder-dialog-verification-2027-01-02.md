# Builder and library dialog checks

The [full gate for `8401dd77`](https://github.com/klukashka/ovc/actions/runs/53207467720/job/164768565137) passed the earlier Firefox builder and WebKit library scenarios but failed `builder blocks › an all-spaces rename shows a validation message and is not saved` in `firefox-2`. The field-value assertion passed, but the subsequent visibility assertion for `Enter a title` at `builder.spec.ts:1423:68` did not. The log does not show whether the browser dispatched `submit` for that click. The SHA-256 of E2E shard 2's `13_Run the job's entries.txt` is `1ebbd2390678cff5b88d47e8e14d03b05ce1f28c5f74d7f1b2b4197e448509fb`.

Local Firefox diagnostics used `31411309`, the real builder and API, disposable PostgreSQL and S3, no browser request mocking and synthetic assignments only. All 38 pointer submissions and all 38 Enter submissions reached the form with three spaces and no non-whitespace characters. They showed the validation message, produced no template PUT and left the persisted title unchanged. The final 20 executions installed the diagnostics before typing, so recording did not add a wait between the value assertion and submission. These results did not reproduce the CI failure or establish an application defect. The local diagnostics support the review and do not count as CI evidence.

The original pointer scenario now waits for the scoped validation alert and invalid state before advancing the fake clock. The advance remains part of the no-write and persisted-title checks. This makes the validation wait independent of advancing the debounce clock. The previous keyboard-entry and download-dialog synchronization changes are carried from `8401dd77` onto the updated baseline. The release changes for js-yaml and ws are already present in `8dace4da`.

| Local diagnostic log | Tests passed | SHA-256 |
| --- | --- | --- |
| `ovc-firefox-blank-probe.log` | 16 | `f1cc8e4c333d1bc0448690681311855b743f9314c13d4ed0ff2441a2019697ac` |
| `ovc-firefox-blank-probe-40.log` | 40 | `1616c47d5288527c07289e6275d5bcf696615bfffc4ddda253886b3e7a4523ea` |
| `ovc-firefox-blank-probe-nosubmitgap.log` | 20 | `b3348b22baf2fbab4a8b692b4b8dd42ab0dd122f9f80965e637c27b732e9bb5f` |
| `ovc-firefox-blank-fixed.log` | 8 | `72e5e2cdc83fe857ea5a1d30665419a4cb3341bc694b7a3949aa5a131384d678` |
