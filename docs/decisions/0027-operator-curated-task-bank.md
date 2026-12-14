# ADR-0027: An operator-curated task bank with own banks for tutors

- Status: accepted, 2026-12-05 (pending owner review)
- Reviewed: decided by the project owner on 2026-12-01 with [proposal 0009](../proposals/0009-task-bank.md) and on 2026-12-04 with the [task bank stage plan](../../knowledge/plans/task-bank.md) and its owner's answers; wording pending owner review, line by line
- Deciders: project owner
- Refines: [ADR-0005](0005-tutor-centric-domain.md): every confirmed tutor reads the operator's shared bank; no tutor reaches another tutor's own bank, and relationship scope is unchanged (pending owner review)
- Amends: [ADR-0024](0024-legal-documents-and-student-data.md): the user agreement gains a task bank section and names the notice channel (pending owner review)
- Related: FR-6.4 to FR-6.7, FR-14.2, FR-16.2, FR-18.2, [ADR-0008](0008-hosting-and-data-residency.md), [ADR-0009](0009-owner-approved-exceptions-and-visibility.md) item 1, [ADR-0022](0022-library-upload-cleanup-adoption.md), [threat model](../threat-model.md) T-50 and T-51, [task bank reference study](../../knowledge/research/task-bank-reference-2026-12-01.md)

## Context

A tutor builds every assignment by hand in the builder. The library offers folders and a title search only, so a tutor who teaches one subject to many students retypes tasks or copies them between templates, and cannot find a task by topic. Exam-preparation services solve this with a bank of tasks filed by subject, exam, section, topic and exam line, from which a teacher checks, collects and assembles tasks into a variant ([reference study](../../knowledge/research/task-bank-reference-2026-12-01.md)).

On 2026-12-01 the owner chose two banks:

- a shared bank that the OVC operator fills and every tutor reads;
- an own bank for each tutor.

Both behave like the compared exam-preparation service, in OVC's own style. Until now the content one tutor read came only from that tutor or from their students. The shared bank is the first content that every tutor reads, and its answer keys are readable by anyone who registers as a tutor. It is also the first content the operator places in the product. Both facts need a record.

## Decision

1. **Two banks.**
   - **The shared bank** holds tasks that the operator imports or writes. A shared task holds 1 to 10 blocks of `instruction` and the ten question types (matching, ordering, gap filling and tables added by the owner on 2026-12-13, wording pending owner review), and no `material` block. It carries its place in the taxonomy and its source collection's name, never a person's name.
   - **The own bank** is a new library item kind, the task. Each task has a title, a place in the same taxonomy, and 1 to 10 blocks of the existing types. It lives in the library's folders and counts against the library's caps.
2. **Readers.**
   - **Shared bank:** any active tutor whose email is confirmed reads every listed shared task. A task is listed when the operator has published it and has not taken it down. Refusals follow the API conventions:
     - `401 unauthenticated` without a token;
     - `404 not_found` for a student, as for an unknown route;
     - `403 email_not_verified` for an unconfirmed tutor.
   - **Own bank:** it is private to its tutor. Every own-bank identifier resolves within the caller's library and answers `404` otherwise.
   - **Relationship scope** is unchanged for every student's data, and students reach no bank route.
3. **Keys.**
   - **Listing and Solution:** the listing carries no keys. «Решение» (Solution) returns one task's keys and explanation on request.
   - **Check:** «Проверить» (Check) scores an answer to an automatically scored block with the existing scoring rules. It answers only "correct" or "incorrect" and stores nothing.
   - **Rate limits and caching:** both count toward per-user rate limits. Every response that carries keys sends `Cache-Control: no-store`.
   - **Residual:** the owner accepted that anyone with a tutor account can find the key of a shared task issued unchanged (T-50).
   - **Students:** they meet bank tasks only as issued work. ADR-0009's visibility and score rules do not change.
4. **Source links on the tutor's side only.**
   - **Keeping the link:** every copy OVC makes of a shared task's block keeps a link to that task, held by block identifier.
   - **Saves:** a save cannot drop the link of a block it keeps, and cannot add a link to a shared task the item does not already link.
   - **Removed blocks:** a removed block's link is kept for 30 days, then a worker job drops it in bounded batches. A block re-added under the same identifier within that window gets its link back.
   - **Issuing:** it drops every link, and no student schema has a field for one.
5. **The Issue page warning.**
   - **What it warns about:** the Issue page warns the tutor about copied automatically scored blocks whose shared key, scored against the block, still earns points.
   - **What the server keeps:** that key and a fingerprint taken at copy time, which it never sends to the client.
6. **The basket and variants.**
   - **The basket:** each tutor has one server-side basket of up to 100 tasks from either bank.
   - **Building:** «Создать вариант» (Create a variant) builds a template:
     - from the basket;
     - from a draw per line or topic, using an injected random source;
     - or as a full variant following an exam structure that the operator maintains.
   - **Limits:** a build beyond the template limits answers `422 validation_failed` and creates nothing.
