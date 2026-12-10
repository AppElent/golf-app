# Play hole view, round 1 (APP-1410)

Not approved yet. Canvas: [Fairway — Play, page APP-1410](https://claude.ai/artifact/VYPjtoBowitiupzHkKh2Ly#page-app1410).
It changes the layout in [Target ring and hole list](aiming_final.md); the rest of that companion stays.

| Screenshots | |
| --- | --- |
| [Notice: now, A, B](hole-view_round1/shots/1-melding.jpg) | [Long holes](hole-view_round1/shots/2-lange-holes.jpg) |
| [Ring beside the column](hole-view_round1/shots/3-ring.jpg) | [iPhone SE and large text](hole-view_round1/shots/4-se-grote-tekst.jpg) |
| [Other states](hole-view_round1/shots/5-standen.jpg) | |

Light and dark screenshots are identical: Play is not themed. Loading does not change.

## Open choices (recommendation first)

1. Notice: **A** a line in the hole title, or B a loose pill beside the column.
2. Two notices at once: **the GPS or offline status wins**, or the game standing wins.
3. Column too long: **compact rows, then merge neighbours**, or scroll the column.

## Layout (points; `hudTop` is today's offset)

| Part | Rule |
| --- | --- |
| Title capsule | 48 high, 68 with a notice, 78 with a notice at large text. The map always reserves the tall height, so the hole never jumps. |
| Column | Top = capsule bottom + 8: `hudTop` + 76; + 86 at large text; + 104 in simulation. |
| Column, steps | First that fits: normal rows (51 plain, 59 middle, 66 hazard) → compact (44, 52, 44; hazard as "412–421") → compact with neighbours merged → at large text step the size down 1.25 → 1.12 → 1 → tight merged (36, 42, 36) → scroll. |
| Merging | Same kind and side, within 15 m: "Bunkers L 412–435". |
| Reset | 44 round glass button, yellow ↺, centre at width − 34, 8 above Mark shot. It moves up above the simulation panel, club tray or next-tee offer. Shown only when the ring or camera moved. |
| Framing (hole view) | Fit tee, green outline, line of play and default ring in the box beside the column (left 96, or 116 at large text; right 8; top capsule + 8). Then zoom out 2% at a time until the line clears the reset by 8. Green view keeps its framing. |
| Ring limits | Centre x ≥ 126 (146 at large text), y ≥ capsule bottom + 38. Right and bottom as today. A drag stops at the limit. |
| Row or map tap | If the ring would touch the column, the map slides just enough. |

`frame.mjs` holds these rules as code and checks them on all 216 hole and tee combinations (`node designs/play/hole-view_round1/frame.mjs`). On every size: nothing under the column, notice or reset in the default framing, line to reset at least 8.

## Notices

One at a time, in this order: preview, no GPS or off the hole, weak GPS, offline, game standing. In simulation the Simulation banner takes the place of the notice. The standing stays on the score sheet and scorecard, and VoiceOver still announces it.

| nl | en |
| --- | --- |
| Voorbeeld · vanaf de tee | Preview · from the tee |
| Geen GPS · vanaf de tee | No GPS · from the tee |
| Niet op deze hole · vanaf de tee | Not on this hole · from the tee |
| GPS ±18 m | GPS ±18 m |
| Offline · opgeslagen kopie | Offline · saved copy |
| Herstel richtpunt (label only) | Reset target (existing string) |

VoiceOver speaks the full sentence. Order: close, previous, title, next, menu, notice, every distance, map, reset, green view, score, mark shot.

## Known limits

- After a tap that slides the map, or a two-finger pan, the tee or line can sit under the reset. A two-finger pan can still carry the ring under the column, the status bar or the home indicator (APP-1432).
- The column still scrolls on 2 of 216 combinations on iPhone SE and on 390 × 844 in simulation, and on 30 of 216 on iPhone SE in simulation.

## Rebuild

`gen.mjs <work folder>` writes the boards, `shoot.mjs` the screenshots, `sheet.mjs` the contact sheets and `canvas.mjs <work folder> <live canvas.json>` the canvas page. `assets.json` maps the photo crops to the canvas assets; move it away before `shoot.mjs`. Photos: PDOK luchtfoto, Beeldmateriaal.nl, CC BY 4.0.
