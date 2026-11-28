# Standing approvals of CI merges and reruns, 2026-11-27

This file records the project owner's answers of 2026-11-27. The amendments of [AGENTS.md](../../AGENTS.md), [ADR-0018](../../docs/decisions/0018-targeted-checks-and-merge-gate.md#ci-as-the-merge-gate) and [ADR-0026](../../docs/decisions/0026-github-hosting-and-ci.md#the-ci-check-budget) cite it.

## Question

The owner wanted fewer questions from the coordinating agent. The coordinator asked which of its recurring questions should become a standing approval, written into the repository's rules as one change with a security-profile reviewer. The owner could choose any of four options:

1. A passing CI gate merges without a question at any execution time, and only a local fallback gate over 600 s still goes to the owner.
2. A failure that is clearly not the change's gets one rerun without the owner, recorded in the known-limitations file. Examples: a CI or runner defect, a network failure, or the same failure on `main`.
3. A standard-tier change without the security trigger, inside an already approved slice or redesign plan, starts without its own plan approval.
4. After a major finding from the last reviewer the agent runs on its own, the coordinator decides on a further reviewer itself.

## Answer

The owner chose options 1 and 2. Options 3 and 4 were not chosen, so plan approval and the further-reviewer question stay with the owner.

## How the rules implement it

- **Option 1.** ADR-0026's CI check budget and ADR-0018's check budget in CI let a passing run merge at any execution time. The merge report lists a run at or above the limit as such. The 90 % consolidation question and the fallback gate's 600 s limit stay.
- **Option 2.** It became the "defect outside the change" of ADR-0018. To keep it checkable without asking a person, the rule replaces "clearly not the change's" with two recorded facts:
  - the same entry and match key fail in another change's run on the same base whose diff shares no file with this change; or
  - a merged commit names that entry and match key as the failure it fixes.
  A change gets at most one approval-free rerun under this rule and the infrastructure rerun together; the 2026-11-28 answer below adds the diagnosed-and-fixed route beside that cap.

## Context

That day's first full CI runs on Linux runners failed for every candidate, because of defects that `main` itself carried: a Linux-only build error and a documentation check whose browser had no sandbox. Under the earlier rules, every such candidate needed the owner's approval for its rerun.

## Answer of 2026-11-28

The coordinator explained that every rerun except the first infrastructure rerun still needed the owner's approval, and asked whether a new gate should also go ahead without him once a failure's cause is shown and fixed. The owner answered: "хочу" ("I want that"). ADR-0018's rule for a diagnosed and fixed failure records this. It requires:

- the root cause, shown for each failing entry;
- the fix;
- green `change` runs of every failed job;
- a scoped reviewer's confirmation that the fix addresses the root cause.

A failure without a shown cause or a confirmed fix still goes to the owner.

The owner's answer covered any later gate after a failure, a second or later one included. ADR-0018 adds stricter conditions to make the rule checkable, and they come from that day's security review, not from the owner:

- the complete after-fix evidence stays required whenever it can be produced;
- otherwise the number of green `change` runs (three with a deterministic reproduction, ten without) is fixed before they run, and every run is quoted;
- the reviewer is fresh;
- suppressions, looser settings, non-standard before-series counts, and cancelled, timed-out, failing, uncompleted or no-test evidence runs stay with the owner;
- the three-run count needs a quoted run of the new reproducing test failing without the fix;
- the row quotes why the evidence could not be produced.

## Answer of 2026-11-28: flaky tests outside the change

A gate of the Messages follow-ups failed on one Firefox test of the settings page, outside the change's files. The coordinator asked whether to rerun, and whether to rerun such cases without asking in future. The owner chose "Да, и впредь без вопроса" ("yes, and from now on without asking").

ADR-0018's rule for a flaky test outside the change records this. It applies to tests, never to check entries. It decides "outside" by whether the diff touches the failing spec file or Go package, and it shares the one approval-free rerun per change. That day's security review added three stricter conditions, which did not come from the owner: the files of the failure location and of any race report or panic stack must be untouched; failures not tied to one named end-to-end or Go test are not admitted; and every other job must have passed.

## Answer of 2026-11-28: check-only failures

A gate of R4a failed only on one lint finding while every test passed, the third such case that needed an owner exception. The coordinator asked whether to grant the exception and also add a rule. The owner chose "Исключение и правило" ("exception and rule").

ADR-0018's rule for a check-only failure records this. It applies when only lint, type or documentation checks failed (the owner's question also named format checks, which the rule excludes) and every test passed, and the fix changes only the named lines. It never covers changes to a rule's configuration, an ignore list or a directive.

The owner's answer covered the exception and a rule for such cases. That day's security review added the stricter conditions, which did not come from the owner: format checks are excluded; files that meet the security trigger are excluded; tests may not be deleted, skipped or loosened, nor unsafe type escapes added; and the row names the rule. The coordinator chose to exempt the rule from the one approval-free rerun and to send a second check-only failure to the owner.

## Answer of 2026-11-28: check-only failures together with outside flaky tests

Gates of N3 and R5a each failed on lint lines in the change together with a recurring flaky backend test outside it. No rule covered that combination, so each needed an owner exception. The coordinator asked whether to grant the exception and also extend the check-only rule. The owner chose "Исключение и правило" ("exception and rule").

The check-only rule now also admits a run whose only other failures are tests outside the change, as the flaky-test rule defines them, each recorded as a suspected flaky test; with outside tests it is admitted only while the change's one approval-free rerun is unused, which it then uses up.

## Answer of 2026-11-28: format checks

A gate of R5a failed only on `pnpm format:check` for one file. The coordinator asked whether to grant an exception and add format checks to the check-only rule, where the fix is exactly the formatter's own write output on the named files. The owner chose "Исключение и правило" ("exception and rule"). This lifts the exclusion of format checks recorded in the check-only section above. The security review then pinned the formatter, defined the files for `gofmt -l`, whose gate entry prints no list, and required the diff to be reproducible.

## Answer of 2026-11-29: the class check

A gate of R5a failed on `pnpm check:classes`, which reported two status words taken for classes, together with a known outside flaky test. The coordinator asked whether to grant an exception and add the class check to the check-only rule. The owner chose "Исключение и правило" ("exception and rule"). A class-check finding names a file and a class, so the fix changes only the lines that hold that class, never the check or its configuration.

## Answer of 2026-11-29: the class check, not adopted as a rule

A gate of R5a failed on `pnpm check:classes`, which took status words in a condition for classes. The coordinator asked whether to grant an exception and add the class check to the check-only rule. The owner chose "Исключение и правило" ("exception and rule"), and the exception was granted. The security review of the drafted rule found that a class-check finding names no line, and that a fix inside the named line can hide a real finding or change what a page renders without a rendered-screen review. So the class check stays outside the check-only rule, and its failures still go to the owner. A rule for it needs its own design: removal of a dead class only, or a rendered review for any replacement.
