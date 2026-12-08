Status: agent research, checked 2026-12-08. Volatile external facts; sources listed per section.

# Reference study: typographic hierarchy in dense web applications

Question: how do established design systems separate page title, section heading, body, field label, value, secondary text and key figures in application UI, and what does that suggest for a revised OVC type ramp and its usage rules.

Sizes are CSS px (Apple: points). "Ratio" means page title : section heading : body, divided by body size. Values marked **unverified** could not be confirmed on a fetched page on the check date.

## 1. Material Design 3 (Google)

Sources, checked 2026-12-08:
- https://api.flutter.dev/flutter/material/TextTheme-class.html (the "2021 Material 3 type scale" table)
- https://developer.android.com/reference/kotlin/androidx/compose/material3/Typography (role descriptions)
- https://m3.material.io/styles/typography/type-scale-tokens rendered no content to the fetcher; its guidance is unverified.

| Token | Size / line height | Weight |
|---|---|---|
| displayLarge / Medium / Small | 57/64, 45/52, 36/44 | 400 |
| headlineLarge / Medium / Small | 32/40, 28/36, 24/32 | 400 |
| titleLarge | 22/28 | 400 |
| titleMedium / titleSmall | 16/24, 14/20 | 500 |
| bodyLarge / Medium / Small | 16/24, 14/20, 12/16 | 400 |
| labelLarge / Medium / Small | 14/20, 12/16, 11/16 | 500 |

- Role semantics (Compose docs): headline is "reserved for short, important text or numerals"; title is "medium-emphasis text that is shorter in length"; labelLarge is button, tab, dialog and card text; labelMedium/Small are "used sparingly to annotate imagery or to introduce a headline".
- Since Compose Material 3 1.5.0 every role has an "Emphasized" variant, described as giving "clearer division of content and drawing users' eyes".
- Hierarchy mechanism: below 22 px, titles and labels differ from body by weight 500, not by colour; three sizes (16, 14, 12) carry body, title and label.
- Ratio example (headlineSmall page heading : titleMedium section : bodyMedium): 24 : 16 : 14 = 1.71 : 1.14 : 1.
- Numerals: headline roles are named for "important text or numerals". Muted colour and minimum size: unverified (the M3 site did not render). Cyrillic notes: none found.

## 2. Apple Human Interface Guidelines (iOS and macOS text styles)

Source, checked 2026-12-08: https://developer.apple.com/design/human-interface-guidelines/typography (read through its JSON data endpoint).

| Style | iOS size / leading, weight | macOS size / line height, weight |
|---|---|---|
| Large Title | 34/41 Regular | 26/32 Regular |
| Title 1 | 28/34 Regular | 22/26 Regular |
| Title 2 | 22/28 Regular | 17/22 Regular |
| Title 3 | 20/25 Regular | 15/20 Regular |
| Headline | 17/22 **Semibold** | 13/16 **Bold** |
| Body | 17/22 Regular | 13/16 Regular |
| Callout | 16/21 | 12/15 |
| Subheadline | 15/20 | 11/14 |
| Footnote | 13/18 | 10/13 |
| Caption 1 / 2 | 12/16, 11/13 | 10/13 (Caption 2 Medium) |

- Every style has an "emphasized" weight (mostly Semibold/Bold), so weight is a second axis independent of size.
- Default and minimum sizes: iOS 17/11 pt, macOS 13/10 pt.
- Headline is the same size as Body and differs only by weight: the section-heading level inside lists and groups is weight, not size.
- Ratio (Large Title : Headline : Body): iOS 34 : 17 : 17 = 2.0 : 1.0 : 1; with Title 3 as section heading 34 : 20 : 17 = 2.0 : 1.18 : 1.
- Guidance quoted: "Adjust font weight, size, and color as needed to emphasize important information"; "avoid light font weights"; "Minimize the number of typefaces you use".
- Secondary text: the semantic colours `secondaryLabel`, `tertiaryLabel` exist in UIKit; the typography page itself gives no rule on their use (secondary-colour guidance unverified here).
- Language: SF ships Arabic, Armenian, Georgian and Hebrew variants; no Cyrillic-specific guidance.

