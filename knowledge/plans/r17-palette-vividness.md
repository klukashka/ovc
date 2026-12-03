# Task plan: R17, a more vivid palette in both themes (`feat/redesign-palette-vividness`)

Status: approved by the owner on 2026-12-01 with option A plus C of the study (question 1, answer a) and the recommended answers to questions 2 to 5; implemented on `2cbbc3ff` as the implementation notes record (pending owner review). On 2026-12-01 the owner first chose the mockup palette (option D with its fixes). Later that day he compared the four candidate palettes side by side on a local comparison page and replaced D with A plus C, saying «вариант (b) наилучший» (the page's preset (b) is A plus C). Row R17 of the [interface rework plan](ui-rework.md#7-changes-in-order) (draft revision 23); reference study [ui-reference-palette-vividness-2026-12-01.md](../research/ui-reference-palette-vividness-2026-12-01.md) (row RS-palette-vividness, options A and C), which builds on the [themes study](../research/ui-reference-themes-2026-11-27.md).

## Problem

In his review of the local demo on 2026-11-30 the owner found the interface too pale in both themes, and the dark theme reads as all black. He asked for more vivid, less washed-out colour with contrast kept.

The reference study measured four causes at `903593e`:

1. The dark levels nearly merge: `bg` → `sidebar` 1.034:1, `sidebar` → `surface` 1.058:1, 4.1 L\* from page to panel. Material 3 and Telegram step about 4.5 to 5 L\* per level.
2. The neutrals are near grey (dark C 0.010 to 0.014, brown hue) and read as brown-black.
3. The accent has chroma 0.08 in both themes. Comparable products use 0.13 to 0.20. Dark `moss` is grey (C 0.028), and the status colours are dark and dull.
4. Colour has almost no area. The accent fills one button per view, tutor colours are 8 px dots, avatars are a 16 % tint, and current items use the neutral `hover` fill.

## Desired outcome

Both themes keep the owner's warm hue: "Warm paper" in light and "Warm paper · night, ink" in dark. The dark levels are lifted and spread, so page, sidebar, panel, field and hover read as distinct, with the sidebar receding below the page. The accent and status colours are saturated. Colour gains area through `accent-soft` on current items, avatars filled with the relationship colour, and a coloured dark `moss`. Every documented text pair stays at least 4.5:1 and every boundary, icon and focus pair at least 3:1. `frontend/scripts/palette.test.ts` proves this from `styles.css`, including the new pairs and a floor on the dark steps.

### How this answers each cause

- **Merged dark levels.** The consecutive dark steps become 1.084, 1.137, 1.088 and 1.098 (`sidebar` → `bg` → `surface` → `field` → `hover`). Today they are 1.034 (`bg` → `sidebar`), 1.058, 1.077 and 1.058. The page is lifted from L\* 8.8 to 13.0, and the sidebar drops to 9.5 below it.
- **Grey neutrals.** The warm hue stays, as the owner chose on 2026-11-27. It reads as less black because the levels are lighter and apart, not because the hue changes.
- **Dull accent and status colours.** The accent rises from C 0.08 to about 0.13 (dark) and 0.11 (light), and the status colours gain chroma. Dark `moss` goes from C 0.028 to 0.086.
- **No coloured area.** `accent-soft` appears on the current sidebar item and the current Settings section, and avatars without a photo are filled with the eight relationship colours.

## Scope in and out

In:

- the token values in `frontend/src/styles.css`, both themes, including dark `moss`;
- two new tokens, `accent-soft` and `on-palette`, and their consumers (the current item, avatar initials);
- the avatar fill rule;
- retiring the light own-bubble override;
- the palette test, `Avatar.test.tsx`, the end-to-end tests that pin colour values, `tokens.md`, the colour bullet of ADR-0010 and the matching sentence of `docs/product.md`.

Out:

- token names other than the two new ones, and type, spacing, layout and motion;
- the seven other relationship colours, which keep their values;
- a true-black option and gradients (study, "Where OVC differs");
- user saturation or contrast settings;
- coloured navigation icons (study option C, last row: they add colour without meaning);
- option B's accent-tinted neutrals and option D's cool dark hue;
- the phone bottom bar's current item (owner decision 2 kept it on `hover`);
- a selected-row state in the Messages list (`ChannelList.tsx:230` has none, and adding one is not in scope);
- the BigBlueButton room theme (R11);
- any backend, API or configuration change.

## Facts checked at `903593e3`

- **Tokens.** Light tokens are at `frontend/src/styles.css:76`–`107` and dark tokens at `:157`–`188` (tutor colours at `:100`–`107` and `:181`–`188`).
  - `--shadow-raised` at `:58` and `--color-scrim` at `:97` are built from the light `text` RGB (36, 34, 29), which R17 keeps, so neither changes.
  - The light own-bubble override is at `:219`–`221`: `[data-theme='light'] [data-own] [data-bubble] { --color-text-muted: var(--color-text); }`.
- **The source of the values.** The local comparison page shown to the owner (`backend/tmp/mockup/palette-playground.html` in the main checkout, untracked, not committed) defines preset (b) as `AC_L` and `AC_D`. Each is today's tokens (`CUR_L`, `CUR_D`) with the study's option A and C deltas applied. Its values equal the study's option A and C tables value for value, and the tables below take them unchanged.
- **Token specification.** `knowledge/design/web/tokens.md:46`–`102` holds:
  - the colour table, with the `bg` row at `:50` saying "warm paper / night ink";
  - the derivation note (`:74`);
  - the contrast table (`:76`–`94`);
  - the coverage paragraph (`:96`);
  - the usage rules (`:100` own bubble, `:101` `live` text).

  Tutor colours are at `:104`–`121`, "muted and earthy so it sits beside the olive accent" (`:106`), with distances at `:119`. The avatar rule is at `:39`: a 16 % sRGB mix into `surface` with the initial in `text`. The current sidebar item uses `hover` (`:125`). Its fill is decorative and is identified by weight 500, `text` and `aria-current` (`:96`).
- **R0 decisions.** `knowledge/plans/redesign.md:41`–`42` records the owner's light "Warm paper" and dark "Warm paper · night, ink" palettes, with the values at `:59`–`70`. R0's rules at `:200`–`203` say: never lower thresholds, and bring an alternative value to the owner rather than silently replacing the palette. The owner's decision of 2026-12-01 is that alternative. It revises the values within both palettes and keeps their hue. The R0 rows stay as history.
- **ADR-0010.** Its colour bullet (`docs/decisions/0010-quiet-visual-language.md:18`) fixes "warm paper background, near-black ink text, one muted olive accent" with a closed list of other uses. It also says "tutors are told apart by an 8 px dot from a muted earthy palette" and "Light and dark themes both follow this language". The warm wording still holds. The words "muted" (accent), the closed list of uses (now with the current-item tint) and "8 px dot from a muted earthy palette" (now also avatar fills) no longer hold. A decision record wins over a specification, so ADR-0010 changes in this change.
- **Product overview.** `docs/product.md:61` says "Warm paper background, near-black ink text … one muted olive accent … Light and dark themes". Only "muted" no longer holds.
- **Palette test** (`frontend/scripts/palette.test.ts`):
  - thresholds 20, 12 and 4.5 at `:11`–`13` and 3 at `:111`;
  - text surfaces at `:109`;
  - `textPairs` at `:117`–`129`, where muted on `mine` is dark only (`:118`);
  - `boundaryPairs` at `:131`–`140`.
  - The tests are:
    - "every text colour keeps 4.5:1 on each surface it sits on in the %s theme" (`:195`);
    - "every control boundary, icon and focus colour keeps 3:1 …" (`:204`);
    - "the page background is one flat colour" (`:213`);
    - "every palette pair is at least 20 apart and every value at least 12 from a state colour …" (`:221`);
    - "every palette value keeps 4.5:1 on bg and surface …" (`:232`, through `lowestContrast` at `:96`–`102`, unrounded);
    - "the text colour on each relationship colour's 16 percent sRGB tint of surface reaches 4.5:1 …" (`:242`).
- **Avatars.** `frontend/src/components/ui/Avatar.tsx:45`–`48` picks `paletteAvatarClass` (`frontend/src/components/ui/palette.ts:27`–`36`, a 16 % `color-mix` with `text-text`), or `bg-hover text-text-muted`. `Avatar.test.tsx:22`–`29` asserts `bg-hover` for the label-kind glyph. No presence dot is drawn on avatars today: `git grep bg-success` finds only `StatusWord.tsx` and `FirstRunChecklist.tsx`.
- **Current-item fills.** Sidebar: `frontend/src/components/frame/Sidebar.tsx:95` (`bg-hover font-medium text-text`). Settings navigation: `frontend/src/features/settings/SettingsNav.tsx:29`. The phone bottom bar's current item is `PhoneFrame.tsx:100`.
- **End-to-end tests that pin colour values:**
  - `frontend/e2e/smoke.spec.ts:66`, asserting at `:82` (`text` rgb(36, 34, 29)) and `:83` (`text-muted` rgb(106, 100, 88));
  - `smoke.spec.ts:511`, asserting at `:519` (dark `bg` rgb(27, 25, 20));
  - `smoke.spec.ts:528`, asserting at `:532` (light `bg` rgb(245, 241, 232));
  - `messages.spec.ts:1277`, asserting at `:1285`–`1288` (light: own bubble in `text` rgb(36, 34, 29), others' in `text-muted` rgb(106, 100, 88));
  - `messages.spec.ts:1300`, asserting at `:1305`–`1306` (dark muted rgb(173, 165, 147));
  - `schedule.spec.ts:1873` (`:1889` light `live-tint` rgb(248, 236, 234), `:1890` light `live` rgb(185, 68, 47)) and `:1893` (`:1908`, white `surface`).
  - `accessibility.spec.ts` runs its checks in both themes (`:21`, `:375`, `:433`, `:515`, `:571`).
- **Entry budget.** `entryLimit = 184 * kilobyte` (`frontend/scripts/bundle-budget.ts:32`). The latest recorded entry figures are 182.6 to 183.3 KB (`redesign.md:304`, `slice-10.md:592`).

## Implementation notes

Recorded when the change was built on `2cbbc3ff`, after R15 merged:

- **`accent-soft` reconciled with R15.**
  - R15 had added `--color-accent-soft` to `styles.css` with this plan's values, light `#e2ebca` and dark `#39421b`. R15's open-chat row is its first consumer.
  - R17 keeps that single definition. It adds `--color-on-palette` beside it in each theme.
  - The `tokens.md` row now names all three uses: the current sidebar item, the current Settings section and the open chat row. R15's "R17 owns the final values" note is gone, and its contrast row is merged into the table.
- **The open chat row restores `text-muted`.**
  - R15 gave the selected row's preview line, ticks and time `text`, because dark `text-muted` on `accent-soft` was 4.36:1 against the old palette. With R17's values it is 5.13:1 dark and 5.28:1 light.
  - `ChannelList.tsx` therefore drops the selected-row branch.
  - The R15 Vitest test in `MessagesPage.test.tsx` becomes "only the open chat's row carries aria-current page, and its preview and time keep the muted colour".
  - `pages.md` and the `tokens.md` usage rule say the same. The palette test guards the pair through `textSurfaces`, which now includes `accent-soft`.
- **The current item's bar** is an inset box shadow, `shadow-[inset_3px_0_0_0_var(--color-accent)]`, on the current sidebar item, in both the expanded and rail forms, and on the current Settings section. It keeps the radius and adds no layout width.
- **`on-palette`** is a hex value in both themes, with dark `#262119` equal to dark `bg`, so the palette test's hex reader finds it.
- **Moved line references:**
  - `styles.css`: light tokens `:76`–`109`, dark tokens `:160`–`192`.
  - `messages.spec.ts:1278` and `:1301`.
  - `smoke.spec.ts:66`, asserting at `:82`–`84`.
  - `tokens.md:46`–`129`.
  - The other facts held.
- **Contrast figures.** The `tokens.md` figures were recomputed from the built `styles.css` with the palette test's formula. Four differ from this plan's tables in the second decimal:
  - light `text-muted` on `bg`: 5.79;
  - light `success` on `bg`: 5.50;
  - light `border-strong` on `hover`: 3.22;
  - light `icon` on `sidebar`: 4.71.

  None is near its threshold.

## Owner decisions (decided 2026-12-01)

1. **Which palette?** Decided **(a)**: option A plus C. The warm hue is kept, and the dark levels are lifted and spread. The accent and status colours are saturated, `accent-soft` and avatar fills are added, and dark `moss` is recoloured. The owner first chose (b), option D with its fixes, on 2026-12-01. The same day, after comparing the candidate palettes side by side on a local comparison page, he replaced it with A plus C («вариант (b) наилучший», where the page's preset (b) is A plus C). The warm "night, ink" dark palette therefore stays.
2. **Should the accent tint current items?** Decided **(a)**: `accent-soft` with a 3 px accent bar on the current sidebar item and the current Settings section. The phone bottom bar keeps `hover`.
3. **Should the tutor colours leave "muted and earthy"?** Decided **(a)**: partly. The eight keys keep their names, words, values and identities and stay at 4.5:1. Dark `moss` regains colour (`#82AC79`), and avatars without a photo are filled with the colour. ADR-0010 and `tokens.md` say "distinct, moderately saturated" instead of "muted and earthy".
4. **What colour are avatar initials?** Decided **(a)**: a new token `on-palette`, white in light and the dark `bg` in dark, on a full fill. The rule was re-checked against A plus C's fills (see "Avatar initials" below) and holds unchanged.
5. **How does ADR-0010's colour bullet change?** Decided **(a)**: amended in place in this change, pending owner review. The warm light and dark palettes stay in its wording.

If the owner later sends a tweaked export from the comparison page, the token delta and every contrast table here are recomputed from it with the same pair list before any code is written. A pair that fails is fixed minimally, and the fix is stated.

## Decisions

1. **Values.** Both themes take the comparison page's preset (b) unchanged; these are the study's option A and C tables. Light surfaces, `text`, `border` and `border-strong` stay. The dark levels become `sidebar` `#1E1A13` < `bg` `#262119` < `surface` `#302B22` < `field` `#363127` < `hover` `#3D372E`. No pair failed, so no value was adjusted.
2. **`accent-soft`.** A new token: light `#E2EBCA`, dark `#39421B`. It fills the current sidebar item and the current Settings section, which also gain a 3 px `accent` bar on the start edge.
   - The fill is decorative: 1.01:1 against the light `sidebar` and 1.62:1 against the dark one.
   - The current state is carried by the bar (5.17:1 light and 10.14:1 dark on `sidebar`), weight 500, `text` and `aria-current`.
   - `live` text never stands on `accent-soft` (4.32:1 light), following the existing rule at `tokens.md:101`.
3. **`mine`.** The own bubble keeps its own token with option A's values: light `#E0E7CD`, dark `#3D4328`. They are close to `accent-soft` but separate.
4. **Avatars without a photo** are filled with the relationship colour, with the initial in `on-palette`. The name always stays beside the avatar, as tutor dots require today (`tokens.md:106`). The label-kind glyph keeps `bg-hover text-text-muted`.
5. **The light own-bubble override** at `styles.css:219`–`221` is removed, because light `text-muted` on the new `mine` is 5.13:1. The usage rule at `tokens.md:100` is deleted, and `textPairs` checks muted on `mine` in both themes.
6. **`scrim`, `shadow-raised`, `on-accent` and `live-tint`** keep their values. The light `text` they derive from is unchanged. Dark `on-accent` stays `#1B1914`, no longer equal to the dark `bg`; it reaches 10.28:1 on `accent`.
7. **Documents.** `tokens.md` is updated. ADR-0010's colour bullet and `docs/product.md:61` are amended, with the new wording marked pending owner review.

### Token delta

Values are hex as they go into `styles.css`. "=" means unchanged.

| Token | Light now | Light R17 | Dark now | Dark R17 |
|---|---|---|---|---|
| `sidebar` | `#EDE8DC` | = | `#1F1C17` | `#1E1A13` (L\* 9.5) |
| `bg` | `#F5F1E8` | = | `#1B1914` | `#262119` (13.0) |
| `surface` | `#FFFFFF` | = | `#24211B` | `#302B22` (17.8) |
| `field` | `#FFFFFF` | = | `#2A2720` | `#363127` (20.5) |
| `hover` | `#E9E3D6` | = | `#2F2B24` | `#3D372E` (23.4) |
| `mine` | `#DDE0D5` | `#E0E7CD` | `#333727` | `#3D4328` (27.2) |
| `accent-soft` (new) | — | `#E2EBCA` | — | `#39421B` |
| `border` | `#DDD6C6` | = | `#3A362D` | `#4D473C` |
| `border-strong` | `#857C6B` | = | `#7D7667` | `#9B917E` |
| `text` | `#24221D` | = | `#EFE9DC` | = |
| `text-muted` | `#6A6458` | `#635D51` | `#ADA593` | `#BCB3A1` |
| `icon` | `#736C60` | `#6C6559` | `#9C9587` | `#ABA494` |
| `accent`, `focus` | `#56632F` | `#4F6815` | `#A7B47A` | `#B9D06B` |
| `accent-hover` | `#4A5628` | `#435905` | `#B5C189` | `#C7DD81` |
| `accent-text` | `#4B5729` | `#485F0F` | `#BCC88F` | `#C7DC88` |
| `on-accent` | `#FFFFFF` | = | `#1B1914` | = |
| `success` | `#2E6B4F` | `#0B6F49` | `#86C3A4` | `#6ED2A0` |
| `warning` | `#8A5A12` | `#8F5800` | `#D9A75E` | `#F0B55D` |
| `danger` | `#A3352A` | `#AE2F25` | `#E58A7C` | `#F98F81` |
| `info` | `#3F5E7A` | `#1A609E` | `#93B3D1` | `#88C0F9` |
| `live` | `#B9442F` | = | `#E8907F` | `#FD8D78` |
| `live-tint` | `#F8ECEA` | = | `#3F3129` | = |
| `on-palette` (new) | — | `#FFFFFF` | — | `#262119` (equals `bg`) |
| `moss` | `#2B5037` | = | `#848F7E` | `#82AC79` |
| other seven relationship colours | = | = | = | = |
| `scrim`, `shadow-raised` | = | = | = | = |

### Avatar initials

The owner's rule (white in light, the dark `bg` in dark) was re-checked against A plus C's fills and holds unchanged:

- white on the light fills: 5.17 (`slate`, `ochre`) to 9.11 (`moss`);
- `#262119` on the dark fills: 5.12 (`plum`) to 8.86 (`ink`).

The alternatives fail. White on the dark fills is 1.80 to 3.12:1, and the light `text` on the light fills would be 1.74 to 3.07:1. No fill needs a per-colour initial. Light `on-palette` equals `surface` and dark `on-palette` equals `bg`, so the initials ratios equal the key-on-`surface` (light) and key-on-`bg` (dark) ratios.

## Contrast results

Computed on 2026-12-01 from preset (b)'s values with a local script that uses the palette test's formula (WCAG 2.2 relative luminance, unrounded) and its CIE76 distance. The script uses the pair list below. No pair fails. Values are rounded to two decimals; the comparison in the test stays unrounded.

### Text pairs, minimum 4.5:1

Surfaces in order: `bg` / `surface` / `field` / `sidebar` / `hover` / `mine` / `accent-soft`.

| Pair | Light | Dark |
|---|---|---|
| `text` on the seven | 14.10 / 15.89 / 15.89 / 13.00 / 12.43 / 12.47 / 12.84 | 13.21 / 11.62 / 10.68 / 14.32 / 9.73 / 8.54 / 8.82 |
| `text-muted` on the seven | 5.80 / 6.53 / 6.53 / 5.34 / 5.11 / 5.13 / 5.28 | 7.69 / 6.76 / 6.21 / 8.33 / 5.66 / 4.97 / 5.13 |
| `accent-text` on the seven | 6.38 / 7.19 / 7.19 / 5.88 / 5.63 / 5.65 / 5.81 | 10.67 / 9.38 / 8.63 / 11.57 / 7.86 / 6.90 / 7.12 |
| `danger` on the seven | 5.76 / 6.50 / 6.50 / 5.31 / 5.08 / 5.10 / 5.25 | 7.06 / 6.21 / 5.71 / 7.65 / 5.20 / 4.56 / 4.71 |
| `success` on `bg` / `surface` / `sidebar` | 5.51 / 6.21 / 5.08 | 8.67 / 7.62 / 9.39 |
| `warning` on `bg` / `surface` / `sidebar` | 5.23 / 5.89 / 4.82 | 8.73 / 7.68 / 9.46 |
| `info` on `bg` / `surface` / `sidebar` | 5.80 / 6.54 / 5.35 | 8.34 / 7.33 / 9.04 |
| `live` on `bg` / `surface` | 4.74 / 5.34 | 7.05 / 6.20 |
| `text` / `text-muted` on `live-tint` | 13.76 / 5.65 | 10.32 / 6.00 |
| `on-accent` on `accent` / `accent-hover` / `danger` | 6.32 / 7.87 / 6.50 | 10.28 / 11.78 / 7.76 |

### Boundary, icon and focus pairs, minimum 3:1

| Pair | Light | Dark |
|---|---|---|
| `border-strong` on `bg` / `surface` / `field` / `sidebar` / `hover` | 3.66 / 4.12 / 4.12 / 3.37 / 3.23 | 5.13 / 4.51 / 4.15 / 5.56 / 3.78 |
| `icon` on the seven surfaces | 5.11 / 5.76 / 5.76 / 4.72 / 4.51 / 4.52 / 4.66 | 6.45 / 5.67 / 5.21 / 6.99 / 4.75 / 4.17 / 4.30 |
| `focus` on the seven surfaces | 5.61 / 6.32 / 6.32 / 5.17 / 4.94 / 4.96 / 5.11 | 9.36 / 8.23 / 7.57 / 10.14 / 6.89 / 6.05 / 6.25 |
| `accent` (checkbox, radio, tab underline, the current-item bar) on `bg` / `surface` / `field` / `sidebar` / `mine` / `accent-soft` | 5.61 / 6.32 / 6.32 / 5.17 / 4.96 / 5.11 | 9.36 / 8.23 / 7.57 / 10.14 / 6.05 / 6.25 |
| `bg` on `success` (the first-run check mark) | 5.51 | 8.67 |
| the `live` dot on `live-tint` | 4.62 | 5.50 |

### Relationship colours, minimum 4.5:1

| Key | Light on `bg` / `surface` (= `on-palette` on the fill) | Dark on `bg` (= `on-palette` on the fill) / `surface` |
|---|---|---|
| `clay` | 7.92 / 8.92 | 6.02 / 5.30 |
| `slate` | 4.59 / 5.17 | 5.28 / 4.64 |
| `moss` | 8.08 / 9.11 | 6.18 / 5.44 |
| `plum` | 4.97 / 5.61 | 5.12 / 4.50 (4.502) |
| `ochre` | 4.59 (4.588) / 5.17 | 8.22 / 7.23 |
| `teal` | 4.81 / 5.42 | 6.06 / 5.33 |
| `rust` | 4.87 / 5.49 | 8.71 / 7.66 |
| `ink` | 6.65 / 7.49 | 8.86 / 7.79 |

Distances (CIE76): the closest key pair is `plum`–`ink` at 21.7 (light, unchanged) and `clay`–`ochre` at 24.4 (dark), against a minimum of 20. The closest key to a state colour is `slate`–`info` at 18.5 (light) and 15.5 (dark), against a minimum of 12; it was `moss`–`success` at 12.4 before.

### Dark surface steps

`sidebar` → `bg` 1.084, `bg` → `surface` 1.137, `surface` → `field` 1.088, `field` → `hover` 1.098. The lowest, 1.084, sets the step test's minimum at 1.08.

### Pairs within 0.1 of their threshold, and other narrow margins

- Within 0.1 of 4.5:1:
  - dark `plum` on `surface` 4.502;
  - dark `danger` on `mine` 4.564;
  - light `ochre` on `bg` 4.588;
  - light `slate` on `bg` 4.590.
- Within 0.1 of the step floor: the dark `sidebar` → `bg` step, 1.084 against 1.08.
- Not guarded, by usage rule:
  - light `live` on `sidebar` 4.37, on `hover` 4.18 and on `accent-soft` 4.32, so `live` text stays on `bg` and `surface` only;
  - light `warning` on `hover` 4.61, an unused pair.
- Decorative fills:
  - `accent-soft` on light `sidebar` 1.01 and on dark `sidebar` 1.62;
  - `border` on `bg` (decorative only).

### Every pair the contrast test guards

Per theme, all unrounded:

- **4.5:1, text** (`textPairs`, 44 pairs):
  - `text`, `text-muted`, `accent-text` and `danger` on `bg`, `surface`, `field`, `sidebar`, `hover`, `mine` and `accent-soft`;
  - `success`, `warning` and `info` on `bg`, `surface` and `sidebar`;
  - `live` on `bg` and `surface`;
  - `text` and `text-muted` on `live-tint`;
  - `on-accent` on `accent`, `accent-hover` and `danger`.
- **3:1, boundaries, icons, focus** (`boundaryPairs`, 27 pairs):
  - `border-strong` on `bg`, `surface`, `field`, `sidebar` and `hover`;
  - `icon` and `focus` on those five plus `mine` and `accent-soft`;
  - `accent` on `bg`, `surface`, `field`, `sidebar`, `mine` and `accent-soft`;
  - `bg` on `success`;
  - `live` on `live-tint`.
- **4.5:1, relationship colours** (16 pairs): each of the eight keys on `bg` and `surface`.
- **4.5:1, initials** (8 pairs): `on-palette` on each of the eight keys.
- **Distances:** every key pair at least 20 apart, and every key at least 12 from `info`, `success`, `warning`, `danger`, `live` and `accent`.
- **1.08:1, dark steps** (4 pairs, dark only): `sidebar` → `bg` → `surface` → `field` → `hover`.

## Contracts and documents

- `knowledge/design/web/tokens.md`:
  - the colour table, with every value above and `accent-soft` and `on-palette` added; the `bg` row keeps "warm paper / night ink";
  - the derivation note, naming R17, options A and C of the study, the owner's decision of 2026-12-01 and the new tokens;
  - every row of the contrast table, recomputed as above, with the new `accent-soft` and initials rows;
  - the coverage paragraph: the current item's fill is now `accent-soft` (1.01:1 light and 1.62:1 dark against `sidebar`), identified by the bar, weight 500, `text` and `aria-current`;
  - the usage rules: the own-bubble rule is deleted, and `live` is kept off `sidebar`, `hover` and `accent-soft` with the new figures;
  - the tutor colour section: "distinct, moderately saturated" instead of "muted and earthy", the new dark `moss`, the contrasts, the distances and the fill use;
  - the avatar rule at `:39`: a full fill with the initial in `on-palette`. It also states that a presence dot drawn on a filled avatar needs a `surface` ring, because `success` on the fills is only 1.00 to 1.69:1;
  - the sidebar item at `:125`.
- `docs/decisions/0010-quiet-visual-language.md:18`, amended in place, pending owner review. The new bullet keeps the structure and says:
  - warm paper background and near-black ink text, with a warm night-ink dark theme whose surface levels stay distinct;
  - one olive accent, saturated enough to read as colour in both themes, whose filled form marks only the primary action of a view. Its other uses are the tab underline, selected radios and checkboxes, the focus ring, and a soft accent tint with a 3 px accent bar on the current sidebar item and the current Settings section. Its text shade colours links, the news dot and the states that invite action;
  - statuses are words with a small dot, never filled pills;
  - tutors are told apart by a colour from a distinct, moderately saturated palette, shown as an 8 px dot or as the fill of an avatar without a photo, always beside the name.

  The ADR's status line records the amendment of 2026-12-01 by R17.
- `docs/product.md:61`, pending owner review: "one muted olive accent" becomes "one olive accent". The rest of the sentence, including "Warm paper background", stays.
- The R0 rows of `redesign.md` stay as history. The study itself is not edited.
- Threat model: no boundary is touched, and no entry changes.

## Files and order of work

1. On branch `feat/redesign-palette-vividness`, from `main`'s tip.
2. `frontend/src/styles.css`: the values of both themes as tabled, `--color-accent-soft` and `--color-on-palette`, and deletion of the override rule.
3. `frontend/src/components/ui/palette.ts`: `paletteAvatarClass` becomes `bg-<colour> text-on-palette`.
4. `frontend/src/components/frame/Sidebar.tsx:95` and `frontend/src/features/settings/SettingsNav.tsx:29`: `bg-accent-soft` plus the start-edge accent bar for the current item.
5. `frontend/scripts/palette.test.ts`, `frontend/src/components/ui/Avatar.test.tsx`, and the end-to-end specs named below.
6. `knowledge/design/web/tokens.md`, then `docs/decisions/0010-quiet-visual-language.md` and `docs/product.md`. Markdown is edited by hand.
7. The rendered-screen review, the CI change run, the readiness reviews, and then the coordinator's merge gate.

## Tests: named, Arrange–Act–Assert with one Act, no mocks

- **Extended in `palette.test.ts`:**
  - `textSurfaces` (`:109`) gains `mine` and `accent-soft`, so `text`, `text-muted` and `accent-text` are checked on all seven. The separate `mine` line and the dark-only branch at `:118` are removed. `danger` is checked on the same seven.
  - `boundaryPairs` (`:131`) checks `icon` and `focus` on the seven surfaces, and `accent` on `bg`, `surface`, `field`, `sidebar`, `mine` and `accent-soft`.
  - The tests at `:195` and `:204` cover these pairs unchanged.
- **Changed in `palette.test.ts`:** "every palette value keeps 4.5:1 on bg and surface in the %s theme" (`:232`) reports the failing key and background pairs, as `failingPairs` does, instead of only the minimum. A failure then names the pair, for example `plum on surface`. The comparison stays unrounded with no tolerance, so `plum` at 4.502 is guarded at exactly 4.5. This is the plum margin guard.
- **New in `palette.test.ts`:**
  - "each relationship colour keeps 4.5:1 with the avatar initials colour in the %s theme". Arrange: the eight colours and `on-palette`. Act: compute the ratios. Assert: the failing list is empty. It replaces the 16 % tint test at `:242`.
  - "the dark surface levels step at least 1.08:1 from sidebar to bg to surface to field to hover". Arrange: the five dark tokens in order. Act: compute the consecutive ratios. Assert: none is below 1.08. Option A's lowest step is 1.084. This guards the outcome the owner asked for.
- **Changed in `Avatar.test.tsx`:** a new test, "an initials avatar on a relationship colour fills with that colour and draws its initial in on-palette", asserts the classes `bg-plum` and `text-on-palette`. `:22` (the glyph on `bg-hover`) is unchanged.
- **End-to-end, values updated:**
  - `smoke.spec.ts:82` keeps rgb(36, 34, 29); `:83` expects rgb(99, 93, 81).
  - `smoke.spec.ts:66` also asserts that the current item's `background-color` is `accent-soft` rgb(226, 235, 202), within the same single Act.
  - `smoke.spec.ts:519` expects rgb(38, 33, 25).
  - `smoke.spec.ts:532` keeps rgb(245, 241, 232).
  - `messages.spec.ts:1277` is renamed "the time and quoted snippet of one's own and another's message both use the muted colour in the light theme". It expects rgb(99, 93, 81) at `:1285`–`1288`.
  - `messages.spec.ts:1300` expects rgb(188, 179, 161).
  - `schedule.spec.ts:1889` keeps rgb(248, 236, 234), `:1890` keeps rgb(185, 68, 47) and `:1908` keeps rgb(255, 255, 255). The light `live-tint`, `live` and `surface` are unchanged, and these tests must still pass.
- No focus move changes, so no new `toBeFocused` test is needed.

## Rendered-screen review

Pending implementation. It follows [ovc-verify, Rendered-screen review](../../.claude/skills/ovc-verify/SKILL.md#rendered-screen-review): the local stack through `tools/dev-env.sh` with synthetic accounts and content only, the built-in browser, never during a gate or an end-to-end run, and screenshots kept in the session's scratch folder.

- **Screens.** Every screen reaches the shared tokens, so all of them are reviewed.
  - Tutor: Today; Messages (list, a conversation with own and others' bubbles, unread, a read-only channel); Schedule week, month and list, with quick create and a live lesson; New lesson; Students (list and card); Groups; Homework (library, builder, issued, review); Library; every Settings section; the lesson lobby.
  - Student: Home (with a live lesson); Homework and an assignment; Messages; My tutors with the tutor filter and tutor dots and avatars in all eight colours; Settings.
  - Public: Welcome, `/login`, `/signup`, forgot and reset password, verify email, an invitation, the three legal pages, Not found.
  - Phone frame: the bottom bar and the More sheet.
- **States:** filled, empty and error where reachable, plus focus rings on a current `accent-soft` item.
- **Widths:** 1440 and 390 px, plus the skill's 1280, 800 and 360 px, for every screen.
- **Themes:** light and dark, each set explicitly and also through `system`.
- **Skill:** local `ui-design-review:ui-review`, or `design:design-critique` with `design:accessibility-review`, with no remote connector.
- **Checks:**
  - distinct dark levels (page, sidebar, panel, field, hover), and the dark theme no longer reading as all black;
  - the current item identifiable without colour in light, where `accent-soft` is invisible against `sidebar`;
  - a clipped or illegible initial in any colour;
  - the own bubble against others' bubbles in both themes;
  - one primary action per view.
- **Record:** a table of screen, state, role, width, theme, skill, finding and resolution.

## Verification tier and security trigger

**Standard tier. The security trigger is not met.** The change touches token values, class names of three presentational components, tests and design documents. It touches no route, authorization, rendering of untrusted content, CSP, configuration or dependency, and maps to no threat. The trigger is reassessed against the final diff, and it is met if the renderer, the CSP or any configuration changes. One fresh standard reviewer checks the complete diff, with the Rendered-screen review section as items to check.

## Change checks as a CI change run

`gh workflow run gate.yml --ref main -f sha=<40-hex commit> -f scope=change -f jobs=frontend-checks,docs-checks,e2e,backend-tests,backend-checks`

- `frontend-checks` covers `typecheck`, `lint`, `format:check`, `test` (the palette and Avatar tests), `build`, `check:classes` and `check:bundle`.
- All 12 `e2e` shards run, and all 3 `backend-tests` shards because `frontend/e2e/` changes (`docs/development.md:189`).
- `docs-checks` runs for the Markdown, and `backend-checks` runs Gitleaks.

Dispatch only while no gate is claimed, queued or running. No local checks. The coordinator's `full` run is the merge gate.

## Acceptance criteria, checkable without asking a person

1. Every test named above passes in the change run on the candidate commit.
2. `palette.test.ts` passes. Its computed pairs include at least these, each at or above its minimum:
   - dark `plum` on `surface` ≥ 4.5 (4.502);
   - dark `danger` on `mine` ≥ 4.5 (4.56) and on `accent-soft` ≥ 4.5 (4.71);
   - light `ochre` and `slate` on `bg` ≥ 4.5 (4.59 each);
   - light `text-muted` on `mine` ≥ 4.5 (5.13);
   - dark `text-muted` on `mine` ≥ 4.5 (4.97) and on `accent-soft` ≥ 4.5 (5.13);
   - dark `icon` on `mine` ≥ 3 (4.17);
   - `border-strong` on `hover` ≥ 3 (3.23 light, 3.78 dark);
   - the accent bar on `sidebar` ≥ 3 (5.17 light, 10.14 dark);
   - `on-palette` on every relationship colour ≥ 4.5 (lowest 5.17 light, 5.12 dark);
   - closest key pair ≥ 20 (21.7 light, 24.4 dark), and closest key to a state colour ≥ 12 (18.5 light, 15.5 dark);
   - dark surface steps ≥ 1.08 (lowest 1.084).
3. `git grep -n "data-own\] \[data-bubble\]" frontend/src/styles.css` prints nothing.
4. `git grep -n -i "accent-soft:" frontend/src/styles.css` and `git grep -n -i "on-palette:" frontend/src/styles.css` each print one light and one dark definition; for `accent-soft` these are R15's lines, kept as the single definition.
5. `git grep -n -i "color-bg: #262119" frontend/src/styles.css` and `git grep -n -i "color-moss: #82ac79" frontend/src/styles.css` each print one line.
6. `git diff --name-only main -- docs` prints only `docs/decisions/0010-quiet-visual-language.md` and `docs/product.md`, and their changed wording is marked pending owner review.
7. `check:bundle` passes within the 185.0 KB budget of the development guide (raised from 184 KB by the owner on 2026-12-01). The readiness report quotes the figure against the base run.
8. The rendered-review table covers every listed screen, width and theme, with each finding resolved or recorded.

## Entry-bundle impact

`styles.css` belongs to the entry. Two new tokens per theme and one deleted rule come to about +0.05 KB gzip, and the changed hex values are the same length. The class changes in `palette.ts`, `Sidebar.tsx` and `SettingsNav.tsx` replace strings of similar or shorter length; `palette.ts` loses its `color-mix` expressions. The estimate is under +0.1 KB against about 0.7 KB of headroom. If the entry grows by more than 0.2 KB, the cause is found first. The budget is never raised.

## Known-limitations rows

None planned. Rows are added only under the after-fix and rerun rules. The light rule that `live` text stays off `sidebar`, `hover` and `accent-soft` remains a usage rule, not a limitation.

## Risks

- **The `plum` margin.** Dark `plum` on the new dark `surface` is 4.502:1. Any later lift of dark `surface` or change of `plum` fails it. The unrounded palette test names the pair, and a fix changes the value, never the threshold. Dark `danger` on `mine` (4.56), light `ochre` and `slate` on `bg` (4.59) and the dark `sidebar` → `bg` step (1.084 against 1.08) are guarded the same way.
- **Invisible light fill.** `accent-soft` is 1.01:1 against the light `sidebar`, so in light the current item shows only by its bar and weight. The rendered review checks that this reads as current. If it does not, the owner gets a darker light value with its pairs.
- **The owner's earlier choices.** The values revise the palettes the owner fixed on 2026-11-27 within their hue. The mockup palette chosen first on 2026-12-01 is withdrawn. A tweaked export from the comparison page would replace the tables, as the owner decisions section says.
- **`mine` close to `accent-soft`.** The own bubble (`#E0E7CD` / `#3D4328`) and the current item (`#E2EBCA` / `#39421B`) look alike. They never sit on each other, and the tokens stay separate.
- **Pinned colours elsewhere.** A test or snapshot not found by the grep above may pin an old value. The change run's e2e shards would expose it.
- **A presence dot on filled avatars.** `states.md:464` specifies a `success` dot on the avatar for "online", which is not drawn today. On the new fills it would reach only 1.11 to 1.47:1 in light and 1.00 to 1.69:1 in dark. Whoever implements it needs a `surface` ring around the dot, and this change records that requirement in the avatar rule of `tokens.md`.
