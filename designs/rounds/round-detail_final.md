# Round detail: score and points first, coloured scorecard — final study companion (APP-1292)

Approved by Eric on 10 Dec 2026 after round 2 ("Goedkeuren": the coloured scorecard as the only hole-by-hole view, and the same colours across the app).

- Canvas: [Fairway — Rounds & stats](https://claude.ai/artifact/Jgn4oew8xuPNXr9Sg869aj#page-rd), page `APP-1292 Rondedetail`. Both rounds live there, with the rejected bar strip (`RD-Strip`) and the choice board (`R2-Keuze`).
- Final artboard source: [`round-detail_final/`](round-detail_final/), each `.dc.html` with a `.png` beside it; `shoot.mjs` takes the screenshots.
- Build from this file; the boards are the visual reference. Sizes are points on a 390 pt wide screen. The data on the boards is made up.
- Reference: [UDisc](https://intercom.help/udisc/en/articles/10705077-stats-definitions) (round under par, square over par, darker per stroke). There is no app standard for green under par.

| Board | Shows |
| --- | --- |
| [R2-Detail](round-detail_final/R2-Detail.png) | The whole screen, light and dark |
| [R2-Schaal](round-detail_final/R2-Schaal.png) | The colour scale on the scorecard and in Stats |
| [R2-Vormen](round-detail_final/R2-Vormen.png) | 9 holes with a hole-in-one, match play, Texas Scramble with an albatross |
| [R2-Staten](round-detail_final/R2-Staten.png) | Picked-up hole with a back-nine start, round in play, no score yet |
| [R2-Toegang](round-detail_final/R2-Toegang.png) | iPhone SE and the largest text |
| [R2-Laden](round-detail_final/R2-Laden.png) | A round with few stats, loading |
| [RD-Weg](round-detail_final/RD-Weg.png) | The round no longer exists (unchanged; cut from the round 1 board `RD-Load`) |

## Decisions

| # | Decision | Round |
| --- | --- | --- |
| 1 | Two big figures lead the screen: score, with to-par small beside it, and points. Formats other than stableford show score and to-par. The other stats are small figures in the same card, not tiles. | 1, kept in 2 |
| 2 | **No separate strip.** The scorecard itself shows each hole against par, with coloured cells. This replaces the issue's "to-par strip above the grid": every hole is on the screen once. | 2 (Eric's comment on the canvas) |
| 3 | Greener under par, par without colour, redder over par. A circle is under par, a rounded square is over par, so the card also reads without colour. | 2 (Eric's comment) |
| 4 | The same colours everywhere outside the Play map: round detail, the scorecard during play, and Stats. Birdie is no longer red and bogey no longer blue. | 2 (approved) |
| 5 | One section "Scorekaart" replaces "Zo ging het" and "Scorekaart". The Uit and In rows of the recap go away; the grid has those totals. | 2 |

## Screen, top to bottom

`NavHeader` (Delen when at least one hole has a score) → course and meta line → `GameResultCard` when the round was a game → score card → "Scorekaart" → error text → "Ronde verwijderen" (finished rounds only). 24 between sections. Actions, the delete flow and the share flow do not change.

### Score card

`surface`, radius `contentCard` (24), padding 16, 16 between blocks. `GameResultCard` takes the same radius and padding, so the two match.

1. Two equal columns, 16 apart. Figure in `quantity` (52/600, tabular); label under it in `secondary` (15, muted).

| Format | Left | Right |
| --- | --- | --- |
| Stableford | Score, with to-par beside it on the baseline (`titleSm` 22/800, muted, 8 apart) | Punten |
| Scramble | Teamscore | T.o.v. par |
| Every other format | Score | T.o.v. par |

2. Only when some holes have no score: "Over {n} van {m} holes", with " · {k} opgeraapt" when holes were picked up (`footnote`, muted). `n` is the number of holes in the shown total.
3. A hairline, then the other stats in 3 columns, 14 between rows and 12 between columns: value 18/700 tabular, label in `footnote` muted under it. Order: net (with net to-par beside it in `footnote`), differential, putts, fairways, greens. A stat the round does not have is left out, as today. Without any stat the hairline goes too. Labels wrap ("Geschatte differential").

### Scorecard card

`InsetSection` with header "Scorekaart"; one card, padding 16, 16 between blocks:

1. "Hole-in-one op hole {n}" (`row`, `accent`), one line per hole-in-one.
2. The grid, 14 between the two nines.
3. Result counts: number (`title`), a 14 pt swatch in the fill colour with the cell's shape, label (`footnote`). Five columns; "Albatros+" comes first only when the round has one. Par's swatch is a `borderStrong` outline. "Dubbel+" counts double and worse and uses the double fill.
4. "Beste hole" and "Lastigste hole", with the rules of `roundRecap`.
5. The biggest-leak line (`RoundLeakLine`, APP-1288), unchanged.

Blocks 3 to 5 are hidden while no hole has a score.

## Grid

The grid fits the card and never scrolls sideways; today it is about 372 wide and does.

| Part | Value |
| --- | --- |
| Columns | Name 42 · nine equal flexible cells · total 30, right-aligned. With one nine: name 38, total 44, so "Totaal" fits |
| Rows | Hole (13/700, hairline under it), par (13, muted), one per side (34 high), then the game row (32 high, hairline above) |
| Score cell | Square, as wide as its column less 1 on each side (about 25 at 390, 24 on an iPhone SE). Number 15, tabular, 700 on a fill, 500 on par |
| Under par | Filled circle |
| Par | Number only |
| Over par | Filled square, radius `sm` (6) |
| Picked up | "–" in `text`, no fill |
| Not played | Empty |
| Missing next to another side's score | "?" in `danger`, as today |
| Total of a nine | 15/800; empty while no hole in it has a score |
| Game chips | As today (E1, AS), 20 high |
| Handicap stroke dots | As today: above the cell, never on it. Not drawn on the boards |

- Holes follow the round's order (`holeRefs`). A round 10–18 + 1–9 starts with 10, and "Uit" is the first nine played.
- A long name truncates with an ellipsis, as today; VoiceOver reads all of it.
- `ScorecardGrid` is also the scorecard during play (`scoring/scorecard-screen.tsx`). It changes there too and keeps tap-to-edit, the current-hole highlight and one button per cell. The cells are narrower than 44, as they are today; the row height stays the tap height.

## Colours

Two sets, both keyed by result. **Fills** are for a cell with a number or a swatch; **marks** are for bars without a number (Stats).

| Fill (number on it) | Light | Dark | Number contrast, light / dark |
| --- | --- | --- | --- |
| Eagle or better (−2, −3 and lower) | `#17683f` (`#ffffff`) | `#3fbf7a` (`#03130a`) | 6.80 / 8.12 |
| Birdie (−1) | `#b9e3c7` (`#0c3a21`) | `#1d5236` (`#d6f4e2`) | 9.05 / 7.74 |
| Par | none (`text`) | none (`text`) | |
| Bogey (+1) | `#f9d6cf` (`#6e1b12`) | `#5c2b26` (`#ffd7cf`) | 8.50 / 8.68 |
| Double (+2) | `#ee8c7c` (`#3f0a04`) | `#9c3a2d` (`#ffffff`) | 6.91 / 6.87 |
| Triple or worse (+3 and up) | `#b8302a` (`#ffffff`) | `#e45a4b` (`#1a0402`) | 6.01 / 5.52 |

| Mark (token, existing name) | Light | Dark | On `bg` / `surface` / `surface2`, light | Dark |
| --- | --- | --- | --- | --- |
| `albatross` | `#0b3a22` | `#b5f0cd` | 11.57 / 12.78 / 10.59 | 14.70 / 13.10 / 11.42 |
| `eagle` | `#14593a` | `#6fdc9f` | 7.54 / 8.33 / 6.90 | 11.19 / 9.97 / 8.69 |
| `birdie` | `#1f8a55` | `#34a56a` | 3.94 / 4.35 / 3.60 | 6.07 / 5.41 / 4.72 |
| `par` | `#6f7a71` | `#7f8d84` | 4.04 / 4.47 / 3.70 | 5.45 / 4.85 / 4.23 |
| `bogey` | `#d4503f` | `#cf6a5b` | 3.79 / 4.18 / 3.47 | 5.29 / 4.71 / 4.11 |
| `double` | `#9c1f1a` | `#ff7a6b` | 7.24 / 8.00 / 6.63 | 7.44 / 6.62 / 5.77 |

- Contrast is calculated (WCAG 2), not measured on a device. The birdie, bogey and double fills are below 3:1 against the card (1.35 to 2.45). That is accepted: the number, the par row above it and the shape carry the meaning. Never use a fill as a chart mark.
- Stats follows without layout changes: the scoring distribution takes the new marks, and the per-par strip (APP-1287) becomes green under par and red over par.
- The Play map's `course.birdie` and the share image do not change.

## States

| State | Round detail shows |
| --- | --- |
| Finished, all holes scored | Everything above |
| Hole picked up | "–" in the cell; "Over 17 van 18 holes · 1 opgeraapt". Net is left out, as today |
| Round in play | "Bezig" in the meta line, empty cells for holes not played, "Over 7 van 18 holes", no leak line, no delete |
| No score yet | "–" for both figures (points too, not 0), no stats, an empty card without blocks 3 to 5, no Delen |
| 9 holes | One nine with "Totaal"; "Geschatte differential" |
| Match play, skins and other games | Result card first; every side has a row, the game row under them |
| Scramble | Result card first; the team's score, one row per team |
| Few stats recorded | Only what there is |
| Loading | A skeleton in the new shape (heading, score card, scorecard card) instead of `SkeletonList`, so nothing jumps |
| Round no longer exists | As today |
| Offline | As today: the cached data, no own state |
| iPhone SE | Same layout, narrower cells |
| Large text, from `STACK_FONT_SCALE` (1.35) | The two figures under each other; each stat a row with label left, value right; result counts as rows; best and toughest hole with the value under the label. Grid: a line "Uit · par 36" with the total right, above nine cells over the full card width; numbers in the grid grow to at most 1.2 times. With more sides, name and total go on a line above each row (not drawn) |

## Copy

New keys; everything else exists.

| Key | nl | en |
| --- | --- | --- |
| scramble score label | Teamscore | Team score |
| partial round | Over {n} van {m} holes | Over {n} of {m} holes |
| picked up (plural) | {k} opgeraapt | {k} picked up |
| nine line, large text | {nine} · par {par} | {nine} · par {par} |
| spoken cell, picked up | opgeraapt | picked up |
| spoken cell, not played | niet gespeeld | not played |
| spoken row | {name}, {nine} {total}: hole {h} {score}, … | {name}, {nine} {total}: hole {h} {score}, … |
| spoken result counts | 1 birdie, 4 pars, 10 bogeys, 3 dubbel bogeys of slechter | 1 birdie, 4 pars, 10 bogeys, 3 double bogeys or worse |

`rounds.recap` ("Zo ging het") has no user left and goes away.

## VoiceOver and TalkBack

- Each figure and each stat is one element: "Score, 88, +16", "Netto, 69, −3".
- Round detail: one element per side per nine instead of nine cells: "Eric, Uit 44: hole 1 5, hole 2 6, …". A picked-up or unplayed hole says so; a missing score uses the existing `scorecard.missing`. Without a score in the nine the total is left out. The stroke-dot text ("krijgt een slag") is not in the row on round detail.
- The result counts are one element with one sentence; results with 0 are left out.
- The scorecard during play keeps one button per cell with its label and hint, because each cell opens the score sheet.
- The hole and par rows are hidden from the reader on round detail. Game chips keep their spoken text.

## Component and API bindings

No data model or API change. Everything is in `apps/mobile/src` unless noted.

- `theme/tokens.ts`: new values for the six marks; new tokens for the five fills and the number on each. `theme/tokens.test.ts` fixes the old eagle values and must move to the new ones; add a 4.5:1 check for every number on its fill.
- `packages/core/src/scoring.ts`: `markForToPar` and `resultBucket` end at double. The fill needs the triple step, so add one pure function from to-par to fill step, with tests. Do not add a bucket to `RESULT_BUCKETS`: Stats and the share text count with it.
- `features/rounds/components/scorecard-grid.tsx` and its test: fills, flexible columns, the large-text layout, the read-only accessibility rows.
- `features/rounds/history/round-recap-card.tsx`, `round-detail-screen.tsx`: the new order and the single card.
- `features/rounds/history/round-detail-model.ts`: `roundTiles` also feeds `shareCardStats` and `shareMessage`, which take the first two or three stats in order. Moving points to the hero must leave the share image and the share text exactly as they are; keep a test for both.
- `DESIGN_SYSTEM.md`: replace the scoring-colour table, the text "under par is warm, par is green, over par is cool" and the contrast rows for the scoring marks in the same change.
- The build does not touch APP-1319 (extra scorecard rows and a running to-par); that design starts from this grid.

## Open runtime questions

1. Nothing here was checked on a device. Check the pale bogey and birdie fills outdoors at normal brightness.
2. Stroke dots above a 25 pt cell in a 34 pt row leave about 2 pt; confirm that they do not touch the fill, also with two dots.
3. The largest text with two or more sides is not drawn. Check it on a match-play round.

## Verify

iOS simulator, light and dark: an 18-hole round with birdies, bogeys, a triple and a pick-up; a 9-hole round; a 10–18 + 1–9 round; match play; a scramble; a round in play; a round without a score. Repeat the first on an iPhone SE and at the largest text. Compare each with its board and record pass or agreed deviation. Also check Stats and the scorecard during play in the new colours, and that the share image and share text did not change.
