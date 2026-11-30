# BigBlueButton live captions and speech recognition (checked 2026-11-30)

Status: agent research record, checked 2026-11-30 from primary sources only; decides nothing, and statements marked **Inferred** are the note's own reasoning. Settings change between BigBlueButton releases, so recheck on the deployed version before relying on any row. The requirement it supports is in the [video specification](../specs/realtime-and-video.md#speech-recognition) and T-18 of the [threat model](../../docs/threat-model.md). The [room theming research](bigbluebutton-theming-2026-11-30.md) first recorded the `speechProcessing` default in its client external hosts row.

Conventions: every fact carries its source number from the list at the end. **Read from source** marks a fact read in the repository's code, not stated in documentation. Every fact is **unverified live**: no remote BigBlueButton host exists yet, so the slice 7 probe confirms each one ([open probe items](bigbluebutton-2026-10-20.md#open-probe-items-for-slice-7)).

## Browser speech recognition

- Since 4.0.1, the client setting `public.app.audioCaptions.speechProcessing` in `settings.yml` decides where browser (WebSpeech) live captions are transcribed [1][2].
- Its values are `cloud`, `auto` and `local`; the default is `cloud` [1].
  - `cloud` leaves the choice to the browser, as before 4.0.1. Under it, Chrome sends the audio to Google's speech recognition servers unless an on-device language pack is installed [1]. **Inferred:** other browsers' server-based recognition goes to their vendor's service; no source states it.
  - `auto` transcribes on the device and falls back to the browser's recognition service for a language the device cannot transcribe. The client then tells the user that the audio may be sent [1].
  - `local` always transcribes on the device and never sends the audio to a recognition service. Browsers without on-device recognition show captions as unsupported. On-device recognition needs desktop Chrome 139 or later [1].
- Only the transcribed text reaches BigBlueButton, whatever the setting [1].
- **Inferred:** speech sent to a browser vendor's recognition service is personal data processed outside Russia, which [ADR-0008](../../docs/decisions/0008-hosting-and-data-residency.md) rules out. So `cloud` and `auto` are both unacceptable for OVC.

## Turning live captions off

- **Per meeting.** The `create` parameter `disabledFeatures` takes the value `liveTranscription`, which disables automatic transcription. `liveTranscription` was added in 2.6 [3]. `captions` is no longer a valid value in 4.0 and has had no effect since 3.0 [1][3].
- **Override parameters.** `disabledFeaturesExclude` (added in 2.6.9) re-enables listed features for one meeting [3].
- **Client gate (read from source).** The client gates audio captions with `useIsLiveTranscriptionEnabled`. It returns true only when `liveTranscription` is absent from the meeting's disabled features and `public.app.audioCaptions.enabled` is true. The function is the same on the `v3.0.x-release` and `v4.0.x-release` branches [4]. Browser captions are one of the audio caption providers, so a meeting created with `disabledFeatures=liveTranscription` should show none. Whether every start path of captions goes through this gate is unverified.
- **Server-wide.** `public.app.audioCaptions.enabled: false` in `settings.yml` turns off the same gate for every meeting [4]. The customization page's setup steps add `enabled: true`, which suggests captions are off until enabled, but no page states the default [5].

## Paths that can change the settings

- **`clientSettingsOverride`.** This `create` `POST` module overrides `settings.yml` values for one meeting. It needs `allowOverrideClientSettingsOnCreateCall` in `bbb-web.properties`, and the `POST` body is not covered by the checksum [3].
- **`clientSettingsOverrideJsonUrl`.** This checksummed `create` parameter overrides `settings.yml` values from a JSON address and needs no server setting [3].
- **`userdata-bbb_transcription_provider`.** This `join` parameter overrides `public.app.audioCaptions.provider` for one user. The default is `webspeech`; server-side providers include `gladia` and `vosk` [3].
- **Server-side transcription.** Server-side transcription runs through `bbb-transcription-controller`. Its Gladia provider needs the package installed, the provider set to `gladia` and a Gladia API key; it is not enabled by default [5]. **Inferred:** Gladia is a cloud service that needs an external API key, and OVC has assessed no Russian residency for it.

## Known limitations

- Local settings on a BigBlueButton host may live in override files rather than in the shipped `settings.yml` and `bbb-web.properties`; the probe checks the effective values, and which files hold them is not established here.
- The `disabledFeatures` value list and the customization page's audio captions section were read partly through extracted summaries. The last part of the API page, about a third, was not reviewed, so a later `create` or `join` parameter about transcription may be missing here.
- The v4.0.1 release page shows "29 Oct" without a year.
- The documentation covers the 4.0 line, not one patch tag.

## Sources

All read on 2026-11-30.

1. BigBlueButton documentation, "What's new": sections "Live captions transcribed on the user's device" and "Other removed configuration". https://docs.bigbluebutton.org/new-features/
2. BigBlueButton release v4.0.1 notes, which add a `speechProcessing` setting to keep live transcription on the speaker's device (#26179). https://github.com/bigbluebutton/bigbluebutton/releases/tag/v4.0.1
3. BigBlueButton API reference: `create` (`disabledFeatures`, `disabledFeaturesExclude`, `clientSettingsOverride`, `clientSettingsOverrideJsonUrl`) and `join` (`userdata-bbb_transcription_provider`). https://docs.bigbluebutton.org/development/api/
4. BigBlueButton repository, `bigbluebutton-html5/imports/ui/services/features/index.js` on the `v3.0.x-release` and `v4.0.x-release` branches. https://github.com/bigbluebutton/bigbluebutton
5. BigBlueButton documentation, "Customize". https://docs.bigbluebutton.org/administration/customize/
