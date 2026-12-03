# Task plan: time-boxed exceptions for advisories that do not apply to OVC (`chore/advisory-exceptions`)

Status: approved by the owner on 2026-12-01 with the answers Q1 A, Q2 A, Q3 A and Q4 A below, after a security-profile plan review; the new decision record takes the next free number when its change is branched. Wording pending owner review.

## Problem

On 2026-12-01 OSV published GHSA-ghv9-86vm-4v8m for cross-spawn 7.0.6, which `frontend/pnpm-lock.yaml` pins. The advisory affects only Windows, and OVC supports only Linux and macOS. The fixed 7.1.0 could not be installed before ADR-0017's 3-day `minimumReleaseAge` passed, so every gate on `main` failed its OSV-Scanner entry for about ten hours.

**What the repository allows today.** `docs/development.md` (security scanning, line 42) lists accepted findings in the `osv-scanner.toml` next to the scanned lockfile, each with a `reason` and an `ignoreUntil` and explained in a dated triage note. Three such entries are on `main`, each with `ignoreUntil = 2027-01-21`:

- `backend/osv-scanner.toml` GO-2026-5932, for x/crypto/openpgp, which is never imported;
- `tools/osv-scanner.toml` GO-2025-4020, for rardecode, which is reachable only through Gitleaks archive scanning and has no compatible upgrade;
- `tools/docs/osv-scanner.toml` GHSA-238p-pmpm-9mq7, for katex, accepted as low severity with trusted input and no triage note.

**What the existing check does not cover.** `frontend/scripts/check-ignored-advisories.ts`, run by `pnpm lint`, does the following:

- It reads only `frontend/osv-scanner.toml`, which is empty.
- It checks `ignoreUntil` only for entries paired with `auditConfig.ignoreGhsas`.
- It never parses the backend, tools or documentation-tool configs.

A `[[PackageOverrides]] ignore = true` block, or an `[[IgnoredVulns]]` entry with no `ignoreUntil` (which OSV-Scanner treats as permanent), would pass there unnoticed.

**What the rules say about adding an entry.** No rule lets an agent add an entry when a new advisory blocks the gate. ADR-0018's Failures bullet (line 27) and its diagnosed-and-fixed rule (line 237) send "a fix that adds an ignore entry" to the owner and make the next gate a rerun. T-41 repeats this, and `AGENTS.md`'s Definition of done forbids relaxing a check unless that is the approved task.

**The owner's decision of 2026-12-01** (exceptions for advisories that do not apply): an ignore entry is allowed when a newly published advisory hits a pinned dependency and is shown not to apply to OVC. Each entry needs:

- the advisory id;
- the reason, citing the platform, code path or mode, with a link to a dated `knowledge/research` note;
- an expiry at most 30 days ahead;
- a security-profile reviewer.

The upgrade follows normally, and an applicable advisory still blocks.

## Outcome

- A non-applicable advisory that is newly published against a version already on `main` can be excepted without the owner, in a change of its own opened by the coordinator.
- Every gate checks the entry mechanically: its fields, its note, its lifetime counted from the note's date, and the renewal limit.
- Every `osv-scanner.toml` in the tree is checked, and no other suppression form is accepted.
- An applicable advisory, an advisory that fits no ground and one with no upgrade path all stay with the owner.
- The cross-spawn block of today is not touched: the owner chose to wait.

## The rule (ADR-0027, "Time-boxed exceptions for advisories that do not apply")

1. **Eligibility.** The affected package version was on `main` before OSV first matched the advisory to it, and the note records both dates. A change that adds, upgrades into or downgrades to a known-vulnerable version gets no exception.
2. **Closed grounds.** One of these, shown for every matched package@version:
   - (a) the vulnerable code runs only on a platform OVC never runs on (`AGENTS.md` Platforms: Linux and macOS);
   - (b) the vulnerable package, module or function is never reached, shown by `govulncheck`, `go list -deps`, the import graph or the built bundle;
   - (c) the vulnerable option or mode is never enabled, shown at every call site.

   Severity, trusted input, "dev-only" and "no exploit known" are not grounds.
3. **The change.** It is a change of its own, `chore/advisory-exception-<id>`, opened by the coordinator and never by an agent whose change the advisory blocks. It touches only:
   - the `[[IgnoredVulns]]` entry in the `osv-scanner.toml` beside the affected lockfile;
   - for `frontend/` only, the paired `auditConfig.ignoreGhsas` line, because `pnpm audit --audit-level high` fails on high-severity advisories too;
   - the note `knowledge/research/advisory-<id>-<YYYY-MM-DD>.md`;
   - its known-limitations row.

   It touches no lockfile, `go.mod`, `go.sum`, `package.json` or workspace setting.
