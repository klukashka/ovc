# External sign-in and account linking

Checked 2026-12-15. Provider choices and product interfaces may change.

| Product and source | Observed flow | OVC decision |
|---|---|---|
| [GitLab OmniAuth](https://docs.gitlab.com/integration/omniauth/) | Configured providers appear on the sign-in page. The guided flow asks an existing user to sign in and authorize the link. | Show configured providers next to local sign-in. Identify the OVC profile when asking for confirmation. |
| [Atlassian Account](https://support.atlassian.com/atlassian-account/docs/log-in-with-a-third-party-account/) | The user selects a service on the common login page and authenticates there. | Label each service and group the additional VK ID choices under one entry. |
| [GitHub account authentication](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/about-authentication-to-github) | Social login can create an account, and a password can be added for recovery. | Keep the OVC password optional at sign-up. Confirm the OVC email and collect the role and consent before first sign-in. |

The local preview approved by the owner showed named buttons with horizontally centred marks, a choice between a new and existing profile, email confirmation and explicit linking. Logos are served locally.
