# Ambient mascot that wanders across the interface: reference study, checked 2026-12-01

Status: agent research, checked 2026-12-01 from public sources; decides nothing. Product behavior is volatile; recheck before relying on it. Supplies the reference study that the AGENTS.md UI work rule requires for a change that would add an optional ambient character ("pet") to the OVC interface, in the spirit of Google Colab's animals in the top bar but with an original OVC character. "FP" marks a first-party source, "TP" a third-party one; "page markup" means the site's own served HTML, read for element attributes; numbers refer to the source list at the end. No product was used signed in; nothing here was observed in a live browser session unless it says so.

## Scope and OVC baseline

The idea is a small decorative character that occasionally walks along an edge of the signed-in frame, adds no information and can be switched off. OVC is a Russian-language workspace for adult learners and their tutors, so the character must not read as childish, must never compete with lesson work and must never block a control.

Relevant OVC constraints, from the repository's existing rules and design documents:

- **Focus is never lost** (AGENTS.md): a decorative element must never take focus or sit in the tab order.
- **Theme preference** already exists as `light`, `dark` or `system`, chosen on Settings, Account and saved with the account; a mascot preference would sit beside it.
- **The lesson room** embeds the conferencing client; nothing of OVC's own frame should animate there.
- **Phones** are supported browsers, where the frame is narrow and touch targets are dense.

## How the compared products solve it

### Google Colab: corgi, kitty and crab modes

- **Where:** animals move across the top of the notebook screen, in the header area [1, 2].
- **Motion:** continuous walking along the top while the mode is on [2]; how often an animal appears, and whether it pauses, is unverified.
- **Default and opt-out:** off by default as an opt-in under Tools, Settings, Miscellaneous; the same panel turns it off, and the modes can be combined [1, 2]. The default is inferred from the settings path and third-party guides, not from a first-party statement: unverified.
- **Reduced motion:** unverified; no source states whether the animals honor `prefers-reduced-motion`.
- **Covering controls, clicking:** unverified; the animals are described only as moving along the top.
- **Accessibility:** unverified. Colab's own feature article that named the modes now redirects to a general Colab page that no longer mentions them [1].
- **Note:** the same panel holds "Power level", typing sparks that a course guide calls distracting [3]; play effects sit together as opt-ins.

### Duolingo: Duo and the cast in the web app

- **Where:** characters appear inside lessons, speaking prompts and reacting to answers, and in celebration and reward screens; tab headers show character illustrations [4, 5, 6].
- **Motion:** idle motion while visible (head nods, blinking, moving eyebrows), and lip-synced speech during exercises, built with Rive state machines that also run on the web [4]. The characters stay in place; they do not wander across the screen.
- **Default and opt-out:** animations are on by default; third-party guides describe an "Animations" toggle in the account's preferences on the web and in the app [7]. Unverified against a first-party help page.
- **Reduced motion:** a third-party guide says iOS Reduce Motion can disable Duolingo animations [7]; behavior on the web with `prefers-reduced-motion` is unverified.
- **Covering controls, clicking:** characters occupy their own layout slot in the exercise, not an overlay; whether they are clickable on the web is unverified.
- **Accessibility:** unverified. The character is part of the teaching, not decoration, which differs from an ambient pet.
- **Note:** Duolingo's own design write-up says character art in every tab header "can also feel forced" [5].

### GitHub: Octocat on error pages and empty states

- **Where:** the 404 page shows a full-width illustration over a background image; product empty states use Primer's Blankslate with an optional visual slot, usually an icon [8, 9].
- **Motion:** static. The 404 page markup holds two `img` elements with fixed styles and no parallax or mouse-following attributes; the older parallax Octocat 404 is no longer served [8]. Whether today's 404 illustration depicts the Octocat is unverified (it is an inline SVG not rendered for this study).
- **Default and opt-out:** always on; no opt-out, as it is static.
- **Reduced motion:** not applicable, nothing moves.
- **Covering controls, clicking:** the illustration sits in its own block above the page text; not clickable [8].
- **Accessibility:** the background image has `alt=""` (decorative); the illustration's alt text carries the page's message, so it is treated as content [8]. Blankslate's visual slot documents no accessibility props [9].

### VS Code Pets (extension)

- **Where:** a webview in the Explorer sidebar by default, or the bottom panel, chosen by the `vscode-pets.position` setting [10, 11, 12]. Pets live in their own view, never over the editor.
- **Motion:** pets walk, sit and react continuously inside their view; size is configurable, default `nano` [12]. The movement description is from the project's README and pictures, not a live run: partly unverified.
- **Default and opt-out:** nothing appears until the user installs the extension and runs "Start pet coding session"; pets are removed with "Remove all pets" or "Delete pet", and the view can be closed [10, 12, 13].
- **Reduced motion:** a `disableEffects` setting ("Disable effects", default off) exists [12, 13]; what it covers, and whether the extension honors the editor's or system's reduced-motion setting, is unverified.
- **Covering controls, clicking:** cannot cover the editor; users play with pets by throwing a ball, optionally with the mouse (`throwBallWithMouse`, default off) [10, 12].
- **Accessibility:** unverified; no screen reader treatment is documented.

