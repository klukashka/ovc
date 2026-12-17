# Dependency review before the first deployment

The comparison starts at the parent of af497863 and ends at fa282101. This is the review window for ADR-0017. The historical inventory includes transient changes that are absent from the final tree. An old version seen in a removal is not necessarily installed today.

## Local evidence on 2026-12-18

The cumulative diff changes Node from 26.0.0 to 26.12.1 and the Go toolchains from 1.27.3 to 1.27.5. The backend upgrades go-smtp and promotes existing sys and text requirements. Tool changes include compression libraries, OpenTelemetry and the Go x modules. The frontend and documentation changes include Vite and its platform bindings, routing, CSS processing, Markdown and HTML handling, minimatch, semver, cross-spawn, undici and ws. The minimatch override targets major 10. The two workspaces retain their install-script restrictions. No lockfile or advisory exception changes with the restoration.

For each path, take each distinct blob from the parent of af497863 through fa282101, including both endpoints. Run OSV-Scanner scan source with --no-call-analysis=go and --lockfile on an isolated copy of each module or lockfile without repository exceptions. Keep the matching go.sum alongside each module. The list below records advisory identifiers, including aliases. Scanner coverage follows the package graph in go.mod and the pnpm lockfiles. It does not verify toolchain binaries or the contents of each package.

- `backend/go.mod` blob `685584eb01fb5895a0b46ff78659c0c73d84cf40` — GO-2026-5932
- `backend/go.mod` blob `093b0d4b0485eb1ebb6c847fa72973090f0b0d8b` — GO-2026-5932
- `backend/go.mod` blob `ee211459b8455d049ce47bc2926a181b128edbaa` — GO-2026-5932
- `backend/go.mod` blob `ab0106e23912419cad0808df7e44c1265ced7a2a` — GO-2026-5932, GO-2026-7029
- `backend/go.mod` blob `5422effd8d00a4f535f48bcbf1c384afa2baa066` — GO-2026-5932, GO-2026-7029
- `backend/go.mod` blob `fe430c6a3fff524b3138e0ae64a779b1d15656b7` — GO-2026-5932, GO-2026-7029
- `tools/go.mod` blob `ea7f3d52695511a9496a00a74d5f5e008b5a768c` — GHSA-rwvp-r38j-9rgg, GO-2025-4020
- `tools/go.mod` blob `5a72faeb8bcd0da6e0f5e3ce6bf08223f038368d` — GHSA-rwvp-r38j-9rgg, GO-2025-4020, GO-2026-5932, GO-2026-7051, GO-2026-7052
- `tools/go.mod` blob `742b08587de308f7dfac7b82864f3e2d189f5cc1` — GHSA-q7gw-24fr-5p69, GHSA-rwvp-r38j-9rgg, GO-2025-4020, GO-2026-5932, GO-2026-6974, GO-2026-6975, GO-2026-7051, GO-2026-7052
- `tools/go.mod` blob `4166ffbee7b3068f26da9949f730b2416a06bea4` — GHSA-q7gw-24fr-5p69, GHSA-rwvp-r38j-9rgg, GO-2025-4020, GO-2026-5932, GO-2026-6974, GO-2026-6975, GO-2026-7051, GO-2026-7052
- `tools/go.mod` blob `59f5d8120408edb76d00c9823a2aee2b64059ac8` — GHSA-fpmh-frq8-7rj8, GHSA-q7gw-24fr-5p69, GHSA-rwvp-r38j-9rgg, GO-2025-4020, GO-2026-5932, GO-2026-6865, GO-2026-6888, GO-2026-6974, GO-2026-6975, GO-2026-7051, GO-2026-7052
- `tools/go.mod` blob `d694bcb282d46d89f3d334aef66181711d3a2da6` — GHSA-fpmh-frq8-7rj8, GHSA-q7gw-24fr-5p69, GHSA-rwvp-r38j-9rgg, GO-2025-4020, GO-2026-5932, GO-2026-6860, GO-2026-6865, GO-2026-6866, GO-2026-6888, GO-2026-6974, GO-2026-6975, GO-2026-7051, GO-2026-7052
- `frontend/pnpm-lock.yaml` blob `91586032e1a39e1fb8b2c1adfe31ae19b7807c7e` — no findings
- `frontend/pnpm-lock.yaml` blob `4f126ab5084f1f2fe4b0350659e04b5c66971172` — GHSA-p4f5-76q4-ffq7
- `frontend/pnpm-lock.yaml` blob `62c6793a755712732f0419620e02e0b31ebbad9a` — GHSA-p4f5-76q4-ffq7, GHSA-rfgr-cjwv-66j6
- `frontend/pnpm-lock.yaml` blob `1c5b9c8c731d02861320d07dfc3ee45fd028f6fd` — GHSA-3924-r96c-gp9w, GHSA-p4f5-76q4-ffq7, GHSA-rfgr-cjwv-66j6
- `frontend/pnpm-lock.yaml` blob `e3c7f8381f5d1cb0f1e4811b7bb2815f5cf88ede` — GHSA-3924-r96c-gp9w, GHSA-p4f5-76q4-ffq7, GHSA-rfgr-cjwv-66j6, GHSA-w3gc-668g-rf8f
- `frontend/pnpm-lock.yaml` blob `4a97bdd0b8b18cd7760864a7f52dc42a17b22a9f` — GHSA-2rq8-3rm6-2w8f, GHSA-c859-jr93-m5j4, GHSA-cf2h-pxjq-68xw, GHSA-ghv9-86vm-4v8m, GHSA-hqmv-qgp3-jx75, GHSA-m6qr-m48x-3xhh, GHSA-p4f5-76q4-ffq7, GHSA-qhgm-jj2j-75wj, GHSA-rfgr-cjwv-66j6, GHSA-w3gc-668g-rf8f
- `frontend/pnpm-lock.yaml` blob `71b76c6eaa959c76e58d4d7ba1da5c84e18b3264` — GHSA-2rq8-3rm6-2w8f, GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249, GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, GHSA-p4f5-76q4-ffq7, GHSA-qhgm-jj2j-75wj, GHSA-rfgr-cjwv-66j6, GHSA-w3gc-668g-rf8f
- `frontend/pnpm-lock.yaml` blob `6998a7bd43478a7d8b9a0bb6ea8b27b785f9eb53` — GHSA-2rq8-3rm6-2w8f, GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249, GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, GHSA-p4f5-76q4-ffq7, GHSA-qhgm-jj2j-75wj, GHSA-rfgr-cjwv-66j6, GHSA-w3gc-668g-rf8f
- `frontend/pnpm-lock.yaml` blob `386116c0cc338f5132ab7b4216b03ab1b1be894a` — GHSA-2m5v-pch6-74hx, GHSA-2rq8-3rm6-2w8f, GHSA-4qv8-2p9j-2685, GHSA-4w7w-5xrc-9h26, GHSA-55wc-3pg8-jfw6, GHSA-9fm3-97px-rjf6, GHSA-c859-jr93-m5j4, GHSA-f72v-6w45-q472, GHSA-g3hv-75wg-m249, GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, GHSA-p4f5-76q4-ffq7, GHSA-qhgm-jj2j-75wj, GHSA-qrxm-fqhp-jwvm, GHSA-rfgr-cjwv-66j6, GHSA-w3gc-668g-rf8f, GHSA-xjj6-f33q-929c
- `tools/docs/pnpm-lock.yaml` blob `dc64b5802aba18b3f3e7b320e370855bc44d55c3` — GHSA-238p-pmpm-9mq7
- `tools/docs/pnpm-lock.yaml` blob `1483947dc89acf8a32e45ddb1b2c9bd8f65f7174` — GHSA-238p-pmpm-9mq7, GHSA-3924-r96c-gp9w
- `tools/docs/pnpm-lock.yaml` blob `4aa7c9d8de8de30da679f27c42341592c4a8f2e2` — GHSA-238p-pmpm-9mq7, GHSA-3924-r96c-gp9w, GHSA-hrxw-jjj6-2g2j, GHSA-qm7q-q8h9-jg8q
- `tools/docs/pnpm-lock.yaml` blob `1568eae40f82d93e9553ec369f9ca82734dddff8` — GHSA-238p-pmpm-9mq7, GHSA-37g9-w4hg-h9qr, GHSA-c859-jr93-m5j4, GHSA-cf2h-pxjq-68xw, GHSA-hqmv-qgp3-jx75, GHSA-hrxw-jjj6-2g2j, GHSA-qm7q-q8h9-jg8q
- `tools/docs/pnpm-lock.yaml` blob `d70b7125ae217e3aac243b935d4e3de08fc5d6d7` — GHSA-238p-pmpm-9mq7, GHSA-37g9-w4hg-h9qr, GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249, GHSA-hrxw-jjj6-2g2j, GHSA-qm7q-q8h9-jg8q
- `tools/docs/pnpm-lock.yaml` blob `69ed080c8ec31c575155a0178d198afbf94f08fd` — GHSA-238p-pmpm-9mq7, GHSA-37g9-w4hg-h9qr, GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249, GHSA-gfr2-rv44-r23c, GHSA-hrxw-jjj6-2g2j, GHSA-qm7q-q8h9-jg8q, GHSA-vfgh-jcmw-g37q

On fa282101 the unfiltered advisories remaining concern x/crypto (GO-2026-5932), rardecode (GO-2025-4020 and its alias) and KaTeX (GHSA-238p-pmpm-9mq7). The existing scoped OSV files record the reasons and expire on 2027-01-21. All four current scans with those policies returned zero. No exception was added or extended. Reassess before expiry.

With Node 26.12.1 and pnpm 12.14.0, both frozen installations completed using separate empty stores. The release-age check and the frontend build passed locally. These observations do not replace the CI gate.

## Inventory by revision

The following zero-context patches record the changed entries, including integrity hashes, with tabs rendered as four spaces, against each revision's parent.

