# Finish early, discard a round, the open round (final)

Design for [APP-2061](https://linear.app/appelent/issue/APP-2061). The issue leaves the design to the owner. The screens are in [finish-early_final.html](finish-early_final.html), rendered light and dark on a small screen in [finish-early_final/study.png](finish-early_final/study.png). De Oosterhoutse is sample data.

## Decisions

- **Open round badge.** Home and Rounds share one `OpenRoundCard` (the old Home resume card, extended): a pill "Bezig · 2/18 · +1" in reversed colours (onAccent fill, accentFill text) above the course and "Op hole N". A tap opens Play. On Rounds it sits above the list, and above the empty state too. It stacks at `STACK_FONT_SCALE`, as the old card did.
- **Finish early.** N is the number of holes where every side has a result, in any order. When N is lower than the hole count, the scorecard button reads "Afronden met N holes" and the system alert asks "Afronden met N van 18 holes?". The message depends on the round: the WHS fill on 18 holes, the not-counting line under 9 holes, and the scramble line for team rounds.
- **Discard.** "Ronde verwijderen" replaces "Ronde stoppen" on the scorecard and on "Er loopt al een ronde". The alert names the count ("Verwijdert 2 gescoorde holes.") or "Er is nog niets gescoord, dus je verliest niets.", and offers only Hervatten (the cancel button) and Ronde verwijderen (destructive). Home's "Start a new round" keeps its three choices, because Hervatten there navigates.
- **Play pill.** On a hole the owner has scored, the pill reads "Hole N wijzigen · 5", or "· opgeraapt" for a pick-up. VoiceOver reads "Hole N wijzigen, 5 opgeslagen".
- **Notes.** Round detail has a multiline field "Notities", up to 500 characters with a counter. It saves on blur through `rounds.amend`, and a failed save shows a toast and keeps the text.
- **Not counting.** A finished round under 9 holes shows "Telt niet mee voor je handicap: er zijn minder dan 9 holes gespeeld." under the scorecard. A round finished with fewer holes than its course labels its differential with the existing "9-hole differential" label.

## Copy

All copy is in `apps/mobile/src/i18n/messages/{score,start,play,history}.ts` (en and nl).
