# Task plan: R10, public welcome page (`feat/redesign-welcome`)

Status: approved by the owner on 2026-11-29; implemented in the change `feat/redesign-welcome` (row R10 of the interface rework plan). Statements in `docs/` that this change adds stay pending owner review.

## Problem

`/` is the Sign in page (`frontend/src/routes/router.tsx:115`). A visitor who arrives without a session learns nothing about OVC.

The owner's decision 11 of 2026-11-27 (`knowledge/plans/redesign.md:50`) makes `/` a welcome page and moves Sign in to `/login`. Signed-in visitors of `/` are still sent home.

The move touches:

- the `next` redirect contract (T-28);
- every session-ending path that lands on Sign in;
- several links that mean "go to Sign in" by pointing at `/`.

The mockup `knowledge/design/web/prototype/redesign/welcome.html` also carries claims the owner excluded:

- a price and trial line and "[N] days free";
- recordings;
- "data stored in Russia";
- operator and contact placeholders.

## Desired outcome

- An anonymous visitor at `/` sees a lazy welcome page in the public frame. It has one primary action, sections that name only implemented capabilities, three starting steps, a short questions section, and the three legal links in the page's own footer.
- `/login` is the existing Sign in page, unchanged in behavior. Only `/login` honors `next`; every other address ignores it.
- Every session ending lands on `/login` without `next`, with its existing notice. The endings are explicit sign-out, sign out everywhere, block, refused refresh and account deletion.
- The redirect validation (`safeNext`) and the token pages are unchanged. Signed-in visitors of `/` and `/login` are redirected exactly as today.

## Scope in and out

**In:**

- the welcome page, with lazy Russian and English texts and a synthetic text-only illustration;
- `/login`, through one exported constant;
- the move of the anonymous redirect builder, the `next` pathname check and the ended-session destination;
- the classification of every root link;
- updated unit and end-to-end tests, and a new `frontend/e2e/welcome.spec.ts`;
- the specification amendments and the T-28 wording.

**Out:**

- backend and API changes: no email links to the bare origin, and `backend/internal/services/notifications/*_emails.go` link only named pages;
- legal document wording and status;
- prices, trials, entitlements, recordings, residency or legal assurances, testimonials and usage numbers;
- an "About" link or any welcome view for signed-in visitors;
- in-page anchor navigation;
- analytics, external fonts, images or other assets, and new dependencies;
- the phone redesign (PHONE). Existing narrow-screen usability, 320 px reflow, 200 % text and 44 px targets stay mandatory.

One branch, one commit. R10 is a redesign row (`knowledge/plans/ui-rework.md:220`). No split or new row is proposed.

## Facts the plan relies on, checked at `db7725c9`

Paths are repository-relative. Every line reference below also holds at `main` `e54b3ad`, which differs from `db7725c9` only in `frontend/e2e/lesson-room.spec.ts`, `frontend/e2e/room-record.ts` and the known-limitations file.

### Plans and study

- `knowledge/plans/ui-rework.md`: `:200` holds RS-welcome. `:220` holds R10, which depends on RM, has its trigger met ("public page, redirects, legal links") and was added by the eighth version of that plan. The admission rule is at `:178`.
- `knowledge/plans/redesign.md`:
  - `:29`: the welcome boundaries;
  - `:50`: decision 11;
  - `:55`: decision 16;
  - `:272`–`:276`: R10's scope, checks and acceptance, including "token-route preservation";
  - `:296`: the tests `welcome legal links and safe claims` and `welcome preserves authentication routes`.
- The reference study exists: `knowledge/research/ui-reference-welcome-2026-11-27.md`, checked 2026-11-27.
  - It compares TutorBird, Teachworks and Preply's tutor page; Weekify was not readable.
  - It adopts one hero action, Sign in as a header item on its own address, three numbered steps, capability blocks, a questions section and legal footer links (`:73`–`:80`).
  - Its open points are at `:94`–`:103`.
  - The external pages were not rechecked.

### Frontend code

- `frontend/src/routes/router.tsx`:
  - `:115` maps `/` to `signInPage` inside `<Gate audience="guest" />`;
  - `:125`–`:127` are the legal pages under the public audience;
  - `:60` is `lazyPage(loadSignInPage)`.
- `frontend/src/routes/access.ts`:
  - `:20` exports `reclaimAddress`;
  - `:50`–`:52` `anonymousRedirect` builds `/?next=…`;
  - `:54`–`:60` `afterSignIn` sends a reclaim-pending account to `/reclaim` and honors `next` only when `pathname === '/'`;
  - `:71` sends every signed-in guest-audience visit through `afterSignIn`;
  - `:113` sends signed-out visitors of a private address to `anonymousRedirect` when the reason is `anonymous`, and otherwise to `/`.
