# Play: hole view without covers — final study companion (APP-1410)

Approved by Eric on 10 Dec 2026 after round 1 ("Goedkeuren", which chose the recommended option on all three open choices).

- Canvas: [Fairway — Play](https://claude.ai/artifact/VYPjtoBowitiupzHkKh2Ly#page-app1410), page `APP-1410 Hole view`. Round 1 lives there, with today's screen (`HV1-Now`, `HV2-Now`) and the rejected loose notice (`HV1-B`).
- Final artboard source: [`hole-view_final/`](hole-view_final/), each `.dc.html` with a `.jpg` beside it. `HV1-Try` is interactive and only works on the canvas.
- [`frame.mjs`](hole-view_final/frame.mjs) holds the layout, framing and column rules below as code, on the app's own `packages/core` functions.
- Build from this file; the boards are the visual reference. Sizes are points. It changes the layout in [Target ring and hole list](aiming_final.md); everything not named here stays as written there.

| Boards | Show |
| --- | --- |
| [HV1-Start](hole-view_final/HV1-Start.jpg), [HV1-Plain](hole-view_final/HV1-Plain.jpg), [HV1-A](hole-view_final/HV1-A.jpg) | A hole as it opens, without a notice, and with a status notice and a moved ring |
| [HV2-New](hole-view_final/HV2-New.jpg), [HV2-Most](hole-view_final/HV2-Most.jpg), [HV2-Bend](hole-view_final/HV2-Bend.jpg) | 8 hazards (compact rows), 11 hazards (merged rows), the sharpest dogleg |
| [HV3-Edge](hole-view_final/HV3-Edge.jpg), [HV3-RowBefore](hole-view_final/HV3-RowBefore.jpg), [HV3-RowAfter](hole-view_final/HV3-RowAfter.jpg) | A drag stops beside the column; a row whose target lies under the column slides the map |
| [HV4-SE](hole-view_final/HV4-SE.jpg), [HV4-SE15](hole-view_final/HV4-SE15.jpg), [HV4-SELarge](hole-view_final/HV4-SELarge.jpg), [HV4-Large](hole-view_final/HV4-Large.jpg), [HV4-Large15](hole-view_final/HV4-Large15.jpg) | iPhone SE and large text |
| [HV5-NoGps](hole-view_final/HV5-NoGps.jpg), [HV5-Weak](hole-view_final/HV5-Weak.jpg), [HV5-Offline](hole-view_final/HV5-Offline.jpg), [HV5-Preview](hole-view_final/HV5-Preview.jpg), [HV5-Sim](hole-view_final/HV5-Sim.jpg), [HV5-Green](hole-view_final/HV5-Green.jpg), [HV5-Club](hole-view_final/HV5-Club.jpg), [HV5-NextTee](hole-view_final/HV5-NextTee.jpg), [HV5-NoMap](hole-view_final/HV5-NoMap.jpg) | Every other state |

Play is not themed: light and dark screenshots are identical, so there is one of each. Loading does not change.

## Decisions

| # | Decision |
| --- | --- |
| 1 | Gestures stay as they are: one finger aims, two fingers move the map, a tap aims. ‹ › and the hole list change the hole. |
| 2 | At most one notice, as a line inside the hole title. It never covers the map. |
| 3 | When two notices apply, the GPS or offline status wins over the game standing. |
| 4 | "Herstel richtpunt" becomes a round button at the bottom right. |
| 5 | The hole is framed beside the column, and the ring cannot be aimed under it. |
| 6 | The column lists every hazard in play; the limit of four goes. When the rows do not fit they get more compact, then neighbours merge. Scrolling is the last resort. |

## Layout

`hudTop` is `hudTopEdge(insets)`, `hudBottom` is `hudBottomEdge(insets)` plus the simulation panel. "Large text" is `isLargeHudText`. H and W are the screen.

| Part | Rule |
| --- | --- |
| Title capsule | Top `hudTop`. 48 high, 68 with a notice, 78 with a notice at large text. |
| Space kept for the capsule | Always the tall height: capsule bottom = `hudTop` + 68, + 78 at large text, + 96 in simulation (the 48 capsule and the banner). So the column and the hole never move when a notice comes or goes. |
| Column | Left 8, width 80 (100 at large text). Top = capsule bottom + 8. It may grow down to H − `hudBottom` − 56. |
| Reset | 44 round glass button, `course.target` ↺ 20. Centre x = W − 34, bottom edge at H − `hudBottom` − 56 (8 above Mark shot). With the club tray or the next-tee offer open: 8 above that. Shown when the ring or the camera moved, as today. |
| OpenStreetMap credit | Centred under the bottom bar, 14 high (added in the build: the boards leave it out, and beside Apple's legal link it ran into the reset button). |
| Leg labels | As today, but x from column right + 8 in hole view. |

### Framing (hole view)

1. Box: left = column right + 8 (96, or 116 at large text), right = W − 8, top = capsule bottom + 8, bottom = H − `hudBottom` − 56.
2. Start from today's scale (the hole's length × 1.18 over the box height) and zoom out until all of this fits, each with its own room: tee 12, green outline 6, line of play 6, ring at its default from the tee 38.
3. Sideways: centre that content in the box. Up and down: today's position (0.53 of the way to the green in the middle), moved only as far as the content needs.
4. If the line tee → ring → green comes within 8 of the reset button, zoom out 2% at a time until it does not.

The framing depends on the hole, tee, device and text size only. It does not change with a notice, with GPS or with the player's position. Green view keeps today's framing.

### The ring

| Action | Rule |
| --- | --- |
| Limits, hole view | Centre x from column right + 38 (126, or 146 at large text) to W − 10; y from capsule bottom + 38 to H − `hudBottom` − 60. |
| Limits, green view | x from 10 as today; y as above. The column is hidden there. |
| Drag | Stops at the limit. The finger may go on under the column. |
| Tap on the map, or on a row | The ring goes to that spot. If it would pass the left limit, the map slides sideways just enough for the ring to sit on the limit. Vertically it clamps, as today. |
| Reset | Ring to its default, camera back to this view's framing, as today. |

The map slides for 11 of the 1662 rows on 390 × 844.

### Column rows

Use the first step in which every row fits. Heights are at text scale 1; multiply them and the text by the scale. Padding is 4 above and below the rows, with 2 between them.

| Step | Row | Midden | Hazard | Label | Number | Midden number | Carry |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1. Normal | 51 | 59 | 66 | 11 | 22 | 28 | 12, on its own line: "carry 421" |
| 2. Compact | 44 | 52 | 44 | 11 | 17 | 25 | 11, after the number: "412–421" |
| 3. Compact, neighbours merged | 44 | 52 | 44 | 11 | 17 | 25 | 11 |
| 4. Larger text only: step 3 at 1.12, then at 1 | | | | | | | |
| 5. Tight, neighbours merged, scale 1 | 36 | 42 | 36 | 10.5 | 16.5 | 22 | 11 |
| 6. Step 5, scrolling | | | | | | | |

- The text scale is the phone's, between 1 and 1.25 (today's cap). Skip the step 4 sizes that are not smaller than it.
- Merging: going from near to far, a hazard joins an earlier row of the same kind and side when it starts at most 15 m past that row's carry. The row then shows the nearest start and the furthest carry: "Bunkers L 412–435". Tapping it aims at the nearest one.
- Order, selection and colours stay as today. In a tight column the rows are lower than 44; that is the approved price for showing every distance without a tap.

