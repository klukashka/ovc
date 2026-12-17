# FIN FT workflow tooling

## Scope

Standard tier with a separate security review for T-41 and the CI harness. The initial review used `dd751c46`. The candidate on `41449391` preserves FC and its numbered Playwright projects. The change keeps the Docker pull settings and digest checks. No screen changes.

## Dependency decision

On 2026-12-17 the Go proxy reported [actionlint v1.7.12](https://github.com/rhysd/actionlint/releases/tag/v1.7.12) as the latest release. In a private copy of the tools module, `go get -tool github.com/rhysd/actionlint/cmd/actionlint@v1.7.12` exited 0 and retained `go.yaml.in/yaml/v4 v4.0.0-rc.6`. The command `go build -o ./actionlint github.com/rhysd/actionlint/cmd/actionlint` exited 1. The compiler reported a string without an Error method in action_metadata.go at line 273, missing Err, Line and Column fields in parse.go at lines 1555 to 1557 and undefined yaml.ParserError at line 1567. The repository keeps its existing modules and workflow checks. The actionlint coverage limitation remains open.

## Acceptance checks

- The workflow self-test exercises a second valid installation and rejects missing, reordered or repeated unchecked Corepack operations, wrong pin sources, malformed versions and digest checks.
- The documentation job and its environment probe use the documentation directory. Mixed jobs compare both complete pins. The merge gate self-test supplies a documentation package for its candidate.
- Playwright selection compares a full named title path in one project and verifies the filtered listing against the original ID. The workflow self-test exercises case, suffixes, duplicates, metacharacters, tags, additional matches and changed IDs. Unsupported title structures may stop selection before execution.
- The list result must identify the selected test, agree with the summary and exit code and carry a pass or failure mark. The result cases cover success, failure, skipped and unrun tests, omissions, wrong identity, inconsistent outcomes and duplicates.
- Six individual jobs-input cases check the committed pattern. Each has a separate result.

## Review and verification

The standard and security reviews led to an explicit assertion on the documentation probe directory and a correction to the project name instructions. The owner approved handling missing Playwright results in this change. The scoped review found no further issue with that T-41 change.

The first owner run of `tools/check-workflows.sh` on macOS reported `awk: newline in string` while constructing the second installation. The fixture passed a multiline value through `awk -v`. It now copies the original lines in awk and requires exactly one complete block to duplicate. This changes the test fixture only. The owner reported that the corrected command printed `FT workflow OK` after a successful exit on macOS. No acceptance is inferred from the dependency experiment.

## Local harness failure on 943c5e4f

On 2026-12-17 the local gate on tree `e0e21ed40c361989693cee3dcd108bd415f72b0b` stopped after 345.3 seconds before E2E. In `tools/check-merge-gate.sh:1429`, the assertion "the refusal names the ignored file" expected "go.work exists in the checkout". The gate rejected an unclean candidate first. The command log `logs.MHxnup/29.log` has SHA-256 `948b991d3d41d1c71e053149945aa67a381e5224399dabc2bbe00ebbf08eae69`.

The original temporary checkout was removed. In an isolated reproduction the owner observed pnpm 12.14.0 creating `tools/docs/pnpm-lock.yaml` on first use. The fixture had prepared only the frontend before committing its baseline. It now runs both probes in both packages before that commit and requires the failed documentation job to report an unchanged checkout. The untracked file, unstaged change and ignored workspace cases still run separately. The gate's own cleanliness checks and ignore rules are unchanged.

The scoped standard and security review found no issue with the fixture fix. The owner ran `LC_ALL=C tools/check-merge-gate.sh && echo "FT fixture OK"` once on the corrected fixture and reported `FT fixture OK`, confirming exit 0. This targeted result does not replace the failed full gate. The owner subsequently authorised [one local FT fixture correction](../../docs/decisions/0018-targeted-checks-and-merge-gate.md#one-local-ft-fixture-correction). The new full gate and merge decision remain pending.
