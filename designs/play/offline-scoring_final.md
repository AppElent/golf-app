# Offline scoring with one outbox (approved)

Design and data model for [APP-1244](https://linear.app/appelent/issue/APP-1244). On 2026-12-23 Eric answered "Ja, bouwen", with the comment "zo best effort mogelijk. Geen ingewikkelde database structuren lokaal". The screens are in [offline-scoring_final.html](offline-scoring_final.html), rendered in [offline-scoring_final/light.png](offline-scoring_final/light.png) and [offline-scoring_final/dark.png](offline-scoring_final/dark.png).

## Scope

- **In:**
  - The phone loses signal during a round that is already open (a warm app). The user can score, mark shots, move holes and finish.
  - The Watch keeps working through the phone.
  - The queue survives an app kill and is sent on the next launch with signal.
- **Out:**
  - Starting a round offline.
  - Offline maps.
  - Web.
  - **Scoring after a cold start without signal.** In that case the session gate's fallback stays display-only (APP-146), because the app's screens are not mounted there. It still shows the queue count, and the queue is sent once Convex connects. This keeps v1 small; it becomes a follow-up issue if Eric wants it.

## Phone: one outbox, no local database

- **Storage.** The outbox is one key in the existing `expo-sqlite/kv-store`: `fairway.outbox.v1:<account>`. Its value is a JSON array of entries, at most 300. There are no tables and no migrations, and nothing is added to the query cache, so the "disposable cache" rule still holds for the cache itself.
- **Entry fields.** Each entry is `{ id, at, roundId, kind, args }`:
  - `id` is a UUID, which becomes the `operationId`.
  - `kind` is one of `saveHole`, `setCurrentHole`, `mark` or `finish`.
  - `args` holds the mutation's own arguments, plus for `saveHole` the `revision` each score was read at.
- **What reads the outbox.** The screens keep reading `rounds.active`. One pure function, `withOutbox(active, entries)`, lays the round's pending entries over that answer: scores, current hole, marked shots and finished. The score sheet, scorecard, pill, game rows and Watch context all read through it, so the screens do not change. Pending shots are drawn the same way, from `shots.forRound` plus the outbox.
- **When writes queue.** A write queues only while the socket is down at the moment of the tap (`useConvexConnectionState`). Online, every write stays live, as it is today.
  - Live writes also carry an `operationId` now.
  - If a live save is still unanswered after 4 s and the socket has gone down meanwhile, the sheet hands it to the outbox under the same `operationId` and closes. The Convex client's in-memory retry and the outbox replay are then one write, because the receipt turns the second into a no-op.
- **Replay.**
  - Order: oldest first, one entry at a time, whenever the socket connects and on launch.
  - Success removes the entry.
  - A conflict removes the entry and shows a toast naming the hole.
  - A refusal that will never pass (a round deleted or finished elsewhere, a validation error) removes the entry, shows a toast and reports it, as the Watch runner does since APP-1200.
  - A network or server error stops the replay, which tries again on the next connect.
- **Watch.** The Watch keeps its own on-disk queue to the phone (`Core/Outbox.swift`), unchanged. When the phone is offline, `watch-entry-runner` no longer answers "retry". It puts the entry in the phone's outbox and answers "saved", so the Watch shows the score straight away and both screens agree. That makes the phone's outbox the single queue to the server.
- **Sign-out and account deletion.** Both read the outbox. With entries waiting, they show alert 8 first, and the destructive button wipes the outbox. Confirmed sign-out already deletes the last-known copy. The outbox has its own key, so the cache's prune leaves it alone.

## Server: data model

1. **`holeScores.revision: v.optional(v.number())`.**
   - Every `writeScore` sets `revision = (existing.revision ?? 0) + 1`. A missing value counts as 0, so existing rows need no backfill and no migration.
   - `rounds.active`, `rounds.detail` and the scorecard reads already return the whole row, so the phone reads the revision without an API change.
2. **Compare-and-set on replay.**
   - `saveHole` score items get an optional `revision`. When it is sent and differs from the stored row's revision, that player's write is skipped. `saveHole` then returns `{ conflicts: [{ holeIndex, playerIndex }] }` (`null` before).
   - Without `revision`, last write wins as today, for the web, older apps and connected apps.
   - Live saves from the phone don't send `revision`, so online behaviour stays the same.
3. **Receipts: reuse `mcpReceipts`.** There is no new table.
   - `saveHole`, `setCurrentHole`, `shots.mark` and `finish` take an optional `operationId`. With one, they run through the existing `withRoundReceipt`, so a second replay with the same id and input is a no-op.
   - `mcpReceipts` is already a `receipt` table in `convex/userData.ts`: it is purged on account deletion and never exported. Nothing changes there.
   - The phone prefixes its ids with `phone:` so they never collide with MCP keys.
   - `shots.mark` keeps its return value: a replay returns the first shot's id from the receipt.
4. **Replays against a finished round.** A queued `saveHole`, `setCurrentHole` or `mark` for a round that is no longer active returns `{ refused: "finished" }` instead of throwing, the same pattern `setScore({ queued })` already uses. A queued `finish` for a round that is already finished is a no-op.
5. **Amend waits on the phone.** The phone disables amend while the outbox holds that round. The server needs no rule of its own: an amend made elsewhere (web or MCP) raises the revision, so a later replay of that hole becomes a conflict and the amend stands.

How to undo it: every field is optional and every new argument is optional, so reverting the PR leaves no unreadable data. An old app keeps working, because it just never sends a revision or an `operationId`.

## Copy (nl / en)

| Key | nl | en |
| --- | --- | --- |
| queued | Offline · {n} holes wachten op sync | Offline · {n} holes waiting to sync |
| synced | Gesynchroniseerd | Synced |
| sheetHint | Wordt verstuurd zodra je bereik hebt. | Sends when you have signal. |
| conflict (1) | Hole {n} is elders aangepast | Hole {n} was changed elsewhere |
| conflict body | Die score is bewaard, de jouwe niet. | That score was kept, yours was not. |
| waitingBadge | Wacht op sync | Waiting to sync |
| amendWaiting | Wacht op sync · aanpassen kan daarna | Waiting to sync · edit after that |
| signOutTitle | {n} holes nog niet verstuurd | {n} holes not sent yet |
| signOutBody | Ze staan alleen op deze telefoon. Als je uitlogt, ben je ze kwijt. | They are only on this phone. Signing out loses them. |
| discard | {n} niet-verstuurde holes weggooien | Discard {n} unsynced holes |

## Proof in the build

- **convex-test:**
  - a stale `revision` is skipped and returned as a conflict;
  - a second replay with the same `operationId` writes nothing;
  - a missing revision counts as 0;
  - a replay against a finished round returns `refused`.
- **Jest:**
  - the outbox survives a reload of the store;
  - `withOutbox` overlays correctly;
  - replay order and the drop and stop rules;
  - the sign-out alert with and without queued holes;
  - the Watch entry goes into the outbox while offline.
- **agent-device on the iOS simulator in airplane mode:** score 3 holes, finish, switch the network back on, watch the notice go to "Gesynchroniseerd" and check that the server holds the scores. Light, dark, SE.

## As built (APP-1244)

Approved by Eric on 24 Dec 2026 ("Goedkeuren"). Where the build differs from the plan above:

- **Amend needs no guard.** The phone queues its own finish behind the writes waiting for that round, so a round with entries is never finished on the server by this phone. A round finished elsewhere refuses those entries (toast "Not saved: …"), and round detail then shows the server's scores. `amendWaiting` was dropped from the catalog.
- **Account deletion clears the outbox without asking.** The scores belong to the data being deleted. Only sign-out shows alert 8.
- **Round notes** are written on Round complete, which an offline finish skips (it goes to Home), so screen 7 needs no disabled state.
- **The Watch's saves carry no revision.** They replay last-write-wins, as they did live.