### Microsoft Office Assistant ("Clippy"): cautionary example

- **Where:** an animated character in a floating window over Office documents, offering unsolicited help [14].
- **Motion:** animated while idle and when it interrupted with tips [14].
- **Default and opt-out:** on by default at first; Office XP turned it off by default, and Office 2007 removed it [14].
- **Reception:** widely seen as intrusive; critics said its advice interrupted users without fitting their situation [14].
- **Lesson for OVC:** a character that talks, interrupts or floats over content is the failure case; an ambient pet must never speak, never offer help and never sit over work.

## Comparison

| Product | Where | Motion | Default | Opt-out | Reduced motion | Covers controls / clickable | Accessibility |
|---|---|---|---|---|---|---|---|
| Colab [1–3] | Top of the notebook | Continuous walk | Off (unverified) | Settings, Miscellaneous | Unverified | Unverified | Unverified |
| Duolingo [4–7] | Lessons, rewards, headers | Idle and speaking, in place | On | "Animations" toggle (TP) | iOS setting (TP); web unverified | Own layout slot; clicks unverified | Teaching content, not decoration |
| GitHub [8, 9] | 404, empty states | Static | Always | None | Not applicable | Own block; not clickable | Background `alt=""`; illustration alt carries the message |
| VS Code Pets [10–13] | Own sidebar or panel view | Continuous, in its view | Off until started | Remove pets, close view | `disableEffects` (scope unverified) | Never over the editor; ball play | Unverified |
| Office Assistant [14] | Floating over documents | Animated, interrupting | On, then off, then removed | Hide or choose character | Not applicable (pre-dates the setting) | Floats over content | Not applicable |

Patterns: wandering pets are opt-in play features kept to an edge or to their own region (Colab, VS Code Pets); always-on characters are either static (GitHub) or part of the product's teaching (Duolingo). The one character that floated over work and spoke uninvited became the standard cautionary tale. No source confirmed `prefers-reduced-motion` handling for any wandering pet.

## What OVC adopts or why it differs

- **Adopts from Colab:** a top-edge lane above the page content, continuous walking with pauses, and a choice of animal in Settings (owner's decision of 2026-12-01). Differs: the pet is on by default with a switch, rather than opt-in (owner's decision); it states its reduced-motion and phone behavior explicitly, which Colab's sources do not; and its animals are OVC's own drawings, a cat, a floppy-eared mutt and a fox, none of them a corgi or modelled on Colab's art.
- **Adopts from VS Code Pets:** the pet lives in a lane of its own and never overlaps working content. Differs: no play mechanics (balls, throwing), which add controls OVC would have to make accessible; whether several pets may walk at once is an open owner question.
- **Adopts from GitHub:** decorative treatment (`aria-hidden="true"`, no alt text, not focusable), and the static fallback.
- **Differs from Duolingo:** OVC's character carries no teaching, feedback or praise, and never appears inside homework or lessons; adults working with a tutor should not be judged by a mascot.
- **Differs from Clippy:** the character never speaks, offers help, shows a bubble, or floats over content.
- **Original character:** none of the compared characters, their names, silhouettes or color schemes is reused; OVC draws its own with its own palette tokens so it follows the light and dark themes.

## Owner's choice (2026-12-01)

After seeing the first preview and the live references, the owner decided against two of the recommendations below:

- **On by default**, with a switch in Settings, instead of off by default.
- **Continuous motion**, as in Colab: the pet walks back and forth along the lane above the page heading and sometimes sits, instead of a rare walk after idle time. Under reduced motion it only sits.
- **Three animals**, a cat, a dog and a fox, chosen in Settings.
- **One pet at a time**, the cat by default; on phones a 24 px pet walks in the phone header; it sits only at the ends of the lane; it is also hidden on the homework answering page and in the test-taking view. The pet's task plan, `knowledge/plans/pet.md`, records these answers; the pet is a change of its own after the interface rework stage.

The study's evidence against these choices (the office assistant's reception, and the opt-in pattern of both wandering-pet products) stays recorded as the risk. The mitigations OVC keeps from the recommendations: a lane of its own outside the content, no speech, no clicks and no focus, reduced motion honoured over the account setting, a pause while the tab is hidden, and exclusion from lessons, the lobby and public pages. Recommendations superseded by this choice are marked below.

## Recommendations for OVC

