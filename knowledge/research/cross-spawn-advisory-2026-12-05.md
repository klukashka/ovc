# The cross-spawn advisory of 2026-12-04

Status: agent triage, checked on 2026-12-05 at `main` 20f9aef7. The fix updates the package within its consumer's range and adds no override, no audit ignore and no scanner ignore. Cited as evidence, not as a decision.

## Trigger

The merge gate run <https://github.com/klukashka/ovc/actions/runs/47447409465> of another change failed in its `frontend-checks` job (145440447727): `pnpm audit --audit-level high` reported GHSA-w3gc-668g-rf8f against `cross-spawn` 7.1.0, on 15 paths, all through `eslint`, `@eslint-community/eslint-plugin-eslint-comments` and `typescript-eslint`. Every gate fails the same way until the frontend lockfile no longer holds an affected version.

## Advisory

The record was read through `https://api.github.com/advisories/GHSA-w3gc-668g-rf8f` on 2026-12-05. `https://api.osv.dev/v1/vulns/GHSA-w3gc-668g-rf8f` answered 404 that day, so the OSV scanner does not report it yet.

- **GHSA-w3gc-668g-rf8f**, `cross-spawn`, High (CVSS 3.1, 8.1), published 2026-12-04T19:52Z. Affected from 7.0.0, fixed in 7.1.1, and before 6.0.8, fixed in 6.0.8.
  - **The flaw.** On Windows, the stricter batch-file escaping that 7.1.0 added for [GHSA-ghv9-86vm-4v8m](frontend-advisories-2026-12-01.md#advisories) applies only when the package detects a batch file. A command that holds double quotes or a space, tab, comma, semicolon or equals sign, a command ending in whitespace, or a `PATHEXT` in `options.env` that differs from the parent's can bypass that detection while `cmd.exe` still runs a batch file, so a crafted argument can run arbitrary commands.
  - **OVC exposure: none.** The issue exists only on Windows, which OVC does not support (`AGENTS.md`, Platforms). `cross-spawn` reaches the lockfile only through `eslint`, a development dependency, so it runs in linting on Linux and macOS and never in the built frontend. The documentation-tool lockfile `tools/docs/pnpm-lock.yaml` holds no `cross-spawn`.

## Fix

- **`cross-spawn` 7.1.0 → 7.1.2**, with `pnpm update cross-spawn` in `frontend/`. `eslint` already allows that range, so the lockfile changes only the `cross-spawn` entry, its snapshot and the version in `eslint`'s snapshot.
  - **Why 7.1.2, not an override.** The owner decided by a multiple-choice question on 2026-12-05 to move to the fixed version, in the question's wording by a `cross-spawn` override at 7.1.1, as `minimatch@10` is overridden. Since both 7.1.1 and 7.1.2 are past the release age and `eslint`'s own range reaches them, the coordinator chose the in-range update to the newest version, as the previous `cross-spawn` advisory was fixed ([advisories of 2026-12-01](frontend-advisories-2026-12-01.md#fix)): nothing gets pinned, so a later fixed release is not blocked by an override. The owner approved the in-range update to 7.1.2 with no override by a further multiple-choice question on 2026-12-05.
  - **Release age.** 7.1.1 was published 2026-11-28T23:09Z and 7.1.2 2026-11-29T03:57Z, both past the workspace's three-day `minimumReleaseAge`, so no release-age exclusion and no accepted finding is needed. 7.1.2 is at or above the fixed 7.1.1.
  - **Publisher and provenance.** 7.1.2 was published by `satazor`, the package's sole maintainer and the publisher of 7.1.0. No version carries a provenance attestation, so none is missing.
  - **Dependencies and scripts.** `dependencies` (`which`, `path-key`, `shebang-command`) are unchanged from 7.1.0. The only new script is `prepare` (`husky`), which does not run for registry tarballs; there is no install lifecycle script, and the workspace allows no dependency build scripts.
  - **Code diff,** from the two installed copies: `lib/parse.js` strips double quotes from the command and runs a found batch file by its resolved path, and widens its trailing-dot-and-space pattern to all whitespace; `lib/util/escape.js` now quotes the whole command name for `cmd.exe`; `lib/util/resolveCommand.js` takes `PATHEXT` from the child's environment. The other changes are the README and the package's own development tooling. It adds no network access, `eval` or new `require`.
  - **Lockfile integrity.** The lockfile integrity of 7.1.2 equals the registry's `dist.integrity`.
- **No ignore.** Neither `pnpm-workspace.yaml` gains an `auditConfig.ignoreGhsas` entry and neither `osv-scanner.toml` gains an ignore.

## Threat model

Dependencies are a trust boundary (`AGENTS.md`, security trigger). The advisory is not reachable in OVC's use, as above. The change narrows no control and adds no data flow, so `docs/threat-model.md` needs no new control: boundary 8 and T-39 already cover vulnerable lockfile dependencies that the audit and the scanner find and that are updated through `pnpm`.