4. **The entry.**
   - Exactly the keys `id`, `ignoreUntil` and `reason`.
   - `id` is the exact primary id the failing scan reported, a GHSA or `GO-` id only. A CVE id is refused, because OSV-Scanner applies an ignore to every alias.
   - `reason` names the note by exactly `knowledge/research/advisory-<id>-YYYY-MM-DD.md`.
   - `ignoreUntil` is at most 30 days after the note's date, and at most the allowed lifetime (item 7) after the id first appeared in that `osv-scanner.toml` on `main`.
5. **The note.** It names:
   - the advisory id and its aliases;
   - every matched package@version and the `osv-scanner.toml` path;
   - the publication date and the date OSV first matched the version, with the date `main` first held it;
   - the ground, with its evidence, for each package@version;
   - the pinned OSV-Scanner version and how it finds its configuration;
   - when the fixed release clears ADR-0017's release age.
6. **Reviews.** A standard reviewer, plus a fresh security-profile reviewer who has not reviewed any change the advisory blocks and who confirms the ground.
7. **Upgrade and renewal.**
   - The upgrade change removes the entry, and the paired `ignoreGhsas` line with it. It should merge before `ignoreUntil` minus the release age.
   - Renewal is a new exception change with a new dated note, within the limit the owner sets in Q3. The checker enforces that limit from the id's first appearance in the config's history, so deleting or renaming a note cannot restart it.
8. **While in force.** Any change that does one of the following meets the security trigger: touches the affected lockfile, `go.mod` or `package.json`; imports the affected package; changes a call site the note lists for ground (c), where the note lists every such call site (for example the Gitleaks invocations for an archive-scanning mode); or changes a note an `osv-scanner.toml` names. Its security reviewer re-confirms the ground or the exception falls.
9. **Owner-only.** An applicable advisory, one that fits no ground, and one with no upgrade path stay with the owner. Their entries sit on an owner-approved list in the checker that is held only to the field and expiry checks (see Q2). Each list item pins its id, config path and exact `ignoreUntil` and cites the owner decision that approved it. The checker refuses an entry that differs from its pinned item, and changing the list stays with the owner by `AGENTS.md`.

## Affected documents and components

- **`docs/decisions/0027-advisory-exceptions.md`** (new, the rule above) and the row in `docs/decisions/README.md`.
- **`docs/decisions/0018-targeted-checks-and-merge-gate.md`:**
  - **Lines 27 and 237:** an ADR-0027 exception change does not count as "a fix that adds an ignore entry". A change that adds an ignore entry to its own diff still goes to the owner.
  - **Line 236, defect-outside rule:** a third recorded fact. This fact never stacks with another approval-free rerun, and it applies only when all of these hold:
    - the failed run's only failing entries are OSV scans reporting exactly the excepted id for the same package@version in the lockfile beside that `osv-scanner.toml`;
    - the run failed on a base without the exception;
    - the change's own diff touches no lockfile, `go.mod`, `go.sum`, `package.json`, workspace file, `osv-scanner.toml`, or source importing the affected package.

    The OSV match key is defined as id plus package@version plus lockfile, and the rerun uses up the change's one approval-free rerun.
  - **The documentation-gate scope:** notes named by an `osv-scanner.toml` `reason` count as read by a script, so a change to them never takes the documentation gate.
- **`docs/development.md`:**
  - **Security scanning:** ADR-0027, the 30-day bound from the note's date, the note's contents, and the statement that the four scan commands take no `--config`. Changing them stays an owner-pushed CI-harness change.
  - **The frontend `lint` item:** the extended checker.
  - **The change-check table:** a row for `knowledge/research/advisory-*.md` and any note an `osv-scanner.toml` names, running `frontend-checks`. The rows that name `osv-scanner.toml` stay.
- **`docs/threat-model.md`:**
  - **T-39:** exceptions are bounded to the closed grounds, eligibility and 30 days from the note, re-confirmed by any change touching the package, and checked mechanically over every config file.
  - **T-41:** the exception change is a policy relaxation decided in an owner-approved decision record. It is opened by the coordinator and reviewed by a fresh security reviewer.
