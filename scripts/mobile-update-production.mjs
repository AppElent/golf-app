// Candidate selection and gate checks for `.github/workflows/mobile-update-production.yml`
// (APP-1591, developer-home standards/releases.md 2.0.0 "Hotfix branch").
//
//   node scripts/mobile-update-production.mjs resolve-ref
//   node scripts/mobile-update-production.mjs gate
//   node scripts/mobile-update-production.mjs reconcile
//
// Only Node built-ins: it runs in jobs that never install the workspace, which
// hold EXPO_TOKEN (APP-2015).
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Strict SemVer hotfix branch name: `release/<MAJOR>.<MINOR>.<PATCH>`. */
export const HOTFIX_REF_RE = /^release\/(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

const COMMIT_SHA_RE = /^[0-9a-f]{40}$/i;
const BUNDLE_PATHS = ["apps/mobile", "packages/core", "pnpm-lock.yaml"];

function shortSha(sha) {
	return sha.slice(0, 7);
}

/**
 * Validates the `workflow_dispatch` `ref` input.
 * Empty/unset means the regular daily soaked-commit path; any non-empty value
 * must strictly match `release/<MAJOR>.<MINOR>.<PATCH>` before any git call.
 */
export function validateHotfixRef(raw) {
	if (raw === undefined || raw === null || raw === "") {
		return { mode: "daily", ref: null };
	}
	if (typeof raw !== "string" || !HOTFIX_REF_RE.test(raw)) {
		throw new Error(
			`Invalid ref ${JSON.stringify(raw)}: expected release/<MAJOR>.<MINOR>.<PATCH> (for example release/1.0.0).`,
		);
	}
	return { mode: "hotfix", ref: raw };
}

/**
 * Git config that authenticates github.com with `token` for one git process,
 * as actions/checkout would have persisted it. The OTA workflows check out
 * without persisted credentials (APP-1999); only steps that set GH_TOKEN
 * get it. Empty when there is no token.
 */
export function gitAuthEnv(token) {
	if (!token) return {};
	const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
	return {
		GIT_CONFIG_COUNT: "1",
		GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
		GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}`,
	};
}

/** Default git runner using `spawnSync` with no shell interpolation. */
export function createGitRunner(cwd = process.cwd(), { token = process.env.GH_TOKEN } = {}) {
	const env = { ...process.env, ...gitAuthEnv(token) };
	return (args) => {
		const res = spawnSync("git", args, { cwd, encoding: "utf8", env });
		if (res.error) throw res.error;
		return {
			ok: res.status === 0,
			status: res.status ?? 1,
			stdout: res.stdout ?? "",
			stderr: res.stderr ?? "",
		};
	};
}

/** Default GitHub REST helper via `gh api` (no shell interpolation). */
export function defaultGhJson(endpoint) {
	const stdout = execFileSync("gh", ["api", endpoint], {
		encoding: "utf8",
		maxBuffer: 16 * 1024 * 1024,
	});
	return JSON.parse(stdout);
}

/**
 * Validates `ref`, confirms `refs/heads/<ref>` exists on `origin`, fetches it
 * into `refs/remotes/origin/<ref>`, and returns its resolved head commit SHA.
 */
export function resolveHotfixBranch(ref, { git = createGitRunner() } = {}) {
	const validated = validateHotfixRef(ref);
	if (validated.mode !== "hotfix") {
		throw new Error("resolveHotfixBranch requires a non-empty release/<MAJOR>.<MINOR>.<PATCH> ref.");
	}

	const expectedRef = `refs/heads/${validated.ref}`;
	const ls = git(["ls-remote", "--heads", "origin", expectedRef]);
	if (!ls.ok) {
		throw new Error(`Failed to query origin for "${validated.ref}": ${ls.stderr.trim() || "git ls-remote failed"}`);
	}
	const found = ls.stdout
		.trim()
		.split("\n")
		.filter(Boolean)
		.map((line) => line.split("\t"))
		.find(([sha, name]) => COMMIT_SHA_RE.test(sha ?? "") && name === expectedRef);
	if (!found) {
		throw new Error(`Hotfix branch "${validated.ref}" does not exist on origin.`);
	}

	const remoteRef = `refs/remotes/origin/${validated.ref}`;
	const fetched = git(["fetch", "--no-tags", "origin", `+${expectedRef}:${remoteRef}`]);
	if (!fetched.ok) {
		throw new Error(
			`Failed to fetch hotfix branch "${validated.ref}" from origin: ${fetched.stderr.trim() || "git fetch failed"}`,
		);
	}

	const rev = git(["rev-parse", "--verify", `${remoteRef}^{commit}`]);
	const commit = rev.stdout.trim();
	if (!rev.ok || !COMMIT_SHA_RE.test(commit)) {
		throw new Error(`Could not resolve commit for hotfix branch "${validated.ref}".`);
	}
	return { ref: validated.ref, commit };
}

/**
 * Returns the `head_sha` of the most recently deployed `deploy.yml` run on `main`
 * whose `production*` jobs all succeeded, or `null` if none exists.
 */
export function findLatestProductionDeploy(repo, { ghJson = defaultGhJson } = {}) {
	const runs = ghJson(`repos/${repo}/actions/workflows/deploy.yml/runs?branch=main&per_page=20`);
	// Production can finish before the downstream mobile job, and an older
	// workflow can deploy later than one started more recently.
	let latest = null;
	let latestTime = -1;
	for (const run of runs.workflow_runs ?? []) {
		const jobsPayload = ghJson(`repos/${repo}/actions/runs/${run.id}/jobs?per_page=100`);
		const prodJobs = (jobsPayload.jobs ?? []).filter(
			(job) => typeof job.name === "string" && job.name.startsWith("production"),
		);
		if (prodJobs.length > 0 && prodJobs.every((job) => job.conclusion === "success")) {
			const finished = Math.max(...prodJobs.map(job => Date.parse(job.completed_at) || 0));
			if (finished > latestTime) {
				latestTime = finished;
				latest = run.head_sha;
			}
		}
	}
	return latest;
}

/**
 * Evaluates the commit gate for either the daily soaked-commit path or a manual
 * `release/<version>` hotfix publish.
 *
 * Returns:
 * - `{ ok: true, mode, commit, ref, summaryLine? }`
 * - `{ ok: false, fail: false, mode: "daily", summaryLine }` (skip cleanly)
 * - `{ ok: false, fail: true, mode: "hotfix", error, summaryLine }` (fail run)
 */
export function evaluateCandidate({
	ref = "",
	commit,
	platform,
	tag,
	mainRef = "HEAD",
	deployed,
	getDeployed,
	git = createGitRunner(),
}) {
	const { mode, ref: validRef } = validateHotfixRef(ref);
	if (typeof commit !== "string" || !COMMIT_SHA_RE.test(commit)) {
		const error = `Invalid candidate commit ${JSON.stringify(commit)}.`;
		return { ok: false, fail: true, mode, error, summaryLine: `- ${platform}: failed, ${error}` };
	}

	const isAncestor = (ancestor, descendant) => git(["merge-base", "--is-ancestor", ancestor, descendant]).ok;
	const resolveDeployed = () => {
		const sha = deployed !== undefined ? deployed : getDeployed ? getDeployed() : null;
		if (!sha) return null;
		if (!COMMIT_SHA_RE.test(sha)) {
			throw new Error(`Invalid deployed commit SHA from GitHub API: ${JSON.stringify(sha)}`);
		}
		if (!git(["cat-file", "-e", `${sha}^{commit}`]).ok) {
			git(["fetch", "--no-tags", "origin", "main"]);
		}
		return sha;
	};

	if (mode === "hotfix") {
		const forkRes = git(["merge-base", commit, mainRef]);
		const forkBase = forkRes.ok ? forkRes.stdout.trim() : "";
		if (!forkBase || !COMMIT_SHA_RE.test(forkBase)) {
			const error = `Hotfix branch "${validRef}" (${shortSha(commit)}) shares no history with main; refusing to publish.`;
			return {
				ok: false,
				fail: true,
				mode,
				error,
				summaryLine: `- ${platform}: failed, hotfix \`${validRef}\` (\`${shortSha(commit)}\`) shares no history with main`,
			};
		}

		const latestDeployed = resolveDeployed();
		if (!latestDeployed) {
			const error = `No successful production deploy on main found; refusing to publish hotfix "${validRef}".`;
			return {
				ok: false,
				fail: true,
				mode,
				error,
				summaryLine: `- ${platform}: failed, no successful production deploy on main found for hotfix \`${validRef}\``,
			};
		}

		if (!isAncestor(forkBase, latestDeployed)) {
			const error = `Hotfix branch "${validRef}" is based on ${shortSha(forkBase)}, which is not in the latest successful production deploy on main (${shortSha(latestDeployed)}); refusing to publish.`;
			return {
				ok: false,
				fail: true,
				mode,
				error,
				summaryLine: `- ${platform}: failed, hotfix \`${validRef}\` base \`${shortSha(forkBase)}\` is not in the latest successful production deploy on main (\`${shortSha(latestDeployed)}\`)`,
			};
		}

		// If the fix already reached main, the current merge base can be
		// the fix itself. Preserve the delta from the original store tag.
		const store = git(["rev-parse", "--verify", `refs/tags/v${validRef.slice("release/".length)}^{commit}`]);
		const patchBase = store.ok ? store.stdout.trim() : forkBase;
		if (patchBase === commit || !isAncestor(patchBase, commit)) {
			throw new Error("Cannot establish a hotfix delta from the store build.");
		}
		return {
			ok: true,
			mode,
			commit,
			ref: validRef,
			patchBase,
			summaryLine: `- ${platform}: production backend verified (latest production deploy \`${shortSha(latestDeployed)}\` includes hotfix base \`${shortSha(forkBase)}\`)`,
		};
	}

	// Daily (or manual without `ref`) path: must be in main's history.
	if (!isAncestor(commit, mainRef)) {
		return {
			ok: false,
			fail: false,
			mode,
			summaryLine: `- ${platform}: skipped, soaked commit \`${shortSha(commit)}\` is not in main's history`,
		};
	}

	if (tag && git(["rev-parse", "-q", "--verify", `refs/tags/${tag}`]).ok) {
		const diff = git(["diff", "--quiet", `refs/tags/${tag}`, commit, "--", ...BUNDLE_PATHS]);
		if (diff.status === 0) {
			return {
				ok: false,
				fail: false,
				mode,
				summaryLine: `- ${platform}: skipped, nothing the app bundles changed between \`${tag}\` and \`${shortSha(commit)}\``,
			};
		}
		if (diff.status !== 1) {
			throw new Error(`git diff failed comparing ${tag} and ${shortSha(commit)}: ${diff.stderr.trim()}`);
		}

		// A preview timestamp cannot prove the fix landed. For a squash or
		// cherry-pick, a clean merge must leave the candidate tree unchanged.
		const published = `refs/tags/${tag}`;
		// An ancestry-only merge can discard the fix. Replay the original
		// delta even after main has merged the hotfix branch.
		const subject = git(["for-each-ref", "--format=%(objecttype) %(subject)", published]);
		if (!subject.ok) throw new Error("Cannot read production tag metadata.");
		const base = subject.stdout.trim().match(/^tag hotfix-base ([0-9a-f]{40})$/)?.[1];
		if (base || !isAncestor(published, commit)) {
			if (!base && isAncestor(published, mainRef)) {
				return {
					ok: false,
					fail: false,
					mode,
					summaryLine: `- ${platform}: skipped, \`${tag}\` is not behind \`${shortSha(commit)}\` (production already has newer code)`,
				};
			}
			const merge = git(["merge-tree", "--write-tree", ...(base ? [`--merge-base=${base}`] : []), commit, published]);
			const tree = git(["rev-parse", "--verify", `${commit}^{tree}`]);
			if (!merge.ok || !tree.ok || merge.stdout.trim() !== tree.stdout.trim()) {
				return {
					ok: false,
					fail: false,
					mode,
					summaryLine: `- ${platform}: skipped, cannot confirm ${shortSha(commit)} includes hotfix ${tag}`,
				};
			}
		}
	}

	const latestDeployed = resolveDeployed();
	if (!latestDeployed || !isAncestor(commit, latestDeployed)) {
		return {
			ok: false,
			fail: false,
			mode,
			summaryLine: `- ${platform}: skipped, no successful production deploy on main includes \`${shortSha(commit)}\` yet`,
		};
	}

	return { ok: true, mode, commit, ref: null };
}

