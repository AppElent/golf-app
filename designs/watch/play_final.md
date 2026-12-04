# Fairway Watch: play a round from the wrist — final study companion (APP-1106)

Approved 4 Dec 2026 ("Goedkeuren", direction A, sync via the iPhone), by Head of Engineering under Eric's delegation of 4 Dec.

- Final study: [`play_final.html`](play_final.html). Deciding round: [`play_round1.html`](play_round1.html) (direction B, horizontal pages with auto-save, was not chosen). Screenshots: [`screens/`](screens/).
- Build from this file; the study is the visual reference.
- Prior art: Gather Watch (APP-646, `~/Developer/gather/designs/watch/README.md`): black rows, offline outbox footer. Fairway Live Activity (`apps/mobile/src/features/live/hole/hole-activity.tsx`): the Front/Center/Back layout and palette.
- The Smart Stack Live Activity is a sibling issue and is unchanged.

## Decisions

1. **Shape:** native SwiftUI watch app (watchOS 11+) in a new watch target, beside the iPhone app. Starting a round or choosing a course stays on the phone.
2. **Sync: through the iPhone only** (WatchConnectivity). No Convex access from the watch, so **no data model change**. GPS and distances come from the phone. The watch keeps an outbox for scores entered while the phone is out of reach and sends them later; nothing is dropped.
3. **Navigation (direction A):** opens on the Hole screen. The yellow pill "Score hole N" opens the score entry as a sheet. Turning the Crown on the Hole screen moves to the Scorecard (vertical page).
4. **The watch enters only the owner's strokes, putts and picked up.** Tee shot, bunker, penalties and the flight stay on the phone.
5. **The hole follows the phone** (the existing next-tee offer, "Op de tee van hole N"); the watch changes hole by itself only from the Scorecard ("Naar deze hole").
6. **Look:** watchOS is always dark. Black background; rows `#1a2c23`; text `#f1f5f0`; muted `#9aa59e`; Center distance in course yellow `#ffd60a` (equal to `course.target`); green `#3fbf7a` only for crown focus and Save; the primary action is the yellow pill with `#1d1608` text. System font with monospaced digits. Touch targets ≥ 40 pt (watch bottom-toolbar buttons) and rows ≥ 44 pt.

## Screens and states (Dutch copy; English through the message catalogues)

### Hole (A1, A3, A4)

- Title bar: `Hole 7` (green) · clock.
- Sub line: `Par 4 · HCP 3 · totaal +3` (total gross vs par so far, the same value as the Live Activity `score`; omitted before any score). After scoring this hole: `Par 4 · 5 slagen · 2 putts`. When the phone offers the next tee: `Op de tee · Par 3 · HCP 15`.
- Center: caption `MIDDEN`, value `142` + unit `m`/`yd` (58 pt heavy, yellow). Row: `VOOR 128` left, `ACHTER 156` right (21 pt semibold).
- Bottom: yellow pill `Score hole 7`. After saving: neutral pill `✓ Opgeslagen · +4` (total), tap reopens the entry to edit. Wrist tap (haptic) on save.
- On a hole change from the phone the screen updates with a haptic.

### Score entry (A2, sheet)

- Bar: close `✕` · `Hole 7` · clock.
- Two fields side by side: `SLAGEN` and `PUTTS` (46 pt). The focused field has a green outline and caption; the Crown changes it. Tap a field to move the Crown to it.
- Strokes start at par when the hole has no score; putts start empty and the first change gives 2. Putts never exceed strokes; lowering strokes lowers putts with it.
- Result line: `Bogey · +1` (relative-to-par name from core, as on the phone; Stableford adds points: `Dubbel bogey · 1 pt`).
- Bottom toolbar: `−` (corner) · green `Opslaan` · `+` (corner). − and + change the focused field: the visible alternative to the Crown.
- Long press on Slagen: menu `Opgeraapt` (`Geen score op deze hole`) and the info row `Andere spelers · Op je iPhone`. Picked up shows `–` in both fields (putts dimmed), result `Opgeraapt · 0 pt`; + or Crown up sets strokes back to par.
- Accessibility XL: the result line and clock drop, the fields stay side by side (52 pt). VoiceOver: "Slagen, 5, Bogey. Draai de Crown om aan te passen."