- **`AGENTS.md`:** one sentence under Security, also cited by the Definition of done. Its exact text: "An advisory exception within the bounds of ADR-0027 is an approved relaxation of the OSV-Scanner check; every other suppression, and any change to the checker's owner-approved list, stays with the owner."
- **`frontend/scripts/ignored-advisories.ts`, `check-ignored-advisories.ts` and `ignored-advisories.test.ts`.** The checker, run by `pnpm lint` in `frontend-checks`, will do the following:
  - It lists every tracked `osv-scanner.toml` and `.osv-scanner.toml` with `git ls-files`, so `node_modules` is never walked. Any file outside the four known paths (backend, frontend, tools, tools/docs) is refused, including one at the root, and so is a missing known file or an untracked config at the root or in the four folders.
  - It parses each file with the strict parser: only `[[IgnoredVulns]]` tables with exactly `id`, `ignoreUntil` and `reason`. A `[[PackageOverrides]]` table, any other table or key, or a repeated key is refused, for paired and unpaired entries alike.
  - It refuses an entry when any of the following holds:
    - `id` doesn't match the GHSA or `GO-` pattern;
    - `ignoreUntil` has passed at the injected clock;
    - the `reason` path isn't exactly `knowledge/research/advisory-<id>-YYYY-MM-DD.md` for the entry's own id, contains `..`, or isn't a regular non-symlink file in the repository;
    - the note lacks the id or the config path;
    - the note's date is after the clock;
    - `ignoreUntil` is more than 30 days after the note's date;
    - `ignoreUntil` is more than (allowed renewals + 1) × 30 days after the committer date of the earliest commit in the checked tree's history that added that id to that `osv-scanner.toml`. This is read with `git log --reverse -S<id>` over the file, searching for the bare id, which the strict parser and the case-exact id pattern keep in one spelling.
      - The checker refuses a shallow history. It also refuses an anchor commit whose committer date is after the injected clock, so a future-dated commit fails its own gate and a backdated one only shortens the cap.
      - If no adding commit is found, the entry is refused, except for pinned owner-approved items.
      - The history lookup is an injected function, and the tests pass dates to it directly.
  - It keeps the `auditConfig.ignoreGhsas` pairing for `frontend/`, and refuses `auditConfig` in `tools/docs/pnpm-workspace.yaml`.
  - Entries on the owner-approved list are held to the field and expiry checks only. An entry whose id, path or `ignoreUntil` differs from its pinned item is refused.

  No comment goes into any configuration file.
- **`.github/workflows/gate.yml`, `tools/check-workflows.sh` and `tools/check-workflows-test.sh`, in a separate first change (see Q4).** The `frontend-checks` job's candidate checkout gains `fetch-depth: 0`, as `backend-checks` already has; today it checks out at depth 1, so the history anchor cannot run. `check-workflows.sh` comes to require `fetch-depth: 0` for `frontend-checks` too, with a test. CI runs `main`'s `gate.yml`, never the candidate's, so this is a CI-harness candidate. It is gated locally as a `harness` fallback, with the owner's approval and a `harness` row recorded first. The owner pushes it with his own credential, as `AGENTS.md` requires for `.github/workflows/`. The first full CI run after it merges must show `frontend-checks` passing at full depth.
- **The three existing entries:** as Q2 decides.

## Acceptance criteria

1. **Vitest titles in `frontend/scripts/ignored-advisories.test.ts`.** Each passes in a `change` run of `frontend-checks`:
   - "refuses a PackageOverrides block in backend/osv-scanner.toml";
   - "refuses an entry without ignoreUntil in tools/osv-scanner.toml";
   - "refuses an osv-scanner.toml outside the four known paths";
   - "refuses a missing known osv-scanner.toml";
   - "holds an unpaired entry to its expiry";
   - "refuses ignoreUntil 30 days and 1 second after the note's date";
   - "accepts ignoreUntil exactly 30 days after the note's date";
   - "refuses a note dated after the clock";
   - "refuses a reason without an exact research note path";
   - "refuses a note path with .. or a symbolic link";
   - "refuses a note that does not name the advisory id and the config path";
   - "refuses an id outside the GHSA and GO patterns, a CVE id included";
   - "refuses a note whose name does not carry the entry's id";
   - "refuses an entry whose lifetime from its first commit exceeds the allowed lifetime although its newest note is recent";
   - "refuses an owner-approved entry whose ignoreUntil differs from its pinned item";
   - "refuses an untracked osv-scanner.toml at the root";
   - "refuses a shallow history";
   - "refuses an entry whose first commit is dated after the clock";
   - "refuses an entry with no adding commit unless it is a pinned owner-approved item";
   - "refuses auditConfig in the documentation tools' workspace";
   - "holds an owner-approved entry to the field and expiry checks only".
2. **`pnpm lint` passes on `main`'s four configs in that run.**
   - Under Q2-A, the three entries are on the owner-approved list.
   - Under Q2-B, GO-2026-5932 has its note and a date at most 30 days after it, while katex and rardecode are on the owner-approved list.
