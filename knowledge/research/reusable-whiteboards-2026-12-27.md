# Reusing editable whiteboards across lessons

Research record, 2026-12-27. This describes the approved synthetic probe and the storage proposal. It does not expose a saved-board route or enable a provider setting.

## Editor and meeting evidence

- The upstream [BigBlueButton 4.0.8 whiteboard component](https://github.com/bigbluebutton/bigbluebutton/blob/v4.0.8/bigbluebutton-html5/imports/ui/components/whiteboard/component.jsx) calls the editor's content extraction and insertion methods itself. Its server-side [HTTP API](https://docs.bigbluebutton.org/development/api/) covers presentations. The editable-board experiment used the editor methods through a hook in the test browser only.
- On the isolated editor, two pages with six objects survived closing the original browser context, serialization, gzip and insertion in a fresh editor with new shape IDs. The text and rectangle remained editable, the stroke could be deleted, and the saved source stayed unchanged. The editor fixture was 3330 bytes of JSON and 706 bytes of gzip.
- On the actual meeting provider, the first keyboard-driven run stopped before capture. The one synthetic meeting was ended with zero recordings and the hold was released. In the repeat, the tutor and student joined two sequential synthetic meetings. The first closed before the second began. The six objects from the two pages were restored in the second meeting. The probe compared types, properties and relative positions for both roles, then observed changes to text and rectangle width and removal of the stroke on both pages on the student side. Returning to the first page exposed its previously restored contents. This is one successful cross-meeting sample. The executed test script had SHA-256 `27d1ef0b78b52cc2db5b05b9cc5d69040d4e082d046c7ed9048f8b48cc8039cd`. Its output reported three synchronized objects on each page and confirmed the return to the first page.
- The actual-room snapshot was 3789 bytes of JSON and 767 bytes of gzip. The browser prototype puts the editor content directly in each array element. The Go codec places it under a page-level `content` key. The live measurements and the editor probe did not exercise the codec. The final cleanup call timed out or failed to confirm absence. A separate aggregate check returned zero synthetic rooms, zero other rooms and zero synthetic recordings. The hold was absent after the earlier run and released explicitly at the end of the repeat. The controller and rescue timer remained active.
- This proves the editable object round trip through two real meetings. It leaves OVC authentication, storage, frontend integration, unsupported shapes and attachments, and behaviour across provider upgrades to test.

## Storage model

The size model uses generated text and pen strokes. Points are counted explicitly. There are no pictures, imported PDFs, screenshots, media recordings or real lesson data.

| Scenario | Pages | Objects | Points | JSON bytes | Gzip bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Short | 2 | 40 | 480 | 23956 | 4657 |
| Medium | 4 | 232 | 7000 | 267686 | 53567 |
| Dense | 10 | 1280 | 84000 | 2863723 | 617436 |

A thousand medium boards of this sample are about 51 MiB of payload before database metadata, storage replication and backup overhead. The result measures payload storage only, without compression latency or storage request cost.

The proposed first format uses one immutable compressed object per saved revision and metadata and references in PostgreSQL. Adding a revision to another lesson creates another reference. Saving changed contents writes a new object. PDFs and images use authorised references to existing attachments and do not enter the compressed snapshot as base64. Reclaim an object after its last retained reference through the existing cleanup flow. Apply a stored-size limit and a decoded-size limit independently. The current candidate limits and tests are in the codec itself. Quota attachment, access checks and editor-specific validation belong to the integration and must precede production use.

## Isolated storage round trip from two live rooms

On 2026-12-27, two synthetic browser participants joined each of two sequential rooms on BBB 4.0.8. The first room produced a two-page snapshot of six objects. The isolated OVC API exercised authenticated mutual TLS, the PostgreSQL ownership and generation checks and a dedicated local S3 bucket with that exact captured snapshot. The snapshot retrieved from S3 supplied the second room. Both participants observed the objects and synchronized edits on both pages. Both rooms ended with zero recordings. The test hold was released, the controller and rescue timer returned active and the disposable PostgreSQL and S3 volumes were removed.

The scoped test also refused a student, a different confirmed tutor with a room of their own, a closed room, an unpaired browser proof and a non-certified client. It checked removal of the board, quota charge and S3 object after account deletion. The real BBB browser used a temporary local editor hook. The isolated OVC test used its normal synthetic room provider for its own room state and received the bytes captured from live BBB. The installed BBB controller, window-to-window proof delivery on the deployed headers and a production-shaped build of the adapter were not exercised.