### Scorecard (vertical page under Hole)

- Bar `Ronde`. Summary row: total vs par (`+4`), `32 slagen · 7 holes`, Stableford chip `14 pt` (Stableford only).
- Format standing row above it for match, skins and Sixes, text from [match play](../rounds/match-play_final.md) (`Eric 1 UP` / `Matchplay tegen Piet · nog 11`), with the note `Flight scoren doe je op je iPhone.`
- Table `HOLE · PAR · SL · PT`, current hole outlined green. Tap a hole: edit its score or `Naar deze hole`.

### Round finished

- Bar `Ronde klaar`, course name caption, total vs par (52 pt), `81 slagen · 34 pt · 31 putts`, note `Afgerond op je iPhone.` Stays until the app closes, then No round.

### States

| State | Shows |
| --- | --- |
| No round | Flag icon, `Geen ronde bezig`, `Start een ronde op je iPhone. Het horloge volgt vanzelf.` No buttons. |
| Loading | Spinner, `Verbinden met je iPhone…` until the first hole data arrives. |
| No GPS / no map | Distances `–` (muted); scoring works. |
| Phone out of reach | Sub line `iPhone buiten bereik` (yellow); caption `MIDDEN · 10:47` and last distances in muted grey; note `1 score wacht · gaat mee zodra je iPhone er is`. |
| Saved, not yet sent | Pill `● Wacht op iPhone · +4` with a yellow dot instead of the tick. |
| Error | Only when the phone rejects a score (round finished or deleted): red row `Score niet bewaard` / `Hole 7 · 5 slagen`, `De ronde op je iPhone is afgerond of verwijderd.`, `OK`. Transport errors stay in the outbox. |
| Always-on | Dimmed; yellow becomes white (as the Live Activity's `isLuminanceReduced`); no pill; distances refresh once a minute. |
| Yards | Unit follows the phone setting. |

### Complications (WidgetKit)

- Rectangular: `Hole 7 · Par 4` · `+3`; second line `V 128 · M 142 (yellow) · A 156`.
- Inline: `H7 · +3 · 142 m`.
- Circular: hole (`H` / `7`, ring = holes played of the round), score (`SCORE` / `+3`), center (`M` / `142`, yellow).
- Corner: `H7 +3`.
- No round: flag; rectangular `Fairway` / `Geen ronde bezig`. Tap opens the app.

## Copy (English)

Hole {n} · Par {p} · SI {si} · total {score} · Front / Center / Back · Score hole {n} · Strokes · Putts · Save · Saved · {n} strokes · {n} putts · Picked up · No score on this hole · Other players · On your iPhone · Round · Round finished · Finished on your iPhone · No round in progress · Start a round on your iPhone. Your watch follows. · Connecting to your iPhone… · iPhone out of reach · {n} score waiting · sends when your iPhone is back · Waiting for iPhone · Score not saved · The round on your iPhone was finished or deleted. · Score the flight on your iPhone. · Go to this hole · On the tee.

## Data

No schema change. The watch sends `{ roundId, holeIndex, strokes | pickedUp, putts? }` to the phone, which saves through the existing round mutation (owner index). The phone pushes hole, par, stroke index, distances, unit, total and format standing on change. The outbox lives on the watch; the phone acknowledges each entry.

## Open runtime questions

1. Distance refresh rate over WatchConnectivity while the wrist is up (application context vs messages); battery on both devices.
2. Conflict when the same hole is edited on the phone and the watch while out of reach: last write by entry time, or the phone wins?
3. Fingerprint must include Swift under `targets/**` (Gather APP-659); ad hoc profiles regenerated with the watch device.

## Verify

watchOS simulator paired to the iOS simulator (and Eric's watch): a round running on the phone, one hole scored from the watch and shown on the phone, a hole change following the phone, a score entered with the phone unreachable and sent on reconnect, picked up, yards, always-on, XL text, each complication family. Compare each state with `play_final.html`.
