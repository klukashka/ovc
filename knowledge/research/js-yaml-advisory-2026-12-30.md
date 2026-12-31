# js-yaml 4.3.3 release evidence

Checked on 2026-12-30. [GHSA-2xrw-5p2q-h55j](https://github.com/nodeca/js-yaml/security/advisories/GHSA-2xrw-5p2q-h55j) affects `js-yaml` 4.3.2 and is fixed in [4.3.3](https://github.com/nodeca/js-yaml/releases/tag/4.3.3). The [npm registry](https://registry.npmjs.org/js-yaml) lists the release on 2026-12-06 at 17:38 UTC. The release meets the existing 14-day minimum age and declares no preinstall, install or postinstall script.

The frontend workspace uses `js-yaml` for the release-age check. ESLint also resolves it, and [`@redocly/openapi-core` 1.34.20](https://registry.npmjs.org/@redocly%2fopenapi-core/1.34.20) pins 4.3.2 for OpenAPI tooling. Updating only the direct dependency leaves the Redocly copy in the frontend lockfile. The workspace override selects 4.3.3 only for that exact Redocly version. The documentation workspace already resolves the separately maintained 5.4.1 line, outside this advisory's affected range.
