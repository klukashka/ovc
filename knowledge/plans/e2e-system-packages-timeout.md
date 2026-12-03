# Task plan: bound the CI runner's Ubuntu package download (`chore/e2e-system-packages-timeout`)

Status: approved by the owner on 2026-12-03 with option 1 and a 180 s first bound; implemented on `chore/e2e-system-packages-timeout` (pending owner review).

## Diagnosis

The slow e2e job is never slow because of its tests. Its step "Install the frontend dependencies and the Playwright browsers" stalls in the `apt-get` download that `playwright install --with-deps` runs. That download fetches 138 MB of system packages from `azure.archive.ubuntu.com`: GStreamer, FFmpeg codecs and fonts for Firefox and WebKit.

Measured from the job logs (`gh run view --json jobs`, `gh run view --log --job`):

| Run | Slow jobs: install step | Normal install step | Test step ("Run the job's entries") of all jobs |
|---|---|---|---|
| 47143431041 | e2e (8) 708 s: "Fetched 138 MB in 11min 10s (205 kB/s)"; e2e (11) 223 s | 44–87 s | 121–420 s |
| 47152389659 | e2e (1) 2147 s, e2e (9) 2145 s, e2e (5) 329 s | 44–123 s | 142–518 s |
| 47161261844 | e2e (8) 2849 s: "Fetched 138 MB in 46min 43s (49.1 kB/s)"; e2e (6) 2447 s, e2e (10) 456 s, e2e (12) 392 s | 46–108 s | 124–444 s |
| 47141699244 (change run) | e2e (3) and e2e (12) about 35 min each | — | — |

In the same run, e2e (4) fetched the same 138 MB in 5 s (27.3 MB/s). The browser downloads from `cdn.playwright.dev` took 2–4 s each even in the slow jobs. So the bottleneck is the runner's path to the Ubuntu mirror, which varies from runner to runner. With 12 jobs per gate, nearly every gate draws at least one slow one: the gates took 20 to 55 minutes, against about 10 minutes when no job is slow.

A secondary, smaller imbalance: with `fullyParallel`, Playwright shards by test count, in project order (chromium, then firefox-1..4, then webkit-1..4). So shards 1–4 run chromium tests in about 2–3.5 min, and shards 5–8 run Firefox tests in 6–8.5 min. Once the install stalls are gone, the slowest e2e job is about 9–10 min, close to backend-tests (1) at 7–11 min. Rebalancing per browser would save at most 2–3 min of wall time, so this plan leaves it out; it can be a later change.

## Options considered

1. **Recommended: bound the system-package download and fall back to a second mirror.** No new action, no new dependency. The step is split into three parts:
   - `pnpm install`;
   - `playwright install` (browsers only, from the CDN, which is fast);
   - `playwright install-deps` under a 180 s `timeout`. If that times out, the step points the runner's apt sources (`/etc/apt/sources.list.d/ubuntu.sources`) from `azure.archive.ubuntu.com` to `archive.ubuntu.com` and retries once under a 300 s `timeout`, keeping the partial downloads. If that also times out, the job fails at once with a named infrastructure error, for example `e2e_system_packages_download_timed_out`, instead of hanging for up to 47 minutes.
2. **`actions/cache` for the `.deb` files or the browser cache.** Fast and robust, but ADR-0026 allows only four actions. It would need an amended ADR, a changed repository Actions setting and a threat-model entry for cache poisoning. That is larger than this problem needs.
3. **The Playwright container image as the job container.** Its dependencies are preinstalled, but the Compose services and Docker access would have to be reworked. Too large.
4. **Installing only the dependencies of the browsers in each shard.** This helps only the chromium shards; the Firefox and WebKit shards still need the 138 MB.

## Change (option 1)

