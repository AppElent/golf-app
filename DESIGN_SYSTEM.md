---
version: 2.2.0
description: Design rules selected by platform and interaction.
---

# Design system

<!-- appelent-standards:start -->
## Shared guidance

For UI work, read [general design](docs/standards/general-design.md) and the affected platform:

| Platform | Read |
| --- | --- |
| Browser | [Web design](docs/standards/web-design.md) |
| Native | [Mobile design](docs/standards/mobile-design.md), plus [iOS](docs/standards/ios-design.md) or [Android](docs/standards/android-design.md) |

When the task matches a row, also read:

| Task | Read |
| --- | --- |
| Entering or adjusting a numeric value | [Number fields](docs/standards/number-fields.md) |
| Fullscreen, sheet, or keyboard-anchored editing, or drafts | [Editors](docs/standards/editors.md) |
| Quick creation in a composer pinned to the keyboard | [Keyboard composer](docs/standards/keyboard-composer.md) |
| Row actions, selection, or section menus in a list | [Actionable lists](docs/standards/lists.md) |
| Creating, reviewing, or building from a design study | [Design studies](docs/standards/design-studies.md) |

Project decisions below bind these standards to product components, identity, and justified exceptions.
Conform, improve, or differ as described in [working with standards](CODING_STANDARDS.md#working-with-standards).
<!-- appelent-standards:end -->

## Design System artifact

The canvas design system is the [Fairway Design System artifact](https://claude.ai/artifact/7wJEEjq25dsdd5zmmxiwpN).
Designers and coding agents start from it; product decisions below still bind the code.

## Project decisions

### Mobile (`apps/mobile`)

- **Two looks:** the app's own screens follow the platform (iOS: SwiftUI lists,
  native sheets and toolbars, Liquid Glass; Android: Material). The on-course
  Play screen follows Golfshot GPS: satellite imagery tee → green with the rest
  of the course dimmed (`course.holeMask`), and one yellow target ring.
- **One target ring** (`designs/play/aiming_final.md`): the ring is the magnifier
  and the only way to aim. A tap, a drag and a row of the rail on the left all
  move it; each leg of the line carries its own distance. Never add a second
  marker, handle or loupe.
- **Nothing covers the hole** (`designs/play/hole-view_final.md`): the hole is
  framed beside the rail, and the ring cannot be aimed under it. A notice (GPS,
  offline, the game's standing) is one line inside the hole title, one at a time;
  never float it over the map. The rail lists every target: it gets more compact,
  then merges neighbours, and scrolls only as a last resort.
- **Course palette:** the `course` tokens in `src/theme/tokens.ts` are chosen for
  contrast against imagery and are not themed; Play looks the same in light and
  dark mode. Everything else uses `useTokens()`.
- **Light-scheme green:** `accentFill` and `accent` are both `#1a7348`, so white
  `onAccent` labels on primary buttons and selected segments reach 5.85:1;
  `accentPressed` is the darker `#135a37`, so a press is visible in light mode.
- **Scoring colours** (APP-1248, APP-1292, `designs/rounds/round-detail_final.md`):
  greener under par, par without colour, redder over par, the same everywhere
  outside the Play map. There are two sets in `src/theme/tokens.ts`.

  **Marks** are for bars without a number (Stats). One token per result bucket,
  keyed like `ResultBucket` in `@fairway/core/scoring`, so `colors[bucket]` picks
  the mark:

  | Token | Light | Dark |
  | --- | --- | --- |
  | `albatross` | `#0b3a22` | `#b5f0cd` |
  | `eagle` | `#14593a` | `#6fdc9f` |
  | `birdie` | `#1f8a55` | `#34a56a` |
  | `par` | `#6f7a71` | `#7f8d84` |
  | `bogey` | `#d4503f` | `#cf6a5b` |
  | `double` | `#9c1f1a` | `#ff7a6b` |

  Each reaches **3:1** against `bg`, `surface` and `surface2` in both schemes.

  **Fills** are for a cell with a number on it or a swatch. One pair per colour
  step (`fillStep` in `@fairway/core/scoring`): an albatross fills as an eagle,
  and three over or worse has its own step. Par has no fill; its number is
  `text`.

  | Token (number on it) | Light | Dark | Number contrast, light / dark |
  | --- | --- | --- | --- |
  | `eagleFill` (`onEagleFill`) | `#17683f` (`#ffffff`) | `#3fbf7a` (`#03130a`) | 6.80 / 8.12 |
  | `birdieFill` (`onBirdieFill`) | `#b9e3c7` (`#0c3a21`) | `#1d5236` (`#d6f4e2`) | 9.05 / 7.74 |
  | `bogeyFill` (`onBogeyFill`) | `#f9d6cf` (`#6e1b12`) | `#5c2b26` (`#ffd7cf`) | 8.50 / 8.68 |
  | `doubleFill` (`onDoubleFill`) | `#ee8c7c` (`#3f0a04`) | `#9c3a2d` (`#ffffff`) | 6.91 / 6.87 |
  | `tripleFill` (`onTripleFill`) | `#b8302a` (`#ffffff`) | `#e45a4b` (`#1a0402`) | 6.01 / 5.52 |

  The number on a fill keeps **4.5:1**. The pale fills are below 3:1 on a card,
  which is accepted there because the number and the shape carry the meaning:
  **never use a fill as a chart mark**. `src/theme/tokens.test.ts` checks both
  sets. Never draw a result in `course.birdie`, `accentFill` or `textMuted`;
  `course.birdie` is the Play map's colour only.
- **Scorecard grid** (`features/rounds/components/scorecard-grid.tsx`): one grid
  for the round detail and the scorecard during play, inside an `InsetSection`.
  It fits the card and never scrolls sideways. A result is a filled circle under
  par, a filled square (radius `sm`) over par and a bare number on par, so the
  card reads without colour; `SCORE_FILLS` in `score-fill.ts` holds colour and
  shape, also for the swatches of the result counts. Stroke dots stay above a
  fill. From `STACK_FONT_SCALE` names and totals move to a line above the cells.
  Under the owner's side (and any side with stats) come a running to-par and
  the stat rows that have data: putts, fairway, GIR, bunker, penalties
  (APP-1319, `designs/rounds/scorecard-stats_final.md`). In landscape an
  18-hole round is one row with Out, In and Total; only the scorecard screens
  turn sideways (`useScorecardRotation`), the rest of the app stays upright.
- **Section headers:** a section that is not a list of rows (a chart, a card of
  numbers, a group of form controls) uses `InsetSection` from
  `src/ui/inset-section.tsx`. It draws the same header, corners and insets as
  `InsetList`, so Stats, Profile, Home and round detail read as one list.
  Both header drawings (SwiftUI and RN) use `SECTION_HEADER_INK` (`textMuted`,
  5.96:1 light / 7.77:1 dark on `bg`), never the system `secondaryLabel`
  (3.30:1 on light `bg`); `tokens.test.ts` checks 4.5:1. Footers of both
  drawings use `SECTION_FOOTER_INK` (`textMuted`, the same ratios) for the same
  reason: the SwiftUI default footer ink is 3.79:1 on light `bg`.
- **chartOther** is for chart marks that are not the point: the fill of the leak
  detail's other rounds (APP-1288) and the ring of the handicap trend's rounds
  that do not count (APP-1287). It is a mark on `surface`: light `#8b958c`
  (3.10:1), dark `#6d7b72` (3.80:1). Only use it on `surface`; the trend's ring
  on the `accentDim` selection band takes `textMuted`.
- **Swipe actions:** the glyph on a swipe capsule is `onSwipe`, never a literal.
- **Live Activity** (`features/live/hole/hole-activity.tsx`) runs in the widget
  runtime and cannot import tokens, so it declares its palette inline; its
  `target` must equal `course.target` (`#ffd60a`).
- **Tee marker colours** live in `@fairway/core/tee-colors` and are used by the
  phone's `course.teeMarker` (the web hole map was retired in APP-235).
- **HUD controls** float in `HudGlass` (Liquid Glass on iOS 26+, dark translucent
  fill elsewhere), dark in both schemes because its text is white. HUD text
  scales up to the caps in `hudTextCap`, then stops. The primary action (Score hole N) is the yellow pill.
- **Building blocks:** lists use `InsetList`/`InsetRow`, forms `FormScreen` and its
  rows, text `AppText` variants (never a literal `fontSize`), empty states
  `EmptyState`, loading `SkeletonList`/`SkeletonCard`, confirmation `useConfirm`,
  errors `useToast().error`.
- **Large text:** above the default text size an iOS `InsetRow` wraps instead of
  cutting off (APP-1478). From `STACK_FONT_SCALE` (`src/ui/text-scale.ts`) it also
  puts its value under its text (APP-1463), and a `FormSegmentedRow` puts its
  choices under its label (APP-1467), and so do `FormInlineTextRow` and
  `FormSwitchRow` with their field and switch (APP-1475). On both platforms a
  `ChoiceGrid` shows one tile per line instead of two (APP-1476). Use the same
  threshold for any row that puts a label beside a value.
  A Dutch word wider than the row needs a soft hyphen, or iOS breaks it without one.
  From `ACCESSIBILITY_FONT_SCALE` (the five iOS accessibility sizes) the primary
  action of a `FormScreen` scrolls as the last item of the form instead of staying
  fixed at the bottom (APP-1477). On iOS the owner card of the score sheet scrolls
  with the flight from that size too, with its result under the name (APP-1490).
  Below that size the result goes under the name when the longest result of the
  hole does not fit beside it, and the card scrolls only when no other player fits
  under it (APP-1519).
- **Copy:** every string is in `src/i18n/messages/*` in English and Dutch.
- **The Score hole pill** uses `radius.pill`, like every other pill.
- **Tee club** (APP-1320): on par 4 and 5 the owner card's tee-shot heading holds
  a club menu pill (`surface2`, `accent` text), built like the Stats filters
  (SwiftUI `Menu` on iOS, `MenuView` on Android). It lists the bag and "No club"
  last; the shown club is saved with the score, so saving stays one tap. The
  pill reads "Tee club" in `text` before the club (APP-2345); the label stops
  growing at 1.3× text size and the club wraps to a second line instead.

### Web (`src/`)

- **Fonts:** body text is **Hanken Grotesk** (`--font-sans`); titles, numbers,
  pills and the CTA are **Space Grotesk** (`font-display`). Both come from the
  one Google Fonts import. Manrope was named in `--font-sans` but never loaded,
  so body text fell back to the system font. Hanken Grotesk was already loaded
  and pairs with Space Grotesk, so we chose it over adding a third face.
- **Type scale:** never `text-[Npx]`. Use the named sizes in `src/styles.css`:
  `text-nano` 9, `text-micro` 10, `text-caption` 11, `text-footnote` 12,
  `text-label` 13 (the default small text), `text-callout` 14, `text-body` 15,
  `text-control` 16, `text-row` 17, `text-title-sm` 22, `text-hero` 44,
  `text-jumbo` 56. Two old sizes were folded in: 10.5 (bottom-nav labels)
  became `text-caption` 11, and 12.5 became `text-label` 13.
- **Colour roles:** `flag` and `live` are fills under white text. Text in those
  hues uses `flag-ink` and `live-ink`, which pass on cream. `stone` and `moss`
  are for cream and white cards only.
- **Links:** `--page-link` is themed with the app column (light `#246f76`,
  hover `--page-link-hover`; dark `#6fcfc6`). The link rule sits in the base
  layer, so a `text-*` class on a link (bottom nav, inline links) applies.
- **Dark theme** (APP-191) follows the system setting; there is no toggle. The
  app column takes the phone's dark palette (`apps/mobile` tokens) through the
  themed tokens in `src/styles.css`: `canvas` (column background), `surface`
  (cards, unselected controls), `field` (inputs), `bar` (tab bar),
  `card-line`, `control-line` (the edge of a field, button or toggle; use
  `CONTROL` or `FIELD` from `src/components/classes.ts`), `ink`, `moss`, `stone`,
  `live-ink`, `flag-ink`,
  `pine-ink` (pine text, icons and rings, mint in dark) and `pine-fill` (a pine
  button under cream text, lifted in dark so it stands off the canvas). Never
  `bg-cream`, `bg-white/N` or `text-pine` in the column. The brand fills
  (`pine`, `flag`, `live`, `mint`) are not themed; the round-era `pine-light`,
  `mint-soft`, `flag-soft` and `map-*` tokens went with the web round screens
  (APP-235, APP-502).
  `src/theme.test.ts` checks every text token against every ground in both
  themes, and the text on the two translucent tints in use: `flag-ink` on
  `flag/10` (the course editor's "No map" chip) and `ink` and `moss` on
  `flag/5` (`ConfirmPanel`'s title and description). The round-era `live/10`
  and `pine-ink/10` tints
  and the `sand` and `water` tokens went with the web round screens
  (APP-598). Field placeholders are `stone`. Clerk's sign-in card takes
  the same tokens in dark mode through `appearance` variables
  (`src/integrations/clerk/appearance.ts`) and keeps Clerk's own look in light.
  Its primary is `pine-ink` (mint) with a `canvas` label, because Clerk also
  draws its links in the primary colour.

### Contrast

Every text pair reaches 4.5:1 in both themes; marks (chart fills, control
edges) reach 3:1. Ratios are WCAG 2 relative luminance, with translucent colours
composited over their ground. Pairs changed in APP-184 and APP-191 (bold =
failed before). The APP-184 web rows were measured when the app column was
cream in both themes; since APP-191 the dark column has its own rows below
them. Light-mode control edges (fields, bordered buttons and toggles) were
`card-line`, 1.12:1 on cream; APP-276 gave them the same `control-line` token
as dark, now `#80877f` in light, so every edge reaches 3:1. Cards, dividers and
the tab bar keep `card-line`. APP-191's other deliberate light-mode changes are
contrast fixes only: field placeholders and the "Connecting…" note
(`text-muted`, near-white, → `stone`).

| Pair | Theme | Old | New |
| --- | --- | --- | --- |
| Web: `stone` text on cream | light + dark | **2.68** | 4.62 |
| Web: `stone` text on white/60 card | light + dark | **2.91** | 5.03 |
| Web: `stone` text on white/90 nav | light + dark | **3.03** | 5.24 |
| Web: green text on cream (`live` → `live-ink`) | light + dark | **2.95** | 5.64 |
| Web: white on `live` (selected PillToggle) | light + dark | **3.39** | 5.30 |
| Web: white on `flag` (CTA) | light + dark | **3.85** | 4.99 |
| Web: Home CTA subtitle (white/80 → white) on `flag` | light + dark | **2.99** | 4.99 |
| Web: error text on cream (`flag` → `flag-ink`) | light + dark | **3.36** | 5.74 |
| Web: link on `page-base` | light | **3.34** | 5.10 |
| Web: link in the app column (cream) | light | **3.32** | 5.06 |
| Web: link in the app column (cream) | dark | **1.27** | 5.06 |
| Web: bottom-nav inactive tab (link colour → `stone`) | light | **3.76** | 5.24 |
| Web: bottom-nav inactive tab (link colour → `stone`) | dark | **1.44** | 5.24 |
| Web: bottom-nav active tab (link colour → `pine`) | light | **3.76** | 12.04 |
| Web: bottom-nav active tab (link colour → `pine`) | dark | **1.44** | 12.04 |
| Web: `ink` / `moss` / `stone` on `canvas` (APP-191; before, the column stayed cream) | dark | cream column | 17.18 / 7.77 / 6.30 |
| Web: `stone` on `field`, the lowest dark text pair (APP-191) | dark | cream column | 4.89 |
| Web: `live-ink` / `flag-ink` / `pine-ink` on `canvas` (APP-191) | dark | cream column | 11.82 / 9.85 / 11.82 |
| Web: link on `canvas` (APP-191) | dark | 5.06 (cream column) | 10.29 |
| Web: cream on `pine-fill` (APP-191); the fill itself is 3.14:1 on `canvas`, 2.80:1 on `surface`, carried by its label | dark | 10.62 (`pine`) | 5.25 |
| Web: Clerk sign-in links and primary button (`colorPrimary` `pine-fill` → `pine-ink`): link on `surface` / `canvas` label on the button (APP-191) | dark | **2.80** / 5.25 | 10.53 / 11.82 |
| Web: bottom-nav tabs in the dark column: each on `bar`; active (`pine-ink`, mint) against inactive (`stone`) (APP-191) | dark | cream column | each ≥ 5.67; 1.88 apart, plus the hue change |
| Web: field placeholder (ink at 50% → `stone`) on `field` (APP-191) | light / dark | **3.09** / n/a | 4.62 / 4.89 |
| Web: dark control edge (`control-line`: fields, buttons, toggles) on `field` / `surface` / `canvas` (3:1) (APP-191) | dark | **1.53** (`card-line`) | 3.25 / 3.73 / 4.19 |
| Web: light control edge (`control-line`: fields, buttons, toggles) on `field` / `surface` / `canvas` (3:1) (APP-276) | light | **1.12** (`card-line`) | 3.21 / 3.50 / 3.21 |
| Web: `moss` on `flag/5` over `canvas` / `surface` (`ConfirmPanel` description; light `#5e6e64` → `#5a6a60`, `moss` on `canvas` 4.70 → 4.99) (APP-686) | light / dark | **4.39** / 4.77 (dark: 7.57 / 6.72) | 4.66 / 5.06 (dark: 7.57 / 6.72) |
| Phone: `onAccent` on `accentFill` (primary button, selected segment) | light | **3.39** | 5.85 |
| Phone: `onAccent` on `accentPressed` | light | **3.39** | 8.25 |
| Phone: `accent` on `bg` | light | 4.82 | 5.29 |
| Phone: `accent` on `surface` | light | 5.33 | 5.85 |
| Phone: `accent` on `surface2` | light | **4.42** | 4.84 |
| Phone: `accent` on `accentDim` over `bg` | light | **4.23** | 4.62 |
| Phone: `accent` on `accentDim` over `surface` | light | 4.66 | 5.08 |
| Phone: scoring marks `albatross` / `eagle` / `birdie` / `par` / `bogey` / `double` on `bg` (3:1) (APP-1292) | light | 5.18 / 3.42 / 4.71 / 5.29 / 4.70 / 6.51 | 11.57 / 7.54 / 3.94 / 4.04 / 3.79 / 7.24 |
| Phone: the same marks on `surface` (3:1) (APP-1292) | light | 5.73 / 3.78 / 5.20 / 5.85 / 5.19 / 7.20 | 12.78 / 8.33 / 4.35 / 4.47 / 4.18 / 8.00 |
| Phone: the same marks on `surface2`, the lowest ground (3:1) (APP-1292) | light | 4.74 / 3.13 / 4.31 / 4.84 / 4.30 / 5.96 | 10.59 / 6.90 / 3.60 / 3.70 / 3.47 / 6.63 |
| Phone: the same marks on `surface2`, the lowest ground (3:1) (APP-1292) | dark | each ≥ 5.1 | 11.42 / 8.69 / 4.72 / 4.23 / 4.11 / 5.77 |
| Phone: the number on each scoring fill, eagle to triple (APP-1292) | light | `text` in an outline | 6.80 / 9.05 / 8.50 / 6.91 / 6.01 |
| Phone: the number on each scoring fill, eagle to triple (APP-1292) | dark | `text` in an outline | 8.12 / 7.74 / 8.68 / 6.87 / 5.52 |
| Phone: scoring fills `birdieFill` / `bogeyFill` / `doubleFill` on `surface` (below 3:1, accepted: number and shape carry the meaning) (APP-1292) | light / dark | n/a | 1.41 / 1.35 / 2.42 (dark: 1.86 / 1.47 / 2.45) |
| Phone: `chartOther` chart mark on `surface` (3:1) (APP-1288) | light / dark | new | 3.10 / 3.80 |
| Phone: every dark-scheme pair | dark | unchanged | unchanged (already ≥ 4.5) |


