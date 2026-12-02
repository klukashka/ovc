# Palette vividness: reference study, checked 2026-12-01

Status: agent research, checked 2026-12-01 from public sources; decides nothing. Product palettes are volatile; recheck before relying on them. Supplies the reference study that the AGENTS.md UI work rule requires for a change of the colour tokens after the owner's demo feedback that the interface looks too pale, and that the dark theme in particular reads as all black; he asks for more vivid, less washed-out colour in both themes with contrast kept. It builds on the [themes reference study](ui-reference-themes-2026-11-27.md), which covered how Telegram, Notion, Linear, GitHub Primer, Apple and Material organise themes and prove contrast; this study adds only palette values, surface steps and colour saturation. "FP" marks a first-party source, "TP" a third-party one; numbers refer to the source list at the end.

## Scope and OVC baseline

The subject is how much colour the interface carries: the lightness steps between the dark surfaces, the chroma (colourfulness) of neutrals, the accent, the status colours and the tutor and group colours, and where components use colour. Layout, typography and the token names are out of scope.

OVC today, per [tokens: Colours](../design/web/tokens.md#colours) and `frontend/src/styles.css` at `903593e`: the owner's "Warm paper" and "Warm paper · night, ink" palettes adopted by redesign R0, an olive accent used for "the one primary button per view", and eight tutor colours kept "muted and earthy" on purpose so they do not compete with the accent.

### Method

Computed on 2026-12-01 with a small script in the session's scratch folder: WCAG 2.2 relative luminance and contrast ratio (the formula of `frontend/scripts/palette.test.ts`, unrounded comparison), CIE L\* (perceived lightness, 0 black to 100 white), OKLCH lightness L, chroma C and hue H (C below about 0.02 reads as grey; vivid interface accents sit around 0.13 to 0.20), and CIE76 distances for the tutor palette. Thresholds: 4.5:1 for text (SC 1.4.3), 3:1 for icons, control boundaries and the focus ring (SC 1.4.11) [themes study, 14, 16].

### Current tokens

| Token | Light | L\* | C | Dark | L\* | C |
|---|---|---|---|---|---|---|
| `sidebar` | `#EDE8DC` | 92.1 | 0.017 | `#1F1C17` | 10.4 | 0.010 |
| `bg` | `#F5F1E8` | 95.2 | 0.013 | `#1B1914` | 8.8 | 0.010 |
| `surface` | `#FFFFFF` | 100.0 | 0.000 | `#24211B` | 12.9 | 0.012 |
| `field` | `#FFFFFF` | 100.0 | 0.000 | `#2A2720` | 15.7 | 0.013 |
| `hover` | `#E9E3D6` | 90.4 | 0.019 | `#2F2B24` | 17.7 | 0.014 |
| `mine` | `#DDE0D5` | 88.7 | 0.015 | `#333727` | 22.2 | 0.028 |
| `border` | `#DDD6C6` | 85.8 | 0.023 | `#3A362D` | 22.7 | 0.016 |
| `border-strong` | `#857C6B` | 52.4 | 0.027 | `#7D7667` | 49.9 | 0.024 |
| `text` | `#24221D` | 13.3 | 0.010 | `#EFE9DC` | 92.5 | 0.018 |
| `text-muted` | `#6A6458` | 42.6 | 0.020 | `#ADA593` | 67.9 | 0.027 |
| `icon` | `#736C60` | 45.9 | 0.020 | `#9C9587` | 61.9 | 0.022 |
| `accent` | `#56632F` | 39.8 | 0.077 | `#A7B47A` | 71.1 | 0.080 |
| `accent-text` | `#4B5729` | 34.9 | 0.070 | `#BCC88F` | 78.5 | 0.077 |
| `success` | `#2E6B4F` | 40.7 | 0.079 | `#86C3A4` | 74.0 | 0.077 |
| `warning` | `#8A5A12` | 42.4 | 0.103 | `#D9A75E` | 71.7 | 0.108 |
| `danger` | `#A3352A` | 38.7 | 0.147 | `#E58A7C` | 66.7 | 0.114 |
| `info` | `#3F5E7A` | 38.7 | 0.058 | `#93B3D1` | 71.6 | 0.056 |
| `live` | `#B9442F` | 45.2 | 0.156 | `#E8907F` | 68.5 | 0.111 |
| `moss` (tutor and group colour) | `#2B5037` | 30.7 | 0.060 | `#848F7E` | 58.1 | 0.028 |
| `plum` (tutor and group colour) | `#7A5E81` | 43.8 | 0.063 | `#B183AE` | 60.5 | 0.082 |

The other six tutor colours range from C 0.016 (`ink`, grey by design) to 0.103 (`slate`) in light and 0.018 to 0.093 in dark.

### Key contrast pairs (current)

| Pair | Light | Dark |
|---|---|---|
| `text` on `bg` / `surface` / lowest surface | 14.10 / 15.89 / 11.88 (`mine`) | 14.52 / 13.27 / 10.11 (`mine`) |
| `text-muted` on `bg` / `surface` / lowest surface | 5.21 / 5.87 / 4.39 (`mine`, fails, covered by the own-bubble usage rule) | 7.18 / 6.56 / 5.00 (`mine`) |
| `accent` on `bg` / `surface` (graphic, 3:1) | 5.78 / 6.52 | 7.91 / 7.22 |
| `accent-text` on `bg` / lowest surface | 6.91 / 5.83 (`mine`) | 9.87 / 6.87 (`mine`) |
| `on-accent` on `accent` (button label) | 6.52 | 7.91 |
| `border-strong` lowest, on `hover` | 3.22 | 3.12 |
| `warning` on `mine` | 4.42 (fails if a status word ever stands in a bubble) | 5.62 |

### Why it reads pale, and why the dark theme reads as all black

1. **The dark theme is not darker than its peers.** `bg` has L\* 8.8, about Telegram Web's night background (8.2) and lighter than GitHub dark (5.0) and the Material 3 baseline dark surface (5.8), table below. Raw darkness is not the cause.
2. **Its levels nearly merge.** `bg` → `sidebar` is a 1.034:1 step (1.6 L\*), `sidebar` → `surface` 1.058:1 (2.4 L\*) and `bg` → `surface` 1.094:1 (4.1 L\*). The page, the sidebar and the panels sit within 4 L\* of each other, so the frame reads as one dark plane. Material 3's baseline steps its surface containers 4 → 6 → 10 → 12 → 17 → 22 tone, and Telegram Web separates `bg` and `surface` by 4.5 L\*; OVC's sidebar is lighter than the page by only 1.6 L\*, so it neither recedes (as Linear's dimmer sidebar does [themes study, 5]) nor stands out.
3. **Everything is nearly grey.** Dark neutrals have C 0.010 to 0.014 at a warm brown hue, which at this lightness reads as brown-black, the muddiness Linear warns about [themes study, 5]. The accent has C 0.080 in both themes, against 0.159 (Telegram night), 0.169 (GitHub dark), 0.135 (the mockup in option D) and 0.192 (neofamily's pink); `info` has C 0.056 and dark `moss` 0.028, which is grey. The dark accent `#A7B47A` is a pastel olive at L\* 71.
4. **Colour has almost no area.** By rule the accent fills only the one primary button per view and a 2 px tab underline, tutor colours are 8 px dots, status colours are words, and selected and current items use the neutral `hover` fill. With few coloured pixels and low chroma, both themes read as washed out even where contrast is high.

The light theme shares causes 3 and 4: its neutrals have C 0.013 to 0.019, the accent is a dark, dull olive (L\* 39.8, C 0.077), and the status colours are dark (L\* 38 to 45) with C 0.06 to 0.10 apart from `danger` and `live`.

## How the compared products solve it

### Telegram

- Telegram Web K's theme table (its open-source client) sets night `background-color` and `body-background-color` `#181818`, `surface-color` `#212121`, `secondary-text-color` `#AAAAAA` and `primary-color` `#8774E1`, a saturated violet, as the accent and the outgoing-message colour [1].
- Its "tinted" theme, ported from the Android "Dark Blue" theme, tints every neutral blue: background `#151E27`, surface `#1D2733`, incoming bubble `#232E3B`, secondary text `#7D8B99`, accent `#3685FA` [1].
- The day theme uses background `#F4F4F5`, surface `#FFFFFF`, accent `#3390EC` and a green outgoing colour `#5CA853` [1].
- Avatars are two-stop gradient fills in seven saturated hues (for example `#FF845E` to `#D45246`, `#5CAFFA` to `#408ACF`) [2].
- Computed: night `bg` → `surface` 1.103:1 (4.5 L\*), tinted 1.115:1 (4.4 L\*); night accent on surface 4.31:1 and tinted accent 4.24:1, below 4.5:1 for text; tinted secondary text on surface 4.33:1, below 4.5:1.

### Discord

- Four base themes, Light, Ash, Dark and Onyx, are available to everyone [3]. Ash is the earlier dark theme renamed, with contrast improved to meet accessibility standards, and Onyx is the true-black option: "true black backgrounds, not very dark gray" [4].
- Contrast and saturation can be adjusted in the accessibility settings [4]. The 2025 redesign aimed to improve legibility and reduce visual noise [5, TP].
- Discord offers grey dark themes as the default and true black only as an opt-in; its surface hex values are not published in the sources read (unverified).

### Linear

- The later refresh chose a warmer grey that stays crisp, "but less saturated", softened borders and dimmed the sidebar a few notches so the content leads [6]; its contrast input generates high-contrast variants [themes study, 4]. No palette values are published.
- Linear is the counter-example: a deliberately quiet palette, not a vivid one. Its lesson for OVC is that warm low-chroma greys risk mud, and that a dimmer sidebar gives the frame its depth.

### GitHub Primer

Values from `@primer/primitives` 11.10.0 [7]:

| Role | Light | Dark | Dark dimmed |
|---|---|---|---|
| `bgColor-default` | `#FFFFFF` | `#0D1117` | `#212830` |
| `bgColor-muted` | `#F6F8FA` | `#151B23` | `#262C36` |
| `bgColor-inset` | `#F6F8FA` | `#010409` | `#151B23` |
| `fgColor-default` | `#1F2328` | `#F0F6FC` | `#D1D7E0` |
| `fgColor-muted` | `#59636E` | `#9198A1` | `#9198A1` |
| `fgColor-accent` | `#0969DA` | `#4493F8` | `#478BE6` |
| `borderColor-default` | `#D1D9E0` | `#3D444D` | `#3D444D` |
| `bgColor-accent-emphasis` | `#0969DA` | `#1F6FEB` | `#316DCA` |

- Computed: dark dimmed lifts the page to L\* 15.8, nearly twice OVC's 8.8, and lowers text to L\* 85.8 (10.28:1) for a softer, less black look; dark keeps L\* 5.0 but steps to `bgColor-muted` by 4.6 L\*.
- Accent chroma is high in every mode (C 0.15 to 0.20). Dark `fgColor-accent` reaches 5.59:1 on `bgColor-muted`; the dimmed accent falls to 4.08:1 on its muted background, so Primer accepts sub-4.5 accent text there or uses it only for larger text (unverified which).

### Material Design 3

- The Android guide says the baseline dark background and surface are dark grey rather than black, and that tonal surface colours replaced the earlier elevation overlays [8].
- The Material Web token set v0.192 maps dark `surface` to neutral tone 6 (`#141218`), the containers to tones 4, 10, 12, 17 and 22 (`#0F0D13` to `#36343B`), and `primary` to tone 80 (`#D0BCFF`, C 0.095), a light, desaturated accent on dark [9].
- Computed: `surface` → `surface-container` 1.141:1 (6.4 L\*), container → high 1.13:1, high → highest 1.18:1, so each level differs by about 5 L\*, wider than OVC's 1.6 to 2.9 L\* steps.

### Apple Human Interface Guidelines

- Dark-mode values in the Colour guideline's table: `systemGray6` `#1C1C1E` (Increase Contrast `#242426`), `systemBlue` `#0091FF` (Increase Contrast `#5CB8FF`), `systemGreen` `#30D158` [10]. The dark system colours are brighter and more saturated than the light ones, not desaturated (computed C 0.19 to 0.21).
- Apple asks for colours that work in light, dark and Increase Contrast contexts, and for custom colours with dark and increased-contrast variants [10]; dimmer base and brighter elevated backgrounds show layering [themes study, 11].

### neofamily.ru (the owner's reference, an exam-preparation school)

`robots.txt` disallows addresses with query strings and the paths for variants, settings, classes, favourites and homework, and allows the rest; only the public home page was fetched, and colours were counted from its inline styles [11].

- A light, cool page: background `#F9F8FB` and `#F6F6FF` (a faint lavender), white cards, dark violet text `#302A3E` (13.76:1 on white).
- One loud brand colour: pink `#F35B94` is the most used colour on the page (C 0.192), with a deeper `#DC265C` and blue `#2B71F6` as second accents.
- Large pastel fills give the page its colour: per-subject cards in lime `#E5F2BD` (biology), lavender `#DEE1FA` (chemistry), apricot `#FEE7B4` (Russian), pale pink `#FCE7F0`, plus lime `#CBE57B`, yellow `#FFE98D` and violet `#8881FF` accents. The pastels carry dark text, so their own contrast does not matter.
- No dark theme was found in the page's styles.
- Computed: pink on white 3.12:1 and muted text `#8C8798` on white 3.48:1, both below 4.5:1 for text; the vividness comes from colour area (fills), not from coloured text.

### Duolingo and Skyeng

- Duolingo's brand guidelines address now redirects to its design blog hub, which lists no palette post [12]; its colours were not checked (unverified). Skyeng was not checked.

## Comparison

| Question | Telegram | Discord | Primer | Material 3 | Apple | neofamily | OVC today |
|---|---|---|---|---|---|---|---|
| Dark page L\* | 8.2 (night), 10.8 (tinted) | Grey default, black opt-in [3, 4] | 5.0 (dark), 15.8 (dimmed) | 5.8 | Not measured | No dark theme | 8.8 |
| Step to the next surface | 4.5 L\* | Unverified | 4.6 / 2.1 L\* | about 5 L\* per level | Brighter elevated levels | n/a | 1.6 to 4.1 L\* |
| Neutral chroma | 0 (night), 0.022 to 0.027 blue (tinted) | Unverified | 0.014 to 0.020 blue | 0.012 violet | 0.004 | 0.004 lavender | 0.010 to 0.014 brown |
| Accent chroma | 0.16 to 0.19 | Unverified | 0.15 to 0.20 | 0.095 (tone 80) | 0.19 | 0.19 | 0.08 |
| Where colour lives | Accent, bubbles, gradient avatars | Saturation setting [4] | Accent text and buttons | Primary containers | System colours | Pastel fills, pink brand | One primary button, 8 px dots |

The common pattern: dark neutrals either neutral grey or carrying a slight, deliberate hue tint; surface steps of about 4 to 6 L\*; an accent of chroma 0.13 to 0.20; and colour spread over areas (bubbles, avatars, fills), not concentrated in one button.

## Options for OVC

All options keep the token names, the WCAG AA thresholds and the usage rules of [tokens: Colours](../design/web/tokens.md#colours) unless a row says otherwise. Values are proposals, generated in OKLCH and checked against every text, icon and boundary pair the tokens table lists; each needs the owner's choice, because the owner fixed the current values on 2026-11-27.

### Option A: lift and spread the dark surfaces, saturate the accent and status colours

Keeps the warm hue of both palettes. Dark: the sidebar recedes below the page (as Linear's and the mockup's do), the page is lifted to L\* 13, and each level is about 3 to 5 L\* apart. Both themes: accent chroma rises from 0.08 to 0.13 (dark) and 0.11 (light), and status colours gain chroma.

| Token | Light now | Light A | Dark now | Dark A |
|---|---|---|---|---|
| `sidebar` | `#EDE8DC` | unchanged | `#1F1C17` | `#1E1A13` (L\* 9.5) |
| `bg` | `#F5F1E8` | unchanged | `#1B1914` | `#262119` (13.0) |
| `surface` | `#FFFFFF` | unchanged | `#24211B` | `#302B22` (17.8) |
| `field` | `#FFFFFF` | unchanged | `#2A2720` | `#363127` (20.5) |
| `hover` | `#E9E3D6` | unchanged | `#2F2B24` | `#3D372E` (23.4) |
| `mine` | `#DDE0D5` | `#E0E7CD` | `#333727` | `#3D4328` (27.2) |
| `border` | `#DDD6C6` | unchanged | `#3A362D` | `#4D473C` |
| `border-strong` | `#857C6B` | unchanged | `#7D7667` | `#9B917E` |
| `text-muted` | `#6A6458` | `#635D51` | `#ADA593` | `#BCB3A1` |
| `icon` | `#736C60` | `#6C6559` | `#9C9587` | `#ABA494` |
| `accent`, `focus` | `#56632F` | `#4F6815` | `#A7B47A` | `#B9D06B` |
| `accent-hover` | `#4A5628` | `#435905` | `#B5C189` | `#C7DD81` |
| `accent-text` | `#4B5729` | `#485F0F` | `#BCC88F` | `#C7DC88` |
| `success` | `#2E6B4F` | `#0B6F49` | `#86C3A4` | `#6ED2A0` |
| `warning` | `#8A5A12` | `#8F5800` | `#D9A75E` | `#F0B55D` |
| `danger` | `#A3352A` | `#AE2F25` | `#E58A7C` | `#F98F81` |
| `info` | `#3F5E7A` | `#1A609E` | `#93B3D1` | `#88C0F9` |
| `live` | `#B9442F` | unchanged | `#E8907F` | `#FD8D78` |

Results (lowest surface named):

| Measure | Light A | Dark A |
|---|---|---|
| Surface steps | unchanged | `sidebar` → `bg` 1.084, `bg` → `surface` 1.137, `surface` → `field` 1.088, `field` → `hover` 1.098, `hover` → `mine` 1.139 |
| `text` lowest | 12.43 (`hover`) | 8.54 (`mine`) |
| `text-muted` lowest | 5.11 (`hover`); 5.13 on `mine`, which retires the light own-bubble override | 4.97 (`mine`) |
| `accent-text` lowest | 5.63 (`hover`) | 6.90 (`mine`) |
| Status words lowest | `warning` 4.61 (`hover`) | `danger` 4.56 (`mine`) |
| `live` on `bg` / `surface` | 4.74 / 5.34 | 7.05 / 6.20 |
| `accent` (graphic) lowest | 4.94 | 6.05 |
| `on-accent` on `accent` / `accent-hover` | 6.32 / 7.87 | 10.28 / 11.78 (`on-accent` stays `#1B1914`) |
| `icon` lowest | 4.51 | 4.17 |
| `border-strong` lowest (`hover`) | 3.22 | 3.78 |
| Tutor colours on dark `bg` / `surface` | unchanged | lowest `plum` 4.50 on `surface` (4.502, passes narrowly), `slate` 4.64 |
| `live-tint` (dark, unchanged `#3F3129`) | unchanged | `text` 10.32, `text-muted` 6.00 |

Every pair passes. The light theme changes little in its surfaces; its gain is a greener, more saturated accent and clearer status colours. The light `live` label on `sidebar` stays at 4.37:1 and keeps its usage rule.

### Option B: accent-tinted neutrals

Option A's lightness steps, with every neutral tinted toward the olive accent hue (H 115 to 120, C 0.020 to 0.035) instead of brown, as Telegram's tinted theme tints its neutrals blue [1]. The accent, status and text values are option A's.

| Token | Light B | Dark B |
|---|---|---|
| `sidebar` | `#E6EAD6` | `#191C12` |
| `bg` | `#F1F2E2` | `#202317` |
| `surface`, `field` | `#FFFFFF`, `#FFFFFF` | `#2A2D20`, `#303425` |
| `hover` | `#E1E5CE` | `#363A2B` |
| `mine` | `#DBE5C4` | `#3C4729` |
| `border` | unchanged | `#464A39` |
| `border-strong` | `#7B7F67` | `#8F967E` |
| `text-muted` | `#5E5F4F` | `#B3B79E` |
| `icon` | option A | `#A4A792` |

Results: two pairs fail and would need another value: light `warning` on `mine` 4.49:1 and dark `danger` on `mine` 4.36:1. Everything else passes (light `text-muted` lowest 4.97, dark 4.79; `border-strong` lowest 3.21 light, 3.80 dark). Tinting gives a coloured, not black, dark theme, but every surface turns olive-green, which moves away from the owner's "warm paper" and "night, ink" choice more than A does, and makes the olive accent stand out less against its own tint.

### Option C: colour in components (on top of A)

Option A's values plus colour with area:

| Change | Token delta | Contrast |
|---|---|---|
| Selected and current items (current sidebar item, selected chat row, current topic) get an accent-tinted fill and a 3 px accent bar instead of the neutral `hover` | new `accent-soft`: light `#E2EBCA`, dark `#39421B` | `text` 12.84 / 8.82, `text-muted` 5.28 / 5.13, `icon` 4.66 / 4.30; the accent bar on `sidebar` 5.17 / 10.14 |
| Avatars without a photo are filled with the person's or group's tutor colour, initials on top | no new colour; light initials `#FFFFFF`, dark initials in `bg` | light lowest 5.17 (`slate`, `ochre`); dark lowest 5.12 (`plum`) |
| Dark `moss` regains its colour (it is grey today, C 0.028) | dark `moss` `#848F7E` → `#82AC79` (C 0.086) | 6.18 on A `bg`, 5.44 on A `surface`; palette distances stay at closest pair 24.4 (`clay`–`ochre`) and closest to a state colour 15.5 (`slate`–`info`), above 20 and 12 |
| Optional: navigation icons in a tutor-palette colour per section | none | light: `slate`, `ochre` and `teal` fall to 4.04 to 4.24 on `hover`, above 3:1 for icons; dark: `plum` 3.42 and `slate` 3.52 on `accent-soft`, above 3:1 |

This changes two written rules: "the one primary button per view" stays, but the accent also tints current items, and the tutor colours' "muted and earthy" intent gives way to fills. Both need the owner's decision. Avatars must keep the name beside them, as tutor dots do today, so colour is never the only cue.

### Option D: the mockup palette

A static mockup prepared for the owner's review on 2026-12-01 (not committed) uses a cooler palette in dark and a slightly deeper warm palette in light, with five coloured avatar fills `--a1` to `--a5`.

| Token | Light D | Dark D |
|---|---|---|
| `sidebar` | `#ECE7DC` | `#101217` (L\* 5.5) |
| `bg` | `#F6F3EC` | `#14161B` (7.2) |
| `surface` | `#FFFFFF` | `#1D2028` (12.3) |
| `field` | `#FFFFFF` | `#20232C` (13.8) |
| second surface (OVC's `hover` role) | `#F2EEE5` | `#252935` (16.7) |
| `border` / `border-strong` | `#DDD6C6` / `#8A8170` | `#2F3442` / `#4A5164` |
| `text` / `text-muted` / `icon` | `#1F1D18` / `#615B50` / `#6F685C` | `#F1EFE9` / `#A4A8B6` / `#8E93A3` |
| `accent` / `accent-hover` / `on-accent` | `#4F6A1E` / `#435B18` / `#FFFFFF` | `#B8D36A` / `#C8E07E` / `#14161B` |
| `accent-soft` | `#E6EDD3` | `#2C3420` |
| `live` / `info` / `warning` / `success` | `#C2412B` / `#2F63B5` / `#9A6210` / `#227A55` | `#FF8F7A` / `#7FB2FF` / `#F2B55C` / `#6FD3A8` |
| avatars `a1` to `a5` | `#3466C9` `#C04F73` `#23887A` `#A8761F` `#6D4FC0` | `#5B8DEF` `#E07A9A` `#4FB7A6` `#D6A24A` `#9B7BE3` |

Results:

- Passes: dark `text` lowest 11.28, `text-muted` 5.47, accent 7.76 and status words 6.00 or more, all on `accent-soft`; `on-accent` 10.83 dark and 6.15 light; light `text-muted` 5.46 and `accent-text` 4.99 on `sidebar`.
- **Fails, dark `border-strong`:** `#4A5164` gives 1.83 to 2.37:1 on every surface a control sits on, below 3:1 for input and button outlines. `#6D7487` restores 3.11 to 4.01:1.
- **Fails, avatar initials:** the mockup draws white initials. Dark fills give 2.30 to 3.31:1 with white; initials in `#14161B` give 5.46 to 7.87:1. Light `a3` (4.31) and `a4` (3.98) fail with white.
- **Fails if used there, light status words on `sidebar`:** `success` 4.28 and `warning` 4.13.
- Its dark surfaces are darker than OVC's today (page L\* 7.2, sidebar 5.5) and its steps are no wider (`sidebar` → `bg` 1.035, `bg` → `surface` 1.111, `surface` → `field` 1.038). Its livelier look comes from the cool blue-grey hue (C 0.010 to 0.026 at H 268), the accent at C 0.135, brighter status colours and the coloured avatars, not from lighter surfaces.
- It changes the owner's "night, ink" warm dark palette to a cool one, so it reopens that decision.

The owner's reaction to the mockup will refine this option.

## What OVC adopts (recommendation, for the owner's choice)

- **Option A plus option C** fits the request best. It answers each measured cause: wider surface steps with a receding sidebar (Material 3 [9], Linear [6]), an accent and status colours at chroma comparable to Telegram, Primer and Apple [1, 7, 10], colour with area through `accent-soft`, avatar fills and a coloured `moss` (Telegram's avatars [2], neofamily's fills [11]). It passes every pair without new usage rules and retires the light own-bubble override. It keeps the owner's warm hue, so it revises the values of the 2026-11-27 palettes rather than replacing them.
- **From option D, if the owner prefers its feel:** its cool dark hue and its avatar fills can replace A's warm dark neutrals, with three fixes: `border-strong` `#6D7487` or lighter, dark initials on dark avatar fills and light `a3` and `a4` darkened, and light `success` and `warning` kept off `sidebar` or darkened. Its surfaces are best lifted to A's steps, since its own are darker than today's.
- **Every adopted pair joins `palette.test.ts`**, including `accent-soft` and the avatar fills with their initials, as R0 already does for the existing pairs.

## Where OVC differs and why

- **No true black option** (unlike Discord's Onyx [4]): the complaint is that the theme reads as black; a black theme would be a separate proposal.
- **No gradients on avatars or bubbles** (unlike Telegram [1, 2]): ADR-0010's quiet visual language and the redesign plan's flat backgrounds stay, so fills are flat colours.
- **No sub-4.5 coloured text** (unlike Telegram's accent text on surface at 4.31 and 4.24, neofamily's pink at 3.12 and Primer's dimmed accent at 4.08): OVC keeps AA for every text pair; vividness comes from fills and saturation, not from lighter coloured text.
- **No user saturation or contrast settings** (unlike Discord [4]): out of scope; the system theme option stays.

## Open points for the task plan

- Which option or combination the owner picks, and whether option D's cool dark hue replaces the warm "night, ink".
- Whether the light theme's surfaces should also change (only option B tints them); option A leaves them and changes only the coloured tokens.
- The exact consumers of `accent-soft` (sidebar current item, chat-list selected row, Settings navigation, homework topic list) and whether the 3 px accent bar is used.
- Whether coloured navigation icons are wanted at all, since they add colour without meaning and compete with status colours.
- Rendered review of the chosen option in both themes on Today, Messages, Schedule and a homework page, at phone and desktop widths, before values are fixed.
- `live-tint` and the tutor-colour tests (CIE76 distances, 4.5:1 on `bg` and `surface`) recomputed on the chosen `bg` and `surface`; `plum` on option A's dark `surface` passes by only 0.002.

## Unverified

- Discord's surface hex values for Ash, Dark and Onyx; its help article on themes refused the fetch (HTTP 403).
- Notion's dark palette values.
- Duolingo's and Skyeng's current palettes.
- Apple's `systemBackground` dark values; the fetched parts of the Colour guideline gave only `systemGray6`, `systemBlue` and `systemGreen`.
- Whether Primer limits dimmed `fgColor-accent` (4.08:1 on its muted background) to large text.
- Whether neofamily's signed-in pages (disallowed by its `robots.txt`) use the same colours.

## Sources

1. Telegram Web K client source — `src/helpers/themeController.ts` (day, night and tinted theme tables) — <https://raw.githubusercontent.com/morethanwords/tweb/master/src/helpers/themeController.ts> — FP (the open-source code of Telegram's web client) — checked 2026-12-01.
2. Telegram Web K client source — `src/scss/base.scss` (avatar colours, night search field) — <https://raw.githubusercontent.com/morethanwords/tweb/master/src/scss/base.scss> — FP — checked 2026-12-01.
3. Discord — Bring your vibe to Discord with new themes in Nitro (2026-02-19) — <https://discord.com/blog/bring-your-vibe-to-discord-with-new-themes-in-nitro> — FP — checked 2026-12-01.
4. Discord — Improving mobile with squircles, styles and spacing (2026-08-04) — <https://discord.com/blog/improving-mobile-with-squircles-styles-and-spacing> — FP — checked 2026-12-01.
5. Engadget — Discord's redesigned PC app has multiple dark modes (2025-03-25) — <https://www.engadget.com/gaming/pc/discords-redesigned-pc-app-has-multiple-dark-modes-a-new-overlay-and-more-160019822.html> — TP — checked 2026-12-01.
6. Linear — Behind the latest design refresh — <https://linear.app/now/behind-the-latest-design-refresh> — FP — checked 2026-12-01 — no palette values.
7. GitHub Primer — `@primer/primitives` 11.10.0, functional themes `light.css`, `dark.css`, `dark-dimmed.css` — <https://unpkg.com/@primer/primitives@11.10.0/dist/css/functional/themes/dark.css> — FP — checked 2026-12-01; the Primer site's primitives page lists only the light theme.
8. Material Components for Android — Dark theme guide — <https://raw.githubusercontent.com/material-components/material-components-android/master/docs/theming/Dark.md> — FP — checked 2026-12-01 — no hex values; m2.material.io rendered no text for the fetcher.
9. Material Web — tokens v0.192, `_md-sys-color.scss` and `_md-ref-palette.scss` — <https://unpkg.com/@material/web/tokens/versions/v0_192/_md-sys-color.scss> — FP — checked 2026-12-01.
10. Apple — Human Interface Guidelines: Color — <https://developer.apple.com/design/human-interface-guidelines/color> — FP — checked 2026-12-01 — read through its JSON data address; the colour table gives values as image text.
11. neofamily.ru — home page, after `robots.txt` — <https://neofamily.ru/> — FP — checked 2026-12-01 — colours counted from the page's inline styles; no dark theme.
12. Duolingo — design blog hub (the brand guidelines address redirects here) — <https://blog.duolingo.com/hub/design/> — FP — checked 2026-12-01 — no palette found.
