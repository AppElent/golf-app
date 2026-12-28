---
type: contract
description: Read when changing sign-in, the web app shell, or who may read or write a user's data in Convex.
version: 1.8.0
status: current
---

# App shell and access

A golfer sees only their own rounds and private courses, on web and phone, after
signing in with Clerk.

## Behavior

- **Shell:** `src/routes/__root.tsx` wraps the web app in `ClerkProvider` →
  `ConvexProvider` → `AuthGate` (`src/integrations/clerk/auth-gate.tsx`). Signed
  out, the gate shows Clerk's sign-in and renders nothing behind it; signed in, it
  mounts the app once Convex has the token. There is no test-login button.
- **Sign-out:** the Account section of `/profile`, the Account page
  (`src/integrations/clerk/account-section.tsx`), calls Clerk's `signOut()`.
  Clerk returns the tab to `afterSignOutUrl` (`/`, the public "Open the
  Fairway app" page), and `AuthGate` shows the sign-in card on every protected
  path.
- **Account deletion:** the same Account section (and Profile → Delete
  account on the phone) first asks what to delete, because Gather, Foundry,
  Fairway and Arcade Club share one AppElent (Clerk) login (APP-392):
  - **Fairway data only** (listed first): `account.deleteMyData` with the
    caller's `expectedSubject`, repeated until it returns `done`, then (phone)
    the last-known copy, then sign-out on this device (web: to the gated
    `/profile`, since the public `/` has no sign-in card). The Clerk user and any
    Apple grant are untouched, no tombstone is kept, and a one-time notice
    (phone: an alert) confirms that the login still works in the other apps.
    Signing in again starts an empty profile.
  - **Whole AppElent account**: the same purge, then the Clerk user
    (`user.delete()`, behind Clerk's reverification prompt on the web when the
    instance asks for one). If Clerk refuses, the data is gone and a retry
    deletes the Clerk user.
  - If the purge fails partway, the golfer stays signed in and a retry
    deletes what is left.
- **Clerk webhook:** `POST /clerk/webhook` (`convex/http.ts`) verifies the
  Svix signature against `CLERK_WEBHOOK_SECRET` and, on `user.deleted`, runs
  the same purge (`purgeUserData` in `convex/userData.ts`) for `data.id`
  through `account.purgeDeletedUser`, which reschedules itself until done. So
  a login deleted in another app or the Clerk dashboard takes its Fairway data
  with it. Unsigned or badly signed deliveries get 401 and do nothing; other
  events get 200 and do nothing.
- **Account portal:** `convex/accountPortal.ts` serves account.appelent.nl
  (developer-home `toolkit/standards/account-portal.md`, contract 1): `summary`
  (counts per kind, capped at 1,000 reads, `null` when Fairway holds nothing),
  `deletionBlocker` (always `null`: nothing blocks deleting Fairway data) and
  `exportPage` (the in-app export's rows, page by page, behind an opaque
  cursor). They read the caller from the Clerk token only, answer a caller
  without data or session with `null` or an empty export, and write nothing.
  `deleteAppData` deletes one batch per call with `purgeUserData`, the same
  purge as `account.deleteMyData` and the Clerk webhook; it refuses connected
  apps and a changed subject (`accountChanged`), has no blocker, and keeps the
  login.
- **Public pages:** the paths in `PUBLIC_PATHS` (`src/components/public-paths.ts`),
  `/` ("Open the Fairway app"), and every page under `PUBLIC_SECTIONS`, `/live`
  (live scoring, APP-1731) and `/r` (a round's live link, APP-1249), render without `AuthGate` and without the tab bar,
  so anyone can open them. `/` reads no user data; `/live` reads only the
  competition shared below, and `/r/<token>` only the round shared below.
- **Shared competitions (APP-1731):** a competition belongs to its organiser
  (`competitions.ownerId`); its flights are its children
  (`competitionFlights`). Anyone with the 6-character code reads the
  competition and its flights through `competitions.live`: names, handicap
  indexes, tees and hole results, never `ownerId` or a flight's `key`. A wrong
  code and a deleted competition answer the same. While sign-up is open, anyone
  with the code registers a flight (`register`) and receives its 128-bit key;
  the key, or the organiser, is the only way to write that card (`saveHole`,
  `correctHole`), until the organiser finishes the competition. The key reaches
  another device only in a link's fragment (`#key=`), never a path, query or
  server log, and the browser keeps it in localStorage. Every organiser
  function goes through `getUserId` or `getOptionalUserId` and answers
  `notFound` for someone else's competition; connected apps may read the
  organiser's list but write nothing, and cannot read a flight key
  (`flightKey` is a mutation). `mineByCode` gives the organiser their own
  competition's id for a code and anyone else `null`, so a tapped board link
  opens the manage screen only for the organiser (APP-124). Account deletion
  purges the competitions and their flights; the export carries them without
  flight keys.
  Competition boards (APP-2140) have a separate Worker budget of 180 page
  loads per minute per address (IPv6 /64) at each Cloudflare location,
  including typed codes. The larger
  budget accommodates shared Wi-Fi. Scorer cards stay reachable. This
  limits page loads only. A scorer returning to the board through client-side
  navigation spends no page budget. Direct Convex reads and reactive updates do not
  pass through the Worker. A Convex query cannot write counters. Inside the
  registration mutation, 12 current flights created in the last ten seconds
  pause further registrations for that competition. Removing a flight frees
  its slot. Existing scores and corrections remain writable.
- **A round's live link (APP-1249):** the round's owner starts, changes and
  stops it in the app (`liveShares.start`, `setShowNames`, `stop`, through
  `getUserId`, so connected apps cannot; `forRound` answers them `null`).
  `roundShares` holds the token (128 random bits, 32 hex characters), the
  round, the owner, `showNames` and `revokedAt`; one live row per round,
  and sharing again after stopping makes a new token. Anyone with the token
  reads the round, signed out, through `liveShares.view`: course, tee, holes,
  initials (names when the owner turns them on), playing handicaps (only for
  formats that score with them) and
  strokes or pick-ups per hole; never the owner's id, a handicap index,
  putts, fairways, greens, notes, shots or a location. A stopped link, a
  deleted round, a practice round and a token that names nothing all answer
  `null`, which the page shows as "this round is no longer shared". The token
  sits in the path (`/r/<token>`), so the page sends no referrer and asks not
  to be indexed. Page loads are rate-limited at the Worker edge, per visitor
  address (30 a minute; an IPv6 address counts per /64), with a 429 page
  (`src/lib/live-share/rate-limit.ts`, Workers Rate Limiting bindings in
  `wrangler.jsonc`): a Convex query can neither see the address nor write a
  counter, so the token's 128 bits are what keep a round private, and Convex
  serves every viewer of one token from one cached result. Deleting the
  round, or the account (purge and Clerk webhook), deletes its links; the
  export says whether and how a round was shared, without the token.
- **Privacy and support:** the shared policy and support page live on
  appelent.nl (APP-630). `/privacy` and `/support` answer a 301 there from the
  Worker (`src/server.ts`, `src/lib/legal-redirect.ts`), in the visitor's
  language; the phone's Profile opens `legalPageUrl` directly.
- **Retired paths:** `/play`, `/card`, `/rounds/new` and `/progress` answer a
  301 to `/` from the Worker (`src/server.ts`), before the app renders.
  `isPublicPath` matches them exactly (case-sensitive, trailing slashes ignored).
- **Retired score queues:** on every page load the web client removes the
  score queues the retired round screens left in localStorage
  (`fairway.scoreQueue` and `fairway.scoreQueue:<userId>`, APP-235/APP-386),
  for every account on that browser (`src/lib/storage/retired-score-queue.ts`).
  Nothing reads them any more, so their unsent scores could never be sent.
- **Theme:** dark mode follows the OS through a `prefers-color-scheme` media query
  in `src/styles.css`.
- **Clerk ↔ Convex:** the web client uses `ConvexProviderWithClerk`
  (`src/integrations/convex/provider.tsx`). `convex/auth.config.ts` trusts the
  issuer in `CLERK_JWT_ISSUER_DOMAIN`, a Convex deployment variable. Which Clerk
  instance each environment uses is in the [deploy runbook](../runbooks/deploy.md#auth).
- **Ownership:** every per-user Convex function checks that the caller owns
  each document it reads or writes. Mutations call `getUserId`
  (`convex/lib.ts`) and throw without a session. Read queries a live screen
  subscribes to call `getOptionalUserId` and answer empty (`[]`, `null`, or
  default settings) without a session, and `null` for a round that is gone or
  someone else's (`findOwnRound`), because Convex re-runs subscriptions
  without an identity when the Clerk token lapses and a play screen can
  outlive a discarded round (APP-249).
- **Connected apps (MCP):** `/mcp` on the Worker lets an MCP client act for
  the golfer with a Clerk OAuth token ([MCP runbook](../runbooks/mcp.md)).
  Convex trusts those tokens per endpoint URL (`auth.config.ts`) and
  `getIdentity` (`convex/lib.ts`, the only reader of `ctx.auth`) enforces
  their scopes: no Fairway scope, no access; reads with either scope. Its
  only writes are logging a past round (`rounds.logPast`) and correcting a
  round's scores or notes (`rounds.amend`), each with `fairway:write` and at
  most once per idempotency key (`mcpReceipts`); every other mutation,
  account deletion included, refuses it. A connected app corrects only the
  golfer's own card; the app's own session may also fix the other players'
  scores on a round the golfer owns (APP-2065), which stamps `amendedAt` on a
  finished round.
  Course hole notes are private to the authenticated golfer across tees and rounds.
  The course must be visible to them. Export and account deletion include these notes.
  Round notes and receipts are the golfer's: account deletion and the Clerk
  webhook purge both, the export carries the notes and `amendedAt` but not
  the receipts.
- **Admin-only functions:** seeds and the course catalog sync are internal
  functions, callable only with an admin key. Catalog courses are read-only to
  users ([course catalog](../runbooks/course-catalog.md#users)).

## States

- Signed out: Clerk's sign-in, nothing else, except on the public pages.
- Signed in, token not yet accepted by Convex: nothing behind the gate renders.

## Out of scope

- Shared or group data, except a competition's public half and a round's
  live link above: every row belongs to one user.

## Acceptance

- `convex/functions.test.ts` covers the ownership and internal-only rules. Extend
  it whenever you add a public function.
- The [2 Dec 2026 standards check](../records/2026-12-11-standards-2-dec-sync.md)
  records the evidence for the recent sign-in check before account deletion and
  the Clerk free-plan sign-in rules.

## Joining a round (APP-2037)

The starter opens Spelers uitnodigen during a real active round. A separate
128-bit invitation admits a signed-in Fairway session to the course name,
roster and availability. Connected apps and spectator tokens cannot use it.
A new player joins immediately up to four and within format limits. Fixed
teams keep their roster. The starter must approve an existing guest's
five-minute reservation. Confirm the player in person because the name is
self-reported. A claim never changes the player's index or prior scores.

Members follow the live display projection with names. Only the starter can
write scores. Stopping cancels requests and prevents new joins. Accepted
players can reopen the link until the round ends. Removing an account
releases its seats. Round deletion removes the invitations and seats.
