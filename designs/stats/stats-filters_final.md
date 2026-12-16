# Stats filters and green misses — final study companion (APP-1331)

Eric approved round 1, option A on all three choices, including the [data model](#data-model).
See [APP-1331](https://linear.app/appelent/issue/APP-1331), the [Stats filters canvas page](https://claude.ai/artifact/Jgn4oew8xuPNXr9Sg869aj#page-sf)
and the [deciding round](https://github.com/AppElent/golf-app/tree/0c5d29993b060d70dca621a83bfe4d5493f50e88/designs/stats/stats-filters_round1).
The [final folder](stats-filters_final/) pairs each canvas source with its screenshot.
The numbers are examples. This replaces the [strokes-gained study](strokes-gained_final.md).

## Statistieken

[Default, light and dark](stats-filters_final/SF-Stats.png). Place the two filters directly
above “Gemiddelden”. Keep the [handicap and trend](trend_final.md) and
[Je grootste lek](biggest-leak_final.md) above them with their own calculations.
The leak keeps its last 20 rounds. Everything below the filters follows both choices,
including “Green gemist”, “Per par”, “Scores” and club distances.

[Menus](stats-filters_final/SF-Menus.png). Remember the choices on this device.
The group label is “Filters voor de statistieken hieronder”. Each button shows its
current value and a down chevron. Announce “Periode: {period}” and “Baan: {course}”,
expanded state and the checked menu item.

| Menu | Options in order |
| --- | --- |
| Periode | “Laatste 20 rondes” (default), “Dit jaar”, “Afgelopen 12 maanden”, “Alle rondes”. The last three show round counts. |
| Baan | “Alle banen” (default), divider, then played courses by descending round count. Show the count under each name, e.g. “14 rondes” or “1 ronde”. |

[Changed, empty and sparse selections](stats-filters_final/SF-States.png)

- Tint each changed button. Show “Wissen” (×, accessible name “Filters wissen”) and
  “Je handicap en grootste lek blijven over je laatste 20 rondes.” Both reset actions restore both defaults.
- The heading changes from “Gemiddelden · Laatste 20 rondes” to e.g.
  “Gemiddelden · Dit jaar · Golfclub De Pan”. Keep “Rondes” and the existing sample sizes.
- With no matching rounds, replace all filtered sections with one card.
  “Geen rondes in deze selectie” / “Je speelde dit jaar nog niet op Hilversumsche Golf Club. Kies een andere periode of baan.” / “Filters wissen”.
- With one round, keep available values and counts. After “Greens in regulation”
  show the two rows below. The boards mark them “nieuw”. A missing sample has
  a hint and no percentage. A measured zero is a value.

| Row | Par or better as a share of | Example | Missing input |
| --- | --- | --- | --- |
| Scrambling | Holes with `gir === false` | “47 van 214 gemiste greens · par of beter” · 22% | “Vul je putts in om dit te zien” |
| Sand saves | Holes with `bunker === true` | “7 van 31 holes met Bunker aan · par of beter” · 23% | “Zet Bunker aan op de scorekaart om dit te zien” |

### Green gemist

Give this its own card after the averages and before “Per par”.
“Je mist de green het vaakst kort” names the leading direction. Around the flag
labelled “Green”, place Lang above (16%), Links left (22%), Rechts right (21%)
and Kort below (41%). Highlight the leading percentage. Divide by misses with a
known direction only. “Uit 58 gemiste greens met een richting. 156 zonder richting tellen hier niet mee.”

Read the chart once as “Green gemist, uit 58 gemiste greens met richting: kort 41 procent, lang 16 procent, links 22 procent, rechts 21 procent.”
With no recorded direction, show “Nog geen richting” and
“Mis je een green, kies dan op de scorekaart kort, lang, links of rechts. Uit 15 gemiste greens in deze rondes heeft er nog geen een richting.”

## Owner score sheet

[Score states](stats-filters_final/SF-Score.png). Keep the [owner card](../rounds/round-setup-scoring_final.md),
including “Annuleren”, “Opslaan” and the existing Bunker toggle. Below Putts, Bunker
and Straf, show “GREEN GEMIST” only when strokes and putts establish a missed green.
On a par 4, five strokes and two putts show the row. Four and two, or missing putts,
hide it. A par 3 with Bunker on and par saved still counts as a Sand save.

Mirror the fairway control in a single row labelled “Green gemist, richting”.
Use “← Links”, “↓ Kort”, “↑ Lang”, “Rechts →” with selected state announced.
The direction is optional. Tap another to change it or the selected one to clear it.

## Data model

The only new field on `holeScores` is `girMiss?: "short" | "long" | "left" | "right"`
(Kort, Lang, Links, Rechts respectively). Mirror the optional field in
`holeScoreFields`, `scoreUpdateFields` and core `HoleScore` / `ScoreUpdate`.
An update with `null` clears the direction. Only the owner can set direction or Bunker.

Keep deriving GIR on the server. Store a direction only for `gir === false`.
Clear it when GIR becomes true or unknown, including writes from Watch, MCP and
older clients. Earlier scores stay untouched and misses without direction still
count for Scrambling. No migration, backfill, table, index, shot lie or distance
test. Strokes gained is out of scope.

## Native bindings and verification

- [Phone sizes](stats-filters_final/SF-Sizes.png). At 375 × 667, wrap the filters,
  truncate long course labels in the button and let the flight scroll below the
  owner row. At 440 × 956, keep the same section order.
- [Large type and loading](stats-filters_final/SF-Large.png). At xxxL give each
  filter button a line, put values below titles and stack the four directions
  vertically in the Stats chart. The study leaves the large-text picker layout open.
  During a filter change retain the buttons and show a skeleton below.
- Bind the Stats overview and stats model to core aggregates and samples. Use
  device preferences in `prefs/local-preference.ts`, the scoring feature's
  `score-model.ts` and owner score card, and the mobile message catalogues.
  Target Expo SDK 58 and React Native 0.88.1. Use platform menus on iOS and Android.
- Use `useTokens()` from the mobile theme. Canvas `bg`, `surface`, `surface2` and
  `text` map directly. Map `muted`, `faint` and `sep` to `textMuted`, `textFaint`
  and `separator`. Use `accentInk` on `accentDim` for changed filters and the green,
  `accentInk` for the leading percentage and `accent` for “Wissen”. Direction buttons
  use `text` on `surface2`, selected `bg` on `text`. Reference dimensions in points
  are 24 corner radius, 16 card padding, 56 minimum list row height, 17 body,
  13 secondary, 22 tabular percentages and a 52-high picker with 4 gaps between buttons.
- At build time verify both themes, long names, larger text, screen reader states,
  persistence, clearing and sparse samples. The boards supply Dutch copy only.
  English wording, tied leading directions and the order of applying a course
  and the last-20 limit are unspecified in this round.