How often each step is used, over 216 combinations of hole and tee:

| Screen | Normal | Compact | Merged | Tight | Scrolls |
| --- | --- | --- | --- | --- | --- |
| 390 × 844 | 172 | 37 | 5 | 2 | 0 |
| 390 × 844, simulation | 101 | 91 | 7 | 15 | 2 |
| iPhone SE | 101 | 91 | 7 | 15 | 2 |
| iPhone SE, simulation | 65 | 36 | 11 | 74 | 30 |

## Notices

One at a time, in this order: preview, no GPS or off the hole, weak GPS, offline, game standing. The first four are today's `playStatus`.

- Second line of the title capsule: 13/600 white, centred, one line, 12 from the sides. Status notices get the yellow ⓘ 14 in front, the game standing does not.
- At large text it grows to at most 16 and shrinks to fit the capsule (14.5 on 390, 13.5 on iPhone SE for the longest status).
- A game standing that is still too long ends in "…"; VoiceOver reads it in full.
- It is not a button. On `HV1-Try` a tap on it shows the next notice, only to try the design.
- Simulation: the banner takes the place of the notice, so the game standing does not show.
- While a status hides it, the standing is still on the score sheet and the scorecard, and VoiceOver still announces a change.

| State | nl | en | VoiceOver |
| --- | --- | --- | --- |
| Preview | Voorbeeld · vanaf de tee | Preview · from the tee | existing `play.preview` |
| No GPS | Geen GPS · vanaf de tee | No GPS · from the tee | existing `play.noGps` |
| Off the hole | Niet op deze hole · vanaf de tee | Not on this hole · from the tee | existing `play.offHole` |
| Weak GPS | existing `play.gpsWeak` | existing | the same |
| Offline | Offline · opgeslagen kopie | Offline · saved copy | existing `play.offlineBanner` |
| Game | existing `capsule` text of the game | existing | the same |
| Merged bunkers | Bunkers | Bunkers | Bunkers links / Bunkers left |