/** The environment for installed CLIs such as eas: without the GitHub token, which only `gh` and git need. */
export function withoutGitHubToken(env = process.env) {
	const { GH_TOKEN: _gh, GITHUB_TOKEN: _github, ...rest } = env;
	return rest;
}

// `eas` from .github/actions/eas-cli, in the project scripts/ota-publish.mjs
// writes: the jobs that hold EXPO_TOKEN never install the workspace (APP-2015).
function easJson(args, missingMessage) {
	const cwd = process.env.EAS_PROJECT_DIR;
	if (!cwd) throw new Error("EAS_PROJECT_DIR is not set.");
	const result = spawnSync("eas", [...args, "--json"], {
		cwd,
		encoding: "utf8",
		env: withoutGitHubToken(),
	});
	if (result.error) throw result.error;
	if (result.status !== 0) {
		if (missingMessage && result.stderr.includes(missingMessage)) return null;
		throw new Error(`EAS ${args[0]} failed while checking production. Publication blocked.`);
	}
	const data = JSON.parse(result.stdout);
	if (!data) throw new Error(`Empty EAS ${args[0]} response.`);
	return data;
}

function fullyPublished(group) {
	return group?.group && group.branch === "production" && group.isRollBackToEmbedded === false &&
		(group.rolloutPercentage == null || group.rolloutPercentage === 100);
}

