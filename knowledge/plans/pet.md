# Task plan: an ambient OVC pet (`feat/interface-pet`)

Status: approved by the owner on 2026-12-01 with its preview, after the owner's decisions on the first preview and the answers below. By the owner's decision of 2026-12-01 the pet is not a redesign row of the interface rework stage: it is a change of its own, built after that stage, whose commit joins the earliest sub-slice of slice 10 whose slice review has not started (the task bank stage, `BANK`, while it is open); this plan and its study merge with change B0 of the [task bank stage plan](task-bank.md), so that they live in the repository before the pet's own change, row P1 of that plan, implements them.

## Problem

The owner wants OVC to feel friendlier with a small original animal, a "pet", that walks along the top of the page as the optional pets of an online notebook product do. The animals must be OVC's own design: no art, look, breed choice or names from another product.

## Owner's decisions (2026-12-01)

- **Placement:** a lane above the page heading.
- **Motion:** continuous. The pet walks back and forth along the lane and sometimes sits. Under `prefers-reduced-motion: reduce` it only sits.
- **Animals:** three, a cat, a dog and a fox. The fox is kept from the first preview; the cat and the dog are new original drawings in the same style and the same colours from OVC's relationship palette (`ink`, `ochre`, `clay`). The dog is a generic floppy-eared mutt, not a corgi, and the cat has an original silhouette; neither resembles the notebook product's art.
- **Default and switch:** on by default, with a Settings switch per account like the theme, for tutors and students.
- **Exclusions:** never in the lesson room or the lobby.
- **Decorative only:** `aria-hidden="true"`, no tab stop, `pointer-events: none`.

## Reference study

[The reference study](../research/ui-reference-mascot-2026-12-01.md) covers five products (the notebook pets, a language-learning app's characters, a code host's mascot on error pages, an editor pet extension, and an office assistant as the cautionary case). It recommended an off-by-default, rare, idle-only pet; the owner chose on by default and continuous motion, and the study's adoption section records that choice and the mitigations kept: a lane of its own above the content, no clicks, no focus, no speech, reduced motion honoured, and exclusion from lessons.

## Preview

Gitignored, synthetic data: `backend/tmp/mockup/preview-mascot-animals.html`. It shows:

- **The three animals** in both themes: standing, two walk frames and sitting, at 40 px (Settings), 32 px (the lane) and 24 px (phone header), each with a live walk.
  - Cat: grey tabby (`ink`), pointed ears, forehead stripes, whiskers, a long raised tail.
  - Dog: sand-coloured mutt (`ochre`), floppy ears, a dark patch round one eye, a short upright tail.
  - Fox: `clay`, bushy tail with a light tip, light muzzle, tall ears.
- **The lane at 1280 px** in both themes: a 36 px band inside the content area's existing 48 px top margin, so nothing moves when the pet is off. The pet walks to one end, sits about five seconds, turns and walks back, at about 40 px/s. A preview toggle shows one pet or all three at once.
- **Phones at 360 px**, two variants: a 24 px pet walking in the phone header between the logo and the avatar (chosen), or no pet on phones.
- **Reduced motion:** the pet sits still at the right end of the lane; with several pets they sit side by side.
- **Settings:** «Питомец» under «Тема» with a switch and a choice of animal, as radio cards (one pet, chosen) or as checkboxes (several at once); off hides the choice and empties the lane.
- **Lesson room:** a note that the pet never appears there.

## Proposed behaviour

- **Rendering.** A pure frontend component in the shared frame. The SVGs are inline React, with no image fetch and no new asset type. The walk is CSS keyframes in the shared stylesheet: position, a direction flip, two leg frames and a 1.5 px bob; the sit pose shows between walks.
- **Access.** `aria-hidden="true"`, no tab stop, `pointer-events: none`, below every popover, menu, dialog and toast in stacking order. It lives only in its lane and never covers text or controls.
- **Motion.** Continuous while the page is visible: it walks at about 40 px/s and sits about five seconds at each end of the lane only; paused (`animation-play-state: paused`) while `document.visibilityState` is `hidden`. Under reduced motion it sits still. No sound, no speech bubble, no reaction to the user's work.
- **Never shown** in the lesson room, the lobby, the public pages, the homework answering page and the test-taking view.
- **Preference.** Stored per account beside `theme` and returned by `GET /users/me`, changed through the existing `PATCH /users/me`:
  - `pet_enabled boolean NOT NULL DEFAULT true`;
  - `pet_kind text NOT NULL DEFAULT 'cat'` with `CHECK (pet_kind IN ('cat', 'dog', 'fox'))`: one pet at a time.

  The kinds are one enum in the backend and in the generated client. Signed out nothing shows, because the public pages are excluded.

## Affected components and specifications