- **Default (superseded: on by default):** off. The preference is offered once, quietly, in Settings, Account, beside the theme, and saved with the account like the theme; no onboarding prompt pushes it.
- **Placement (superseded: a lane in the top margin above the page heading):** a thin lane along the bottom edge of the frame's top bar on wide screens, above no control; the character is `pointer-events: none`, `aria-hidden="true"`, outside the tab order, and below every popover, menu, dialog and toast in stacking order. It never enters page content, forms, the message composer or the homework builder.
- **Motion frequency (superseded: continuous, pausing while hidden):** idle-only and rare: one crossing of the lane after about two minutes without input on a page, at most a few times an hour, pausing while the page is hidden (`visibilitychange`) and stopping at once on any pointer or key input near the lane. No sound, no speech bubble, no reaction to the user's work.
- **Reduced motion:** with `prefers-reduced-motion: reduce`, the character does not walk; it sits still at the end of the lane, or is hidden entirely (owner's choice); the setting wins over the account preference without changing it.
- **Never in lessons:** absent from the lesson lobby, the lesson room and any page that embeds conferencing, and from homework while a student is answering; it also stays off on public pages (Welcome, Sign in, Sign up, legal pages).
- **Phones (open: the plan offers a lane in the phone header or none):** absent below the narrow-layout breakpoint, where the top bar has no spare lane and motion near touch targets risks mis-taps; the Settings field explains that it shows only on wider screens.
- **Opt-out wording:** a plain switch with a neutral label and one-line hint, for example "Персонаж в верхней панели" with the hint "Иногда проходит по верхней панели. Не показывается на уроках и на телефоне." (English: "Character in the top bar" / "Occasionally walks along the top bar. Not shown in lessons or on phones."). No guilt or cute pleading in the off state.
- **Rendered review:** both themes, 320 px (absent), 1024 px and 1440 px, with reduced motion on and off, and a check that no control under the lane loses its click target.

## Open points for the task plan

- Whether the reduced-motion state shows a still character or none.
- Whether the preference is per account (synced) or per browser.
- The character's design itself, which needs an owner-approved static preview before any code.
- Whether tutors and students both get the option, or only tutors.

## Unverified

- Colab: default state, frequency, reduced-motion handling, click behavior and accessibility of the animals; no first-party page describing the modes was reachable on 2026-12-01.
- Duolingo: the web "Animations" toggle and its label (third-party only), web `prefers-reduced-motion` handling, clickability of characters.
- GitHub: whether the current 404 illustration shows the Octocat.
- VS Code Pets: what `disableEffects` covers, and any reduced-motion or screen reader handling.
- No product was observed in a live browser session for this study.

## Sources

1. Google — Colab feature article, now redirecting to the Colab developer page — <https://colab.google/articles/feature> → <https://developers.google.com/colab> — FP — checked 2026-12-01; the target page no longer mentions the modes; the modes' path and "why not all three" wording known only from search excerpts of the former article.
2. Zenn — article on Colab settings (English translation) — <https://zenn.dev/mima_ita/articles/209835a42d0d30?locale=en> — TP — checked 2026-12-01.
3. Frontend Masters — Google Colab setup and configuration — <https://frontendmasters.com/courses/python-ai/google-colab-setup-configuration> — TP — checked 2026-12-01 through a search excerpt only.
4. Duolingo blog — World Character visemes — <https://blog.duolingo.com/world-character-visemes> — FP — checked 2026-12-01.
5. Duolingo blog — core tabs redesign — <https://blog.duolingo.com/core-tabs-redesign/> — FP — checked 2026-12-01.
6. LottieFiles — Duolingo case study — <https://lottiefiles.com/case-studies/duolingo> — TP — checked 2026-12-01.
7. Lingoly — guide to Duolingo animations — <https://lingoly.io/duolingo-animations-guide/> — TP — checked 2026-12-01 through a search excerpt only.
8. GitHub — 404 page markup — <https://github.com/this-page-does-not-exist-zz/x> — FP — checked 2026-12-01 after `robots.txt` (the path is not disallowed).
9. Primer — Blankslate component — <https://primer.style/product/components/blankslate/> — FP — checked 2026-12-01.
10. VS Code Pets — README — <https://github.com/tonybaloney/vscode-pets> — FP — checked 2026-12-01.
11. VS Code Pets — getting started — <https://tonybaloney.github.io/vscode-pets/getting-started> — FP — checked 2026-12-01.
12. VS Code Pets — `package.json` contributions — <https://github.com/tonybaloney/vscode-pets/blob/main/package.json> — FP — checked 2026-12-01.
13. VS Code Pets — `package.nls.json` setting and command titles — <https://raw.githubusercontent.com/tonybaloney/vscode-pets/main/package.nls.json> — FP — checked 2026-12-01.
14. Wikipedia — Office Assistant — <https://en.wikipedia.org/wiki/Office_Assistant> — TP — checked 2026-12-01.
