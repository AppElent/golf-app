# Live scoring for competitions — round 1 (APP-1731)

Status: proposed, waiting for Eric's approval of the design and the data model.

Prototype: [`live-scoring_round1.html`](live-scoring_round1.html). Open it in a browser. The three screens share one state, so a hole saved by the scorer moves the leaderboard.

## Who does what, where

| Who | Where | Account |
| --- | --- | --- |
| Organiser: create, share, close sign-up, correct, finish, delete | Fairway app (phone) | yes |
| Scorer: add a flight, enter strokes per hole | Web, `/live/<code>/score` | no |
| Anyone: follow the leaderboard | Web, `/live/<code>` | no |

`/live` without a code shows the code field. The organiser keeps to the phone and the public pages to the web, so this fits [ADR 0001](../../docs/adr/0001-the-phone-plays-rounds-and-the-web-authors-courses.md). The build amends its "Share targets: none".

## Decisions to approve

1. One 6-character code and one QR open the leaderboard, which holds the button to enter scores.
2. Flights register themselves: up to 4 players with name, optional handicap index and tee. The organiser can close sign-up and remove a flight.
3. Each flight has a secret key, kept on the scorer's device. Only the key or the organiser can change that card. The organiser can send the key again as a link, with the key in the URL fragment so it never reaches a server log.
4. The leaderboard ranks by score against handicap (Stableford points minus 2 per hole played; strokeplay net or gross to par). Final ties use countback over the last 9, 6, 3 and 1 holes.
5. Formats: Stableford and strokeplay, net or gross. Match, skins, sixes and scramble stay in normal rounds.
6. Strokes or "picked up" only. No putts or fairways. Competition scores do not count for Fairway stats or the handicap.
7. The public pages follow the browser language (Dutch or English).

## Data model

### `competitions` (new)

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `ownerId` | `v.string()` | yes | Organiser's auth subject |
| `name` | `v.string()` | yes | At most 60 characters |
| `date` | `v.string()` | yes | Day of play, `YYYY-MM-DD` |
| `code` | `v.string()` | yes | Unique, 6 characters, no 0, 1, I or O |
| `courseName` | `v.string()` | yes | Course name, with the loop when there is one |
| `holes` | `v.array({ ref, par, strokeIndex })` | yes | Copied at creation, so a later course edit cannot change a result |
| `tees` | `v.array({ name, courseRating, slopeRating })` | yes | Copied at creation; index 0 is the default |
| `format` | `"stableford" \| "stroke"` | yes | |
| `scoring` | `"net" \| "gross"` | yes | |
| `signupOpen` | `v.boolean()` | yes | New flights can register |
| `finishedAt` | `v.number()` | no | Set: scores are final. Reopening clears it |

Indexes: `by_owner` (the organiser's list, export, deletion), `by_code` (public pages).

### `competitionFlights` (new)

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `competitionId` | `v.id("competitions")` | yes | |
| `number` | `v.number()` | yes | Shown on the leaderboard; at most 36 flights |
| `key` | `v.string()` | yes | 128-bit secret that allows writing this card; never in a public response |
| `startHoleIndex` | `v.number()` | yes | Also covers a shotgun start |
| `players` | `v.array({ name, handicapIndex?, playingHandicap?, tee, results })` | yes | 1 to 4. `tee` is an index into `tees`. `results` holds strokes, `"nr"` or `null` per hole |

Index: `by_competition`.

```mermaid
erDiagram
  competitions ||--o{ competitionFlights : holds
```

Results sit inside the flight: one scorer writes it, it stays small, and the leaderboard reads at most 37 documents instead of one per player per hole. Standings are derived, never stored.

Existing data: untouched, no backfill. In `convex/userData.ts`, `competitions` is `owned` by `ownerId` and `competitionFlights` its `child`, so account deletion and the Clerk webhook remove both. The export includes both, without `key`.

## Access rules

- Public query by code: name, date, course, format, players and results. Never `ownerId` or `key`.
- Register a flight: valid code, sign-up open, not finished, fewer than 36 flights.
- Save a hole: the flight's key or the organiser, and not finished. A save sets the whole hole, so a retry changes nothing.
- Connected apps (MCP) get no write access.
- A wrong code and a deleted competition give the same answer.

## Known limits

- Unsent holes live in the open tab. Convex retries them when the signal returns and warns before the tab closes, but a phone can still discard a background tab. Storing them on the device departs from the display-only offline rule of APP-146, so it needs its own decision.
- Anyone with the code can register a flight, and guesses are not rate-limited: 32^6 codes protect names and scores only, and writing needs the 128-bit key.

## After version 1

- Link the organiser's own Fairway round to their flight, so GPS scoring feeds the leaderboard.
- Open the links in the app (APP-124).
- Decide whether APP-1249 part A (a live link for one round) is still needed.

## References

- [Instagram group QR](https://mobbin.com/screens/74ce5be1-546e-4fef-8bad-3955118f963c) and [Muse invite](https://mobbin.com/screens/65fa40d8-8dc9-4728-aa18-a916fb82172c): the QR and code lead, with sharing directly below.
- Arcade Club `convex/lib/codes.ts` and `apps/mobile/src/ui/qr-code.tsx`: the code alphabet and the QR drawing (`react-native-svg`, already in Fairway, so no new native module).
