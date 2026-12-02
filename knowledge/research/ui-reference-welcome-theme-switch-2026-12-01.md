# Theme switch on the public Welcome page: reference study, checked 2026-12-01

Status: agent research, checked 2026-12-01 from public sources; decides nothing. Product behavior is volatile; recheck before relying on it. Supplies the reference study that the AGENTS.md UI work rule requires for a change that adds a light and dark theme switch to the public Welcome page. "FP" marks a first-party source, "TP" a third-party one; "page markup" means the site's own served HTML or script, read for the control's labels and storage; numbers refer to the source list at the end.

## Scope and OVC baseline

The owner asked for a theme switch on the public Welcome page at `/` (built by `knowledge/plans/r10-welcome.md`), which today has none; row R12 of the [interface rework plan](../plans/ui-rework.md#7-changes-in-order), added by its revision 23, records the request.

How OVC handles the theme today:

- **Preference:** `light`, `dark` or `system`, where `system` follows `prefers-color-scheme`, applied before first paint ([tokens: theme selection](../design/web/tokens.md#theme-selection)).
- **Signed in:** chosen on Settings, Account, saved together with language and timezone by Account's Save ([pages](../design/web/pages.md)); `ProfilePatch` of the API accepts `theme`.
- **Before first paint:** `frontend/public/theme-init.js` reads `ovc.theme` from `localStorage`; `light` or `dark` is applied, anything else falls back to the system scheme, and `data-theme-preference` records the choice.
- **At sign-in and on each account load:** `applyAccountPreferences` in `frontend/src/app/accountPreferences.ts` writes the account's theme to `ovc.theme` and applies it; `followSystemTheme` follows system changes while the preference is `system`. Nothing clears `ovc.theme` at sign-out, so a signed-out visitor sees the theme of the last account used in that browser, else the system scheme.
- **Public frame:** `frontend/src/components/frame/PublicFrame.tsx` wraps Welcome, Sign in, Sign up, the password reset, email confirmation, unsubscribe and invitation pages, the legal pages and the signed-out not-found page. Its header holds the OVC name, a `LanguageSwitch` (a segmented group labelled by `language.label`), then Sign in and Sign up for anonymous visitors, or Sign out when signed in. Signed in, a language choice is also sent as `PATCH /api/v1/users/me`; signed out it is only local. Language is therefore the precedent: chosen locally while signed out, overridden by the account's value at sign-in.

### Candidate OVC layout (coordinator's static mockup)

A static mockup made for the owner, not a specification, at `backend/tmp/mockup/ovc-updates.html` in the main checkout (untracked, read 2026-12-01), tab "Welcome":

- the header row holds "OVC" on the left and, on the right, a segmented language control (Русский / English), a segmented theme control with two segments, "☾ Тёмная" and "☀ Светлая", then the Sign in and Sign up links;
- there is no system option, the glyphs are text characters, and nothing is drawn for phones or for persistence.

The two-segment control differs from the specified three-value preference; the owner's reaction should settle whether Welcome offers `system`.

## How the compared products solve it

### MDN Web Docs

- The page header holds a color theme control, labelled "Switch color theme", with the options OS default, Light and Dark [1].
- An inline script applies `localStorage` key `theme` before paint, defaulting to following the system ("light dark") [1].
- Placement: header. System option: yes, the default. Persistence when signed out: browser storage. Sign-in interaction: not observed.

### Tailwind CSS site

- The footer holds three buttons labelled "System theme", "Light theme" and "Dark theme" [2].
- An inline script reads `localStorage.currentTheme` before paint and otherwise follows `prefers-color-scheme` [2].
- Placement: footer. System option: yes. Persistence: browser storage. No accounts on the public site.

### Vercel

- The landing page's footer holds a theme control with "system", "light" and "dark" options [3].
- An inline script (the `next-themes` pattern) reads `localStorage` key `zeit-theme` with `system` as the default and listens to system changes [3].
- Placement: footer. System option: yes, default. Persistence: browser storage. Sign-in interaction: not observed (the dashboard has its own settings).

### React documentation (react.dev)

- The top navigation holds one icon button, "Use Dark Mode" or "Use Light Mode" [4].
- Until it is pressed the site follows `prefers-color-scheme`; pressing stores `theme` in `localStorage`, after which the system scheme is no longer followed and the interface offers no way back [4].
- Placement: header. System option: implicit default only. Persistence: browser storage.

### Telegram (telegram.org)

- The page header holds one toggle button, "Toggle light/dark theme" [5].
- The choice is stored in a cookie `stel_theme` for about a year on the parent domain, so it carries across telegram.org's subdomains, and the server renders `data-theme` on `<html>` [5, 6]. A first visit without the cookie was served the light theme [5].
- Placement: header. System option: none observed. Persistence: cookie, server-rendered.

### GitHub Docs and GitHub accounts

- On github.com the theme is an account setting: Settings, Appearance, "Theme mode" with a single theme or sync with the system (a day and a night theme) [7].
- GitHub Docs offers no switch in its page markup; its inline script reads the `color_mode` cookie, defaulting to `auto` (system), with light and dark themes [8]. A signed-in account's choice therefore reaches the public docs, and a signed-out visitor gets the system scheme.
- Placement: none on the public site. System option: yes. Sign-in interaction: the account preference governs public pages.

### Russian services checked without a switch

Yandex 360's landing page markup carries a dark-theme flag but no visible switch, and Skyeng's landing page markup showed no theme control (both 2026-12-01, page markup only, unverified in a browser) [9, 10].

## Comparison

| Product | Placement | Options | Default | Signed-out persistence | Sign-in interaction |
|---|---|---|---|---|---|
| MDN [1] | Header | OS default, Light, Dark | System | `localStorage` | Not observed |
| Tailwind CSS [2] | Footer | System, Light, Dark | System | `localStorage` | No accounts |
| Vercel [3] | Footer | System, Light, Dark | System | `localStorage` | Not observed |
| react.dev [4] | Header | One toggle | System until pressed | `localStorage` | No accounts |
| Telegram [5, 6] | Header | One toggle | Light | Cookie, about a year | Not observed |
| GitHub Docs [7, 8] | None | Account setting | System | Account cookie | Account governs |
| OVC today | None on public pages | Settings only | System | Last account's `ovc.theme` | Account overwrites at sign-in |
| OVC mockup | Header, after language | Dark, Light | Not drawn | Not drawn | Not drawn |

Patterns: documentation and developer sites put a three-way control (system, light, dark) with system as the default, in the header (MDN) or the footer (Tailwind, Vercel). Single toggles (react.dev, Telegram) drop the system option once used. Every site with a switch stores the signed-out choice in the browser only. None of the compared sites showed how a signed-out choice merges with an account preference; GitHub is the one where the account preference governs public pages.

## Options for OVC

### A. Three-way control in the public frame header, beside the language switch

- Same placement as the mockup and MDN, in `PublicFrame`, so Welcome, Sign in, Sign up and the legal pages all offer it, like the language switch.
- System, Light, Dark, matching the specified preference and the Settings field; icon segments with accessible names, or one "Theme" menu button, to keep the header within 320 px with the language switch and the two links (the header already wraps).
- Signed out: writes `ovc.theme` and applies it at once through the existing `data-theme` and `data-theme-preference`; `theme-init.js` already honors it on the next load, so no new storage and no network call.
- Signed in on a public page (the legal, token and invitation pages, which render in the public frame while signed in): either saves through `PATCH /api/v1/users/me` with `theme`, mirroring the language switch with its "not saved" alert, or is hidden. Saving immediately differs from Settings' save-based theme, which the R8 plan scoped out ("immediate theme saving").
- Focus stays on the pressed segment; no focus move.

### B. Footer of the Welcome page only

- Tailwind and Vercel precedent; leaves the header untouched and the phone header short.
- Less discoverable, which is the owner's complaint about the builder panel in another form; and only Welcome would have it, unlike the language switch.

### C. Single toggle (mockup's two segments, react.dev, Telegram)

- Simplest; but once used, the visitor can no longer return to following the system without clearing storage, and it disagrees with the three-value preference in Settings.

### Interaction with the signed-in preference

- **Account wins at sign-in** (today's behavior and the language precedent): the signed-out choice is local; `applyAccountPreferences` replaces it with the account's theme at sign-in. Simple and already implemented; a visitor who chose Dark before signing in sees the account's theme afterwards.
- **Seed at sign-up:** the signed-out choice would become the new account's initial theme. That needs the sign-up request to carry a theme, an API contract change outside a theme-switch change.
- **Sign-out:** the last account's theme stays in `ovc.theme`; on a shared computer the next visitor sees it until they switch. That is today's behavior and exposes only a display preference.

### Recommendation for the task plan

Option A with three values (System, Light, Dark) in the public frame header after the language switch, local only while signed out, the account winning at sign-in as today, and the control hidden or saving through `PATCH` on signed-in public pages as the owner chooses. Rendered review at 320 px and 1440 px in both themes with Russian texts.

## Open points for the task plan

- Two segments as drawn or three values as specified; row R12 of the interface rework plan already names light, dark and system.
- Icon segments, labelled segments or one menu button, given the 320 px header.
- Whether the control shows on signed-in public pages, and whether it saves there immediately.
- The Russian and English names of the control and its options, and whether they reuse the Settings texts.

## Unverified

- MDN, Tailwind, Vercel and react.dev behavior after a sign-in (where applicable); only the served markup was read, not a live session.
- Whether Yandex 360 and Skyeng render a switch from scripts not present in the served markup.
- github.com's own signed-out pages: its `robots.txt` was not read as clearly allowing the home page, so it is cited only through GitHub Docs.

## Sources

1. MDN Web Docs — home page, page markup (`mdn-color-theme`) — <https://developer.mozilla.org/en-US/> — FP — checked 2026-12-01 after `robots.txt`.
2. Tailwind CSS — home page, page markup — <https://tailwindcss.com/> — FP — checked 2026-12-01; `robots.txt` answered 404, read as no restriction.
3. Vercel — home page, page markup — <https://vercel.com/> — FP — checked 2026-12-01 after `robots.txt`.
4. React — react.dev home page, page markup — <https://react.dev/> — FP — checked 2026-12-01 after `robots.txt`.
5. Telegram — home page, page markup — <https://telegram.org/> — FP — checked 2026-12-01; `robots.txt` answered 404, read as no restriction.
6. Telegram — theme script — <https://telegram.org/js/main-theme.js> — FP — checked 2026-12-01.
7. GitHub Docs — Managing your theme settings — <https://docs.github.com/en/get-started/accessibility/managing-your-theme-settings> — FP — checked 2026-12-01 — signed-out visitors not mentioned.
8. GitHub Docs — home page, page markup (`color_mode`) — <https://docs.github.com/en> — FP — checked 2026-12-01 after `robots.txt`.
9. Yandex 360 — landing page markup — <https://360.yandex.ru/> — FP — checked 2026-12-01 — no switch found in the markup.
10. Skyeng — landing page markup — <https://skyeng.ru/> — FP — checked 2026-12-01 after `robots.txt` — no switch found in the markup.