## 3. GOV.UK Design System

Sources, checked 2026-12-08:
- https://design-system.service.gov.uk/styles/type-scale/
- https://design-system.service.gov.uk/styles/headings/
- https://design-system.service.gov.uk/styles/paragraphs/
- https://design-system.service.gov.uk/styles/colour/
- govuk-frontend source on GitHub: `core/_typography.mixin.scss`, `components/summary-list/_mixin.scss`

| Class | Desktop size / line height | Small screens | Weight |
|---|---|---|---|
| govuk-heading-xl | 48/50 | 32/35 | bold |
| govuk-heading-l | 36/40 | 27/30 | bold |
| govuk-heading-m, govuk-body-l (lead) | 24/30 | 21/25 | bold / regular |
| govuk-heading-s, govuk-body | 19/25 | 19/25 | bold / regular |
| govuk-body-s | 16/20 | 16/20 | regular |
| govuk-caption-xl / l / m | 27 / 24 / 19 | | regular, secondary-text colour |

- Default page: h1 = heading-l, h2 = heading-m, h3 = heading-s. Long-form pages shift each up one step.
- Ratio (heading-l : heading-m : body): 36 : 24 : 19 = 1.89 : 1.26 : 1. heading-s is body size, bold.
- Only two weights in use (regular, bold); all headings are bold.
- Label vs value (summary list): key is bold, value regular, both 19 px and the same colour. Weight, not colour or size, separates them.
- Secondary text: one secondary colour (`#484949` on the current colour page), used for captions above headings; captions are large (19 to 27 px), so muted colour is never combined with a small size there.
- Small text: 16 px "sparingly"; the scale has nothing below 16 px. Line heights are multiples of 5 px.
- Tabular numbers: a `govuk-font-tabular-numbers` helper is believed to exist (unverified on the fetched pages). Cyrillic: none (GOV.UK Transport font, English only).

## 4. IBM Carbon (productive vs expressive type sets)

Sources, checked 2026-12-08:
- https://carbondesignsystem.com/elements/typography/type-sets/
- https://carbondesignsystem.com/elements/typography/overview/
- https://carbondesignsystem.com/elements/color/tokens/

Productive set (product UI, 14 px base, fixed sizes):

| Token | Size / line height | Weight |
|---|---|---|
| heading-05 / heading-04 | 32/40, 28/36 | 400 |
| heading-03 | 20/28 | 400 |
| heading-02 (expressive) / heading-01 | 16/24, 14/20 | 600 |
| heading-compact-01 | 14/18 | 600 |
| body-01 / body-compact-01 | 14/20, 14/18 | 400 |
| label-01, helper-text-01, legal-01 | 12/16, letter-spacing 0.32 px | 400 |

