# Fairway Watch: tee club on score entry (APP-2346)

Final design. No HTML study: the change adds one row to the existing score
entry ([play_final.md](play_final.md), Score entry A2) and keeps its flow.

## Decision

The Watch shows the phone's starting club and lets the golfer change it. No
picker step on the way to Save.

- **Par 4 and 5 only**, in a round with an owner card (no scramble). A row
  under the result line: `Tee club  Driver ›` (Dutch: `Afslag`). The score
  fields shrink from 76 to 64 pt to make room on 40 mm.
- **Untouched:** Save as today. On a hole without a result the club shown is
  saved with the score, as the phone's sheet saves it: the starting club
  (tee shot mark, else the usual club, else the bag's longest) with
  `teeClubDefault` when the golfer did not choose it (APP-2344).
- **Changed:** tapping the row opens the bag in its order (the phone's menu
  list), current club checked; picking saves it as chosen, with its bag id.
- **Correcting a scored hole** sends a club only when picked, so a club stored
  on the phone stays.

Rejected: a picker before Save (one more step on every par 4/5); no club
(Stats would lose Watch-only rounds).

## Protocol

Phone → Watch (`watch-round-context.ts`, still `v: 1`, older Watch apps
ignore the new keys): `round.clubs [{name, id?}]` and per par 4/5 hole
`teeClub {name, id?, chosen?}`: the stored club with a result, else the
starting club once every input has loaded.

Watch → phone (`Outbox.swift`, `watch-entry.ts`): a score message may carry
`teeClub`, `teeClubId`, `teeClubDefault` and `teeClubStart` (the untouched
starting club). The phone drops a club on a par 3/6 or in a scramble (never
the score), and drops a starting club when the live row has a result by then,
as the server does with the sheet's starting par (APP-925). A picked club
follows the score's own replay rule: last write wins today, the row revision
once [APP-2160](https://linear.app/appelent/issue/APP-2160) lands.

## Screens

Rendered from the SwiftUI views with `ImageRenderer` on the watchOS 27
simulator (40 mm); title bar and bottom toolbar are drawn by the render
harness, since the simulator here has no screenshot display.

| Par 4, untouched | Club changed | Picker | Par 3 |
| --- | --- | --- | --- |
| ![](screens/tee-club/nl-entry.png) | ![](screens/tee-club/en-entry-3w.png) | ![](screens/tee-club/nl-picker.png) | ![](screens/tee-club/en-entry-par3.png) |
