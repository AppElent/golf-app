# Fix a finished round's scores (final)

Design for [APP-2065](https://linear.app/appelent/issue/APP-2065), part 3 of [APP-1243](https://linear.app/appelent/issue/APP-1243). The issue leaves the design and data model to the owner. Screenshots are on the PR.

## Decisions

- **Entry.** Round detail of a finished round gets a ghost button "Scores wijzigen" under the scorecard. It switches the scorecard to edit mode: every cell becomes a button ("Hole 7 bewerken, Piet, 5") and the card's footer reads "Tik op een hole om de scores te wijzigen.". The button then reads "Klaar". Until then the scorecard stays read-only, one VoiceOver row per nine, as approved in [round-detail_final.md](round-detail_final.md), and a tap while scrolling opens nothing.
- **Sheet.** A tapped hole opens the score sheet of play (`/score?hole=N&roundId=…`), with every player of that hole, the hole result and the game standing. Save sends only the changed sides through `rounds.amend` in one write and closes the sheet. It never moves the round on, finishes it, or asks to play out a match. The owner's untouched starting par on a hole they never played is not sent.
- **Changed on.** Under the meta line: "Gewijzigd op 16 december 2026" (footnote), from `rounds.amendedAt`, only on a finished round.
- **Recompute.** Points, games and match status are computed from the stored scores when read, so they follow at once. The owner's differential is stamped again on every score amend of a finished round; the would-be index reads those differentials.
- **Outbox.** APP-1244 (offline outbox) is approved but not built; its own criteria include "an amend is refused until that round's outbox has drained", so that check lands there.

## Data model

`rounds.amendedAt: v.optional(v.number())`: when the owner last changed a finished round's scores. Set by `rounds.amend` when a finished round's scores change (app or connected app), not for notes alone or for a round in play. Existing rows stay without it; no backfill. The export carries it (whole round documents); account deletion already deletes rounds. Way back: revert the app and mutation changes but keep `amendedAt` optional in the schema, because Convex refuses a schema that drops a field rows still hold. To drop the field as well, first clear it from every round with a one-off patch.

## Access

`rounds.amend` stays owner-only (`round.userId`) with `operationId` receipts. A score may name `playerIndex`; without it it is the owner's, as connected apps send. Connected apps (OAuth tokens) are refused another player's card, so their write access does not grow.

## Copy

| Key | nl | en |
| --- | --- | --- |
| `rounds.editScores` | Scores wijzigen | Fix scores |
| `rounds.editHint` | Tik op een hole om de scores te wijzigen. | Tap a hole to fix its scores. |
| `rounds.amendedOn` | Gewijzigd op {date} | Changed on {date} |
