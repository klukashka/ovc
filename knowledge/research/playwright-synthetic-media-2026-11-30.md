# Playwright synthetic media support (checked 2026-11-30)

Status: agent research record, checked 2026-11-30 from primary sources only; decides nothing. Browser builds and Playwright behaviour change with every release, so recheck before relying on any row. Answers the questions of the lesson-lobby plan `knowledge/plans/r9-lesson-lobby.md` (D17 options, D18 engine tags) for the Playwright version pinned in `frontend/package.json`, `@playwright/test` 1.63.0. No test or browser was run; nothing here was observed in a running browser.

Conventions: every fact carries its source number from the list at the end; all sources were read on 2026-11-30. **Inferred** marks a conclusion drawn from source code or from an adjacent test rather than a direct statement. **Unverified** marks a fact no primary source confirmed, with what would settle it. "Probe" means a short Playwright test that only records the behaviour, run once as a CI `change` dispatch on the `ubuntu-24.04` runner that the gate uses.

## Baseline

- Playwright 1.63 ships Chromium 153.0.8010.12 (revision 1243, also for `chromium-headless-shell`), Firefox 155.0 (revision 1543) and WebKit 26.6 (revision 2359) [1][2].
- Since Playwright 1.57, headed Chromium runs the `chrome` build and headless Chromium runs `chrome-headless-shell` [1]. OVC's CI runs Playwright headless on `ubuntu-24.04` (repository fact, `.github/workflows/`).
- `grantPermissions` lists `camera` and `microphone` among permissions that "may be supported by some browsers" and warns that support differs between browsers and versions [3].
- `page.evaluate` is marked as a user gesture in the browser, as an `onclick` handler is (maintainer comment) [14]. A test that starts capture or audio from `page.evaluate` therefore has user activation; one that starts it from a click on the page also has it.

## Per-engine answers

