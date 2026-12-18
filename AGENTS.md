# AGENTS.md

<!-- appelent-guidelines:start -->
Before implementing or reviewing code, read CODING_STANDARDS.md.
For UI work, also read DESIGN_SYSTEM.md. Follow their task-specific links.
<!-- appelent-guidelines:end -->

Fairway is a golf companion app (web, Convex, Expo phone app, shared `packages/core`). pnpm, always.

Before the task, read the matching project doc:

| When you are… | Read |
| --- | --- |
| Running the app locally, running checks, or adding an environment variable | [Local development](docs/runbooks/development.md) |
| Changing sign-in, the app shell, or who may read or write a user's data in Convex | [App shell and access](docs/contracts/app-shell-and-access.md) |
| Adding or correcting a course, or handling a course suggestion | [Course catalog](docs/runbooks/course-catalog.md) |
| Adding a feature or a web or mobile route, or deciding which platform it ships on | [Parity ADR](docs/adr/0001-the-phone-plays-rounds-and-the-web-authors-courses.md), `packages/core/src/features.ts` |
| Touching `apps/mobile/` | [apps/mobile/AGENTS.md](apps/mobile/AGENTS.md), [Mobile](docs/runbooks/mobile.md) |
| Deploying, or changing the deploy workflows | [Deploy](docs/runbooks/deploy.md) |
| Using or changing PR previews or mobile PR builds | [Previews](docs/runbooks/previews.md) |
| Changing error reporting, source maps, or the Convex forwarder | [Sentry](docs/runbooks/sentry.md) |
| Connecting to or changing the MCP server (`/mcp`, `src/lib/mcp/`) | [MCP](docs/runbooks/mcp.md) |
| Upgrading dependencies | `upgrade-dependencies` skill; never weaken or skip a test to make an upgrade pass — stop and report |
| Reviewing the app, or capturing a user-led review session | `review-app` skill |
| Watching a PR through CI and review | `babysit-pr` skill |

`upgrade-dependencies` and `review-app` are toolkit skills from developer-home
[`toolkit/skills/`](https://github.com/AppElent/developer-home/tree/main/toolkit/skills), installed
globally with `npx skills add`. `babysit-pr` is not in the toolkit and is installed
only on Eric's Mac.

Adding, moving, or finding docs: [docs map](docs/README.md).

## Factory workflow

Follow the [factory runbook](https://github.com/AppElent/developer-home/blob/main/RUNBOOK.md) at `~/Developer/developer-home/RUNBOOK.md` for ownership, delivery, review and approvals.

Linear team `APP`, `app:fairway`. Use `<type>/app-123-short-slug`. Link the issue in the PR, explain the risk and match the `blast-radius:*` label. Attach UI evidence when relevant. Never read production secrets, run direct production deploys from the Mac, or approve manual production releases. Bounded, reviewed PR merges to `main` through CI follow `RUNBOOK.md`.
