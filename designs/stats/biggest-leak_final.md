# Biggest leak — final study companion (APP-1288)

Approved by Eric on 8 Dec 2026 after round 1 ("Goedkeuren: Drie-putts"). His comment renames the Dutch category: **Drie-putts** (round 1 said "Driputts").

- Canvas: [Fairway — Rounds & stats](https://claude.ai/artifact/Jgn4oew8xuPNXr9Sg869aj#page-lk), page `APP-1288 Grootste lek` (round 1 lives there with the old name).
- Final artboard source: [`biggest-leak_final/`](biggest-leak_final/), with the rename applied. Open the `.dc.html` files on the canvas or read them as the visual reference; build from this file.
- Mobbin references: Bevel "Cardio Focus" (card structure), MacroFactor "Energy Balance" (bars against a target line), Tonal "Strength Score" (categories stacked in a list).

## Decisions

| # | Decision | Round |
| --- | --- | --- |
| 1 | Placement: the leak card sits directly below the indicative-handicap hero on Stats, above "Gemiddelden". The hero stays as it is. | 1 (recommendation, approved) |
| 2 | Name: "Drie-putts" in Dutch (singular "drie-putt"), "3-putts" in English. | 1 (Eric) |
| 3 | Fewer than 5 finished rounds: no card at all, no empty card or counter. Round detail shows no line either. | 1 (recommendation, approved) |
| 4 | In the detail, tapping a row under "Alle categorieën" switches the detail to that category (in place, same route with a `category` param). The current category is highlighted. | 1 (recommendation, approved) |
| 5 | The leak card and the round line are pressable and open the detail view, a pushed route in the Stats stack. | 1 |
| 6 | Round-complete screen: follows APP-1250's layout when that design exists; not drawn here. | 1 |

## The rule (pure function in `packages/core`)

- Window: the owner's last 20 finished rounds. Baseline: the 5 of those with the lowest differential.
- Rates per category in events per 18 holes: per round, count events over holes where the field was recorded, scale by 18 / holes counted. A round that never recorded the field is skipped for that category (shown as "–" in the chart).
- Gap = rate(last 20) − rate(best 5), as **strokes per 18** (see cost below). The leak is the category with the largest gap. Below 0.5 the result is "no clear leak". Ties break on a fixed category order documented in the code: drie-putts, penalty strokes, double bogey+ par 3, par 4, par 5, missed green within 100 m, fairway missed left, fairway missed right.
- Cost per event (runtime proposal, confirm during the build): drie-putts = putts beyond 2 on a hole; penalties = penalty strokes; double bogey+ = strokes beyond bogey; missed GIR within 100 m and fairway misses = 1 stroke per event (an estimate). Picked-up (`nr`) holes have no putting result.
- Per round (round detail): the same rule with that one round against the best-5 baseline. The line shows the event count ("3 drie-putts"), not the cost.

## Screens and states

### Stats: leak card (`LK-Stats.dc.html`)

Order: large title "Statistieken" → indicative-handicap hero (unchanged) → **leak card** → "Gemiddelden · Laatste 20 rondes" list → existing sections.

- Card (`surface`, radius 24, padding 16, one pressable): header row "Je grootste lek" (13 pt semibold `muted`) + chevron. Category name 22 pt bold. Two comparison rows: label (128 pt column) · track 10 pt high on `surface2` · value with one decimal, tabular. "Laatste 20 rondes" bar `danger`, "Je 5 beste rondes" bar `accentFill`; bar widths share one scale (max of the two values = ~80% of the track). Footnote "Per ronde van 18 holes." Cost line in `danger` 15 pt semibold: "Kost je zo'n {x} slag per ronde" (always "slag", per the board).
- Values carry the meaning: colour is never the only signal (labels name each bar).
- No clear leak (`LK-States.dc.html` left): same header and chevron; an `accentDim` circle with an `accent` check, then "Geen duidelijk lek: je spel is in balans" (17 pt semibold) and "Geen categorie kost je meer dan een halve slag per ronde dan in je 5 beste rondes." Still pressable: the detail opens on the category list.
- Fewer than 5 rounds (`LK-States.dc.html` middle): no card; the hero sits directly above Gemiddelden.
- Largest text (`LK-States.dc.html` right): label and value sit on one line above each bar instead of beside it; the category name wraps over several lines, never truncated. For the 100 m category the footnote adds "Alleen rondes met gemarkeerde slagen ({n} van 20)."

### Leak detail (`LK-Detail.dc.html`), pushed route

- Nav bar: back button (to Statistieken), title "Grootste lek".
- Heading: category name 28 pt bold + "Per ronde van 18 holes, uit je laatste 20 rondes."
- Three tiles: "Laatste 20" · "Je 5 beste" · "Kost per ronde" (the last in `danger`).
- Section "Per ronde": a bar chart of the 20 rounds, oldest left. Best-5 rounds use `accentFill` with a dot under the bar; other rounds use a neutral mark colour (new token, see below). Solid `danger` line = average, dashed `accent` line = best-5 rate. Axis labels "20 rondes geleden" / "Laatste ronde". Legend: "Je 5 beste rondes (stip)", "Andere rondes", "Gemiddeld {x}", "Beste 5: {y}". A round without the field shows "–" instead of a bar. Footer: "– Ronde zonder bijgehouden putts telt niet mee. 9-holes rondes tellen dubbel, zodat ze met 18 holes te vergelijken zijn." (the field name follows the category).
- Section "Waar het je het meest kost": the 3 holes with the most events in the window. Row: hole-number badge, "Hole {n} · {course}", "Par {p} · in {k} rondes gespeeld", value "{count} drie-putts". Fewer than 3 holes with events: show only those; none: hide the section.
- Section "Alle categorieën · slagen per ronde t.o.v. je 5 beste": every category sorted by gap, descending. Row: name, "{rate} per ronde · beste 5: {base}" (the 100 m category: "Uit {n} van 20 rondes · {rate} · beste 5: {base}"), signed gap ("+1,6", "−0,1"), chevron. The current category has an `accentDim` background, its value in `danger`, and `aria-current`. Footer: "Je 5 beste rondes zijn die met het laagste differential uit je laatste 20. Een categorie telt alleen rondes waarin je dat bijhield."
- Category with no rounds recorded: hidden from the list.

### Round detail line (`LK-Round.dc.html`)

- At the end of `RoundRecapCard` ("Zo ging het"), after the Uit/In rows: a pressable row (min 48 pt, top separator) with "Grootste lek" (`muted`) and the value right-aligned in semibold, a subline and a chevron. Opens the leak detail for that category.
- Leak: value "{count} drie-putts" in `danger`; subline "Je 5 beste rondes: {base} per ronde".
- No leak: value "Geen: in balans" in `text`; subline "Niets kostte je een halve slag meer dan in je 5 beste rondes."
- Hidden with fewer than 5 finished rounds and during a live round.

## Copy

| Key | nl | en |
| --- | --- | --- |
| card header | Je grootste lek | Your biggest leak |
| row last 20 | Laatste 20 rondes | Last 20 rounds |
| row best 5 | Je 5 beste rondes | Your 5 best rounds |
| per-18 footnote | Per ronde van 18 holes. | Per 18-hole round. |
| marked-shots footnote | Alleen rondes met gemarkeerde slagen ({n} van 20). | Only rounds with marked shots ({n} of 20). |
| cost | Kost je zo'n {x} slag per ronde | Costs you about {x} strokes per round |
| no leak | Geen duidelijk lek: je spel is in balans | No clear leak: your game is balanced |
| no leak sub | Geen categorie kost je meer dan een halve slag per ronde dan in je 5 beste rondes. | No category costs you more than half a stroke per round over your 5 best rounds. |
| detail title | Grootste lek | Biggest leak |
| detail sub | Per ronde van 18 holes, uit je laatste 20 rondes. | Per 18-hole round, from your last 20 rounds. |
| tiles | Laatste 20 · Je 5 beste · Kost per ronde | Last 20 · Your 5 best · Cost per round |
| chart section | Per ronde | Per round |
| axis | 20 rondes geleden · Laatste ronde | 20 rounds ago · Latest round |
| legend | Je 5 beste rondes (stip) · Andere rondes · Gemiddeld {x} · Beste 5: {y} | Your 5 best rounds (dot) · Other rounds · Average {x} · Best 5: {y} |
| chart footer | – Ronde zonder bijgehouden {field} telt niet mee. 9-holes rondes tellen dubbel, zodat ze met 18 holes te vergelijken zijn. | – A round without {field} recorded doesn't count. 9-hole rounds count double so they compare with 18 holes. |
| holes section | Waar het je het meest kost | Where it costs you most |
| hole row | Hole {n} · {course} / Par {p} · in {k} rondes gespeeld | Hole {n} · {course} / Par {p} · played in {k} rounds |
| categories section | Alle categorieën · slagen per ronde t.o.v. je 5 beste | All categories · strokes per round vs your 5 best |
| category row | {rate} per ronde · beste 5: {base} | {rate} per round · best 5: {base} |
| categories footer | Je 5 beste rondes zijn die met het laagste differential uit je laatste 20. Een categorie telt alleen rondes waarin je dat bijhield. | Your 5 best rounds are the ones with the lowest differential in your last 20. A category only counts rounds where you recorded it. |
| round line | Grootste lek | Biggest leak |
| round leak sub | Je 5 beste rondes: {base} per ronde | Your 5 best rounds: {base} per round |
| round no leak | Geen: in balans | None: balanced |
| round no leak sub | Niets kostte je een halve slag meer dan in je 5 beste rondes. | Nothing cost you half a stroke more than in your 5 best rounds. |

Category names:

| Category | nl | en | count form |
| --- | --- | --- | --- |
| 3-putts | Drie-putts | 3-putts | "3 drie-putts" / "1 drie-putt" · "3 3-putts" / "1 3-putt" |
| Penalties | Strafslagen | Penalty strokes | "2 strafslagen" / "1 strafslag" |
| Double bogey+ by par | Dubbel bogey+ op par {p} | Double bogey+ on par {p} | "{n} × dubbel bogey+" |
| Missed GIR within 100 m | Green gemist van binnen 100 m | Missed green from inside 100 m | "{n} greens gemist" |
| Tee shot left | Fairway gemist links | Fairway missed left | "{n} × links" |
| Tee shot right | Fairway gemist rechts | Fairway missed right | "{n} × rechts" |

Numbers use the locale decimal (nl "2,4", en "2.4"); gaps carry a sign with a true minus ("−0,1").

## VoiceOver

- Card: "Je grootste lek: drie-putts, 2,4 per ronde, in je 5 beste rondes 0,8. Kost je zo'n 1,6 slag per ronde. Open details." No leak: "Je grootste lek: geen duidelijk lek, je spel is in balans. Open details." Role button.
- Detail back button: "Terug naar Statistieken". Chart: one image, "{Category} per ronde over je laatste 20 rondes. Gemiddeld {x}. In je 5 beste rondes {y}. {n} ronde(s) zonder {field} telt/tellen niet mee."
- Hole rows: read as one element: "Hole 7, Golfclub De Pan, par 4, in 9 rondes gespeeld, 4 drie-putts."
- Category rows: button, "{name}, {rate} per ronde, beste 5 {base}, {gap} slag per ronde"; the current one is selected.
- Round line: "Grootste lek deze ronde: 3 drie-putts. In je 5 beste rondes 0,8 per ronde. Open details." No leak: "Grootste lek deze ronde: geen, je spel was in balans. Open details."
- English mirrors the en copy.

## Component bindings

- Tokens (`apps/mobile/src/theme/tokens.ts`): `surface`, `surface2` (tracks), `danger` (last-20 bar, cost, average line, current gap), `accentFill` (best-5 bar and bars), `accent` (baseline line, check), `accentDim` (check circle, current row), `muted`, `sep`. **New token** `chartOther` for the other-rounds bars (board: light `#8b958c`, dark `#6d7b72`); a mark, so at least 3:1 against `surface`.
- `apps/mobile/src/features/stats/overview/stats-screen.tsx`: a new `LeakCard` below the hero, hidden under 5 rounds.
- New pushed route in the Stats stack (`apps/mobile/app/(app)/(tabs)/stats/`), e.g. `leak.tsx` with an optional `category` param; screen in `apps/mobile/src/features/stats/leak/`.
- `apps/mobile/src/features/rounds/history/round-recap-card.tsx`: the pressable line at the end of the card; it pushes the leak route.
- Data: a new owner-only Convex read query with the owner's per-hole fields per round (access like `rounds.holeResults`); no schema change.

## Open runtime questions

1. Cost per event for the estimated categories (fairway misses, missed GIR within 100 m) is 1 stroke each; revisit if it makes those categories win too often.
2. "Within 100 m" uses the last marked shot before the green on that hole; rounds without marked shots skip the category.
3. Count forms for double bogey+ and fairway misses in the round line ("{n} × …") are a proposal; check they read well on device.

## Verify

Per design-studies: iOS simulator light/dark/small screen with seeded accounts of 4, 5 and 20 rounds: Stats card (leak, no leak, none under 5), largest text with a long name, detail (chart with a "–" round, 3 holes, category switch), round detail line (leak, no leak). Compare with the artboards and record pass / agreed deviation.
