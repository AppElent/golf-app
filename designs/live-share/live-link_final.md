# A round's live link (APP-1249, part A)

Owner design, 25 Dec 2026. Built from the shipped page; the screenshots in this
folder come from the Playwright smoke (`e2e/live-link.spec.ts`) and a Simlock
iOS run.

## What it is

The phone makes a read-only link to the round it is playing or has played:
`https://fairway.appelent.nl/r/<token>`. Anyone with the link sees the
scorecard, the standings and the current hole, live, signed out. No location,
no handicap index, no putts or fairway stats, no notes.

## Phone

- **Entry points:** "Deel live" in the play screen's round menu (hidden offline
  and for practice rounds) and a "Deel live" / "Live gedeeld" row on round
  detail (not for an open waiting round or a standalone card).
- **Sheet** (`(app)/live-share`, iOS form sheet):
  - Not shared: one line on what is shown, then "Link maken".
  - Shared: a QR code, the link (selectable), "Link delen" (the share sheet,
    which also copies), "Pagina openen" (in-app browser), a "Namen tonen"
    switch, and "Stop met delen" behind a confirmation.
- Names are off by default: the page shows initials ("EJ", duplicates "EJ 2").
  The switch changes the open page within seconds.

## Web page (`/r/$token`)

- Pine header: course · loop, tee · format · date, and Live / Final / offline.
- "Nu op": the current hole with par and stroke index (hidden once finished).
- The game line for match play, skins and sixes.
- Standings: position, player, holes played, ± par, strokes or Stableford
  points. Unplayed sides are last; ties share a position.
- Scorecard per nine with par and out/in totals. Score cells use the live
  leaderboard's colours. Row labels truncate on narrow screens, and the
  standings carry the full name.
- At 1024 px and up: two columns (hole and standings left, card right).
- nl or en from the browser language; light and dark from the system.
- A revoked, guessed, deleted or practice token shows "Deze ronde wordt niet
  meer gedeeld" ("This round is no longer shared"): all four look the same.
- `robots: noindex`, `referrer: no-referrer` (the token is in the path).

## Data model

```ts
roundShares: defineTable({
  roundId: v.id("rounds"),
  userId: v.string(),        // the owner, for the access checks
  token: v.string(),         // 32 hex chars, 128 random bits
  showNames: v.boolean(),
  revokedAt: v.optional(v.number()),
})
  .index("by_token", ["token"])
  .index("by_round", ["roundId"]);
```

- **One live row per round.** `liveShares.start` returns the live share when
  there is one, otherwise it inserts a new one with a fresh token. Stopping sets
  `revokedAt`, so sharing again makes a new token and an old link stays dead.
- **The token** comes from `crypto.getRandomValues(16 bytes)`. It is the only
  secret: `liveShares.view` takes no identity, validates the token's shape, and
  returns a projection (course, tee, format, holes with par and stroke index,
  player labels and, only for formats that score with them, playing handicaps; scores with strokes and pick-ups only).
- **Owner functions** (`forRound`, `start`, `setShowNames`, `stop`) need the
  round's owner. A connected (MCP) app gets `null` or an error, and practice
  rounds are refused.
- **Deletion.** Deleting or abandoning a round deletes its shares, and account
  deletion purges them (`USER_DATA` child of `rounds`).
- **Export** carries a share's round, names setting and revoke time, but not the
  token or user id. A token in an export file would be a working link to
  someone's round.

## Rate limits

A Convex query cannot see the visitor's IP or write a counter. The Worker
therefore limits page loads of `/r/<token>` with Cloudflare Workers Rate
Limiting binding: 30 a minute per IP (an IPv6 address counts per /64), answered
with a 429 page in nl or en. There is no per-token limit: a known token can
already read the round, so such a limit would only let someone lock real viewers
out. Live updates arrive over the Convex socket, so one viewer
costs one load. All viewers of one token share one cached query result.

The limit caps page loads, not access. The page reads the round over the
Convex socket, and anyone with a token can also subscribe to `liveShares.view`
directly, so a visitor over the limit who calls Convex still gets the round.
That is accepted: holding the token is what allows a read, a guess is hopeless
at 128 bits, and Convex has no visitor address to limit on. Cloudflare's
counters are also per location, so the limit is a brake per region, not a
global quota.

## Rollback

Reverting the code alone leaves the `roundShares` rows in Convex without the
purge entry that deletes them with an account, and a later redeploy would
bring old links back for rounds that still exist. To roll back:

1. Ship a change that keeps the schema table and its `USER_DATA` purge entry
   but makes `liveShares.view` answer `null` and removes the share entry points.
2. Revoke every issued link: set `revokedAt` on every `roundShares` row without
   one (a one-off internal mutation).
3. Only then remove the code. Re-enabling sharing later starts with new tokens,
   because `start` never reuses a revoked row.



- Opening the app from the link (universal links, APP-124 follow-up).
- Linked players (part B) and claiming a card later (part C): their own issues.
