---
type: record
kind: verification
description: Read for whether Fairway follows the standards the 2 Dec 2026 toolkit sync bumped, as of 2026-12-11.
version: 1.0.0
date: 2026-12-11
---

# Standards bumped by the 2 Dec 2026 toolkit sync

Revision `40b9810` (origin/main); read from source and tests, no device or backend.
Supports: [App shell and access](../contracts/app-shell-and-access.md). Scope: the
standards PR #196 (APP-1119) bumped. mcp 4.3.0 and later syncs are
[APP-1567](https://linear.app/appelent/issue/APP-1567). Follow-up:
[APP-1576](https://linear.app/appelent/issue/APP-1576).

## Findings

### dependency-updates 2.2.1 → 4.0.0: adopted

Note: a patch-only PR (`blast-radius:low`) merges on green CI without a changelog
review; auto-merge, if adopted, covers only `blast-radius:low`. 4.0.0 also dropped
the 2.1, 2.0 and 1.1 migration notes; their rules still hold.

- `.github/workflows/dependabot-blast-radius.yml` matches
  `docs/standards/dependency-updates/templates/dependabot-blast-radius.yml` byte for
  byte (`cmp`).
- `gh label list --search blast-radius:` lists `low`, `med` and `high`.
- The pin check in the standard's Verify prints nothing: every external `uses:` is
  SHA-pinned with a version comment.
- `.github/dependabot.yml:9` has the root-only npm entry, `:13-15` the cooldown and
  PR limit, `:18-34` the peer groups before the dependency-type groups, `:70` the
  composite action directory.
- No workflow enables auto-merge, and no project doc restates the old "merge by hand
  after a changelog review" default.

### convex 2.3.1 → 2.5.0: adopted

Note (From 2.3): reload the Clerk session, then pass
`checkAuthorization({ reverification: { level: "second_factor", afterMinutes: 5 } })`
before the first deletion batch.

- Shared check: `packages/core/src/account-deletion.ts:28` (`RECENT_SIGN_IN`) and
  `:123-142` (`hasRecentSignIn`: reload, then `checkAuthorization`). Tests:
  `packages/core/src/account-deletion.test.ts:57` "reloads the session, then asks
  Clerk for a sign-in within 5 minutes", plus stale-reload and account-switch cases.
- Web: `src/integrations/clerk/account-section.tsx:85` runs `hasRecentSignIn` before
  `deleteInBatches` at `:152`. Test: `account-section.test.tsx:325` "recent sign-in"
  (reload runs before the first batch; an old sign-in deletes nothing).
- Mobile: `apps/mobile/src/features/profile/settings/delete-account-screen.tsx:62-64`
  passes the shared `hasRecentSignIn` to `runAccountDeletion`, which checks it first
  (`account-deletion-model.ts:54-62`). Test: `account-deletion-model.test.ts:80`
  "a sign-in that is too old deletes nothing", for both choices.

### mcp 4.1.0 → 4.2.0: adopted

Note (From 4.1): workflow guidance moves from `instructions` into skills listed per
scope, and inferred writes ask through elicitation; both need SDK 2.x.

- SDK 2.x: `package.json:33` `@modelcontextprotocol/server` 2.4.0, served through
  `createMcpHandler` (`src/lib/mcp/handler.ts:167`).
- Short instructions: `src/lib/mcp/server.ts:17-22` names the app, the ID and
  idempotency rules, and points at the skills.
- Skills per scope: `src/lib/mcp/skills/index.ts:14` (`SKILL_SCOPES`), skills
  `log-a-past-round` and `review-my-game` with `metadata.version`. Test:
  `src/lib/mcp/handler.test.ts:693` "Fairway MCP skills".
- Elicitation: `src/lib/mcp/tools/define.ts:98-106`. Test: `handler.test.ts:755`
  "Fairway MCP elicitation". Shipped in APP-1030 (PR #174).

### auth 3.6.0 → 3.7.0: adopted, with one gap filed

Note (no migration note): use only Clerk free-plan features; keep the second-factor
and `needs_client_trust` sign-in steps.

- No Organizations, MFA enrolment or extra social connections in `src/` or
  `apps/mobile/src/` (search for `useOrganization`, `OrganizationSwitcher`, TOTP,
  backup codes, `oauth_google`).
- Web: `src/integrations/clerk/auth-gate.tsx:18` renders Clerk's `<SignIn />`, which
  runs Clerk's own second-factor and client-trust steps.
- Gap: mobile password sign-in handles only `complete`
  (`apps/mobile/src/features/auth/sign-in/use-password-sign-in.ts:36-44`); a
  `needs_client_trust` or `needs_second_factor` status ends in "Sign-in needs another
  step this app doesn't support yet". The app never had these steps. Filed as
  [APP-1576](https://linear.app/appelent/issue/APP-1576) (auth, `high`).

### sentry-monitoring 2.3.0 → 2.4.0, setup 1.1.0 → 1.2.0: adopted

Note (no migration note): failed crons and scheduled jobs report from the deployment
through the job-failure reporter, `SENTRY_DSN` on production only.

- `convex/jobFailures.ts` is the toolkit's `convex-job-failures.ts`, formatted and
  using the app's `withholdMessage`. `convex/crons.ts:6-12` runs the hourly report;
  `convex/jobFailures.test.ts:76` "runs its target as a scheduled job, except the
  report itself", and `:96-243` cover delivery, retries and the event shape.
- `env.manifest.ts:163`: `SENTRY_DSN` lands on `convex-functions` for `production`
  only.
- The bookkeeping tables are excluded from export and deletion:
  `convex/userData.ts:121-127`.
- `docs/runbooks/sentry.md:21` and `:143-165` document the reporter and keep the
  forwarder for manual runs. Shipped in APP-1032 (PR #177).

### environments 4.2.0 → 4.2.1: not applicable

Patch: wording and the example manifest only, no migration note and no rule change.