// A republish looks like a normal full rollout, even when it undoes a
// release. Compare group IDs, since the same commit can be published twice.
function checkRuntime(platform, runtime, git, eas) {
	const marker = `ota-runtime-${platform}-${runtime}`;
	const ref = `refs/tags/${marker}`;
	const recorded = git(["for-each-ref", "--format=%(objecttype) %(subject)", ref]);
	if (!recorded.ok) throw new Error(`Cannot read ${marker}.`);
	const history = eas(["update:list", "--branch", "production", "--platform", platform,
		"--runtime-version", runtime, "--limit", "1", "--non-interactive"], 'Could not find branch "production"');
	const groups = history === null ? [] : history.currentPage;
	if (!Array.isArray(groups) || groups.length > 1 || (groups.length === 1 &&
		(!fullyPublished(groups[0]) || groups[0].runtimeVersion !== runtime))) {
		throw new Error("Candidate runtime has a rollback, partial rollout or unknown state. Daily promotion blocked.");
	}
	if (!groups.length && !recorded.stdout) return;
	if (!groups.length || recorded.stdout.trim() !== `tag eas-group ${groups[0].group}`) {
		throw new Error(`Production group differs from the last acknowledged group for ${marker}. Daily promotion blocked.`);
	}
}

// EAS publication and the subsequent tag push cannot be atomic. Check all
// runtimes here: a hotfix may target an older store runtime than today's main.
export function reconcileProduction(platform, tag, { git = createGitRunner(), eas = easJson, runtime, hotfix = false } = {}) {
	const channel = eas(["channel:view", "production", "--non-interactive"], "Could not find channel with the name production");
	if (channel !== null) {
		const page = channel.currentPage;
		const branches = page?.updateBranches;
		if (page?.name !== "production" || page.isPaused !== false || !Array.isArray(branches) ||
			branches.length !== 1 || branches[0].name !== "production") {
			throw new Error("Cannot confirm production channel points only to the production branch.");
		}
	}
	// A recovery hotfix may repair a stale tag or a rollback, but must
	// publish to the same branch used for the fingerprint check.
	if (hotfix) {
		if (!channel) throw new Error("Hotfix requires an existing production channel.");
		return;
	}
	if (runtime) checkRuntime(platform, runtime, git, eas);
	const ref = `refs/tags/${tag}`;
	const exists = git(["show-ref", "--verify", "--quiet", ref]);
	if (!exists.ok && exists.status !== 1) throw new Error(`Cannot read ${tag}.`);
	const tagged = exists.ok ? git(["rev-parse", "--verify", `${ref}^{commit}`]) : null;
	if (tagged && !tagged.ok) throw new Error(`Cannot resolve ${tag}.`);

	const list = eas(["update:list", "--branch", "production", "--platform", platform,
		"--limit", "1", "--non-interactive"], 'Could not find branch "production"');
	if (channel && (!list || list.name !== "production" || (list.currentPage?.length && list.id !== channel.currentPage.updateBranches[0].id))) {
		throw new Error("Cannot verify production branch identity.");
	}
	const groups = list === null ? [] : list.currentPage;
	if (!Array.isArray(groups)) throw new Error("Invalid production update list.");
	if (!tagged && groups.length === 0) return; // First publish on this platform.

	const latest = groups[0];
	if (!channel || !tagged || groups.length !== 1 || !fullyPublished(latest)) {
		throw new Error(`Cannot reconcile ${tag} with a single active production update. Daily promotion blocked.`);
	}
	const updates = eas(["update:view", latest.group]);
	const matches = updates.filter(update => update.platform?.toLowerCase() === platform);
	const live = matches[0];
	if (matches.length !== 1 || live.group !== latest.group || live.branch !== "production" ||
		live.isRollBackToEmbedded !== false || !COMMIT_SHA_RE.test(live.gitCommitHash) ||
		live.gitCommitHash !== tagged.stdout.trim()) {
		throw new Error(`Production group ${latest.group} does not match ${tag}. Check for an interrupted tag push before retrying.`);
	}
}

