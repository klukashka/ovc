# Minimatch release evidence, 2026-12-30

Checked 2026-12-30. Evidence for the early adoption recorded in the [development guide](../../docs/development.md), pending owner review.

The [OSV entry](https://api.osv.dev/v1/vulns/GHSA-p9q2-3w37-w9wr) reports excessive CPU use during pattern compilation from 11.0.0 up to, excluding, 11.0.25. Both workspaces resolved 11.0.10. The fixed matcher requires `brace-expansion@^5.1.6` and `@isaacs/nonrecursive-glob-match@^1.1.13`. The previous resolutions 5.0.12 and 1.1.0 fall outside these ranges.

| Registry record | Version | Published UTC |
| --- | --- | --- |
| [minimatch](https://registry.npmjs.org/minimatch) | 11.0.25 | 2026-12-25 21:29:13.651 |
| [brace-expansion](https://registry.npmjs.org/brace-expansion) | 5.1.6 | 2026-12-17 09:29:18.668 |
| [nonrecursive-glob-match](https://registry.npmjs.org/@isaacs%2fnonrecursive-glob-match) | 1.1.13 | 2026-12-25 17:58:56.614 |

All three meet the ordinary age requirement by 2027-01-08 21:30 UTC. Each npm tarball matched the SHA-512 integrity in both lockfiles and contained only regular files or directories under the package root. None declared preinstall, install or postinstall scripts. The existing balanced-match resolution satisfies the new brace-expansion range. This inspection does not establish the safety of code executed by tooling.