7. **Taxonomy.** The tree runs subject → exam → section → topic, with a part and a line number per task. The tree and the exam structures are data the operator maintains through `ovc-admin`. Tutors file their own tasks in the tree and cannot change it.
8. **Import, publication and takedown are `ovc-admin` actions only.** Each is audited with the operator's identity and counts, never task text, and every untrusted text the command prints is escaped.
   - **Import:**
     - It reads a local file. OVC fetches nothing from any outside site.
     - It is idempotent and resumable by source key.
     - Imported tasks start unlisted, and publishing is a separate audited step.
     - The import passes no HTML, MathML or SVG, and skips unsupported answer types, counting them.
   - **Pictures:**
     - `ovc-admin` stages imported pictures in PostgreSQL, bounded by the bank's storage setting, and the worker moves them to storage. So `ovc-admin` holds no storage credentials.
     - Pictures carry generated names `image-<n>.<ext>` everywhere.
   - **Ordinary takedown:** it removes the task from the bank and leaves copies.
   - **Legal takedown:**
     - It also removes every block whose source link names the task from own banks, templates and baskets, and leaves a notice in its place.
     - It tombstones the task's source key, and withdraws the affected exports.
     - Only an audited restore lifts a tombstone.
   - **Snapshots:** issued snapshots never change (FR-8.2). If a lawful demand requires erasing a shared task from issued snapshots, the fallback is an audited `ovc-admin` command that erases that task's blocks from named issues. That command is built only after the lawyer's answer, through its own change.
9. **Files.**
   - **Reference kinds:**
     - `bank_task`: for the owning tutor while the task exists;
     - `shared_task`: for every reader while the task is listed, re-checked when served.
     - Both are new referencing items of ADR-0009 item 1, with every bound of that item kept.
   - **Binding:** an item gains a reference to an operator file only through a server-side copy.
   - **Quota and retention:**
     - Operator files count against no tutor's quota.
     - The bank's total storage is bounded by an operator setting.
     - A picture stays in storage while any bank task, copy or snapshot references it.
10. **Notices and the user agreement.**
    - **Notice channel:** rights holders and authorities send notices to the operator's contact, a constant or operator setting as ADR-0024 item 6 requires. The notice itself stays outside OVC's database.
    - **Target times:** the operator acts within one working day of an authority's notice and three working days of any other notice, both `[verify]`.
    - **The user agreement** gains a task bank section, drafted for the lawyer. It states:
      - that shared tasks come from the operator and from the named collections;
      - that shared tasks may be used only within OVC;
      - that a legal takedown replaces removed copies with a notice.
11. **No attribution of persons.** A task shows its source collection, never a person.
12. **Logging.** No diagnostic record carries a search query, an answer sent to Check or task text. Search, Check and Solution log the bank, the outcome, the duration and the refusal kind; operator actions log and audit counts and identifiers only.
13. **Not built now.**
    - **Tutor contributions:** tutors publishing tasks to the shared bank come later. The owner decided on 2026-12-01 that they will use post-moderation with automatic hiding after reports, and a licence valid only within OVC that the author may withdraw. They need their own decision record amending ADR-0005.
    - **Paid features:** the owner's answers of 2026-12-04 record paid premium task sets, and tutors selling their banks with a revenue share, only as later proposals. Nothing in the task bank stage builds for them, and OVC stays a free service (ADR-0024 item 4).

## Alternatives considered

- **A tutor-contributed shared bank.** Deferred: it needs moderation, licences and personal-data controls that the first version avoids.
- **An own bank only, or folders and tags in the library.** Smaller, but the owner chose a shared bank and the compared service's behaviour.
- **Tagged templates as the own bank.** No new entity, but a template is a whole assignment, and copies of shared tasks would mix with assignments.
- **Keys only after issuing, never on the bank page.** This narrows the key-lookup residual, but tutors could not judge a task before choosing it, and the owner chose the reader rule knowing the residual.
- **`ovc-admin` writing pictures to storage itself.** Simpler, but it gives a compromised operator machine storage credentials (T-22).
- **A live connection to an outside bank, or scraping one.** Refused:
  - an outbound service that receives user data is ruled out by ADR-0008;
  - the compared commercial services forbid scraping;
  - the institute states no terms for reuse.

## Consequences