function appendOutput(file, pairs) {
	if (!file) return;
	for (const [key, value] of Object.entries(pairs)) {
		if (/[\r\n]/.test(String(value))) {
			throw new Error(`Refusing to write multiline GitHub output for "${key}".`);
		}
		appendFileSync(file, `${key}=${value}\n`);
	}
}

function appendSummary(file, line) {
	if (!file || !line) return;
	appendFileSync(file, `${line}\n`);
}

function emitError(message) {
	console.log(`::error::${String(message).replace(/\r?\n/g, " ")}`);
}

function runCli() {
	const [command] = process.argv.slice(2);
	const platform = process.env.PLATFORM || "unknown";
	const outputFile = process.env.GITHUB_OUTPUT;
	const summaryFile = process.env.GITHUB_STEP_SUMMARY;

	try {
		if (command === "resolve-ref") {
			const { ref, commit } = resolveHotfixBranch(process.env.HOTFIX_REF ?? "");
			// Reruns retain the original actor. Require fresh owner approval
			// for every dispatch and pin checkout to the exact reviewed SHA.
			if (process.env.GITHUB_ACTOR_ID !== "26725094" || process.env.GITHUB_RUN_ATTEMPT !== "1") {
				throw new Error("Hotfix requires a fresh dispatch by the AppElent owner account.");
			}
			if (process.env.APPROVED_SHA !== commit) {
				throw new Error(`approved_sha must match the reviewed head of ${ref} (${commit}).`);
			}
			appendOutput(outputFile, { ref, commit });
			appendSummary(
				summaryFile,
				`- ${platform}: hotfix branch \`${ref}\` at \`${shortSha(commit)}\` (soak and on-main checks skipped)`,
			);
			return;
		}
		if (command === "reconcile") {
			if (!process.env.CANDIDATE_RUNTIME) throw new Error("Missing candidate runtime.");
			reconcileProduction(platform, process.env.TAG, {
				runtime: process.env.CANDIDATE_RUNTIME,
				hotfix: validateHotfixRef(process.env.HOTFIX_REF).mode === "hotfix",
			});
			return;
		}
		if (command === "gate") {
			const repo = process.env.GITHUB_REPOSITORY;
			const result = evaluateCandidate({
				ref: process.env.HOTFIX_REF ?? "",
				commit: process.env.COMMIT ?? "",
				platform,
				tag: process.env.TAG ?? "",
				getDeployed: () => {
					if (!repo) throw new Error("GITHUB_REPOSITORY is not set.");
					return findLatestProductionDeploy(repo);
				},
			});
			appendSummary(summaryFile, result.summaryLine);
			if (result.ok) {
				if (result.mode === "daily") reconcileProduction(platform, process.env.TAG);
				appendOutput(outputFile, result.patchBase ? { ok: "true", base: result.patchBase } : { ok: "true" });
				return;
			}
			if (result.fail) {
				emitError(result.error);
				process.exit(1);
			}
			return;
		}
		console.error("Usage: node scripts/mobile-update-production.mjs <resolve-ref | gate | reconcile>");
		process.exit(1);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		emitError(message);
		appendSummary(summaryFile, `- ${platform}: failed, ${message}`);
		process.exit(1);
	}
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
	runCli();
}
