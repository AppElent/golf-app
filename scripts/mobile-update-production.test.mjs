// @vitest-environment node
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
	createGitRunner,
	evaluateCandidate,
	gitAuthEnv,
	findLatestProductionDeploy,
	HOTFIX_REF_RE,
	reconcileProduction,
	resolveHotfixBranch,
	validateHotfixRef,
	withoutGitHubToken,
} from "./mobile-update-production.mjs";

const scriptPath = fileURLToPath(new URL("./mobile-update-production.mjs", import.meta.url));
const workflow = readFileSync(new URL("../.github/workflows/mobile-update-production.yml", import.meta.url), "utf8");

// The `run: |` block of the step with this name, dedented.
function stepScript(text, name) {
	const lines = text.split("\n");
	const at = lines.findIndex((line) => line.trim() === `- name: ${name}`);
	expect(at, `workflow has a "${name}" step`).not.toBe(-1);
	const start = lines.findIndex((line, i) => i > at && /^\s+run: \|$/.test(line));
	const indent = lines[start + 1].match(/^\s*/)[0].length;
	const body = [];
	for (const line of lines.slice(start + 1)) {
		if (line.trim() && line.match(/^\s*/)[0].length < indent) break;
		body.push(line.slice(indent));
	}
	return body.join("\n");
}

const tempDirs = [];
function makeTempDir(prefix) {
	const dir = mkdtempSync(join(tmpdir(), prefix));
	tempDirs.push(dir);
	return dir;
}

afterEach(() => {
	while (tempDirs.length > 0) {
		rmSync(tempDirs.pop(), { recursive: true, force: true });
	}
});

function git(cwd, args, env = {}) {
	return execFileSync("git", args, {
		cwd,
		encoding: "utf8",
		env: {
			...process.env,
			GIT_AUTHOR_NAME: "Test",
			GIT_AUTHOR_EMAIL: "test@example.com",
			GIT_COMMITTER_NAME: "Test",
			GIT_COMMITTER_EMAIL: "test@example.com",
			...env,
		},
	}).trim();
}

function commitFile(cwd, relPath, content, message, epochSec) {
	const full = join(cwd, relPath);
	mkdirSync(dirname(full), { recursive: true });
	writeFileSync(full, content);
	git(cwd, ["add", relPath]);
	const dateEnv =
		epochSec === undefined
			? {}
			: {
					GIT_AUTHOR_DATE: `${epochSec} +0000`,
					GIT_COMMITTER_DATE: `${epochSec} +0000`,
				};
	git(cwd, ["commit", "-q", "-m", message], dateEnv);
	return git(cwd, ["rev-parse", "HEAD"]);
}

function createRepoFixture() {
	const root = makeTempDir("fairway-prod-ota-");
	const bare = join(root, "origin.git");
	const work = join(root, "work");
	git(root, ["init", "--bare", "--initial-branch=main", bare]);
	git(root, ["clone", "-q", bare, work]);
	git(work, ["checkout", "-q", "-b", "main"]);
	return { root, bare, work };
}