- `frontend/src/lib/navigation/safeNext.ts:10`–`:25` is unchanged by R10.
- `frontend/src/features/auth/SignInPage.tsx`: `:79`–`:84` hold the ended-session notices, and `:91`–`:93` the initial blocked refusal. The file is not changed. It is listed in `pendingInR2b` (`frontend/scripts/check-tailwind-classes.ts:46`).
- `frontend/src/routes/signInPageModule.ts`: `:6` sets the 3 s wait and `:12` is `signInPageReadyOrLimit`. The three sign-outs call it: `PublicFrame.tsx:26`, `Sidebar.tsx:162` and `SignedInFrame.tsx:261`. The page shown after signing out stays the Sign in page, so ADR-0009 item 15 is unaffected.
- `frontend/src/components/frame/PublicFrame.tsx`:
  - `:67` is the logo, linked to `/`;
  - `:93` is the header Sign in link, linked to `/`;
  - the frame has no footer;
  - its links are `hover:underline` only.
- `frontend/src/components/ui/Page.tsx`:
  - `:47`–`:52`: the `h1` and `document.title` (`${title} · OVC`) come from one string, `headingText ?? t(titleKey ?? routeTitle)`;
  - `:74`: the page renders inside `<article>`.
- Lazy feature texts follow `features/<area>/<name>Texts.{en,ru}.ts` with a loader, as in `features/auth/reclaimTexts.ts`. They are loaded by `useFeatureTexts` (`lib/i18n/featureTexts.ts:26`) and registered in `FeatureSections` (`lib/i18n/resources.ts:25`–`:44`).
- `frontend/scripts/bundle-budget.ts:32` sets `entryLimit = 184 * kilobyte`. The entry was 177.1 KB in `frontend-checks` of change run 46281897497 at `af18670`. No later commit touched `frontend/src/`.

### Specifications

- `knowledge/design/web/navigation.md`: `:46` (the `/` row), `:97` (after sign-in), `:99` (anonymous visitors), `:109` (a refused refresh returns to `/`), `:113` (signing out returns to `/`) and `:124`–`:125` (tokens never travel in `next`).
- `knowledge/design/web/pilot-scenarios.md:128` is scenario 4, step 8. It is proven by `frontend/e2e/session.spec.ts:101`, "pilot-4 › step 8 anonymous redirect".
- `knowledge/design/web/pages.md`: `:7`–`:9` are Public pages (no legal wording beyond the consent label and the acceptance line); `:11`–`:19` are Sign in.
- `knowledge/specs/accounts.md:39`: student sign-up happens only through a tutor.
- `docs/decisions/0024-legal-documents-and-student-data.md`: `:18` is decision 4 (a public offer of the free service, reviewed by a lawyer before the first deployment); `:19` is decision 5.
- `docs/threat-model.md:75`, T-28: it says "honours `next` only on the sign-in address" and names no address.
- `frontend/security-headers.ts:2`–`:15`: every source is `'self'`, with `frame-ancestors 'none'`. Unchanged.

### Every hit of `git grep -n -E "['\"\`]/['\"\`?]" frontend/src frontend/public` at `db7725c9`, classified

`frontend/public` has no hit.

