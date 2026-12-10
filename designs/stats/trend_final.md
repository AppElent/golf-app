# Stats trend and per-par strip — final study companion (APP-1287)

Approved by Eric on 10 Dec 2026 after round 1 ("Goedkeuren", which chose option A on all three open choices).

- Canvas: [Fairway — Rounds & stats](https://claude.ai/artifact/Jgn4oew8xuPNXr9Sg869aj#page-tr), page `APP-1287 Stats trend`. Round 1 lives there with the two rejected boards (`TR-AltB`, `TR-Axis`).
- Final artboard source: [`trend_final/`](trend_final/), each `.dc.html` with a `.png` beside it. `gen.mjs` writes the boards from one data set with the WHS rule of `handicap.ts`; `shoot.mjs` takes the screenshots.
- Build from this file; the boards are the visual reference. Sizes are points on a 390 pt wide screen. The data on the boards is made up.

| Board | Shows |
| --- | --- |
| [TR-Stats](trend_final/TR-Stats.png) | The handicap card with the chart: 25 rounds, default selection and a tapped point |
| [TR-Par](trend_final/TR-Par.png) | The per-par strip between "Gemiddelden" and "Scores" |
| [TR-States](trend_final/TR-States.png) | 0, 2, 3, 8 and 25 rounds |
| [TR-ParStates](trend_final/TR-ParStates.png) | Under par, exactly par, an empty par type, a larger scale |
| [TR-Sizes](trend_final/TR-Sizes.png) | iPhone SE and Pro Max |
| [TR-Large](trend_final/TR-Large.png) | Large text (xxxL) and loading |

## Decisions

| # | Decision | Round |
| --- | --- | --- |
| 1 | Placement: the chart replaces the sparkline inside the indicative-handicap card. One number, one chart. The leak card keeps its place directly below, so on an iPhone SE only its top is visible without scrolling. | 1 (A, approved) |
| 2 | Tapping a point **selects** that round; the row under the chart **opens** it. This replaces the issue's "tapping a point opens that round": with 20 rounds a point has about 15 pt of width, and a reliable tap needs 44. | 1 (A, approved) |
| 3 | Better is up, as in today's sparkline: a low differential is at the top. "↑ beter" says so. | 1 (A, approved) |
| 4 | The chart shows from 3 rounds with a differential. Below that the card stays as it is today (step ring, "Nog {n} ronde(s)…"). | 1 |
| 5 | The per-par strip replaces the "Per par" list in the same place, between "Gemiddelden" and "Scores". | 1 |

## Data

No schema change. Two things the current query does that the build must handle:

- `rounds.history` returns the latest 20 finished rounds by default (`WHS_WINDOW`). The line needs the rounds before them: the index at the oldest point looks back over 20 rounds of its own. Read up to 39 rounds for the line (`limit: 39`) and keep every other number on Stats on the latest 20 (slice, or a second read). Without this the line starts at the third point with small-sample values and differs from the boards.
- A finished round can have no differential (`differential: null`). It gets no point and no empty slot.

The big number on Stats and on Home must stay equal. Both come from `wouldBeFromHistory` over the latest 20 finished rounds today; the last value of the line equals that number. If the build moves the window to the latest 20 differentials, it changes Home in the same PR.

**Which rounds count** is a pure function in `packages/core/src/handicap.ts`, next to `SMALL_SAMPLE`: the lowest `count` differentials of the window. Of equal differentials the newest counts first; this only decides which point is filled, never the index. Unit tests for 3, 5, 6, 19, 20 and 25 rounds, and one with a tie.

## Handicap card (`TR-Stats`)

Card: `surface`, radius 24, padding 16. From top to bottom, 16 between blocks:

1. "Indicatieve handicap" (`label`, muted), the index (`quantity`, tabular), the footnote. With 3, 4 or 6 rounds the footnote gets one extra sentence about the WHS adjustment (see Copy), because the index is then lower than any point explains.
2. Caption line: "Differential per ronde" left, "↑ beter" right (`caption`, muted).
3. The plot, full card width (318 on 390), 132 high.
4. Axis line: "{n} rondes geleden" left, "Laatste ronde" right, ending at the plot's right edge (`caption`, muted).
5. Legend: filled dot "{n} tellen mee", ring "Telt niet mee", line "Handicap". Wraps when it does not fit.
6. The selected round, above it a separator: course name (15 semibold), "{date} · telt mee" or "{date} · telt niet mee" (`footnote`, muted), the differential right (17 semibold, tabular), chevron. At least 60 high, one button, opens `/rounds/{id}` like `RoundRow`.

### The plot

| Part | Value |
| --- | --- |
| Horizontal | Oldest left, one equal slot per round (no time scale). Right gutter 26 for the tick labels |
| Vertical | Ticks at multiples of 5, from the multiple below the lowest to the multiple above the highest of all points and line values; at least 10 apart. 8 padding top and bottom. Low values at the top |
| Grid | 1 pt `separator` line per tick, label right-aligned in `caption` muted |
| Counts | Filled dot, 9 across, `accentFill`, with a 1.5 `surface` outline so it stays apart from the line |
| Does not count | Ring, 7.5 to the middle of a 2 pt `chartOther` stroke, filled with `surface` |
| Index | 2 pt line in `text`, round joins, one value per round from the third round on. With exactly 3 rounds there is one value: a 28 pt horizontal segment centred on the last point |
| Selected | A full-height `accentDim` band, at most 18 wide, radius 6, behind the point; the point grows to 12. A selected ring uses `textMuted` instead of `chartOther` |
| Draw order | Grid, band, line, points |

- The latest round is selected when the screen opens. Selection is local state and returns to the latest round when the list of rounds changes.
- A tap anywhere in the plot selects the round whose slot is nearest horizontally. No drag, no tooltip.
- Filled or hollow carries the meaning; colour is never the only signal.

## Per-par strip (`TR-Par`, `TR-ParStates`)

Section header "Per par", then a card (`surface`, radius 24, 16 at the sides, 10 top, 12 bottom) with three rows and one scale.

- Row, at least 52 high: "Par {n}" (17 semibold) over "{n} holes" (`footnote`, muted) in a 70 column · the track · the difference to par with one decimal (17 semibold, tabular) over the average with two decimals (`footnote`, muted) in a 48 column. 12 between columns.
- Track: 12 high, radius 6, `surface2`. Centre line: 2 wide, `textMuted`, 5 above and below the track, drawn over the bar.
- Bar from the centre: right in `bogey` over par, left in `birdie` under par; the outer end is rounded, the end at the centre is square. Its length follows the unrounded difference.
- A difference that rounds to 0,0: no bar, a 12 pt `par` dot on the centre. The text is "0,0", not the "E" that `numbers.vsPar` writes.
- Scale: symmetric, −{m} · Par · +{m} in `caption` muted under the tracks; m is the largest absolute difference rounded up to a whole number, at least 1. All three rows share it.
- A par type without holes keeps its row: "0 holes", "Nog geen holes gespeeld" (`footnote`, muted) instead of the track, and "–" as the value. It does not affect the scale.
- The strip is hidden only when all three par types are empty, and while `holeResults` loads.
- The strip is not pressable.

## States

| State | Stats shows |
| --- | --- |
| 0 rounds | Today's empty state, no card, no strip |
| 1–2 rounds | Today's pending card, no chart; the strip shows |
| 3 rounds | 1 point filled, one line segment, the footnote with the adjustment; no leak card yet (from 5 rounds) |
| 4–19 rounds | Points for every round; the line starts at the third |
| 20 or more | The latest 20 points, 8 filled, the line over all 20 as far as earlier rounds allow |
| Rounds without a differential | Not in the chart; they still count in "Gemiddelden" and "Per par" |
| Plus handicap | Index and differentials below 0 read "+1,2" (`numbers.handicap`); a tick below 0 reads "+5" |
| Loading | A taller skeleton card for the handicap card, then today's second one |
| Offline | As today: the cached data, no own state |
| Large text | From `fontScale` 1.35 (`STACK_FONT_SCALE` in `leak-card.tsx`): the strip puts name and value above the bar and "Gemiddeld {x} · {n} holes" below it; the plot's gutter grows to 34, the legend and the course name wrap. Nothing is truncated |
| iPhone SE, Pro Max | Same layout; only the plot and the tracks change width |

## Copy

| Key | nl | en |
| --- | --- | --- |
| card label, footnote | existing `stats.wouldBe`, `stats.wouldBeHint` | existing |
| adjustment, 3 rounds | Met 3 rondes telt je beste ronde, met 2 slagen aftrek. | With 3 rounds your best round counts, minus 2 strokes. |
| adjustment, 4 rounds | Met 4 rondes telt je beste ronde, met 1 slag aftrek. | With 4 rounds your best round counts, minus 1 stroke. |
| adjustment, 6 rounds | Met 6 rondes tellen je 2 beste, met 1 slag aftrek. | With 6 rounds your 2 best count, minus 1 stroke. |
| caption | Differential per ronde | Differential per round |
| direction | ↑ beter | ↑ better |
| axis | {n} rondes geleden · Laatste ronde | {n} rounds ago · Latest round |
| legend, counts | 1 telt mee / {n} tellen mee | 1 counts / {n} count |
| legend, other | Telt niet mee | Doesn't count |
| legend, line | Handicap | Handicap |
| round row | {date} · telt mee / {date} · telt niet mee | {date} · counts / {date} · doesn't count |
| strip header, row | existing `stats.parTypes`, `stats.parN` | existing |
| strip holes | 1 hole / {n} holes | 1 hole / {n} holes |
| strip empty | Nog geen holes gespeeld | No holes played yet |
| strip scale | Par | Par |
| strip, large text | Gemiddeld {x} · {n} holes | Average {x} · {n} holes |

The axis copy is the same as `leak.axisStart` and `leak.axisEnd`. `stats.trend` goes away with the sparkline.

## VoiceOver and TalkBack

- Chart: one adjustable element, "Indicatieve handicap 14,2. Laatste 20 rondes, 8 tellen mee, beste 11,3." Its value is the selected round; swiping up or down moves the selection one round newer or older. The legend, captions and ticks are hidden.
- Round row: a button, "Golfclub De Pan, 6 dec, differential 15,6, telt mee. Open ronde."
- Strip: one element, "Gemiddelde score per par. Par 3 gemiddeld 3,72, +0,7. Par 4 gemiddeld 4,98, +1,0. Par 5 nog geen holes."
- English: "Would-be handicap 14.2. Last 20 rounds, 8 count, best 11.3." · "Golfclub De Pan, 6 Dec, differential 15.6, counts. Open round." · "Average score by par. Par 3 average 3.72, +0.7. … Par 5 no holes yet."

## Component bindings

- `apps/mobile/src/features/stats/overview/stats-screen.tsx`: the hero becomes a column with the chart when there is an index; the "Per par" `InsetList` becomes the strip and no longer filters out empty par types.
- `sparkline.tsx` has no other user and goes away. Draw the chart with `react-native-svg`, as the sparkline does; the strip is plain views.
- Put slots, ticks, scale and the selected index in a pure model next to `stats-model.ts`, with tests.
- All tokens exist; nothing new. Contrast, calculated from `tokens.ts` (marks need 3:1):

| Mark | Light | Dark |
| --- | --- | --- |
| `accentFill` dot on `surface` | 5.9 | 7.2 |
| `chartOther` ring on `surface` | 3.1 | 3.8 |
| `chartOther` ring on the selection band (why a selected ring is `textMuted`) | 2.7 | 3.0 |
| `textMuted` ring on the selection band | 5.7 | 5.4 |
| `text` line on `surface` | 16.1 | 15.3 |
| `bogey` bar on `surface2` | 4.3 | 6.3 |
| `birdie` bar on `surface2` | 4.3 | 5.4 |
| `par` dot on `surface2` | 4.8 | 6.3 |

## Open runtime questions

1. The accessibility text sizes (AX1–AX5) are not drawn. Check them on a device; the axis line may need two lines.
2. Check that a tap in the plot and a vertical scroll that starts there do not fight each other, on iOS and Android.
3. Reading 39 rounds instead of 20 also reads their holes and scores. If that is noticeable, give the line its own query that returns only dates and differentials.

## Verify

iOS simulator with seeded accounts of 2, 3, 8 and 25 rounds, light and dark, plus iPhone SE and large text: compare with the boards and record pass or agreed deviation per state. Tap a point, then open the round from the row. Read out the chart, the row and the strip with VoiceOver. Strip: under par, 0,0, and a course without par 5s.
