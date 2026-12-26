# Web Push service hosts

Documentation checked on 2026-12-26. This review made no browser subscriptions and sent no notifications. Host rules are part of the synthetic Web Push contract. Actual interoperability is pending the separate D59 check in the [slice 10 plan](../plans/slice-10.md#web-push-104-detailed-in-revision-6).

| Service enum | Host rule | Evidence and limits |
|---|---|---|
| `google` | Exact `fcm.googleapis.com` | The Google web push overview shows this endpoint in a standard browser subscription. [Google documentation](https://web.dev/articles/push-notifications-overview) |
| `mozilla` | Exact `updates.push.services.mozilla.com` | Google's server codelab documents this prefix for Firefox. A Mozilla service discussion confirms this host and notes hypothetical future alternatives. Those alternatives need their own evidence and review. [Server codelab](https://web.dev/articles/push-notifications-server-codelab), [Mozilla Bugzilla](https://bugzilla.mozilla.org/show_bug.cgi?id=1219850) |
| `apple` | Exact `web.push.apple.com` | Apple documents the `*.push.apple.com` family. A published example shows the exact browser endpoint. OVC starts with that exact host. [Apple Developer](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers), [observed example](https://pqvst.com/2023/11/21/web-push-notifications/) |
| `microsoft` | A subdomain under `notify.windows.com` with a dot boundary | Microsoft documents that WNS channel subdomains can vary. This establishes the WNS host boundary. Standard Web Push delivery from Edge remains unverified. [Microsoft Learn](https://learn.microsoft.com/en-us/windows/apps/design/shell/tiles-and-notifications/windows-push-notification-services--wns--overview) |

The API and worker use the same HTTPS endpoint validator. The worker also checks the port and IP address at dial time and refuses redirects. A provider host change requires a reviewed code change and an updated source in this record. Synthetic delivery targets only the test-owned TLS peer through the test constructor.