## VoiceOver and TalkBack

- Order: close, previous hole, title, next hole, round menu, notice, every distance far to near, map, reset, green view, score, mark shot. The notice sits inside the title capsule but is read after the menu.
- Reset keeps the label `play.targetReset`; the visible text goes.
- A merged row reads as one: "Bunkers links, 412 meter, carry 435. Richtpunt hierheen."
- The map element stays adjustable, in 10 m steps. It starts at the top of the map box.

## States

| State | What changes against the hole as it opens |
| --- | --- |
| Offline | Notice; score pill and Mark shot as today. The board draws Close, but the app keeps hiding it offline. |
| Simulation | Plain 48 capsule, banner below it, column under the banner, reset above the controls panel. |
| Green view | No column, today's framing, notice in the title, reset at the same spot. |
| Club tray, next-tee offer | Reset moves up. Map and column stay, so the lower end of the line may go under the tray, as today. |
| No map | Notice in the title; no column, ring or reset. |

## Component bindings

Paths are under `apps/mobile/src/features/play/`.

- `hud/hud-layout.ts`: the offsets above. `noticesTop`, `noticesBelowBanner` and `railTop` go away as separate stacks.
- `round/play-notices.tsx`, `play-status-chip.tsx` and `play-game-capsule.tsx` become one notice line in `round/play-top-bar.tsx`. Keep `useAnnounceChange` for the standing running while another notice shows.
- `round/play-reset-target.tsx`: the round button, rendered after the map element for the VoiceOver order.
- `round/rail-text.ts`: `railHazardLimit` becomes the choice of step, as a pure function with tests. `railTargets` in `packages/core/src/hole-view.ts` gets no limit.
- `hole/hole-camera.ts`: `holeCamera` takes left and right insets, the line of play, the green outline and the default ring. `hole/use-hole-map-camera.ts` assumes that the camera's centre is drawn at W / 2 (`middle`); keep that in step with any sideways padding, for `appleClosestMetersPerPoint` too.
- `hole/aim-layout.ts`: `AimArea` gets a left edge. `clampToArea` uses it for a drag; a tap or a row needs the sideways slide instead.
- `round/play-map-access.tsx`: follows the new top.
- No schema change, no new colour token.

## Known limits

- After a tap that slides the map, or a two-finger pan, the tee or the line can sit under the reset button (`HV3-RowAfter`).
- A two-finger pan can still carry the ring under the column, the status bar or the home indicator. The bars are [APP-1432](https://linear.app/appelent/issue/APP-1432).
- The column scrolls in the cases in the table above.

## Open runtime questions

1. The numbers come from a flat projection of the hole. Check on iOS and Android that the real map puts the green, ring and tee within a few points of the boards.
2. On a hole that plays east or west, check that Apple Maps keeps the hole's direction with the new framing.
3. The accessibility text sizes (AX1–AX5) stop at today's caps; check that the notice line still fits the capsule.

## Verify

- `node designs/play/hole-view_final/frame.mjs` checks every catalog hole from every tee, on both phones, with large text and in simulation. The default framing has nothing under the column, the notice or the reset button, and the line stays at least 8 from the button. The ring's default also stays inside its limits from every point along the line of play. Port these checks to unit tests.
- iOS simulator at Welderen holes 1, 6, 8 and 15 and De Oosterhoutse hole 3 (par 3): compare with the boards on 390 × 844 and iPhone SE, at the default and large text size. Record pass or agreed deviation per state.
- Drag the ring into the column, tap a row whose target lies under it, pan and pinch with two fingers, reset.
- A skins game, off the hole, with a moved ring: one notice, and nothing covers the green, flag or line.
- VoiceOver: walk the order above, with a merged row and a hidden standing that changes.

## Rebuild the boards

`gen.mjs <work folder>` writes the boards and `shoot.mjs <work folder>` the screenshots. `assets.json` maps the aerial crops to the canvas assets; move it away before `gen.mjs` when you want boards to screenshot. Photos: PDOK luchtfoto, Beeldmateriaal.nl, CC BY 4.0. The app keeps its own map.
