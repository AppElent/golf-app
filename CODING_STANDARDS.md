---
version: 4.2.0
description: Coding rules and task-specific implementation references.
---

# Coding standards

<!-- appelent-standards:start -->
## Shared guidance

Read only what the task needs; never preload every standard.

1. **Every code change:** [general coding](docs/standards/general-coding.md), plus [mobile coding](docs/standards/mobile-coding.md) for native code.
2. **When the task matches a row:** the linked standard.

| Task | Read |
| --- | --- |
| Adding, moving, or naming native files | [Mobile structure](docs/standards/mobile-structure.md) |
| Deciding which platforms a feature ships on, adding or moving a web or mobile route, or shareable links | [Platform parity](docs/standards/platform-parity.md) |
| Making a shared, join, or invite link open the app; associated domains for password-manager autofill | [App links](docs/standards/app-links.md) |
| Repository, package manager, formatter, types, tests, CI, or toolkit sync | [Baseline](docs/standards/baseline.md) |
| Top-level folders, workspace packages, or shared code between web, Convex, and mobile | [Repository layout](docs/standards/repo-layout.md) |
| Dependabot or automated dependency PRs | [Dependency updates](docs/standards/dependency-updates.md) |
| Web app stack, UI states, or browser capabilities | [Web baseline](docs/standards/web-baseline.md) |
| Expo setup or native configuration | [Mobile baseline](docs/standards/mobile-baseline.md) |
| Native builds, getting one onto a phone, TestFlight, OTA updates, or releases | [Mobile distribution](docs/standards/mobile-distribution.md) |
| Running, driving or screenshotting the mobile app on an iOS simulator | [Mobile run](docs/standards/mobile-run.md) |
| Reporting work as done, verified, or accepted | [Verification](docs/standards/verification.md), then the project's check commands |
| Reviewing a change or pull request, or briefing a reviewer | [Review](docs/standards/review.md) |
| Environment variables, secrets, `env.manifest.ts`, or `env:*` scripts | [Environments](docs/standards/environments.md) |
| Claude Code settings, hooks, allow or deny rules, or a command the deny list blocked | [Agent permissions](docs/standards/agent-permissions.md) |
| Creating, preparing, or cleaning a worktree | [Workspaces](docs/standards/workspaces.md) |
| Authentication | [Auth](docs/standards/auth.md) |
| Convex functions, schema, migrations, seeds, tests, or account deletion and export | [Convex backend](docs/standards/convex.md) |
| In-app test data, its Settings section, or `TEST_DATA_EMAILS` | [Test data](docs/standards/test-data.md) |
| The central account portal: `convex/accountPortal.ts` or the portal that calls it | [Account portal](docs/standards/account-portal.md) |
| Convex query reads, subscription retention, or local read caches | [Convex query caching](docs/standards/convex-query-caching.md) |
| Writes made without signal, a write queue, or a durable outbox | [Offline writes](docs/standards/convex-query-caching/offline-writes.md) |
| Localization | [i18n](docs/standards/i18n.md) |
| Error reporting and source maps | [Sentry monitoring](docs/standards/sentry-monitoring.md) |
| In-app problem reports | [Issue reporting](docs/standards/issue-reporting.md) |
| Pull-request previews | [Previews](docs/standards/previews.md) |
| Staging or production deploys, the shared dev backend's push from `main`, deploy workflows, or branch rules | [Deployments](docs/standards/deployments.md) |
| When a change ships where, release cadence, versioning, tags, or rollback | [Releases](docs/standards/releases.md) |
| Web manifest, installability, or service worker | [PWA](docs/standards/pwa.md) |
| Application CLI or browser login for it | [App CLI](docs/standards/app-cli.md) |
| MCP server or tools | [MCP](docs/standards/mcp.md) |
| Documentation or instruction changes | [Documentation](docs/standards/documentation.md) |
| Loading an external skill (Expo, Vercel React Native, better-*) | [Specialist skills](docs/standards/specialist-skills.md) |

### Working with standards

- **Conform:** follow standards as written. Rules are required unless marked **Default**. Installed copies are never edited in the project.
- **Improve:** when a standard is wrong, unclear, or missing a rule other projects would share, propose the change upstream with the `developer-tools` skill: a pull request when concrete, an issue when not.
- **Differ:** when this project needs something else, discuss it with the user first; never deviate silently. Record the agreed exception below: rule, scope, replacement, reason.

Project decisions below select implementations and explain deviations from shared defaults.
<!-- appelent-standards:end -->

## Project decisions

### Mobile (`apps/mobile`)

- **Workspace:** domain logic shared by web and mobile lives in `@fairway/core`
  (`packages/core`, raw TypeScript subpath exports such as `@fairway/core/geo`).
  Convex functions in `convex/` serve both apps.
