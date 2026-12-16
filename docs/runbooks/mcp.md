---
type: runbook
description: Read when connecting to, operating, or changing the Fairway MCP server.
version: 2.0.1
---

# Fairway MCP

Fairway serves a remote MCP server at `/mcp` from the web Worker. A golfer can
connect Claude, ChatGPT, or another MCP client to read their rounds, courses
and stats, and to log or correct a past round. It follows the shared
[MCP standard](../standards/mcp.md) and reuses Foundry's design (Clerk OAuth,
stateless Streamable HTTP).

| Environment | Endpoint                          | Clerk instance                     |
| ----------- | --------------------------------- | ---------------------------------- |
| Production  | `https://fairway.appelent.nl/mcp` | production (`clerk.appelent.nl`)   |
| Local       | `http://localhost:3000/mcp`       | development (the `pnpm dev` setup) |

Staging (`fairway-stg.appelent.nl`) and PR previews have no MCP: no Convex
deployment trusts their token audience, so the Worker answers `/mcp` and the
discovery paths there with the app as before. There is no dev Worker; the
local server is the dev endpoint.

## Connect

- **Claude.ai, Desktop, mobile:** Settings → Connectors → Add custom connector,
  paste the endpoint, then sign in with your AppElent account.
- **Claude Code:** `claude mcp add --transport http fairway https://fairway.appelent.nl/mcp`
  (or `http://localhost:3000/mcp` against `pnpm dev`), then `/mcp` → Authenticate.
- **ChatGPT and others:** add the endpoint as a remote MCP server with OAuth.
  The client must support CIMD, because DCR is off.

The endpoint answers `401` with `WWW-Authenticate: Bearer resource_metadata=…`;
the metadata (`/.well-known/oauth-protected-resource/mcp`) names Clerk as the
authorization server, and the client signs the user in with PKCE.

### Shared Clerk scopes

Clerk saves only the scopes a new CIMD client requests on its first connect.
On the shared production instance, the same client can connect to several apps.

- Right after the first connect, ask Eric in one Helm `hands` item to give the
  client every scope in the [Clerk scope registry](../standards/mcp/clerk-scopes.json).
  Name the client and list the missing scopes. Wait for that change before
  connecting the next app.
- Add a new scope to `toolkit/standards/mcp/clerk-scopes.json` in developer-home
  in the same PR that creates it in Clerk. Add it to every existing CIMD client.

## How a request is authorized

1. The client sends `Authorization: Bearer <Clerk OAuth access token>`.
2. The Worker (`src/lib/mcp/auth.ts`) verifies the JWT against Clerk's JWKS:
   issuer, RS256, and `aud` exactly equal to this endpoint's URL.
3. The token's `scope` decides which tools and skills exist for the
   connection: `fairway:read` lists the read tools, `fairway:write` adds the
   write tools. A token with neither gets `403 insufficient_scope`.
4. Tools call Convex with the same token. `convex/auth.config.ts` trusts it
   through a `customJwt` provider per endpoint URL (`MCP_RESOURCE_URLS`), so
   `identity.subject` is the Clerk user id and the usual ownership checks apply.
   The URLs are fixed in code, not a deployment variable (APP-1030), and
   `MCP_ENDPOINTS` in `src/lib/mcp/auth.ts` must list the same ones
   (`route.test.ts` checks).
5. Convex enforces the scopes again, because a client could call it directly
   with the token. `getIdentity` in `convex/lib.ts` treats an identity with
   `client_id` as a connected app: without a Fairway scope it is refused.
   Mutations and actions refuse it too, except the two the write tools make
   (`rounds.logPast`, `rounds.amend`, which pass `{ connectedApps: "write" }`
   and still need `fairway:write`). So a token sent straight to Convex can
   delete or change nothing the tools cannot. Use `getIdentity`,
   `getUserId` or `getOptionalUserId`, never `ctx.auth` directly
   (`functions.test.ts` guards this).

Browser `Origin`s are limited to claude.ai, claude.com, chatgpt.com, the app's
own origin, and localhost. Server-side clients send none.

## Tools

| Tool               | Scope           | What it does                                                                                 |
| ------------------ | --------------- | -------------------------------------------------------------------------------------------- |
| `get_current_user` | `fairway:read`  | Who the connection acts for, its scopes, server time, profile and would-be handicap index    |
| `list_courses`     | `fairway:read`  | Catalog courses and the user's own copies, filtered by name or city                          |
| `get_course`       | `fairway:read`  | Tees (course and slope rating), holes (par, stroke index, meters) and loops (`holeRefs`)     |
| `list_rounds`      | `fairway:read`  | Finished rounds, newest first, with strokes, score to par, putts and score differential     |
| `get_round`        | `fairway:read`  | One round: course, tee, players, notes, every hole's par and scores (`hole` counts from 1)   |
| `get_stats`        | `fairway:read`  | Averages per 18 and 9 holes, putts, fairways, greens, rounds per month, best rounds, handicap |
| `log_past_round`   | `fairway:write` | Records an already played round with the user's scores, finished, with its differential     |
| `update_round`     | `fairway:write` | Corrects the user's scores on some holes, or the notes, of one of their rounds               |

Rules:

