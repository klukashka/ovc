# Suspected flaky tests

Until the pre-release period ends, every failing test of a declared `flaky-outside` rerun is entered here ([ADR-0018](../../docs/decisions/0018-targeted-checks-and-merge-gate.md#until-the-pre-release-period-ends)).

- **Source of each row:** the entry line that `merge-gate.sh claim --rerun-of` prints. The coordinator adds the rows in batches, in a commit of its own or with the slice's follow-ups.
- **Fix tasks:** a test that has two rows gets a fix task, recorded in the last column.

| Test | Declared run | Change | Date | Fix task |
|---|---|---|---|---|