- **Online first, disposable cache:** Convex is the only source of truth and a
  write is saved when the server acknowledges it. On-device storage is limited to
  phone preferences (`src/prefs/local-preference.ts`) and the query cache
  (including its last-known copy), and
  deleting either never loses data.
- **Exception — the round outbox (APP-1244, Eric 2026-12-24):** round writes
  made without signal (hole save, hole move, shot mark, finish) wait in one
  JSON list per account under `fairway.outbox.v1:<account>` in
  `expo-sqlite/kv-store` (`src/features/rounds/outbox/`), outside the query
  cache, until the server has them. It is the only on-device data that is not
  disposable: sign-out warns and, only when the golfer confirms, discards the
  entries it warned about; account deletion clears it. Each entry carries an `operationId` (a
  receipt in `mcpReceipts`, so a replay stores once) and a hole save the row
  `revision` it read (a replay applies only over that, else the server's
  value wins and the golfer is told; later queued saves of that row that read
  a revision go too, in the same list write). A score row keeps the
  `operationId` of the outbox save that last wrote it (any other write
  clears it, APP-2146): a save read over a queued one names it
  (`readOperationId`), so a queued save that lost makes it a conflict too,
  and the overlay never lays a save the row shows stored over the round
  again, nor (for a phone save, sent in order) anything queued before it; a
  resent Watch save proves only itself. A Watch score carries the owner
  row's revision and `operationId` as the Watch showed it (APP-2160) and
  is checked the same way; it goes over only that write or an earlier entry
  of its own it replaced (`replaces`). An older Watch build sends none (last
  write wins). After a conflict the later queued saves of that row that
  carry a revision are dropped, a Watch score's too. Before a finish is admitted, the Watch entries the
  phone answered "retry" or still runs are queued first, or the finish
  fails (`before-finish.ts`). The export leaves it out. A hole
  save the disk would not hold goes live with its revision all the same,
  its conflict told like the replay's. Writes go through
  `useRoundWrites`: the outbox admits each one at the moment of the write,
  live when the socket is up, Convex is signed in and nothing waits, else
  queued; a simulated round always live. A club picked for a queued mark
  waits on its entry; once the mark is stored, a `club` entry (a new id
  per pick) takes its place in the same list write, or is appended for a
  later pick, until the server has it. A live write takes its place in the list before it is
  sent (held, not counted, but counted by the sign-out warning; a hole save
  carries the revision its row had when the edit began), so a handoff after
  4 s without an answer keeps both its order and the compare-and-set.
  Offline, Convex's token request waits for the network while Clerk is
  signed in (`convex/reauth.tsx`), as long as there is no network and about
  two minutes once there is (the socket is up, or Clerk answered), so
  Convex keeps its auth; if it drops it
  anyway, the session gate and the query cache keep the confirmed account's
  screens while the socket is down, writes (the Watch's too, on the round
  last read unless its finish waits) queue, and `reauth.tsx` signs Convex in again on a timer once
  the socket is back. Back in the foreground, a socket still down
  while Clerk answers past its cache is woken, never while Convex has a
  token request out and only for the session probed (Convex can leave it
  stopped when auth is set during a pending reauth, APP-2146; read from the
  client every `RETRY_MS` while in front, since Convex stops it without
  telling the connection hook, APP-2181), and during a lapse the active round
  holds its last signed-in answer instead of Convex's `null`, per account in
  memory, as simulation mode does, and the query cache remembers it was ready
  per Clerk session, so the gate remounting the screens in a second
  disconnect loses none of them. Keep it one
  list: no local database or schema (Eric: "zo best effort mogelijk").
- **Convex query caching: `last-known`** (Layers 1 and 2), adopted for
  APP-146 under [convex-query-caching](docs/standards/convex-query-caching.md)
  1.4.0 and [auth](docs/standards/auth.md) 3.2.0, copied by hand from
  developer-home `2e49506` (the toolkit sync still ships 1.3.0 and 3.1.0, so
  `--check` reports both files as local drift until it catches up).
  Layer 1: 5 min expiration, 20 idle entries (`src/convex/query-cache.tsx`,
  mounted by `(app)/_layout` below `ConvexSessionGate`, keyed by account, ready
  once `account.viewer` names the Clerk account; it writes the
  confirmed-account marker and prunes other accounts and bundles). Layer 2:
  `src/convex/last-known.ts` on `expo-sqlite/kv-store`, values up to 1,000,000
  characters (a course with all hole geometry is ~300k), at most 50 entries,
  bundle version = runtime fingerprint + OTA update id. Persisted, whole:
  `rounds:active`, `courses:get`, `courses:holeNotes`, `settings:get`, `clubs:list`
  (`src/convex/persisted.ts`). Offline-readable: the same four modules. The
  session gate's offline fallback draws the active round's play screen from
  them (`src/features/play/offline/`), display only: no Convex calls, no hole
  change written, no scoring or shot marking (the outbox's waiting writes are
  laid over it and sent once Convex connects), when Clerk restored the session
  locally (`__experimental_resourceCache`) and its account is the one Convex
  last confirmed here. Confirmed sign-out deletes the copy and the marker.
  Forms and write decisions read `useLiveQuery` (round setup, course picker,
  score sheet, scorecard, Home, handicap, home course, club editor, course
  suggestion). Deviation from the `last-known` starter, as in Gather: the
  provider stays inside the gate and prunes when Convex confirms the account.
  Scoring after the socket drops in a running app goes through the round
  outbox above; scoring from the cold-start fallback stays out of scope.
