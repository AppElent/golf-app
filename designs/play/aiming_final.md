# Play: target ring and hole list — final study companion (APP-1317, APP-1318)

Approved by Eric in the design thread, 9 Dec 2026 ("approved"), after round 2.

- Canvas: [Fairway — Play](https://claude.ai/artifact/VYPjtoBowitiupzHkKh2Ly), version 27. Pages `Brief`, `Directions` (A · Rail chosen), `Flows`, `J1 · Tee shot`, `J2 · Approach`, `J3 · Hole list`, `R2 · States`, `R2 · Sizes & access`. Directions B and C are on `History`.
- Final artboard source: [`aiming_final/`](aiming_final/). `Play.dc.html` and `HoleList.dc.html` are the two components; every other file is a board that imports one of them with fixed props (`J1-Moved` = ring moved, `R2-Offline` = `state="offline"`, …). Satellite images are canvas assets (`/_blob/…`) and only render on the canvas.
- Build from this file. The artboards are the visual reference. All numbers below are points on a 390×844 screen unless marked.

> **Partly replaced on 10 Dec 2026** by [Hole view without covers](hole-view_final.md) (APP-1410): the position of the rail, status chip and Herstel richtpunt, the hole view framing, the ring's limits, the rail's row sizes and number of hazards, the notice copy, and the place of the notice and the reset in the VoiceOver order. Where the two differ, that file wins.

## Decisions

1. **One target ring** replaces the drag handle and the floating loupe (`hole-loupe.tsx`, `use-target-drag.ts`). The ring is a magnifier at the real target spot, in hole view and green view.
2. **Direction A · Rail**: a glass column on the left lists every named target far to near. It replaces the F/C/B card and the hazard box (`play-distances.tsx`). Tapping a row moves the ring there.
3. **Numbers on the line**, one label per leg: "218 · Driver" on you → ring, "161" on ring → green. The second leg drops when the ring is within 10 m of the green centre.
4. **Ring magnification** is a setting: 1× (plain ring), 1,5× (default), 2×, 2,5×. Set from the round menu, kept on the phone, used in both views (Eric, 8 Dec).
5. **Ring resets** to its default on a new hole, after a marked shot, and once the player walks past it. Leaving green view keeps a moved ring. Herstel richtpunt resets it by hand.
6. **Green view** keeps the ring and stays as today's camera framing (no extra zoom steps; Eric, 8 Dec). If the ring is off screen when green view opens, it moves to the middle of the green.
7. **Hole-only view**: neighbouring holes are dimmed in hole view.
8. **Hole list** (APP-1318) opens from the hole title, with your own averages per hole at this course.
9. Kept from today: top bar (close, ‹ ›, title, menu), tap to aim, marked shots, club tray, next-tee offer, game capsule, simulation, Live Activity and Watch follow the target. Out of scope: AR, flyover, Golfshot's padlock and lightning buttons, plays-like (APP-237), hole notes (APP-1321), web.

## Data

- APP-1317: none. The ring stays per-hole local state (`round/use-hole-target.ts`, `useHoleState`).
- APP-1318: no schema change. One owner-only Convex query reads `rounds.by_user` filtered on `courseId`, `status: "finished"`, `!simulated`, then `holeScores.by_round`. Holes match across rounds by course hole (`holeRefs`), never `holeIndex`. The aggregation is pure, in `packages/core/src/stats.ts`.
- Magnification: local preference `fairway:ring-zoom` in `src/prefs/local-preference.ts` (values `1`, `1.5`, `2`, `2.5`; missing or unreadable = `1.5`).

## Play screen

### Layout (hole view, 390×844)

| Element | Position and size | Style |
| --- | --- | --- |
| Close | left 12, top 58, 44×44 | glass circle, ✕ 20 |
| Hole switcher | left 64, top 56, width W−128, height 48 | glass capsule: ‹, title button, › |
| Round menu | left W−56, top 58, 44×44 | glass circle (existing `HudMenuButton`) |
| Rail | left 8, top 118 (160 in simulation), width 80 (100 with large text) | glass, radius 18, padding 4 |
| Status chip | centred between x 96 and W−8, top 116 | glass capsule, min height 32, yellow ⓘ 14 |
| Herstel richtpunt | centred, top 116 (160 when a chip or the simulation banner shows) | glass capsule, height 40, yellow ↺ 18 |
| Green view | left 12, bottom 36 (top H−80), 44×44 | glass circle; on = `course.target` fill, `course.onTarget` icon |
| Score pill | left 64, top H−82, width W−128, height 48 | `course.target` fill, `course.onTarget` text 17/700 |
| Mark shot | left W−56, top H−80, 44×44 | glass circle |

Glass is the existing `HudGlass` (`course.hudFill` fallback). Positions follow the safe area; on iPhone SE (375×667) the same rules apply with W=375, H=667.

### Map

- Hole view: the camera fits the hole between the bottom of the top bar and the top of the bottom bar, tee at the bottom (today's `holeCamera`).
- **Hole-only mask** (hole view only): black at 66% over everything except a soft corridor along the hole line (about 48 m either side) and a disc of about 51 m around the green centre, feathered about 9 m. New token `course.holeMask: "rgba(0, 0, 0, 0.66)"`. Applies on every hole with a hole line; hidden in green view, without geometry and while loading.
- Line: `course.targetLine`, 2.5, round joins: player → ring → green centre (→ green only when leg 2 shows).
- Flag: circle r 6, `course.flag`, white 2 stroke, at the green centre.
- Player: r 7.5 `course.player`, white 3 stroke, halo r 20 `course.playerHalo`.

### The ring

- Circle 68, border 3 `course.target`, shadow `0 0 0 1.5 rgba(0,0,0,0.55)` and `0 4 14 rgba(0,0,0,0.45)`. Inside: the map at the ring's spot, magnified by the setting (1× = same scale as the map). Centre dot 6, `course.target`, 1.5 black outline.
- Build: reuse the loupe's clipped second `MapView` as the ring itself, centred on the target; its camera is the main camera magnified k× (`loupeCamera` with zoom + log2 k). Watch drag performance on Apple Maps and Google.
- **Tap** the map (movement under 8): the ring jumps to the tap point.
- **Drag** (movement over 8): the ring rides 84 above the fingertip, so the finger never covers it. A finger marker shows under the finger (circle r 22, white 22% fill, white 70% 1.5 stroke) with a dashed stem (3 on, 4 off) up to the ring's bottom edge. Release keeps the ring; the marker goes.
- The ring stays inside the map area: x 10…W−10, y 110…H−94 (H−194 in simulation).
- Both legs and the club update live during a drag.
- **Default target**: the green centre when it is in reach (today's `defaultTarget`: longest club + 10 m); otherwise the dogleg corner when the hole line turns ahead of the player (the `Dogleg` rail row); otherwise today's lay-up point on the straight line.
- **Walked past**: the ring resets once the player's distance to the green is less than the ring's.

### Leg labels

- Text `{distance} · {club}` on leg 1 (club 600 weight, white 80%), `{distance}` on leg 2. Today's `legLabel(meters, units, bag, true)`; club names come from the player's bag (the canvas uses a made-up Dutch bag: 8-ijzer stands for `8i`).
- Pill: padding 3/9, radius 8, `course.labelFill`, 17/800 white.
- Each label sits at its leg's midpoint, offset +8 x and −13 y. The player end of leg 1 is clipped to the visible map first, so the label stays on screen when the player is off the bottom. Clamp: x 8…W−120 (W−150 large text) for leg 1, 8…W−70 for leg 2; y 112…bottom limit − 16.

### Rail

- Rows, far to near: Achter, Midden, Voor (today's `greenNumbers`), then hazards in play (today's `hazardsInPlay`), then the dogleg corner when one is ahead. A target behind the player is not listed (at the ball there is no Dogleg row).
- Row: right-aligned. Label 11/600 `course.hudTextMuted` ("Bunker R", "Water"); number 22/800 white (Midden 28/800, line height 32); hazards add "carry {n}" 12/600 muted.
- The row the ring sits on: fill `rgba(255,214,10,0.16)` (new token `course.targetSelected`), radius 12, label, number and carry in `course.target`, an 8 ring icon (2 border) before the label. Any other ring position selects no row.
- Tap a row: the ring jumps to that target. Hazards aim at the label anchor (`HazardInPlay.at`); green numbers at front, centre and back of the green on the line of play.
- Hidden in green view, with no geometry and while loading.
- Hazard labels: `{Water|Bunker}` plus `L` / `R` for side left / right, nothing for across the line.

### Herstel richtpunt

Shows when the ring is off its default (more than 1 m) or the camera was panned or zoomed. Tap: ring back to the default, camera back to this view's framing (hole view: whole hole; green view stays green view).

### Top bar

- Title is a button opening the hole list: "Hole {n}" 17/700 + chevron-down 14, sub "Par {par} · HCP {si} · {length} m" 12/500 muted. Length is the scorecard length for the round's tee (359 m, not the 383 m route along the dogleg); yards with yard units.
- ‹ › unchanged.
- Round menu gains a submenu **Vergroting richtpunt** with four actions `1×`, `1,5×`, `2×`, `2,5×`, checkmark (`state: "on"`) on the current one. `@expo/ui/community/menu` supports `subactions` and `state`; `HudMenuButton` must pass them through. The canvas popover (title, the line "Hoe sterk de ring de kaart vergroot.", segmented control) is the visual stand-in for this native submenu.
- Offline the menu shows with only the magnification submenu (today it is hidden offline).

### Preview of another hole (S7)

When the shown hole is not the round's current hole: distances from the round's tee on that hole, a tee marker (r 7, `course.teeMarker[tee]`, dark 2 stroke) instead of the player dot, chip "Voorbeeld · afstanden vanaf de tee", and the score pill becomes "Terug naar hole {current}" (same yellow pill; goes back). Mark shot hides only if today's rules hide it.

### States

| State | What changes |
| --- | --- |
| No GPS | Chip "Geen GPS — afstanden vanaf de tee". Tee marker instead of the player dot. Ring, rail and legs work from the tee. |
| Off this hole | Chip "Niet op deze hole — afstanden vanaf de tee". As No GPS. |
| Weak GPS | Chip "GPS ±{m} m". Player halo grows to the accuracy radius with a `rgba(10,132,255,0.6)` 1.5 stroke. Numbers stay. |
| Offline | Chip "Offline — opgeslagen kopie van je ronde". Map, ring, rail, legs work. Score pill becomes a muted glass pill "Scoren kan weer met bereik" (`course.hudTextMuted`, 15/600). Mark shot hidden. Menu shows the magnification submenu only. |
| No map | Centre (top 168): map icon 40, "Geen kaart voor deze hole" 17/700, "De geometrie van deze hole ontbreekt in OpenStreetMap." 13 muted. No ring, rail, legs, mask or green view button. Score pill and Mark shot stay. |
| Loading | Only Close and a centred status: spinner 28 + "Ronde laden…" 17 muted, `role=status`. |
| Simulation | Banner under the top bar (top 112, height 40, glass): "Simulatie — niet opgeslagen" + "Stoppen" (yellow 700). Controls panel above the bottom bar (top H−186): Tee, 100 m, Green, Volgende tee, Tik om te lopen, Lopen/Stop, Sla bal as 36-high glass chips. Rail and Herstel move to top 160; the map's bottom limit is H−200. In "Tik om te lopen" a tap moves the simulated player, as today. |

One chip at a time, in this order: preview, no GPS / off hole, weak GPS, offline. In simulation no chip shows.

### Large text

Play's HUD scales with Dynamic Type up to a cap, then stops so the map stays usable:

| Text | Default | Cap |
| --- | --- | --- |
| Rail label | 11 | 14 |
| Rail number | 22 / 28 | 26 / 32 |
| Carry | 12 | 15 |
| Title / sub | 17 / 12 | 20 / 15 |
| Leg labels | 17 | 21 |
| Score pill | 17 | 20 |
| Herstel | 15 | 18 |
| Chip | 13 | 16 |

The rail widens to 100 at the cap. Known trade-off: on iPhone SE at the cap the rail covers the ring's left edge by about 9 when the ring sits on the dogleg.

### VoiceOver

Order: Sluiten → Vorige hole → title ("Hole 14, par 4. Alle holes tonen.") → Volgende hole → Rondemenu → status chip → rail rows far to near → Herstel richtpunt → map → Greenweergave → Score hole 14 invoeren → Slag markeren.

- Rail row: button, selected trait when the ring is there. "{name}, {n} meter[, carry {c}]. Richtpunt staat hier." / "… Richtpunt hierheen." Names spelled out: "Midden green", "Bunker rechts".
- Map: label "Kaart", value "Richtpunt op {d1} meter, {club}[, daarna nog {d2} meter]" (spoken again after every step), hint "Tik of sleep om te richten." Adjustable: increment / decrement moves the ring 10 m along the line toward / away from the green.
- Herstel richtpunt: button. Magnification options: "Geen vergroting", "1,5× vergroten", "2× vergroten", "2,5× vergroten".
- Map imagery, line, dots, labels and the finger marker are hidden from VoiceOver.

## Hole list sheet (APP-1318)

- Opens from the title on Play as a sheet (grabber, large detent), scrolled so the current hole sits about 150 below the list top. Swipe down or Sluiten closes.
- Header: "Holes" 17/700, sub "{course} · {tee colour}" ("De Oosterhoutse · geel") 13/500 `textMuted`, Sluiten 44 circle on `surface2` top right.
- Intro (13/500 muted, padding 4/32/10): "Jouw gemiddelde per hole uit {n} rondes op deze baan." (1 round: "uit 1 ronde"). No rounds yet: "Nog geen rondes op deze baan. Na je eerste ronde zie je hier je gemiddelde per hole."
- Sections in playing order: "UIT · 1–9" and "IN · 10–18" (12/600 muted, uppercase, letter spacing 0.4). A back-nine start lists In first. Column headers on the section line, right-aligned, 40 wide (36 on SE): Gem., FW, GIR, Putts; hidden from VoiceOver.
- Inset grouped list, margin 16, radius 14 (`radius.card`), `surface`, 0.5 separators.
- Row (min height 76, padding 8/12, gap 12): thumbnail 45×60 radius 8 (satellite crop of the hole with its line; without geometry a `surface2` tile), then "Hole {n}" 16/600 with a "Nu" badge on the current hole (11/700, `accentInk` fill, `onAccent` light / `bg` dark text, radius 8), "Par {par} · {length} m" and "HCP {si}" 13/500 muted, then the four columns: average 17/700, FW, GIR, putts 15/600.
- Current row fill: `accent` at 10% (light) / 14% (dark).
- Values: average and putts one decimal with the locale's separator (5,2); FW and GIR whole percent; FW "–" on par 3s; a stat with no samples "–". A hole with no history shows no columns.
- First round at a course: no columns; a chevron 16 muted ends each row.
- Large text: no cap. The four columns move to one line under HCP: "Gem. 5,2 · FW 50% · GIR 17% · Putts 2,0" 13/600 (scaled).
- Tap a row: go to that hole (`goTo`) and close. The current hole just closes.
- VoiceOver: each row is one button. "Hole 14, par 4, 359 meter, HCP 6. Gemiddeld 5,2 slagen, fairway 50 procent, green in regulation 17 procent, 2,0 putts. Je speelt deze hole." First round: the averages sentence is left out.
- Averages: finished, non-simulated rounds of the owner on this course, any tee. Picked-up holes are left out of strokes and putts (as Stats). FW counts par 4 and 5 only.

## Copy

New keys in `apps/mobile/src/i18n/messages/play.ts` (nl / en). Existing keys keep their copy.

| Key | nl | en |
| --- | --- | --- |
| `holeMetaLength` | Par {par} · HCP {si} · {length} {units} | Par {par} · HCP {si} · {length} {units} |
| `holeTitleLabel` | Hole {n}, par {par}. Alle holes tonen. | Hole {n}, par {par}. Show all holes. |
| `targetReset` | Herstel richtpunt | Reset target |
| `ringZoom` | Vergroting richtpunt | Target magnification |
| `ringZoomNone` | Geen vergroting | No magnification |
| `ringZoomStep` | {x}× vergroten | Magnify {x}× |
| `railBack` / `railCenter` / `railFront` | Achter / Midden / Voor (existing `back` / `center` / `front`) | Back / Center / Front |
| `railCenterLabel` | Midden green | Center of green |
| `railDogleg` | Dogleg | Dogleg |
| `railHazard` | {kind} {side} (side L / R) | {kind} {side} (L / R) |
| `railCarry` | carry {n} | carry {n} |
| `railRowHere` | {name}, {n} {unitsLong}{carry}. Richtpunt staat hier. | {name}, {n} {unitsLong}{carry}. Target is here. |
| `railRowMove` | {name}, {n} {unitsLong}{carry}. Richtpunt hierheen. | {name}, {n} {unitsLong}{carry}. Move target here. |
| `mapTargetLabel` | Kaart | Map |
| `mapTargetValue` | Richtpunt op {d1} {unitsLong}, {club}{then} | Target at {d1} {unitsLong}, {club}{then} |
| `mapTargetHint` | Tik of sleep om te richten. | Tap or drag to aim. |
| `mapTargetThen` | , daarna nog {d2} {unitsLong} | , then {d2} {unitsLong} to go |
| `preview` | Voorbeeld · afstanden vanaf de tee | Preview · distances from the tee |
| `backToHole` | Terug naar hole {n} | Back to hole {n} |
| `holeList.title` | Holes | Holes |
| `holeList.intro` | Jouw gemiddelde per hole uit {n} rondes op deze baan. (1: uit 1 ronde) | Your average per hole from {n} rounds at this course. (1: from 1 round) |
| `holeList.empty` | Nog geen rondes op deze baan. Na je eerste ronde zie je hier je gemiddelde per hole. | No rounds at this course yet. After your first round you'll see your average per hole here. |
| `holeList.out` / `holeList.in` | Uit · 1–9 / In · 10–18 | Out · 1–9 / In · 10–18 |
| `holeList.cols` | Gem. · FW · GIR · Putts | Avg · FW · GIR · Putts |
| `holeList.now` | Nu | Now |
| `holeList.rowLabel` | Hole {n}, par {par}, {length} {unitsLong}, HCP {si}. | Hole {n}, par {par}, {length} {unitsLong}, stroke index {si}. |
| `holeList.rowStats` | Gemiddeld {avg} slagen{fw}, green in regulation {gir} procent, {putts} putts. | Average {avg} strokes{fw}, green in regulation {gir} percent, {putts} putts. |
| `holeList.rowFw` | , fairway {fw} procent | , fairway {fw} percent |
| `holeList.rowCurrent` | Je speelt deze hole. | You're playing this hole. |

## Build plan

APP-1317 (one PR, `feat/app-1317-target-ring`), in this order:

1. **Core model** (`round/play-model.ts`, `packages/core/hole-view.ts`): rail targets far to near with dogleg corner; default target with the dogleg rule; walked-past rule; label placement and clipping; adjustable 10 m step. Unit tests in `play-model.test.ts`, `hole-camera.test.ts`.
2. **Ring**: replace handle + loupe with the ring MapView; tap, drag 84 above the finger with the finger marker; magnification preference and round-menu submenu; reset rules; green view keeps the ring and pulls an off-screen ring to the green centre; Herstel richtpunt.
3. **Rail and map**: rail replaces `play-distances.tsx`; leg labels; hole-only mask; title button and length; status chip order; preview mode; offline menu; simulation layout; large-text caps; VoiceOver order and adjustable map.
4. **Proof**: simulated round at Welderen on the iOS simulator: tap, drag, rail tap, green view drag, Herstel, magnification 1× and 2,5×; light and dark; iPhone SE; large text.

APP-1318 (one PR, after or beside APP-1317; both touch `play-top-bar.tsx`):

1. **Core**: per-hole aggregation in `packages/core/src/stats.ts` with tests (back-nine start, picked-up hole, par 3 without fairway, 9-hole rounds).
2. **Convex**: owner-only query with a convex-test case where a second user's rounds never count.
3. **Sheet**: route, rows, thumbnails, sections, first-round and large-text layouts, VoiceOver.
4. **Proof**: simulator screenshots light and dark, iPhone SE, large text, back-nine start, a course with no rounds.

## Open runtime questions

1. 9-hole rounds: list only the round's holes in one section without the Uit/In split (proposed).
2. Hole-only mask on Google Maps (Android): draw it as a polygon with a hole, or skip the feathering if the SDK cannot blur.
3. Ring MapView cost while dragging: if it drops frames, freeze the ring's map during the drag and refresh on release, and report it as a deviation.
4. In simulation's "Tik om te lopen" mode, whether dragging still moves the ring (proposed: yes; only taps go to the simulation).

## Verify

Compare each state above on the iOS simulator with its board: J1 (S1–S3), J2 (S1, S4, S5), J3 (S6, S7), every `R2 · States` board and every `R2 · Sizes & access` board. Record pass, agreed deviation or unresolved per state with a screenshot.
