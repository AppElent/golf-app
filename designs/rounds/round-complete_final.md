# Round complete and the qualifying card (final)

Design for [APP-1250](https://linear.app/appelent/issue/APP-1250). The issue leaves the design and data model to the owner. Screenshots are on the PR.

## Step 0: golf.nl's rules

Sources: NGF "Wegwijs in Handicapping" (October 2024) and a club's guide to digital qualifying cards ([De Golfhorst](https://www.golfbaandegolfhorst.nl/vereniging/digitale-papieren-qualifyingkaarten/)). The [golf.nl WHS FAQ](https://www.golf.nl/whs/faq) gives no timing.

- A qualifying round is registered **before** teeing off, in the GOLF.NL app or by telling the marker before hole 1. Registering afterwards does not count.
- After the round the player enters the strokes hole by hole and the marker approves the card digitally, preferably before midnight so the score is in that day's PCC.
- Nothing mentions pasting or importing scores.

So: no reminder to register afterwards (not allowed), no "Kopieer scores" (nothing to paste into), and the setup footer says to register before teeing off. What the app tracks after the round is whether the strokes were **entered** in GOLF.NL. No golf.nl integration is claimed.

## Decisions

- **When.** After a real round finishes (`useFinishRound`, not a simulated one), the app opens Round complete as a full-screen modal over that round's detail (`/round-complete/[roundId]`, no swipe-down). Klaar closes it and leaves the user on round detail.
- **Content.** Title, course · tee · format, then the score and to-par as hero. A facts list follows: points (Stableford), net with net to par (in a scramble over the holes both teams played, as round detail shows it), the differential with "Telt mee voor je indicatieve handicap" or "Telt niet mee: je betere rondes tellen" (said only once there is an index, from three differentials; the window is the newest 20 rounds, as on Stats), the would-be index "1,7 → 0,1", and the best hole. Then up to three personal bests, the game result, the leak line card and the qualifying card. Delen and Notitie toevoegen sit under that; Klaar sits in a fixed bottom bar.
- **Personal bests** (core `personalBests`, at most 3, in this order): best 9 or best 18 ever (needs an earlier round of that length; "Was 76"), else best on this tee; first eagle ever; fewest putts (complete rounds with putts on every hole); first birdie on a hole played before. Gross only, own-ball formats only, finished rounds that started earlier.
- **Motion.** The hero springs in once (scale 0.85 → 1); none with Reduce Motion. The finish already fires the success haptic.
- **Share.** The share text and image carry the first personal best as "🏆 Beste 18 holes ooit: 73".
- **Qualifying in setup.** A "Qualifying ronde" switch, shown only for 9 or 18 holes on a rated tee with an own-ball format. On asks for the marker's name (trimmed, at most 60 characters) and Afslaan stays off without it. The footer says to register before teeing off.
- **Qualifying card.** On Round complete and on round detail: course, date, loop, tee, marker and playing handicap, then one large row per hole in card order ("Hole 1" … strokes, picked up as "–", a hole without a score as "Niet gespeeld"). A loop played twice shows its holes twice, the second time as "Hole 3 · 2e keer". The footer explains entering in GOLF.NL. A switch "Ingevoerd in GOLF.NL" stores the entered state on the server, so it shows on every device. Round detail's meta line ends with "Qualifying · nog invoeren" or "Qualifying · ingevoerd".

## Data model

`rounds.qualifying: v.optional(v.object({ marker: v.string(), enteredAt: v.optional(v.number()) }))`. `rounds.start` sets it when asked and refuses a round that cannot qualify or has no marker. `rounds.setQualifyingEntered` (owner only) sets or clears `enteredAt`. Existing rows stay without it; no backfill. The export carries whole round documents; account deletion already deletes rounds.

APP-2114 adds a rounds index on existing fields `by_user_started` (`userId`, `startedAt`). The owner-only `personalBestPage` reads up to 50 rounds per page in descending start order through the target round's start time. Creation order alone would misplace imported rounds. The handicap comparison can appear after 20 earlier eligible rounds. Lifetime records wait for the last page. No row changes, backfill, or export and deletion changes are needed. Keep the index and query available when rolling back the mobile code. Older clients retain the capped `personalBests` query.

After four seconds a pending note can continue saving while the golfer leaves. A late failure keeps the draft on round detail until a successful retry, a newer acknowledged edit, explicit dismissal, or the end of the signed-in app session. Only offer recovery against the saved note the draft was based on.

Way back: keep `rounds.personalBests`, `rounds.setQualifyingEntered` and `start`'s optional `qualifying` argument while installed apps may still call them; revert the app and function changes but keep `qualifying` optional in the schema, because Convex refuses a schema that drops a field rows still hold. To drop it, first clear it from every round with a one-off patch.

## Access

`rounds.personalBests` returns nothing unless the round is the caller's own. `setQualifyingEntered` uses `requireOwnRound`.
