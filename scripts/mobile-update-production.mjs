// Candidate selection and gate checks for `.github/workflows/mobile-update-production.yml`
// (APP-1591, developer-home standards/releases.md 2.0.0 "Hotfix branch").
//
//   node scripts/mobile-update-production.mjs resolve-ref
//   node scripts/mobile-update-production.mjs gate
//
// Only Node built-ins: `resolve-ref` runs before `pnpm install` so an invalid
// `ref` input fails immediately without installing dependencies.
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { realpathSync } from "node:fs";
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

/** Default git runner using `spawnSync` with no shell interpolation. */
export function createGitRunner(cwd = process.cwd()) {
	return (args) => {
		const res = spawnSync("git", args, { cwd, encoding: "utf8" });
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
 * Returns the `head_sha` of the newest completed `deploy.yml` run on `main`
 * whose `production*` jobs all succeeded, or `null` if none exists.
 */
export function findLatestProductionDeploy(repo, { ghJson = defaultGhJson } = {}) {
	const runs = ghJson(`repos/${repo}/actions/workflows/deploy.yml/runs?branch=main&status=completed&per_page=20`);
	for (const run of runs.workflow_runs ?? []) {
		const jobsPayload = ghJson(`repos/${repo}/actions/runs/${run.id}/jobs?per_page=100`);
		const prodJobs = (jobsPayload.jobs ?? []).filter(
			(job) => typeof job.name === "string" && job.name.startsWith("production"),
		);
		if (prodJobs.length > 0 && prodJobs.every((job) => job.conclusion === "success")) {
			return run.head_sha;
		}
	}
	return null;
}

function parseEpoch(value) {
	if (typeof value === "number" && Number.isFinite(value)) return Math.floor(value);
	if (typeof value === "string" && value.trim()) {
		const ms = Date.parse(value);
		if (!Number.isNaN(ms)) return Math.floor(ms / 1000);
	}
	return null;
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
	soakedAt = "",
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
	const commitEpoch = (rev) => {
		const res = git(["show", "-s", "--format=%ct", rev]);
		const n = Number(res.stdout.trim());
		return res.ok && Number.isFinite(n) ? n : null;
	};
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

		return {
			ok: true,
			mode,
			commit,
			ref: validRef,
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
		const diff = git(["diff", "--quiet", tag, commit, "--", ...BUNDLE_PATHS]);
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

		if (isAncestor(tag, mainRef)) {
			if (!isAncestor(tag, commit)) {
				return {
					ok: false,
					fail: false,
					mode,
					summaryLine: `- ${platform}: skipped, \`${tag}\` is not behind \`${shortSha(commit)}\` (production already has newer code)`,
				};
			}
		} else {
			// `tag` points to a hotfix commit off `main` (from a `release/<version>`
			// publish). Do not block future `main` updates permanently, but never
			// overwrite the hotfix with its own fork base or a pre-hotfix preview.
			const forkRes = git(["merge-base", tag, mainRef]);
			const forkBase = forkRes.ok ? forkRes.stdout.trim() : "";
			if (!forkBase || !isAncestor(forkBase, commit) || commit === forkBase) {
				const baseNote = forkBase ? ` off \`${shortSha(forkBase)}\`` : "";
				return {
					ok: false,
					fail: false,
					mode,
					summaryLine: `- ${platform}: skipped, \`${tag}\` (hotfix${baseNote}) is not behind \`${shortSha(commit)}\` (production already has newer code)`,
				};
			}
			const tagEpoch = commitEpoch(tag);
			const candidateEpoch = parseEpoch(soakedAt) ?? commitEpoch(commit);
			if (tagEpoch !== null && candidateEpoch !== null && candidateEpoch <= tagEpoch) {
				return {
					ok: false,
					fail: false,
					mode,
					summaryLine: `- ${platform}: skipped, \`${tag}\` is a hotfix newer than soaked commit \`${shortSha(commit)}\` (production already has newer code)`,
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
			appendOutput(outputFile, { ref, commit });
			appendSummary(
				summaryFile,
				`- ${platform}: hotfix branch \`${ref}\` at \`${shortSha(commit)}\` (soak and on-main checks skipped)`,
			);
			return;
		}
		if (command === "gate") {
			const repo = process.env.GITHUB_REPOSITORY;
			const result = evaluateCandidate({
				ref: process.env.HOTFIX_REF ?? "",
				commit: process.env.COMMIT ?? "",
				platform,
				tag: process.env.TAG ?? "",
				soakedAt: process.env.SOAKED_AT ?? "",
				getDeployed: () => {
					if (!repo) throw new Error("GITHUB_REPOSITORY is not set.");
					return findLatestProductionDeploy(repo);
				},
			});
			appendSummary(summaryFile, result.summaryLine);
			if (result.ok) {
				appendOutput(outputFile, { ok: "true" });
				return;
			}
			if (result.fail) {
				emitError(result.error);
				process.exit(1);
			}
			return;
		}
		console.error("Usage: node scripts/mobile-update-production.mjs <resolve-ref | gate>");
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