// APP-1999: checkout keeps no credentials; a step with GH_TOKEN authenticates its own git calls.
describe("gitAuthEnv", () => {
	it("adds no config without a token", () => {
		expect(gitAuthEnv("")).toEqual({});
		expect(gitAuthEnv(undefined)).toEqual({});
	});

	it("sets the header actions/checkout would have persisted, for github.com only", () => {
		expect(gitAuthEnv("abc")).toEqual({
			GIT_CONFIG_COUNT: "1",
			GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
			GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${Buffer.from("x-access-token:abc").toString("base64")}`,
		});
	});

	it("reaches git through createGitRunner", () => {
		const { work } = createRepoFixture();
		const value = createGitRunner(work, { token: "abc" })(["config", "http.https://github.com/.extraheader"]);
		expect(value.stdout.trim()).toBe(gitAuthEnv("abc").GIT_CONFIG_VALUE_0);
		expect(createGitRunner(work, { token: "" })(["config", "http.https://github.com/.extraheader"]).ok).toBe(false);
	});
});

describe("withoutGitHubToken", () => {
	it("keeps the GitHub token from installed CLIs such as eas", () => {
		expect(withoutGitHubToken({ GH_TOKEN: "a", GITHUB_TOKEN: "b", EXPO_TOKEN: "c", PATH: "/bin" })).toEqual({
			EXPO_TOKEN: "c",
			PATH: "/bin",
		});
	});
});

describe("validateHotfixRef", () => {
	it("treats empty or unset ref as daily mode", () => {
		expect(validateHotfixRef("")).toEqual({ mode: "daily", ref: null });
		expect(validateHotfixRef(undefined)).toEqual({ mode: "daily", ref: null });
		expect(validateHotfixRef(null)).toEqual({ mode: "daily", ref: null });
	});

	it("accepts strict release/<MAJOR>.<MINOR>.<PATCH> branch names", () => {
		for (const valid of ["release/1.0.0", "release/0.1.0", "release/12.34.56", "release/2.0.1"]) {
			expect(HOTFIX_REF_RE.test(valid)).toBe(true);
			expect(validateHotfixRef(valid)).toEqual({ mode: "hotfix", ref: valid });
		}
	});

	it("rejects non-SemVer, whitespace, and injection payloads", () => {
		const invalid = [
			" ",
			"\t",
			"main",
			"v1.0.0",
			"refs/heads/release/1.0.0",
			"release/1.0",
			"release/1.0.0.0",
			"release/01.0.0",
			"release/1.01.0",
			"release/1.0.01",
			"release/1.0.0-rc.1",
			"release/1.0.0/extra",
			" release/1.0.0",
			"release/1.0.0 ",
			"release/1.0.0;echo pwn",
			"release/1.0.0\n::error::spoofed",
			"$(whoami)",
			"--upload-pack=evil",
			"release/1.0.0..main",
		];
		for (const ref of invalid) {
			expect(() => validateHotfixRef(ref), JSON.stringify(ref)).toThrow(
				/Invalid ref .+: expected release\/<MAJOR>\.<MINOR>\.<PATCH>/,
			);
		}
	});
});

describe("resolveHotfixBranch", () => {
	it("validates format before invoking git", () => {
		let calls = 0;
		expect(() =>
			resolveHotfixBranch("release/1.0.0;rm -rf /", {
				git: () => {
					calls += 1;
					return { ok: true, status: 0, stdout: "", stderr: "" };
				},
			}),
		).toThrow(/Invalid ref/);
		expect(calls).toBe(0);
	});

	it("fetches an existing release/<version> branch from origin and returns its head SHA", () => {
		const { bare, work } = createRepoFixture();
		const baseSha = commitFile(work, "apps/mobile/app.json", '{"expo":{"version":"1.0.0"}}\n', "v1.0.0", 1700000000);
		git(work, ["tag", "v1.0.0", baseSha]);
		git(work, ["push", "-q", "origin", "main", "--tags"]);

		// Cut release/1.0.0, push hotfix commit, then simulate a fresh main-only checkout.
		git(work, ["checkout", "-q", "-b", "release/1.0.0", "v1.0.0"]);
		const hotfixSha = commitFile(work, "apps/mobile/src/fix.ts", "export const fixed = true;\n", "hotfix", 1700003600);
		git(work, ["push", "-q", "origin", "release/1.0.0"]);

		const ciClone = makeTempDir("fairway-ci-clone-");
		git(ciClone, ["clone", "-q", "--no-local", "--single-branch", "--branch", "main", bare, "."]);
		// Confirm the hotfix commit is not present in the main-only checkout before resolution.
		expect(createGitRunner(ciClone)(["cat-file", "-e", `${hotfixSha}^{commit}`]).ok).toBe(false);

		const resolved = resolveHotfixBranch("release/1.0.0", { git: createGitRunner(ciClone) });
		expect(resolved).toEqual({ ref: "release/1.0.0", commit: hotfixSha });
		expect(createGitRunner(ciClone)(["cat-file", "-e", `${hotfixSha}^{commit}`]).ok).toBe(true);
	});

	it("fails with a clear error when the branch does not exist on origin (including prefix-only matches)", () => {
		const { bare, work } = createRepoFixture();
		commitFile(work, "apps/mobile/app.json", '{"expo":{"version":"1.0.0"}}\n', "init", 1700000000);
		git(work, ["push", "-q", "origin", "main"]);
		git(work, ["checkout", "-q", "-b", "release/1.0.0-extra"]);
		commitFile(work, "apps/mobile/src/x.ts", "export const x = 1;\n", "extra", 1700000100);
		git(work, ["push", "-q", "origin", "release/1.0.0-extra"]);

		const ciClone = makeTempDir("fairway-ci-missing-");
		git(ciClone, ["clone", "-q", "--no-local", "--single-branch", "--branch", "main", bare, "."]);

		expect(() => resolveHotfixBranch("release/1.0.0", { git: createGitRunner(ciClone) })).toThrow(
			'Hotfix branch "release/1.0.0" does not exist on origin.',
		);
		expect(() => resolveHotfixBranch("release/9.9.9", { git: createGitRunner(ciClone) })).toThrow(
			'Hotfix branch "release/9.9.9" does not exist on origin.',
		);
	});
});

describe("findLatestProductionDeploy", () => {
	it("uses production job completion order even when mobile is still running", () => {
		const sha = findLatestProductionDeploy("owner/repo", { ghJson: (endpoint) => {
			if (endpoint.includes("deploy.yml")) {
				expect(endpoint).not.toContain("status=completed");
				return { workflow_runs: [{ id: 2, head_sha: "older" }, { id: 1, head_sha: "latest", status: "in_progress" }] };
			}
			return { jobs: [
				{ name: "production / deploy", conclusion: "success", completed_at: endpoint.includes("/1/") ? "2026-12-10T12:00:00Z" : "2026-12-10T11:00:00Z" },
				{ name: "mobile", conclusion: null },
			] };
		} });
		expect(sha).toBe("latest");
	});

	it("returns the newest main deploy whose production jobs all succeeded", () => {
		const runs = {
			workflow_runs: [
				{ id: 103, head_sha: "c".repeat(40) },
				{ id: 102, head_sha: "b".repeat(40) },
				{ id: 101, head_sha: "a".repeat(40) },
			],
		};
		const jobsByRun = {
			103: { jobs: [{ name: "production / deploy", conclusion: "failure" }] },
			102: {
				jobs: [
					{ name: "production / deploy", conclusion: "success" },
					{ name: "mobile / publish", conclusion: "failure" },
				],
			},
			101: { jobs: [{ name: "production / deploy", conclusion: "success" }] },
		};
		const sha = findLatestProductionDeploy("AppElent/golf-app", {
			ghJson: (endpoint) => {
				if (endpoint.includes("/workflows/deploy.yml/runs")) return runs;
				const id = Number(endpoint.match(/\/runs\/(\d+)\/jobs/)?.[1]);
				return jobsByRun[id];
			},
		});
		expect(sha).toBe("b".repeat(40));
	});

	it("returns null when no completed run has successful production jobs", () => {
		const sha = findLatestProductionDeploy("AppElent/golf-app", {
			ghJson: (endpoint) =>
				endpoint.includes("/workflows/deploy.yml/runs")
					? { workflow_runs: [{ id: 1, head_sha: "a".repeat(40) }] }
					: { jobs: [{ name: "staging / deploy", conclusion: "success" }] },
		});
		expect(sha).toBeNull();
	});
});

describe("evaluateCandidate", () => {
	it("checks the original hotfix patch even when a merge recorded its SHA but dropped the fix", () => {
		const { work } = createRepoFixture();
		const base = commitFile(work, "apps/mobile/a.ts", "bug", "store");
		commitFile(work, "apps/mobile/b.ts", "new", "main");
		git(work, ["checkout", "-qb", "release/1.0.0", base]);
		const fix = commitFile(work, "apps/mobile/a.ts", "fixed", "fix");
		const tag = "ota-production-ios";
		git(work, ["tag", "-a", tag, fix, "-m", `hotfix-base ${base}`]);
		git(work, ["checkout", "-q", "main"]);
		git(work, ["merge", "--no-edit", "-s", "ours", fix]);
		const check = (commit) => evaluateCandidate({ commit, tag, platform: "ios", deployed: commit, git: createGitRunner(work) });
		expect(check(git(work, ["rev-parse", "HEAD"])).ok).toBe(false);
		expect(check(commitFile(work, "apps/mobile/a.ts", "fixed", "restore fix")).ok).toBe(true);
	});

	it("approves a valid hotfix branch off main while skipping soak, on-main, and tag checks", () => {
		const { work } = createRepoFixture();
		const v1 = commitFile(work, "apps/mobile/src/a.ts", "export const a = 1;\n", "v1.0.0", 1700000000);
		git(work, ["tag", "v1.0.0", v1]);
		const mainNext = commitFile(work, "apps/mobile/src/native.ts", "export const n = 1;\n", "native change", 1700010000);
		git(work, ["tag", "ota-production-ios", mainNext]);

		git(work, ["checkout", "-q", "-b", "release/1.0.0", "v1.0.0"]);
		const hotfix = commitFile(work, "apps/mobile/src/fix.ts", "export const fix = true;\n", "hotfix", 1700020000);
		git(work, ["checkout", "-q", "main"]);

		const res = evaluateCandidate({
			ref: "release/1.0.0",
			commit: hotfix,
			platform: "ios",
			tag: "ota-production-ios",
			deployed: mainNext,
			git: createGitRunner(work),
		});
		expect(res.ok).toBe(true);
		expect(res.mode).toBe("hotfix");
		expect(res.commit).toBe(hotfix);
		expect(res.summaryLine).toContain(mainNext.slice(0, 7));
		expect(res.summaryLine).toContain(v1.slice(0, 7));
	});

	it("fails loudly in hotfix mode when production deploy is missing, behind the hotfix base, or history is unrelated", () => {
		const { work } = createRepoFixture();
		const oldDeploy = commitFile(work, "apps/mobile/src/a.ts", "1\n", "old", 1700000000);
		const undeployedBase = commitFile(work, "apps/mobile/src/b.ts", "2\n", "undeployed", 1700010000);
		git(work, ["checkout", "-q", "-b", "release/1.1.0", undeployedBase]);
		const hotfix = commitFile(work, "apps/mobile/src/fix.ts", "3\n", "hotfix", 1700020000);
		git(work, ["checkout", "-q", "--orphan", "orphan-hotfix"]);
		git(work, ["rm", "-rf", "-q", "."]);
		const orphanCommit = commitFile(work, "apps/mobile/src/orphan.ts", "4\n", "orphan", 1700030000);
		git(work, ["checkout", "-q", "main"]);

		const noDeploy = evaluateCandidate({
			ref: "release/1.1.0",
			commit: hotfix,
			platform: "ios",
			tag: "ota-production-ios",
			deployed: null,
			git: createGitRunner(work),
		});
		expect(noDeploy).toMatchObject({ ok: false, fail: true });
		expect(noDeploy.error).toMatch(/No successful production deploy/);

		const behindDeploy = evaluateCandidate({
			ref: "release/1.1.0",
			commit: hotfix,
			platform: "ios",
			tag: "ota-production-ios",
			deployed: oldDeploy,
			git: createGitRunner(work),
		});
		expect(behindDeploy).toMatchObject({ ok: false, fail: true });
		expect(behindDeploy.error).toMatch(/not in the latest successful production deploy/);

		const unrelated = evaluateCandidate({
			ref: "release/1.1.0",
			commit: orphanCommit,
			platform: "ios",
			tag: "ota-production-ios",
			deployed: undeployedBase,
			git: createGitRunner(work),
		});
		expect(unrelated).toMatchObject({ ok: false, fail: true });
		expect(unrelated.error).toMatch(/shares no history with main/);
	});

	it("preserves daily soaked-commit behavior on main (pass, not on main, unchanged bundle, tag ahead, undeployed)", () => {
		const { work } = createRepoFixture();
		const c1 = commitFile(work, "apps/mobile/src/a.ts", "1\n", "c1", 1700000000);
		const c2 = commitFile(work, "README.md", "docs only\n", "c2", 1700010000);
		const c3 = commitFile(work, "apps/mobile/src/a.ts", "2\n", "c3", 1700020000);
		git(work, ["tag", "ota-production-ios", c1]);

		git(work, ["checkout", "-q", "-b", "side", c1]);
		const offMain = commitFile(work, "apps/mobile/src/side.ts", "side\n", "side", 1700030000);
		git(work, ["checkout", "-q", "main"]);

		const runner = createGitRunner(work);
		let deployLookups = 0;
		const getDeployed = () => {
			deployLookups += 1;
			return c3;
		};

		// Off-main commit skipped before calling GitHub API
		expect(evaluateCandidate({ commit: offMain, platform: "ios", tag: "ota-production-ios", getDeployed, git: runner })).toMatchObject({
			ok: false,
			fail: false,
			summaryLine: expect.stringContaining("is not in main's history"),
		});
		// Docs-only change skipped before calling GitHub API
		expect(evaluateCandidate({ commit: c2, platform: "ios", tag: "ota-production-ios", getDeployed, git: runner })).toMatchObject({
			ok: false,
			fail: false,
			summaryLine: expect.stringContaining("nothing the app bundles changed"),
		});
		expect(deployLookups).toBe(0);

		// Tag ahead of candidate skipped
		git(work, ["tag", "-f", "ota-production-ios", c3]);
		expect(evaluateCandidate({ commit: c1, platform: "ios", tag: "ota-production-ios", deployed: c3, git: runner })).toMatchObject({
			ok: false,
			fail: false,
			summaryLine: expect.stringContaining("is not behind"),
		});

		// Undeployed candidate skipped
		git(work, ["tag", "-f", "ota-production-ios", c1]);
		expect(evaluateCandidate({ commit: c3, platform: "ios", tag: "ota-production-ios", deployed: c2, git: runner })).toMatchObject({
			ok: false,
			fail: false,
			summaryLine: expect.stringContaining("no successful production deploy on main includes"),
		});

		// Valid daily candidate passes
		expect(evaluateCandidate({ commit: c3, platform: "ios", tag: "ota-production-ios", deployed: c3, git: runner })).toMatchObject({
			ok: true,
			mode: "daily",
			commit: c3,
		});
	});

	it("handles an off-main hotfix tag on subsequent daily runs without reverting the hotfix or wedging main", () => {
		const { work } = createRepoFixture();
		const v1 = commitFile(work, "apps/mobile/src/a.ts", "v1\n", "v1.0.0", 1700000000);
		git(work, ["tag", "v1.0.0", v1]);
		const preHotfixMain = commitFile(work, "docs/status.md", "preview\n", "preview before approval", 1700025000);

		// Commit fix at 1700020000, publish after preview at 1700025000 and move ota-production-ios to it.
		git(work, ["checkout", "-q", "-b", "release/1.0.0", "v1.0.0"]);
		const hotfix = commitFile(work, "apps/mobile/src/a.ts", "hotfix\n", "hotfix", 1700020000);
		git(work, ["tag", "-f", "ota-production-ios", hotfix]);
		git(work, ["checkout", "-q", "main"]);
		git(work, ["branch", "-D", "release/1.0.0"]);

		// Land hotfix + newer work on main after t=1700020000.
		const postHotfixIdentical = commitFile(work, "apps/mobile/src/a.ts", "hotfix\n", "same bundle", 1700030000);
		const postHotfixChanged = commitFile(work, "apps/mobile/src/b.ts", "v1.1\n", "v1.1", 1700040000);
		const runner = createGitRunner(work);

		// A preview published between hotfix commit and dispatch still
		// lacks the fix, regardless of its publication timestamp.
		for (const commit of [v1, preHotfixMain]) {
			expect(evaluateCandidate({
				commit, platform: "ios", tag: "ota-production-ios",
				deployed: postHotfixChanged, git: runner,
			})).toMatchObject({ ok: false, fail: false, summaryLine: expect.stringContaining("includes hotfix") });
		}

		// A post-hotfix main commit with identical bundle to the hotfix skips via diff against hotfix tag.
		expect(
			evaluateCandidate({
				commit: postHotfixIdentical,
				platform: "ios",
				tag: "ota-production-ios",
				deployed: postHotfixChanged,
				git: runner,
			}),
		).toMatchObject({ ok: false, fail: false, summaryLine: expect.stringContaining("nothing the app bundles changed") });

		// A post-hotfix main commit with bundle changes passes so daily updates resume cleanly.
		expect(
			evaluateCandidate({
				commit: postHotfixChanged,
				platform: "ios",
				tag: "ota-production-ios",
				deployed: postHotfixChanged,
				git: runner,
			}),
		).toMatchObject({ ok: true, mode: "daily", commit: postHotfixChanged });
	});
});

describe("reconcileProduction", () => {
	const tag = "ota-production-ios";
	const branch = { id: "prod-id", name: "production" };
	const channel = { currentPage: { name: "production", isPaused: false, updateBranches: [branch] } };
	const group = { group: "latest", branch: "production", isRollBackToEmbedded: false };
	const list = { ...branch, currentPage: [group] };

	it("blocks a republished rollback on R2 even after an R1 hotfix moves the platform tag", () => {
		const { work } = createRepoFixture();
		const previous = commitFile(work, "apps/mobile/a.ts", "previous", "R2");
		const hotfix = commitFile(work, "apps/mobile/a.ts", "fix", "R1");
		git(work, ["tag", tag, hotfix]);
		const marker = "ota-runtime-ios-R2";
		const check = (currentPage) => reconcileProduction("ios", tag, {
			git: createGitRunner(work), runtime: "R2",
			eas: (args) => {
				if (args[0] === "channel:view") return channel;
				if (args[0] === "update:view") return [{ ...group, platform: "ios", gitCommitHash: hotfix }];
				return args.includes("R2") ? { ...branch, currentPage } : list;
			},
		});
		const r2 = { ...group, runtimeVersion: "R2", group: "original" };
		expect(() => check([])).not.toThrow();
		expect(() => check([r2])).toThrow(/acknowledged/);
		git(work, ["tag", "-a", marker, previous, "-m", "eas-group original"]);
		expect(() => check([r2])).not.toThrow();
		expect(() => check([{ ...r2, group: "republished" }])).toThrow(/acknowledged/);
		expect(() => check([])).toThrow(/acknowledged/);
	});

	it("checks the candidate runtime even when another runtime has the newest group", () => {
		const { work } = createRepoFixture();
		const sha = commitFile(work, "apps/mobile/a.ts", "1", "release");
		git(work, ["tag", tag, sha]);
		git(work, ["tag", "-a", "ota-runtime-ios-R2", sha, "-m", "eas-group latest"]);
		const check = (candidate) => reconcileProduction("ios", tag, {
			git: createGitRunner(work), runtime: "R2",
			eas: (args) => {
				if (args[0] === "channel:view") return channel;
				if (args[0] === "update:view") return [{ ...group, platform: "ios", gitCommitHash: sha }];
				return args.includes("R2") ? { ...branch, currentPage: [candidate] } : list;
			},
		});
		expect(() => check({ ...group, runtimeVersion: "R2" })).not.toThrow();
		expect(() => check({ ...group, runtimeVersion: "R2", isRollBackToEmbedded: true })).toThrow();
		expect(() => check({ ...group, runtimeVersion: "R2", rolloutPercentage: 10 })).toThrow();
	});

	it("requires an active production route for a hotfix even during tag recovery", () => {
		const check = (page) => reconcileProduction("ios", tag, { hotfix: true, eas: () => page });
		expect(() => check(channel)).not.toThrow();
		expect(() => check(null)).toThrow();
		expect(() => check({ currentPage: { ...channel.currentPage, updateBranches: [{ name: "other" }] } })).toThrow();
	});

	it("permits first publication only with no tag and no production update", () => {
		const { work } = createRepoFixture();
		const check = (page, history) => reconcileProduction("ios", tag, {
			git: createGitRunner(work),
			eas: ([cmd]) => cmd === "channel:view" ? page : history,
		});
		expect(() => check(null, null)).not.toThrow();
		expect(() => check(channel, { ...branch, currentPage: [] })).not.toThrow();
		expect(() => check(channel, list)).toThrow(/Cannot reconcile/);
		expect(() => check(channel, {})).toThrow();
		expect(() => check(channel, null)).toThrow();
	});

	it("blocks ambiguous, rolled-back or unreadable state even when a tag exists", () => {
		const { work } = createRepoFixture();
		const sha = commitFile(work, "apps/mobile/a.ts", "1", "release", 1700000000);
		git(work, ["tag", tag, sha]);
		const live = { ...group, platform: "IOS", gitCommitHash: sha };
		const check = (page, history, updates) => reconcileProduction("ios", tag, {
			git: createGitRunner(work),
			eas: ([cmd]) => ({ "channel:view": page, "update:list": history, "update:view": updates })[cmd],
		});
		expect(() => check(channel, list, [live])).not.toThrow();
		for (const page of [null, { currentPage: { ...channel.currentPage, isPaused: true } },
			{ currentPage: { ...channel.currentPage, updateBranches: [branch, branch] } }]) {
			expect(() => check(page, list, [live])).toThrow();
		}
		for (const currentPage of [[], [{ ...group, isRollBackToEmbedded: true }], [{ ...group, rolloutPercentage: 25 }]]) {
			expect(() => check(channel, { ...branch, currentPage }, [live])).toThrow();
		}
		for (const updates of [[], [live, live], [{ ...live, gitCommitHash: null }], [{ ...live, platform: "android" }]]) {
			expect(() => check(channel, list, updates)).toThrow();
		}
	});
});

describe("CLI and workflow wiring", () => {
	it("records daily tags and atomically replaces both annotations for a hotfix", () => {
		const { work, bare } = createRepoFixture();
		const base = commitFile(work, "apps/mobile/a.ts", "1", "release");
		const tag = "ota-production-ios";
		const runtimeTag = "ota-runtime-ios-R2";
		// Run the post-publish commands of "eas update", then the tag job's "Read
		// publish record" and "Move OTA tags" (APP-1999), with a fixture file
		// and local origin. The record file and step outputs are the real handoff.
		const publishCommands = workflow.slice(workflow.indexOf("group=$(jq -er"), workflow.indexOf("version=$(jq -r .expo.version"));
		const readRecord = stepScript(workflow, "Read publish record");
		const moveTags = stepScript(workflow, "Move OTA tags");
		const checkCommit = stepScript(workflow, "Check commit");
		const moveAt = workflow.indexOf("      - name: Move OTA tags\n");
		const moveEnv = workflow.slice(moveAt, workflow.indexOf("        run: |\n", moveAt));
		expect(moveEnv).toContain("HOTFIX_REF: ${{ inputs.ref }}");
		expect(moveTags).toContain("git push --atomic");
		for (const script of [publishCommands, readRecord, checkCommit, moveTags]) expect(script).not.toContain("pnpm");
		const summary = join(work, "summary");
		const output = join(work, "output");
		const run = (script, env) => spawnSync("bash", ["-e", "-c", script], {
			cwd: work, encoding: "utf8", env: {
				PATH: process.env.PATH, RUNNER_TEMP: work, GITHUB_STEP_SUMMARY: summary, GITHUB_OUTPUT: output,
				GITHUB_RUN_ATTEMPT: "1", PLATFORM: "ios", TAG: tag, ...env,
			},
		});
		const record = (commit, response, hotfix = {}) => {
			writeFileSync(summary, "");
			writeFileSync(output, "");
			rmSync(join(work, "ota-tags"), { recursive: true, force: true });
			writeFileSync(join(work, "published.json"), response);
			const published = run(publishCommands, {
				COMMIT: commit, CANDIDATE_RUNTIME: "R2", runtime_tag: runtimeTag, ...hotfix,
			});
			if (published.status !== 0) return published;
			const read = run(readRecord, { DOWNLOAD: "success" });
			if (read.status !== 0) return read;
			const parse = () => Object.fromEntries(
				readFileSync(output, "utf8").trim().split("\n").map((line) => line.split(/=(.*)/s).slice(0, 2)),
			);
			const outputs = { record: parse() };
			writeFileSync(output, "");
			// The tag job checks the commit itself; the hotfix base never comes from the record.
			const checked = run(checkCommit, {
				COMMIT: outputs.record.commit, HOTFIX_REF: hotfix.HOTFIX_REF ?? "",
				APPROVED_SHA: hotfix.APPROVED_SHA ?? "", MAIN_SHA: git(work, ["rev-parse", "main"]),
			});
			if (checked.status !== 0) return checked;
			outputs.commit = parse();
			// Every output "Move OTA tags" reads is one an earlier step writes.
			// Map them as the step's env block does.
			const env = Object.fromEntries(
				[...moveEnv.matchAll(/^ {10}(\w+): \$\{\{ steps\.(record|commit)\.outputs\.(\w+) \}\}$/gm)].map(
					([, name, step, key]) => {
						expect(outputs[step], `${step}.${key}`).toHaveProperty(key);
						return [name, outputs[step][key]];
					},
				),
			);
			expect(Object.keys(env).sort()).toEqual(["COMMIT", "GROUP", "HOTFIX_BASE", "RUNTIME_TAG"]);
			return run(moveTags, { GH_TOKEN: "test-token", HOTFIX_REF: hotfix.HOTFIX_REF ?? "", ...env });
		};
		const group = "a41e5287-504b-4aa3-8530-57c165411a42";
		const update = { platform: "ios", branch: "production", gitCommitHash: base, group, runtimeVersion: "R2" };
		const valid = JSON.stringify([update]);
		for (const [response, candidate] of [
			[JSON.stringify([{ ...update, runtimeVersion: "R1", message: "private-token" }]), group],
			[JSON.stringify([{ ...update, group: "private-token\n::error::" }]), "unavailable"],
			[JSON.stringify([{ ...update, branch: "other", group: "private-token" }]), "unavailable"],
			[JSON.stringify([update, update]), group],
			[JSON.stringify([update, { ...update, group: "b41e5287-504b-4aa3-8530-57c165411a42" }]), "unavailable"],
			[valid + valid, "unavailable"],
			[valid + "private-token", "unavailable"],
			['[{"private-token":', "unavailable"],
		]) {
			const result = record(base, response);
			expect(result.status).toBe(1);
			expect(result.stdout + result.stderr).toBe("");
			expect(readFileSync(summary, "utf8")).toBe(
				`- EAS publish response rejected. Candidate group: ${candidate}. Both tags unchanged. Verify in EAS before retrying.\n`,
			);
			expect(git(work, ["tag", "--list"])).toBe("");
			expect(git(bare, ["tag", "--list"])).toBe("");
			expect(existsSync(join(work, "ota-tags", "record.json"))).toBe(false);
		}
		const publish = (commit, group, hotfix) =>
			record(commit, JSON.stringify([{ ...update, gitCommitHash: commit, group }]), hotfix);
		const result = publish(base, "group-2");
		expect(result.status, result.stderr).toBe(0);
		expect(git(bare, ["rev-parse", tag])).toBe(base);
		expect(git(bare, ["for-each-ref", "--format=%(subject)", `refs/tags/${runtimeTag}`])).toBe("eas-group group-2");

		const hotfix = { HOTFIX_REF: "release/1.0.0", HOTFIX_BASE: base };
		const approved = (sha) => ({ ...hotfix, APPROVED_SHA: sha });
		git(work, ["checkout", "-qb", hotfix.HOTFIX_REF]);
		const fix = commitFile(work, "apps/mobile/a.ts", "2", "hotfix");
		const published = publish(fix, "group-3", approved(fix));
		expect(published.status, published.stderr).toBe(0);
		const annotation = (name) => git(bare, [
			"for-each-ref", "--format=%(objecttype) %(*objectname) %(subject)", `refs/tags/${name}`,
		]);
		expect(annotation(tag)).toBe(`tag ${fix} hotfix-base ${base}`);
		expect(annotation(runtimeTag)).toBe(`tag ${fix} eas-group group-3`);

		// Reject only the runtime ref. A non-atomic push would still move the platform tag.
		const remoteTags = () => git(bare, ["rev-parse", tag, runtimeTag]);
		const before = remoteTags();
		const hook = join(bare, "hooks", "update");
		writeFileSync(hook, `#!/bin/sh\nif [ "$1" = "refs/tags/${runtimeTag}" ]; then echo "reject runtime" >&2; exit 1; fi\n`);
		chmodSync(hook, 0o755);
		const next = commitFile(work, "apps/mobile/a.ts", "3", "second hotfix");
		const rejected = publish(next, "group-4", approved(next));
		expect(rejected.status).not.toBe(0);
		expect(rejected.stderr).toContain("reject runtime");
		expect(remoteTags()).toBe(before);
	});

	it("writes outputs and summary on resolve-ref and sanitizes multiline invalid refs", () => {
		const { bare, work } = createRepoFixture();
		const baseSha = commitFile(work, "apps/mobile/app.json", '{"expo":{"version":"1.0.0"}}\n', "v1.0.0", 1700000000);
		git(work, ["tag", "v1.0.0", baseSha]);
		git(work, ["push", "-q", "origin", "main", "--tags"]);
		git(work, ["checkout", "-q", "-b", "release/1.0.0", "v1.0.0"]);
		const hotfixSha = commitFile(work, "apps/mobile/src/fix.ts", "export const ok = 1;\n", "fix", 1700005000);
		git(work, ["push", "-q", "origin", "release/1.0.0"]);

		const ciClone = makeTempDir("fairway-cli-");
		git(ciClone, ["clone", "-q", "--no-local", "--single-branch", "--branch", "main", bare, "."]);
		const outputFile = join(ciClone, "gh-output.txt");
		const summaryFile = join(ciClone, "gh-summary.md");

		const approval = { GITHUB_ACTOR_ID: "26725094", GITHUB_RUN_ATTEMPT: "1", APPROVED_SHA: hotfixSha };
		for (const invalid of [{ GITHUB_ACTOR_ID: "123" }, { GITHUB_RUN_ATTEMPT: "2" }, { APPROVED_SHA: baseSha }, { APPROVED_SHA: "" }]) {
			const denied = spawnSync("node", [scriptPath, "resolve-ref"], {
				cwd: ciClone, encoding: "utf8",
				env: { ...process.env, ...approval, ...invalid, HOTFIX_REF: "release/1.0.0", GITHUB_OUTPUT: outputFile },
			});
			expect(denied.status).toBe(1);
			expect(denied.stdout).toMatch(/fresh dispatch|approved_sha/);
		}
		const okRun = spawnSync("node", [scriptPath, "resolve-ref"], {
			cwd: ciClone,
			encoding: "utf8",
			env: {
				...process.env,
				...approval,
				HOTFIX_REF: "release/1.0.0",
				PLATFORM: "ios",
				GITHUB_OUTPUT: outputFile,
				GITHUB_STEP_SUMMARY: summaryFile,
			},
		});
		expect(okRun.status, okRun.stderr).toBe(0);
		expect(readFileSync(outputFile, "utf8")).toBe(`ref=release/1.0.0\ncommit=${hotfixSha}\n`);
		expect(readFileSync(summaryFile, "utf8")).toContain(`\`release/1.0.0\` at \`${hotfixSha.slice(0, 7)}\``);

		const badRun = spawnSync("node", [scriptPath, "resolve-ref"], {
			cwd: ciClone,
			encoding: "utf8",
			env: {
				...process.env,
				HOTFIX_REF: "release/1.0.0\n::add-mask::secret",
				PLATFORM: "ios",
			},
		});
		expect(badRun.status).toBe(1);
		const errorLines = badRun.stdout.trim().split("\n");
		expect(errorLines).toHaveLength(1);
		expect(errorLines[0]).toMatch(/^::error::Invalid ref /);
	});

	it("runs the gate CLI subcommand for hotfix pass, hotfix fail, and daily skip", () => {
		const { work } = createRepoFixture();
		const v1 = commitFile(work, "apps/mobile/src/a.ts", "v1\n", "v1.0.0", 1700000000);
		git(work, ["tag", "v1.0.0", v1]);
		const mainTip = commitFile(work, "apps/mobile/src/a.ts", "v2\n", "main tip", 1700010000);
		git(work, ["checkout", "-q", "-b", "release/1.0.0", "v1.0.0"]);
		const hotfix = commitFile(work, "apps/mobile/src/fix.ts", "fix\n", "hotfix", 1700020000);
		git(work, ["checkout", "-q", "main"]);

		const binDir = makeTempDir("fairway-mock-gh-");
		const ghScript = join(binDir, "gh");
		writeFileSync(
			ghScript,
			`#!/usr/bin/env bash
if [[ "$2" == *"/workflows/deploy.yml/runs"* ]]; then
  if [ "$MOCK_DEPLOY_OK" = "true" ]; then
    printf '{"workflow_runs":[{"id":42,"head_sha":"%s"}]}\\n' "$MOCK_DEPLOY_SHA"
  else
    printf '{"workflow_runs":[]}\\n'
  fi
elif [[ "$2" == *"/runs/42/jobs"* ]]; then
  printf '{"jobs":[{"name":"production / deploy","conclusion":"success"}]}\\n'
else
  exit 9
fi
`,
		);
		chmodSync(ghScript, 0o755);

		const passOut = join(work, "gate-pass.out");
		const passSummary = join(work, "gate-pass.md");
		const passRun = spawnSync("node", [scriptPath, "gate"], {
			cwd: work,
			encoding: "utf8",
			env: {
				...process.env,
				PATH: `${binDir}:${process.env.PATH}`,
				MOCK_DEPLOY_OK: "true",
				MOCK_DEPLOY_SHA: mainTip,
				GITHUB_REPOSITORY: "AppElent/golf-app",
				HOTFIX_REF: "release/1.0.0",
				COMMIT: hotfix,
				PLATFORM: "ios",
				TAG: "ota-production-ios",
				GITHUB_OUTPUT: passOut,
				GITHUB_STEP_SUMMARY: passSummary,
			},
		});
		expect(passRun.status, passRun.stderr).toBe(0);
		expect(readFileSync(passOut, "utf8")).toBe(`ok=true\nbase=${v1}\n`);
		expect(readFileSync(passSummary, "utf8")).toContain("production backend verified");

		// EAS accepted the hotfix, but the tag push failed. A fresh runner
		// still sees v1, and mainTip otherwise passes the daily gates.
		git(work, ["tag", "ota-production-ios", v1]);
		// APP-2015: the pinned eas-cli on PATH, run in the publish project.
		const eas = join(binDir, "eas");
		writeFileSync(eas, `#!/usr/bin/env bash
[ "$(pwd -P)" = "$(cd "$EAS_PROJECT_DIR" && pwd -P)" ] || exit 8
case "$*" in
  "channel:view production --non-interactive --json")
    echo '{"currentPage":{"name":"production","isPaused":false,"updateBranches":[{"name":"production","id":"p"}]}}' ;;
  "update:list --branch production --platform ios --limit 1 --non-interactive --json")
    printf '{"name":"production","id":"p","currentPage":[{"group":"g","branch":"production","isRollBackToEmbedded":%s}]}' "\${ROLLBACK:-false}" ;;
  "update:list --branch production --platform ios --runtime-version R2 --limit 1 --non-interactive --json")
    echo '{"name":"production","id":"p","currentPage":[]}' ;;
  "update:view g --json")
    printf '[{"group":"g","branch":"production","platform":"ios","isRollBackToEmbedded":false,"gitCommitHash":"%s"}]' "$LIVE_SHA" ;;
  *) exit 9 ;;
esac
`);
		chmodSync(eas, 0o755);
		const easProject = makeTempDir("fairway-eas-project-");
		const dailyOut = join(work, "daily.out");
		writeFileSync(dailyOut, "");
		const daily = (live) => spawnSync("node", [scriptPath, "gate"], {
			cwd: work, encoding: "utf8",
			env: {
				...process.env, PATH: `${binDir}:${process.env.PATH}`, EAS_PROJECT_DIR: easProject, MOCK_DEPLOY_OK: "true",
				MOCK_DEPLOY_SHA: mainTip, GITHUB_REPOSITORY: "AppElent/golf-app", HOTFIX_REF: "",
				COMMIT: mainTip, PLATFORM: "ios", TAG: "ota-production-ios", LIVE_SHA: live,
				GITHUB_OUTPUT: dailyOut, GITHUB_STEP_SUMMARY: passSummary,
			},
		});
		const interrupted = daily(hotfix);
		expect(interrupted.status).toBe(1);
		expect(interrupted.stdout).toContain("interrupted tag push");
		expect(readFileSync(dailyOut, "utf8")).toBe("");
		expect(daily(v1).status).toBe(0);
		expect(readFileSync(dailyOut, "utf8")).toBe("ok=true\n");

		// Copy the main script outside the checkout, as the workflow does.
		// A rollback after the first successful gate must stop publication.
		const pinned = join(binDir, "mobile-update-production.mjs");
		writeFileSync(pinned, readFileSync(scriptPath));
		const recheck = (rollback) => spawnSync("node", [pinned, "reconcile"], {
			cwd: work, encoding: "utf8",
			env: {
				...process.env, PATH: `${binDir}:${process.env.PATH}`, EAS_PROJECT_DIR: easProject, LIVE_SHA: v1,
				PLATFORM: "ios", TAG: "ota-production-ios", ROLLBACK: String(rollback), CANDIDATE_RUNTIME: "R2", HOTFIX_REF: "",
				GITHUB_STEP_SUMMARY: passSummary,
			},
		});
		expect(recheck(false).status).toBe(0);
		const rolledBack = recheck(true);
		expect(rolledBack.status).toBe(1);
		expect(rolledBack.stdout).toContain("Daily promotion blocked");

		const failOut = join(work, "gate-fail.out");
		const failSummary = join(work, "gate-fail.md");
		const failRun = spawnSync("node", [scriptPath, "gate"], {
			cwd: work,
			encoding: "utf8",
			env: {
				...process.env,
				PATH: `${binDir}:${process.env.PATH}`,
				MOCK_DEPLOY_OK: "false",
				GITHUB_REPOSITORY: "AppElent/golf-app",
				HOTFIX_REF: "release/1.0.0",
				COMMIT: hotfix,
				PLATFORM: "ios",
				TAG: "ota-production-ios",
				GITHUB_OUTPUT: failOut,
				GITHUB_STEP_SUMMARY: failSummary,
			},
		});
		expect(failRun.status).toBe(1);
		expect(failRun.stdout).toMatch(/^::error::No successful production deploy on main found/m);
	});

	it("wires ref input safely in mobile-update-production.yml and keeps main guards and gate scripts", () => {
		// Trigger & ref input
		expect(workflow).toMatch(/^on:\n {2}schedule:\n[\s\S]+?^ {2}workflow_dispatch:\n {4}inputs:\n {6}ref:\n/m);
		expect(workflow).toMatch(/^ {8}type: string\n {8}default: ""$/m);

		// Main-only job guard stays in place
		expect(workflow).toMatch(/^ {4}if: github\.ref == 'refs\/heads\/main'$/m);

		// Never inline ${{ inputs.ref }} inside any `run:` block (script injection guard)
		const runBlocks = [...workflow.matchAll(/run: (?:\|\n((?: {10,}.*|\n)*)|(.+))/g)].map((m) => m[1] ?? m[2] ?? "");
		expect(runBlocks.length).toBeGreaterThan(0);
		for (const block of runBlocks) {
			expect(block).not.toContain("inputs.ref");
		}
		expect(workflow).toContain("HOTFIX_REF: ${{ inputs.ref }}");

		// Gate scripts come from main even after checking out an older candidate commit
		expect(workflow).toContain("cp scripts/ci-skip-builds.mjs \"$RUNNER_TEMP/\"");
		expect(workflow).toContain("git checkout --quiet \"$MAIN_SHA\" -- apps/mobile/scripts/fingerprint.mjs");

		expect(workflow).toContain("CANDIDATE_RUNTIME: ${{ steps.match.outputs.runtime }}");
		expect(workflow).toContain('tag -fa "$TAG" "$COMMIT" -m "hotfix-base $HOTFIX_BASE"');
		expect(workflow).toContain('cp scripts/mobile-update-production.mjs scripts/ota-publish.mjs "$RUNNER_TEMP/"');
		expect(workflow).toMatch(/\(cd "\$GITHUB_WORKSPACE" && node "\$RUNNER_TEMP\/mobile-update-production.mjs" reconcile\)\s+eas update --skip-bundler --input-dir "dist-\$PLATFORM" --channel/);

		// Exact publish step name stays `eas update` for developer-home/tools/changelog.mjs
		expect(workflow).toMatch(/^\s+- name: eas update$/m);
	});
});

// APP-1999: the publish job is read-only; the tag job takes only the commit,
// runtime and group from its record and checks the commit against history.
describe("publish record handoff", () => {
	it("uploads and downloads this attempt's artifact at the path the scripts use", () => {
		const name = "          name: ota-tags-${{ matrix.platform }}-${{ github.run_attempt }}\n";
		expect(workflow).toContain(`${name}          path: \${{ runner.temp }}/ota-tags/record.json\n`);
		expect(workflow).toContain(`${name}          path: \${{ runner.temp }}/ota-tags\n`);
		expect(workflow.match(/> "\$RUNNER_TEMP\/ota-tags\/record\.json"/g)).toHaveLength(2);
		expect(stepScript(workflow, "Read publish record")).toContain('file="$RUNNER_TEMP/ota-tags/record.json"');
		// Every leg that reaches the end leaves a record, published or not.
		expect(workflow).toContain("      - name: Record no publish\n        if: steps.match.outputs.publish != 'true'\n");
		expect(workflow).toMatch(/- name: Upload publish record\n {8}uses: /);
	});

	const readRecord = (record, download = "success", attempt = "1") => {
		const dir = makeTempDir("fairway-ota-record-");
		if (record !== undefined) {
			mkdirSync(join(dir, "ota-tags"));
			writeFileSync(join(dir, "ota-tags", "record.json"), typeof record === "string" ? record : JSON.stringify(record));
		}
		for (const name of ["output", "summary"]) writeFileSync(join(dir, name), "");
		const result = spawnSync("bash", ["-e", "-c", stepScript(workflow, "Read publish record")], {
			cwd: dir, encoding: "utf8", env: {
				PATH: process.env.PATH, RUNNER_TEMP: dir, GITHUB_OUTPUT: join(dir, "output"),
				GITHUB_STEP_SUMMARY: join(dir, "summary"), PLATFORM: "ios", DOWNLOAD: download, GITHUB_RUN_ATTEMPT: attempt,
			},
		});
		return { ...result, output: readFileSync(join(dir, "output"), "utf8"), summary: readFileSync(join(dir, "summary"), "utf8") };
	};
	const sha = "a".repeat(40);
	const good = { published: true, commit: sha, runtime: "R1.2_x-3", group: "a41e5287-504b-4aa3-8530-57c165411a42", attempt: "1" };

	it("passes a well-formed record on as outputs", () => {
		const result = readRecord(good);
		expect(result.status, result.stderr).toBe(0);
		expect(result.output).toBe(`commit=${sha}\nruntime_tag=ota-runtime-ios-R1.2_x-3\ngroup=${good.group}\n`);
	});

	it("moves nothing, and says so, when the platform published nothing", () => {
		const result = readRecord({ published: false, attempt: "1" });
		expect(result.status, result.stderr).toBe(0);
		expect(result.output).toBe("");
		expect(result.summary).toBe("- ios: published nothing, tags unchanged\n");
	});

	it("fails when the record could not be downloaded", () => {
		for (const result of [readRecord(undefined, "failure"), readRecord(undefined)]) {
			expect(result.status).toBe(1);
			expect(result.output).toBe("");
			expect(result.stdout).toContain("::error::No publish record for ios in this attempt; tags unchanged.");
		}
	});

	it("refuses a record from another attempt: a re-run of the tag job alone", () => {
		for (const result of [readRecord(good, "success", "2"), readRecord({ ...good, attempt: undefined }), readRecord("{")]) {
			expect(result.status).toBe(1);
			expect(result.output).toBe("");
			expect(result.stdout).toContain("::error::The publish record for ios is from another attempt; tags unchanged.");
		}
		const rerun = readRecord({ ...good, attempt: "2" }, "success", "2");
		expect(rerun.status, rerun.stderr).toBe(0);
	});

	it.each([
		["a short commit", { ...good, commit: "abc1234" }],
		["a branch name as commit", { ...good, commit: "main" }],
		["a runtime that escapes the tag", { ...good, runtime: "R1\nrefs/heads/main" }],
		["a runtime with a slash", { ...good, runtime: "../main" }],
		["a group with spaces", { ...good, group: "eas group" }],
		["a missing field", { published: true, commit: sha, runtime: "R1", attempt: "1" }],
		["a field of the wrong type", { ...good, commit: 1 }],
		["no published flag", { ...good, published: undefined }],
	])("fails without outputs on %s", (_label, record) => {
		const result = readRecord(record);
		expect(result.status).toBe(1);
		expect(result.output).toBe("");
		expect(result.stdout).toContain("::error::The publish record for ios is malformed; tags unchanged.");
	});

	describe("Check commit", () => {
		const fixture = () => {
			const { work } = createRepoFixture();
			const main1 = commitFile(work, "apps/mobile/a.ts", "1", "one");
			git(work, ["tag", "v1.0.0", main1]);
			const main2 = commitFile(work, "apps/mobile/a.ts", "2", "two");
			git(work, ["checkout", "-qb", "release/1.0.0", main1]);
			const fix = commitFile(work, "apps/mobile/a.ts", "fix", "fix");
			git(work, ["checkout", "-qb", "other", main1]);
			const offMain = commitFile(work, "apps/mobile/a.ts", "x", "off main");
			return { work, main1, main2, fix, offMain };
		};
		const check = (cwd, env) => {
			const output = join(cwd, "check-output");
			writeFileSync(output, "");
			const result = spawnSync("bash", ["-e", "-c", stepScript(workflow, "Check commit")], {
				cwd, encoding: "utf8", env: { PATH: process.env.PATH, GITHUB_OUTPUT: output, HOTFIX_REF: "", APPROVED_SHA: "", ...env },
			});
			return { ...result, output: readFileSync(output, "utf8") };
		};

		it("accepts a daily commit on main and gives no base", () => {
			const { work, main1, main2 } = fixture();
			const result = check(work, { COMMIT: main1, MAIN_SHA: main2 });
			expect(result.status, result.stdout + result.stderr).toBe(0);
			expect(result.output).toBe("base=\n");
		});

		it("rejects a daily commit off main", () => {
			const { work, main2, offMain } = fixture();
			const result = check(work, { COMMIT: offMain, MAIN_SHA: main2 });
			expect(result.status).toBe(1);
			expect(result.stdout).toContain(`::error::Published commit ${offMain} is not in main's history; tags unchanged.`);
		});

		it("derives a hotfix base from the store tag, ignoring anything the publish job says", () => {
			const { work, main1, main2, fix } = fixture();
			const result = check(work, { COMMIT: fix, MAIN_SHA: main2, HOTFIX_REF: "release/1.0.0", APPROVED_SHA: fix });
			expect(result.status, result.stdout + result.stderr).toBe(0);
			expect(result.output).toBe(`base=${main1}\n`);
		});

		it("falls back to the fork point from main without a store tag", () => {
			const { work, main1, main2, fix } = fixture();
			git(work, ["tag", "-d", "v1.0.0"]);
			const result = check(work, { COMMIT: fix, MAIN_SHA: main2, HOTFIX_REF: "release/1.0.0", APPROVED_SHA: fix });
			expect(result.status, result.stdout + result.stderr).toBe(0);
			expect(result.output).toBe(`base=${main1}\n`);
		});

		it.each([
			["a commit that is not the approved head", (f) => ({ COMMIT: f.offMain, APPROVED_SHA: f.fix }), "is not the approved hotfix head"],
			["the store build itself", (f) => ({ COMMIT: f.main1, APPROVED_SHA: f.main1 }), "Cannot establish a hotfix delta"],
			["an invalid ref", (f) => ({ COMMIT: f.fix, APPROVED_SHA: f.fix, HOTFIX_REF: "release/1.0.0;x" }), "Invalid hotfix ref"],
		])("rejects a hotfix with %s", (_label, env, message) => {
			const f = fixture();
			const result = check(f.work, { MAIN_SHA: f.main2, HOTFIX_REF: "release/1.0.0", ...env(f) });
			expect(result.status).toBe(1);
			expect(result.output).toBe("");
			expect(result.stdout).toContain(message);
		});
	});
});
