# Stacked gates and declared reruns: the owner's answers of 2026-12-03

This file records the project owner's answers of 2026-12-03 about the merge gate until the pre-release period ends. The [ADR-0018](../../docs/decisions/0018-targeted-checks-and-merge-gate.md#until-the-pre-release-period-ends) amendment and the [task plan](../plans/stacked-gates-and-declared-reruns.md) cite it.

## Policy

Until the pre-release period ends, as [ADR-0011](../../docs/decisions/0011-tiered-verification.md#until-the-pre-release-period-ends-pending-owner-review) defines it:

1. **Stacked gates.** The coordinator may gate 2–3 ready one-commit changes together as one stacked candidate. Each change keeps its own commit, readiness and reviews. A passing stack merges every member by fast-forward. A failing stack is split, and its members are gated one at a time.
2. **Declared reruns.** A rerun after a named infrastructure error, or after a flaky test outside the change, needs no row in the known-limitations file and no owner approval. A test that flakes twice gets a fix task. Rows and the after-fix rule stay only for failures that the change itself causes.

## Split of the work

The owner chose to split the work into two changes:

- **The script, its self-tests and the rules** are an agent's change.
- **The guard hook part** is the owner's own change. It lets an agent push a stack's tip branch and push `main` after a stack. An agent never weakens its own safety hooks, so the owner writes and commits that change himself.

## Answers after the security-profile planning review

The planning review found that unlimited reruns without a record could hide a flake the change itself causes. The owner chose the recommended option of each question:

- **No fixed cap, but a stop.** Declared reruns have no fixed cap. When the same failing test fails in two declared reruns of one change, the change stops and goes to a fix task or to the owner.
- **The evidence is fetched and recorded.**
  - A declared run must first be fetched with `merge-gate.sh ci-fetch --logs`.
  - The claim and `ci` lines record each declared run's failed jobs and the SHA-256 of its logs archive.
  - `flaky-outside` is refused when a job that runs no tests failed.
  - Suspected flaky tests go to [`suspected-flaky.md`](suspected-flaky.md), updated in batches.
