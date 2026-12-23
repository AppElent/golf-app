---
type: runbook
description: Read when running Fairway locally, running its checks, or adding an environment variable.
version: 1.4.2
---

# Local development

A pnpm workspace (always pnpm, never npm or yarn):

| Part | Where | Stack |
| --- | --- | --- |
| Web app | repo root, routes in `src/routes/` | TanStack Start (React 19, SSR via Vite) on a Cloudflare Worker (`wrangler.jsonc`, `@cloudflare/vite-plugin`), `@clerk/react`, Tailwind v4 |
| Backend | `convex/` | Convex, for web and mobile |
| Mobile app | `apps/mobile/` | Expo, Expo Router, `@clerk/expo` ([mobile runbook](mobile.md)) |
| Shared logic | `packages/core/` (`@fairway/core`) | Dependency-free TypeScript |

Biome lints and formats. Vitest tests everything except `apps/mobile`, which uses
Jest.

## Commands

```bash
pnpm dev              # Vite dev server only, port 3000
pnpm dev:watch        # Convex dev (watching) + Vite; pushes this checkout to the shared dev deployment (below)
pnpm generate-routes  # route tree codegen
pnpm check            # Biome + mobile structure + repo layout checks
pnpm lint:fix         # biome check --write
pnpm typecheck        # root, convex, packages/core, apps/mobile
pnpm test             # Vitest: web, convex (convex-test), packages/core
pnpm test:mobile      # Jest in apps/mobile
pnpm verify           # check + typecheck + test + test:mobile; run before calling work done
pnpm build            # production web build
pnpm test:e2e         # Playwright smoke at desktop and phone widths (below)
pnpm cf-typegen       # regenerate worker-configuration.d.ts after editing wrangler.jsonc
pnpm courses:sync     # write the course catalog into the dev deployment
pnpm env:plan|env:apply|env:check <local|preview|staging|production>
```

One test file: `pnpm exec vitest run path/to/file.test.ts`. CI's `check` job
also runs `node scripts/check-project.mjs --strict`.

