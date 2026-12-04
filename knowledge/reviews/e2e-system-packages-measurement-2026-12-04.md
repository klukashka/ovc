# Bounded Ubuntu package download: measurement after the merge (2026-12-04)

This note records the measurement that acceptance criterion 3 of the [task plan](../plans/e2e-system-packages-timeout.md#acceptance-criteria) asks for. The change `chore/e2e-system-packages-timeout` (commit `6d5b1095`, tested tree `b502d70b47a2be0073b5ae5d0c8e10df79d79f60`) runs Playwright's `install-deps` through `tools/ci-system-packages.sh`. That script stops the download after 180 s, points the runner's apt sources at `archive.ubuntu.com` and retries once within 300 s. The change merged on the CI gate run <https://github.com/klukashka/ovc/actions/runs/47201331533>, which ran `main`'s earlier harness, so the first gates that ran the new step are the full gates after it. The `harness` row of the change in [the slice 10 known limitations](slice-10-known-limitations.md#gate-reruns-and-failed-gates-before-an-after-fix-gate) cites this note.

## Method

- **Gates measured.** Every `full` run of `gate.yml` from the merge to 2026-12-04 05:30 UTC: eight gates with 96 end-to-end jobs. The plan asks for three gates. Failed gates are included, because each of them failed in a test, not in an install step.
- **Step and job times.** They come from the step and job timestamps that `gh run view <run> --json jobs` reports. The install step is "Install the frontend dependencies and the Playwright browsers", which also runs `pnpm install` and the browser download.
- **Mirror lines.** Each job's log was read with `gh run view --log --job=<id>` on 2026-12-04, within GitHub's 3-day log retention. The SHA-256 values below are of that output.
- **Bounds.** Criterion 3 sets them: each install step within 9 min (540 s), and the slowest end-to-end job of each gate within 15 min (900 s).

## Results

| Gate run | Commit | Result | End-to-end jobs | Longest install step | Slowest end-to-end job | Jobs that used the fallback |
|---|---|---|---|---|---|---|
| <https://github.com/klukashka/ovc/actions/runs/47201331533> (merge gate, earlier harness) | `6d5b1095` | success | 12 | 1379 s, `e2e (11)` | 1692 s, `e2e (11)` | not applicable |
| <https://github.com/klukashka/ovc/actions/runs/47207949757> | `07271ad5` | failure | 12 | 259 s, `e2e (8)` | 755 s, `e2e (8)` | 2 |
| <https://github.com/klukashka/ovc/actions/runs/47210968693> | `38b29b92` | success | 12 | 238 s, `e2e (7)` | 715 s, `e2e (7)` | 2 |
| <https://github.com/klukashka/ovc/actions/runs/47213911518> | `d84d1984` | failure | 12 | 268 s, `e2e (10)` | 686 s, `e2e (6)` | 4 |
| <https://github.com/klukashka/ovc/actions/runs/47225378431> | `6291d4d0` | failure | 12 | 192 s, `e2e (5)` | 612 s, `e2e (8)` | 0 |
| <https://github.com/klukashka/ovc/actions/runs/47231230761> | `8bc90164` | failure | 12 | 256 s, `e2e (11)` | 649 s, `e2e (11)` | 1 |
| <https://github.com/klukashka/ovc/actions/runs/47267173539> | `8a62eef0` | success | 12 | 99 s, `e2e (1)` | 602 s, `e2e (8)` | 0 |
| <https://github.com/klukashka/ovc/actions/runs/47269198281> | `db250555` | success | 12 | 269 s, `e2e (5)` | 777 s, `e2e (5)` | 2 |
| <https://github.com/klukashka/ovc/actions/runs/47271744311> | `e189ec6a` | success | 12 | 261 s, `e2e (5)` | 730 s, `e2e (8)` | 2 |

Over the eight gates after the merge:

- **Install steps.** Every one of the 96 end-to-end jobs finished its install step within 269 s, against the 540 s bound. On the earlier harness, the merge gate's `e2e (11)` spent 1379 s in the same step.
- **Slowest job.** The slowest end-to-end job of each gate took 602 to 777 s, against the 900 s bound and the 19.5 to 55 min of the gates before the change.
- **Mirror lines.** Every end-to-end job's log names the mirror it used:
  - 83 jobs print `system packages: installed through the runner's mirror list or azure.archive.ubuntu.com in <n>s`, with n from 22 to 176 s;
  - 13 jobs print `system packages: the runner's mirror list or azure.archive.ubuntu.com did not finish within 180s; retrying from archive.ubuntu.com`, followed by `system packages: installed from archive.ubuntu.com in <n>s after the fallback`, with n from 29 to 69 s.
- **Named errors.** No job printed a `ci_system_packages_` error.
- **Documentation tools.** The `frontend-checks` job of each gate printed the primary-mirror line for the documentation tools' Chromium.

Criterion 3 is met. Criterion 4 did not apply, because no gate hit a named error.

## Jobs that used the fallback, and each gate's slowest job

| Gate run | Job | Job id | Install step | Job time | Package install | Mirror | Log SHA-256 |
|---|---|---|---|---|---|---|---|
| 47201331533 | `e2e (11)` | 144596650814 | 1379 s | 1692 s | not printed (earlier harness) | runner's mirror list | `d6c9493c397b038dbe694968cb73020da2757b05804601f7febd4c0ee5b9d900` |
| 47207949757 | `e2e (8)` | 144617509566 | 259 s | 755 s | 42 s | fallback | `7147f0ab32aec9ce34bca2e1b8189415507cb03ae59adee8bb31b25ca13dc211` |
| 47207949757 | `e2e (10)` | 144617509617 | 252 s | 557 s | 42 s | fallback | `896f3a2c15d44a39e493354b7549b0f8f0fd606aa6a5eaf19292318b0cd262d1` |
| 47210968693 | `e2e (7)` | 144628174964 | 238 s | 715 s | 39 s | fallback | `e87a38719e840b4ac79033caab67550e2f947e9035f386988bf26599a5329de9` |
| 47210968693 | `e2e (12)` | 144628174973 | 229 s | 544 s | 29 s | fallback | `785a5379e7fce0e5f354ba99007aa99d85ee0eed4346b2769ef67789d2e8479e` |
| 47213911518 | `e2e (3)` | 144638549210 | 250 s | 446 s | 53 s | fallback | `a92d0f9bae943900539f8d3027f29606525117a2e29f8574f076df281441e37c` |
| 47213911518 | `e2e (6)` | 144638549230 | 235 s | 686 s | 40 s | fallback | `54ba68e93bf22eaa90e2c7905496343a93f489f255215ffa4c7dcfd2f7cb445a` |
| 47213911518 | `e2e (10)` | 144638549243 | 268 s | 646 s | 67 s | fallback | `de0590667bc7065bcc63cebb6734e11d089b09027754ad4f01bc6f1cb62d1b7e` |
| 47213911518 | `e2e (8)` | 144638549431 | 246 s | 677 s | 49 s | fallback | `b9e9fa94c5bb1766ce3acff494dd88805461a0df37b5f9276e7fcae2a14ca7f0` |
| 47225378431 | `e2e (8)` | 144678369368 | 68 s | 612 s | 29 s | runner's mirror list | `c17173003c1946db18bb9fce35256ce7c5358aadf1d973b233fcbad1e5d24e1b` |
| 47231230761 | `e2e (11)` | 144698825634 | 256 s | 649 s | 56 s | fallback | `9a49ba60f1c0d58c36b2add269b91cf4c3d3c331839b1c8a153e2a81f79c69f8` |
| 47267173539 | `e2e (8)` | 144820708649 | 48 s | 602 s | 30 s | runner's mirror list | `e6099f617846ef8e338f06e1a3a8df9b09b82a9aa7ef616fd5ed98888bcac4ce` |
| 47269198281 | `e2e (3)` | 144827499953 | 242 s | 434 s | 46 s | fallback | `ce0ee2b5d92d40c9ed6096562bd5e09cd2c85da2b4084bf9b6d5b5e9d8ab66ff` |
| 47269198281 | `e2e (5)` | 144827499986 | 269 s | 777 s | 69 s | fallback | `7f2d1fd6ca2767a7bec135e2cb660999a61419a62482517673f06fd87fda5265` |
| 47271744311 | `e2e (8)` | 144835944210 | 253 s | 730 s | 57 s | fallback | `4961070006ef01766663da0247125a4bc0cca8edc725ed342b1edb7862a14437` |
| 47271744311 | `e2e (5)` | 144835944251 | 261 s | 727 s | 62 s | fallback | `9f068180114c52b803305573eba9cbb2ed0fed4751efc4a93279fe07b7004725` |

## Runner-only steps

The [task plan](../plans/e2e-system-packages-timeout.md) names four runner-only steps that had no automated test. Each of the 13 fallback jobs stopped the first attempt after 180 s and then succeeded from `archive.ubuntu.com`. Those jobs exercised three of the four steps on the runner:

- **Stopping `apt-get`.** `apt-get` and its download helpers stopped within the grace in every fallback job: the retry's apt output followed the bound's line within about a second, with no lock error. The logs do not show whether the group signal relayed through `sudo` or the `sudo -n pkill` stopped them.
- **The waits for apt and dpkg.** No job printed `ci_system_packages_manager_still_running`.
- **The `sudo tee` rewrite of the runner's `ubuntu.sources`.** No job printed `ci_system_packages_rewrite_failed`, and the retry downloaded from the fallback host.

The fourth step, the `dpkg --configure -a` repair of an interrupted installation, did not run in any job. No log printed `system packages: completing the installation the bound interrupted`, so the dpkg journal was empty each time the first attempt stopped. That step stays unverified until a log shows it.