```diff
commit dde85cc86cb51628c79c9c6c56ccb4cbaf1617ef

diff --git a/frontend/pnpm-lock.yaml b/frontend/pnpm-lock.yaml
index 386116c0..6998a7bd 100644
--- a/frontend/pnpm-lock.yaml
+++ b/frontend/pnpm-lock.yaml
@@ -2128,2 +2128,2 @@ packages:
-  undici@8.11.2:
-    resolution: {integrity: sha512-u4UB2/IrKdU6lFxumHmmo1a3fCQO5tzQllRorfoRS63txhrB7xTpSn1PftwC4qEHkOaqP95fCWW4lJzwErwzhQ==}
+  undici@8.12.3:
+    resolution: {integrity: sha512-+fdndUTwBP86cVjihTp21hZHo7d6oj1c/47XPA3lL8mM0XHs+C4EkcjmgRsFnFk2f/UONGDy9ItBItmXsLOQHw==}
@@ -3623 +3623 @@ snapshots:
-      undici: 8.11.2
+      undici: 8.12.3
@@ -4225 +4225 @@ snapshots:
-  undici@8.11.2: {}
+  undici@8.12.3: {}
diff --git a/tools/docs/pnpm-lock.yaml b/tools/docs/pnpm-lock.yaml
index 69ed080c..d70b7125 100644
--- a/tools/docs/pnpm-lock.yaml
+++ b/tools/docs/pnpm-lock.yaml
@@ -946,2 +946,2 @@ packages:
-  markdown-it@14.3.2:
-    resolution: {integrity: sha512-sHHjZ5fJKlgrG4qns2YwVcdNep35h5fERrfkD2YNsb9UFk0UIHarbiTaHKVMlPuWAoiilyK8Fv/jAm11slsY7Q==}
+  markdown-it@14.3.3:
+    resolution: {integrity: sha512-L//tDAkjTjJCU6pBUSBTgs3Kg4InVaZuUZog/b6V12UKhcDQ7S78877ibbCanRExwPuYP1CZD7Gd2dxSy1GXRg==}
@@ -2002 +2002 @@ snapshots:
-  markdown-it@14.3.2:
+  markdown-it@14.3.3:
@@ -2019 +2019 @@ snapshots:
-      markdown-it: 14.3.2
+      markdown-it: 14.3.3
commit 08e72cb384f745f6892c153ae56bf24ba11308b5

diff --git a/frontend/.node-version b/frontend/.node-version
index 1e212a91..63f87c20 100644
--- a/frontend/.node-version
+++ b/frontend/.node-version
@@ -1 +1 @@
-26.0.0
+26.12.1
commit 349aaa227754f114d951204165bc456e68368672

diff --git a/frontend/pnpm-lock.yaml b/frontend/pnpm-lock.yaml
index 6998a7bd..71b76c6e 100644
--- a/frontend/pnpm-lock.yaml
+++ b/frontend/pnpm-lock.yaml
@@ -247,0 +248,3 @@ importers:
+      js-yaml:
+        specifier: 4.3.2
+        version: 4.3.2
commit d23c7fd317e0323a0fa3646de928a7eaecf7f894

diff --git a/tools/go.mod b/tools/go.mod
index d694bcb2..59f5d812 100644
--- a/tools/go.mod
+++ b/tools/go.mod
@@ -413 +413 @@ require (
-    golang.org/x/crypto v0.57.0 // indirect
+    golang.org/x/crypto v0.58.0 // indirect
@@ -417 +417 @@ require (
-    golang.org/x/net v0.60.0 // indirect
+    golang.org/x/net v0.62.0 // indirect
@@ -419,5 +419,5 @@ require (
-    golang.org/x/sync v0.23.0 // indirect
-    golang.org/x/sys v0.48.0 // indirect
-    golang.org/x/telemetry v0.0.0-20260908163034-4bcc4b2ee518 // indirect
-    golang.org/x/term v0.46.0 // indirect
-    golang.org/x/text v0.42.0 // indirect
+    golang.org/x/sync v0.24.0 // indirect
+    golang.org/x/sys v0.49.0 // indirect
+    golang.org/x/telemetry v0.0.0-20260924152758-ed294f943157 // indirect
+    golang.org/x/term v0.47.0 // indirect
+    golang.org/x/text v0.43.0 // indirect
@@ -425 +425 @@ require (
-    golang.org/x/tools v0.50.0 // indirect
+    golang.org/x/tools v0.51.0 // indirect
diff --git a/tools/go.sum b/tools/go.sum
index 0790fd5b..8fbf8df0 100644
--- a/tools/go.sum
+++ b/tools/go.sum
@@ -1094,2 +1094,2 @@ golang.org/x/crypto v0.33.0/go.mod h1:bVdXmD7IV/4GdElGPozy6U7lWdRXA4qyRVGJV57uQ5
-golang.org/x/crypto v0.57.0 h1:3ZVCjf8Ggz7zneR/EHRVx68Ctf+2pmIMP2UFhh9cC6M=
-golang.org/x/crypto v0.57.0/go.mod h1:Fdz0i5U6CoizGwLda9DttjSk6qlZo25zYNtR+ycvuZA=
+golang.org/x/crypto v0.58.0 h1:COkYLr4k7nDI4r6QtMML2AfzeIswWHAJthLS6K/M/54=
+golang.org/x/crypto v0.58.0/go.mod h1:Xh+kl5A+M0gMiWDytH2Hhr5Z7WbNCpv/eB/EFgfSk+w=
@@ -1165,2 +1165,2 @@ golang.org/x/net v0.25.0/go.mod h1:JkAGAh7GEvH74S6FOH42FLoXpXbE/aqXSrIQjXgsiwM=
-golang.org/x/net v0.60.0 h1:79p50tfZlm0J9YfoDsSi639qSXNGVwEzOPLCxM2FsYU=
-golang.org/x/net v0.60.0/go.mod h1:2DA/G1UfVbCpQPeWTmMPGY7Cs2PkBkwu743bVX5PIVg=
+golang.org/x/net v0.62.0 h1:18ELalfM5+XNRwzM2nYqXsZQ9ByS1uhj2O/U7+5jqRY=
+golang.org/x/net v0.62.0/go.mod h1:WgDCOTH8iwtB66T4/GfI94AHo/hhdb7Hah9NDseQfiI=
@@ -1189,2 +1189,2 @@ golang.org/x/sync v0.11.0/go.mod h1:Czt+wKu1gCyEFDUtn0jG5QVvpJ6rzVqr5aXyt9drQfk=
-golang.org/x/sync v0.23.0 h1:KameEIfc1IkluZyXWLn39Wd4tURc6GbCiISGiZm2bQk=
-golang.org/x/sync v0.23.0/go.mod h1:sUUOizhqBxiL6pEWpqNLUiaJn1ShEbZ6BBqskPbjZm0=
+golang.org/x/sync v0.24.0 h1:iqiDrGoDgyuvAKrhLQthUEzU/R378N78gXbBjxed7oA=
+golang.org/x/sync v0.24.0/go.mod h1:sUUOizhqBxiL6pEWpqNLUiaJn1ShEbZ6BBqskPbjZm0=
@@ -1229,2 +1229,2 @@ golang.org/x/sys v0.30.0/go.mod h1:/VUhepiaJMQUp4+oa/7Zr1D23ma6VTLIYjOOTFZPUcA=
-golang.org/x/sys v0.48.0 h1:bbX/i/6MgT9BVLM9RT1thmxL04yeTAhbEz4SyadbXoo=
-golang.org/x/sys v0.48.0/go.mod h1:hNLxWAXmnKAxqDtdwIYC4bM9oQPEecfsnNMuSxOs3og=
+golang.org/x/sys v0.49.0 h1:XbzkgYJHdqh/8m2Uu0W/dQv8nktxx4BFHp1M0gROTXA=
+golang.org/x/sys v0.49.0/go.mod h1:hNLxWAXmnKAxqDtdwIYC4bM9oQPEecfsnNMuSxOs3og=
@@ -1232,2 +1232,2 @@ golang.org/x/telemetry v0.0.0-20240228155512-f48c80bd79b2/go.mod h1:TeRTkGYfJXct
-golang.org/x/telemetry v0.0.0-20260908163034-4bcc4b2ee518 h1:F5BWKvW126NXR74uxkxuc1jQHhm/rwm/J3rSiFyuRs4=
-golang.org/x/telemetry v0.0.0-20260908163034-4bcc4b2ee518/go.mod h1:i+ivNqjDnTF3WTElsdk5g9V5DTSBYgdNo7xTU9SDwYA=
+golang.org/x/telemetry v0.0.0-20260924152758-ed294f943157 h1:DftxASHKl6JolFPqoN+2WrFO53JvkHwRXvFqf8gsivA=
+golang.org/x/telemetry v0.0.0-20260924152758-ed294f943157/go.mod h1:i+ivNqjDnTF3WTElsdk5g9V5DTSBYgdNo7xTU9SDwYA=
@@ -1242,2 +1242,2 @@ golang.org/x/term v0.29.0/go.mod h1:6bl4lRlvVuDgSf3179VpIxBF0o10JUpXWOnI7nErv7s=
-golang.org/x/term v0.46.0 h1:3+OXuTbaKDgwk8jTi3aSLHRlmWqHEUDUtxnbFigO4YE=
-golang.org/x/term v0.46.0/go.mod h1:+K02xbkittuwc0Am4abfA3Fc+XRGXkvBXNO88NCXPoc=
+golang.org/x/term v0.47.0 h1:cpyOwQkr2Nzxe2p6KnrTG7Ei2wtzjsuSjhpXXepZ/BM=
+golang.org/x/term v0.47.0/go.mod h1:efAfAuG6RKABvg1ArGebRkvX6LXul14SM67o2e4mUCY=
@@ -1257,2 +1257,2 @@ golang.org/x/text v0.22.0/go.mod h1:YRoo4H8PVmsu+E3Ou7cqLVH8oXWIHVoX0jqUWALQhfY=
-golang.org/x/text v0.42.0 h1:JbOZXgfeCPU9gacVtYliJqOhD+zhrEqK4LfdpmlUZqI=
-golang.org/x/text v0.42.0/go.mod h1:ojzP1Z+2QtioaF8DTtO8K5q7JWVVYwZKenzujK0Zd0E=
+golang.org/x/text v0.43.0 h1:1QivrlhwAsnMOcqgOdl9my7s9OyZl8O5/UGUTJVXoWc=
+golang.org/x/text v0.43.0/go.mod h1:hbSIYA/amXcRXTFSZqh8tWHEoqRvvbKPJ2uz/KU+a+s=
@@ -1298,2 +1298,2 @@ golang.org/x/tools v0.21.1-0.20240508182429-e35e4ccd0d2d/go.mod h1:aiJjzUbINMkxb
-golang.org/x/tools v0.50.0 h1:c2ifzfcuY7L90lZ2aKd8S4K2NpASF08SZx9ZuJkHmSU=
-golang.org/x/tools v0.50.0/go.mod h1:7ulVMw3831Mwi5EZD6RomGyffr4VFjuNYXf2BbCEAV0=
+golang.org/x/tools v0.51.0 h1:k4Xc/1Om9jwkBJBo4NVLMSARBoWtK10mx+W5BnXCeAI=
+golang.org/x/tools v0.51.0/go.mod h1:9eEncMayCV6zRMGhR5eZEC2iBx98qWcF1HZ9Z7wJOoA=
commit 509fd35e3b565daae92da6c0d686d60169660c33

diff --git a/tools/go.mod b/tools/go.mod
index 59f5d812..4166ffbe 100644
--- a/tools/go.mod
+++ b/tools/go.mod
@@ -71 +71 @@ require (
-    github.com/andybalholm/brotli v1.1.2-0.20250424173009-453214e765f3 // indirect
+    github.com/andybalholm/brotli v1.2.7 // indirect
@@ -227 +227 @@ require (
-    github.com/klauspost/compress v1.19.1 // indirect
+    github.com/klauspost/compress v1.20.2 // indirect
diff --git a/tools/go.sum b/tools/go.sum
index 8fbf8df0..b574d515 100644
--- a/tools/go.sum
+++ b/tools/go.sum
@@ -142,2 +142,2 @@ github.com/anchore/go-struct-converter v0.1.0/go.mod h1:rYqSE9HbjzpHTI74vwPvae4Z
-github.com/andybalholm/brotli v1.1.2-0.20250424173009-453214e765f3 h1:8PmGpDEZl9yDpcdEr6Odf23feCxK3LNUNMxjXg41pZQ=
-github.com/andybalholm/brotli v1.1.2-0.20250424173009-453214e765f3/go.mod h1:05ib4cKhjx3OQYUY22hTVd34Bc8upXjOLL2rKwwZBoA=
+github.com/andybalholm/brotli v1.2.7 h1:UgafRPGMam5ySHfRkhthMqOFA6IFoeF3D7mWIDLjG5A=
+github.com/andybalholm/brotli v1.2.7/go.mod h1:rzTDkvFWvIrjDXZHkuS16NPggd91W3kUSvPlQ1pLaKY=
@@ -596,2 +596,2 @@ github.com/klauspost/compress v1.4.1/go.mod h1:RyIbtBH6LamlWaDj8nUwkbUhJ87Yi3uG0
-github.com/klauspost/compress v1.19.1 h1:VsB4HPswih7mmZ8WleSFQ75c/Ui1M4trX5oAsJnhSlk=
-github.com/klauspost/compress v1.19.1/go.mod h1:cwPg85FWrGar70rWktvGQj8/hthj3wpl0PGDogxkrSQ=
+github.com/klauspost/compress v1.20.2 h1:v5tiZvm1KGLyg5d5oXdXe3lsSPrbEUiKoXGia//I7Qo=
+github.com/klauspost/compress v1.20.2/go.mod h1:LUdAzn7YLVvxLpc7y3V1m40wESHTgc1422pwwBSKYuI=
commit 0bfd36f1a4f38e22743a404ee80a43047e4c0774

diff --git a/backend/go.mod b/backend/go.mod
index fe430c6a..5422effd 100644
--- a/backend/go.mod
+++ b/backend/go.mod
@@ -19,0 +20 @@ require (
+    golang.org/x/text v0.42.0
@@ -40 +40,0 @@ require (
-    golang.org/x/text v0.42.0 // indirect
commit 4f8ebf4ecc1cd70d0b66f8b0a84f432ae32a23af

diff --git a/frontend/pnpm-lock.yaml b/frontend/pnpm-lock.yaml
index 71b76c6e..4a97bdd0 100644
--- a/frontend/pnpm-lock.yaml
+++ b/frontend/pnpm-lock.yaml
@@ -164,0 +165,3 @@ settings:
+overrides:
+  minimatch@10: 11.0.5
+
@@ -487,0 +491,3 @@ packages:
+  '@isaacs/nonrecursive-glob-match@1.1.0':
+    resolution: {integrity: sha512-GPm/Dbvk5RLmhRnxXIa7nTpK0xtl4E0wj0MslsuNiJ1FIROU+2+9lgUC/dgF7Ey4QCWhfEsgxilMRMCdHPfDfw==}
+
@@ -1743,3 +1749,3 @@ packages:
-  minimatch@10.2.6:
-    resolution: {integrity: sha512-vpLQEs+VLCr1nU0BXS07maYoFwlDAH0gngQuuttxIwutDFEMHq2blX+8vpgxDdK3J1PwjCJiep77OitTZ4Ll1A==}
-    engines: {node: 18 || 20 || >=22}
+  minimatch@11.0.5:
+    resolution: {integrity: sha512-snPlVppFcYWfLLFQGhDxUyBcHNtMlWmn3jtj7pEaO+DP8pqL0IvAzXhMYmn1z9ASNtgmwLBdFxSf4tMUB0OTKA==}
+    engines: {node: 20 || >=22}
@@ -2542,0 +2549,2 @@ snapshots:
+  '@isaacs/nonrecursive-glob-match@1.1.0': {}
+
@@ -2828 +2836 @@ snapshots:
-      minimatch: 10.2.6
+      minimatch: 11.0.5
@@ -3793 +3801 @@ snapshots:
-  minimatch@10.2.6:
+  minimatch@11.0.5:
@@ -3794,0 +3803 @@ snapshots:
+      '@isaacs/nonrecursive-glob-match': 1.1.0
diff --git a/tools/docs/pnpm-lock.yaml b/tools/docs/pnpm-lock.yaml
index d70b7125..1568eae4 100644
--- a/tools/docs/pnpm-lock.yaml
+++ b/tools/docs/pnpm-lock.yaml
@@ -167,0 +168 @@ overrides:
+  minimatch@10: 11.0.5
@@ -273,0 +275,3 @@ packages:
+  '@isaacs/nonrecursive-glob-match@1.1.0':
+    resolution: {integrity: sha512-GPm/Dbvk5RLmhRnxXIa7nTpK0xtl4E0wj0MslsuNiJ1FIROU+2+9lgUC/dgF7Ey4QCWhfEsgxilMRMCdHPfDfw==}
+
@@ -1051,3 +1055,3 @@ packages:
-  minimatch@10.2.6:
-    resolution: {integrity: sha512-vpLQEs+VLCr1nU0BXS07maYoFwlDAH0gngQuuttxIwutDFEMHq2blX+8vpgxDdK3J1PwjCJiep77OitTZ4Ll1A==}
-    engines: {node: 18 || 20 || >=22}
+  minimatch@11.0.5:
+    resolution: {integrity: sha512-snPlVppFcYWfLLFQGhDxUyBcHNtMlWmn3jtj7pEaO+DP8pqL0IvAzXhMYmn1z9ASNtgmwLBdFxSf4tMUB0OTKA==}
+    engines: {node: 20 || >=22}
@@ -1348,0 +1353,2 @@ snapshots:
+  '@isaacs/nonrecursive-glob-match@1.1.0': {}
+
@@ -2021 +2027 @@ snapshots:
-      minimatch: 10.2.6
+      minimatch: 11.0.5
@@ -2246 +2252 @@ snapshots:
-  minimatch@10.2.6:
+  minimatch@11.0.5:
@@ -2247,0 +2254 @@ snapshots:
+      '@isaacs/nonrecursive-glob-match': 1.1.0
commit 2dad4eeb4b5a3854f580991fe428031a48b82f21

diff --git a/backend/go.mod b/backend/go.mod
index 5422effd..ab0106e2 100644
--- a/backend/go.mod
+++ b/backend/go.mod
@@ -5 +5 @@ go 1.27
-toolchain go1.27.3
+toolchain go1.27.4
diff --git a/tools/go.mod b/tools/go.mod
index 4166ffbe..742b0858 100644
--- a/tools/go.mod
+++ b/tools/go.mod
@@ -5 +5 @@ go 1.27.0
-toolchain go1.27.3
+toolchain go1.27.4
commit 91a41eadd33fc45e7d735ceadaf1dc1a823015ab

diff --git a/tools/go.mod b/tools/go.mod
index 742b0858..5a72faeb 100644
--- a/tools/go.mod
+++ b/tools/go.mod
@@ -403,3 +403,4 @@ require (
-    go.opentelemetry.io/otel v1.45.0 // indirect
-    go.opentelemetry.io/otel/metric v1.45.0 // indirect
-    go.opentelemetry.io/otel/trace v1.45.0 // indirect
+    go.opentelemetry.io/otel v1.47.0 // indirect
+    go.opentelemetry.io/otel/log v1.47.0 // indirect
+    go.opentelemetry.io/otel/metric v1.47.0 // indirect
+    go.opentelemetry.io/otel/trace v1.47.0 // indirect
diff --git a/tools/go.sum b/tools/go.sum
index b574d515..bd09b5e9 100644
--- a/tools/go.sum
+++ b/tools/go.sum
@@ -1049,4 +1049,6 @@ go.opentelemetry.io/contrib/instrumentation/net/http/otelhttp v0.70.0/go.mod h1:
-go.opentelemetry.io/otel v1.45.0 h1:pdrWmLHofpubmArBv1LgFSv1Z0Ie/ppdZzu+kUN5EeU=
-go.opentelemetry.io/otel v1.45.0/go.mod h1:XZxIqPapzEYnhNSScF5DIqXhm/rYi0FzCe2XddAwZfQ=
-go.opentelemetry.io/otel/metric v1.45.0 h1:7Eg1uH7CJ5cXv9is6tnBe1FI6rj1nwUdbFypRm3br/M=
-go.opentelemetry.io/otel/metric v1.45.0/go.mod h1:HAPbm1nd3p1PmFH7v2dR+6BjXxw+Lq4a2+pndMAm08s=
+go.opentelemetry.io/otel v1.47.0 h1:j7ALJ/zgkS7Z6aeJW09p8VC9804bC+PpeTfCD4XPnOM=
+go.opentelemetry.io/otel v1.47.0/go.mod h1:8wS9O2qfXrYrzp6hIF/HOYJJf/wIhFPhR2xLuP+iXQU=
+go.opentelemetry.io/otel/log v1.47.0 h1:cOTS1CcLbSQeZKanGJ+0JpF/+t4PELi3O3bbl2lqCcI=
+go.opentelemetry.io/otel/log v1.47.0/go.mod h1:9byitSQ5pLC6PpqwGXjqdMKya6ZTswHRZh2vvXT33nw=
+go.opentelemetry.io/otel/metric v1.47.0 h1:4PptaldXx3Eat1XjMZ68pPJEs5wrhlemctZE9a3UdWY=
+go.opentelemetry.io/otel/metric v1.47.0/go.mod h1:ADGSXxRrXM6bjbvLo535EstVFlPpPYZm4LBKixjDHwU=
@@ -1057,2 +1059,2 @@ go.opentelemetry.io/otel/sdk/metric v1.45.0/go.mod h1:vUWUxDZvu1WVRj8JA8S0AdhsPr
-go.opentelemetry.io/otel/trace v1.45.0 h1:l/mP6Uv7oNO7/TblbhpbgMidxhq1uO/rPsikOyVhxag=
-go.opentelemetry.io/otel/trace v1.45.0/go.mod h1:qoJJA2xNMnxRrdISU/kLtfUH2wNeQbiv+jhs/CxI8bc=
+go.opentelemetry.io/otel/trace v1.47.0 h1:JOjX/Oci8K94QHddo+bbfya/Ai/nf6/dt9ZfrFNWSrM=
+go.opentelemetry.io/otel/trace v1.47.0/go.mod h1:jNaSLa2PZEYFG6fRjJABAu+bw4FS08uDmPg28lTghu0=
commit 63f94d352bd17ccef92d3722e0f47295081b32b0

diff --git a/backend/go.mod b/backend/go.mod
index ab0106e2..ee211459 100644
--- a/backend/go.mod
+++ b/backend/go.mod
@@ -14 +14 @@ require (
-    github.com/emersion/go-smtp v0.25.0
+    github.com/emersion/go-smtp v0.25.1
diff --git a/backend/go.sum b/backend/go.sum
index 27e9d06f..b18d3dc1 100644
--- a/backend/go.sum
+++ b/backend/go.sum
@@ -34,2 +34,2 @@ github.com/emersion/go-sasl v0.0.0-20241020182733-b788ff22d5a6/go.mod h1:iL2twTe
-github.com/emersion/go-smtp v0.25.0 h1:krfiHrme2JbJYDh0DGuSRbvPpbnQTH/v9CIfPincl1I=
-github.com/emersion/go-smtp v0.25.0/go.mod h1:ZtRRkbTyp2XTHCA+BmyTFTrj8xY4I+b4McvHxCU2gsQ=
+github.com/emersion/go-smtp v0.25.1 h1:y6nzefT6PtFeMItFw97GX/ZCkVbh0rqSXG8b3ang8/w=
+github.com/emersion/go-smtp v0.25.1/go.mod h1:ZtRRkbTyp2XTHCA+BmyTFTrj8xY4I+b4McvHxCU2gsQ=
commit ad54533b68d3eab3658032145031214bf432a1c4

diff --git a/backend/go.mod b/backend/go.mod
index ee211459..093b0d4b 100644
--- a/backend/go.mod
+++ b/backend/go.mod
@@ -19,0 +20 @@ require (
+    golang.org/x/sys v0.48.0
@@ -40 +40,0 @@ require (
-    golang.org/x/sys v0.48.0 // indirect
commit 9d77853960eaac89b155d09edfa3064647b31eaf

diff --git a/frontend/pnpm-lock.yaml b/frontend/pnpm-lock.yaml
index 4a97bdd0..e3c7f838 100644
--- a/frontend/pnpm-lock.yaml
+++ b/frontend/pnpm-lock.yaml
@@ -166 +166 @@ overrides:
-  minimatch@10: 11.0.5
+  minimatch@10: 11.0.9
@@ -206,2 +206,2 @@ importers:
-        specifier: 8.4.0
-        version: 8.4.0(react-dom@19.3.0(react@19.3.0))(react@19.3.0)
+        specifier: 8.5.3
+        version: 8.5.3(@types/react-dom@19.3.0(@types/react@19.3.0))(@types/react@19.3.0)(react-dom@19.3.0(react@19.3.0))(react@19.3.0)
@@ -1031,2 +1031,2 @@ packages:
-  cross-spawn@7.0.6:
-    resolution: {integrity: sha512-uV2QOWP2nWzsy2aMp8aRibhi9dlzF5Hgh5SHaB9OiTGEyDTiJJyx0uy51QXdyWbtAHNua4XJzUKca3OzKUd3vA==}
+  cross-spawn@7.1.0:
+    resolution: {integrity: sha512-/PHUIV1x/hZLpJN8KmyV2aYkT8pll4RjQ59TmhwkL/9B4HdOtlBQ2pos6iB2cfVRzpGHk3HXlRa8sdVYrPjIYw==}
@@ -1749,2 +1749,2 @@ packages:
-  minimatch@11.0.5:
-    resolution: {integrity: sha512-snPlVppFcYWfLLFQGhDxUyBcHNtMlWmn3jtj7pEaO+DP8pqL0IvAzXhMYmn1z9ASNtgmwLBdFxSf4tMUB0OTKA==}
+  minimatch@11.0.9:
+    resolution: {integrity: sha512-KCFkfyjqerNlSstjlhIGNXIKZGA/6O4V4RlhZ+Dsr621SPPw0mzlypE9D9ZOoPiVefHID+j7/XuMMlqfD/F60Q==}
@@ -1916,2 +1916,2 @@ packages:
-  react-router@8.4.0:
-    resolution: {integrity: sha512-JtydAkBvU9UTEe5qNC+POhu+ZBNM7rlKY2IegwXc7Idj7xfRG16x5RZrw3mju+XlqBxfvb2ky9P3jUp9WyWC1g==}
+  react-router@8.5.3:
+    resolution: {integrity: sha512-oPYDMFH4CFeJ8n2dKvKHPAByYQhEikuvUf6OruNMuxgrq2hvZn7jz0cO/IdFW//EH1a/Vcwi84v405B2Q/gxTw==}
@@ -1919,0 +1920,2 @@ packages:
+      '@types/react': '>=19.2.0'
+      '@types/react-dom': '>=19.2.0'
@@ -1922,0 +1925,4 @@ packages:
+      '@types/react':
+        optional: true
+      '@types/react-dom':
+        optional: true
@@ -2836 +2842 @@ snapshots:
-      minimatch: 11.0.5
+      minimatch: 11.0.9
@@ -3038 +3044 @@ snapshots:
-  cross-spawn@7.0.6:
+  cross-spawn@7.1.0:
@@ -3278 +3284 @@ snapshots:
-      cross-spawn: 7.0.6
+      cross-spawn: 7.1.0
@@ -3801 +3807 @@ snapshots:
-  minimatch@11.0.5:
+  minimatch@11.0.9:
@@ -3959 +3965 @@ snapshots:
-  react-router@8.4.0(react-dom@19.3.0(react@19.3.0))(react@19.3.0):
+  react-router@8.5.3(@types/react-dom@19.3.0(@types/react@19.3.0))(@types/react@19.3.0)(react-dom@19.3.0(react@19.3.0))(react@19.3.0):
@@ -3964,0 +3971,2 @@ snapshots:
+      '@types/react': 19.3.0
+      '@types/react-dom': 19.3.0(@types/react@19.3.0)
diff --git a/tools/docs/pnpm-lock.yaml b/tools/docs/pnpm-lock.yaml
index 1568eae4..4aa7c9d8 100644
--- a/tools/docs/pnpm-lock.yaml
+++ b/tools/docs/pnpm-lock.yaml
@@ -168 +168 @@ overrides:
-  minimatch@10: 11.0.5
+  minimatch@10: 11.0.9
@@ -1055,2 +1055,2 @@ packages:
-  minimatch@11.0.5:
-    resolution: {integrity: sha512-snPlVppFcYWfLLFQGhDxUyBcHNtMlWmn3jtj7pEaO+DP8pqL0IvAzXhMYmn1z9ASNtgmwLBdFxSf4tMUB0OTKA==}
+  minimatch@11.0.9:
+    resolution: {integrity: sha512-KCFkfyjqerNlSstjlhIGNXIKZGA/6O4V4RlhZ+Dsr621SPPw0mzlypE9D9ZOoPiVefHID+j7/XuMMlqfD/F60Q==}
@@ -1225,2 +1225,2 @@ packages:
-  ws@8.22.0:
-    resolution: {integrity: sha512-Ydggc987+RO0AnWtZ/7Wq9FtNvcrL1b/RO0ud9mWjUPgDrsAAwQSF51sm2hm1XofbU/4jkpGEsLFsZZxU+1DOg==}
+  ws@8.23.1:
+    resolution: {integrity: sha512-1rzWDSN0NOi3tpwgHsQExjWRoKUGtjCkJ2gZRaaRtzhYLboMytOI9pj9PU7yCgY37auqdd4OyLofZDbkeuZmPA==}
@@ -2027 +2027 @@ snapshots:
-      minimatch: 11.0.5
+      minimatch: 11.0.9
@@ -2252 +2252 @@ snapshots:
-  minimatch@11.0.5:
+  minimatch@11.0.9:
@@ -2303 +2303 @@ snapshots:
-      ws: 8.22.0
+      ws: 8.23.1
@@ -2438 +2438 @@ snapshots:
-  ws@8.22.0: {}
+  ws@8.23.1: {}
commit 937a244553e62e8326f9a157a7984b8b39b75c09

diff --git a/tools/docs/pnpm-lock.yaml b/tools/docs/pnpm-lock.yaml
index 4aa7c9d8..1483947d 100644
--- a/tools/docs/pnpm-lock.yaml
+++ b/tools/docs/pnpm-lock.yaml
@@ -817,2 +817,2 @@ packages:
-  dompurify@3.4.17:
-    resolution: {integrity: sha512-B/pSlYVHQ58kqISD/yDjuJ1yfzI34m1gF4lAod2bwSRhiN4K5Cl3H8Af7hqB2PmTL911tdEudnnXn5FnhRoz0w==}
+  dompurify@3.5.0:
+    resolution: {integrity: sha512-LYC0ZkE8P1V42JsRYTwMdme/2ET8SpOc5AA2eOFjP/IadvRd2fwiT4TVz5vkfy0XUx12aS2UaRkTnfVPNOv9vw==}
@@ -1628 +1628 @@ snapshots:
-      dompurify: 3.4.17
+      dompurify: 3.5.0
@@ -1925 +1925 @@ snapshots:
-  dompurify@3.4.17:
+  dompurify@3.5.0:
@@ -2069 +2069 @@ snapshots:
-      dompurify: 3.4.17
+      dompurify: 3.5.0
commit be71bbfc8ddecef28fc3aeec068295ea7d803d0b

diff --git a/frontend/pnpm-lock.yaml b/frontend/pnpm-lock.yaml
index e3c7f838..1c5b9c8c 100644
--- a/frontend/pnpm-lock.yaml
+++ b/frontend/pnpm-lock.yaml
@@ -1031,2 +1031,2 @@ packages:
-  cross-spawn@7.1.0:
-    resolution: {integrity: sha512-/PHUIV1x/hZLpJN8KmyV2aYkT8pll4RjQ59TmhwkL/9B4HdOtlBQ2pos6iB2cfVRzpGHk3HXlRa8sdVYrPjIYw==}
+  cross-spawn@7.1.2:
+    resolution: {integrity: sha512-8BPK2r+sKWC8sDinRwLwrFMq2lXTBBwzYYEB9LiCznfMurOi4FOvQflq3XOLGG+HPdMSVpe+k/s96+AtDEOgPg==}
@@ -3044 +3044 @@ snapshots:
-  cross-spawn@7.1.0:
+  cross-spawn@7.1.2:
@@ -3284 +3284 @@ snapshots:
-      cross-spawn: 7.1.0
+      cross-spawn: 7.1.2
commit 8cc8bc036e3c9484e11aceedece09ed99da6dd96

diff --git a/frontend/pnpm-lock.yaml b/frontend/pnpm-lock.yaml
index 1c5b9c8c..62c6793a 100644
--- a/frontend/pnpm-lock.yaml
+++ b/frontend/pnpm-lock.yaml
@@ -166 +166 @@ overrides:
-  minimatch@10: 11.0.9
+  minimatch@10: 11.0.10
@@ -1749,2 +1749,2 @@ packages:
-  minimatch@11.0.9:
-    resolution: {integrity: sha512-KCFkfyjqerNlSstjlhIGNXIKZGA/6O4V4RlhZ+Dsr621SPPw0mzlypE9D9ZOoPiVefHID+j7/XuMMlqfD/F60Q==}
+  minimatch@11.0.10:
+    resolution: {integrity: sha512-L3/cjhQ5E6lft0VCp/2mO3Ic74RnutKy3rz7iGwp/6w1hKcO262g2rbfacFyw6eBig5OdI0nu5PpuA0/WQs9Tw==}
@@ -2842 +2842 @@ snapshots:
-      minimatch: 11.0.9
+      minimatch: 11.0.10
@@ -3807 +3807 @@ snapshots:
-  minimatch@11.0.9:
+  minimatch@11.0.10:
diff --git a/tools/docs/pnpm-lock.yaml b/tools/docs/pnpm-lock.yaml
index 1483947d..dc64b580 100644
--- a/tools/docs/pnpm-lock.yaml
+++ b/tools/docs/pnpm-lock.yaml
@@ -168 +168 @@ overrides:
-  minimatch@10: 11.0.9
+  minimatch@10: 11.0.10
@@ -1055,2 +1055,2 @@ packages:
-  minimatch@11.0.9:
-    resolution: {integrity: sha512-KCFkfyjqerNlSstjlhIGNXIKZGA/6O4V4RlhZ+Dsr621SPPw0mzlypE9D9ZOoPiVefHID+j7/XuMMlqfD/F60Q==}
+  minimatch@11.0.10:
+    resolution: {integrity: sha512-L3/cjhQ5E6lft0VCp/2mO3Ic74RnutKy3rz7iGwp/6w1hKcO262g2rbfacFyw6eBig5OdI0nu5PpuA0/WQs9Tw==}
@@ -2027 +2027 @@ snapshots:
-      minimatch: 11.0.9
+      minimatch: 11.0.10
@@ -2252 +2252 @@ snapshots:
-  minimatch@11.0.9:
+  minimatch@11.0.10:
commit 146b6ad596696e388334ab01c9d3fe1470ec35bb

diff --git a/backend/go.mod b/backend/go.mod
index 093b0d4b..685584eb 100644
--- a/backend/go.mod
+++ b/backend/go.mod
@@ -5 +5 @@ go 1.27
-toolchain go1.27.4
+toolchain go1.27.5
diff --git a/tools/go.mod b/tools/go.mod
index 5a72faeb..ea7f3d52 100644
--- a/tools/go.mod
+++ b/tools/go.mod
@@ -5 +5 @@ go 1.27.0
-toolchain go1.27.4
+toolchain go1.27.5
@@ -414 +414 @@ require (
-    golang.org/x/crypto v0.58.0 // indirect
+    golang.org/x/crypto v0.60.0 // indirect
@@ -417,2 +417,2 @@ require (
-    golang.org/x/mod v0.41.0 // indirect
-    golang.org/x/net v0.62.0 // indirect
+    golang.org/x/mod v0.42.0 // indirect
+    golang.org/x/net v0.64.0 // indirect
@@ -420,5 +420,5 @@ require (
-    golang.org/x/sync v0.24.0 // indirect
-    golang.org/x/sys v0.49.0 // indirect
-    golang.org/x/telemetry v0.0.0-20260924152758-ed294f943157 // indirect
-    golang.org/x/term v0.47.0 // indirect
-    golang.org/x/text v0.43.0 // indirect
+    golang.org/x/sync v0.25.0 // indirect
+    golang.org/x/sys v0.50.0 // indirect
+    golang.org/x/telemetry v0.0.0-20261009151841-97e8ea77aa2a // indirect
+    golang.org/x/term v0.48.0 // indirect
+    golang.org/x/text v0.44.0 // indirect
@@ -426 +426 @@ require (
-    golang.org/x/tools v0.51.0 // indirect
+    golang.org/x/tools v0.52.0 // indirect
diff --git a/tools/go.sum b/tools/go.sum
index bd09b5e9..694e0c5b 100644
--- a/tools/go.sum
+++ b/tools/go.sum
@@ -1096,2 +1096,2 @@ golang.org/x/crypto v0.33.0/go.mod h1:bVdXmD7IV/4GdElGPozy6U7lWdRXA4qyRVGJV57uQ5
-golang.org/x/crypto v0.58.0 h1:COkYLr4k7nDI4r6QtMML2AfzeIswWHAJthLS6K/M/54=
-golang.org/x/crypto v0.58.0/go.mod h1:Xh+kl5A+M0gMiWDytH2Hhr5Z7WbNCpv/eB/EFgfSk+w=
+golang.org/x/crypto v0.60.0 h1:ZZMKc4TJTB73XU6H3cfAlI5bOWTnn47DUwAop52Vv/I=
+golang.org/x/crypto v0.60.0/go.mod h1:NhOHI5RBk/SM9yMD4GtHS6kNo+dnvAWYDXffMinM6+U=
@@ -1137,2 +1137,2 @@ golang.org/x/mod v0.17.0/go.mod h1:hTbmBsO62+eylJbnUtE2MGJUyE7QWk4xUqPFrRgJ+7c=
-golang.org/x/mod v0.41.0 h1:qJmnOUb4YB+FsEuM3HcWucdZASCPGhsX6uljO6pog0c=
-golang.org/x/mod v0.41.0/go.mod h1:Ek9pY8RKWXwsWvd3rQiHYtMqkjSUV+s1Rj7j4H5Ur6o=
+golang.org/x/mod v0.42.0 h1:ICeL3t2L30ljSPHHxDnR4fqVcBt/zR2zJAb9juavmQg=
+golang.org/x/mod v0.42.0/go.mod h1:u5fzIrRInkL8MaO1cbRkUHT64v303YIT5KEqpNr7jRs=
@@ -1167,2 +1167,2 @@ golang.org/x/net v0.25.0/go.mod h1:JkAGAh7GEvH74S6FOH42FLoXpXbE/aqXSrIQjXgsiwM=
-golang.org/x/net v0.62.0 h1:18ELalfM5+XNRwzM2nYqXsZQ9ByS1uhj2O/U7+5jqRY=
-golang.org/x/net v0.62.0/go.mod h1:WgDCOTH8iwtB66T4/GfI94AHo/hhdb7Hah9NDseQfiI=
+golang.org/x/net v0.64.0 h1:53ifrhEzp+ONK30skBCpjs0ucZyn/eIpWUhqQQjrFNM=
+golang.org/x/net v0.64.0/go.mod h1:gOcQcV4PHo2QhD63hJ2d6hB5KrznRWNqYXmFsfIVSWc=
@@ -1191,2 +1191,2 @@ golang.org/x/sync v0.11.0/go.mod h1:Czt+wKu1gCyEFDUtn0jG5QVvpJ6rzVqr5aXyt9drQfk=
-golang.org/x/sync v0.24.0 h1:iqiDrGoDgyuvAKrhLQthUEzU/R378N78gXbBjxed7oA=
-golang.org/x/sync v0.24.0/go.mod h1:sUUOizhqBxiL6pEWpqNLUiaJn1ShEbZ6BBqskPbjZm0=
+golang.org/x/sync v0.25.0 h1:dJnifr0nMV8/SBnBvdo4eSGGnrc3O4FFx6IqvtLcmRs=
+golang.org/x/sync v0.25.0/go.mod h1:sUUOizhqBxiL6pEWpqNLUiaJn1ShEbZ6BBqskPbjZm0=
@@ -1231,2 +1231,2 @@ golang.org/x/sys v0.30.0/go.mod h1:/VUhepiaJMQUp4+oa/7Zr1D23ma6VTLIYjOOTFZPUcA=
-golang.org/x/sys v0.49.0 h1:XbzkgYJHdqh/8m2Uu0W/dQv8nktxx4BFHp1M0gROTXA=
-golang.org/x/sys v0.49.0/go.mod h1:hNLxWAXmnKAxqDtdwIYC4bM9oQPEecfsnNMuSxOs3og=
+golang.org/x/sys v0.50.0 h1:dkKZEFTEKaLr1sjhs0WiKqoi8Jj5nHbS3Njmx1UoMJs=
+golang.org/x/sys v0.50.0/go.mod h1:hNLxWAXmnKAxqDtdwIYC4bM9oQPEecfsnNMuSxOs3og=
@@ -1234,2 +1234,2 @@ golang.org/x/telemetry v0.0.0-20240228155512-f48c80bd79b2/go.mod h1:TeRTkGYfJXct
-golang.org/x/telemetry v0.0.0-20260924152758-ed294f943157 h1:DftxASHKl6JolFPqoN+2WrFO53JvkHwRXvFqf8gsivA=
-golang.org/x/telemetry v0.0.0-20260924152758-ed294f943157/go.mod h1:i+ivNqjDnTF3WTElsdk5g9V5DTSBYgdNo7xTU9SDwYA=
+golang.org/x/telemetry v0.0.0-20261009151841-97e8ea77aa2a h1:wnveMBKHwx8/nIb8WYT5P9vtefdXOvIWxzycCkc5n6Q=
+golang.org/x/telemetry v0.0.0-20261009151841-97e8ea77aa2a/go.mod h1:i+ivNqjDnTF3WTElsdk5g9V5DTSBYgdNo7xTU9SDwYA=
@@ -1244,2 +1244,2 @@ golang.org/x/term v0.29.0/go.mod h1:6bl4lRlvVuDgSf3179VpIxBF0o10JUpXWOnI7nErv7s=
-golang.org/x/term v0.47.0 h1:cpyOwQkr2Nzxe2p6KnrTG7Ei2wtzjsuSjhpXXepZ/BM=
-golang.org/x/term v0.47.0/go.mod h1:efAfAuG6RKABvg1ArGebRkvX6LXul14SM67o2e4mUCY=
+golang.org/x/term v0.48.0 h1:G6UU1eiSB8nl3DzeUGt7Mg+2SctI8tPS6Z5/mBt6cOk=
+golang.org/x/term v0.48.0/go.mod h1:BRDLHCZr2SUjIeBHHpRyQeC9xzSAVbzY2rvKgafnHf4=
@@ -1259,2 +1259,2 @@ golang.org/x/text v0.22.0/go.mod h1:YRoo4H8PVmsu+E3Ou7cqLVH8oXWIHVoX0jqUWALQhfY=
-golang.org/x/text v0.43.0 h1:1QivrlhwAsnMOcqgOdl9my7s9OyZl8O5/UGUTJVXoWc=
-golang.org/x/text v0.43.0/go.mod h1:hbSIYA/amXcRXTFSZqh8tWHEoqRvvbKPJ2uz/KU+a+s=
+golang.org/x/text v0.44.0 h1:YItdp/mQNGnsmrgpcdA5yQ3bnRxCfo/Tj/iByGW9GGo=
+golang.org/x/text v0.44.0/go.mod h1:S4FR1waQ9LbjQTls97SyRjDaUUVkaM+cXwwuG/G+MwY=
@@ -1300,2 +1300,2 @@ golang.org/x/tools v0.21.1-0.20240508182429-e35e4ccd0d2d/go.mod h1:aiJjzUbINMkxb
-golang.org/x/tools v0.51.0 h1:k4Xc/1Om9jwkBJBo4NVLMSARBoWtK10mx+W5BnXCeAI=
-golang.org/x/tools v0.51.0/go.mod h1:9eEncMayCV6zRMGhR5eZEC2iBx98qWcF1HZ9Z7wJOoA=
+golang.org/x/tools v0.52.0 h1:ryxg4U63oaUYk7uOLTF37n43f4qgtGvqV4Ioit1BaEs=
+golang.org/x/tools v0.52.0/go.mod h1:ItcP5UNaVGG+Yc4eIYmaFLNJ4soEopkx5Y2d4lcEurs=
commit bdb2c9a4077c4b03281c0c592ba82e560defd35f

diff --git a/frontend/pnpm-lock.yaml b/frontend/pnpm-lock.yaml
index 62c6793a..4f126ab5 100644
--- a/frontend/pnpm-lock.yaml
+++ b/frontend/pnpm-lock.yaml
@@ -1976,2 +1976,2 @@ packages:
-  semver@6.3.1:
-    resolution: {integrity: sha512-BR7VvDCVHO+q2xBEWskxS6DJE1qRnb7DxzUrogb71CWoSficBxYsiAGd+Kl0mmq/MprG9yArRkyrQxTO6XjMzA==}
+  semver@6.3.2:
+    resolution: {integrity: sha512-GYrCADwpu6yV5OAvchkQ27Z5wwMxWAEMg5NNWjyHh/5DboFFqbdbvYNIvZouQpxXyeMPoTOh0vdPYKlf0ZswdQ==}
@@ -1980,2 +1980,2 @@ packages:
-  semver@7.8.5:
-    resolution: {integrity: sha512-Y7/KDsb8LjooZpwaqGyulO6DQlksgCncchHGk+sZIY4SBvUocMBEFH5Ur1fI4dV+Jvl0w6cjvucaIi40puRioA==}
+  semver@7.8.6:
+    resolution: {integrity: sha512-9lpSSU4Mly3mrtruwLs1eLK6+gzbzqeBFwRNjIjE+9LuDpWdYctrQlQ3ej1Ilgi7gknpsTRnPoLP8DpCHqHIJw==}
@@ -2365 +2365 @@ snapshots:
-      semver: 6.3.1
+      semver: 6.3.2
@@ -2383 +2383 @@ snapshots:
-      semver: 6.3.1
+      semver: 6.3.2
@@ -2843 +2843 @@ snapshots:
-      semver: 7.8.5
+      semver: 7.8.6
@@ -4047 +4047 @@ snapshots:
-  semver@6.3.1: {}
+  semver@6.3.2: {}
@@ -4049 +4049 @@ snapshots:
-  semver@7.8.5: {}
+  semver@7.8.6: {}
commit d8b1798f69e0fae25ded503283bf2e18a1389081

diff --git a/frontend/pnpm-lock.yaml b/frontend/pnpm-lock.yaml
index 4f126ab5..91586032 100644
--- a/frontend/pnpm-lock.yaml
+++ b/frontend/pnpm-lock.yaml
@@ -220 +220 @@ importers:
-        version: 4.3.3(vite@8.3.3(@types/node@26.6.4)(jiti@2.7.0))
+        version: 4.3.3(vite@8.3.7(@types/node@26.6.4)(jiti@2.7.0))
@@ -238 +238 @@ importers:
-        version: 6.1.2(vite@8.3.3(@types/node@26.6.4)(jiti@2.7.0))
+        version: 6.1.2(vite@8.3.7(@types/node@26.6.4)(jiti@2.7.0))
@@ -273,2 +273,2 @@ importers:
-        specifier: 8.3.3
-        version: 8.3.3(@types/node@26.6.4)(jiti@2.7.0)
+        specifier: 8.3.7
+        version: 8.3.7(@types/node@26.6.4)(jiti@2.7.0)
@@ -277 +277 @@ importers:
-        version: 5.0.3(@types/node@26.6.4)(jsdom@30.1.2)(vite@8.3.3(@types/node@26.6.4)(jiti@2.7.0))
+        version: 5.0.3(@types/node@26.6.4)(jsdom@30.1.2)(vite@8.3.7(@types/node@26.6.4)(jiti@2.7.0))
@@ -510,2 +510,2 @@ packages:
-  '@oxc-project/types@0.152.0':
-    resolution: {integrity: sha512-oM/5rLBm2tPkg0iBgkH/FOeR3PCDpY19GTgAZjMFM8h9WI9VW7cLgzp6nwtarYKmovavIQZ+Fe/RKX/8C8O/Rw==}
+  '@oxc-project/types@0.156.0':
+    resolution: {integrity: sha512-1Duyg48TdJNdyhEB8Xn1L36bT9Pv6GUtlKjHxOys8xkaF/rQq3XJE+bAurSK/AgIz5mGFsb77cn9Pb20+WCScw==}
@@ -531,2 +531,2 @@ packages:
-  '@rolldown/binding-android-arm-eabi@1.2.12':
-    resolution: {integrity: sha512-dB/a1214qKfHMXCpgqR4OZT+jS4kTyEXbQGJPqzobt5EwH5rX080pxE37alt3RzvR1bf1Yz/yGqRfrYAxuPw0A==}
+  '@rolldown/binding-android-arm-eabi@1.2.18':
+    resolution: {integrity: sha512-ubTG+4KlidvioxjOFdsdEa2F6JVGZb8m2ByJUqQ7fYzUeT1cEn194POcsQ10PKH4p//q0YQn4SB3YpSuzcA1Yg==}
@@ -537,2 +537,2 @@ packages:
-  '@rolldown/binding-android-arm64@1.2.12':
-    resolution: {integrity: sha512-7KHFgQ5VJxIHcLlrwrc3Xbds7oTNQT7Pgi9gQCJKrd2VGab/UksIOYp6VD8MzCstGxOKMgNamPwUCfxPdP1OHg==}
+  '@rolldown/binding-android-arm64@1.2.18':
+    resolution: {integrity: sha512-2Xa1t/JeFGTZn5TbzgPppcCftF8sCVnTNvrIvoSdcZhoFzAuVy1L3xxQUQ4sfWDtwVzg1u6Yi1R3SlJugRNV2Q==}
@@ -543,2 +543,2 @@ packages:
-  '@rolldown/binding-darwin-arm64@1.2.12':
-    resolution: {integrity: sha512-3YIhqHD96nA5SaYNRBR16HnGv4oavZvXfD/ayHM+oYZ0WD/8lBAtf6zQua4kEyAvpqrluKXl0lnOBoiNby7x9w==}
+  '@rolldown/binding-darwin-arm64@1.2.18':
+    resolution: {integrity: sha512-iUzw9HshVvrWci9gVXjxWS7/M/IcLvNo67vu2c/w9zKBz4hIvPRixdUpIW/iCfhldLaq9ER2hecsI9UY5z0/yA==}
@@ -549,2 +549,2 @@ packages:
-  '@rolldown/binding-darwin-x64@1.2.12':
-    resolution: {integrity: sha512-UuuJ35MFw4gmFOrE9pEqIV+K3syIKveph+Qc1/ljHZVdoDW4pz/JHR/eMVom+TZGl/5OOvGJOWaOCVt3ZfqhxA==}
+  '@rolldown/binding-darwin-x64@1.2.18':
+    resolution: {integrity: sha512-XuDHFzbFEtZl0QGJi92+fmG67tfnp1iZ9VOeDkwasGyTq2VG3/5PnJnvAr+MTzFh/rNScJ3VhN+XpZyyGsN7Jw==}
@@ -555,2 +555,2 @@ packages:
-  '@rolldown/binding-freebsd-x64@1.2.12':
-    resolution: {integrity: sha512-uMvssit0a4W+/7D8CbHUvG719mH3R2jwXAlh/XcPvuHTE0g++LymF88DCGNX0HM2rBOn0xrzgXktIB6fLSJBTQ==}
+  '@rolldown/binding-freebsd-x64@1.2.18':
+    resolution: {integrity: sha512-MM8opLfsLK15oEXDz6iBc0t3ahu+ew9jsAmha+ovZ33hSwYgqo7YmpRITqFTfW7xA71BLEQ3jJdTsaCmhB1c9w==}
@@ -561,2 +561,2 @@ packages:
-  '@rolldown/binding-linux-arm-gnueabihf@1.2.12':
-    resolution: {integrity: sha512-XcFu0R0xWnwzSf4IQgFH1rJIckPN1pLy2R+4r9IDB7Yfu/ys9cVqfa4pBrMHj7a3gl8mIR4nRNPg0e5IvEVs6g==}
+  '@rolldown/binding-linux-arm-gnueabihf@1.2.18':
+    resolution: {integrity: sha512-J6EoCWiy5RnFQzHrKyHXXevZ9lukQfGpnchX/zG/k/WC2nc9O9XyS1JgA8kI9VxMFggMbCPjpv7LcikriXfehw==}
@@ -567,2 +567,2 @@ packages:
-  '@rolldown/binding-linux-arm64-gnu@1.2.12':
-    resolution: {integrity: sha512-260UrKgn8tz39ak+SMDOirKzr7V04M9dWPw5llW00SwBivCZoWcRBKV1d8cXnRkUmSZA3BdiUmBHWk7734Ulpw==}
+  '@rolldown/binding-linux-arm64-gnu@1.2.18':
+    resolution: {integrity: sha512-HIkFuLF7CdDeki+1aCZLLbLq0hk/PHntb+z4/YCTo47JbksTD6jJEELIz92tYROmDmvMrNqUMqBi71BkJLDR+A==}
@@ -574,2 +574,2 @@ packages:
-  '@rolldown/binding-linux-arm64-musl@1.2.12':
-    resolution: {integrity: sha512-5YK1I9SqDkbPgc1IA8BgDl34suqUS2q0KWnBrirm0E51YjOs6eo6dV6jbQfNE/argHRSvd0QUGgtpIoYx+WWpw==}
+  '@rolldown/binding-linux-arm64-musl@1.2.18':
+    resolution: {integrity: sha512-4oqWItLLYt7IceOnElCct8T2ek5p7PmD7LN04TRJRXGo5f3HtKTgGH6PhYRFK4C2ICkq/LMUU0BVPvvlAKhm8g==}
@@ -581,2 +581,2 @@ packages:
-  '@rolldown/binding-linux-ppc64-gnu@1.2.12':
-    resolution: {integrity: sha512-Rkcrmp7eFRg74yL5fXEU91JEWbdEPLevWwGtXpmhbjlD1StScbWTmO94Bhly+Mo+ketKYkdmM1vNUKeWSlx8cQ==}
+  '@rolldown/binding-linux-ppc64-gnu@1.2.18':
+    resolution: {integrity: sha512-+AkRly5SrCEgnPhGRfub7pucASYEC2fTsxZg7VCcnozpA2+Wn/gCYy1t7LuJS67/xyJu/7noYBJncDUkbwgw2A==}
@@ -588,2 +588,2 @@ packages:
-  '@rolldown/binding-linux-s390x-gnu@1.2.12':
-    resolution: {integrity: sha512-qvK4DuAsQc2BSjlx+Xr+IzOIvvxbGZqxFwdWfG6F518Erj0GGISyQbJ6pIappnOxlNPzNHvo/L0BwB30GZ+zVw==}
+  '@rolldown/binding-linux-s390x-gnu@1.2.18':
+    resolution: {integrity: sha512-Ttg1r9vVykMnQrE/GwYO9icKtXiuiMfRe/w74xJkeoVuvhRG+WtT6LEMOf58Yl63yd77lhHzO8Y55R8CC3XALA==}
@@ -595,2 +595,2 @@ packages:
-  '@rolldown/binding-linux-x64-gnu@1.2.12':
-    resolution: {integrity: sha512-Q9uLBO53Xd4QIq1WOycVQyPP1O4HhraEV2qqb3uTrnVw6QZih9duY4vNXOivL1xoUS1/z+W8eF4NMfl2a8Sdjw==}
+  '@rolldown/binding-linux-x64-gnu@1.2.18':
+    resolution: {integrity: sha512-xX1Tt4o5jUMma0vJsXp5eRZA9nOuyigb2dKJMMzZRmzMxLYGE9PaKKSqHPzPvSQgM8ZOEacSTQwDQcwWfh0xmQ==}
@@ -602,2 +602,2 @@ packages:
-  '@rolldown/binding-linux-x64-musl@1.2.12':
-    resolution: {integrity: sha512-3IBxWFMjbOZskDPKv8Lf9BCnahlKuHthWkYnyIxOH/QcJrFcS4EmcenthApkwr/5+nEqZlLzeYbxeMaX7A5u4g==}
+  '@rolldown/binding-linux-x64-musl@1.2.18':
+    resolution: {integrity: sha512-4VVlGI5K2kociZlW3lSN8VjG3TW5yQIlAcfCdBXMgGjJxZll15Fa4ocRHXHvIVVnwlibCw/NQajJrNDiqqpiiw==}
@@ -609,2 +609,2 @@ packages:
-  '@rolldown/binding-openharmony-arm64@1.2.12':
-    resolution: {integrity: sha512-xtX61xg4LKPkPWilZU1ynKClz5Gj4bf74LML4r3eVLWumKnGjoEr1OSHQhMdbBDoYTi+yjrujvpZe2pUnqCrrA==}
+  '@rolldown/binding-openharmony-arm64@1.2.18':
+    resolution: {integrity: sha512-PApTsgH1jLYuyy3tSCz9De82Gq5qXwi7vImVZhEzTgX1C4150Cp5M2ZfL3pLvbCvbEHL0oJeC6pd6podtv8Y5w==}
@@ -615,2 +615,2 @@ packages:
-  '@rolldown/binding-win32-arm64-msvc@1.2.12':
-    resolution: {integrity: sha512-At7fPB6PCaIjzgIhEZFxuT+BBFqiQibJDT4d3PhiR3f4E7bbMZF4aKblbFfEM3sETRDd1YiQx/+U/g/B/ou5Ew==}
+  '@rolldown/binding-win32-arm64-msvc@1.2.18':
+    resolution: {integrity: sha512-J2XjWjx/SP+4x0H4r6dz3Vzb5WVkg7re40Do9K7HJ3sK2/xcmZrWwakXlSwaMvOkvruLJCD4CL/3wqsIR/thgg==}
@@ -621,2 +621,2 @@ packages:
-  '@rolldown/binding-win32-x64-msvc@1.2.12':
-    resolution: {integrity: sha512-WIw2haVKwjuYdXkHaoC0mF8Le71TuCBxjrdKqLbJGctbBABj+ClfmNvtbOnzpq3RokNo5+V1qhtSzJyXorsklQ==}
+  '@rolldown/binding-win32-x64-msvc@1.2.18':
+    resolution: {integrity: sha512-XwRJxRQvkuEtS0hIIt29QrqPJ+JzMJSNYHJw4ae/mc6uEarfRG1ceyg4HmmWiBdL/YCb6g7N5BLbSvmRJRYZHw==}
@@ -1871,2 +1871,2 @@ packages:
-  postcss@8.5.29:
-    resolution: {integrity: sha512-49cGhUbXj8Qenv0iTMxA1cFBzxXoctpC9Ujd77t1WcbJIr6nF/eI7g/8MgxrYldFRuAXvja7xQRwavoW7kgrxQ==}
+  postcss@8.5.32:
+    resolution: {integrity: sha512-LJlKCCAUFKOuZxipUdYw1NzIITEsPcgyOG9LkvRJvuKj/bRzbuRY0ARXvL0pWGpsZvn8jku+LMep2eU0seHp8g==}
@@ -1952,2 +1952,2 @@ packages:
-  rolldown@1.2.12:
-    resolution: {integrity: sha512-8wafseiaG80xmXSfqidUNqZcylTlhmPZZt+za2m+js2sFZ8dTNlhIOV2WcbIPx2hgwPBJpEUGFAMZ9bgBBLTSQ==}
+  rolldown@1.2.18:
+    resolution: {integrity: sha512-C1uuT3UR60SShuCaPQFAAZyefJCWZlAKB02BV3BuPE2Rs4fevRQltEKoFO2tV5W9/eJhU5RieV6vJj3euulfNQ==}
@@ -2164,2 +2164,2 @@ packages:
-  vite@8.3.3:
-    resolution: {integrity: sha512-cTAldKPImjg6c+gk48U19POPn3GCBzZwpdsN8ZMEEcbpes+6/wvfqUd0C2y3qYY4wsj8PwgFwrZ/1jBPVttMSg==}
+  vite@8.3.7:
+    resolution: {integrity: sha512-oxh0dMxrayBr33ScJvvBJ2HBQ2jc1TBrXKR2NyL/MJ9WPuX19mN2DXWUmywKdyw5RFVQBo8hmtb2FMC0LHrnng==}
@@ -2170 +2170 @@ packages:
-      '@vitejs/devtools': ^0.7.1
+      '@vitejs/devtools': ^0.7.1 || ^0.8.0
@@ -2576 +2576 @@ snapshots:
-  '@oxc-project/types@0.152.0': {}
+  '@oxc-project/types@0.156.0': {}
@@ -2607 +2607 @@ snapshots:
-  '@rolldown/binding-android-arm-eabi@1.2.12':
+  '@rolldown/binding-android-arm-eabi@1.2.18':
@@ -2610 +2610 @@ snapshots:
-  '@rolldown/binding-android-arm64@1.2.12':
+  '@rolldown/binding-android-arm64@1.2.18':
@@ -2613 +2613 @@ snapshots:
-  '@rolldown/binding-darwin-arm64@1.2.12':
+  '@rolldown/binding-darwin-arm64@1.2.18':
@@ -2616 +2616 @@ snapshots:
-  '@rolldown/binding-darwin-x64@1.2.12':
+  '@rolldown/binding-darwin-x64@1.2.18':
@@ -2619 +2619 @@ snapshots:
-  '@rolldown/binding-freebsd-x64@1.2.12':
+  '@rolldown/binding-freebsd-x64@1.2.18':
@@ -2622 +2622 @@ snapshots:
-  '@rolldown/binding-linux-arm-gnueabihf@1.2.12':
+  '@rolldown/binding-linux-arm-gnueabihf@1.2.18':
@@ -2625 +2625 @@ snapshots:
-  '@rolldown/binding-linux-arm64-gnu@1.2.12':
+  '@rolldown/binding-linux-arm64-gnu@1.2.18':
@@ -2628 +2628 @@ snapshots:
-  '@rolldown/binding-linux-arm64-musl@1.2.12':
+  '@rolldown/binding-linux-arm64-musl@1.2.18':
@@ -2631 +2631 @@ snapshots:
-  '@rolldown/binding-linux-ppc64-gnu@1.2.12':
+  '@rolldown/binding-linux-ppc64-gnu@1.2.18':
@@ -2634 +2634 @@ snapshots:
-  '@rolldown/binding-linux-s390x-gnu@1.2.12':
+  '@rolldown/binding-linux-s390x-gnu@1.2.18':
@@ -2637 +2637 @@ snapshots:
-  '@rolldown/binding-linux-x64-gnu@1.2.12':
+  '@rolldown/binding-linux-x64-gnu@1.2.18':
@@ -2640 +2640 @@ snapshots:
-  '@rolldown/binding-linux-x64-musl@1.2.12':
+  '@rolldown/binding-linux-x64-musl@1.2.18':
@@ -2643 +2643 @@ snapshots:
-  '@rolldown/binding-openharmony-arm64@1.2.12':
+  '@rolldown/binding-openharmony-arm64@1.2.18':
@@ -2646 +2646 @@ snapshots:
-  '@rolldown/binding-win32-arm64-msvc@1.2.12':
+  '@rolldown/binding-win32-arm64-msvc@1.2.18':
@@ -2649 +2649 @@ snapshots:
-  '@rolldown/binding-win32-x64-msvc@1.2.12':
+  '@rolldown/binding-win32-x64-msvc@1.2.18':
@@ -2715 +2715 @@ snapshots:
-  '@tailwindcss/vite@4.3.3(vite@8.3.3(@types/node@26.6.4)(jiti@2.7.0))':
+  '@tailwindcss/vite@4.3.3(vite@8.3.7(@types/node@26.6.4)(jiti@2.7.0))':
@@ -2720 +2720 @@ snapshots:
-      vite: 8.3.3(@types/node@26.6.4)(jiti@2.7.0)
+      vite: 8.3.7(@types/node@26.6.4)(jiti@2.7.0)
@@ -2866 +2866 @@ snapshots:
-  '@vitejs/plugin-react@6.1.2(vite@8.3.3(@types/node@26.6.4)(jiti@2.7.0))':
+  '@vitejs/plugin-react@6.1.2(vite@8.3.7(@types/node@26.6.4)(jiti@2.7.0))':
@@ -2869 +2869 @@ snapshots:
-      vite: 8.3.3(@types/node@26.6.4)(jiti@2.7.0)
+      vite: 8.3.7(@types/node@26.6.4)(jiti@2.7.0)
@@ -2871 +2871 @@ snapshots:
-  '@vitest/mocker@5.0.3(vite@8.3.3(@types/node@26.6.4)(jiti@2.7.0))':
+  '@vitest/mocker@5.0.3(vite@8.3.7(@types/node@26.6.4)(jiti@2.7.0))':
@@ -2878 +2878 @@ snapshots:
-      vite: 8.3.3(@types/node@26.6.4)(jiti@2.7.0)
+      vite: 8.3.7(@types/node@26.6.4)(jiti@2.7.0)
@@ -3929 +3929 @@ snapshots:
-  postcss@8.5.29:
+  postcss@8.5.32:
@@ -4001 +4001 @@ snapshots:
-  rolldown@1.2.12:
+  rolldown@1.2.18:
@@ -4003 +4003 @@ snapshots:
-      '@oxc-project/types': 0.152.0
+      '@oxc-project/types': 0.156.0
@@ -4006,15 +4006,15 @@ snapshots:
-      '@rolldown/binding-android-arm-eabi': 1.2.12
-      '@rolldown/binding-android-arm64': 1.2.12
-      '@rolldown/binding-darwin-arm64': 1.2.12
-      '@rolldown/binding-darwin-x64': 1.2.12
-      '@rolldown/binding-freebsd-x64': 1.2.12
-      '@rolldown/binding-linux-arm-gnueabihf': 1.2.12
-      '@rolldown/binding-linux-arm64-gnu': 1.2.12
-      '@rolldown/binding-linux-arm64-musl': 1.2.12
-      '@rolldown/binding-linux-ppc64-gnu': 1.2.12
-      '@rolldown/binding-linux-s390x-gnu': 1.2.12
-      '@rolldown/binding-linux-x64-gnu': 1.2.12
-      '@rolldown/binding-linux-x64-musl': 1.2.12
-      '@rolldown/binding-openharmony-arm64': 1.2.12
-      '@rolldown/binding-win32-arm64-msvc': 1.2.12
-      '@rolldown/binding-win32-x64-msvc': 1.2.12
+      '@rolldown/binding-android-arm-eabi': 1.2.18
+      '@rolldown/binding-android-arm64': 1.2.18
+      '@rolldown/binding-darwin-arm64': 1.2.18
+      '@rolldown/binding-darwin-x64': 1.2.18
+      '@rolldown/binding-freebsd-x64': 1.2.18
+      '@rolldown/binding-linux-arm-gnueabihf': 1.2.18
+      '@rolldown/binding-linux-arm64-gnu': 1.2.18
+      '@rolldown/binding-linux-arm64-musl': 1.2.18
+      '@rolldown/binding-linux-ppc64-gnu': 1.2.18
+      '@rolldown/binding-linux-s390x-gnu': 1.2.18
+      '@rolldown/binding-linux-x64-gnu': 1.2.18
+      '@rolldown/binding-linux-x64-musl': 1.2.18
+      '@rolldown/binding-openharmony-arm64': 1.2.18
+      '@rolldown/binding-win32-arm64-msvc': 1.2.18
+      '@rolldown/binding-win32-x64-msvc': 1.2.18
@@ -4263 +4263 @@ snapshots:
-  vite@8.3.3(@types/node@26.6.4)(jiti@2.7.0):
+  vite@8.3.7(@types/node@26.6.4)(jiti@2.7.0):
@@ -4267,2 +4267,2 @@ snapshots:
-      postcss: 8.5.29
-      rolldown: 1.2.12
+      postcss: 8.5.32
+      rolldown: 1.2.18
@@ -4275 +4275 @@ snapshots:
-  vitest@5.0.3(@types/node@26.6.4)(jsdom@30.1.2)(vite@8.3.3(@types/node@26.6.4)(jiti@2.7.0)):
+  vitest@5.0.3(@types/node@26.6.4)(jsdom@30.1.2)(vite@8.3.7(@types/node@26.6.4)(jiti@2.7.0)):
@@ -4278 +4278 @@ snapshots:
-      '@vitest/mocker': 5.0.3(vite@8.3.3(@types/node@26.6.4)(jiti@2.7.0))
+      '@vitest/mocker': 5.0.3(vite@8.3.7(@types/node@26.6.4)(jiti@2.7.0))
@@ -4289 +4289 @@ snapshots:
-      vite: 8.3.3(@types/node@26.6.4)(jiti@2.7.0)
+      vite: 8.3.7(@types/node@26.6.4)(jiti@2.7.0)

```
