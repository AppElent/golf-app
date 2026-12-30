---
type: runbook
description: Read when changing Fairway's Sentry coverage, project binding, sampling, or source-map uploads.
version: 2.0.0
---

# Sentry (Fairway)

Project facts for the shared [Sentry standard](../standards/sentry-monitoring.md)
and its [setup detail](../standards/sentry-monitoring/setup.md).

## Project binding

Every surface reports to one Sentry project, `appelent/fairway`, with one DSN
(Infisical `sentry-dsn` in `/fairway`). Surfaces are told apart by the `app` tag:

| Surface | `app` tag | Code | Coverage |
| --- | --- | --- | --- |
| Browser | `fairway-web` | `src/instrument.client.ts`, `src/client.tsx`, `src/router.tsx` | React render/query errors (`onUncaughtError`/`onCaughtError`/`onRecoverableError`), failed Convex calls (see [Policy](#policy)), route navigation traces |
| Worker SSR | `fairway-web-server` | `src/server.ts` (`wrangler.jsonc` `main`) | Uncaught Worker exceptions and SSR responses ≥ 500 that TanStack Start turned into a response, request traces |
| Convex | `fairway-convex` | Production: the incident inbox on Eric's Mac; `scripts/convex-sentry.mjs` (`pnpm sentry:convex`) for dev or preview runs | Failed executions in production, including crons and scheduled jobs (see [Production](#production)) |
| Mobile | `fairway-mobile` | `apps/mobile/src/monitoring/`, `apps/mobile/src/convex/provider.tsx` | Failed Convex calls (see [Policy](#policy)); the rest in the [mobile runbook](mobile.md) |

One project because it is one product with one team and low volume: a broken
Convex function shows up next to the web and phone errors it causes, and there
is one DSN, one upload target and one alert configuration to keep right.
Revisit if a surface's volume or alerting needs to diverge.

## Policy

- **Local is silent.** The browser initializes only with a DSN, outside
  `vite dev`, and when `window.location` is not a local host; the Worker
  dispatches local requests straight to the app without entering Sentry's
  wrapper (`isLocalReportingUrl` in `src/lib/observability/config.ts`,
  regression test in `src/server.test.ts`). LAN addresses and tunnels are not
  detected — don't build with the DSN to test on a phone over Wi-Fi.
- **Environment = deployment.** `VITE_SENTRY_ENVIRONMENT` is set by the command
  that deploys: `staging` and `production` (deploy-web.yml), `preview` (preview.yml, which also sets the Worker's `environment_name`), `ci`
  (ci.yml's check build). A build without it reports
  as `unknown`.
- **Release** = `SENTRY_RELEASE`, else `fairway@<version>+<short sha>`
  (version from `apps/mobile/app.json`, releases standard); one value is
  inlined in the browser bundle and the Worker, names the uploaded maps, and
  matches `/version`. Mobile updates published by CI use the same name; see
  [mobile](mobile.md#versions).
- **User**: the opaque Clerk user id only, set and cleared on sign-out/unmount
  by `SentryUser` in the Clerk provider. No email, name or IP.
- **Privacy** (`src/lib/observability/privacy.ts`, same rules in
  `scripts/convex-sentry.mjs`): automatic collection is off; events keep
  method + query-less URL, the stack, tags and the user id. Dropped: headers,
  cookies, bodies, query strings, `extra`, stack-frame locals, console
  breadcrumbs, and breadcrumb data other than url/method/status/from/to. Error
  text has emails, bearer tokens, JWTs, secret query params and Convex
  validator `Object:`/`Value:` echoes replaced with `[Filtered]`. Player names,
  scores and positions must never reach an event.
- **Expected errors**: a `ConvexError` is shown by the UI and is not reported.
  Plain `Error`s thrown by Convex functions are.
- **Caught Convex call failures**
  (APP-1054): both apps wrap their `ConvexReactClient` with
  `reportConvexCallFailures` (`packages/core/src/convex-failures.ts`), so a
  failed `query`, `mutation` or `action` (what `useMutation`/`useAction` call)
  is reported even when the UI catches it and only shows an error state. The
  event carries the function name and error class only: type
  `ConvexCallFailed`, value `<fn>: <class> (message withheld)`, tags
  `func`/`func_type`, one Sentry issue per function, the client stack kept.
  `ConvexError`s and an action dropped by a lost connection are left out. The
  SDK marks the error captured, so an error boundary does not send it again
  with its message. A `useQuery` subscription error goes through React error
  handling instead.
- **Trace headers** go to same-origin requests only; Convex and Clerk get none.

### Sampling and cost

| Signal | Web | Notes |
| --- | --- | --- |
| Errors | 100% | |
| Transactions | 10% in `production`, 100% elsewhere | Browser navigation + Worker requests, static lifecycle so the redaction hooks run |
| Replay, profiling, logs | Off | A replay of a scorecard carries names. |
| User feedback | Off on web, On on mobile | Mobile only: "Report a problem" and shaking the phone open Sentry's feedback form, with only a screenshot the golfer takes themselves; contact fields and query strings are stripped (`sanitizeFeedbackEvent`). See [Mobile](mobile.md). |

Alerts and retention are configured in Sentry, not here.

## Build and upload

| Value | Where it comes from |
| --- | --- |
| `VITE_SENTRY_DSN` | Manifest: the GitHub **variable** `VITE_SENTRY_DSN` in the `staging` and `production` Environments (deploy-web.yml), `PREVIEW_VITE_SENTRY_DSN` at repository scope (preview.yml) |
| `SENTRY_AUTH_TOKEN` | Manifest: the GitHub **secret** `SENTRY_AUTH_TOKEN` in those Environments, `PREVIEW_SENTRY_AUTH_TOKEN` at repository scope, and EAS. Never a file, never `VITE_*` |
| `SENTRY_ORG` / `SENTRY_PROJECT` | Default to `appelent` / `fairway` in `vite.config.ts`; overridable |

`vite build` emits hidden source maps (no `sourceMappingURL`). When the
process has `SENTRY_AUTH_TOKEN`, `@sentry/vite-plugin` uploads the client and
Worker maps for the release and an upload error fails the build; without it
nothing is uploaded. `scripts/remove-client-sourcemaps.mjs` then deletes every
map from `dist/client` (part of `pnpm build`), so
deployed static assets serve none. Worker maps stay in `dist/server`; they are
not served.

- **ci.yml** builds without token or DSN (`VITE_SENTRY_ENVIRONMENT=ci`): no
  release per CI run.
- **deploy-web.yml** and **preview.yml** build with the variable + secret above.

  `pnpm env:apply <environment> --only github` writes them from Infisical.

An upload command succeeding does not prove symbolication: open a deployed
error in Sentry and check the stack resolves to `src/` files.

## Convex forwarder

Convex's managed exception reporting needs the Pro plan, which this project is
not on. Browser capture only sees failures returned to an active user, so the
backend path is a log forwarder:

The script is a verbatim copy of the toolkit's
[forwarder](../standards/sentry-monitoring/examples/convex-sentry.mjs); refresh
it by copying again after a toolkit sync. `pnpm sentry:convex` supplies the
Fairway parts: `SENTRY_APP=fairway-convex` (the default tag would be
`golf-app-convex`) and `SENTRY_DSN` from `VITE_SENTRY_DSN` when unset, which
is the name the manifest's workflow placement uses. `SENTRY_CONVEX_DSN` wins
over both.

```sh
SENTRY_DSN=<dsn> SENTRY_ENVIRONMENT=development pnpm sentry:convex --deployment <dev deployment>
```

Production does not use this script; see [Production](#production).

It runs `convex logs --jsonl` (CLI login, or a private deploy key with
`deployment:logs:view` for that deployment), forwards failed completions only
(not retried OCC conflicts), tags `func`, `func_type`, `caller`, `request_id`, and never sends
log lines, arguments, results or identity. On restart it replays the last 100
records; stable event ids deduplicate them. The reader reconnects with backoff
(5 s doubling to 60 s). Delivery is in memory: failures while it is down beyond
that history, or not yet sent at a crash, are lost. There is no user
attribution and no backend tracing.

Run one reader per deployment. If managed Convex reporting is ever enabled,
stop the reader for that deployment first to avoid duplicates.

### Production

The [incident inbox](https://github.com/AppElent/developer-home/tree/main/services/incident-inbox)
on Eric's Mac reads `convex logs` for `eric-jansen:golf:prod`
(`giddy-pelican-141`; staging runs on it too) and forwards failed executions to
`appelent/fairway` with the toolkit's forwarder rules (APP-2349). It sends
final failures only, not retries or `ConvexError` refusals a client received,
and never arguments, log lines or identity. Each event carries `app=fairway-convex`,
`logger=convex`, `environment=production`, `server_name=eric-jansen:golf:prod`
and the `func`, `func_type`, `caller` and `request_id` tags. Crons call their
target directly: a failed cron run is a failed execution like any other. The
inbox has no durable queue: failures older than its 100-entry replay, while the
Mac is down, are lost, and a send Sentry rejects is logged without retry. The
same inbox polls Sentry and files new issues in Linear.

To check delivery:

1. `~/Library/Logs/incident-inbox.log` shows `convex fairway: reading
   eric-jansen:golf:prod` after each restart, and no reader exits or Sentry
   errors after it. `launchctl list | grep incident-inbox` shows a PID.
2. In Fairway Sentry, filter `app:fairway-convex environment:production` and,
   for a known failure, its `request_id` from the Convex dashboard's logs.
   Expect one event per failed execution. `FAIRWAY-H` (24 Dec 2026, event
   `805c50513eccf28ea8c8e4f27107b5c3`) is a forwarded query failure; no
   unattended scheduled or cron failure has been seen in production yet.

The app's own job reporter (`convex/jobFailures.ts`, APP-1032) is retired. Its
`jobFailureCursor` and `jobFailureWatch` tables are gone from the schema; rows
left in production and the production Convex `SENTRY_DSN` are cleaned up
separately (APP-2354).

Failures of queries, mutations and actions a client calls are reported by the
client, including ones the UI catches and shows (APP-1054; see
[Policy](#policy)).

Do not run `pnpm sentry:convex` against production: Sentry would get each
failure twice.

## Acceptance (not yet done)

On a labelled PR preview (`preview:web`), with the DSN variable and token
secret set: throw a controlled error in the browser, one in SSR, and one in a
Convex function with the forwarder running against that preview's deployment;
check each event's `app` tag, `environment=preview`, release, opaque user id,
redaction and a resolved stack.
