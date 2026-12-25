# Scorecard: stat rows and a running to-par — final study companion (APP-1319)

Settled by the owner under the factory's Decisions rule (RUNBOOK.md): the choices below are easy to change later, so they were built and shown in the PR instead of waiting for a design card. Build from this file; [`scorecard-stats_final.html`](scorecard-stats_final.html) is the visual reference, with PNGs in [`scorecard-stats_final/`](scorecard-stats_final/) (`shoot.mjs` takes them). It extends the grid in [`round-detail_final.md`](round-detail_final.md) (APP-1292) and its colours (APP-1248).

Reference: Golfshot's scorecard (Eric's comparison, 8 Dec 2026): a running +/- row and rows for putts, fairways, greens, sand and penalties, landscape for all 18 holes. Only the row set and the landscape layout were taken; drawing follows the Fairway grid.

| Board | Shows |
| --- | --- |
| [portrait-light](scorecard-stats_final/portrait-light.png), [portrait-dark](scorecard-stats_final/portrait-dark.png) | Round detail, 18 holes, owner with stats and a flight partner without |
| [landscape-light](scorecard-stats_final/landscape-light.png), [landscape-dark](scorecard-stats_final/landscape-dark.png) | All 18 holes in one row with Uit, In and Tot |
| [small](scorecard-stats_final/small.png) | iPhone SE, 320 pt |
| [back-nine](scorecard-stats_final/back-nine.png) | In play, started on hole 10, on hole 14 |
| [scramble](scorecard-stats_final/scramble.png) | Texas scramble, 9 holes: the rows show the team |

## Decisions

| # | Decision |
| --- | --- |
| 1 | The rows sit under the side's score row, in this order: `+/−` (running to-par), Putts, FW, GIR, Bunker, Straf. The owner's side gets them once it has a score; another side only when it has stats of its own (in practice only the owner records them). In a scramble the side is the team. |
| 2 | **A row without data is left out** (no bunker, no penalties: no row). The `+/−` row is always there for a side that has rows. |
| 3 | The running to-par counts in playing order (`playingOrder`, from the round's start hole), so a start on hole 10 runs 10 to 18 and then 1 to 9. A picked-up hole shows "–" and keeps the running value. Uit and In show that nine's own to-par, Tot the round's. |
| 4 | Fairway: ↑ hit (`text`), ↖ left, ↗ right, ✕ missed without a side (older scores) in `textMuted`. Empty on a par 3, which does not count in the percentage. |
| 5 | GIR: a filled dot when hit, a ring when missed. Bunker: a filled dot on a hole with a bunker. Straf: the number when over 0. |
| 6 | Totals: putts and straf are sums, bunker a count, FW and GIR whole percentages over holes with a recorded result. A picked-up hole shows "–" in the to-par, putts, bunker and straf rows and counts in none of their totals. Its tee shot and green still show and count, as in the round's own stats (`ownerRoundStats`), so the grid and the figures above it agree. A hole without a result (strokes cleared) shows nothing. In large text each stat's nine total sits beside its label above the cells. |
| 7 | Landscape (window wider than tall, 18 holes, normal text size): one row of 18 holes with Uit after hole 9, In after 18 and Tot at the end ("Tot", so it fits 30 pt). Portrait keeps the two nines; 9 holes stay one nine. |
| 8 | Only the scorecard in a round and round detail turn sideways; the rest of the app stays upright. |
| 9 | Score cells keep `SCORE_FILLS` (APP-1248) unchanged. |

## Grid

| Part | Value |
| --- | --- |
| Stat block | Hairline (`separator`) above, 2 padding top and bottom |
| Stat row | 26 high; label and cells `caption` (12) in `textMuted`, tabular; totals 700 in `text`; labels and to-par shrink to fit |
| Marks | 8 pt circle, border 1.5: filled `text` when hit, `textMuted` ring when missed |
| Fairway arrows | SF Symbols `arrow.up`, `arrow.up.left`, `arrow.up.right`, `xmark` (Material `arrow_upward`, `north_west`, `north_east`, `close`), 12 pt bold |
| Landscape columns | Name 42 · 9 cells · Uit 30 · 9 cells · In 30 · Tot 30 |
| Large text (`STACK_FONT_SCALE`) | No name column, as today: each stat row gets its label on a line above, like the game rows |

## Copy

| Key | en | nl |
| --- | --- | --- |
| Row labels | +/−, Putts, FIR, GIR, Sand, Pen. | +/−, Putts, FW, GIR, Bunker, Straf |
| Total (landscape) | Tot | Tot |
| Per hole, VoiceOver | hole 4: 5 strokes, 3 putts, fairway hit, green missed | hole 4: 5 slagen, 3 putts, fairway geraakt, green gemist |
| Fairway | fairway hit / missed left / missed right / missed | fairway geraakt / links gemist / rechts gemist / gemist |
| Green | green in regulation / green missed | green in regulation / green gemist |
| Bunker, penalties | in a bunker; {n} penalty / penalties | in een bunker; {n} strafslag / strafslagen |

## Accessibility

- Read-only (round detail): one element per side per nine (per side in landscape), read hole by hole with the stats: "Eric, Uit 40: hole 1: 5 slagen, 2 putts, fairway links gemist, green gemist; hole 2: …". Holes are separated by ";".
- In play: each score's button says the hole's stats after the strokes; the stat rows are hidden from VoiceOver.

## Runtime

- `expo-screen-orientation` (native module, new dev client and native build). `app.json` drops `"orientation": "portrait"`; the plugin's `initialOrientation: PORTRAIT_UP` keeps iOS upright at launch, and `plugins/android-portrait.js` sets Android's main activity to portrait in the manifest. The module is native: it ships with a native build, not an OTA update.
- `useScorecardRotation` (`features/rounds/components/scorecard-rotation.ts`) allows all orientations but upside down while the screen is focused and locks upright again when it loses focus (the score sheet, another tab, closing).
- On iOS 27 a resizable window may refuse a lock (Expo docs); the grid follows the window's shape, not the device orientation.
- Open on a device: the landscape layout of the screen around the grid (safe areas, header, the Finish button) was not run on a simulator for this PR, because the worktree had no local env (Infisical unavailable). See the Test lines on APP-1319.

## After review

The HTML study and its PNGs come from before the review fixes. Two things differ from the build. First, they leave a picked-up hole's fairway out of FW%: the landscape board shows 69% where the app shows 64%. Second, the back-nine board shows the holes in playing order, while the app keeps card order and runs only the to-par in playing order. VoiceOver also reads the running to-par per hole ("1 over overall"). Where the study and this companion disagree, the decisions above win.
