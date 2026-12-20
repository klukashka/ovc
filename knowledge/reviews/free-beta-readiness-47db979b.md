# Free beta readiness at 47db979b

**Hold public activation.** The owner approved the limited transition in [ADR-0033](../../docs/decisions/0033-free-beta-exceptions.md). This is an operational follow-up on 2026-12-20. Reviewed boundaries and full coverage are different claims.

## Account transition

The read-only transaction returned one user, one active verified tutor and one ordinary profile. The agreement and separate consent both matched the current edition 2026-12-18.2 in backend/internal/domain/email.go. Both timestamps were present and no later than the observation. Both quota settings matched the defaults in backend/internal/core/settings.go and both usage counters were zero. The users table permits tutor and student roles. Operator commands use separate operating-system access.

The counts were zero for relationships, invitations, join requests, groups, lessons, series, messages, programs, templates, folders, issues, submissions, ledger entries, payment marks, finance requests, meetings, exports, external identities, optional mail holds and own bank tasks. There were two deleted material records, zero live materials, zero attachment references and zero attachments. The prior authenticated test used the owner's account. No identity fields, tokens or content were exported for this check.

**Disposition:** retain the existing account as a tutor. No row changes or additional grants. At cutover the owner must verify continuing control, repeat these counts and compare both versions with the release. Normal cleanup may reduce the deleted material count. Stop on any other mismatch. Aggregate counts alone do not authenticate the owner or establish operating-system permissions.

## Evidence by boundary

The earlier review at a3cb921d covered twelve families with separate reviewers and 331 distinct passing targeted tests. Some source reads were partial. Changes through 47db979b comprise a keyboard-navigation test and the optional mail hold. The earlier detailed notes remain local. The table records the limits of the available evidence.

