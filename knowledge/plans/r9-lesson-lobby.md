# Task plan: R9, the lesson lobby with a local camera and microphone check (`feat/redesign-lesson-lobby`)

Status: approved by the owner on 2026-11-30; implemented in the change `feat/redesign-lesson-lobby` (row R9 of the interface rework plan). Statements that this change adds to `docs/` and `AGENTS.md` stay pending owner review.

- Plan rows: R9 of the [interface rework plan](ui-rework.md#7-changes-in-order) (`knowledge/plans/ui-rework.md:219`, trigger "met: media acquisition, framing, headers", depends on RM) and the R9 section of the [visual redesign plan](redesign.md) (`knowledge/plans/redesign.md:266-270`, its contracts row `:170`, its header note `:174`, its lifecycle note `:176` and its acceptance item 8 at `:295`).
- Line references are at `df5c181c09ee202a295be55b5e6b907cb71f043f` and are rechecked, and the entry size re-measured, on the `main` the branch is cut from.
- Structure follows the merged task plans `knowledge/plans/r7a-homework-library.md` and `knowledge/plans/r1a-sidebar-rail.md`, and, for the ADR-0009 item, `knowledge/plans/r1b-panel-resizing.md:465-474`.

## Sources

- **Umbrella plan** `knowledge/plans/redesign.md` (approved 2026-11-27 as sequencing only, `:1`, `:11`): section 3 items 13 (lobby and room), 16 (one primary action), 17 (synthetic media exception), 18 (approval boundary); section 2 "Local media preview" (`:27`); section 7 R9 (`:266-270`); section 8 item 8 (`:295`); the bundle note (`:304`); the media risk (`:310`).
- **Interface rework plan** `knowledge/plans/ui-rework.md` section 7, rows RM (`:190`), RS-lesson-lobby (`:199`), R9 (`:219`), RX (`:224`).
- **Reference study** `knowledge/research/ui-reference-lesson-lobby-2026-11-27.md`, checked 2026-11-27, row RS-lesson-lobby, on `main` since `8fc53baa`: Google Meet, Zoom (web), Microsoft Teams, BigBlueButton and browser platform guidance.
- **Mockups** (non-normative): `knowledge/design/web/prototype/redesign/lobby-student.html`, `lobby-tutor.html`, `lobby-camera-blocked.html`, `lobby-phone.html`.
- **Requirements and specifications:** `docs/requirements/functional.md` FR-5.1 to FR-5.3 (`:56-58`); `knowledge/design/web/pages.md` Lesson (`:151-214`); `states.md` Lessons (`:41`); `knowledge/specs/realtime-and-video.md` live updates table (`:242`) and Embedding (`:548-559`); `knowledge/specs/schedule.md` Join rule (`:124-131`); `knowledge/specs/api.md` Headers (`:67-71`); `knowledge/specs/observability.md` Safe content and Component coverage (`:45`, `:90-111`).
- **Decisions:** `docs/decisions/0009-owner-approved-exceptions-and-visibility.md` (items 4, 9, 13, 16), ADR-0004 (embedding stays disabled until the live probe), ADR-0011 (tiers), ADR-0018 and ADR-0026 (checks, CI gate and its check budget, `0026-github-hosting-and-ci.md:64-70`).
- **Threat model** `docs/threat-model.md`: boundary 4 (`:35`), T-16 (`:63`), T-18 (`:65`), T-20 (`:67`), T-24 (`:71`), T-25 (`:72`), T-37 (`:83`), T-41 (`:87`); `knowledge/reviews/slice-7-known-limitations.md:205` (no `Permissions-Policy`, carried to remote activation).

## Problem

The lesson page offers Join but no way to check the camera and microphone first; a blocked permission surfaces only inside the conferencing client. The owner's visual target (decision 13 of 2026-11-27) adds a local preview before the existing authorized join. A preview captures camera and microphone in the OVC document itself, outside the provider's frame. That is a new trust boundary that no requirement, specification, decision record or threat entry yet describes, and testing it needs synthetic devices and a capture double that the no-mocks rule admits only with a recorded owner exception.

## Outcome

- Both roles see, in every pre-join state of the lesson page, a device check panel with one opt-in button «Проверить устройства» / "Check devices". Nothing is captured before it is pressed.
- The check shows a muted local self-preview, a microphone level, camera and microphone choices once permission exists, and a short test sound on the default output; nothing is recorded, sent, stored or logged.
- A refusal, a missing or busy device or an unsupported browser shows a typed message with ordered steps and «Проверить ещё раз» / "Check again"; Join never depends on the check.
- Every captured track is stopped before any join or restart request, and on Stop (also while the prompt is open), switch off, device change, the panel leaving the screen for any reason, the page becoming hidden, `pagehide`, route change, account change and unmount; a capture that resolves late is stopped at once.
- The page headers stay as they are; the join flow, its server gates, its pre-opened tab and its focus rules are unchanged.
- The governing records exist: FR-5.7, a local device check contract, a new trust boundary 12 and threat controls, an ADR-0009 item for synthetic media and the controlled capture in tests, the matching `AGENTS.md` sentence and T-41 text with both residuals, and lint rules that enforce the scope.

## Scope

**In R9:** the device check panel inside the lesson room area for both roles at all widths and both themes; a DOM-free media lifecycle controller with an injected capture adapter; typed failure states and help; Russian and English texts loaded with the schedule code; the requirement, contracts, threat model, ADR-0009 item, `AGENTS.md` and development guide sentences, and the slice 7 known-limitation amendment; a dated research note on the browsers' synthetic media behaviour; the lobby suites, component and unit tests; the lint rules for capture APIs, peer connections and the synthetic media fixture; the rendered-screen review.

**Not in R9:** any change to the join or restart API, server authorization, the provider adapter, `embed_allowed` or the live probe; named presence or a roster (decision 13); passing device choices or switch states to BigBlueButton; recording, upload, speech recognition, screen capture, effects; a speaker picker (`setSinkId`, `selectAudioOutput`); persisted device preferences or any new storage key; the Permissions API; any CSP, `Permissions-Policy`, frame sandbox or CORS change; invalidating the lesson query on relationship or channel frames; new dependencies; Materials, Assignments, About the lesson, Today/Home and `JoinControl`; public legal texts.

## Facts the plan relies on (checked at `df5c181c`)

### RM and the admission of R9

- **Fact 1.** RM (`chore/ui-redesign-review-scope`, `ui-rework.md:190`) has merged: commit `403cea0697fa49f11a65d0f11d5814885c109161`, 2026-11-27, "Keep the visual redesign changes in the interface rework stage through a supplementary slice review"; `git merge-base --is-ancestor 403cea06 HEAD` exits 0. It changed `AGENTS.md`, ADR-0011, ovc-verify, the development guide, the threat model, the slice 10 plan and `ui-rework.md`, and added `knowledge/plans/ui-redesign-review-scope.md`.
- **Fact 2.** The reference study commit `8fc53baa304c5013aaa418480b1d2fd4de638904` (2026-11-27) is an ancestor of `df5c181c`; its row RS-lesson-lobby is at `ui-rework.md:199`.
- **Fact 3.** Row R9 has been on `main` since RM's commit (`ui-rework.md:219`), so R9's commit is admitted as a redesign row's commit (`ui-rework.md:178`) as long as the supplementary slice review RX has not started. No RX record exists under `knowledge/reviews/` at `df5c181c`; the coordinator confirms this again before the merge.

### Status of the media decision

- **Fact 4.** Recorded direction: the owner's decisions of 2026-11-27 in the umbrella plan: item 13 "preview locally; join only under current server gates; … never named participant presence" (`redesign.md:52`), and item 17 "only lesson-lobby Playwright tests may use Chromium fake media stream flags and Firefox fake media preferences, with permission auto-grant through the Playwright browser context. R9 adds a new ADR-0009 item in the same change, modelled on item 13 … pending owner review" (`redesign.md:56`). The study repeats both (`ui-reference-lesson-lobby-2026-11-27.md:11`, `:86`).
- **Fact 5.** That plan is an agent-written plan approved "as an umbrella sequencing plan; the approval authorizes no implementation branch" (`redesign.md:1`, `:57`), and `knowledge/README.md:38` says plans "record how a slice is built and are not decisions". AGENTS.md requires a decision to land as a decision record, requirement or specification (`AGENTS.md:15`).
- **Fact 6.** ADR-0009's items end at 16 (`0009-owner-approved-exceptions-and-visibility.md:54`), its "Where it is applied" list (`:68-90`) names no media test, and `git grep` finds `getUserMedia`, "fake media" and "synthetic media" only in `redesign.md`, the study and an R3b plan note; nothing under `frontend/`, `AGENTS.md`, `docs/` or `.claude/`.
- **Fact 7.** AGENTS.md Testing forbids "any other technique that replaces behavior behind the code's back" and admits fakes only with shared contract tests (`AGENTS.md:102-103`); no sentence admits synthetic browser media or a capture double.
- **Fact 8.** The umbrella expected contract-backed adapters: `redesign.md:269` says "Unit tests only for the injected lifecycle state machine, with contract-backed adapters if introduced." The controlled capture of this plan has no shared contract test, because the production adapter needs a real browser; the owner accepted that departure, as R1b's ADR-0009 item 16 did for layout sources.
- **Fact 9.** Local capture itself is in no requirement, specification or threat entry: FR-5.1 to FR-5.3 cover only the room (`functional.md:56-58`); boundary 4 says "media flows outside OVC" (`threat-model.md:35`); T-18/T-20/T-37 do not mention local capture; the Embedding contract covers only the frame's delegation (`realtime-and-video.md:555`).
- **Fact 10.** `frontend/security-headers.ts:29-37` sends `Referrer-Policy`, `X-Content-Type-Options` and the CSP, and no `Permissions-Policy`; the slice 7 known limitation leaves a header naming the room origin to the remote-activation decision (`slice-7-known-limitations.md:205`, owner disposition 2026-11-08). The umbrella expects no header change (`redesign.md:174`); camera and microphone default to the top-level origin (`self`), so no header is needed for the preview, and a future header must keep `self`.
- **Fact 11.** The umbrella's decision 17 does not cover: a controlled capture in Vitest, which the late-fulfilment, `pagehide`, hidden-page and audio-release criteria need, because the node test project and jsdom have no `getUserMedia`, `MediaStream`, `srcObject` playback or `AudioContext`, and Playwright cannot hold a permission prompt open; the exact flags, preferences and their limits; how "zero `RTCPeerConnection` constructions" (`redesign.md:270`, `:295`) is proven without replacing the constructor; excluding engines without synthetic devices.
- **Fact 12.** The direction is decided; the normative decision is written by R9 in its own change: FR-5.7, ADR-0009 item 17, the `AGENTS.md` Testing sentence, T-41 with both residuals, boundary 12 with T-18/T-20/T-37 controls, the local device check contract and the lint rules. That meets the security trigger (verification policy, T-41; a trust boundary).

### Code and contracts

- **Fact 13.** The lesson page is a lazy route: `frontend/src/routes/router.tsx:45`, `:104`; `LessonPageFor` is keyed by `lessonId` (`LessonPage.tsx:440`).
- **Fact 14.** One room entry serves Join and Restart: `const entry = useRoomEntry(lessonId)` (`LessonPage.tsx:482`), passed to `useLiveLessonActions` (`:512-520`) and `LessonRoom` (`:609-616`). Restart calls `entry.enter('/api/v1/lessons/{id}/restart-room', viaTab)` inside `action.run` (`LessonRoom.tsx:292-295`); Join calls `enter('/api/v1/lessons/{id}/join', …)` (`LessonRoom.tsx:414-416`).
- **Fact 15.** `enter` opens the pre-opened tab before its first `await` (`roomEntry.ts:98-110`) and drops a late answer by attempt and session epoch (`:114-123`); `pagehide` abandons the attempt (`:86-96`); the tab's `opener` is cleared before navigation (`roomTab.ts:15`). The tab opener is injected through `RoomTabContext` (`roomTab.ts:34`), whose test double has no shared contract test (accepted as a slice 7 known limitation, `slice-7-known-limitations.md:185`).
- **Fact 16.** `LessonRoom` derives the offer from lesson, phase and role (`LessonRoom.tsx:387`; offers `opensAt`, `waitForTutor`, `join`, `none` in `roomState.ts:7-11`), sets `outOfScope` on a `not_found` join refusal (`LessonRoom.tsx:419-421`), keeps one Join `ActionButton` with `mainButton` focus restore (`:386`, `:398-412`, `:463-474`), keys the embedded room by entry (`:444-445`), and returns `null` when nothing is shown (`:428-430`).
- **Fact 17.** The iframe delegates `camera; microphone; display-capture; fullscreen; autoplay` with `referrerPolicy="no-referrer"` (`LessonRoom.tsx:109-114`).
- **Fact 18.** CSP: `media-src 'self'`, `connect-src 'self'`, `frame-ancestors 'none'`, production `frame-src 'none'`, a loopback-only test room exception (`security-headers.ts:1-27`); `frontend/scripts/security-headers.test.ts:6`, `:15`, `:37` assert the policies; `frontend/e2e/api-contracts.spec.ts:109` asserts the end-to-end deployment's exact test-room policy.
- **Fact 19.** `PageColumns` stacks the columns by CSS (`LessonPage.tsx:286-306`); the join block holds the status line then the room (`:290-296`). Pages.md: one Join element keeps focus through a join (`pages.md:189`); the frame takes focus (`:193`); lost focus goes to the room button or the heading (`:196`); the room keeps its place and element (`:197`); phone takes the new-tab path (`:214`); the side column's "Before the lesson" hint is specified (`:212`) but not built.
- **Fact 20.** Join rule: a student joins only while the lesson is `live` with the relationship, membership and tutor state checks (`schedule.md:126-131`); ADR-0009 item 4 keeps students waiting for the tutor (`:32`).
- **Fact 21.** Loss of access is not pushed to an open lesson page. `entity.changed lesson` reaches the students of the current audience or roster when a field they see changes (`realtime-and-video.md:242`); a removal from a group sends relationship and channel frames, and `queriesOf` invalidates `lessonKey` only for `lesson` frames (`frontend/src/app/liveRefetch.ts:22-31`). The existing test "a student removed from the group is refused a new link and focus reaches the heading" (`lesson-room.spec.ts:850-904`, title at `:878`) shows that the removed student learns it at the next join.
- **Fact 22.** `embed_allowed` stays false until the remote probe (`realtime-and-video.md:556-558`).
- **Fact 23.** No frontend code references `RTCPeerConnection`, `mediaDevices` or `getUserMedia` (`git grep` over `frontend/src`, `frontend/e2e`, `frontend/eslint.config.ts`).
- **Fact 24.** Lint configuration: `globalObjects = ['window', 'globalThis', 'self']` (`frontend/eslint.config.ts:78`) feeds `forbiddenDomProperties` (`:80-93`); storage names are also refused through computed and template-literal property access (`forbiddenStorageSyntax`, `:99-117`); `forbiddenDomGlobals` (`:164-167`) is reused by the `src/` block (`:424-429`) and by the preference store block (`:476-481`), so flat config replaces rule options per block and a new restriction must go into these shared arrays; `testOnlyModuleImports` refuses `**/fake*` in production `src/` (`:187-196`, `:386-397`), whose ignores list the shared fakes such as `src/lib/api/fakeTransport.ts` (`:389-394`); every file gets `forbiddenTestDoubleImports` (`:355`, `vi` refused); `e2e/**/*.ts` has its own `no-restricted-syntax` block, which ignores the language-chunk failure spec `e2e/language.spec.ts`, and that spec has its own block (`:358-384`).
- **Fact 25.** Vitest projects: `src/**/*.test.tsx` runs in jsdom, `src/**/*.test.ts` in node (`frontend/vite.config.ts:169-176`).
- **Fact 26.** Page visibility is injected: `useVisibility()` and `VisibilityContext` with the production `documentVisibility` and the test source `controlledVisibility()` with `show` and `hide` (`frontend/src/app/visibility.ts:3-50`), used by `MyDataPage.tsx:73` and its test (`MyDataPage.test.tsx:14`, `:115`). Time is injected: `Scheduler` with `schedule(milliseconds, task) → cancel` and `wallClock()` (`frontend/src/lib/api/session.ts:15-18`), provided by `SchedulerContext` (`frontend/src/app/clock.ts:6-9`), with the test double `manualScheduler()` (`frontend/src/lib/api/fakeTransport.ts:2515`).
- **Fact 27.** The observability specification has no frontend component row (`observability.md:90-111`); the Playwright fixtures fail on console errors and CSP violations (`frontend/e2e/browser-diagnostics.ts:384-390`, T-37), and a test declares an expected console error with `expectFailure` (`frontend/e2e/fixtures.ts:265`).
- **Fact 28.** Playwright: `chromium` runs every browser spec; Firefox and WebKit run four spec groups each; Firefox excludes `@coarse-pointer` with `grepInvert` (`frontend/playwright.config.ts:14-20`, `:48-52`). Worker-scoped options are set per file with `test.use` (precedent `card-retention.spec.ts:8`). CI runs `e2e` as 12 shards (`.github/workflows/gate.yml:272`).
- **Fact 29.** The realtime client sends only `auth`, `ping` and, in Messages, `typing.start`/`typing.stop` frames (`frontend/src/lib/realtime/frames.ts:246-254`).
- **Fact 30.** Schedule texts that load with the schedule code follow `frontend/src/features/schedule/materialTexts.ts`.
- **Fact 31.** Entry budget: `entryLimit = 184 * kilobyte` (`frontend/scripts/bundle-budget.ts:32`). The last figure in the repository is 177.1 KB at `af18670` from change run 46281897497 (`r5b-schedule-quick-create.md:253`, `r10-welcome.md:97`, `r1b-panel-resizing.md:162`); R10, R5b and R1b have merged since, so it is not current.
- **Fact 32.** Check budget: a passing CI run merges without a question to the owner, at or above the limit too; a run at or above the limit is listed in the merge report as such (`0026-github-hosting-and-ci.md:70`).
- **Fact 33.** Change checks table: `frontend/` source (`docs/development.md:183`), `frontend/e2e/`, the Playwright configuration and `frontend/security-headers.ts` (`:188`); `AGENTS.md`, `docs/decisions/` and `docs/requirements/` are in no row beyond "Anything" (`:178`), and a path the table does not list or any doubt means the full check list (`:174`).

## Decisions

- **D1. Opt-in only.** Opening the page calls no `getUserMedia`, `enumerateDevices`, `AudioContext` or Permissions API. «Проверить устройства» requests the kinds switched on (camera and microphone both on by default; the switches «Камера» / «Микрофон» sit above the button). With both off the button is unavailable and described by «Выберите камеру или микрофон для проверки.». An earlier grant never starts the check by itself.
- **D2. Where the panel shows.** In the room area, after the status line, whenever the session is `outside`, `outOfScope` is false and the offer is `opensAt`, `waitForTutor` or `join`, for both roles. A student waiting for the tutor can check devices; that grants no join. On Rejoin and on a live student's Join the panel also shows «Если урок уже открыт в другой вкладке, проверка может выключить там камеру.» (some browsers, notably Safari on iPhone, give the camera to the newest capture).
- **D3. One owner of every resource, DOM-free.** A controller class in `frontend/src/features/schedule/mediaPreview.ts` holds the one current capture, its tracks, the acquisition generation, the session epoch at start, the attachment's detach function, the level meter and the test tone, and touches no DOM, `window` or `document`, so its unit tests run in the node project. Its constructor takes the capture adapter, the `Scheduler` (fact 26) and a `report(kind: string): void` function (D14). A `useMediaPreview` hook in the same file creates it in `LessonPageFor` beside `entry`, passing `useScheduler()` and the production report, and wires the browser events of D7. Labels and identifiers live only in the controller's state: never in the query cache, the address, storage or the account state.
- **D4. Capture through an injected adapter with OVC-owned types.** `frontend/src/features/schedule/mediaCapture.ts` defines `MediaCapture` (`support() → 'supported' | 'insecure' | 'unsupported'`, `acquire(kinds) → Promise<CapturedMedia>`, `devices() → Promise<readonly CaptureDevice[]>`, `onDeviceChange(listener) → unsubscribe`, `meter(media, frames) → LevelMeter`, `tone() → TestTone`), `CapturedMedia` (`tracks: readonly CapturedTrack[]`, `attach(video) → detach`), `CapturedTrack` (`kind: 'audio' | 'video'`, `readyState: 'live' | 'ended'`, `stop(): void`), and the production `browserMediaCapture`, provided by `MediaCaptureContext` (default production), as `RoomTabContext` does. `attach` sets `srcObject` and `detach` sets it to `null`; the meter receives an injected frame scheduler (`request(callback) → cancel`, production `requestAnimationFrame`), used for the meter only. The production `support()` reads `window.isSecureContext`, `'mediaDevices' in navigator` and `'AudioContext' in window`, never comparing a non-optional DOM property with `undefined`, and is evaluated in the click handler of «Проверить устройства», never at render. Only this file calls `getUserMedia` and `enumerateDevices` (D16).
- **D5. The video element plays itself.** The preview `<video>` has `autoPlay`, `muted` and `playsInline`; no code awaits `play()`. Should the adapter ever call `play()`, it catches the `AbortError` a detach causes and drops it.
- **D6. Release and stop.** `release` invalidates the generation and synchronously calls `stop()` on every track, cancels the meter's frame callback, disconnects the meter's nodes and calls `detach`; it is used when a switch changes or another device is chosen, before the new set is acquired, and never runs two acquisitions at once. `stop` is `release` plus stopping the tone, unsubscribing the device-change listener, clearing the device list and starting to close the `AudioContext` once without awaiting it; it is used for Stop and for every transition of D7 and D8. Both are idempotent: a second call finds nothing to release, so a second `close()` cannot happen, and a rejected first `close()` is dropped, as the context is already unusable. Turning a switch off stops that kind's tracks (`stop()`, never `enabled = false`).
- **D7. When everything stops.** `LessonLobby`'s mount owns the right to capture, since only its button starts a check, and its effect cleanup calls `preview.stop()`; every way the panel leaves the screen unmounts it: the offer turning `none` (ended, cancelled, past), `outOfScope` after a `not_found` refusal, the not-found body after a refetch, the session leaving `outside` (joining, in a tab, embedded). The hook's own cleanup stops on route change, account change (the page unmounts through the signed-out state) and unmount. The hook stops on `pagehide` (a return from the back-forward cache leaves it stopped), and, through `useVisibility()` (fact 26), when the page becomes hidden (a hidden lesson keeps no camera). Explicit stops: Stop, also while the prompt is open (D10a); Join and Restart (D8). Loss of lesson access is not pushed to the page (fact 21): a removed student's Join is refused and the panel unmounts, so the preview stops and stays stopped; a refetch that answers `not_found` unmounts it too. R9 adds no push.
- **D8. Release before every room request.** `LessonPageFor` passes to both `LessonRoom` and `useLiveLessonActions` an entry whose `enter` first calls `preview.stop()` synchronously and then the unchanged `entry.enter`, so Join and Restart release devices before the tab is pre-opened and before the request; nothing is awaited before the pre-open (`roomEntry.ts:102`). The wrapped entry is built with `useMemo` over the entry's members and the controller, so it changes only when they do. `roomEntry.ts`, `roomTab.ts` and `roomState.ts` are not changed.
- **D9. Join stays one element.** The existing Join button keeps its element, ancestors, labels, busy state and server gates; the panel is a sibling inside the same box, rendered conditionally in a fixed position, so the button never remounts. No second join button. The panel's text says the lesson can be joined without the check.
- **D10. One device-check button.** It reads «Проверить устройства» when idle or stopped, «Остановить проверку» while the prompt is open and while the check runs, and «Проверить ещё раз» after a failure; it is one element and keeps focus through all of these. **D10a:** pressing it while the prompt is open ends the generation (a later grant is stopped at once, D11) and it reads «Проверить устройства»; focus stays on it. The status line «Ожидание разрешения…» announces the open prompt politely.
- **D11. Late results never revive the preview.** Every asynchronous result (capture, device list, `resume()`, the tone's end) is checked against the generation and the epoch; a capture that resolves after its generation ended has every returned track stopped at once and changes nothing on screen.
- **D12. Microphone and sound stay local.** The click handler of «Проверить устройства» creates or resumes the one `AudioContext` before its first `await`, so the browser's activation rule allows it. The microphone feeds only the analyser, never the destination; the level is a native `<meter>` named «Уровень микрофона». «Проверить звук» plays one tone of at most 1 second on the default output, resuming the context in its own click handler; while it plays the button is busy, so tones never overlap; the tone ends on its `ended` event or after 2 seconds through the injected `Scheduler`'s `schedule`, whichever comes first, so a silent headless audio device cannot hang it. No speaker picker.
- **D13. Device choices.** After a grant, the device list fills a camera and a microphone select (labels as text with `dir="auto"`); the selects stand outside any `<form>`, so no submission can carry a `deviceId` or `groupId`. While the check runs, a device change refreshes the lists but never starts a capture; Stop removes the listener. Choosing another device releases the earlier capture and keeps focus on the select. Choices live until the check stops.
- **D14. Typed failures; one safe diagnostic.** States: `idle`, `requesting`, `active`, `denied` (`NotAllowedError`, `SecurityError`), `noDevice` (`NotFoundError`, `OverconstrainedError`), `busy` (`NotReadableError`, `AbortError`), `insecure` (no secure context), `unsupported` (no `mediaDevices` or `AudioContext`), `failed` (anything else). Only `failed` reports, once, through the injected `report(kind)`, where `kind` is the `DOMException` name or `unknown` for anything else; the production report is `console.error('device_check_failed', kind)`, and tests pass a recording function. `error.message` is never shown, stored or logged. Captured media, device identifiers and labels, constraints and browser error text never enter logs, storage, addresses, requests or analytics. `denied` does not claim to know whether the block is persistent or a policy.
- **D15. Help as a native disclosure.** A `<details>` «Как разрешить доступ» under a failure, with generic ordered steps by failure kind (no browser menu names until a dated source confirms them, study `:97`, `:101-108`); it follows the Messages "Members" disclosure (`pages.md:471`), keeps focus on its summary and has no Escape handling or dialog.
- **D16. Lint enforces the capture surface.** In the shared arrays (fact 24), so every block that reuses them gets the rules:
  - `forbiddenDomGlobals` adds `RTCPeerConnection`, `webkitRTCPeerConnection`, `MediaRecorder` and `ImageCapture`;
  - the `globalObjects` part of `forbiddenDomProperties` adds the same four names for `window`, `globalThis` and `self`;
  - `forbiddenDomProperties` adds the properties `getDisplayMedia`, `captureStream`, `getUserMedia` and `enumerateDevices`;
  - a new shared `forbiddenCaptureSyntax`, joined to `forbiddenDomSyntax`, refuses the same four properties and the four constructors through computed and template-literal property access, as `forbiddenStorageSyntax` does for storage;
  - one later block for `src/features/schedule/mediaCapture.ts` repeats the `src/` rule options without `getUserMedia` and `enumerateDevices`;
  - `frontend/scripts/eslint-rules.test.ts` gets a failing case for each name, for each global object, for computed and template-literal access, and for `getUserMedia` outside `mediaCapture.ts`, and a passing case inside it.
- **D17. Synthetic media only in the lobby suites, with exact options.** The worker fixture `frontend/e2e/synthetic-media.ts` is the only place the options of ADR-0009 item 17 appear: Chromium `--use-fake-device-for-media-stream`; Firefox `media.navigator.streams.fake` set to `true`; permission through `context.grantPermissions(['camera', 'microphone'], { origin })` on every context that opens the lesson page to check devices, the tutor's second context included when it checks. Auto-accept (Chromium `--use-fake-ui-for-media-stream`, Firefox `media.navigator.permission.disabled`) is used only in the granted suite and only for an engine where the research note shows a context grant cannot replace it, and never in the refusals suite. Lint enforces the scope:
  - a block of its own, `files: ['e2e/**/*.ts']` with no ignores, sets `no-restricted-imports` to `forbiddenTestDoubleImports` plus a refusal of `./synthetic-media` and `**/synthetic-media*`, because flat config replaces options;
  - a later block for `e2e/lesson-lobby.spec.ts` and `e2e/lesson-lobby-refusals.spec.ts` restores only `forbiddenTestDoubleImports`;
  - the two existing `e2e` `no-restricted-syntax` blocks add a refusal of string and template literals starting `--use-fake-` or `media.navigator.`, and a later block for `e2e/synthetic-media.ts` repeats the `e2e` options without it;
  - `frontend/scripts/eslint-rules.test.ts` gets failing cases for an import in another spec and in `e2e/language.spec.ts`, and for the literals outside the fixture.

  `playwright.config.ts` gets no global launch option, only `grepInvert` tags (D18).
- **D18. Engine tags.** Each is excluded by `grepInvert` in the engines the research note shows unsupported, as `@coarse-pointer` is, and listed in the development guide:
  - `@synthetic-media` on every test that needs devices, excluded from WebKit and any engine without synthetic devices;
  - `@permission-change` on tests that change the grant inside a test, excluded on Firefox (whose grant comes from launch preferences) and WebKit;
  - `@permission-refusal` on tests that need a withheld grant to refuse, excluded where an engine's synthetic devices skip the prompt or leave it pending;
  - `@headless-audio` on tests that need a running headless `AudioContext`, excluded where the engine's headless audio does not run it.
- **D19. Headers unchanged; delegation stays confined.** No `Permissions-Policy`, CSP source, `blob:`, `mediastream:` or `'unsafe-inline'`; the preview uses `srcObject`, which `media-src` does not govern. In browsers with permission delegation, the embedded room uses the OVC origin's camera and microphone grant, kept confined to the room origin by the frame's `allow` and by `frame-src`, which admits only that origin. The slice 7 item stays with remote activation and gains the requirement that any future header keeps `self` for camera and microphone. If implementation finds a header is needed, work stops and the plan returns to the owner.
- **D20. Requirement.** FR-5.7 (pending owner review): "Before joining, a participant can check their camera and microphone in the lesson page; the check is optional, starts only when asked, stays in the browser and keeps nothing." It is user-visible behaviour of FR-5's room, so it belongs in the requirements rather than only in the specifications.
- **D21. Layout.** The panel is the focal surface of the room box; Join stays the only filled button when shown, otherwise «Проверить устройства» is. Desktop: preview (16:9, at most the main column's width) with the switches, selects, level and Test sound beside or under it as width allows; phone and below 1024 px: status, preview, switches, the device-check button, Join at full width, then description, Materials, Assignments, About the lesson. Existing tokens only. Pages.md's unbuilt "Before the lesson" hint is replaced by the panel's locality and room-permission notes.

## Texts (loaded with the schedule code in `frontend/src/features/schedule/lobbyTexts.ts`)

| Purpose | Русский | English |
|---|---|---|
| Panel heading | Проверка устройств | Device check |
| Start | Проверить устройства | Check devices |
| Stop (prompt open or running) | Остановить проверку | Stop device check |
| Retry after a failure | Проверить ещё раз | Check again |
| Prompt open (status) | Ожидание разрешения… | Waiting for permission… |
| Locality note | Видео видно только вам. Звук и видео не записываются и никуда не отправляются. | Only you can see this video. Audio and video are not recorded or sent anywhere. |
| Room note | Комната урока может снова попросить доступ к камере и микрофону. | The lesson room may ask for camera and microphone access again. |
| Other tab note (Rejoin, live Join) | Если урок уже открыт в другой вкладке, проверка может выключить там камеру. | If the lesson is already open in another tab, the check may turn its camera off there. |
| Join without the check | Подключиться к уроку можно и без проверки. | You can join the lesson without the check. |
| Switches | Камера / Микрофон | Camera / Microphone |
| Nothing chosen | Выберите камеру или микрофон для проверки. | Choose a camera or microphone to check. |
| Selects | Камера для проверки / Микрофон для проверки | Camera to check / Microphone to check |
| Level | Уровень микрофона | Microphone level |
| Sound | Проверить звук | Test sound |
| Sound note | Звук играет через устройство вывода по умолчанию. | The sound plays through the default output device. |
| Started (status) | Проверка устройств идёт | Device check is running |
| Stopped (status) | Проверка остановлена | Device check stopped |
| Denied | Нет доступа к камере или микрофону. Разрешите доступ для этого сайта в браузере. | Camera or microphone access is blocked. Allow access for this site in your browser. |
| No device | Камера или микрофон не найдены. Подключите устройство или выключите его проверку. | No camera or microphone was found. Connect one or turn its check off. |
| Busy device | Не удалось открыть устройство. Закройте другие приложения, которые могут его использовать. | The device could not be opened. Close other apps that may be using it. |
| Insecure | Проверка устройств работает только по защищённому соединению. | The device check needs a secure connection. |
| Unsupported | Этот браузер не поддерживает проверку устройств. | This browser does not support the device check. |
| Other failure | Не удалось проверить устройства. Попробуйте ещё раз. | The devices could not be checked. Try again. |
| Help summary | Как разрешить доступ | How to allow access |
| Help step 1 | Откройте настройки этого сайта в браузере (значок слева от адреса). | Open this site's settings in your browser (the icon left of the address). |
| Help step 2 | Разрешите доступ к камере и микрофону. | Allow camera and microphone access. |
| Help step 3 | Если доступ закрыт в настройках устройства, разрешите его браузеру там. | If your device's settings block it, allow it for the browser there. |
| Help step 4 | Нажмите «Проверить ещё раз». | Select "Check again". |

Browser-specific menu names (Chrome, Firefox, Safari on macOS and iOS) are not added from memory; the study marks Safari and iOS behaviour unverified (`:101-108`).

## Owner decisions

Decided by the owner on 2026-11-30, recorded pending owner review of the wording:

- **Media records.** R9 records ADR-0009 item 17 with its exact bounds: synthetic devices only in the two lobby suites through the named Chromium and Firefox options, auto-accept only in the granted suite and never in the refusals suite, every other launch option or preference only with the owner's approval; and a controlled capture only in the two named Vitest files, without shared contract tests, never in Playwright tests. The departure from the umbrella's contract-backed adapters (fact 8) is accepted. R9 also records the `AGENTS.md` sentence, T-41 with both residuals, FR-5.7, the device check contract, trust boundary 12 and the lint rules, with no header change. Capturing locally relaxes no base rule, so it needs no separate decision record.
- **Proof of no peer connection and no media request.** The lint rules of D16, plus passive observation in the lobby suite between Check devices and Join: every WebSocket frame the page sends, text or binary, is an `auth` or `ping` frame, and every request is a known route without a body. No constructor is replaced. The umbrella's "zero constructions" is met as "no OVC code can construct one, and the provider's frame does not exist before Join".
- **Joining without the check.** No second button; the existing Join is the only join, and the panel says the lesson can be joined without the check.
- **The panel's controls.** Two switches, camera and microphone selects after a grant, the level meter, a test sound on the default output and native help; no speaker picker, no Permissions API, nothing remembered between visits.
- **When the panel shows.** In every pre-join state (room opens at, waiting for the tutor, Join, Rejoin), for both roles.
- **The live preview in the review.** The agent never grants a real camera or microphone and never answers a permission prompt with Allow; the owner checks the live preview himself in Chrome, Firefox and Safari on macOS and in Safari on iPhone, and it stays unverified until he does.
- **Loss of access.** Pushing loss of access to an open lesson page is not in R9; the preview stops when the panel unmounts at the refused join or the `not_found` refetch.

Decided by the owner on 2026-11-30 after the change checks: Playwright's default headless shell answered every capture in the lobby suites with `NotSupportedError`, with or without a grant, so the two lobby suites run Chromium on the full Chromium build in new headless mode, the launch option `channel: 'chromium'` set only in `frontend/e2e/synthetic-media.ts`, with the same `--use-fake-device-for-media-stream`. ADR-0009 item 17, the `AGENTS.md` sentence, T-41 and the development guide name it, pending owner review; the research note records the run as a dated fact. If a withheld grant does not refuse on the full build, the refusals suite's engines go back to the owner.

## Components, contracts and documents

| File | Change |
|---|---|
| `docs/requirements/functional.md` | FR-5.7 (D20) and its status line; pending owner review |
| `knowledge/design/web/pages.md` Lesson | A "Device check (redesign R9)" item: placement, opt-in, the one button, switches, selects, level, sound, failures, help, the stop rule of D7, release before Join and Restart, the other-tab note, focus, phone order; `:212` hint replaced; the video area table notes the panel in pre-join states |
| `knowledge/design/web/states.md` Lessons | Device check states and the text table above |
| `knowledge/specs/realtime-and-video.md` | New "Local device check" after Embedding: local only, never sent, recorded, stored or logged; every track stopped before a join or restart request and on each D7 transition; in browsers with permission delegation the embedded room uses the OVC origin's grant, kept confined to the room origin by the frame's `allow` and by `frame-src`; no header needed |
| `knowledge/specs/api.md` Headers | No `Permissions-Policy` is sent; camera and microphone default to `self`, the frame's `allow` delegates them to the room origin; any future header keeps `self` for both (redesign R9) |
| `knowledge/specs/observability.md` | Safe content: captured media, device identifiers, group identifiers and labels, constraints and browser error text never enter a record. A frontend line: the device check writes only `device_check_failed` with a `DOMException` name or `unknown`, for the `failed` kind |
| `knowledge/analysis/legal-documents-outline-2026-11-23.md` | The device check processes camera and microphone only in the browser and sends and keeps nothing; the conferencing line (`:39`) unchanged; public texts unchanged |
| `docs/threat-model.md` | Boundary 12 (cross-referencing boundary 4); T-18, T-20, T-37 controls; T-25 note; T-41 with item 17 and both residuals; status line; pending owner review |
| `docs/decisions/0009-owner-approved-exceptions-and-visibility.md` | Item 17, "Reviewed:" line and "Where it is applied" entry; pending owner review |
| `AGENTS.md` Testing | One sentence for item 17 |
| `docs/development.md` End-to-end harness | The lobby fixture, its lint refusal elsewhere, the tags `@synthetic-media`, `@permission-change`, `@permission-refusal` and `@headless-audio` and their `grepInvert`; pending owner review |
| `knowledge/reviews/slice-7-known-limitations.md:205` | Appended: any future `Permissions-Policy` keeps `self` for camera and microphone, which the lesson page's device check uses (redesign R9, pending owner review) |
| `knowledge/research/playwright-synthetic-media-<checked-date>.md` | Dated checks only: whether each engine honours D17's flag or preference; whether `grantPermissions` works for camera and microphone per engine; how each engine answers without a grant (denied, pending or skipped prompt); whether headless audio runs an `AudioContext` and fires a tone's `ended` |
| `knowledge/reviews/slice-10-known-limitations.md` | The rows below, sub-slice `UI` |
| `knowledge/plans/r9-lesson-lobby.md` | This plan |

**Wording, all pending owner review:**

- **ADR-0009 item 17, "Lesson-lobby tests may use synthetic camera and microphone devices and a controlled capture"** (decided by the project owner on 2026-11-27 with the visual redesign plan, the controlled capture and the bounds on 2026-11-30, wording pending owner review):
  - In the Playwright suites `frontend/e2e/lesson-lobby.spec.ts` and `frontend/e2e/lesson-lobby-refusals.spec.ts`, and only through the worker fixture `frontend/e2e/synthetic-media.ts`, the browser may run with its own synthetic camera and microphone: Chromium with `--use-fake-device-for-media-stream`, Firefox with the preference `media.navigator.streams.fake` set to `true`. The fixture may grant `camera` and `microphone` to the deployment's origin with the browser context's `grantPermissions`, or withhold them.
  - Prompt auto-accept, Chromium's `--use-fake-ui-for-media-stream` or Firefox's `media.navigator.permission.disabled`, is allowed only in `lesson-lobby.spec.ts` and only for an engine whose context grant cannot replace it, and never in `lesson-lobby-refusals.spec.ts`. The refusals suite does not run on an engine whose synthetic devices skip the prompt.
  - Excluded: file-fed capture (`--use-file-for-fake-video-capture`, `--use-file-for-fake-audio-capture` and their Firefox counterparts), and every option or preference that touches origin security, certificates beyond the harness's existing `ignoreHTTPSErrors`, autoplay policy or web security.
  - These replace hardware and the permission prompt, never application or server behaviour. Every other launch option or preference needs the owner's approval first.
  - In the Vitest files `frontend/src/features/schedule/LessonLobby.test.tsx` and `frontend/src/features/schedule/mediaPreview.test.ts`, a controlled implementation of the frontend's `MediaCapture` interface, `frontend/src/features/schedule/fakeMediaCapture.ts`, written as hand-written classes, may be passed through `MediaCaptureContext` or the controller's constructor. It is not checked by shared contract tests, because the production adapter needs a real browser; the lobby suites cover the production adapter instead. Existing room and page tests keep the default context. This permits no other replaced behaviour, no controlled capture outside these two files and no use in Playwright tests.
  - No test replaces `getUserMedia`, `enumerateDevices`, `RTCPeerConnection`, `AudioContext`, `fetch` or a transport. Engines without synthetic devices skip the tagged tests through the Playwright configuration, and the readiness report gives a manual check for them. The lint configuration refuses the fixture and its options outside the two suites.
- **AGENTS.md Testing:** "Only the lesson-lobby Playwright suites may use the browser's synthetic camera and microphone, through `frontend/e2e/synthetic-media.ts` with the options ADR-0009 item 17 names, and only `LessonLobby.test.tsx` and `mediaPreview.test.ts` the controlled `MediaCapture` of `fakeMediaCapture.ts`, without shared contract tests (pending owner review)."
- **Boundary 12:** "Camera and microphone ↔ the OVC document (from redesign R9): after the user's explicit action the lesson page captures camera and microphone for a local preview; the stream stays in the document, is never sent, recorded, stored or logged, and is stopped before any join or restart request. Media sent to the conferencing room stays under boundary 4. A persistent site grant raises the impact of script injection to camera and microphone capture; controls: CSP `script-src 'self'` (T-37) and the browser's capture indicator."
- **T-18 control:** the device check keeps media, device and group identifiers and labels in the document (`lesson-lobby.spec.ts`). **T-20 control:** one capture at a time, every track stopped on each D7 transition, late captures stopped. **T-37 note:** no new storage key, CSP source or header; capture APIs limited by lint to `mediaCapture.ts`; a persistent camera and microphone grant raises the impact of injected script, which `script-src 'self'` and the capture indicator answer. **T-41:** "the synthetic media and controlled capture exception of ADR-0009 item 17. Residuals, accepted: the fixture's scope is enforced by lint rules on its import and its option literals, which a test could still evade, so review checks launch options in every suite; the controlled `MediaCapture` has no contract test shared with the browser adapter, which only the lobby suites exercise."

## Verification tier and security trigger

**Standard tier; security trigger met**, as `ui-rework.md:219` states ("media acquisition, framing, headers"), and further because it adds a verification-policy exception (ADR-0009, `AGENTS.md`, T-41), lint rules and a requirement. Before readiness: one fresh standard reviewer over the complete diff and one fresh security-profile reviewer, families: local media and privacy (T-18, T-20), join and framing (T-16, T-24, T-25), headers and script policy (T-37), agent configuration and verification policy (T-41). The tier and trigger are rechecked on the final diff.

## Threat mapping

- **T-18** affected: new local capture; control D3, D13, D14; criteria 2, 3, 13.
- **T-20** affected: device and audio resources; control D6, D7, D11, D12; criteria 5–12, 14, 17, 21, 22.
- **T-25** examined, not changed in substance: no credential before Join; D8 releases devices before Join and Restart; the epoch and late-answer guards are untouched; criteria 8, 9; existing `lesson-room.spec.ts` and `LessonRoom.test.tsx` stay green.
- **T-16** examined, not affected: no header, frame or sandbox change; delegation confined (D19); criterion 24.
- **T-24** not affected: no origin, cookie or CORS change.
- **T-37** examined: no storage key, inline script, CSP source or remote asset; capture APIs limited by lint; a persistent grant raises the impact of injected script (boundary 12); criteria 13, 23, 24; the smoke's CSP-violation check.
- **T-41** affected: ADR-0009 item 17, `AGENTS.md`, the fixture, its lint rules and the tags; criteria 23, 25.
- **T-5, T-6** examined, not affected: no new read, no scope change; criteria 12, 15.

## Observability

No backend change and no backend event. The frontend writes one console line, `device_check_failed` with a `DOMException` name or `unknown`, through the injected report and only for the `failed` kind (D14); no other console output (the fixtures fail on unexpected console errors). Evidence: criterion 13, the controller tests of the failure mapping and of the report, and the absence of console output in every other lobby test.

## Acceptance criteria

Each named test has Arrange, one Act and Assert separated by blank lines; Arrange asserts nothing about the behaviour under test; no mocks; synthetic media and the controlled capture only as ADR-0009 item 17 lists. Real-browser track assertions keep a `JSHandle` from `page.evaluateHandle` over the preview element's `srcObject.getTracks()` (all tracks, audio included), taken in Arrange and read after the Act; nothing in the application is replaced or written to. Suite titles start `lesson lobby ›` and `lesson lobby refusals ›`.

`frontend/e2e/lesson-lobby.spec.ts` (synthetic devices, permission granted; every test tagged `@synthetic-media` unless marked untagged):

- **Criterion 1.** "lesson lobby › opening a lesson shows Check devices and no preview" (untagged; Act: open the lesson; Assert: the button, both switches on, no preview element with a stream).
- **Criterion 2.** "lesson lobby › Check devices shows a muted local preview with a live camera and microphone" (`video.muted`, `autoplay` and `playsInline` read through `evaluate`, since React sets `muted` as a property; one `video` and one `audio` track `live`).
- **Criterion 3.** "lesson lobby › a device check sends no request body and only auth or ping frames" (Arrange: `page.on('websocket')` and the request observer are attached before the lesson page opens; Act: Check devices; Assert after the preview is live: every request is a known route without a body, every frame sent, text or binary, parses as `auth` or `ping`).
- **Criterion 4.** "lesson lobby › a camera-only check captures no microphone"; "lesson lobby › a microphone-only check captures no camera".
- **Criterion 5.** "lesson lobby › turning the camera off ends its track and keeps the microphone".
- **Criterion 6.** "lesson lobby › turning the microphone back on ends every earlier track before the new stream".
- **Criterion 7.** "lesson lobby › Stop device check ends every track and clears the preview".
- **Criterion 8.** "lesson lobby › Join ends every preview track before the join request" (the join `POST` is held by a `page.route` handler that later calls `route.continue()` with no arguments, ADR-0009 item 9; Assert while held: tracks `ended`, `srcObject` `null`).
- **Criterion 9.** "lesson lobby › Restart from Lesson actions ends every preview track before the restart request" (tutor, live lesson, outside the room; same hold).
- **Criterion 10.** "lesson lobby › preview stops after navigation" (Act: move to the schedule).
- **Criterion 11.** "lesson lobby › signing out ends every preview track".
- **Criterion 12.** "lesson lobby › a removed student's Join is refused and the preview stops and stays stopped" (Arrange: student preview active, the tutor removes the student from the group through the API; Act: Join; Assert: "You can't join this lesson", no panel, tracks `ended`).
- **Criterion 13.** "lesson lobby › device details stay out of storage, the address, requests and the console" (Act: Stop; Assert: the known preference keys only, empty `sessionStorage`, unchanged address; no request URL or body and no console line holds a device label, a `deviceId` or a `groupId` read from the device list in Arrange).
- **Criterion 14.** "lesson lobby › ending the lesson elsewhere ends the student's preview" (Act: the tutor ends through the API).
- **Criterion 15.** "lesson lobby › lobby cannot bypass tutor gate" (Arrange: the student opens the lesson before the tutor joins; Act: Check devices; Assert: preview live, no Join button). "lesson lobby › a student's join before the tutor answers lesson_not_live with no link" (untagged; Act: the join `POST` with the student's session; Assert: `409 lesson_not_live`, no `url`).
- **Criterion 16.** "lesson lobby › the microphone level rises with the synthetic tone" (`@headless-audio`; waits on a condition, no sleep).
- **Criterion 17.** "lesson lobby › Test sound is busy once and available again" (`@headless-audio`; bounded by D12's 2-second end).
- **Criterion 18.** "lesson lobby › crossing 1024 px keeps the panel's elements, its stream and focus" (Act: one viewport change).
- **Criterion 19.** "lesson lobby › the panel reads in Russian and fits 360 px without horizontal scroll" (untagged; idle panel).

`frontend/e2e/lesson-lobby-refusals.spec.ts` (synthetic devices, permission withheld, no auto-accept; every test `@synthetic-media`):

- **Criterion 20.** "lesson lobby refusals › a refused permission explains it and offers Check again" (`@permission-refusal`); "lesson lobby refusals › preview denial permits authorized fallback" (`@permission-refusal`; Act: Join after a refusal; Assert: the room is entered through the usual rules); "lesson lobby refusals › Check again after a grant starts the preview" (`@permission-change`; grant in Arrange).

`frontend/src/features/schedule/LessonLobby.test.tsx` (jsdom, controlled capture, `manualScheduler()` and `controlledVisibility()` through their contexts; the test router registers `/lessons/:lessonId` and renders that route):

- **Criterion 21.** "a capture granted after the lesson page is left stops every returned track"; "a capture granted after Join stops every returned track and shows no preview"; "a capture granted after the account changes stops every returned track"; "pagehide stops every track, the tone and the level meter"; "hiding the page stops every track, the tone and the level meter" (`controlledVisibility().hide()`); "Join stops a playing test sound"; "a capture failure after leaving shows nothing"; "Stop while the prompt is open stops the later grant and keeps focus on the button"; "choosing another camera keeps focus on its select and ends every earlier track"; one test per disappearance path of D7: "the lesson ending unmounts the panel and stops every track" (offer to `none`), "a refetch answering not_found stops every track" (the not-found body), "a not_found join refusal stops every track" (`outOfScope`), "the session joining stops every track".

`frontend/src/features/schedule/mediaPreview.test.ts` (node, DOM-free controller with `fakeMediaCapture.ts`, `manualScheduler()` and a recording report):

- **Criterion 22.** "each capture failure name maps to its failure kind"; "stopping twice stops each track and closes the meter once"; "release keeps the device-change listener and the audio context"; "a new acquisition waits for the previous release"; "a device change after Stop starts nothing"; "a tone with no ended event ends after 2 seconds"; "only the failed kind reports, with the error name".

Static, headers and policy:

- **Criterion 23.** `frontend/scripts/eslint-rules.test.ts`: one failing case per name of D16 (as a global, on `window`, `globalThis` and `self`, and through computed and template-literal access), "getUserMedia is refused outside mediaCapture.ts", "getUserMedia is allowed in mediaCapture.ts", "another end-to-end spec cannot import synthetic-media", "the language spec cannot import synthetic-media", "a fake media option outside the fixture is refused".
- **Criterion 24.** `frontend/scripts/security-headers.test.ts` › "the page headers send no Permissions-Policy and no extra media source" (exact header keys; `media-src 'self'`; no `blob:`, `mediastream:`, `*` or `'unsafe-inline'`); `frontend/e2e/api-contracts.spec.ts` › "the deployment's lesson page sends no Permissions-Policy".
- **Criterion 25.** `git grep -n "item 17" docs/decisions/0009-owner-approved-exceptions-and-visibility.md AGENTS.md docs/threat-model.md` finds the item, the Testing sentence and T-41; `git grep -n "Camera and microphone ↔ the OVC document" docs/threat-model.md` finds boundary 12; `git grep -n "FR-5.7" docs/requirements/functional.md` finds the requirement; `git grep -n "keeps .self. for camera and microphone" knowledge/reviews/slice-7-known-limitations.md` finds the amendment.
- **Criterion 26.** Every existing `lesson-room.spec.ts`, `lesson.spec.ts`, `meeting-room.spec.ts`, `LessonRoom.test.tsx`, `LessonPage.test.tsx`, `JoinControl.test.tsx` and `roomState.test.ts` test passes unchanged or with updated locators only; no assertion removed or loosened.
- **Criterion 27.** `check:bundle` passes with the entry at most 184.0 KB, quoted against the base run.
- **Criterion 28.** The change run passes every CI job; the rendered-screen review section and the manual local check are in the readiness report.

**Mapping to the umbrella's named tests (`redesign.md:295`):** "preview stops after navigation and late permission" → criterion 10 (navigation, real browser) and criterion 21's first test (late permission, controlled capture); "preview denial permits authorized fallback" → criterion 20's second test; "lobby cannot bypass tutor gate" → criterion 15, with its second test at the API. The no-media-request and zero-`RTCPeerConnection` assertions → criteria 3 and 23; the per-transition ended-track assertions → criteria 5–12, 14, 21, 22.

**Focus (each its own test, `toBeFocused` in Playwright, `document.activeElement` in component tests; earlier actions in Arrange):** "lesson lobby › Check devices keeps focus while the preview starts"; "lesson lobby › Stop device check keeps focus on the same button"; "lesson lobby › Join after a device check focuses Open again"; "lesson lobby › Join embedded after a device check focuses the room frame"; "lesson lobby refusals › a refusal keeps focus on Check again" (`@permission-refusal`); "lesson lobby refusals › opening the help keeps focus on its summary" (`@permission-refusal`); component: "removing the focused camera choice moves focus to the device-check button", "a camera switched off keeps focus on its switch", and criterion 21's Stop-while-prompt and choosing-another-camera tests. Route entry keeps the existing heading focus.

**Real-browser evidence matrix:** Chromium and Firefox run the `@synthetic-media` tests where the research note confirms support, less the tags it excludes per engine; Firefox skips `@permission-change`; WebKit runs only the untagged tests (criterion 1, criterion 15's API test and criterion 19). Late grant after leaving, real `pagehide` with the back-forward cache, the hidden page, the audio context's closing, headless audio where the note shows it silent, refusals where the note shows the prompt skipped, and WebKit are proved by criteria 21–22 and the manual local check, and listed as `unverified` in automation. Manual checklist (Chrome, Firefox and Safari on macOS, Safari on iPhone): live preview, selects, level, test sound, refusal and recovery, Join after the check, the camera indicator off after Join and after switching tabs, and on iPhone and Safari with the lesson already open in another tab, that the check's effect on that tab's camera matches the other-tab note.

## Lint and type traps the implementation avoids

- Explicit return types on every function, callbacks passed as object properties included.
- No unnecessary optional chains or conditions; optional chains where they apply; support checks with `in`, never `=== undefined` on non-optional DOM properties, and evaluated in the click handler, not at render.
- With `exactOptionalPropertyTypes`, optional props are omitted, never passed `undefined`.
- No Testing Library `exact`; no two identical `expectFailure` entries in one test; Tailwind classes never glued to `${` (as `df5c181c` enforces).
- jsdom has neither `showModal` nor `getUserMedia`, `MediaStream`, `srcObject` playback or `AudioContext`, and `src/**/*.test.ts` runs in node: the controller is DOM-free, the adapter returns OVC-owned `CapturedTrack` values and attaches through `attach(video) → detach`, the video element uses `autoPlay muted playsInline` and no code awaits `play()` (an adapter `play()` would catch `AbortError`), the meter's frames come from an injected frame scheduler, and the tone's bound from the injected `Scheduler`.
- React sets `muted` as a property, not an attribute, so tests read `video.muted` through `evaluate`, never through an attribute selector.
- Component tests render a route their test router registers.
- `fakeMediaCapture.ts` uses hand-written classes (`vi` is refused), is listed in the `src/` block's ignores beside `src/lib/api/fakeTransport.ts`, and production code cannot import it (`**/fake*`).
- New lint restrictions go into the shared arrays, never a new block that would replace the existing options; a block's override repeats the full option list.
- No comments, `any`, `Reflect` or lint directives.

## Files and order of work

1. Research note on synthetic media (pages are data; no OVC data in searches).
2. Documents: FR-5.7, ADR-0009 item 17, `AGENTS.md`, threat model, specifications, development guide, legal outline, slice 7 known-limitation amendment.
3. `frontend/src/features/schedule/mediaCapture.ts`, `fakeMediaCapture.ts`, `mediaPreview.ts`, `mediaPreview.test.ts`.
4. `frontend/src/features/schedule/LessonLobby.tsx`, `lobbyTexts.ts`, `LessonLobby.test.tsx`; `LessonRoom.tsx` (panel slot, entry passed in); `LessonPage.tsx` (hook, memoized wrapped entry for Join and Restart).
5. `frontend/eslint.config.ts` (shared arrays, `forbiddenCaptureSyntax`, the `mediaCapture.ts` block, the fixture import block and its lobby override, the option-literal ban and its fixture override, the fake's ignore), `frontend/scripts/eslint-rules.test.ts`, `frontend/scripts/security-headers.test.ts`.
6. `frontend/e2e/synthetic-media.ts`, `lesson-lobby.spec.ts`, `lesson-lobby-refusals.spec.ts`, `api-contracts.spec.ts`; `frontend/playwright.config.ts` (`grepInvert` for the four tags).
7. Rendered-screen review in a coordinator slot; fixes; manual checklist for the owner.
8. Commit, push in the allowed form, `change` dispatch of every CI job; readiness reviewers; merge gate by the coordinator.

## Change checks

Every CI job as a `change` dispatch: `frontend/` source, `frontend/e2e/`, the Playwright and ESLint configurations (`docs/development.md:183`, `:188`) need `frontend-checks`, all 12 `e2e` shards and the test-control backend tests; `AGENTS.md`, ADR-0009 and `docs/requirements/` are in no specific row, so the full list applies (`:174`), which also covers the documentation checks and Gitleaks.

## Rendered-screen review

Local stack through `tools/dev-env.sh`, synthetic accounts and lessons, built-in browser, Russian (English for overflow), light and dark, tutor and student, 1280, 800 and 360 px, plus 1023/1024 and 1279/1280 and 320 px reflow and 200 % text where layout changes. The agent never answers a permission prompt with Allow.

| Screen and state | Roles |
|---|---|
| Room opens at; waiting for the tutor; Join; Rejoin with the other-tab note — panel idle | both, as applicable |
| Prompt open (status and Stop); refused with help open and closed; unsupported where producible | both |
| Join pending, in another tab, embedded (test room) after the panel | both |
| Ended, cancelled, not found, refused out of scope (panel gone) | both |
| Long lesson title; materials empty and filled | both |

The live preview, the selects with labels and the level meter are checked by the owner in the manual local check and stay unverified until he does. Skill: `ui-design-review:ui-review` locally, or `design:design-critique` with `design:accessibility-review`. Screenshots stay in the session's scratch folder, never committed; no remote design connector; every started process stops after the review.

## Bundle

Entry budget 184.0 KB, never raised. Expected entry change about 0 KB: the panel, controller, adapter and texts load only with the lazy lesson page; no global text is added. The lesson chunk grows by an estimated 4–8 KB gzip (estimate). The base figure is re-measured in the branch's base run; if the entry grows by more than 0.2 KB, the eager import is found and removed.

## E2E cost

An estimate. New Playwright tests: 21 in `lesson-lobby.spec.ts` (criteria 1–19 with 4 and 15 doubled) plus 4 focus tests, and 3 in the refusals suite plus 2 focus tests: 30 in all, 3 of them untagged. On Chromium all 30 run. On Firefox 29 run at most (less 1 `@permission-change`), and 23 at least if the research note also excludes the 4 `@permission-refusal` and the 2 `@headless-audio` tests there. On WebKit the 3 untagged tests run. Total about 56–62 test runs. At an estimated 10–15 s each with seeding, that is about 560–930 s of test time, plus about 5 s for each extra worker the fixture's launch options start. Spread over the 12 `e2e` shards, about 47–78 s per shard on average; worst case, if one shard drew all Chromium lobby tests with one worker, about 450 s added to that shard. The `change` run's per-shard times are quoted in the readiness report and the execution time in the merge report; by ADR-0026's rules (`0026-github-hosting-and-ci.md:70`) a passing run merges without an owner question, at or above the limit too, and a run at or above the limit is listed as such.

## Known limitations (rows, sub-slice `UI`)

- Synthetic media cannot hold a prompt open, restore from the back-forward cache deterministically or, in some engines, play headless audio or refuse a withheld grant: late grant, `pagehide`, the hidden page and audio release are proved by the controlled capture and the injected visibility source (minor, accepted by item 17).
- The controlled `MediaCapture` has no contract test shared with the browser adapter (minor; T-41 residual).
- The fixture's suite scope rests on lint rules for its import and option literals, and on review (minor; T-41 residual).
- WebKit runs no device test and Firefox no grant-change test; Safari and iPhone are a manual local check (minor).
- Loss of access is not pushed to an open lesson page; the preview stops at the refused join or the `not_found` refetch (informational).
- Live BigBlueButton media is not proven by local synthetic tests (informational, carried to remote activation with the existing slice 7 items).
- The existing slice 7 `Permissions-Policy` item stays carried to remote activation, amended to keep `self`.

`rerun`, `after-fix`, `fallback` and `harness` rows are written only for events that happen, with their evidence.

## Risks

- **Pop-up blocking:** anything awaited before the pre-open breaks the tab; D8 keeps the release synchronous.
- **Phones and other tabs:** a held camera can block the room's capture in the new tab, and a new check can take the camera from a room open in another tab; release before Join, the hidden-page stop and the other-tab note are the controls; Safari behaviour is checked manually.
- **Late promises and audio:** a late capture or `resume()` could re-light devices or sound; D6, D11, D12 and criteria 21–22.
- **Join remount:** a panel inserted as a parent would remount Join or the frame; D9 and criterion 18.
- **Policy drift:** synthetic options leaking into other suites; the lint rules, the closed option list in item 17 and review.
- **Script injection:** a persistent grant lets injected script capture camera and microphone; `script-src 'self'` and the capture indicator are the controls.
- **Unverified engine facts:** the research note may show an engine cannot grant, deny or play audio as planned; the tags absorb it, and a changed criterion goes back to the owner.
- **Headless audio:** a silent audio device could stall the tone; D12's 2-second end bounds it.
- **E2E time:** separate workers cost start-up time; reported, not asked.
- **Public CI artefacts:** only synthetic devices and data appear in traces.