| Question | Chromium 153 | Firefox 155 | WebKit 26.6 |
|---|---|---|---|
| 1. D17 option honoured; video and audio tracks | `--use-fake-device-for-media-stream` replaces camera and microphone [4]; one fake video device by default, named `fake_device_0` [5]. Tracks in 1.63's headless shell: inferred yes, unverified (no Playwright test covers it) | `media.navigator.streams.fake` makes enumeration choose fake devices [8]. Video and audio tracks: unverified in a primary source | D17 names no WebKit option and none is needed: since WebKit r2332 the build returns deterministic mock capture streams gated on the grant [11]; Playwright's own test asserts one live audio and one live video track [12] |
| 2. `grantPermissions(['camera', 'microphone'])` | Works: mapped to `videoCapture` and `audioCapture` through `Browser.grantPermissions`; `clearPermissions` sends `Browser.resetPermissions` [6] | Throws `Unknown permission: camera`: Playwright's Firefox map has no camera or microphone entry [7] | Works since Playwright PR #41836 (merged 2026-07-17, in 1.63's WebKit 2359): mapped through `Emulation.grantPermissions`, cleared by `Emulation.resetPermissions` [11][13] |
| 3. getUserMedia without a grant; headless | Headless shell leaves every permission at "ask" because prompts are treated as closed [9]; inferred rejection with `NotAllowedError`, exact error unverified. Headed `chrome`: a pending prompt, unverified | Inferred pending prompt: the preference alone does not skip the prompt in current Firefox source (only a page's `fake: true` constraint or `media.navigator.permission.disabled` does) [8], and the browser's prompt auto-allows only a stored site "allow" [10]; nothing answers it headless. An older Firefox bug describes the preference skipping permissions [15]; which holds in 155 is unverified | Rejects with `NotAllowedError`; a camera-only grant rejects an audio request with `NotAllowedError` [12]. Covered by Playwright's tests, which run headless in its CI |
| 4. Headless `AudioContext` runs; tone fires `ended` | Starts `suspended` without user activation [12a]; media element playback advances headless (Playwright's `should play audio` runs for Chromium) [12a]. Running context and `ended`: inferred yes, unverified | Linux Web Audio needs a running PulseAudio service (maintainer, 2022) [16]; whether `ubuntu-24.04` with `playwright install --with-deps` has one: unverified. Playwright's Firefox build also mis-handles autoplay (blocked on upstream) [17]. `ended`: unverified | Starts `suspended` or `interrupted` without a gesture since the 1.50 fix [12a][14]; `should play audio` is skipped on hosted macOS 15 and Windows, runs on Linux [12a]. `ended`: unverified |
| 5. Labels and `enumerateDevices` after a grant | Default video label `fake_device_0` [5]; labels through `enumerateDevices` after a grant: unverified | Unverified | Unverified: Playwright's tests check track kinds only, no labels or `enumerateDevices` [12] |
| 6. Permission changed while a stream is open | Grant and reset can be called mid-test [6]; a new request after reset presumably refused as in row 3; the open track's fate: unverified | Not possible from a test: no context grant API [7]; only launch preferences | `clearPermissions` after a grant makes the next request reject with `NotAllowedError` [12]; Playwright's test stops its tracks before clearing, so the open track's fate is unverified |

### Platform limits for WebKit mock capture

Playwright skips its WebKit capture tests on Windows and on "frozen" WebKit: Debian 11, Ubuntu 20.04 and macOS before 15 [12][13]. OVC's CI (`ubuntu-24.04`) and a macOS 15 or later laptop are outside those limits.

## What would settle the unverified rows

One probe spec, run once per engine as a CI `change` dispatch, that records without asserting:

- Chromium with the D17 flag and a grant: track kinds, `readyState`, `enumerateDevices` kinds and labels; without a grant: the rejection's `name`.
- Firefox with `media.navigator.streams.fake` alone: whether getUserMedia settles within a deadline; with `media.navigator.permission.disabled` added: track kinds and labels.
- Each engine: `AudioContext.state` after `resume()` from a click, and whether an `OscillatorNode` started with `stop(t + 0.2)` fires `ended` within a deadline.
- Chromium and WebKit: with a stream open, `clearPermissions`, then each track's `readyState` and any `ended` event.

## What this means for the plan's tags

- **`@synthetic-media`**: runs on Chromium. On Firefox it can run only in the granted suite with `media.navigator.permission.disabled`, because the context grant throws there [7]; the fixture must not call `grantPermissions` with camera or microphone on Firefox. On WebKit, 1.63 gives mock devices behind the context grant with no launch option [11][12], so the plan's exclusion of WebKit is not forced by the engine; keeping it is a choice, and including WebKit needs no new option under ADR-0009 item 17 but does need the item's wording to name WebKit's built-in mock capture.
- **`@permission-change`**: exclude on Firefox (no grant API) [7]. Chromium and WebKit accept grant and clear mid-test [6][12]; a test that asserts an already open track ends after a change is unverified on both, so exclude it everywhere unless the probe shows the track ends; a test that asserts only the next request is refused can run on WebKit [12] and, by inference, on Chromium.
- **`@permission-refusal`**: exclude on Firefox, whose prompt is left pending, not refused (inferred) [8][10]; producing a refusal there would need a preference ADR-0009 item 17 does not allow, such as `permissions.default.camera`. WebKit refuses with `NotAllowedError` [12]; headless Chromium refuses by inference [9].
- **`@headless-audio`** and any test that waits for a tone's `ended`: exclude on Firefox (PulseAudio dependency on Linux, unverified on the runner) [16][17]. On Chromium and WebKit it is unverified; run it only after the probe shows `ended` firing, otherwise exclude it there too. Start audio only after a click or from `page.evaluate`, since every engine starts a context created without a gesture suspended [12a][14].

## Sources (all checked 2026-11-30)

1. Playwright release notes (1.57 headless shell; 1.63 browser versions): https://playwright.dev/docs/release-notes
2. Playwright 1.63.0 `browsers.json`: https://raw.githubusercontent.com/microsoft/playwright/v1.63.0/packages/playwright-core/browsers.json
3. Playwright `BrowserContext.grantPermissions`: https://playwright.dev/docs/api/class-browsercontext#browser-context-grant-permissions
4. Chromium `media/base/media_switches.cc` (`kUseFakeDeviceForMediaStream`): https://chromium.googlesource.com/chromium/src/+/main/media/base/media_switches.cc
5. Chromium `media/capture/video/fake_video_capture_device_factory.cc` (device name, default count, options): https://chromium.googlesource.com/chromium/src/+/main/media/capture/video/fake_video_capture_device_factory.cc
6. Playwright 1.63.0 `crBrowser.ts` (permission map, grant and reset): https://raw.githubusercontent.com/microsoft/playwright/v1.63.0/packages/playwright-core/src/server/chromium/crBrowser.ts
7. Playwright 1.63.0 `ffBrowser.ts` (permission map, unknown-permission error, no media preferences): https://raw.githubusercontent.com/microsoft/playwright/v1.63.0/packages/playwright-core/src/server/firefox/ffBrowser.ts
8. Firefox `dom/media/MediaManager.cpp` (main; `askPermission`, `hasOnlyForcedFakes`, `fakeByPref`): https://raw.githubusercontent.com/mozilla-firefox/firefox/main/dom/media/MediaManager.cpp
9. Chromium `headless/lib/browser/headless_permission_manager.cc` (main): https://raw.githubusercontent.com/chromium/chromium/main/headless/lib/browser/headless_permission_manager.cc
10. Firefox `browser/actors/WebRTCParent.sys.mjs` (main; site permission allow and block, fake devices skip only the OS prompt): https://raw.githubusercontent.com/mozilla-firefox/firefox/main/browser/actors/WebRTCParent.sys.mjs
11. Playwright PR #41836 "feat(webkit): support camera and microphone permissions": https://github.com/microsoft/playwright/pull/41836 (closes https://github.com/microsoft/playwright/issues/2973)
12. Playwright 1.63.0 `tests/library/permissions.spec.ts` (camera and microphone tests, WebKit only): https://raw.githubusercontent.com/microsoft/playwright/v1.63.0/tests/library/permissions.spec.ts
12a. Playwright 1.63.0 `tests/library/capabilities.spec.ts` (`should play audio`, `should not auto play audio`): https://raw.githubusercontent.com/microsoft/playwright/v1.63.0/tests/library/capabilities.spec.ts
13. Playwright 1.63.0 `wkPage.ts` and `tests/config/browserTest.ts` (`isFrozenWebkit`): https://raw.githubusercontent.com/microsoft/playwright/v1.63.0/packages/playwright-core/src/server/webkit/wkPage.ts, https://raw.githubusercontent.com/microsoft/playwright/v1.63.0/tests/config/browserTest.ts
14. Playwright issue #33590 (maintainer: `page.evaluate` is a user gesture; WebKit autoplay fix): https://github.com/microsoft/playwright/issues/33590
15. Mozilla bug 1730163 (fake streams and permission defaults, Firefox 92 era, open): https://bugzilla.mozilla.org/show_bug.cgi?id=1730163
16. Playwright issue #18206 (maintainer: Firefox Web Audio on Linux needs PulseAudio): https://github.com/microsoft/playwright/issues/18206
17. Playwright issue #33868 (Firefox autoplay in Playwright's build, blocked on upstream, closed without a fix): https://github.com/microsoft/playwright/issues/33868

Related, read for context: Playwright issue #43563 (controllable fake microphone, closed as not planned on 2026-10-23; maintainer: no public API for per-page microphone audio) https://github.com/microsoft/playwright/issues/43563; issue #20563 (maintainer, 2023: no device faking in Playwright) https://github.com/microsoft/playwright/issues/20563; issue #28430 (WebKit camera preset, closed as not planned on 2026-05-08, superseded by PR #41836) https://github.com/microsoft/playwright/issues/28430.

## Observed in CI (2026-11-30)

- In the change run <https://github.com/klukashka/ovc/actions/runs/46439179801> on GitHub-hosted `ubuntu-24.04` with Playwright 1.63.0, Chromium in Playwright's default headless shell with `--use-fake-device-for-media-stream` answered `getUserMedia` with `NotSupportedError` in every lobby test, both after `grantPermissions(['camera', 'microphone'])` and with the grant withheld. The row on question 3 for Chromium is settled for the headless shell: capture is not supported there at all.
- In the same run Firefox 155 with `media.navigator.streams.fake` and, in the granted suite, `media.navigator.permission.disabled` started the preview with a live audio and a live video track.
- Following the owner's decision of 2026-11-30, the lobby suites run Chromium on the full Chromium build in new headless mode (`channel: 'chromium'`). In the change run <https://github.com/klukashka/ovc/actions/runs/46442326939> on the same runner image every lobby test that Chromium runs passed: with `grantPermissions(['camera', 'microphone'])` the preview started with live tracks, and with the grant withheld the refusals suite's tests passed, so capture was refused with an error the check maps to the denied state (`NotAllowedError` or `SecurityError`).