- Both write tools take an `idempotencyKey`. Convex stores it as
  `mcp:<key>` in `mcpReceipts` (`convex/receipts.ts`) with the input (not the
  player name, which comes from the profile): a retry with the same key and
  input returns the first result without writing again, so a retried
  correction cannot undo a change made since; the same key with other input
  is refused (`operationConflict`). A retried log after that round was
  deleted logs it again. Receipts are deleted with the account and are not in
  the data export.
- `update_round` stores `gir` as sent; the phone's sheet derives it instead.
- Round notes (`rounds.notes`, at most 500 characters, `ROUND_NOTES_MAX`)
  are written only through MCP today; the app does not show them yet. They are
  in the data export.
- There are no delete tools. Users delete in the app.
- Simulated rounds are practice: the tools neither list nor change them.
- Results are JSON in `structuredContent` and as text. Errors show validation
  messages and Fairway's `ConvexError` messages only; anything else reads "The
  Fairway tool failed." and goes to Sentry.
- Both write tools take an optional `confirmed`. Without `confirmed: true`, a
  client that declares form elicitation (protocol 2026-07-28) first gets
  `input_required` with a question such as "Log a 9-hole stroke round at De
  Haar (Yellow) on 2026-11-20: 45 strokes over 9 holes?". Accept writes once;
  decline, cancel or an unticked box writes nothing and returns
  `{ saved: false }`. Other clients write on the first call, and the
  `instructions` tell the agent to confirm in chat.

To add a tool, add it to `src/lib/mcp/tools/` with `defineTool`, set
`access`, and add cases to `src/lib/mcp/handler.test.ts`. A write whose values
an agent often infers sets `confirm`. A write tool's Convex mutation passes
`{ connectedApps: "write" }` to `getUserId`, takes an idempotency key
(`withRoundReceipt`, or a new receipt kind in `convex/userData.ts`), and
throws `Refusal` for messages the agent may read.

## Skills

The server ships [Agent Skills](https://agentskills.io/specification) through
the Skills extension (`io.modelcontextprotocol/skills`); the `instructions`
keep only the general rules.

| Skill               | Scope           | Tools it walks through                                                                            |
| ------------------- | --------------- | ------------------------------------------------------------------------------------------------- |
| `log-a-past-round`  | `fairway:read` and `fairway:write` | `get_current_user`, `list_courses`, `get_course`, `log_past_round`; `list_rounds`, `get_round`, `update_round` |
| `review-my-game`    | `fairway:read`  | `get_current_user`, `get_stats`, `list_rounds`, `get_round`                                       |

- Each skill is `src/lib/mcp/skills/<name>/SKILL.md`; its scope is in
  `SKILL_SCOPES` (`src/lib/mcp/skills/index.ts`): every scope its tools
  need, so the write skill is listed and readable only with both.
- Biome skips these files: reformatting the frontmatter breaks the catalog.
- Change a skill in the same PR as the tools it names, and bump its
  `metadata.version`.
- 2025-era clients get the same tools through the stateless JSON fallback,
  and the skill files as resources, but not `skills/list`.

## Connector icon

Claude.ai shows the favicon of the endpoint's registrable domain,
`appelent.nl`, which the developer-home `services/apex-favicon` Worker serves.
The server also sends `serverInfo.icons` (`/logo192.png`) and `websiteUrl` for
other clients.

## Setup per environment

**Clerk** (one instance per tier, shared by all AppElent apps). For the
development instance and, as Eric's step, the production instance:

- OAuth applications → Scopes: `fairway:read` and `fairway:write` (Dashboard
  only).
- An MCP resource for the endpoint URL (Clerk MCP `configure_mcp_server`, or
  the Dashboard).
- CIMD on (OAuth applications → Settings → Publish CIMD support), DCR off.
- Add both Fairway scopes to `default_scopes` and every existing CIMD client
  under OAuth applications. In production, check each client against the
  full [shared registry](#shared-clerk-scopes).

**Convex:** nothing to set. `auth.config.ts` derives the issuer from
`CLERK_JWT_ISSUER_DOMAIN`, which every deployment already has.

## Verify

1. `curl -i -X POST <endpoint>`: `401` with `resource_metadata`.
2. `curl <origin>/.well-known/oauth-protected-resource/mcp`: `resource` equals
   the endpoint, `scopes_supported` lists both Fairway scopes.
3. Connect Claude Code and ask "Who am I in Fairway?": it calls
   `get_current_user` and shows the scopes.
4. `/mcp` lists Fairway's tools and skills; "How is my golf going in
   Fairway?" loads `review-my-game`.

## Troubleshooting

- **`401 invalid_token`:** the token's `aud` is not this endpoint. Check the
  Clerk MCP resource and that the client sent `resource`.
- **`403 insufficient_scope`:** the token has neither Fairway scope. Check the
  client's allowed scopes as in [setup](#setup-per-environment) and reconnect.
- **`invalid_scope` ("not allowed to request scope …"):** the CIMD client
  may have first connected through another app. Add the missing scopes
  using the [setup checklist](#setup-per-environment) and reconnect.
- **Tools fail with "Not signed in." or "no access to Fairway":** Convex does
  not trust the token, or the token lacks a Fairway scope. Check that the
  endpoint is in `MCP_RESOURCE_URLS` and that the deployment's
  `CLERK_JWT_ISSUER_DOMAIN` is the token's issuer.