| Hit | Kind | After R10 |
|---|---|---|
| `routes/access.ts:51`, `:58`, `:113` | the contract | use `signInAddress` (`/login`). The literal `/` disappears from these lines |
| `routes/router.tsx:115` | route | `page('/', 'page.welcome', welcomePage)` stays as a hit. A new `page(signInAddress, 'page.signIn', signInPage)` is not a hit |
| `PublicFrame.tsx:23`, `Sidebar.tsx:159`, `SignedInFrame.tsx:253` | sign-out destination | `navigate(signInAddress, …)` |
| `PublicFrame.tsx:93` | header «Войти» | `signInAddress` |
| `SignUpPages.tsx:41`, `:260`; `CheckEmail.tsx:95`; `PasswordPages.tsx:52`, `:83`, `:145` (the ternary's `'/'`); `VerifyEmailPage.tsx:76`, `:170` | links meaning Sign in | `signInAddress` |
| `VerifyEmailPage.tsx:150`, `:159` | after confirmation; the person may be signed out | `signInAddress`. A signed-in person is sent home from `/login` exactly as from `/` (`access.ts:71`, no `next`) |
| `PublicFrame.tsx:67` (logo), `NotFoundPage.tsx:14` («На главную») | the start page | stays `/` |
| `VerifyEmailPage.tsx:65` (in `NoToken`'s signed-in branch only) | home redirect | stays `/` |
| `InvitationPage.tsx:501` (after a successful in-place sign-in) | home redirect | stays `/`. The token stays in component state (T-27) |
| `formRoute.ts:123`, `safeNext.ts:7`, `fakeChat.ts:694`, `fakeGroups.ts:226`, `fakeSubmissions.ts:409`, `fakeTransport.ts:1900`, `:2185`, `transportContract.ts:942` | string handling, not addresses | unchanged |
| `PublicFrame.test.tsx:53`, `Refusal.test.tsx:24`, `:33`, `upcomingDeadlines.test.tsx:65`, `:66` | test routers unrelated to Sign in | unchanged |
| `Gate.test.tsx:118`, `:144`, `:186` | tests that assume Sign in at `/` | `signInAddress` (`:186` is the router path awaited at `:227` after a refused refresh) |
| `access.test.ts:51`, `:61`, `:65`, `:84`, `:95`, `:248`, `:292` | permission-rule tests | moved to `/login`, except the cases kept at `/` listed under Tests |

## Decisions

1. **One constant.** `access.ts` exports `signInAddress = '/login'` beside `reclaimAddress` (`:20`). The following use it:
   - `anonymousRedirect`, `afterSignIn`'s pathname check and the ended-session redirect;
   - the route in `router.tsx`;
   - the three sign-outs;
   - every link in the "meaning Sign in" rows above.

   No other file under `frontend/src` spells `'/login'`.
2. **Routes.** `/` renders `WelcomePage` in the guest gate. `signInAddress` renders the existing `signInPage` in the same gate. A signed-in visitor of either goes to `/reclaim`, `/today` or `/home` by the existing precedence. `afterSignIn` honors `next` only when `pathname === signInAddress`, an exact match. React Router still renders Sign in at `/login/` and `/LOGIN` (trailing slashes and case are ignored), but `next` is ignored there. `safeNext` is untouched.
3. **A root `next` is ignored.** An anonymous visitor of `/?next=…` sees welcome, and the query has no effect. A signed-in visitor goes home. Every address other than `/login` ignores `next`.
4. **No welcome for signed-in visitors.** There is no About link. A signed-in visitor at `/` is only redirected (decision 11).
5. **Session endings.** `access.ts:113` and the three sign-outs go to `signInAddress` without `next`. The notices, cache clearing, request draining and the sign-in module preload are unchanged.
6. **Page structure** inside the public frame's `main`, all React text with semantic markup:
   - a `Page` with the route title `page.welcome`, a global key, so the `h1` survives the texts' load;
   - an intro line;
   - one filled primary link to `/signup`;
   - a synthetic, text-only example card;
   - «Возможности» / "Capabilities" (`h2`), three numbered steps (`h2`, an ordered list) and questions (`h2`, plain headings and answers, no disclosure widget);
   - a page footer, inside the page, with `/privacy`, `/consent` and `/terms` labelled by the existing `page.privacy`, `page.consent` and `page.terms`.

   The public frame gains no footer. There is no closing call to action and no header anchors.
7. **One primary action.** Only the hero link is filled. The header's Sign up stays a quiet text link. The navigation and legal links use `linkClass` (`hover:underline` only, decision 16).
8. **Rendering.** All text comes from the catalogues as plain React text. There is no Markdown, HTML string, image, external request or `a[href]` starting with `http`, `//` or `mailto:`.

   The example card shows only fixed catalogue strings. Its time is fixed text, and it names a role word, not a person. It has no controls and reads no account data.
9. **Texts.** `features/welcome/welcomeTexts.{en,ru}.ts`, with the loader `welcomeTexts.ts`. The distinct name gives the chunk a unique name for the loading test. The section `welcome` joins `FeatureSections`. Only `page.welcome` joins the global `ru.ts` and `en.ts`.

   Loading and failure render inside `Page`, as `ReclaimPage.tsx:254`–`:259` does with `DelayedLoading` and `LoadFailed`.
10. **Document title.** The document title is `page.welcome · OVC`, which is the heading. `Page.tsx:47`–`:52` derives both from one string. The shared `Page` accepts a separate `documentTitle` (the builder page uses it), but the welcome page deliberately keeps the document title equal to its heading, so no separate title key was needed. The heading is 38 characters.
11. **No other frame change.** `PublicFrame.tsx` changes only the Sign in link and the sign-out destination.

## Texts, Russian binding, English translation

| Part | Russian | English | Evidence |
|---|---|---|---|
| Heading (`page.welcome`) | Уроки, задания и общение в одном месте | Lessons, homework and messages in one place | `docs/product.md` |
| Intro | Рабочее место для частных репетиторов, которые занимаются со взрослыми. | A workspace for private tutors who teach adults. | `docs/product.md`, "Who it is for" |
| Primary | Создать аккаунт | Create an account | `/signup` |
| Capabilities heading | Возможности | Capabilities | — |
| Capability: video | Видеоуроки в браузере, с презентацией урока. | Video lessons in the browser, with the lesson presentation. | slice 7 lesson page and presentation. **The live conferencing checks are `unverified`**: the room's behavior with a real BigBlueButton server is proven only against the fake provider |
| Capability: chats | Личные и групповые чаты с файлами. | Direct and group chats with files. | `pages.md` Messages |
| Capability: schedule | Разовые уроки и еженедельные серии, напоминания ученикам на почту. | One-off lessons and weekly series, with email reminders to students. | `knowledge/specs/notifications.md:20`–`:21` |
| Capability: homework | Тесты, которые проверяются сами, и задания на проверку. | Self-checking tests and tasks you review. | `pages.md` Builder, Review |
| Capability: students | Ученики и группы; ученик может заниматься у нескольких репетиторов. | Students and groups; a student can study with several tutors. | `docs/product.md` |
| Capability: data | Выгрузка своих данных одним архивом. | Export your own data as one archive. | `pages.md` Settings, My data |
| Steps heading | Как начать | How to start | — |
| Step 1 | Создайте аккаунт репетитора. | Create a tutor account. | `/signup/tutor` |
| Step 2 | Пригласите ученика по ссылке или дайте ему код. | Invite a student by link or give them your code. | `accounts.md:39` |
| Step 3 | Назначьте урок и проведите его в браузере. | Schedule a lesson and teach it in the browser. | `pages.md` Schedule, Lesson |
| Questions heading | Вопросы | Questions | — |
| Question / answer | Кому подходит OVC? / Частным репетиторам, которые занимаются со взрослыми учениками. | Who is OVC for? / Private tutors who teach adult students. | product |
| Question / answer | Как ученику присоединиться? / По приглашению репетитора или с его кодом при регистрации. | How does a student join? / Through the tutor's invitation, or with the tutor's code at sign-up. | `accounts.md:39` |
| Question / answer | Где прочитать документы сервиса? / Ссылки на них — внизу страницы. | Where are the service's documents? / Their links are at the bottom of the page. | ADR-0024 decision 5 |
| Example: label | Пример урока | Example lesson | decision 8 |
| Example: title | Разговорная практика | Conversation practice | invented |
| Example: time | Среда, 18:00 | Wednesday, 18:00 | fixed text, not a formatted date |
| Example: duration | 60 минут | 60 minutes | fixed text |
| Example: participant | Ученик | Student | a role word, no name |
| Footer label | Документы | Documents | — |

**Forbidden words.** The safe-claims test checks the page's text, `document.title` and every `aria-label`, `title` and `alt` attribute for these: «бесплатн», "free", «₽», «тариф», «пробн», "trial", «запис», "record", «Росси», "Russia", "[", «оператор», "operator". "Whiteboard" is left out of the copy because the room is the provider's.

## Owner decisions

Decided by the owner on 2026-11-29:

- **Primary action.** «Создать аккаунт» / "Create an account" links to `/signup` (the "I teach" / "I study" choice), in the hero only. The header keeps its quiet Sign in and Sign up links, and there is no closing band.
- **Old `/?next=…` links.** `/` ignores `?next=`: an anonymous visitor sees welcome and a signed-in visitor goes home. Only `/login` reads `next`.
- **Copy.** The full Texts table above, including the video line. That line rests on the live conferencing checks, which stay `unverified` until a real BigBlueButton server is checked; deployment needs them anyway. The footer carries only the three legal links, with no operator name or contact until the legal texts are reviewed.
- **Illustration.** A static, text-only example card from the catalogue strings above, labelled «Пример урока».
- **Order.** R10 is implemented after R8 and R7b merge and after R1b, and is gated one change at a time.

## Contracts, documents and threat model

Amend in the change:

- **`knowledge/design/web/navigation.md`:**
  - Public addresses: `/` is Welcome and a new `/login` row is Sign in; signed-in users of both are redirected home.
  - After sign-in: `next` is honored only on `/login` (an exact match), and every other address ignores it.
  - Anonymous visitors: they are redirected to `/login?next=<address>`, and an explicit sign-out or a block goes to `/login` without `next`.
  - Other refusals: a refused refresh returns to `/login` without `next`.
  - Signing out: it returns to `/login`, with the preload sentence unchanged.
- **`knowledge/design/web/pages.md`:** a new "Welcome" subsection under Public pages.
  - It says that it covers no functional requirement and implements the owner's redesign decision 11 of 2026-11-27 (`knowledge/plans/redesign.md`, section 3).
  - It describes the structure, the one primary action, the footer links, focus, loading and failure inside `Page`, the phone layout in one column, and no welcome for signed-in visitors.
  - Sign in names its address `/login`.
- **`knowledge/design/web/states.md`:** the welcome texts table.
- **`knowledge/design/web/pilot-scenarios.md:128`:** "Redirect to `/login?next=…`".
- **`knowledge/architecture/detailed.md`:** a frontend row `features/welcome`. The conventions tests read this file.
- **`docs/threat-model.md`, T-28 (pending owner review):**
  - it names `/login` as the only address that honors `next`, an exact match, and says every other address ignores it;
  - it cites the unit case "next is ignored at the welcome address" and the end-to-end tests "a root next is ignored for an anonymous visitor" and "… for a signed-in tutor";
  - it keeps every other control, and gets the status-line entry.
- **T-14, T-16, T-18, T-27, T-29 and T-37** are examined and unchanged.
- **`knowledge/plans/r10-welcome.md`:** this plan. Its Texts table is the safe-copy analysis that the redesign plan's R10 scope asks for.

Unchanged: `accounts.md`, the API, ADR-0009 item 15, ADR-0024, the legal files and the consent version, and `observability.md`.

## Files and order of work

1. After approval, commit the plan as `knowledge/plans/r10-welcome.md` on `feat/redesign-welcome`, cut from current `main`. Rerun the classification grep.
2. `frontend/src/routes/access.ts` (the `signInAddress` export), `access.test.ts`, `router.tsx` and `Gate.test.tsx` (`:118`, `:123`, `:144`, `:186`).
3. `frontend/src/components/frame/{PublicFrame,Sidebar,SignedInFrame}.tsx` and `frontend/src/features/auth/{SignUpPages,CheckEmail,PasswordPages,VerifyEmailPage}.tsx`, addresses only, through `signInAddress`.
4. `frontend/src/features/welcome/{WelcomePage.tsx,welcomeTexts.ts,welcomeTexts.ru.ts,welcomeTexts.en.ts}` and `frontend/src/lib/i18n/{resources.ts,ru.ts,en.ts}`.
5. The design documents, `detailed.md` and `docs/threat-model.md`.
6. End-to-end:
   - add `frontend/e2e/welcome.spec.ts`;
   - change every Sign in visit and Sign in URL assertion listed under "Changed tests";
   - move the app-shell visits `signup.spec.ts:788` and `upload-transport.spec.ts:159` to `/login`, so their request profile stays the same;
   - move `holdThePageModule` and `HeldPageModule` from `session.spec.ts:53`–`:72` into the new shared `frontend/e2e/held-module.ts`.
7. Rendered-screen review, the CI change run, independent readiness reviews, then the coordinator's exact-tree gate.

## Tests: named, Arrange–Act–Assert with one Act, no mocks

They run against the production build with the real backend and synthetic accounts. Each parameterized case is its own test. Arrange asserts nothing about the behavior under test.

**New in `frontend/e2e/welcome.spec.ts` (20 tests):**

| Test | Arrange | One Act | Assert |
|---|---|---|---|
| `welcome legal links and safe claims` (one per language: 2) | an anonymous context in that locale; request observer on | open `/` and wait for the texts' `h2` | the exact approved copy and card strings; exactly one filled primary link; legal `href`s `/privacy`, `/consent` and `/terms`; no `a[href]` starting with `http`, `//` or `mailto:`; no forbidden word in the text, `document.title`, `aria-label`, `title` or `alt`; no request to another origin; no CSP violation in the browser diagnostics |
| `welcome Create an account opens the account choice and focuses its heading` | welcome loaded | click the primary link | URL `/signup`; `h1` «Регистрация» `toBeFocused` |
| `welcome Sign in opens /login and focuses its heading` | welcome loaded | click the header «Войти» | URL `/login`; `h1` «Вход» `toBeFocused` |
| `welcome footer link opens <document> and focuses its heading` (privacy, consent, terms: 3) | welcome loaded | click the link | the document's URL; its `h1` `toBeFocused` |
| `welcome redirects a signed-in <tutor/student/reclaim-pending account> to <home>` (3) | an account signed in through the API | open `/` | `/today`, `/home` or `/reclaim` |
| `welcome preserves authentication routes` (a valid local `next`, `next=//x`, `next=/\x`, an absolute URL, a control character: 5) | anonymous at `/login?next=…` | sign in through the form | the valid case reaches `/schedule?week=3`; the others reach `/today` |
| `a root next is ignored for an anonymous visitor` | an anonymous context | open `/?next=%2Fschedule`, wait for a welcome `h2`, then `pageSettled` | URL equals `/?next=%2Fschedule`; `h1` is the `page.welcome` text |
| `a root next is ignored for a signed-in tutor` | a tutor signed in through the API | open `/?next=%2Fschedule` | URL `/today` |
| `welcome language change keeps focus on the language button` | welcome in Russian, «English» focused | press Enter | English copy shown; «English» `toBeFocused`; `aria-pressed` true |
| `welcome at 320 px has no sideways scroll and 44 px targets` | 320 × 800 viewport | open `/` | `scrollWidth ≤ clientWidth`; primary, header and footer links ≥ 44 px high |
| `welcome keeps its heading while its texts load` | `holdThePageModule(page, 'welcomeTexts.ru')` from the shared `frontend/e2e/held-module.ts` (a `page.route` handler that later calls `route.continue()` with no arguments, ADR-0009 item 9) | open `/` and await the hold's `requested` signal, as `heldUntilLoaded` (`session.spec.ts:177`) does | `h1` `page.welcome` visible; the loading state inside `main` (`aria-busy="true"`). Then release the hold. Awaiting `requested` proves `WelcomePage` itself rendered and started its texts' load. Without it, the assertions could pass on `LazyPage`'s own heading and `aria-busy` while the page module is still loading. `useFeatureTexts` loads both languages, so holding the Russian chunk keeps the section pending |

**Changed tests, with assertions kept in substance:**

- **`session.spec.ts`:**
  - `:75` (blocked: opens `/login` at `:81` and expects `/login` at `:90` and `:97`), `:112` (sign-out and reload), `:347` "an expired access token is refreshed once and the request is retried" (expects `/login` at `:366`) and `:412` (More sheet sign-out) expect `/login`;
  - `:101` "pilot-4 › step 8 anonymous redirect" expects `/login?next=%2Fschedule%3Fweek%3D3`;
  - `:153` "a page counts as settled only once its page module has loaded…" holds the `SignInPage` module and opens `/login` instead of `/` (`:157`); otherwise the module is never requested and the test times out;
  - `:227` "a next address on another origin is ignored after sign-in" opens `/login?next=…`, and is kept beside the new `//` case;
  - the form-driven tests `:245` (opens `/login` at `:246` and expects `/login` at `:252`), `:255` and `:391` open `/login`;
  - `holdThePageModule` and `HeldPageModule` (`:53`–`:72`) move unchanged to the shared `frontend/e2e/held-module.ts`, and `session.spec.ts` imports them. `welcome.spec.ts` uses the same module rather than a copy.
  - `:273` "a signed-in tutor opening sign-in is sent to Today" opens `/login`.
- **`accessibility.spec.ts`:** `:67` (skip link) opens `/login`. `:79` "signing out from an unknown address returns to sign-in" asserts `/login` at `:89`.
- **`realtime.spec.ts:106`** "realtime › signing out everywhere in another browser signs this tab out with a message" asserts `/login` at `:125`.
- **`account-edge-cases.spec.ts:463`** "deleting the account signs out and the account no longer signs in" asserts `/login` at `:475`.
- **`language.spec.ts:143`** opens `/login`.
- **`smoke.spec.ts`:** `:28`, `:48`, `:542` and `:597` open `/login`.
- **`desktop-layout.spec.ts:522`:** the public pages group measures Sign in at `/login` (`:532`). It gains a Welcome row (`path: '/'`, heading `main article h1`, since Welcome renders inside `Page`'s article) with one fact, "Welcome: Create an account is 44 px high", so `toHaveLength(12)` at `:617` becomes `13`. Its title becomes "the public pages group: Welcome, Sign in, Sign up and the token pages do not scroll sideways and keep their phone layout".
- **`invitations.spec.ts:355`** expects `href="/login"`. **`legal.spec.ts:138`–`:139`** expect `['/consent', '/terms', '/login']`.
- **`signup.spec.ts:788`** and **`upload-transport.spec.ts:159`** open `/login`.
- **Unchanged:** `api-contracts.spec.ts:95` (`request.get('/')`) and `observers.ts:159` (`page.request.get(`${origin}/`)` in `recordLazyChunkAddresses`) fetch the HTML shell at `/`. The shell is the same at every address, and its headers and entry script do not depend on the route.

**Token-route preservation** (`redesign.md:275`). These existing tests stay and must pass unchanged in substance:

- `invitations.spec.ts:336` "invitations › the token leaves the address and never appears in next";
- `email-settings.spec.ts:121` "unsubscribe › the token leaves the address and never appears in next";
- `signup.spec.ts:521` "reloading a token page after the token was removed asks to open the link again" (verify-email and reset-password);
- `signup.spec.ts:536` "a forgotten password is reset through the emailed link and the new password signs in";
- `signup.spec.ts:344` "pilot-1 › steps 1–3 …" (`toHaveURL('/verify-email')` at `:366`).

**Unit tests, permission rule (`frontend/src/routes/access.test.ts`):**

- Private addresses redirect to `/login?next=…`, including `/reclaim` (`:292`). Ended sessions go to `/login` (`:61`).
- The home table (`:77`–`:87`) and the sign-in continuation table (`:89`–`:98`) run at `/login`.
- The reclaim table (`:243`–`:250`) runs at `/login`, with one reclaim case kept at `/` (`''` → `/reclaim`).
- New, "next is ignored at the welcome address": signed-in tutor, guest audience, `/` with `?next=%2Fschedule`, expects `/today`.
- New, "next is ignored at addresses that only resemble the sign-in address": `/login/` and `/LOGIN` with `?next=%2Fschedule`, expect `/today`.
- New, "the anonymous redirect continues to the original address after sign-in". Arrange computes `routeAccess(anonymous, 'tutor', at('/schedule', '?week=3&view=list'))` and parses its `to` into a pathname and a search. Act calls `routeAccess(signedIn('tutor'), 'guest', <parsed>)`. Assert `/schedule?week=3&view=list`.
- Guest and public addresses stay public for anonymous visitors at `/` and `/login`.

`safeNext.test.ts` is unchanged.

**Cost:** 20 new tests × 3 engines = 60 runs. At about 2–3 s each that is about 120–180 s serial, roughly 10–15 s of wall time over 12 shards.

The readiness report quotes the change run's execution time per job, without queue time. A change run is not a gate, so it raises no owner question (ADR-0026). The coordinator's CI `full` gate is measured against the ADR-0026 budget under its own rules.

## Focus moves and their `toBeFocused` tests

| Move | Rule | Test |
|---|---|---|
| Primary link to `/signup` | a route change focuses the heading (`RouteFocus`) | `welcome Create an account opens the account choice and focuses its heading` |
| Header Sign in to `/login` | same | `welcome Sign in opens /login and focuses its heading` |
| Footer link to a document | same | `welcome footer link opens <document> and focuses its heading` (3) |
| Language switch on welcome | focus stays on the pressed language button | `welcome language change keeps focus on the language button` |
| First load of `/` | no focus move | heading visibility only |
| Texts loading | the heading stays in place | `welcome keeps its heading while its texts load` (visibility; no focus move is specified) |
| Texts failed | `LoadFailed` with Retry inside `Page`, the shared behavior | not reproducible end to end: `route.abort` is allowed only in `language.spec.ts` (ADR-0009 item 9) |
| Sign-out to `/login` | existing route-change focus | the existing sign-out tests, now at `/login` |

## Rendered-screen review

Pending implementation. Follow `.claude/skills/ovc-verify/SKILL.md` "Rendered-screen review": the local stack through `tools/dev-env.sh`, synthetic data only, the built-in browser, never during a gate or an end-to-end run.

- **Screens:**
  - Welcome, anonymous, in Russian and English;
  - `/login` empty and with the `sessionEnded`, `accountDeleted` and blocked notices;
  - `/signup`;
  - `/forgot-password`, form and sent;
  - `/reset-password` done;
  - `/verify-email` invalid and signed-out;
  - Check email (email audience);
  - Not found, anonymous;
  - the three legal pages reached from the footer.
- **Welcome states:**
  - loaded is reviewed;
  - **loading** is recorded as not held in the built-in browser, which has no request holding, and is proven instead by `welcome keeps its heading while its texts load`;
  - **load failed** is recorded as not reproducible without interception: a failed lazy load needs `route.abort`, allowed only in `language.spec.ts`. The shared `LoadFailed` is the one already reviewed on other pages.
- **Widths:** 1280, 800 and 360 px for every screen. Welcome also at 320 px and with 200 % text.
- **Themes:** Welcome in light and dark. The other screens in light, since only addresses change there.
- **Skill:** local `ui-design-review:ui-review`, or `design:design-critique` with `design:accessibility-review`, with no remote connector.
- **Checks:** one primary action per state, link targets, 44 px targets, no clipped labels, landmark and heading order, and contrast.
- **Record:** a table of screen, state, width, theme, skill, finding and resolution. Screenshots stay in the scratch folder.

## Verification tier and security trigger

**Standard tier. The security trigger is met:**

- it changes the `next` contract and its address (T-28);
- it changes the session-ending destinations (T-1, T-2 continuity; T-29 cache clearing is unchanged);
- it changes links next to token pages (T-27);
- it adds a public page that renders text and links the legal documents (T-14, T-16, T-18, T-37);
- ui-rework marks R10's trigger met.

Fresh standard and separate security-profile readiness reviews will cover the complete diff. No backend authorization changes.

## Change checks as a CI change run

`gh workflow run gate.yml --ref main -f sha=<40-hex commit> -f scope=change -f jobs=frontend-checks,docs-checks,e2e,backend-tests,backend-checks`

- `frontend-checks`: including `check:classes` and `check:bundle`, and the documentation checks per `docs/development.md:178`.
- `docs-checks`: as in the approved R8 run.
- `e2e`: all 12 shards.
- `backend-tests`: all 3 shards, required by `frontend/e2e/` changes (`:188`) and by `detailed.md`.
- `backend-checks`: Gitleaks.

Dispatch only while no gate is claimed, queued or running. No local checks. The coordinator's CI `full` run is the merge gate.

## Acceptance criteria, checkable without asking a person

1. Every new and changed test named above passes in the change run on the candidate commit.
2. `access.test.ts` passes, including:
   - private addresses redirect to `/login?next=…`;
   - ended sessions go to `/login`;
   - `next` is honored only at `/login`, and ignored at `/`, `/login/` and `/LOGIN`;
   - the round trip of the anonymous redirect;
   - the reclaim cases.
3. `welcome legal links and safe claims` passes in both languages.
4. `welcome preserves authentication routes` (5 cases) and "a next address on another origin is ignored after sign-in" pass.
5. The session endings assert `/login` without a query, with their notices where they have one:
   - `session.spec.ts:75` (assertions at `:90`, `:97`), `:112`, `:347` (assertion at `:366`), `:412`;
   - `accessibility.spec.ts:79` (assertion at `:89`);
   - `realtime.spec.ts:106` (assertion at `:125`);
   - `account-edge-cases.spec.ts:463` (assertion at `:475`).
6. On the candidate, `git grep -n -E "['\"\`]/['\"\`?]" frontend/src frontend/public` prints, outside test files, exactly these:
   - `PublicFrame.tsx` (the logo `Link to="/"`), `router.tsx` (`page('/', 'page.welcome', …)`), `VerifyEmailPage.tsx` (one `Link to="/"`, in `NoToken`'s signed-in branch), `InvitationPage.tsx` (`navigate('/', …)`) and `NotFoundPage.tsx`;
   - the eight string-handling lines in `formRoute.ts`, `safeNext.ts`, `fakeChat.ts`, `fakeGroups.ts`, `fakeSubmissions.ts`, `fakeTransport.ts` (two) and `transportContract.ts`.

   In test files it prints only `PublicFrame.test.tsx`, `Refusal.test.tsx`, `upcomingDeadlines.test.tsx` and the cases of `access.test.ts` kept at `/`. Separately, `git grep -n "'/login'" frontend/src` prints only the `signInAddress` definition in `access.ts`.
7. `check:bundle` passes with the entry at or below 184.0 KB, and the readiness report quotes the figure.
8. The rendered-review table covers every listed screen, state, width and theme, with each finding resolved or recorded, and the two Welcome states recorded as stated.
9. `navigation.md`, `pages.md` (with the "covers no functional requirement" sentence), `states.md`, `pilot-scenarios.md`, `detailed.md` and T-28 are amended in the change, and the `docs/` wording is marked pending owner review.

## Observability impact

None new. The welcome chunk's load failure goes through the existing lazy-route reporting (`page_load_failed`), and a failed text load through `reportLanguageLoadFailure`. No query string, `next` value or account data is logged.

## Entry-bundle impact

- **Entry:** 177.1 / 184.0 KB at `af18670`. R10 adds one `lazyPage` line and a route object, and one exported constant in `access.ts` (a first-load chunk) that replaces two literals. Estimate +0.1–0.3 KB.
- **Global texts:** `page.welcome` adds under 0.1 KB to each language chunk.
- **Lazy:** the welcome component and texts are separate lazy chunks of about 3–6 KB gzip.
- If the entry grows by more than 0.5 KB, find the eager import first. The budget is never raised.

## Known-limitations rows

None planned. Rows are added only under the after-fix and rerun rules. The legal texts' `draft` status and ADR-0024's review gate are existing open items. R10 does not authorize deployment.

## Risks

- **A missed root consumer.** The full grep classification, AC6 and the end-to-end suites guard against it.
- **Old `/?next=` bookmarks** lose their destination, because `/` ignores `next`. They are low-value: they were only produced in-browser with `replace`.
- **Preload regressions.** All three sign-outs move together through one constant.
- **Shard balance.** CI time is unmeasured until the change run. The Firefox and WebKit spec groups are assigned by sorted index modulo 4 (`frontend/playwright.config.ts:10`, `:14`–`:20`). Adding `welcome.spec.ts` shifts every later spec into a different group. The new spec and the moved held-module helper can therefore change which specs share a group and its duration, beyond the welcome tests' own time. The readiness report compares the change run's per-group times with the latest `main` run.
- **Legal footer.** The footer links legal texts that are still `draft`. That is the existing state, gated before deployment by ADR-0024.
- **R2b overlap.** `SignInPage.tsx` stays untouched. If it must change, its underline classes stay for R2b, or the owner is asked before R10 takes that item over.
- **Loading-test chunk name.** It is confirmed in the build manifest before the test is relied on.
