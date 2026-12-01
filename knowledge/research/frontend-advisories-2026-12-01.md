# Frontend advisories of 2026-12-01

Status: agent triage, checked on 2026-12-01 at `main` 5c32b828. The fix updates the packages and adds no scanner ignore. Cited as evidence, not as a decision.

## Trigger

The full merge gate run <https://github.com/klukashka/ovc/actions/runs/46604725732> failed in the `frontend-checks` job (142494738258). `bin/osv-scanner scan source --lockfile=frontend/pnpm-lock.yaml` exited 1 on three newly published advisories, against `react-router` and `cross-spawn`. Every gate on `main` fails the same way until the lockfile no longer holds the affected versions.

The change run of the first fix, <https://github.com/klukashka/ovc/actions/runs/46719892183>, no longer reported those three advisories. It failed on three `minimatch` advisories published later the same day.

The run of the second fix, <https://github.com/klukashka/ovc/actions/runs/46728113503>, failed only on a `ws` advisory in `tools/docs/pnpm-lock.yaml`, also published that day.

The owner chose to fold both into this change.

## Advisories

Each OSV record was read through `https://api.osv.dev/v1/vulns/<id>` on 2026-12-01.

How the ranges read: "from A, fixed in B" means A ≤ version < B.

- **GHSA-ghv9-86vm-4v8m**, `cross-spawn`, Critical (CVSS 9.2). Affected from 7.0.0, fixed in 7.1.0, and before 6.0.7, fixed in 6.0.7.
  - **The flaw.** On Windows, a batch file that forwards its arguments makes `cmd.exe` parse them a second time. The package escaped for that second parse only for npm command shims in `node_modules/.bin`, so a crafted argument passed to another batch file could run arbitrary commands.
  - **OVC exposure: none.** The issue exists only on Windows, which OVC does not support (`AGENTS.md`, Platforms). `cross-spawn` reaches the lockfile only through `eslint`, a development dependency, so it runs in linting on Linux and macOS and never in the built frontend.
- **GHSA-2rq8-3rm6-2w8f**, `react-router`, High (7.5). Affected from 8.0.0, fixed in 8.5.1, and from 7.0.0, fixed in 7.18.5. The OSV record gives both as fixed versions. OVC takes 8.5.3.
  - **The flaw.** A crafted request can make server-side route discovery expand the route manifest without bound and exhaust the server. This applies in Framework mode with server rendering and lazy route discovery, and in the unstable RSC modes.
  - **OVC exposure: none.** The frontend is a client-only application built with `createBrowserRouter` (`frontend/src/routes/router.tsx:197`). It uses no Framework mode, server rendering or RSC.
- **GHSA-qhgm-jj2j-75wj**, `react-router`, High (7.4). The same ranges.
  - **The flaw.** A prototype pollution in the vendored `turbo-stream` decoder of Framework mode lets attacker-influenced serialized data change application behaviour.
  - **OVC exposure: none.** OVC uses no Framework mode, so the decoder never processes data.
- **GHSA-cf2h-pxjq-68xw**, `minimatch`, High (CVSS 4.0, availability). Affected from 11.0.0, fixed in 11.0.7.
  - **The flaw.** `new Minimatch` compiles a pattern with many wildcard-only parts in quadratic time. A 64 KB pattern takes about 13 s.
  - **Precondition:** an attacker-controlled long pattern.
- **GHSA-c859-jr93-m5j4**, `minimatch`, Moderate (CVSS 3.1). Affected from 7.4.0, fixed in 11.0.8.
  - **The flaw.** `minimatch.escape()` can return a pattern that matches more or less than its literal input.
  - **Precondition:** user text passed through `escape()` into an allow, deny or ignore decision.
