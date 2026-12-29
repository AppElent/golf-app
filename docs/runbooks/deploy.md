---
type: runbook
version: 2.0.0
description: Read before changing how the web app and Convex reach staging or production, or when a release is stuck.
---

# Deploys

The [Deploy trigger](../../.github/workflows/deploy.yml) excludes pushes confined to designs, documentation and root Markdown. PR checks still run. See the [factory runbook](https://github.com/AppElent/developer-home/blob/main/RUNBOOK.md) for merge authority.

A shipping merge to `main` runs **Deploy** (`.github/workflows/deploy.yml`), which calls
`deploy-web.yml` once per target:

1. **checks**: `ci.yml` (Biome, typecheck, tests, build).
2. **staging**: builds against the production Convex URL and ships only the
   Worker `golf-app-staging` on https://fairway-stg.appelent.nl, then a smoke
   check and a version check (`/version` must report the commit just built). Staging is a frontend on the production backend; it has no Convex
   deployment of its own, so a merge cannot change the production backend.
3. **production**: runs right after staging (the `production` GitHub
   Environment only restricts deploys to `main`; it has no required reviewer),
   deploys production Convex, syncs the course catalog, and ships the `golf-app`
   Worker on https://fairway.appelent.nl, then the same smoke and version check.

Between steps 2 and 3, staging runs new frontend code against the backend
production last shipped. A change that needs new Convex functions works on
staging only after production deploys; test those on a PR preview, which gets
its own backend.
4. **mobile**: `mobile-update.yml` publishes an EAS update to channel
   `preview` when the app changed (see [mobile](mobile.md#builds)). It runs
   after production because `preview` builds use production Convex. The store
   app's `production` channel is published once a day from what soaked on
   `preview` ([production updates](mobile.md#production-updates)).

This follows the [releases standard](https://github.com/AppElent/developer-home/blob/main/toolkit/standards/releases.md):
web and backend ship one merge at a time, never batched.

**Exception to that standard:** staging web uses the production Convex
deployment, not one of its own. A backend change therefore reaches production
on the production step of the same run, and the standard's backward-compatibility
rule (expand, then contract) is the only guard for installed apps.

A manual **Run workflow** on another branch deploys that branch to staging
only. Production always deploys from `main`. There is no local deploy script:
local work runs against your worktree's own Convex deployment
(`appelent.json` `workspace.backend`), by default the shared dev deployment.

## Queue

Deploy runs share one group, `deploy`, for the whole run: staging and production
use the same Convex backend, so a newer run starts its checks only after the
earlier run's mobile update. A run in progress is never cancelled.

GitHub keeps one waiting run. A newer run replaces it, and the replaced run shows
as cancelled:

- **Replaced by a newer merge**: nothing to do. The newer commit contains the
  older one.
- **Replaced by a manual run from another branch**: that run ships staging only,
  so the `main` release is lost. Start **Run workflow** on `main`. Before a
  manual run from a branch, check that no `main` run is waiting.

Recover with a new run on `main`, not "Re-run jobs" on the replaced run: that
deploys its older commit, over a newer `main` if one has shipped.

## Re-runs and rollback

"Re-run jobs" (and "Re-run failed jobs") keeps the run's own commit. On a
re-run, the first step of each staging, production and mobile job, `Guard
stale re-run`, fails before anything installs or ships when a newer commit on
`main` has its own Deploy push run, and names the newer commit and its run.
Each also fails when GitHub lists no Deploy push runs on `main` or the listing
fails, since freshness cannot be checked then.
Re-run that newer run instead, or **Run workflow** on `main`. A re-run of the
newest run passes, also after docs-only pushes, which start no Deploy run.

A re-run joins the `deploy` queue like any run, so it can still replace a
waiting newer run before its guard fails. Re-run the run the guard names.

- **Never re-run a Deploy run from before APP-1851**, nor the `mobile` job of one
  from before APP-1913. A re-run uses the workflow file of its own commit, so an
  older run has no guard and still ships its older commit.
- **Roll back by reverting on `main`**, never by re-running an older run: the
  revert's own run takes it through staging and production, and Convex schema
  and data may already have moved on.
- A stale `mobile` re-run would put older JavaScript on `preview`, and the
  daily promotion could carry it to the store `production` channel. When its
  guard fails, first make sure production has deployed the Convex functions
  `main`'s head calls (a newer Deploy run reached production, see
  [Mobile](mobile.md)), then run **Mobile Update** on `main`. A re-run of a
  manual Mobile Update run passes only while its commit is still `main`'s
  head; otherwise start a new one on `main`. The mobile guard is the toolkit's
  `deploy-chained.yml` step, so `check-project` tests it (APP-2316).

## Convex dev

**Convex dev** (`.github/workflows/convex-dev.yml`) keeps the shared dev
deployment `dev:amiable-cuttlefish-923` on `main`'s functions, so dev clients,
simulators and local web never run older functions than `main`. It runs on a
push to `main` that changes `convex/**`, `packages/core/**`, the lockfile or the
workflow itself, and by **Run workflow** on `main` (any other branch fails at
the ref guard).

- It is its own workflow: it never waits for, blocks, or cancels staging or
  production, and its failure leaves them untouched.
- Runs queue in group `deploy-dev` (`cancel-in-progress: false`), so an older
  `main` never overwrites a newer one.
- It runs in the `dev` GitHub Environment (deployment branch `main` only) and
  reads `CONVEX_DEPLOY_KEY` there: a **development** deploy key, from
  `convex-deploy-key` in Infisical `dev`. Before installing anything it fails
  with an `::error::` when the key is missing or is not a `dev:` key for
  `amiable-cuttlefish-923`, so it can never reach production, a preview, or
  another dev deployment.
- It runs `convex deploy` (with a `dev:` key that targets the dev deployment),
  then lists `convex function-spec` in the run summary.

When it fails, start a new run on `main` (Run workflow; "Re-run jobs" would
redeploy that run's older commit over a newer `main`). The manual push in
[development](development.md#shared-dev-deployment) is the fallback. It pushes
functions only; it does not sync the course catalog.

## Dev Worker

**Worker dev** (`.github/workflows/worker-dev.yml`) keeps the `golf-app-dev`
Worker (https://golf-app-dev.appelent.workers.dev) on `main`'s web app, so agents
can check a merged change on a deployed URL without a local server. It runs on
every shipping push to `main` (the paths Deploy ignores are skipped) and by
**Run workflow** on `main`.

- It builds with `CLOUDFLARE_ENV=dev` (`wrangler.jsonc` `env.dev`, its own rate
  limiter namespaces) against the `dev` GitHub Environment: the Clerk development
  instance and `amiable-cuttlefish-923`, written by `pnpm env:apply dev --only github`.
- `Check dev services` fails the run unless the Clerk key is `pk_test_` and
  `VITE_CONVEX_URL` is `amiable-cuttlefish-923`; `Guard Worker name` fails any
  build that is not `golf-app-dev`, so it can never replace `golf-app-staging` or
  `golf-app`. Only `Deploy Worker` gets the Cloudflare token.
- The smoke check needs `/version` to report the commit, this build's `deployedAt`
  (`BUILT_AT`) and `amiable-cuttlefish-923`, and `/` to answer 200.
- Runs queue in their own group `deploy-dev-worker`, apart from Deploy and Convex
  dev, so the dev Worker can run a few minutes ahead of dev Convex.

Every run publishes `main`'s head when it starts, so a re-run of an older run,
or one that replaced a newer run in the queue, still ends on the latest `main`.
When it fails, start a new run on `main`.

## Auth

Auth follows the Infisical tier ([environments](../standards/environments.md)).
PR previews read Infisical `staging`, whose `clerk-publishable-key` and
`clerk-jwt-issuer-domain` reference the `dev` values, so their web build and
per-PR backend use the Clerk development instance. Staging, the installed
preview app (EAS `preview`, written from `staging`) and production read Infisical
`prod` and use the production instance (`clerk.appelent.nl`). That instance signs
in only on `*.appelent.nl`, so staging web is served on the custom domain
`fairway-stg.appelent.nl` (`wrangler.jsonc` `env.staging.routes`); the first
staging deploy creates it.

## Values

Each target's values live in its GitHub Environment (`staging`, `production`);
PR previews and the mobile workflows read repository-scope `PREVIEW_<name>`
values. All of them come from Infisical through `env.manifest.ts`:

```sh
pnpm env:plan staging                 # review, then
pnpm env:apply staging --only github
pnpm env:apply production --only github
pnpm env:apply preview --only github
pnpm env:apply dev --only github
```

Staging and production both read Infisical `prod`. Only production gets
`CONVEX_DEPLOY_KEY` (`convex-deploy-key` in Infisical `prod`); staging gets the
production `VITE_CONVEX_URL` instead. `convex-deploy-key` in Infisical `staging`
is the preview key PR previews use, and `convex-deploy-key` in Infisical `dev`
is the development key **Convex dev** uses.

## One-time setup

1. Production deploy key (Convex dashboard → deployment → Settings → Deploy
   keys), with full permissions: the deploy also imports the catalog geometry
   (`convex import`) and runs the internal `courseCatalog:sync`. It starts with `prod:`; the workflow refuses anything else. Store it
   in Infisical `prod` under `/fairway` as `convex-deploy-key`.
2. GitHub Environments `staging` (no protection) and `production` (branch:
   `main`, no required reviewers or wait timer), then the `env:apply` commands above.
3. Development deploy key for **Convex dev**: Convex dashboard → the shared dev
   deployment `amiable-cuttlefish-923` → Settings → Generate Development Deploy
   Key. It starts with `dev:`. Store it in Infisical `dev` under `/fairway` as
   `convex-deploy-key`, create the GitHub Environment `dev` with `main` as its
   only deployment branch, then run `pnpm env:apply dev --only github`.

## Versions

Every web build answers `GET /version` (`src/lib/release/version.ts`, served by
`src/server.ts` before the app renders):

```json
{ "app": "fairway", "version": "1.0.0", "commit": "<full sha>", "environment": "production", "deployedAt": "<build time>" }
```

`version` is `expo.version` in `apps/mobile/app.json`, the app's single SemVer
(`vite.config.ts` reads it). The Sentry release for the browser and the Worker
is `fairway@<version>+<short sha>`. Web deploys get no git tags; `/version`
and Sentry carry the commit.

## Verify

- The run's summary links each environment's URL and names the release the
  version check found (`fairway@<version>+<sha>`).
- `curl https://fairway.appelent.nl/version` reports `main`'s commit.

## When it goes wrong

- **Version check fails**: the Worker answering is not the one this job built
  (a failed flip, or a deploy outside this workflow). Re-run the job; if it still
  reports the old commit, check the Worker's deployments in Cloudflare.

- **Production never starts**: an earlier run is still in progress, a newer run
  replaced this one while it waited ([Queue](#queue)), or someone added a
  reviewer gate back to the `production` Environment. Remove the gate;
  approvals happen before the merge, not in the Actions UI.
- **Build targets the wrong Worker**: the Cloudflare Vite plugin writes the
  Worker name into `dist/server/wrangler.json` from `CLOUDFLARE_ENV` at build
  time, and `wrangler deploy --env` is ignored. The deploy step refuses a
  mismatched name.
- **Check environment fails**: the named value is missing on that GitHub
  Environment, or production's `CONVEX_DEPLOY_KEY` is not a `prod:` key. Run
  `pnpm env:plan <environment>`, fix Infisical, and apply again.
- **Convex dev fails at Check dev key**: the `dev` Environment has no
  `CONVEX_DEPLOY_KEY`, or it is not a `dev:` key for `amiable-cuttlefish-923`. Fix `convex-deploy-key` in
  Infisical `dev`, run `pnpm env:apply dev --only github`, and start a new run
  on `main`.
- **Catalog sync fails after the Convex deploy**: functions are live, the
  Worker is not flipped. Fix and re-run the job; the sync is idempotent.
  `deployment:functions:runInternalMutations` means the deploy key is scoped
  too narrowly. Create a full one with
  `pnpm exec convex deployment token create <name> --deployment eric-jansen:golf:prod`,
  store it as `convex-deploy-key` in Infisical `prod` under `/fairway`, run
  `pnpm env:apply production --only github`, then re-run the failed job.
