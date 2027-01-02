---
type: runbook
description: Read when running, building, or releasing the Fairway mobile app (apps/mobile).
version: 2.3.0
---

# Mobile app (Fairway)

Project facts for `apps/mobile`. Shared steps live in
[mobile baseline](../standards/mobile-baseline.md); this file only binds them.

On an iOS simulator, run and drive the dev client with `node scripts/run-mobile.mjs`
([mobile run](../standards/mobile-run.md); Metro on port 8091). The simulator is the one
T3's `device_open` leases: pass its command with `up --device <command>`, and
after `down` return it with `device_close`.

## Identity

| Variant (`APP_VARIANT`) | Name | Bundle ID / package | Scheme |
| --- | --- | --- | --- |
| unset or `development` | Fairway Dev | `com.appelent.fairway.dev` | `fairway-dev` |
| `preview` | Fairway Preview | `com.appelent.fairway.preview` | `fairway-preview` |
| `production` | Fairway | `com.appelent.fairway` | `fairway` |

- EAS project: `@appelent/fairway`, ID `e42512f9-8d86-4f78-8dd5-85383f239df7`
  (`app.json` → `extra.eas.projectId`).
- Convex: the same deployment as the web app (project "golf"; dev
  `dev:amiable-cuttlefish-923`). The phone needs the cloud URL, never localhost.
  That dev deployment is shared and can lag `main`: before a dev-client or
  simulator run, push `main` to it
  ([shared dev deployment](development.md#shared-dev-deployment)).
- Clerk: the web app's Clerk application; native sign-in uses `@clerk/expo`.

## Local development

```bash
pnpm env:apply local --only file                      # writes apps/mobile/.env.local from Infisical
pnpm --filter @fairway/mobile devbuild:ios           # first time / after native changes; Metro on 8091
pnpm --filter @fairway/mobile exec expo start --dev-client --port 8091   # later sessions
pnpm test:mobile                                      # Jest (mobile only)
pnpm check && pnpm typecheck && pnpm test             # repo-wide
```

- `devbuild:ios` (`apps/mobile/scripts/devbuild-ios.mjs`; `pnpm ios` runs it too) is
  a copy of the toolkit's
  [`devbuild-ios.mjs` template](../standards/mobile-baseline/templates/devbuild-ios.mjs);
  its header explains the flags, and a fix goes into the template, not this copy.
  It runs `expo prebuild` (creates `ios/`, syncs config and pods), builds with
  `xcodebuild` and installs with `expo run:ios --binary`. Never use plain
  `expo run:ios`: since the Fairway Watch targets (APP-1297) it tries to install
  the watch app or its widget ([why](../standards/mobile-baseline.md#local-ios-builds)).
  `scripts/run-mobile.mjs up` finds its build in Xcode DerivedData.
  - Agents pass `--build-only`: it builds without installing or booting a
    simulator, and `run-mobile.mjs up` installs the build on the leased one
    ([mobile run](../standards/mobile-run.md#dev-client)).
  - Without `--device` it takes the first booted iPhone simulator, whatever its
    name, else the first available one.
  - A bare `--device` takes the one paired iPhone; `--device <name|udid>` takes a
    simulator or an iPhone by name or UDID.
  - The Metro port defaults to `runMobile.port` in `apps/mobile/package.json`
    (8091), the port `run-mobile.mjs` uses too. `--port` overrides it;
    `--no-bundler` builds and installs without opening the app or starting Metro.
  - `APP_VARIANT` defaults to `development` (Fairway Dev).
- Local iOS builds run `pod install`, which crashes with a Ruby
  `Encoding::CompatibilityError` unless the terminal's locale is UTF-8.
  `devbuild:ios` sets one itself; before `expo prebuild` or `eas build --local`,
  run `export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8` (or put it in your shell
  profile).
- Native folders (`ios/`, `android/`) are generated and gitignored. Rebuild the dev
  client after adding a native module or changing `app.json` plugins.
- Install Expo packages with `pnpm --filter @fairway/mobile exec expo install <pkg>`.
- On SDK 58, `pnpm peers check` reports a TypeScript 5 peer for
  `@expo/require-utils@55.0.8` (APP-1652). Both `eas-cli@18.13.1` via
  `@expo/config` and `@bacons/apple-targets@5.0.0` via `@expo/prebuild-config`
  still use SDK 55 tooling. Keep TypeScript 6 and recheck both paths with
  `pnpm -r why @expo/require-utils` when upgrading those dev dependencies.
- Test login: a Clerk `+clerk_test` address with code `424242` (dev instance only).
- Simulator GPS for on-course testing: set a location on a hole of the seeded
  course (De Oosterhoutse, around `51.6168,4.8700`) with the simulator's location
  setting. Play counts GPS only within the hole's reach (back tee or dogleg corner)
  + 120 m of the green.

## Environment

Values are routed by `env.manifest.ts` from Infisical (`/` shared, `/fairway`
app-specific): `pnpm env:plan <environment>`, `pnpm env:apply <environment>`,
`pnpm env:check <environment>`. Local apply writes `apps/mobile/.env.local`, and a
new worktree gets it from `node scripts/workspace.mjs prepare`. EAS `preview` (the
installed preview app) is written from `staging`: `pnpm env:apply staging --only eas`.

| Variable | Lands in | Notes |
| --- | --- | --- |
| `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` | `.env.local`, EAS development/preview/production | `pk_test_` locally and in development, `pk_live_` for preview and production |
| `EXPO_PUBLIC_CONVEX_URL` | `.env.local`, EAS development/preview/production | Dev deployment locally, production for preview/production builds |
| `EXPO_PUBLIC_TEST_USER_*` | `.env.local` only | Honoured with `pk_test_` keys only |
| `EXPO_PUBLIC_SENTRY_DSN` | EAS preview/production | No DSN → no reporting |
| `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN` | EAS preview/production | Debug-symbol and source-map upload |
| `GOOGLE_MAPS_ANDROID_API_KEY` | EAS (optional, not set) | Android satellite view only; iOS uses Apple Maps. Without it Android draws the schematic |
| `EXPO_TOKEN` | GitHub repository secret `PREVIEW_EXPO_TOKEN` | The Mobile Build and Mobile Update workflows |

## Builds

> **Android is paused (Eric, 18 Nov 2026).** Until the repository variable
> `ANDROID_ENABLED` is `true`, Mobile Build ignores `build:android`, and Mobile
> Update and Mobile Update (production) publish iOS only. Re-enable with
> `gh variable set ANDROID_ENABLED --body true` (developer-home
> `toolkit/standards/releases.md`, "Android pause").

- CI: label a PR `build:ios` / `build:android`, or run **Mobile Build** manually
  (`.github/workflows/mobile-build.yml` → `eas-local-build.yml`). Builds run
  `eas build --local` on the runner and spend no EAS Build credits.
- Cloud EAS builds and store submissions are manual release steps; nothing in CI
  submits.
- Every EAS build, cloud or `--local`, first runs the `eas-build-pre-install`
  script in `apps/mobile/package.json` (APP-1124). It sets node-datachannel to
  `false` in the build's copy of `pnpm-workspace.yaml`
  (`scripts/ci-skip-builds.mjs --if-listed`), so the install skips its prebuilt
  download from GitHub Releases, which can be refused. Only Expo Device Hub on
  a dev machine needs that binary. EAS runs the hook with `pnpm run` before
  `node_modules` exists, so each eas.json profile sets
  `pnpm_config_verify_deps_before_run=false`; without it pnpm installs first
  and the hook comes too late. The committed file keeps `true`, and the runtime
  fingerprint ignores both (`PackageJsonScriptsAll`, `EasJson`). In a cloud
  build's log, check the "Pre-install hook" and "Install dependencies" phases.
  `--if-listed` keeps the hook quiet when the ledger line is missing, so after
  renaming or reformatting that line, check the hook still logs
  "allowBuilds skips node-datachannel".
- Updates: after each production deploy, **Deploy** runs **Mobile Update**
  (`.github/workflows/mobile-update.yml`). When the app changed since the
  `ota-preview` tag, it publishes to channel `preview` per platform if
  an earlier update or a finished EAS build there has the same runtime
  fingerprint; otherwise the run summary says a `preview-internal` rebuild is
  due. A local build is not recorded on EAS: after installing one, run the
  workflow by hand with `force` once. The bundle is built in a job without
  `EXPO_TOKEN` and published by another that never installs the workspace
  ([export and publish](#export-and-publish), APP-2015). The publish job can
  only read the repository; a separate `tag` job, which installs nothing, moves
  `ota-preview` (APP-1999). Before any hand-run publish, make sure
  production Convex has the same commit: the app relies on functions and
  fields the server fills in, such as `currentHoleIndex`.
- The score sheet saves through `rounds.saveHole` (APP-145). Production Convex
  must have `saveHole` before any mobile build or OTA update that calls it
  ships; an older server rejects every score save. Merging deploys Convex
  first, so a build or update made from `main` after that deploy is safe.
- The app checks for an update on launch and on resume (at most hourly), and
  Home shows "Update ready" once one has downloaded; tapping it restarts into
  it. It never restarts by itself.

### Production updates

The store app follows channel `production`. **Mobile Update (production)**
(`.github/workflows/mobile-update-production.yml`) runs every morning at 06:23
CET (07:23 CEST) and publishes, per platform (one matrix job each), the
newest code that ran on that platform's `preview` channel for at least 24 hours, following the
[releases standard](https://github.com/AppElent/developer-home/blob/main/toolkit/standards/releases.md).
It publishes only when that commit changed what the app bundles since the
platform's `ota-production-<platform>` tag, a Deploy on `main` whose production
job succeeded includes it, and an update
or finished EAS build on `production` has the same runtime fingerprint. It
builds with `APP_VARIANT=production` and the EAS `production` environment, then
moves `ota-production-<platform>` to the commit. Before the first publish
there is no tag; the first soaked commit publishes, still fingerprint-gated.
Before checkout and again immediately before a daily publish, the gate checks
the production channel and the newest production update for that platform across all runtimes. Its commit must
match the tag. Only an empty history with no tag permits a first publish.
Each publish records the returned EAS group ID in an annotated
`ota-runtime-<platform>-<runtime>` tag on the published commit. The publish
job can only read the repository, and a job of the same run that installs
dependencies could replace its artifacts: it hands a record (commit, runtime, EAS group, run attempt) to a separate
`tag` job, which installs nothing. That job checks the record's shape, checks
the commit is on `main` (daily) or the approved hotfix head, derives the
hotfix base from Git as the gate does, and updates both tags in one atomic
push (APP-1999). Before daily publication, the newest group for the
candidate runtime must match its own tag, even after a hotfix on another
runtime. Republishing the same commit creates a different group and blocks
promotion. A new runtime can start with neither a tag nor any updates.
A rollback, ambiguous rollout, unreadable state or mismatch stops promotion.
If EAS published but the `tag` job failed, check the remote: a push can land
just before a runner fails. If the tags did not move, the next daily run
stops: [repair the tags](#repair-a-failed-tag-push) before retrying. Re-running the tag job alone fails on purpose: its record belongs
to the earlier attempt.
For a missing runtime tag (including updates predating this workflow),
verify the platform, runtime, live group ID and commit against the release
record with Eric. Restore the runtime tag on that commit with the annotation
`eas-group <group ID>`. Restore both tags together when both were lost.
Never advance either tag to a waiting preview commit to clear the error.

Production updates have no Sentry source maps yet, so their stack traces are
minified. The run summary says per platform:
published, skipped (with the reason), or **store build due**.

- A rollback on `preview` to the embedded bundle blocks promotion: the job
  publishes nothing older than it until a newer preview update has soaked.
- No decision card per daily update. It never forces past a fingerprint
  mismatch: a native change waits for a store build.
- After a publish, check Sentry for the release `fairway@<version>+<sha>`.
- Roll back a bad update and fix forward:
  `pnpm exec eas update:rollback` (pick channel `production`), or republish
  the previous group with `eas update:republish --group <id> --destination-branch production`.
  A production rollback to the embedded bundle blocks daily updates even
  after a new preview has soaked. Moving the tag alone cannot clear it.
  With Eric's approval, republish a known-good group compatible with the
  store build. If native changes on `main` prevent a fix from reaching that
  build, use the hotfix steps below.
  After republishing a good group, leave both tags unchanged to block
  daily updates. Acknowledging the new group immediately can promote the bad preview again.
  Wait until the newest preview that has soaked for 24 hours contains the fix.
  Then have the release owner acknowledge the verified live group in the
  runtime tag. Restore the platform tag only if this group is still the newest
  across all runtimes, preserving any hotfix annotation.
- Run it by hand from the Actions tab (on `main`, leaving `ref` empty) to
  publish sooner than the schedule; the same gates apply.

#### Repair a failed tag push

Both tags can still exist with their old values. **Do not republish.** For a
rollback, keep the hold above instead. Leave both tags untouched until the
newest preview that has soaked for 24 hours contains the fix.

With Eric, match the failed run's platform, runtime, full published commit
and `eas-group` ID to the live EAS production group. It must still be the
newest for that runtime and for the platform across all runtimes. Stop if
the evidence is incomplete, a rollout is ambiguous or another publish intervened.

In a fresh clone containing the published commit, set `platform`, `runtime`,
`commit` and `group` to those verified values. For a hotfix set `base` to the
full SHA after `hotfix-base` in the failed run summary. For a daily publish
set `base=''`. Inspect the remote before changing anything.

```sh
pt=ota-production-$platform
rt=ota-runtime-$platform-$runtime
git ls-remote --refs origin "refs/tags/$pt" "refs/tags/$rt"
```

The platform tag may already match if the same commit shipped again.
The runtime tag still needs the new group ID. Set `old_pt` and `old_rt` to
the respective object IDs above, even for a matching tag (use an empty
string for a missing ref). With Eric's approval, the release owner can
restore both in one push.

```sh
(
  set -eu
  git tag -fa "$rt" "$commit" -m "eas-group $group"
  if [ -n "$base" ]; then
    git tag -fa "$pt" "$commit" -m "hotfix-base $base"
  else
    git tag -f "$pt" "$commit"
  fi
  git push --atomic \
    --force-with-lease="refs/tags/$pt:$old_pt" \
    --force-with-lease="refs/tags/$rt:$old_rt" \
    origin "refs/tags/$pt" "refs/tags/$rt"
  git show-ref --tags -d "$pt" "$rt"
  git ls-remote --tags origin "refs/tags/$pt" "refs/tags/$pt^{}" \
    "refs/tags/$rt" "refs/tags/$rt^{}"
)
```

Check that the remote IDs match the local ones and both tags resolve to
the published commit (`^{}` for annotated tags). If either lease fails,
recheck Git and EAS before retrying. Never force past a changed ref.

#### Hotfix branch

Use this only for a JavaScript fix when `main` no longer matches the store
build's fingerprint.

1. Cut `release/<MAJOR>.<MINOR>.<PATCH>` from the store build's `v<version>`
   tag. Compare the branch with `ota-production-<platform>` if present.
   Carry forward any fixes the store build still needs, excluding the change
   that caused a rollback. Commit the fix and push the branch to `origin`.
2. Have Eric review the full commit SHA and its diff against the store tag,
   including any install or config code that will run with publishing credentials.
   Wait for his yes. Only the AppElent owner account (GitHub ID 26725094)
   can dispatch a hotfix. Reruns and changed branch heads require fresh approval.
3. Start **Mobile Update (production)** manually from `main` with `ref` set to
   `release/<version>` and `approved_sha` set to the reviewed 40-character SHA (or
   `gh workflow run mobile-update-production.yml --ref main -f ref=release/<version> -f approved_sha=<sha>`).
   Starting from `main` keeps the `main`-only workflow guard and runs `main`'s
   gate scripts (`scripts/mobile-update-production.mjs`, `scripts/ci-skip-builds.mjs`,
   `apps/mobile/scripts/fingerprint.mjs`).
4. The run refuses any `ref` that is not `release/<MAJOR>.<MINOR>.<PATCH>` or
   does not exist on `origin`. For a valid branch, it skips the 24-hour soak,
   on-`main`, and tag-diff checks, still verifies that the latest successful
   production Deploy on `main` includes the branch's merge-base with `main`
   (relying on backward-compatible production backend deploys) and that the
   fingerprint matches `production`. It uses the branch's `expo.version`,
   checks that the active production channel points only to the production
   branch, and moves `ota-production-<platform>` to the hotfix commit. Moving the tag
   keeps the hotfix commit reachable after the branch is deleted, lets the next
   daily run diff against what production actually runs, and prevents pre-hotfix
   soaked commits from overwriting the hotfix.
5. Check Sentry for `fairway@<version>+<sha>`, delete `release/<version>`, and
   land the same fix on `main` so the next store build keeps it. Daily updates
   resume when replaying the hotfix from the base recorded in the annotated
   tag leaves the candidate tree unchanged. A merge that drops the fix fails
   this check even if the hotfix commit appears in the history. If a port
   conflicts, keep promotion blocked and review the differences with Eric.
   Once he confirms the exact soaked commit preserves the fix, the release
   owner can replace the annotated platform tag with a lightweight tag at
   the same live commit if it is already an ancestor of that candidate.
   Otherwise integrate the hotfix into main and verify the resulting soaked
   commit first. Leave the runtime tag intact.

### Export and publish

Both Mobile Update workflows keep `EXPO_TOKEN` away from code that
`pnpm install` brings onto a runner (APP-2015). Each runs four jobs:

1. **prepare** holds the token and installs nothing from the workspace. It
   decides whether to publish (production: picks the soaked commit and runs
   the gate) and reads the `EXPO_PUBLIC_` values from the EAS environment with
   `eas env:exec`. Only those names pass on, as a job output: they end up in
   the bundle anyway. Production records its decision in an
   `ota-candidate-<platform>` artifact.
2. **export** installs the workspace and holds no secret, with read-only
   repository access. It runs the fingerprint check, then `expo config --type
   public`, `expo-updates`' `runtimeversion:resolve` and `expo export` per
   platform, with the public values and `EXPO_NO_DOTENV=1`, and uploads the
   result as an artifact.
3. **publish** holds the token and installs nothing from the workspace.
   `.github/actions/eas-cli` installs the pinned eas-cli with
   `pnpm install --frozen-lockfile --ignore-scripts` from its own lockfile in
   `$RUNNER_TEMP`. Its `pnpm-workspace.yaml` makes that folder a workspace
   root of its own, with the repository's release-age cooldown.
   `scripts/ota-publish.mjs project` (Node built-ins only) then writes
   `.ota-publish/`, a project eas-cli can publish from without loading
   anything from the export: `app.json` from the exported public config with
   plugins dropped and the slug, owner, project ID and updates URL checked
   against `apps/mobile/app.json`; `eas.json`; and an `expo-updates` stand-in
   whose `runtimeversion:resolve` prints the runtime the export resolved. It
   refuses symlinks, absolute paths and paths outside the export. The
   fingerprint match and `eas update --skip-bundler --input-dir dist-<platform>`
   run there.
4. **tag** moves the tags, as before.

Production's export and publish jobs check the candidate commit out after
their local action (`setup` or `eas-cli`) has run, then check the workflow's
own commit out again as their last step. A local action's post step reads its
`action.yml` from the workspace when the job ends, and an older candidate may
not have it (APP-2022).

The split protects the token, not the bundle: install-time code can still
change what the export job builds, as it could before. Export can replace
any artifact of its run, so production's publish checks the candidate
against the SHA-256 prepare passed it as a job output. It also refuses a
candidate from an earlier run attempt, so re-run the whole production
workflow, not only its failed jobs. Each platform runs its own prepare,
export and publish; one platform failing does not stop the other.

CI runs `scripts/ota-publish.test.mjs` a second time against the eas-cli that
`.github/actions/eas-cli` installs, so its lockfile is what the test covers.

To change the eas-cli version, set it in both `apps/mobile/package.json` and
`.github/actions/eas-cli/package.json` (a test keeps them equal), then run
`pnpm install --lockfile-only --ignore-scripts` in `.github/actions/eas-cli`.
Dependabot proposes bumps there weekly. `scripts/ota-publish.test.mjs` runs
eas-cli's own config, runtime and commit checks against the generated
project, with apps/mobile's eas-cli locally or the one in `EAS_CLI_DIR`.

### Store builds

A native change (new native module, config plugin, entitlement, Expo SDK
upgrade) changes the fingerprint. The PR's runtime comment flags it. Merge
as usual and make a new `preview-internal` build. Daily production updates
from `main` pause for the old runtime. For an urgent JavaScript fix, follow
the [hotfix branch steps](#hotfix-branch) (APP-1591).

From Fairway's first App Store release onward, ship a store build within a
few days of a native change. Until then, send production builds to TestFlight
only with Eric's approval.

1. Open one PR titled `chore(release): Fairway <version>`. Bump `expo.version`
   in `apps/mobile/app.json` to the next `MINOR` after the newest `v` tag
   (`PATCH` for a hotfix store release, `MAJOR` only for a deliberate break).
   EAS manages build numbers (`autoIncrement`). OTA updates and web deploys
   leave the version unchanged.
2. Confirm the production backend matches `main` and supports both builds.
   Build the release PR's merge commit, tag that commit `v<version>` and
   push the tag.
3. The manager links the changelog (merged PR titles since the previous
   `v` tag) on Eric's decision card and uses it for the GitHub release.
   Submit only after Eric approves. Promote the production build tested on
   TestFlight to the App Store without rebuilding it.

### Versions

`expo.version` in `app.json` is the app's one SemVer; web reads it too
([deploy](deploy.md#versions)). Profile's footer shows the version, the build
number, the OTA label of the running update (`update 1.0.0 · 20 nov · a1b2c3d`,
`geen update` when the bundled code runs) and the channel. The label is
developer-home's `formatOtaLabel` (`src/updates/ota-label.mjs`, copied
unchanged); the Mobile Update workflows use the same label as the EAS update
message (`scripts/ota-label.mjs`). Updates published by CI report to Sentry as `fairway@<version>+<short sha>`
(`EXPO_PUBLIC_COMMIT_SHA`, `src/monitoring/release.ts`); a store or local
build's bundled code keeps the SDK's default release, the name its source
maps are uploaded under.

| Tag | Moved by | Points at |
| --- | --- | --- |
| `ota-preview` | Mobile Update | Last `preview` publish |
| `ota-runtime-<platform>-<runtime>` | Mobile Update (production) | Last acknowledged EAS group for that platform and runtime, annotated `eas-group <group ID>` on its commit |
| `ota-production-ios`, `ota-production-android` | Mobile Update (production) | Last `production` publish per platform (the standard's `ota-production`, split because each platform publishes on its own; moves to the hotfix commit after a `release/<version>` publish so the next daily run diffs against what production actually runs) |
| `v<version>` | The manager, per store build | The release PR's merge commit |

### On your own iPhone

Two internal builds install side by side (the phone's UDID is registered with
the Apple team on EAS; add another with `eas device:create`):

| Profile | App | JS from | Backend |
| --- | --- | --- | --- |
| `preview-internal` | Fairway Preview | bundled; updates on channel `preview` after each deploy | production Convex + Clerk production |
| `development` | Fairway Dev | Metro on your Mac (same Wi‑Fi) | `EXPO_PUBLIC_*` of EAS *development* |

```bash
cd apps/mobile
SENTRY_DISABLE_AUTO_UPLOAD=true pnpm exec eas build -p ios --profile preview-internal --local --output <dir>/preview.ipa
pnpm exec eas build -p ios --profile development   # first run: Apple login creates the ad hoc profiles
```

- Fairway Preview is the daily driver: your real account and rounds.
- There is no separate Test build (mobile-distribution 3.0): try unmerged
  backend changes with Fairway Dev against the dev deployment, and TestFlight
  testers get the production build.
- The first build per bundle ID needs an interactive Apple ID login, which
  creates the ad hoc profiles for the app and its widget extension and assigns
  the `group.<bundle ID>` app group to both; afterwards `--non-interactive`
  works. An App Store Connect API key (`EXPO_ASC_*`) can register the bundle
  IDs and capabilities but cannot assign app groups, so its profiles fail
  signing with "doesn't support the group… App Group".
- `development` sets `SENTRY_DISABLE_AUTO_UPLOAD`: the *development*
  EAS environment has no Sentry token, and a Release build fails on the upload.
  A local `preview-internal` build sets it on the command line, as CI does.
- Clerk accounts on the test instance are separate from production. An account
  made there with Apple or Microsoft has no password: sign in with Apple,
  Microsoft or an email code.
- Native sign-in (Apple) needs the bundle ID registered as an iOS app on the
  Clerk instance (team `D8AMB5N29A`), and Microsoft needs
  `<scheme>://sso-callback` allowlisted. Test instance (shared with other
  apps): `.dev`, `.preview`. Production instance: `.preview`; add
  `com.appelent.fairway` before the first store build. Callbacks: all three
  schemes on the instance their builds use.

### Runtime fingerprint check

**Mobile runtime** (`.github/workflows/mobile-runtime.yml`) runs on PRs that
touch the app or the lockfile. It compares the PR's runtime fingerprints with
the base branch's (`apps/mobile/scripts/fingerprint.mjs diff`) and comments
whether merging needs new builds. It also lists version changes of the
packages in `WATCHED` (`@clerk/expo`, `expo-application`), and its last step
(`fingerprint.mjs check`) fails the PR when a fingerprint (any variant, iOS or
Android) misses a watched package or any module that Expo autolinking links for
that platform (`expo-modules-autolinking resolve --platform apple|android`), so an
iOS-only module is never expected on Android. Mobile Update runs the same check
before it publishes. Its tests run with `pnpm test`
(`apps/mobile/scripts/fingerprint.test.mjs`), including the CLI's exit code
against fixture fingerprints.

- `@clerk/expo` 4.15.0 enforces the Clerk Dashboard's minimum app version per
  bundle ID. It reads the build's version through `expo-application`; without
  that module the check always reports "supported".
- `@expo/fingerprint` 0.21.7 threw on expo-widgets' Maven gradle plugin (no
  `sourceDir`) and dropped every Expo module from the Android fingerprint
  (APP-71). Expo 58.1.3 requires the fixed version range `^0.22.0` directly.

```bash
node apps/mobile/scripts/fingerprint.mjs            # hashes per variant
node apps/mobile/scripts/fingerprint.mjs check      # autolinked modules + watched packages present
node apps/mobile/scripts/fingerprint.mjs diff <base checkout>
```

### Preview sign-in test

`apps/mobile/.maestro/preview-sign-in.yaml` signs in to a Fairway Preview
build (`com.appelent.fairway.preview`) and fails if sign-in breaks or Clerk's
"Update required" screen appears. Run it after a Clerk SDK bump or a change to
Clerk's minimum versions. It needs a Preview build on the Clerk **test**
instance with the dev-login credentials from `.env.local`; never a `pk_live_`
build.

```bash
pnpm env:apply local --only file          # or copy apps/mobile/.env.local from the main checkout
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8   # pod install crashes without a UTF-8 locale
cd apps/mobile
APP_VARIANT=preview pnpm exec expo prebuild -p ios --clean   # --clean: ios/ may hold another variant
cd ios && APP_VARIANT=preview SENTRY_DISABLE_AUTO_UPLOAD=true xcodebuild \
  -workspace FairwayPreview.xcworkspace -scheme FairwayPreview \
  -configuration Release -sdk iphonesimulator -derivedDataPath build/dd \
  -destination id=<simulator udid> CODE_SIGN_IDENTITY=- CODE_SIGN_STYLE=Manual \
  DEVELOPMENT_TEAM= PROVISIONING_PROFILE_SPECIFIER= build
xcrun simctl install <simulator udid> build/dd/Build/Products/Release-iphonesimulator/FairwayPreview.app
cd .. && pnpm e2e:preview-sign-in         # maestro test .maestro/preview-sign-in.yaml
```

- Build with `xcodebuild` and ad hoc signing (`CODE_SIGN_IDENTITY=-`).
  `expo run:ios --configuration Release` asks for a signing certificate, and an
  unsigned build (`CODE_SIGNING_ALLOWED=NO`) has no keychain entitlement, so
  the app stalled on the splash screen in testing.

- It covers the Preview bundle ID on the test instance. The installed
  `preview-internal` build uses the production instance, whose minimum
  versions only the owner checks in the Clerk Dashboard.

- After Home appears, the flow waits up to 15 s for "Update required" before
  it asserts the screen is absent. Clerk re-reads the minimum version after
  sign-in, and a slow response would otherwise arrive after the check and
  the test would pass. Maestro counts wait timeouts from the last
  interaction, so a `waitForAnimationToEnd` right after Home restarts the
  clock; without it a slow sign-in would use up the 15 s. A passing run takes
  about 15 s longer.

#### Why it does not run in CI

It runs locally only, by decision (APP-72). A CI job would need:

- **A test-instance Preview build.** No workflow produces one. Mobile Build
  makes `development` and `preview-internal` device builds (`preview-internal`
  uses production Clerk), not a simulator `.app` for
  `com.appelent.fairway.preview` on the test instance.
- **New secrets.** The pre-filled sign-in needs `EXPO_PUBLIC_TEST_USER_EMAIL`
  and `EXPO_PUBLIC_TEST_USER_PASSWORD` in the CI build, and they would be
  embedded in the build artifact.
- **macOS minutes.** Prebuild, a Release `xcodebuild` and a simulator boot
  take tens of minutes on a `macos-26` runner per run.
- **A live network dependency.** It signs in against the shared Clerk test
  instance and Convex, so outages and rate limits would fail unrelated PRs.

The risk it guards against changes rarely: a Clerk SDK bump (Dependabot) or a
change to the minimum versions in the Clerk Dashboard. Run it by hand for
those. Revisit CI if it misses a regression.

#### Proving it fails on "Update required" (APP-108)

Done by the Clerk Dashboard owner, on the **test** instance only:

1. Build and install the Preview app as above, and run the test once. It
   should pass. The build's version is `expo.version` in
   `apps/mobile/app.json` (`1.0.0` today).
2. In the Clerk Dashboard (test instance), find the iOS native app
   `com.appelent.fairway.preview` and set its minimum app version above the
   build's version (for example `99.0.0`). Leave the other bundle IDs alone;
   the test instance is shared with other apps.
3. Run `pnpm e2e:preview-sign-in` from `apps/mobile` again. It must fail,
   and the "Update required" screen must be on the simulator when it does
   (Maestro's failure screenshot shows it). Clerk can block before the
   sign-in screen, at sign-in or after Home, so the failing step may be any
   of the waits or an `Update required` assertion. A pass here means the
   test is blind; reopen APP-72.
4. Remove the minimum version, run the test again, and confirm it passes.
   Record both runs (pass/fail output) on APP-108.

### TestFlight and the App Store

The App Store Connect app is `6833832527` (`submit.production.ios.ascAppId` in
`eas.json`); the store name is "Fairway: Golf GPS & Scorecard" ("…& Scorekaart"
in nl-NL). Production builds use production Clerk and Convex, so deploy the
backend first. Build and upload:

```bash
cd apps/mobile
APP_VARIANT=production pnpm exec eas build -p ios --profile production
# eas submit --non-interactive cannot set up an App Store Connect API key, so upload the IPA with asc:
curl -sSLo Fairway.ipa "$(pnpm exec eas build:view <BUILD_ID> --json | jq -r .artifacts.buildUrl)"
asc builds upload --app 6833832527 --ipa Fairway.ipa --wait
```

External testers join through the **Public** group's link,
`https://testflight.apple.com/join/5SAF8udZ`. Add each new build to that group
(`asc builds add-groups --app 6833832527 --latest --group 764aa696-537e-4ac1-8690-af453a3f77ae --submit --confirm`)
and give it What to Test notes (`asc builds test-notes create`, en-US and nl-NL);
a new version needs Beta App Review again. `asc status --app 6833832527` shows
where things stand, and `asc validate --app 6833832527 --version <v>` lists what
still blocks App Review. Review needs these fields:

| Field | Value |
| --- | --- |
| Privacy Policy URL (App Information) | `https://appelent.nl/en/privacy#app-fairway` (English), `https://appelent.nl/privacy#app-fairway` (Dutch) |
| Support URL, Marketing URL | `https://appelent.nl/en/support` (Dutch: `https://appelent.nl/support`), `https://fairway.appelent.nl` |
| Feedback email | `privacy@appelent.nl` (Cloudflare Email Routing forwards it) |
| Sign-in for review | `appreview@appelent.nl` in production Clerk, shared with the other Appelent apps; its password is set in the Clerk dashboard |
| Review notes | The catalog covers Dutch courses only; Profile → Course simulator plays a course from anywhere |
| App Privacy | Email, name, user ID, precise location (marked shots), user content (rounds; Photos or Videos: the scorecard photo a course suggestion may carry, used for app functionality) and problem reports (customer support, which may hold a name and email) linked to the user; crash and diagnostic data not linked; nothing used for tracking |
| Categories, age rating | Sports, then Health & Fitness; every age-rating answer "none" |
| Pricing and availability | Free, every territory, new territories included |
| Content rights | Uses third-party content with the rights to it: the OpenStreetMap course layouts (ODbL), credited as "© OpenStreetMap contributors" under every hole map on web and phone. Keep that credit wherever OSM data is drawn |

Profile links to the shared policy on appelent.nl (`packages/core/src/legal.ts`). Profile → Delete
account deletes the shared Appelent Clerk user, so a review that tests it removes
the reviewer for every Appelent app: recreate it before the next submission.

#### Store screenshots

`node scripts/store-screenshots.mjs --issue APP-433 --name fairway --devices iphone`
(synced from developer-home; [mobile run](../standards/mobile-run.md#store-screenshots))
makes the iPhone 6.9" set in en-US and nl-NL under
`~/Developer/.screenshots/APP-433/fairway/`. It drives
`apps/mobile/.maestro/store-screenshots.yaml` on the dev client, with the labels
of `store-screenshots.json`. It needs:

- A dev client build of `com.appelent.fairway.dev`. The script looks in Xcode
  DerivedData and `~/Developer/.builds/<checkout folder>/`; for a build elsewhere set
  `RUN_MOBILE_APP=/path/FairwayDev.app`.
- `apps/mobile/.env.local` with the dev-login credentials (the flow signs in with the
  pre-filled form and never shows the sign-in screen or Profile, which carry the
  test email).
- A dev Convex deployment with the catalog synced (`pnpm courses:sync`) and the
  demo data for the test user: three finished rounds and a round in progress on hole
  5 of De Oosterhoutse. Seed it through a throwaway public wrapper, as
  [Local development](development.md) describes for `seed:seedDummyData`.
- The flow only reads. The simulator location is set on hole 5 with Maestro's
  `setLocation`, so the live distances show.

Fairway is iPhone-only (`supportsTablet: false`), so there is no iPad set and the
store does not ask for one: always pass `--devices iphone`. The set is the home
screen, the live hole, the live scorecard, stats and a finished round. The course
picker and round setup are not in it: with a round in progress they show "A round is
in progress".

Store screenshots are 1320×2868 (iPhone 6.9"), one set per locale. Upload with
`asc screenshots upload --app 6833832527 --version <v> --locale <l> --path <dir> --device-type IPHONE_69`
after reading the contact sheets; never `--replace` an existing set without Eric's go.

## App links

Production and Preview claim `https://fairway.appelent.nl/live/<code>`, a
competition's leaderboard ([app links standard](../standards/app-links.md),
APP-124). Development claims nothing.

- **What opens.** The organiser lands on the competition's manage screen; anyone
  else, signed out included, gets the board in the default browser (Safari unless
  the user picked another), then home
  (`app/live/[code].tsx`, `competitions.mineByCode`). The browser, not the in-app
  browser: a scorer's flight key lives in the browser's storage, which the in-app
  browser does not share. The app opens `/live/<code>?open=web`, which the AASA
  excludes, so iOS does not hand it back. A lowercase code opens too, as on the
  web. The scorer's card (`/live/<code>/score`) and the code form (`/live/`)
  are never claimed.
- **Signed out.** The board is public, so it opens at once, without sign-in.
  The link is also held in memory (`src/lib/pending-link.ts`): an organiser who
  signs in next lands on their competition; anyone else goes home, without the
  board a second time.
- **One list.** `src/lib/app-links.ts` holds the links, the host, the schemes and
  the AASA. `app.config.ts`, `app/+native-intent.tsx` and
  `scripts/app-links.test.ts` read it. After a change, rewrite
  `public/.well-known/apple-app-site-association` from `fairwayAasa()`; the test
  fails until the file matches. The AASA claims `/live/??????`, exactly a code,
  because `*` would also match `/live/` and `/live/<code>/score`, and excludes
  it first with `?open=web`.
- **Logins.** The same association (`webcredentials`) lets password managers
  offer the website's saved Fairway login in the app.
- **First claiming build.** The Associated Domains capability must be on each App
  ID first. Eric runs, signed in to Apple, once per profile:
  `eas credentials -p ios` (pick `preview-internal`, then `production`), from
  `apps/mobile`. A build before that fails at signing with "doesn't include the
  Associated Domains capability".
- **Verify.** `curl -sI https://fairway.appelent.nl/.well-known/apple-app-site-association`
  answers `200` and `application/json`. On the phone, tap a board link in Notes
  or Messages (Safari's address bar never opens an app). iOS reads the AASA
  through Apple's CDN, up to a day late:
  `https://app-site-association.cdn-apple.com/a/v1/fairway.appelent.nl`.

## Runtime notes

- Online first: Convex is the source of truth; a write counts as saved when the
  server acknowledges it. Anything stored on the phone (`expo-sqlite/kv-store`
  preferences, the query cache) can be deleted at any time without data loss.
- "GPS while locked" (Profile, and on iPhone Play's round menu) is opt-in, needs
  Always location, and runs background updates only while the Play screen is
  mounted. Switching it during a round starts or ends them and the live hole
  card (Lock Screen and Apple Watch Smart Stack) at once. When Always is withdrawn
  in Settings, the switch shows off and both stop on return to the app, as does a
  card from before a restart while Play is not open; the choice stays stored, so
  all three come back with Always. The permission is read at launch, behind the
  splash, and each time the app becomes active; until a read answers, all three
  stay off. The card starts only
  with a fix on the hole being played, never in a simulated round. A start iOS
  refuses reaches Sentry once per launch as "Live hole card refused", with the
  error class only; Live Activities switched off in Settings is not reported. On iOS the "Change to
  Always" request resolves while its prompt is still open. iOS 27 does not report an
  open prompt, only `inactive` then `active` after it closes, so
  `background-location-preference.ts` waits for that (60 s at most) and remembers
  on the phone that iOS has asked (`fairway:always-location-asked`): the next time
  no prompt comes and it explains Settings at once.
- Monitoring: Sentry project `appelent/fairway` (`src/monitoring/`). Errors
  only — no tracing, replay, sessions or screenshots — with user, request and
  console breadcrumbs dropped (`options.ts`). Reports from preview/production
  builds; a development bundle stays silent unless
  `EXPO_PUBLIC_SENTRY_DEBUG=1`. "Report a problem" opens Sentry User Feedback
  when reporting is on, otherwise shows an explanation. Shaking the phone opens
  the same form (`src/monitoring/shake-to-report.ts`, APP-438), except while
  something is presented over the screen: a sheet or `Modal`, an alert, action
  sheet or share sheet (`native-presentation.ts`), the in-app browser
  (`openBrowser`), a long-press context menu, or a Clerk social sign-in. iOS
  would refuse the form under it and leave only its backdrop. Present anything
  new through those wrappers, or hold shake with `holdShakeToReport` /
  `useShakeToReportBlocker`. Failed Convex crons and scheduled jobs report
  themselves, see [Sentry](sentry.md).
- Courses: the catalog is read-only on the phone; round setup links to
  "Suggest a correction". See [course catalog](course-catalog.md).

## Fairway Watch

The watchOS companion (APP-1106, [design](../../designs/watch/play_final.md)):
the round being played on the iPhone, its Front/Center/Back distances, and
the owner's strokes and putts entered with the Digital Crown. It talks only
to the iPhone; the iPhone writes to Convex.

- **Code.** `apps/mobile/targets/watch/` (SwiftUI app) and
  `targets/watch-widget/` (WidgetKit complications), linked into the Xcode
  project at prebuild by `@bacons/apple-targets`. The iPhone side is the
  `modules/watch-connectivity` native module and
  `src/features/watch/round/` (`WatchRoundBridge`, mounted in the signed-in
  layout).
- **Identity.** The app's bundle ID plus `.watchkitapp` and
  `.watchkitapp.complications`; both join the app's App Group
  `group.<bundle ID>`. New App IDs need provisioning profiles with that group:
  the first EAS build per variant after this change needs Eric's interactive
  Apple login (`eas build` without `--non-interactive`, or
  `eas credentials`), and preview builds need the watch added as an ad hoc
  device (`eas device:create`).
- **Protocol.** Phone → watch: `updateApplicationContext` with the whole
  round (`watch-round-context.ts`, version `v: 1`), distances throttled to one
  update per 5 s. Watch → phone: one message per entry
  (`watch-entry.ts`): a hole move, or the owner's strokes, putts or pick-up
  with, on a par 4/5, the tee club (APP-2346,
  [design](../../designs/watch/tee-club_final.md)), answered `saved`, `rejected` (the round is no longer the
  active one, or the server can never save it: a `ConvexError`, an argument
  validation error, or 10 server errors in a row, reported to Sentry as
  "Watch entry rejected") or `retry`. The watch keeps unanswered entries on
  disk (`Core/Outbox.swift`) and sends them when the phone is back, but not
  while the phone's context says no round (signed out); the last entry per
  hole wins, and the last write to reach Convex wins. The phone checks for a
  round before each send, so a sign-out while one entry is out stops the
  rest. When the phone has no signal, an entry goes into the phone's round
  outbox (APP-1244, `src/features/rounds/outbox/`) and is answered `saved`
  at once; the outbox sends it with the phone's own offline writes when the
  socket is back. Contexts and `saved` answers travel on separate channels, so each
  carries a revision from one phone clock (`watch-context-rev.ts`): a context
  the revision taken when its round was read from Convex, a `saved` answer
  the one taken once the mutation resolved. The clock keeps its high-water
  mark in the kv-store (`fairway:watch-rev`), so a relaunch with the phone's
  clock set back still counts up, and a finished round keeps the revision of
  the read it shows. A saved entry stays shown until a
  context with a higher revision arrives (`Core/ConfirmedEntry.swift`), with
  no time limit; score values never decide it, and a later save for the same
  hole replaces it. The signed-out screens
  send the no-round context on every mount, so a sign-out clear lost to an app
  kill goes on the next launch.
- **Complications in the background.** The application context reaches the
  watch only when its app next runs. When the hole, the owner's score or the
  round state changes, the phone also sends the same context with
  `transferCurrentComplicationUserInfo`, which wakes the watch app to write
  the snapshot and reload the complications (APP-1202,
  `ComplicationTransfer.swift`). This needs a Fairway complication on the
  active watch face and budget: the system allows a limited number a day
  (`remainingComplicationUserInfoTransfers`). Without either, only the context
  goes, and the change is transferred once there is budget again. Distances
  and putts never spend budget. Both channels carry `sentAt`, which only
  counts up; the watch keeps the newest. Simulators do not support this
  transfer, so prove a change here on a real watch.
- **Fingerprint.** `fingerprint.config.js` adds `targets/` as a source, so a
  Swift-only change gets a new runtime version and needs a new build, never an
  OTA.
- **Tests.** `pnpm --filter @fairway/mobile watch:test` runs the watch's
  Foundation-only core (`targets/Package.swift`) and the phone's transfer
  decision (`modules/watch-connectivity/Package.swift`) on the Mac, and
  `watch-tests.yml` runs it on a macOS runner for a PR that changes either.
  Jest covers the rest of the phone side and the version plugin
  (`plugins/with-extension-versions.test.js`).
- **Simulator.** Use a paired iPhone and Apple Watch simulator
  (`xcrun simctl list pairs`). Build the dev client with Xcode (the watch app
  is embedded), install the iPhone app, then install
  `Debug-watchsimulator/watch.app` on the watch. Debug builds accept three
  launch arguments, compiled out of Release: `-FairwayWatchContext <base64
  JSON>` (a context as the phone sends it), `-FairwayWatchScore "5,2"`
  (saves strokes and putts on the current hole once the round arrives) and
  `-FairwayWatchOpen score|club` (opens the score entry, or its tee club
  picker), since the watch simulator takes no scripted taps.