`pnpm test:e2e` (Playwright, `e2e/`) drives a running app in Chromium at 1440 and
390px wide. It is not part of `pnpm verify`: it needs a live backend and
signs in on the Clerk development instance. CI runs it against each PR preview
([previews runbook](previews.md#signed-in-smoke)). By default it signs in the
passwordless test user `fairway-e2e+clerk_test@example.com` with Clerk's fixed
test code `424242`, so it needs no credentials; the production instance rejects
that code. Set `E2E_BASE_URL` (default `http://localhost:3000`, or a PR preview
URL) and run `pnpm exec playwright install chromium` once. To sign in someone
else, set `E2E_USER_EMAIL` (another `+clerk_test` address, or any address with
`E2E_USER_PASSWORD`). The default user lives on the shared dev instance; if it
is gone, recreate it there without a password. Screenshots land in
`test-results/`. The `sign-out` project (`e2e/sign-out.spec.ts`, 390px) signs
in and out in a session of its own, so it never revokes the session the
`desktop` and `phone` projects share; `--project=phone` alone skips it.

Demo rounds for one user: `seed:seedDummyData` seeds the user it runs as, but it
is an internal action and `convex run --identity` only runs public functions, so
it cannot be called directly. On a dev or worktree deployment (never
production), push a throwaway public action that calls it with
`ctx.runAction(internal.seed.seedDummyData, {})`, run that with
`pnpm exec convex run <file>:<name> --identity '{"subject":"user_…"}'`, then
delete the file and push again. A deployment made by
`node scripts/workspace.mjs prepare` is disposable and fits.

## Shared dev deployment

Every worktree uses one dev Convex deployment, `dev:amiable-cuttlefish-923`
([workspaces](../standards/workspaces.md), default `backend.mode: "none"`), and the
web dev server, dev clients and simulator runs all talk to it. CI keeps it on
`main`: **Convex dev** (`.github/workflows/convex-dev.yml`) pushes `main`'s
functions there after every merge that changes `convex/`, `packages/core/` or
the lockfile, with the dev deploy key in the `dev` GitHub Environment
([deploy](deploy.md#convex-dev)). Its run summary lists the functions now on
dev.

When that run failed or did not run, dev drifts behind the app code and a dev
client built from `main` fails (for example `ArgumentValidationError` on a field
that `main` added). Start a new **Convex dev** run on `main` (Actions → Convex dev →
Run workflow; not "Re-run jobs", which redeploys that run's older commit). As the fallback, push by hand with the dev push Eric approved
([agent permissions](../standards/agent-permissions.md#fairway-golf-app-dev-convex-push)).
It needs no deploy key and cannot reach production. From an up-to-date checkout
or worktree of `origin/main`:

```bash
env -u CONVEX_DEPLOY_KEY CONVEX_DEPLOYMENT=dev:amiable-cuttlefish-923 pnpm exec convex dev --once
env -u CONVEX_DEPLOY_KEY CONVEX_DEPLOYMENT=dev:amiable-cuttlefish-923 pnpm exec convex function-spec
```

The second command is read-only: check that the function you need has the
arguments `main` gives it.

- **After a merge:** the agent that merges a PR touching `convex/` checks that
  the **Convex dev** run for the merge commit is green. Only when it failed (and
  a new run on `main` fails too) does it run the manual push from updated `main`.
- **Before runtime proof:** anyone starting a dev-client, simulator or local web
  run checks that the latest **Convex dev** run on `main` is green, and only
  otherwise starts a new run (or the manual push) first.
- **Feature branches:** a branch must not leave its unmerged functions on the
  shared deployment. To try backend changes, use a `cloud` (or `local`)
  worktree ([workspaces](../standards/workspaces.md)). If a branch did push
  there (`pnpm dev:watch` or `convex dev` from the branch), push `main` back
  when done. The next **Convex dev** run also overwrites a branch's push, and a
  branch's push overwrites CI's, so the deployment shows whichever came last.
- **Course catalog:** **Convex dev** pushes functions only; it does not sync
  the catalog as production does. Run `pnpm courses:sync` (geometry import,
  then `courseCatalog:sync`) by hand on dev when you need the catalog to match
  the code.

## Regenerate `convex/_generated`

To refresh the committed Convex codegen (for example after a Convex upgrade)
without touching any shared deployment, use an anonymous local backend. Run
each command on its own, as written (the agent guard allows only these shapes):

```bash
CONVEX_AGENT_MODE=anonymous npx convex dev --once
CONVEX_AGENT_MODE=anonymous npx convex env set CLERK_JWT_ISSUER_DOMAIN https://placeholder.clerk.accounts.dev
CONVEX_AGENT_MODE=anonymous npx convex dev --once
```

In a fresh worktree the first `dev --once` configures the anonymous deployment
and then stops on the missing issuer; that is expected, because `env set` needs
a configured deployment. The second `dev --once` finishes codegen. Once the
deployment has the variable, later runs need only the last command.

- **Why `env set`:** `convex/auth.config.ts` reads
  `CLERK_JWT_ISSUER_DOMAIN`, and Convex refuses to push an auth config whose
  variable is unset (`Environment variable CLERK_JWT_ISSUER_DOMAIN is used in
  auth config file but its value was not set`). A new anonymous deployment has
  no variables, and `pnpm env:apply local --only file` writes only local files.
  Any value works for codegen, because the anonymous deployment is local and
  throwaway; signed-in calls against it will not work with the placeholder.
- **What it changes:** `convex/_generated` (commit that) and `.env.local`, where
  `convex dev` points `CONVEX_DEPLOYMENT` and `VITE_CONVEX_URL` at the local
  backend. `.env.local` stays uncommitted. `pnpm env:apply local --only file`
  rewrites `VITE_CONVEX_URL` but not `CONVEX_DEPLOYMENT`, so a worktree that
  later needs the shared dev deployment uses the explicit
  `CONVEX_DEPLOYMENT=dev:amiable-cuttlefish-923` commands above.
- **What it does not do:** it never touches the shared dev deployment
  `dev:amiable-cuttlefish-923`, and it is not a substitute for the
  **Convex dev** push above.

## Environment

- `env.manifest.ts` routes Infisical values (`/` shared, `/fairway`) through the
  `env:*` scripts ([environments](../standards/environments.md)).
- A new worktree gets its files from `node scripts/workspace.mjs prepare`, never by
  copying another checkout's. T3 runs the "Prepare worktree" action saved on its
  project; `t3.json` is only what "Import from t3.json" copies into that project.
  The command there passes `--backend none`, so the worktree uses the shared dev
  deployment. Without it, the `cloud` mode in `appelent.json` creates a Convex
  deployment per worktree. `prepare` checks only the web port (3000) and leaves
  Metro to `devbuild:ios` / `run-mobile.mjs` (8091, [mobile runbook](mobile.md#local-development)).
- `convex dev` writes `CONVEX_DEPLOYMENT` in `.env.local`.
- Which Clerk instance and Convex deployment each environment uses:
  [deploy runbook](deploy.md#auth).