- `.github/workflows/gate.yml`: the e2e job's install step, as above, and the same split in the three steps that install the documentation tools' Chromium with `--with-deps` (`frontend-checks`, `docs-checks` and `evidence`) and in the `evidence` job's Playwright step. This touches `.github/workflows/`, so **the owner pushes the commit**, as AGENTS.md and ADR-0026 require.
- The retry logic is `tools/ci-system-packages.sh`, run from `harness/`, with its self-test `tools/ci-system-packages-test.sh`, which `tools/check-workflows.sh` runs with the other harness self-tests. The bound is kept by the script itself, which starts the command in its own process group and stops that group, rather than by GNU `timeout`, so the self-test also runs on macOS in a local gate. The self-test checks the source rewrite on a synthetic sources file and the timeout path with a command that sleeps, and touches no real apt.
- `docs/development.md` (the runner's tool sources table and the change-check table) and ADR-0026's Tool sources: the bounded download and the fallback mirror; T-39 of `docs/threat-model.md`: the residual on unpinned Ubuntu packages names both mirrors; all pending owner review.
- `knowledge/reviews/slice-10-known-limitations.md`: a `harness` row if the gate of this change needs the owner's local-gate exception, as the previous harness change did.

## Tier and trigger

- **Tier:** standard, with one standard reviewer.
- **Security trigger: met.** The change touches the CI harness, which is development configuration covered by ADR-0026, and an outbound network source: a second Ubuntu mirror over the same signed apt channel. So a security-profile reviewer runs too, and T-39 of the threat model, which names the unpinned Ubuntu packages, is amended.

## Acceptance criteria

1. `tools/check-workflows.sh` and the new script's self-test pass in the change run.
2. The self-test shows that, with a timeout of 1 s and a command that sleeps 5 s, the script rewrites the synthetic sources file to the fallback host and runs a second attempt. With both attempts timing out, it exits non-zero with the named error.
3. Measured over the next three full gates after the merge (36 e2e jobs):
   - every e2e job's install step finishes within 9 min: 180 s, plus 300 s, plus browser and pnpm time;
   - the slowest e2e job of each gate finishes in at most 15 min, against 19.5–55 min now;
   - each job's log says whether the fallback mirror was used.

   These go into a measurement note in `knowledge/reviews/`.
4. If any of those gates hits the named error, the error message is quoted and that gate is rerun as an infrastructure error under ADR-0018, with no hang.

## Risks

- **The fallback mirror can be slow too.** The bound then still turns a hang into a fast, named failure that a rerun can clear.
- **`timeout` stops `apt-get` part-way.** apt releases its locks when it exits and keeps partial files under `archives/partial`. The retry runs `apt-get` again through `install-deps`, which repairs an interrupted run's state; if it cannot, the retry fails with the named error.
- **The harness change is exercised only after it merges.** The gate of a harness candidate runs `main`'s harness. As with the previous harness change, the owner may need to approve a local gate or a one-off exception; that is decided when the change is gated.

## Implementation notes

The readiness reviews found that the runner's `ubuntu.sources` does not name `azure.archive.ubuntu.com` directly: the job logs show `Get:1 file:/etc/apt/apt-mirrors.txt Mirrorlist`, so the sources use `mirror+file:/etc/apt/apt-mirrors.txt` with the Azure mirror first. A rewrite of the host alone would have retried the same mirror. The fallback therefore replaces every mirror-list source as well as any direct `azure.archive.ubuntu.com` source with `http://archive.ubuntu.com/ubuntu/`. It fails with `ci_system_packages_primary_absent` when the file names neither, and with `ci_system_packages_rewrite_failed` when one remains after the rewrite.

Further changes from the reviews:

- **What the bound covers.** It covers the whole `install-deps`, the index update, download and installation, not only the download.
- **Stopping the command.** The script polls the whole process group during a 15 s grace before it sends `KILL`. Because `install-deps` runs `apt-get` as root through `sudo`, which the runner user cannot signal, the script also stops `apt-get` with `sudo -n pkill`. It does this, waits for apt and dpkg and repairs dpkg only when it is given the runner's own `/etc/apt/sources.list.d/ubuntu.sources`, so the self-test, which passes synthetic sources files, never touches the host's package manager. It stops apt's download helpers under `/usr/lib/apt/methods/` the same way. These runner-only steps (stopping `apt-get`, the waits, the dpkg repair and the `sudo tee` rewrite) have no automated test; they stay unverified until a CI job's log shows a fallback, which the measurement of acceptance criterion 3 records. Every exit of the script is a named infrastructure error: `ci_system_packages_download_timed_out`, `ci_system_packages_fallback_failed`, `ci_system_packages_primary_absent`, `ci_system_packages_rewrite_failed`, `ci_system_packages_manager_still_running` and `ci_system_packages_repair_failed`, apart from `ci_system_packages_failed`, a failure within the first bound, which passes the command's own exit status on. It completes an installation it interrupted with `dpkg --configure -a`, failing with `ci_system_packages_repair_failed`, and stops the group when it is itself signalled.
- **Failure names.** A failure after the fallback is the named infrastructure error `ci_system_packages_fallback_failed`.
- **The bound comparison.** The bound is compared with `-gt` on whole seconds, so a command that finishes at once is never taken for a timed-out one.
- **Self-test cases.** The self-test adds a mirror-list source, sources that name no primary source, a failure after the fallback, and a check that the stalled command's own background child is stopped too.
- **Harness lists.** ADR-0018, ADR-0026 and the development guide list the script among the files whose change makes a `harness` candidate.
- **Threat model.** T-39 names the replay of an older signed index over plain HTTP as an accepted residual.
