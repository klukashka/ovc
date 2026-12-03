# Task plan: stacked merge gates and declared reruns (the CI harness change)

Revision 2, 2026-12-03, agent-written, approved by the project owner on 2026-12-03. The owner split the work into change 2a (agent) and change 2b (owner). Revision 2 applies the security-profile planning review of revision 1 and the owner's answers to its two questions.

- Base: change 1, `docs/light-tier-and-reference-scope`, which defines "until the pre-release period ends". Change 2a is cut from `main` once that change merges; until then it is developed on top of it.
- After approval, this plan is committed as `knowledge/plans/stacked-gates-and-declared-reruns.md`.

## Problem

The owner decided on 2026-12-03 that two rules change until the pre-release period ends. The period ends at the first deployment to real users or at the owner's recorded declaration that the first version's development is finished, whichever comes first.

1. **Stacked gates.** The coordinator may gate 2–3 ready one-commit changes together as one stacked candidate. Each change keeps its own commit, readiness and reviews. If the stack's gate passes, all of them merge by fast-forward. If it fails, they are split and gated one at a time.
2. **Declared reruns.** A rerun after a named infrastructure error, or after a flaky test outside the change, needs no known-limitations row and no owner approval. A test that flakes twice gets a fix task. Rows and the after-fix rule stay only for failures the change itself causes.

## Changes from revision 1 (planning review)

- **Blocker: a failed stack's tree could be re-gated silently through its last member.** Fix: a stack run counts as an earlier attempt of every member, matched by change ID or patch ID, and of any candidate with the stack's tree, on any base. After a failed stack, the coordinator classifies the failure:
  - for infrastructure or a flaky test outside every member, each member is gated alone with `--rerun-of <stack run> --rerun-reason …`;
  - when a member caused the failure, that member goes through the after-fix path.

  An in-progress stack run blocks, as any other in-progress attempt does today.
- **Major: `--rerun-of` allowed a changed diff.** Fix: `claim --rerun-of` refuses unless a patch-id of the candidate equals a patch-id of the claim that ran each declared run. A changed diff is gated again only as an after-fix gate.
- **Major: nothing durable keeps the classification.** Resolved by the owner's answer on evidence below.
- **Major: unlimited reruns let a flake the change causes be rerun until green.** Resolved by the owner's answer on the cap below.
- **Major: the restoration list.** The roadmap restore item names the code paths explicitly, since code carries no comments:
  - `claim --stack`, `ci --stack`, `kind=stack`, `record=ci-stack`, `--rerun-of` and `--rerun-reason` in `tools/merge-gate.sh`, with their self-tests in `tools/check-merge-gate.sh`;
  - the hook's stack paths;
  - the ADR-0018 amendment;
  - the rules restored: one change per gate, a row and an approval for every rerun, the one approval-free rerun, and the suspected-flaky entries.

  The item's opening sentence covers every pre-release relaxation, not only the reviewers.
- **Minor findings:**
  - A stack is always gated with `scope=full`.
  - More self-tests, listed below.
  - The 2b specification is hardened: `origin/main` must equal the claimed base; the main push reads the `ci-stack` line's base and member count; T-49 is updated.
  - `claim --stack` prints each member's patch-id, so the coordinator compares it with the reviewed commit.

## The owner's answers after the planning review

The [record](../reviews/stacked-gates-and-declared-reruns-2026-12-03.md) holds the owner's answers.

- **No fixed cap.** The same failing test in two declared reruns of one change stops the change.
- **The evidence is fetched and recorded.**
  - The declared run's `ci-fetch --logs` folder is required.
  - The claim and `ci` lines record the failed jobs and the logs archive SHA-256.
  - `flaky-outside` is refused when a job without tests failed.
  - Flakes go to `knowledge/reviews/suspected-flaky.md`, updated in batches.

## Change 2b goes to the owner

Change 2b widens what the guard hook lets agents push and dispatch. An agent never weakens its own safety hooks. The owner therefore writes 2b from a specification and commits it himself. The specification covers:

- the stack paths of `branch_push_refusal`, `gate_dispatch_refusal` and `main_push_refusal`;
- `origin/main` equal to the claimed base;
- the member count read from the `ci-stack` line;
- the self-tests;
- the T-41 and T-49 updates.

## Design of change 2a (`tools/merge-gate.sh`)

- **Stack claim.** `claim --ff-only --stack --change b1,b2[,b3] --change-id id1,id2[,id3]`.
  - Each member is one commit whose only parent is the previous member; the first member's parent is `main`. Each branch is `<id>` or `<id>-r<k>`.
  - The lock records `kind=stack`, `change_id` and `change` as the lists, `head` and `tree` as the tip's, `base`, and `scope=full`.
  - The claim line records `kind=stack patch_id=none patch_ids=p1,p2[,p3]`.
