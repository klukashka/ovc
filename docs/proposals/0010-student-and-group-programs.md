# Proposal 0010: Student and group programs

- Status: draft, wording pending owner review
- Date: 2026-12-15
- Related: [screen study](../../knowledge/research/ui-reference-program-2026-12-14.md), [homework](../../knowledge/specs/homework.md), [file handling](../../knowledge/specs/files.md), [relationship scope](../decisions/0005-tutor-centric-domain.md), [file access](../decisions/0009-owner-approved-exceptions-and-visibility.md), [pilot resources](../decisions/0013-pilot-deployment.md)

## Motivation

A tutor prepares a sequence of lessons before booking calendar slots. Learners need a single place to find the material and homework for a particular lesson in their individual or group program.

## Program and publication

Each program belongs to one tutor and one relationship or group. A lesson has a stable identity, an explicit position and a private draft. Publication releases a revision including its title, body, ordered material references and homework links. Editing the draft leaves the previous publication visible. Students read through their active relationship and the published audience. Their index, counts, adjacent lessons, file reads, homework backlinks and export use the same scope.

Publishing a group lesson fixes the set of recipient relationships. Joining a group does not confer access to earlier publications. Leaving removes access, including after rejoining until the tutor explicitly adds the learner again. Attach an existing homework issue only if tutor, target type, target ID and the entire set of recipients match. Recheck on publication and audience expansion under the same transaction and locking order as membership and issuing. A conflict leaves the previous publication accessible and its audience unchanged. Issuing a new task is a separate explicit action and returns to the lesson. Its existing calendar lesson association and submission history keep their meanings.

## Files

Reference the original library object. A download returns the original bytes. PDF and presentation preview pages are derived in a bounded, isolated background process on OVC infrastructure. The renderer has no network, database or storage credentials. A worker supplies the input and accepts bounded output, enforcing per-job CPU, memory, time, page, pixel and temporary disk limits. Cache derivatives under the immutable source identity and renderer version. A preview failure leaves an authorized original available for download. Include derivative storage and abandoned jobs in cleanup and capacity accounting.

The video player opens inline, pauses on collapse and retains its playback position. A supported MP4 plays without transcoding. Playback and seeking require an authorized partial response. Every file and derivative read must recheck current access to the publication. Existing allowed signed reference kinds and the existing whole-file download route are documented in the file specification. Any new credential in a URL needs a corresponding owner-approved decision under ADR-0009 before implementation.

## Delivery and verification

1. Add addressable group overview and homework tabs. Verify direct links, focus after issuing, pagination and the group membership notice in the existing browser suite.
2. Implement draft storage, published revisions, recipient snapshots and an ordered lesson list. Cover rollback and concurrent editing, explicit publication and rejection of stale writes in database and API tests.
3. Add exact recipient checks, backlinks and return from issuing. Cover removed and rejoined members, two tutors teaching the same student, issue withdrawal, membership changes during publication and an issue with an extra or missing recipient.
4. Connect authorized originals and preview pages to the existing storage lifecycle, deletion and export. Verify denial after revocation, failure cleanup, renderer isolation, range reads, quota accounting and the pilot limits before enabling conversion.
5. Deliver the tutor and student views from the approved screen study. Verify navigation, keyboard access, downloads, video seeking and the local rendered screens with synthetic data. Run change checks and the merge gate in CI. Changes to server authorization or file access require a separate security reviewer in addition to the standard review.

## Homework implementation and verification

The homework increment covers links to existing issues, atomic issuing from a lesson, explicit release of draft links, student submission links, tutor and student backlinks, and explicit grants to new group members. The two release paths compare target and actual relationship/student pairs. Program text publication and audience expansion check the applicable links in the same tutor transaction.

Local verification on 2026-12-15 used the API with a fresh PostgreSQL database, a synthetic tutor, two students, individual and group lessons, and real template, issue and submission records. The checks exercised attachment and removal across releases, recipient mismatch in both directions, changed membership during drafting, rollback of a rejected issue, audience expansion with an incompatible released link, and loss of access after leaving and rejoining. The student opened the linked submission through the lesson and followed its backlink in the built-in browser. This is local implementation evidence. CI and independent readiness reviews are pending.

## Decisions

The owner approved the interaction design, explicit publication, recipient snapshots and homework workflows, and selected isolated background document conversion on 2026-12-15. The storage and API contracts and the renderer's measured resource limits require verification before release.

## Running the material preview

The tutor selects an original in the library and adds it to the lesson draft. Publishing replaces the student material list in the same transaction as the lesson and its homework. The student reads the title captured when the material was attached. Deleting the library material withdraws access to its original and pages. Requests use the existing OVC access token and the current program grant. File addresses contain no credentials.

The standard OVC worker starts one isolated conversion job at a time. Build the local image with `docker build -t ovc-program-renderer:1 tools/program-renderer`. Configure the API and worker with the same absolute `OVC_PROGRAM_PREVIEW_DIR`, a directory private to their service account (0700). Set `OVC_PROGRAM_RENDERER_SOCKET` on the worker to the absolute path of its local container engine socket. The API contacts the worker through the private preview socket. While a conversion is pending the page endpoint returns 202 and the client polls. Access is checked on each request. A ready page returns 200 with the PNG and page count.

The container has a read-only root filesystem, no network, one CPU, 512 MiB of memory, a 192 MiB temporary filesystem and a 72-second deadline. Documents are limited to 80 pages and 48 MiB of raster output. The worker caches at most 96 MiB of pages in memory for five minutes and clears the cache on restart. The library remains the only persistent source of material bytes. A failed conversion leaves the original downloadable. The configured limits are ceilings. Aggregate pilot capacity under simultaneous API, database and conversion load still needs measurement before deployment.

The browser requests originals in authenticated ranges of up to 1 MiB. The current MP4 player buffers the full original before playback. Collapsing it releases that buffer and saves the playhead. Opening it again fetches the authorized bytes and restores the playhead. This incurs an initial delay for large videos.

### Rendered-screen review

On 2026-12-15 a synthetic student opened an individual published lesson in the built-in browser on the local OVC stack. Its mixed material list contained a three-page PDF, a three-slide PPTX, a two-slide ODP and a 25-second MP4. The student opened each document and navigated to page two. The video played, sought to five seconds and reopened paused at that position. The original file requests returned HTTP 206 and matched all four uploaded fixtures byte for byte. A draft unlink preserved the student's published material. Republishing removed it and the previously working original route returned HTTP 404.

The rendered review caught untranslated material labels on direct student navigation. The material panel now loads the homework text bundle on entry. The final screen showed the Russian heading and accessible download names. This review used the local built-in browser at viewport widths of 751 and 1280 pixels. The evidence above covers the local implementation. Independent review, CI and pilot load measurements remain pending.