- **GHSA-hqmv-qgp3-jx75**, `minimatch`, Moderate (CVSS 3.1, availability). Affected from 11.0.3, fixed in 11.0.8.
  - **The flaw.** The module-level cache of the top-level `minimatch()` function is bounded only by entry count, so unique attacker-controlled patterns with large brace expansions can exhaust memory. Direct `new Minimatch()` is not affected.
  - **OVC exposure of the three `minimatch` advisories: none.** The version-11 `minimatch` reaches the lockfiles only through the `minimatch@10` override of both workspaces ([earlier triage](minimatch-advisory-2026-10-31.md#removal-of-the-version-10-consumers-2026-11-10)). Its two callers are local development tools, never served:
    - **typescript-eslint's typescript-estree** calls the top-level `minimatch()` only for `allowDefaultProject`. `frontend/eslint.config.ts` sets only `projectService` and `tsconfigRootDir`, so that call never runs, and its patterns would come from the repository if it did.
    - **markdownlint-cli** uses only `new Minimatch(...).match` on `--ignore` patterns from its own command line.

    Neither caller uses `escape()`. No pattern comes from a user.
- **GHSA-37g9-w4hg-h9qr**, `ws`, High (CVSS 3.1, 7.5, availability).
  - **Affected:**
    - from 8.0.0, fixed in 8.23.0;
    - before 5.2.8;
    - from 6.0.0, fixed in 6.2.7;
    - from 7.0.0, fixed in 7.5.14.
  - **The flaw.** A malicious peer that floods Ping frames and stops reading makes the other side buffer its automatic Pong replies without limit, until the process runs out of memory. Either side can be the victim.
  - **OVC exposure: none.** `ws` is only in `tools/docs/pnpm-lock.yaml`, not in the frontend lockfile, as a dependency of `puppeteer-core` 25.13.0. The diagram renderer of the documentation checks drives through it a Chromium that the renderer launched itself on the same machine, offline, for this repository's own diagrams ([documentation tools](toolchain-2026-10-21.md#documentation-tools)). The only peer is that local browser, never a remote or untrusted party.

## Fix

- **`react-router` 8.4.0 → 8.5.3**, with `pnpm add react-router@8.5.3 --save-exact`.
  - 8.5.3 was published on 2026-11-24, older than the workspace's `minimumReleaseAge` of three days.
  - The lockfile adds only the optional `@types/react` and `@types/react-dom` peers that 8.5.3 declares, resolved to the versions already installed.
- **`cross-spawn` 7.0.6 → 7.1.0**, with `pnpm update cross-spawn`. `eslint` already allows that range, so no override is needed.
  - **Release age.** 7.1.0 was published on 2026-11-28 at 18:48 UTC. The owner chose on 2026-12-01 to wait until it passed the three-day `minimumReleaseAge`.
  - **No exclusion.** An exclusion of `cross-spawn@7.1.0` was considered and dropped: ADR-0017 keeps no release-age exclusion while the delay is three days, and `frontend/scripts/release-age.ts` refuses one in `pnpm lint`. The update ran after 18:51 UTC that day, with no exclusion.
  - **Checked before the update,** from the npm registry and the two tarballs:
    - 7.1.0 was published by `satazor`, the package's sole maintainer and the publisher of 7.0.5 and 7.0.6. No version carries a provenance attestation, so none is missing.
    - `scripts` and `dependencies` in `package.json` are unchanged from 7.0.6, with no install lifecycle script. `files` now excludes test files, and a `jest` block was added.
    - The code diff touches `lib/parse.js` and `lib/util/escape.js`: the batch-file escaping of the advisory fix, which rejects line breaks and runs `cmd.exe` with `/e:on /v:off`. It also touches `lib/util/readShebang.js`, which now closes the file descriptor in `finally`. It adds no network access, `eval` or new `require`.
    - The lockfile integrity of 7.1.0 equals the SHA-512 of the tarball that was diffed and the registry's `dist.integrity`.
- **`minimatch` 11.0.5 → 11.0.9**, through the `minimatch@10` override in `frontend/pnpm-workspace.yaml` and `tools/docs/pnpm-workspace.yaml`, applied with `pnpm install` in each folder. Each lockfile changes only the override line and the `minimatch` entry.
  - **Why 11.0.9.** It is the newest version older than the three-day `minimumReleaseAge`: published 2026-11-16T21:52Z, while 11.0.10 was published 2026-11-30. It is at or above every fixed version.
  - **Publisher and provenance.** It is published through GitHub's trusted publisher, approved by `isaacs`, the package's sole maintainer. Unlike 11.0.5, it carries an SLSA provenance attestation.
  - **Dependencies and scripts.** Its dependencies, `brace-expansion` 5.0.12 and `@isaacs/nonrecursive-glob-match` 1.1.0, are unchanged. It has no install lifecycle script, only `prepare`, which does not run for registry tarballs.
  - **Callers' API.** It keeps the named `minimatch` function and the `Minimatch` class with `match`, which the two callers use. Its cache is now bounded by weight as well as by count.
  - **Lockfile integrity.** The lockfile integrity equals the registry's `dist.integrity`.
- **`ws` 8.22.0 → 8.23.1** in `tools/docs`, with `pnpm update ws`. `puppeteer-core`'s range already allows it, so the lockfile changes only the `ws` entry and its snapshot line.
  - **Release age.** 8.23.1 was published 2026-11-27T18:19Z, past the three-day `minimumReleaseAge`. It is at or above the fixed 8.23.0.
  - **Publisher.** It is published by `lpinca`, the package's sole maintainer, without a provenance attestation, as earlier versions are.
  - **Dependencies and scripts.** It has no dependencies and no install lifecycle script.
  - **Integrity.** The lockfile integrity equals the registry's `dist.integrity`.
- **No scanner ignore.** Neither `osv-scanner.toml` gains an ignore entry.

## Entry budget

react-router 8.5.3 grows the `vendor` chunk, which the entry loads, by 1.40 KB gzip (139.12 → 140.52 KB). The bump adds no dependency: the growth is react-router's own client code of the 8.5 line.

`pnpm check:bundle` then measured the entry with its static imports and the largest language chunk at 184.1 KB (175.1 + 8.9), against the 184.0 KB limit. The measurements:

- `main` 5c32b828's full gate run 46534554587 measured 182.7 KB (173.8 + 8.9).
- The change run 46736242150 measured 184.1 KB.
- Every other chunk stayed within ±0.01 KB.

The cheapest honest trim found was moving the `joinRequests` texts out of the global language chunk (about −0.38 KB). That is UI work outside a security change. The owner instead raised the limit from 184 KB to 185 KB on 2026-12-01 (`frontend/scripts/bundle-budget.ts`, with its unit test and `docs/development.md`, pending owner review).

## Threat model

Dependencies are a trust boundary (`AGENTS.md`, security trigger). None of the seven advisories is reachable in OVC's use, as above. The change narrows no control and adds no data flow, so `docs/threat-model.md` needs no new control.

Boundary 8 and T-39 already cover vulnerable lockfile dependencies that the scanner gate finds and that are updated through `pnpm`. This change updates the minimatch paragraph of `docs/development.md` to 11.0.9, with that wording pending owner review. T-39 names `minimatch@10: 11.0.5` only in its past-tense history of the 2026-11-10 decision, which stays true. The stack table in `knowledge/architecture/detailed.md` names 11.0.9.