| Boundary | Confirmed evidence | Outstanding or excluded scope |
| --- | --- | --- |
| Browser and API | Current acceptance records, registration version, invitation, ledger and payment-mark tests | Complete route and browser review on the release |
| API and conferencing | Live configuration selects the fake provider | No real meetings or recordings |
| Object storage | Combined recovery and removal below | Oldest retained point and deletion reconciliation |
| Browser and conferencing | Internal registration page disallows framing | No real room validation |
| Email | 31 targeted checks on the mail patch and the full gate. The admin binary is present | Provider feedback, deliverability and operator audit capture |
| Operator | Configured profile matches all five API fields. No values recorded | Contract verification and synthetic operator event |
| Development and test | Test control and API docs disabled in the launcher | Verify final public routing after the switch |
| Dependencies | Prior release-age review and full CI | Keep unverified optional renderers disabled |
| Agent policy | The sole Light-labelled commit in main history, 73a0983f, changes alignment only | Complete comparison of protected text families with specifications |
| Push | Outside the enabled beta scope | No production push approval |
| CI | [Full gate](https://github.com/klukashka/ovc/actions/runs/50604589463) tested candidate 47db979b on base 1bfefc9a. Candidate tree 95d2534d0bb69c3b2ac7d3a60a6b9c983eb57f9a matched at finish. Remote main and deployment matched 47db979b | Recheck any later candidate |
| Local media | Earlier review covered explicit activation and track cleanup | Real device persistence remains unverified |

## Protected text comparison

The [Light exclusions](../../.claude/skills/ovc-verify/SKILL.md#light-scope) cover registration, errors, invitation and legal wording. The visibility rule also covers FIN text such as shared balances, credit disclosure and private notes in frontend/src/features/finance/tutor/texts.en.ts and its Russian counterpart. External sign-in strings in the accountPageTexts files are outside an unambiguous Light change. Route them to Standard even where the key is absent from the enumerated list. The alignment change in TutorList.tsx touched no string. This targeted comparison leaves the remaining families for the whole-tree check.

## Recovery and operations

The separate Mac restored the 09:58:52 UTC checkpoint from the live backup bucket without the source host. The base and five WAL segments yielded schema 70, 88 tables and the expected single account and acceptance. The synthetic PDF matched its material reference, size of 396 bytes and SHA-256 in isolated storage. The test client deleted it through the API, verified loss of access and a fresh point followed at 10:00:17 UTC. Historical copies may contain the file. Manual replay of deletions was exercised only on synthetic data.

A previous 489-segment restore exhausted 900 MiB of temporary space. The successful isolated profile used 3200 MiB of temporary space, a 3900 MiB container limit and more frequent restart points. Size future drills for the actual WAL volume. The current host reported archive mode on, timeout one minute, statement logging off and zero parameter length on error. Backup, file copy, upload cleanup and monitor jobs reported success. The API and worker use no Docker log driver. Journal configuration alone does not prove operator event capture or retention.

## Storage cleanup and disabled push

On 2026-12-20 the upload cleanup timer was active and the service reported success. The service enumerates multipart uploads and parts with pagination and checks initiation and part timestamps against the 24-hour cutoff. The monitor checks timer activity, service result and freshness. A successful run alone cannot prove an abort occurred or an alert reached support. Verify the [beta exception](../../docs/decisions/0033-free-beta-exceptions.md#incomplete-uploads-and-disabled-web-push) after outages and at a provider change.

The internal web server returned HTML with status 200 for `/sw.js`. The deployed web files contained no such worker. On 2026-12-20 two loopback runs of the future HTTPS profile returned 404 with no-store for that path with and without a query. A missing versioned script and the test route returned 404 without immutable caching. Tutor signup and API readiness returned 200 without the asset cache policy. The sampled versioned JS and CSS returned a one-year immutable cache policy on GET and HEAD. Both gzip responses decompressed to the original bytes. HSTS, framing protection, nosniff and no-referrer remained present. The saved profile is inactive. Repeat these checks at cutover.

The live host had no dedicated admin service in the inspected systemd unit list. The command tests cover `admin.command`, but delivery to a restricted operational log remains unverified. Confirm it with an authorised synthetic action before relying on manual suppression.

## Activation checklist

- **Public edge:** the HTTP root redirected to HTTPS. Both public HTTPS paths checked (root and tutor signup) returned the holding page with CSP, nosniff and no-referrer. Both initially lacked HSTS. On 2026-12-20, after the holding profile reload, external requests for the root, English home page, tutor signup placeholder and the closed readiness route (404) each returned exactly one HSTS header with a one-year lifetime and includeSubDomains. The future proxy passed a separate loopback-only check for the signup page and API readiness. It remains disabled. Default and beta TLS server blocks specify TLS 1.2 and 1.3. The internal signup response matched the application CSP, nosniff and no-referrer. Verify the intended public profile under restricted traffic before opening registration. The monitor checks for more than 14 days of certificate validity. Confirm alert delivery, the public address registry check and complete DNS inventory. The renewal timer was active and the certificate expires 2027-03-18.
- **Host access:** the PostgreSQL launcher binds loopback and the container publishes no ports. It uses a bridge network namespace. Check namespace membership and cloud ingress. SSH disables root, password and keyboard-interactive login. The host firewall rate-limits SSH for all sources. On 2026-12-20 the owner accepted the source-address exception in ADR-0033. The effective SSH configuration enables public keys, and both IPv4 and IPv6 host firewall entries limit connections. Recheck before activation. No inbound rule was changed.
- **Mail:** the root, www and beta resolved to the expected host. SPF and a DKIM record were visible. DMARC was at monitoring policy. Verify DKIM on delivered registration and unsubscribe headers, confirm the reporting channel and retention terms with the provider, then stage the enforcement required by the [roadmap](../../docs/roadmap.md#before-the-pilot). DNS presence and SMTP acceptance do not prove inbox delivery.
- **Operator:** check processor terms and disclosures, the operator's notification obligations and the safety contact and escalation procedure. The agreement includes advance notice before a tutor enters student details. AddStudentDialog has no inline reminder. Confirm how tutors receive the notice before entry. Do not infer compliance from a populated profile. Prove operator event capture with a synthetic action and no private log export.
- **Recovery:** demonstrate the oldest required seven-day point, the anchor chain and a record of post-restore deletion reconciliation. A successful recent restore cannot establish the full window.
- **Review:** close the remaining whole-tree and Light comparisons, record disposition of findings and obtain separate activation approval. Operator-only testing, disabled providers and the proposed exceptions do not open registration.