3. **ADR-0027 is cited.** `grep -c "ADR-0027"` prints at least 1 in each of `AGENTS.md`, `docs/development.md`, `docs/threat-model.md` and ADR-0018, and `docs/decisions/README.md` lists ADR-0027.
4. **The key rule sentences are present.** `grep -c -F` prints 1 for each exact string:
   - in ADR-0018: "an advisory exception change of ADR-0027 is a third recorded fact";
   - in T-39: "an advisory exception of ADR-0027 lasts at most 30 days from the note's date";
   - in `AGENTS.md`: "An advisory exception within the bounds of ADR-0027 is an approved relaxation of the OSV-Scanner check";
   - in the development guide's change-check table: "`knowledge/research/advisory-*.md`".
5. **Every Markdown file passes `tools/docs/check-docs.sh`.**

## Tier and security trigger

Standard tier. The security trigger is met by dependencies (T-39) and by verification policy, agent configuration and `AGENTS.md` (T-41).

- **This plan:** reviewed by security-profile reviewers before the owner approved it.
- **The change:** a standard reviewer and a security-profile reviewer, over the complete diff. Its change run is the full job set, because it touches `AGENTS.md`.

## Order of work

0. A first change, merged before the rest: the `gate.yml` and `check-workflows.sh` harness change, with the development guide's sentence on what `check-workflows.sh` refuses, gated locally as an owner-approved `harness` fallback; the owner pushes `main` after its merge (Q4).
1. ADR-0027 and the README row.
2. ADR-0018, the development guide (the change-check row included), T-39, T-41 and `AGENTS.md`.
3. The checker and its tests.
4. The existing entries, as Q2 decides.
5. The second change, one commit on a `main` that already holds the harness change. Then its full change run, its reviews and its CI gate, where `frontend-checks` already has full history.

## Risks

- **A wrong ground hides a real vulnerability.** The grounds are closed, eligibility is limited to newly published advisories on versions already on `main`, the note carries the evidence, and a fresh security reviewer confirms it. The lifetime is bounded from the note and from the id's first commit in that config, and any change touching the package re-confirms the ground. `govulncheck`, which has no ignore mechanism, still covers the backend's reachability.
- **The suppression moves elsewhere.** The checker covers every config file in the tree and every table form. The scan commands' lack of `--config` is recorded, and changing them stays an owner-pushed harness change.
- **The note is deleted or renamed.** The new change-check row runs `frontend-checks` on any change to such a note, and the documentation gate does not apply to it.
- **CI harness change.** `frontend-checks` now fetches full history, which adds clone time to every run of that job. The harness change merges first through a local `harness` gate the owner approves, and the owner pushes it. `check-workflows.sh` then keeps the line from being dropped later; dropping it would fail closed, because the checker refuses a shallow history.
- **Candidate code before the history check.** `frontend-checks` runs candidate code (install, type check, lint) in the same checkout, which could add replace refs, grafts or a `shallow` file to `candidate/.git` and hide the commit that first added an id. The checker runs git with `--no-replace-objects` and refuses replace refs, an `info/grafts` file and a `shallow` file before it reads the history.
- **Clock skew.** A committer date a few minutes ahead of the runner's clock fails the gate. This is fail-safe: the commit is rebuilt.
- **Committer dates.** A future-dated anchor commit is refused by its own gate; a backdated one only shortens the lifetime. History rewrites of `main` stay with the owner.
- **Expiry blocks every gate.** The upgrade or renewal should merge before `ignoreUntil` minus the release age. The coordinator's catch-up runs show an expiring entry before it blocks.
- **The scope creeps into other suppressions.** ADR-0027 covers only `[[IgnoredVulns]]` in the four `osv-scanner.toml` files and the paired frontend `ignoreGhsas` line. Gitleaks, linters and type checks keep their current rules.

## Questions for the owner

- **Q1. Where does the rule live?**
  - **A (recommended):** a new ADR-0027.
  - **B:** an amendment of ADR-0017.
- **Q2. The three existing entries.**
  - **A (recommended):** all three go on the owner-approved list, held to the field and expiry checks only, with their dates of 2027-01-21 unchanged. Katex rests on severity and trusted input, and rardecode has no upgrade path, so neither fits ADR-0027.
  - **B:** move GO-2026-5932 (openpgp never imported, ground b) under ADR-0027 with a new note and a 30-day date. Katex and rardecode go on the owner-approved list.
- **Q3. How many renewals before the owner decides? The checker enforces the answer.**
  - **A (recommended):** none, so the owner decides at 30 days, as the decision says.
  - **B:** one, for a lifetime of at most 60 days from the id's first commit in that config.
  - **C:** two, for at most 90 days from that commit.
- **Q4. How does the `fetch-depth: 0` harness change land?**
  - **A (recommended):** two merges. First the harness change alone, through a local `harness` gate with your approval and a row, pushed by you. Then the checker and documents change, gated in CI as usual.
  - **B:** one change, gated entirely as a local `harness` fallback, pushed by you.