- **Stack ci and finish.** `ci --ff-only --stack --change …` re-checks the chain on the current `main` and writes `record=ci-stack`. `finish` accepts `ci-stack|ci|full` and writes `finish: record=ci-stack …`. A fast-forward to only an intermediate member fails the hash check.
- **Relations between claims.** Two claims are related when their change-ID sets or their patch-ID sets intersect, stacks included. This closes the silent re-gating of a failed stack, and a stack counts every member's earlier attempts.
- **A failed stack ends stacking for its members.** `claim --stack` refuses any member, matched by change ID or patch ID, of an earlier stack claim that ended with a run.
- **Fallback.** `fallback --from-claim` refuses a stack claim. A stack whose CI is unavailable is released and split.
- **Declared reruns.**
  - `claim` (single or stack) takes `--rerun-of <run>[,<run>] --rerun-reason infrastructure|flaky-outside`.
  - Each run must belong to an ended related claim with a matching patch-id (the unchanged-diff rule).
  - `verify` accepts such an earlier attempt with `declared rerun (<reason>)`, and still refuses one that is not completed and any undeclared one.
  - The ci line records `reruns=<run>:<reason>`.
  - The declaration requires each run's `ci-fetch --logs` folder (`--rerun-runs`), records the failed jobs, the logs archive SHA-256 and a key per failing test, refuses `infrastructure` when a failing test is in the logs and `flaky-outside` when a job without tests failed or no failing test is found, and refuses when one test fails in two declared reruns of the change.
- **Old script copies** read `kind=stack` and `record=ci-stack` as an unknown lock and fail closed.

## Rules (2a)

- **ADR-0018:** an amendment "Until the pre-release period ends" covers stacks, attempt history and declared reruns. It is marked decided by the owner on 2026-12-03, pending owner review, and records the answers on the cap and the evidence.
- **`AGENTS.md`:** the change checks and merge gate bullet gets the pre-release exceptions, and "one change per gate" becomes "one change or one stack of 2–3".
- **`.claude/skills/ovc-verify/SKILL.md`:** the commands.
- **`docs/development.md`:** the commands.
- **`docs/roadmap.md`:** the restore item, with the restoration list above.
- **`docs/threat-model.md`:** the T-41 and T-49 residuals.
- **`knowledge/reviews/`:** a record of the owner's 2026-12-03 answers and `suspected-flaky.md`.

## Tier and security trigger

Standard tier. The security trigger is met (verification policy, the merge gate; T-41, T-49). Reviews:

- one standard and one security-profile reviewer over 2a's complete diff;
- 2b is the owner's own change; one security-profile reviewer is offered for it.

## Acceptance criteria (2a)

1. The `change` run of `backend-checks` passes `tools/check-merge-gate.sh` and prints these new self-tests as passed:
   - claim --stack refuses 1 member / 4 members / unequal lists / a member not named after its change ID / a merge commit / a first parent off main / a member whose parent is not the previous member;
   - claim --stack accepts a 2-commit chain on main (the lock and claim line fields, one patch-id per member);
   - claim --stack accepts a 3-commit chain and gates even a Markdown-only stack in full;
   - ci refuses a stack claim without --stack;
   - a stack counts a member's earlier failed run;
   - ci --stack refuses after main moved;
   - fallback --from-claim refuses a stack claim;
   - ci --stack accepts a valid run;
   - finish refuses a fast-forward to an intermediate member;
   - finish accepts a 2-commit fast-forward and writes record=ci-stack;
   - release --run ends a stack claim;
   - claim --stack refuses a member of an ended stack run, also matched only by patch-id;
   - a failed stack run is an attempt of a split member;
   - a split member declares the failed stack run as its rerun, and ci accepts it;
   - claim --rerun-of refuses a run of another change / a missing reason / an unknown reason / a changed patch-id;
   - ci still refuses an undeclared failed attempt;
   - ci refuses a declared rerun still in progress;
   - ci accepts a declared rerun without a row and records reruns=, the failed jobs and the logs;
   - claim --rerun-of refuses a folder without logs / an infrastructure reason with a failing test / flaky-outside with a failed job without tests / flaky-outside without a failing test / a run that succeeded;
   - the claim report gives the suspected-flaky entry;
   - the same failing test in two declared reruns stops the change.
2. Every existing self-test still passes.
3. `grep -c 'until the pre-release period ends'` prints at least 1 for ADR-0018 and for `AGENTS.md`.
4. `git diff main --name-only` lists no `.claude/hooks/` and no `.github/` file.

## Order of work

1. Change 1 merges.
2. 2a is rebuilt as one commit on `main`, pushed, and gets its `change` run.
3. The standard and security readiness reviews run.
4. The coordinator gates and merges 2a.
5. The owner makes 2b.
