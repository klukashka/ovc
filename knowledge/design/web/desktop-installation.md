# Install OVC on a computer

Open OVC in Chrome on Windows, macOS or Linux, or in Edge on Windows. Use the install command in the browser's address bar or menu and confirm. Open OVC from the shortcut your system creates. Sign in as usual in the OVC window.

Open the lesson from Schedule. The lesson opens the BigBlueButton room in a separate tab. Allow the camera and microphone when you want to use them. Return to the OVC window to see the schedule again.

Close and reopen OVC to load the current version. Use **Sign out** before leaving a shared computer. You can still open the OVC address in a browser tab.

## Serving and verification

Serve `/manifest.webmanifest` as `application/manifest+json` and the declared PNG icons as `image/png` from the OVC origin. Permit that origin in `manifest-src`. Keep the manifest identity, start URL and scope at `/`. The private rehearsal accepts the manifest at this exact build path and serves it with the same MIME type and origin policy. Its assembly and pinned Nginx profile were included in the desktop PWA change by the owner on 2026-12-26. The shell uses normal HTTPS navigation and the existing session flow. Installation registers no service worker, asks for no push permission and adds no app-managed storage.

The [desktop acceptance plan](../../plans/desktop-pwa-and-web-push.md#desktop-installation) lists the installed-window checks. The manual Safari conferencing requirement and separate-tab behavior are governed by [ADR-0033](../../../docs/decisions/0033-free-beta-exceptions.md#video-lessons-in-the-free-beta).
