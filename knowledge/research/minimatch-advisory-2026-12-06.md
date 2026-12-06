# The minimatch advisory of 2026-12-04

Status: agent triage, checked on 2026-12-06 at `main` 46727e55. The fix moves the existing `minimatch@10` override of both workspaces from 11.0.9 to 11.0.10 and adds no audit ignore and no scanner ignore. Cited as evidence, not as a decision.

## Trigger

The merge gate run <https://github.com/klukashka/ovc/actions/runs/47634605470> of another change failed in job 146034857731: `bin/osv-scanner scan source --lockfile=frontend/pnpm-lock.yaml` reported GHSA-3924-r96c-gp9w against `minimatch` 11.0.9. Every gate fails the same way until the frontend lockfile no longer holds an affected version. The documentation-tool lockfile `tools/docs/pnpm-lock.yaml` held the same 11.0.9 through the same override.

## Advisory

The record was read through `https://api.osv.dev/v1/vulns/GHSA-3924-r96c-gp9w` on 2026-12-06; `https://api.github.com/advisories/GHSA-3924-r96c-gp9w` answered 403 to an unauthenticated read that day.

- **GHSA-3924-r96c-gp9w**, `minimatch`, Low (CVSS 3.1, 3.7, `AV:N/AC:H/PR:N/UI:N/S:U/C:N/I:L/A:N`), published 2026-12-04T21:52Z. Affected from 11.0.6, fixed in 11.0.10.
  - **The flaw.** The module-level matcher cache of the top-level `minimatch()` function computes its key from the options while the matcher is built from a copy made by plain assignment. An options object parsed from JSON with a `__proto__` key gets the same key as no options, while the copy takes that key's value as its prototype. One such call stores a matcher with, for example, `nocase` set under the key that later calls without options look up, so those calls match case-insensitively. Direct `new Minimatch()` does not use the cache.
  - **OVC exposure: none.** The version-11 `minimatch` reaches the lockfiles only through the `minimatch@10` override of both workspaces ([earlier triage](minimatch-advisory-2026-10-31.md#removal-of-the-version-10-consumers-2026-11-10)). Its two callers are local development tools, never served ([advisories of 2026-12-01](frontend-advisories-2026-12-01.md#advisories)):
    - **typescript-eslint's typescript-estree** calls the top-level `minimatch()` only for `allowDefaultProject`, with the literal options `{ dot: true }` (`useProgramFromProjectService.js` of typescript-estree 8.71.1). `frontend/eslint.config.ts` sets only `projectService` and `tsconfigRootDir`, so that call never runs.
    - **markdownlint-cli** uses only `new Minimatch(...)` on paths from its own command line, which bypasses the cache.

    No options object comes from parsed JSON, and no pattern comes from a user.

## Fix

- **`minimatch` 11.0.9 → 11.0.10**, through the `minimatch@10` override in `frontend/pnpm-workspace.yaml` and `tools/docs/pnpm-workspace.yaml`, applied with `pnpm install` in each folder. Each lockfile changes only the override line, the `minimatch` entry, its snapshot and the version in the consumer's snapshot.
  - **Owner decision.** The owner decided by a multiple-choice question on 2026-12-06 to move the override to 11.0.10, or, if that version were younger than the release age, to accept a dated finding until it is old enough.
  - **Release age.** 11.0.10 was published 2026-11-30T19:39Z, past the workspaces' three-day `minimumReleaseAge` ([ADR-0017](../../docs/decisions/0017-dependency-release-age.md)), so no release-age exclusion and no accepted finding is needed.
  - **Publisher and provenance.** Like 11.0.9, 11.0.10 was published by the package's GitHub Actions workflow and carries an SLSA provenance attestation.
  - **Dependencies and scripts.** `dependencies` (`brace-expansion` `^5.0.12`, `@isaacs/nonrecursive-glob-match` `^1.1.0`) are unchanged from 11.0.9. The only install-time script name is `prepare` (`tshy`), which does not run for registry tarballs, and the workspaces allow no dependency build scripts.
  - **Code diff,** from the two installed copies: the file list is unchanged, and of the compiled JavaScript only `index.js` changes in each build. `copyOptions()` now copies into `Object.create(null)`, so `__proto__` is a plain key, and `minimatch()` without options looks up a shared empty options object instead of the key `0`. The other changes are coverage-tool comments. It adds no network access, `eval` or new import.
  - **Callers' API.** The named `minimatch` function and the `Minimatch` class with `match` are unchanged.
  - **Lockfile integrity.** The lockfile integrity of 11.0.10 equals the registry's `dist.integrity`.
- **No ignore.** Neither `pnpm-workspace.yaml` gains an `auditConfig.ignoreGhsas` entry and neither `osv-scanner.toml` gains an ignore.

## Threat model

Dependencies are a trust boundary (`AGENTS.md`, security trigger). The advisory is not reachable in OVC's use, as above. The change narrows no control and adds no data flow, so `docs/threat-model.md` needs no new control: boundary 8 and T-39 already cover vulnerable lockfile dependencies that the scanner gate finds and that are updated through `pnpm`. T-39 names `minimatch@10: 11.0.5` only in its past-tense history of the 2026-11-10 decision, which stays true. This change updates the minimatch paragraph of `docs/development.md` and the stack table in `knowledge/architecture/detailed.md` to 11.0.10.