- **`backend/migrations/` and the account repository.** A new goose migration; `backend/queries/` gets the sqlc changes for the users row; the repository reads and updates the new columns.
- **The account service and API.** `pet_enabled` and the kind are validated in `PATCH /users/me`; an unknown kind or a non-boolean answers `422` with the structured error.
- **`knowledge/specs/accounts.md` and `knowledge/specs/api.md`.** The fields are listed with the other profile preferences of `PATCH /users/me` and in the `GET /users/me` schema. The OpenAPI client is regenerated.
- **`knowledge/specs/data-model.md`.** The columns. The purge deletes them with the users row; nothing new is needed.
- **`knowledge/design/web/pages.md`.** Settings, Profile gets the «Питомец» row. Shared behaviour gets the pet rule (lane, motion, reduced motion, exclusions, phones).
- **`knowledge/design/web/tokens.md`.** The animals' colours reuse the relationship palette keys `ink`, `ochre` and `clay`; no new token.
- **Frontend.** A `Pet` component in the frame, the Settings row and the exclusions.
- **Observability.** No new event: the preference change is part of the existing profile update and its logging, which logs no field values.

## Security trigger: not met

Re-checked with the pet kind added:

- **Authorization.** No new route. The fields belong to the existing `PATCH /users/me`, which acts only on the signed-in user's own row. Relationship scope is not involved.
- **Input.** The kind is a closed enum, checked by the API and by a database `CHECK`; anything else answers `422`. It is never free text, never rendered as text or HTML, and never used to build a URL, a file path or a storage key: the client maps it to one of three bundled components through the same enum. So it opens no injection path.
- **Personal data.** A display preference, not personal data. It goes to no third party and needs no change to the processing records.
- **Untrusted content and the content security policy.** The SVGs are static, inline and part of the bundle. No user content is rendered and no external asset is loaded. `script-src 'self'` and the image policy are unchanged (T-37: not affected).
- **Purge.** The columns leave with the users row (T-34: not affected).
- **Lesson and conferencing.** The pet is excluded from the room and the lobby; nothing reaches the meeting provider.

A reviewer re-checks this against the final diff. If the change touches the content security policy, adds an asset route, logs the preference values or uses the kind outside the closed enum, the trigger is met.

## Acceptance criteria

1. **Migration and API.** The migration adds the columns above. An integration test shows:
   - `GET /users/me` returns `pet_enabled: true` and the kind `cat` for a new account;
   - `PATCH /users/me` with `pet_enabled: false` and with kind `fox` returns and persists both;
   - a non-boolean `pet_enabled` and an unknown kind each answer `422` with the structured error.
2. **The pet renders in the lane.** A Playwright test shows the selected animal is present above the heading of a normal page with `aria-hidden="true"`, and tabbing through the page never focuses it.
3. **The chosen animal shows.** A Playwright test shows that after choosing the dog in Settings and saving, the lane shows the dog and not the cat.
4. **The pet is hidden where it should be.** A Playwright test shows the pet is absent in the lesson lobby and room, on the homework answering page, in the test-taking view and on `/`, `/login` and `/privacy`.
5. **Switching it off works.** A Playwright test shows that with the switch off and saved, the pet is absent after a reload and the heading's position is unchanged.
6. **Reduced motion.** With reduced motion emulated, the pet's `getAnimations()` is empty and the sit pose is shown.
7. **It never blocks a click.** A Playwright click at the pet's position reaches the element beneath it.
8. **Phones.** At 360 px the pet walks in the phone header at 24 px, and a click on the header's avatar still opens its menu.
9. **Rendered-screen review.** The readiness report covers Settings and two pages with the lane at 1280, 800 and 360 px in both themes, with reduced motion on and off, and checks that the animation pauses while the tab is hidden.

## Order of work

1. Migration, repository, API and specifications.
2. Frontend component, Settings row, exclusions, phone placement.
3. Tests.
4. Change run, reviews, rendered review, gate.

## Risks

- **Annoyance.** Continuous motion is the study's cautionary case. It is mitigated by the lane of its own, no speech or clicks, a one-click opt-out, reduced motion honoured, the pause in a hidden tab and the exclusions.
- **Distraction while reading.** The lane sits above the heading, outside the reading area; the rendered review checks long pages and tables.
- **Layout shift.** The lane reuses the existing top margin, so turning the pet off moves nothing.
- **Performance.** CSS-only animation of one small inline SVG per pet, compositor-friendly, paused while hidden. The entry chunk budget is measured in the readiness report.
- **Focus rules.** The pet never takes or holds focus, so the focus rules of `AGENTS.md` are untouched.

## Owner's answers (2026-12-01)

- **One pet or several:** one, chosen in Settings.
- **Phones:** a 24 px pet walks in the phone header between the logo and the avatar.
- **Default animal:** the cat.
- **Rhythm:** it walks at about 40 px/s and sits about five seconds at the ends of the lane only.
- **Also hidden** on the homework answering page and in the test-taking view.
- **Settings wording:** «Питомец», with the hint «Маленький зверёк гуляет над заголовком страницы. Не показывается на уроках и в лобби.» and «Кто гуляет» above the choice.