- **Key lookup.** A student who opens a tutor account, or a tutor who passes keys on, can look up the key of a shared task issued unchanged. A shared picture's identifier, generated name and metadata can also mark a task as from the bank. The per-task Solution, the rate limits, the Issue warning and the absence of source links in snapshots raise the cost but do not remove it (T-50).
- **Tutors' templates can change without their action.** A legal takedown changes tutors' templates and own banks, and leaves a notice in place of each removed block. It cannot reach copies retyped or pasted by hand, including a block re-sent under a new identifier without a link (T-51).
- **Untrusted operator content.** Imported content is untrusted. The import passes only block JSON, restricted Markdown and allowlisted pictures (T-13, T-14, T-51).
- **Students named in own-bank tasks.** A tutor's own-bank tasks may name students, the same exposure as templates today. They stay private to the tutor, and a student's purge cannot relabel a name typed into them, as ADR-0024 item 8 says of issue content that may still identify a purged student (T-34).
- **Content waits for the lawyer.** Until the lawyer answers the questions below, the shared bank is empty or holds the operator's own tasks, except for the isolated local demo described below.
- **Local demo only** (owner's decision of 2026-12-14, pending owner review). The isolated local demo with synthetic accounts may also hold FIPI originals and FIPI illustrations for review. The decision records no licence. Keep these materials outside the public repository. Never promote the demo database, backups or object storage to other environments. This exception does not authorise the B7 import in the task bank plan.
  - For each subject, exam, section (written or oral) and numbered line, aim for ten distinct unaltered FIPI tasks and ten independently written OVC tasks following the same model. Count a task only after checking its exact reference, answer key or model solution and scoring criteria. Links alone do not count.
  - Label originals as FIPI and original exercises as OVC. Record the source document, year, task number or bank identifier and location. Credit each illustration separately. Use only verified FIPI illustrations where a picture is required. Exclude tasks with generated or unverified images. Identify separately who supplied the key and explanation. Show keys only under the existing answer visibility rules.
  - Apply the transition to the shared listing through ordinary unpublication. Preserve personal copies and issued work. The demo exception grants no permission to publish these materials elsewhere.
- **Questions for the lawyer, each `[verify]`:**
  - `[verify]` Whether tasks of a state testing institute's open bank may be copied into OVC and shown to its tutors, for example as official documents under article 1259 point 6 of the Civil Code. Whether keys and solutions the operator writes for them are the operator's own work.
  - `[verify]` Whether OVC is an information intermediary under article 1253.1 of the Civil Code for the bank, and what a rights holder's notice requires and within what time.
  - `[verify]` Whether OVC is a hosting provider under 149-FZ for the bank, and what a regulator's notice requires and within what time.
  - `[verify]` Whether a lawful demand can require erasing a shared task from issued snapshots, and how fast. Decision 8 names the fallback.
  - `[verify]` Whether a copy a tutor has substantially edited may become the tutor's own work, so that a legal takedown of its source need not remove it.
  - `[verify]` Whether the user agreement's bank section is valid as worded in a public offer of a free service. The section covers use only within OVC, copies, and takedown notices replacing removed copies.
  - `[verify]` The notice channel named in the user agreement and the privacy policy.
  - `[verify]` The target times of decision 10: one working day for an authority's notice, three working days otherwise.
- **No new processor or data flow abroad.** OVC remains the only operator. There is no new processor and no service outside Russia.

## Where it is applied

- **Requirements:** FR-6.4 to FR-6.7, FR-14.2, FR-16.2 and FR-18.2.
- **Signed addresses and authorization:**
  - the "Credentials in URLs" and "Authorization" bullets of [AGENTS.md](../../AGENTS.md#security);
  - ADR-0009 item 1.
- **Threat model:**
  - T-50 and T-51;
  - the amendments of T-5, T-9, T-13, T-14, T-18, T-20, T-22, T-27, T-30, T-34, T-35, T-41 and T-48.
- **Legal record:** the last section of the [legal documents outline](../../knowledge/analysis/legal-documents-outline-2026-11-23.md).
- **From change B2 of the task bank stage plan:** the specifications of the homework ([task bank](../../knowledge/specs/homework.md#task-bank)), files ([files](../../knowledge/specs/files.md)), data model and purge ([task bank tables](../../knowledge/specs/data-model.md#task-bank)), API ([task bank routes](../../knowledge/specs/api.md#task-bank)), observability ([observability](../../knowledge/specs/observability.md)) and `ovc-admin` ([administration command](../../knowledge/specs/accounts.md#administration-command)), and the design of every bank screen ([pages](../../knowledge/design/web/pages.md)) (pending owner review). B2 also amends ADR-0009 item 14 and the test-double bullet of `AGENTS.md`, so that the search-bound tests may lock the bank's search tables, which B2's data model names (the owner's decision of 2026-12-04).
- **Implementation:** changes B3a to B6 of the stage plan. Change B7 is the operator's import, after the lawyer's opinion.

## Exam resources (owner decision of 2026-12-13, wording pending owner review)

An operator may attach resources to a block alongside its pictures. The prohibition on standalone material blocks remains. The operator may supply up to three resources per block, at most 25 MiB each and 50 MiB of resources per task, within the bank storage limit. The importer checks the extension and content of MP3, M4A, OGG, WAV, PDF, DOCX, XLSX, PPTX, ODT, ODS, ODP and UTF-8 TXT files. Generic archives, executables and remote links are excluded. The worker stores accepted resources before publication.

The server grants references during copy and issue. Every download checks the binding and current reader. The retention, takedown, snapshot and export rules in decisions 8 and 9 also govern resources. Documents download under generated names. Audio can play within the task. A resource is part of the visible prompt and must never contain a private answer key or grading guide. The owner approved delivery on 2026-12-14 (wording pending owner review). The resource route requires a session and a signed reference. Ordinary signed downloads cannot serve these files. The browser fetches audio on request and plays its local bytes. Only the media directive allows blob URLs.