- Expressive set uses a 16 px base and fluid headings, for editorial and marketing; it is not for dense containers.
- Scale formula: 12, 14, 16, 18, 20, 24, 28, 32, 36, 42, 54 ... (steps grow by 2, 4, 6 px).
- Hierarchy: "size and weight" together; large headings are Regular or Light, small headings (14 to 16 px) are Semibold. Semibold "suits section headers"; colour is "not for decoration".
- Field label: label-01, 12 px regular, colour `text-secondary` (#525252, described as "supporting text, such as input labels"); helper text `text-helper` (#6f6f6f, "tertiary text"). Carbon is the one source here that separates label from value by size plus colour, not weight.
- Ratio (heading-04 : heading-03 : body-01): 28 : 20 : 14 = 2.0 : 1.43 : 1; heading-01 is body size, Semibold.
- Two muted levels exist (secondary, helper). Minimum size, tabular numbers and Cyrillic: not stated on the fetched pages (unverified).

## 5. Atlassian Design System

Sources, checked 2026-12-08:
- https://atlassian.design/foundations/typography
- https://atlassian.design/foundations/typography/applying-typography

| Token | Size / line height | Weight |
|---|---|---|
| heading.xxlarge / xlarge / large | 32/36, 28/32, 24/28 | bold |
| heading.medium / small / xsmall / xxsmall | 20/24, 16/20, 14/20, 12/16 | bold |
| body.large / body (default) / body.small | 16/24, 14/20, 12/16 | regular |
| metric.large / medium / small | 28/32, 24/28, 16/20 | bold |

- Usage: XL and L for page titles, M for modals, S and XS inside small components, XXS sparingly with body small.
- Rules: heading size at most twice body; 2 to 4 scale steps between heading levels; use heading styles, not bold body, for structure; body M is the component default, medium weight for component text and text beside icons, bold "for rare emphasis".
- Ratio (heading.large : heading.medium : body): 24 : 20 : 14 = 1.71 : 1.43 : 1.
- Key figures: dedicated `metric` styles for numbers, totals and percentages, each paired with body-small regular subtext beneath ("10%" over "capacity"); not for chart axes, legends or billing totals.
- Minimum sizes: 16 px for long-form text; 12 px reserved for fine print.
- Language: avoid all caps for whole words "for readability, accessibility and localisation reasons". Muted-colour rules not on these pages (unverified).

## 6. Shopify Polaris

Sources, checked 2026-12-08:
- Polaris tokens on GitHub: `polaris-tokens/src/themes/base/text.ts`, `.../base/font.ts`, `polaris-tokens/src/size.ts`
- The former usage pages (polaris-react.shopify.com) now redirect to shopify.dev, which has no typography guidance; usage rules below are therefore unverified.

| Variant | Size / line height | Weight |
|---|---|---|
| heading-3xl / 2xl / xl | 36/48, 30/40, 24/32 | bold (700) |
| heading-lg | 20/24 | semibold (650) |
| heading-md / heading-sm | 14/20, 13/20 | semibold (650) |
| heading-xs | 12/16 | semibold (650) |
| body-lg / body-md / body-sm / body-xs | 14/20, 13/20, 12/16, 11/12 | regular (450) |

- Dense admin UI with a 13 px default body; small headings are the same size as body (13 or 14 px) and differ only by weight 650 vs 450.
- Ratio (heading-lg : heading-sm : body-md): 20 : 13 : 13 = 1.54 : 1.0 : 1 (which variant the admin uses for page titles is unverified).
- Non-standard weights (450/550/650) are tuned so regular text is slightly heavier than 400.
- Letter spacing tightens with size (-0.54 px at 3xl to 0 at body). Secondary tone, tabular numbers, Cyrillic: unverified.

## 7. GitHub Primer

Sources, checked 2026-12-08:
- https://primer.style/foundations/typography
- https://primer.style/product/primitives/typography/
- `primer/primitives` on GitHub: `src/tokens/functional/typography/typography.json5` (descriptions)

| Style | Size | Weight | Described use |
|---|---|---|---|
| display | 40 | 500 | hero text for brand-to-product pages |
| title.large | 32 | 600 | page headings for user-created objects (issue, pull request) |
| title.medium | 20 (line height "32px-equivalent") | 600 | default page title |
| title.small | 16 | 600 | same size as body large, heavier |
| subtitle | 20 | 400 | page section or subheadings |
| body.large | 16 | 400 | user content, Markdown |
| body.medium | 14 (≈20 line height) | 400 | "Default UI font" |
| body.small | 12 | 400 | helper or footnote text, "use sparingly" |
| caption | 12/16 | 400 | compact single-line; noted as not passing accessibility requirements for small sizing |

- Guidance quoted: "Refrain from utilizing color as a primary method of emphasis." Weights only through weight tokens.
- Ratio (title.medium : title.small : body.medium): 20 : 16 : 14 = 1.43 : 1.14 : 1. Exact line heights in the token file are inconsistent with their descriptions (unverified).
- Muted colour (`fgColor.muted`) usage rules not found on the colour overview page (unverified). Cyrillic: none.

## 8. Linear and Notion

No published type scale or typography guidelines were found for either product's application UI; nothing is recorded here to avoid guessing.

## 9. Synthesis

### Common patterns

1. **Few working levels.** Dense app UIs really use 4 to 5 levels: page title, section heading, body, a secondary/small size, and occasionally a key-figure style. Display sizes are reserved for marketing or hero pages (M3 display, Carbon expressive, Primer display, Atlassian XXL).
2. **Page title to body is 1.4x to 2.0x.** Primer 1.43, Atlassian 1.71, M3 1.71, GOV.UK 1.89, Carbon 2.0, Apple 2.0. Atlassian makes "heading at most twice body" a rule.
3. **The section heading is a real, always-used level**, either clearly larger than body (GOV.UK 1.26x, Carbon 1.43x, Atlassian 1.43x, Primer subtitle 1.43x) or body size in a heavier weight (Apple Headline, GOV.UK heading-s, Carbon heading-01, Polaris heading-sm, Primer title.small 1.14x). It is never a small muted label.
4. **Steps are large enough to see.** Below 16 px the systems step by 2 px (12/14/16: M3, Carbon, Atlassian, Primer); Polaris is the only one with 1 px steps (12/13/14), and it compensates with weight. No system keeps 12, 13, 14 and 15 px all in use.
5. **Weight before colour.** Label vs value and heading vs body are separated by weight in GOV.UK (bold key, regular value), Apple, Polaris, M3 (500 labels) and Primer ("refrain from color as a primary method of emphasis"). Carbon is the exception: 12 px field labels in `text-secondary`.
6. **One muted level in practice.** GOV.UK has one secondary colour and pairs it with large text; Primer and Atlassian keep small text "sparingly"; Carbon has two (secondary, helper). Muted colour is used for supporting text, not for headings.
7. **Small-size floors.** 12 px is the floor (Atlassian fine print, Primer caption flagged for accessibility); GOV.UK never goes below 16; Apple's floor is 11 pt iOS.
8. **Key figures get their own style.** Atlassian `metric` (16/24/28 bold with body-small caption under it); M3 headline "for numerals". Figures are bold and larger, with the explaining word small and regular beneath.
9. **Line heights on a grid** (GOV.UK multiples of 5, Primer and Carbon on 4).
10. **Language.** No source gives Cyrillic guidance. Atlassian warns against all caps for localisation. That Russian strings run longer than English is general knowledge, not verified here.

### What this suggests for OVC (adopt / differ, briefly)

Current ramp: display 36/44 serif, title 28/36 serif, heading 18/26 w500 (rarely used), body 15/22, strong 15/22 w500, small 14/20, label 13/18 w600 muted (section labels above lists), caption 12/16.

- **Adopt: a section heading that is always used and clearly heavier.** On the rendered OVC screens of 2026-12-08, sections use the 18/26 heading at weight 500, whose step from 15 px body at weight 500 row names is small, while column, field and summary labels use 13 px weight 600 in the muted colour, heavier than the values they introduce. Make the section heading weight 600 in the primary colour (18/26 or 20/28; ratio to body 1.2 to 1.33, in the range of GOV.UK and Carbon), and never head content with a small muted label (no source does this).
- **Adopt: title : body ≈ 1.87 is in range.** Keep title 28/36 serif; the serif plus 28 px already separates the page title. Display 36 only for empty or hero states, as the systems do.
- **Adopt: fewer small sizes, 2 px apart.** Collapse 14, 13 and 12 into at most two (for example 13 secondary and 12 caption, or 14 and 12). A 1 px difference between 13 and 14 or 14 and 15 is not seen as a level.
- **Adopt: weight, not colour, for labels.** Field/row labels vs values: label 500 or 600 in primary colour at body size, or value 500 over a regular label; no muted colour on anything that heads content.
- **Adopt: one muted colour, only for supporting text** (meta, timestamps, helper text), never combined with weight 600 as a heading substitute.
- **Adopt: a key-figure style** (for counts, scores shown to tutors, balances): 24 to 28 px w600, tabular figures, with a 12 to 13 px regular caption under it, after Atlassian `metric`. Whether Golos Text ships a `tnum` feature is unverified and should be checked against the font file.
- **Differ: body 15 px stays** (between Atlassian/Primer 14 and GOV.UK 19) because Cyrillic words are long and the audience is adults reading on laptops and phones; keep 12 px as the floor and avoid all caps for Cyrillic labels.
- **Differ: weights 400/500/600 only** (Golos Text as used); like Atlassian and Polaris, keep 600 for headings and figures, 500 for component text and emphasis, 400 for running text.