- **Data access:** query hooks come from `src/convex/query-cache`, mutations from
  `convex/react`, `Id`/`Doc` types from `src/convex/api`.
- **Exception — tests:** Jest (`jest-expo`) inside `apps/mobile` only; the rest of
  the repo stays on Vitest. Scope: `apps/mobile/src/**/*.test.ts(x)` and
  `apps/mobile/plugins/**/*.test.js` (config plugins). Reason: the
  React Native transform and native-module mocks are only maintained for Jest.

Project facts (identity, env, builds): [mobile runbook](docs/runbooks/mobile.md).

### MCP server (`src/lib/mcp`, APP-1030)

- **Exception — [MCP](docs/standards/mcp.md) step 5:** the endpoint URLs Convex
  trusts are fixed in `convex/auth.config.ts` (`MCP_RESOURCE_URLS`:
  production and `http://localhost:3000/mcp`), not read from an env var.
  Reason: Eric's choice, so no Convex variable has to be set on every
  deployment before a push. Each deployment trusts only its own Clerk issuer,
  so a URL from another tier matches no token there. The Worker serves `/mcp`
  only on those hosts (`MCP_ENDPOINTS`, kept equal by `route.test.ts`); a new
  endpoint is a code change in both ([MCP runbook](docs/runbooks/mcp.md)).
- **Receipts:** `mcpReceipts` (idempotency for both MCP write tools) is a
  `receipt` kind in `convex/userData.ts`: purged with the account, left out of
  the data export.

### Baseline and toolkit (recorded 2026-11-01)

- **Exception — CI triggers:** `ci.yml` runs on `pull_request` and
  `workflow_call` instead of `push: main`. `deploy.yml` calls it as its first job,
  so a merge is checked once and deploys only after it passes. Node is
  `22` (latest 22.x, ≥ 22.15), set once in `.github/actions/setup`, not a pinned
  `22.15.0`. One root `pnpm typecheck` covers web, convex, core and mobile.
- **Toolkit copies with Fairway settings:** `scripts/convex-sentry.mjs` is the
  toolkit forwarder verbatim; `pnpm sentry:convex` sets `SENTRY_APP=fairway-convex`
  and falls back to `VITE_SENTRY_DSN` ([Sentry runbook](docs/runbooks/sentry.md)).
  `scripts/check-mobile-structure.mjs` (mobile-structure 1.1) adds the app and
  language names to `UNTRANSLATED` and skips `console.*` calls, which upstream
  reports as toast text.
  `apps/mobile/scripts/fingerprint.mjs` and `.github/workflows/mobile-runtime.yml`
  (mobile-baseline templates) add `WATCHED` native packages, a `check` command
  and a final `check` step that fails the PR when one drops out of a
  fingerprint ([mobile runbook](docs/runbooks/mobile.md#runtime-fingerprint-check)).
- **Not yet migrated** (differences from shared standards, to be agreed or fixed):
  - [Convex backend](docs/standards/convex.md): the auth helpers are `getUserId`
    (the standard's `requireUserId`) and `getOptionalUserId` in
    `convex/lib.ts`, not `convex/lib/auth.ts`; public functions declare no
    `returns` validators; `ConvexError` codes are not typed against a shared
    catalog. `account:deleteMyData` walks the per-table registry
    (`convex/userData.ts`) in bounded batches and takes `expectedSubject`
    (APP-399); a call without it, from installed apps that predate it, still
    deletes everything in one transaction.
  - [i18n](docs/standards/i18n.md): the web app hardcodes English; only
    `apps/mobile` has a catalog. Exception: the public live scoring pages
    (`/live`, APP-1731) follow the browser's language, Dutch or English, from
    their own dictionary (`src/components/live/messages.ts`), because golfers
    without the app open them from a link.
