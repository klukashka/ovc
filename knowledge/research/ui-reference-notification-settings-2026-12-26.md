# References for notification settings and browser installation

Checked on 2026-12-26 using public vendor documentation. Scope: adding a device notification section to the existing OVC Notifications settings and explaining installation on supported devices.

| Product | Observed pattern | Application to OVC |
|---|---|---|
| Google Calendar | Settings has a Notifications group and lets the user select desktop notifications. Browser permission is a separate requirement. [Google Calendar Help](https://support.google.com/calendar/answer/37242?co=GENIE.Platform%3DDesktop&hl=en) | Place the explicit device action alongside notification preferences. Explain the browser-denied state at the control. |
| Slack | Notification preferences distinguish desktop, mobile and email. Mobile has its own notification switch. [Slack Help](https://slack.com/help/articles/201355156-Configure-Your-Slack-notifications) | Label the push switch as applying to this device. Keep email preferences separately adjustable. |
| Outlook.com | Settings puts notification controls in sections and lets the user turn them off. Calendar reminders and mail are described separately. [Microsoft Support](https://support.microsoft.com/en-au/outlook/mail-and-calendar-notifications-in-outlook-com) | Give device notifications a named section, with the off action in the same place. OVC uses fixed, privacy-preserving notification text. |

The OVC settings section also needs an iOS/iPadOS Home Screen guide. WebKit documents that permission for Home Screen Web Push is requested in response to direct interaction. A stable manifest `id` supports the installed app identity. [WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

Browser-managed installation with `display: standalone` supports a dedicated app window. Chrome and Edge provide browser installation on supported desktop systems. Safari provides Add to Dock from macOS Sonoma; its standalone app has its own browser data and settings. These are capability references. The OVC acceptance matrix needs its own installed-window and conferencing results. [MDN](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable), [Apple Support](https://support.apple.com/en-gb/104996)
