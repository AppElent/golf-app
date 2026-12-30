// @vitest-environment node
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (name) => readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), "utf8");
const deploy = read("deploy.yml");
const deployWeb = read("deploy-web.yml");
const mobileUpdate = read("mobile-update.yml");
// Without comment lines, so the checks read only what runs.
const code = (text) =>
	text
		.split("\n")
		.filter((line) => !/^\s*#/.test(line))
		.join("\n");

// The `run: |` block of the step with this name, dedented.
function stepScript(workflow, name) {
	const lines = workflow.split("\n");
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

// APP-1750: staging and production share a Convex backend.
describe("deploy.yml queue", () => {
	it("runs one whole Deploy at a time and cancels nothing in progress", () => {
		expect(deploy).toMatch(/^concurrency:\n {2}group: deploy\n {2}cancel-in-progress: false$/m);
		expect(deploy.match(/^\s*concurrency:/gm)).toHaveLength(1);
	});

	it("calls no workflow that waits on the same queue", () => {
		const called = [...deploy.matchAll(/uses: \.\/\.github\/workflows\/(\S+)/g)].map((match) => match[1]);
		expect(new Set(called)).toEqual(new Set(["ci.yml", "deploy-web.yml", "mobile-update.yml"]));
		for (const name of called) expect(read(name), name).not.toMatch(/^\s*group: deploy$/m);
	});
});

const repo = "AppElent/golf-app";
// Shape of a real `deploy.yml` push-run listing on main (19 Dec 2026).
const runs = {
	total_count: 3,
	workflow_runs: [
		{ run_number: 278, head_sha: "5cc34e55914974a0f288d3b61d773668009cdf73" },
		{ run_number: 277, head_sha: "20dc249711b463245f673b349acc30126d157814" },
		{ run_number: 276, head_sha: "d6b7852c5d68471cd29e0d46a1df7acc6ba49855" },
	],
};

// Runs a Guard stale re-run script against a fake gh. `workflow` is the file
// GITHUB_WORKFLOW_REF names: the caller, deploy.yml, in a called workflow.
function runGuard(script, { runNumber, sha, listing = runs, ghFails = false, workflow = "deploy.yml", env = {} }) {
	const dir = mkdtempSync(join(tmpdir(), "deploy-rerun-"));
	writeFileSync(join(dir, "runs.json"), JSON.stringify(listing));
	// A fake gh that answers only the runs listing of `workflow`.
	writeFileSync(
		join(dir, "gh"),
		`#!/usr/bin/env bash
[ "$GH_FAILS" = 1 ] && { echo "HTTP 403" >&2; exit 1; }
[ "$*" = "api repos/${repo}/actions/workflows/${workflow}/runs?branch=main&event=push&per_page=100" ] || { echo "unexpected: $*" >&2; exit 9; }
cat "${join(dir, "runs.json")}"
`,
	);
	chmodSync(join(dir, "gh"), 0o755);
	return spawnSync("bash", ["-e", "-c", script], {
		env: {
			PATH: `${dir}:${process.env.PATH}`,
			GH_FAILS: ghFails ? "1" : "0",
			GITHUB_REPOSITORY: repo,
			// In a called workflow this names the caller.
			GITHUB_WORKFLOW_REF: `${repo}/.github/workflows/${workflow}@refs/heads/main`,
			GITHUB_RUN_NUMBER: String(runNumber),
			GITHUB_SHA: sha,
			...env,
		},
		encoding: "utf8",
	});
}

// APP-1851 (deployments 3.2.0 migration): "Re-run jobs" on an older Deploy run
// keeps its older commit; the guard stops it before anything ships.
describe("deploy-web.yml stale re-run guard", () => {
	const web = code(deployWeb);
	const script = stepScript(deployWeb, "Guard stale re-run");
	const guard = (options) => runGuard(script, { ...options, env: { ENVIRONMENT_NAME: "production" } });

	it("runs on re-runs only, first in the job, before anything installs or ships", () => {
		expect(web).toMatch(/- name: Guard stale re-run\n {8}if: github\.run_attempt != '1'\n {8}env:\n {10}GH_TOKEN: \$\{\{ github\.token \}\}\n/);
		const steps = [...web.matchAll(/^ {6}- (?:name|uses): (.+)$/gm)].map((match) => match[1]);
		expect(steps[0]).toBe("Guard stale re-run");
		const guardAt = web.indexOf("- name: Guard stale re-run");
		for (const later of [
			"actions/checkout@",
			"uses: ./.github/actions/setup",
			"pnpm exec convex deploy",
			"node scripts/course-data/sync.mjs",
			"pnpm exec wrangler deploy",
		]) {
			expect(web.indexOf(later), later).toBeGreaterThan(guardAt);
		}
	});

	it("can list runs: the deploy job and both callers have actions: read", () => {
		expect(web).toMatch(/^ {4}permissions:\n {6}contents: read\n {6}actions: read\n {4}env:/m);
		const deployCode = code(deploy);
		for (const job of ["staging", "production"]) {
			const block = deployCode.slice(deployCode.indexOf(`  ${job}:\n`)).split(/\n {2}\w+:\n/)[0];
			expect(block, job).toMatch(/\n {4}permissions:\n {6}contents: read\n {6}actions: read\n/);
		}
	});

	it("fails a re-run of an older run once a newer commit has its own run", () => {
		const result = guard({ runNumber: 277, sha: runs.workflow_runs[1].head_sha });
		expect(result.status).toBe(1);
		expect(result.stdout).toContain(
			"::error::This run deploys 20dc249711b463245f673b349acc30126d157814, but main has the newer commit 5cc34e55914974a0f288d3b61d773668009cdf73 with its own run #278. Re-running this one would roll production back; re-run run #278 instead, or run this workflow on main. To roll back, revert on main.",
		);
		const oldest = guard({ runNumber: 276, sha: runs.workflow_runs[2].head_sha });
		expect(oldest.status).toBe(1);
		expect(oldest.stdout).toContain("with its own run #278.");
	});

	it("passes a re-run of the newest push run (docs-only pushes start none, so they never count)", () => {
		const result = guard({ runNumber: 278, sha: runs.workflow_runs[0].head_sha });
		expect(result.status, result.stdout + result.stderr).toBe(0);
		expect(result.stdout).not.toContain("::error::");
	});

	it("passes when the only newer run deploys the same commit", () => {
		const listing = {
			workflow_runs: [{ run_number: 279, head_sha: runs.workflow_runs[0].head_sha }, ...runs.workflow_runs],
		};
		const result = guard({ runNumber: 278, sha: runs.workflow_runs[0].head_sha, listing });
		expect(result.status, result.stdout + result.stderr).toBe(0);
	});

	it("blocks a retry when GitHub returns no push history", () => {
		const result = guard({
			runNumber: 278,
			sha: runs.workflow_runs[0].head_sha,
			listing: { total_count: 0, workflow_runs: [] },
		});
		expect(result.status).toBe(1);
		expect(result.stdout).toContain("Cannot verify freshness");
	});

	it("fails closed when the runs cannot be listed or read", () => {
		const denied = guard({ runNumber: 278, sha: runs.workflow_runs[0].head_sha, ghFails: true });
		expect(denied.status).toBe(1);
		expect(denied.stdout).toMatch(/^::error::Could not list the runs of deploy\.yml .*actions: read/m);
		const garbled = guard({ runNumber: 278, sha: runs.workflow_runs[0].head_sha, listing: { message: "x" } });
		expect(garbled.status).toBe(1);
		expect(garbled.stdout).toMatch(/^::error::Could not read the runs of deploy\.yml/m);
	});
});

// APP-1913: "Re-run failed jobs" on an older Deploy run can re-run `mobile`
// alone; with its older commit it would publish older JavaScript to `preview`,
// which the daily promotion can carry to the store `production` channel.
// APP-2316: the guard is deploy-chained.yml's, so check-project runs it too.
describe("mobile-update.yml stale re-run guard", () => {
	const mobile = code(mobileUpdate);
	const script = stepScript(mobileUpdate, "Guard stale re-run");
	const template = readFileSync(
		new URL("../docs/standards/deployments/templates/deploy-chained.yml", import.meta.url),
		"utf8",
	);
	const env = { PUBLISH_TARGET: "the preview update channel", DEPLOY_WORKFLOW: "deploy.yml" };
	// A fake gh for a manual run: no push runs, and main's head is `head`.
	const manual = ({ sha, head, headFails = false }) => {
		const dir = mkdtempSync(join(tmpdir(), "mobile-manual-"));
		writeFileSync(
			join(dir, "gh"),
			`#!/usr/bin/env bash
case "$*" in
  "api repos/${repo}/actions/workflows/mobile-update.yml/runs?branch=main&event=push&per_page=100") echo '{"total_count":0,"workflow_runs":[]}' ;;
  "api repos/${repo}/commits/main --jq .sha") [ "$HEAD_FAILS" = 1 ] && { echo "HTTP 403" >&2; exit 1; }; echo "${head}" ;;
  *) echo "unexpected: $*" >&2; exit 9 ;;
esac
`,
		);
		chmodSync(join(dir, "gh"), 0o755);
		return spawnSync("bash", ["-e", "-c", script], {
			env: {
				PATH: `${dir}:${process.env.PATH}`,
				HEAD_FAILS: headFails ? "1" : "0",
				GITHUB_REPOSITORY: repo,
				GITHUB_WORKFLOW_REF: `${repo}/.github/workflows/mobile-update.yml@refs/heads/main`,
				GITHUB_RUN_NUMBER: "12",
				GITHUB_SHA: sha,
				...env,
			},
			encoding: "utf8",
		});
	};
	const guard = (options) => runGuard(script, { ...options, env });

	it("is deploy-chained.yml's guard, unchanged, with DEPLOY_WORKFLOW: deploy.yml", () => {
		expect(script).toBe(stepScript(template, "Guard stale re-run"));
		expect(mobile).toMatch(
			/- name: Guard stale re-run\n {8}if: github\.run_attempt != '1'\n {8}working-directory: \.\n {8}env:\n {10}GH_TOKEN: \$\{\{ github\.token \}\}\n {10}DEPLOY_WORKFLOW: deploy\.yml\n/,
		);
		expect(mobile).toMatch(/^ {6}PUBLISH_TARGET: the preview update channel$/m);
	});

	// APP-2015: the publish job, which holds the token, is the one that publishes.
	it("runs right after the ref guard in the publish job, before its checkout or a publish", () => {
		const publish = mobile.slice(mobile.indexOf("\n  publish:\n"), mobile.indexOf("\n  tag:\n"));
		const steps = [...publish.matchAll(/^ {6}- (?:name|uses): (.+)$/gm)].map((match) => match[1]);
		expect(steps.slice(0, 2)).toEqual(["Guard ref", "Guard stale re-run"]);
		const guardAt = publish.indexOf("- name: Guard stale re-run");
		for (const later of ["actions/checkout@", "eas update --skip-bundler"]) {
			expect(publish.indexOf(later), later).toBeGreaterThan(guardAt);
		}
		expect(mobile.indexOf("git push -f")).toBeGreaterThan(mobile.indexOf("\n  publish:\n"));
	});

	it("can list runs and still move the tag: publish reads runs, tag writes, the caller grants both", () => {
		expect(mobile).toMatch(/^ {4}permissions:\n {6}contents: read\n {6}actions: read\n {4}outputs:/m);
		expect(mobile).toMatch(/^ {4}permissions:\n {6}contents: write\n {4}env:/m);
		const deployCode = code(deploy);
		const block = deployCode.slice(deployCode.indexOf("  mobile:\n"));
		expect(block).toMatch(/\n {4}permissions:\n {6}contents: write\n {6}actions: read\n/);
	});

	it("fails a re-run of an older Deploy run's mobile job once a newer commit has its own run", () => {
		const result = guard({ runNumber: 277, sha: runs.workflow_runs[1].head_sha });
		expect(result.status).toBe(1);
		expect(result.stdout).toContain(
			"::error::This run publishes 20dc249711b463245f673b349acc30126d157814, but main has the newer commit 5cc34e55914974a0f288d3b61d773668009cdf73 with its own deploy.yml run #278. Re-running this one would put older code on the preview update channel. Re-run run #278 instead, or run this workflow on main.",
		);
	});

	it("passes a re-run of the newest Deploy run's mobile job", () => {
		const result = guard({ runNumber: 278, sha: runs.workflow_runs[0].head_sha });
		expect(result.status, result.stdout + result.stderr).toBe(0);
		expect(result.stdout).not.toContain("::error::");
	});

	it("refuses a Deploy re-run when GitHub lists no push runs of deploy.yml", () => {
		const result = guard({
			runNumber: 278,
			sha: runs.workflow_runs[0].head_sha,
			listing: { total_count: 0, workflow_runs: [] },
		});
		expect(result.status).toBe(1);
		expect(result.stdout).toContain("no push runs on main for deploy.yml");
	});

	it("fails closed when the runs cannot be listed or read", () => {
		const denied = guard({ runNumber: 278, sha: runs.workflow_runs[0].head_sha, ghFails: true });
		expect(denied.status).toBe(1);
		expect(denied.stdout).toMatch(/^::error::Could not list the runs of deploy\.yml .*actions: read/m);
		const garbled = guard({ runNumber: 278, sha: runs.workflow_runs[0].head_sha, listing: { message: "x" } });
		expect(garbled.status).toBe(1);
		expect(garbled.stdout).toMatch(/^::error::Could not read the runs of deploy\.yml/m);
	});

	it("passes a manual Mobile Update re-run while its commit is main's head", () => {
		const sha = runs.workflow_runs[0].head_sha;
		const result = manual({ sha, head: sha });
		expect(result.status, result.stdout + result.stderr).toBe(0);
	});

	it("refuses a manual re-run once main has moved on, or when main's head cannot be read", () => {
		const moved = manual({ sha: runs.workflow_runs[2].head_sha, head: runs.workflow_runs[0].head_sha });
		expect(moved.status).toBe(1);
		expect(moved.stdout).toContain(`but main is now at ${runs.workflow_runs[0].head_sha}`);
		const unread = manual({ sha: runs.workflow_runs[0].head_sha, head: "", headFails: true });
		expect(unread.status).toBe(1);
		expect(unread.stdout).toContain("Could not read main's head");
	});
});

// APP-2324: a manual run can start from any branch, and its first attempt
// passes the stale re-run guard. Only main may publish to `preview`.
describe("mobile-update.yml ref guard", () => {
	const mobile = code(mobileUpdate);
	const job = (name) => {
		const body = mobile.slice(mobile.indexOf("\njobs:\n") + 7);
		return body.split(/\n(?= {2}[a-z][\w-]*:\n)/).find((block) => block.startsWith(`  ${name}:\n`));
	};
	const guard = (block, ref) =>
		spawnSync("bash", ["-e", "-c", stepScript(block, "Guard ref")], {
			encoding: "utf8",
			env: { PATH: process.env.PATH, GITHUB_REF: ref },
		});

	// Expressions compare strings ignoring case: an `if:` on github.ref would
	// let a branch named `Main` through, so the step always runs and checks in
	// the shell.
	it.each(["prepare", "export", "publish"])("guards %s first, before checkout or a secret, on every run", (name) => {
		const block = job(name);
		const steps = [...block.matchAll(/^ {6}- (?:name|uses): (.+)$/gm)].map((match) => match[1]);
		expect(steps[0]).toBe("Guard ref");
		const step = block.slice(block.indexOf("- name: Guard ref"), block.indexOf("run: |", block.indexOf("- name: Guard ref")));
		expect(step).not.toMatch(/\bif:/);
		const guardAt = block.indexOf("- name: Guard ref");
		for (const later of ["actions/checkout@", "secrets."]) {
			if (block.includes(later)) expect(block.indexOf(later), later).toBeGreaterThan(guardAt);
		}
	});

	it.each(["prepare", "export", "publish"])("%s refuses any ref but main, case-sensitively, with a clear error", (name) => {
		const block = job(name);
		expect(guard(block, "refs/heads/main").status).toBe(0);
		for (const ref of ["refs/heads/feature/x", "refs/heads/Main", "refs/heads/MAIN", "refs/tags/main", "refs/heads/main2"]) {
			const refused = guard(block, ref);
			expect(refused.status, ref).toBe(1);
			expect(refused.stdout).toContain(`::error::Mobile Update runs from main only (got ${ref}).`);
		}
	});

	it("runs the guard from the workspace root where the job has another default directory", () => {
		for (const name of ["export", "publish"]) {
			expect(job(name), name).toMatch(/- name: Guard ref\n {8}working-directory: \.\n/);
		}
	});

	it("tags only after this attempt's guarded publish", () => {
		expect(job("tag")).toMatch(/\n {4}needs: publish\n {4}if: needs\.publish\.outputs\.published == 'true'\n/);
	});

	// Expressions ignore case, so the ref check alone would put `Main` in the
	// main queue, where it could replace a pending main run before its guard.
	it("queues main runs on one never-cancelled slot that a refused run never takes", () => {
		const group = (yml) => yml.match(/^concurrency:\n {2}group: (.+)\n {2}cancel-in-progress: false$/m)?.[1];
		expect(group(mobileUpdate)).toBe(
			"${{ github.ref == 'refs/heads/main' && github.ref_protected && 'mobile-update' || format('mobile-update-refused-{0}', github.run_id) }}",
		);
		expect(mobile.match(/^\s*concurrency:/gm)).toHaveLength(1);
	});
});

// APP-1863: a secret on a workflow or job env reaches checkout, setup actions
// and every install script. Each one sits only on the steps that use it.
const stepSecrets = (name) => {
	const lines = read(name).split("\n");
	const found = [];
	lines.forEach((line, index) => {
		const secret = line.match(/secrets\.([A-Z_]+)/)?.[1];
		if (!secret) return;
		const indent = line.match(/^ */)[0].length;
		let parent = index - 1;
		while (parent >= 0 && (lines[parent].trim() === "" || lines[parent].match(/^ */)[0].length >= indent)) parent--;
		let step = parent - 1;
		while (step >= 0 && !/^ {6}- /.test(lines[step])) step--;
		found.push({
			secret,
			parent: lines[parent],
			step: lines[step]?.match(/^ {6}- (?:name|uses): (.+)$/)?.[1],
		});
	});
	return found;
};

describe("secrets per step", () => {
	it.each([
		[
			"deploy-web.yml",
			[
				["CONVEX_DEPLOY_KEY", "Check environment"],
				["CLOUDFLARE_API_TOKEN", "Check environment"],
				["SENTRY_AUTH_TOKEN", "Check environment"],
				["CONVEX_DEPLOY_KEY", "Convex deploy + build"],
				["SENTRY_AUTH_TOKEN", "Convex deploy + build"],
				["CONVEX_DEPLOY_KEY", "Sync course catalog"],
				["SENTRY_AUTH_TOKEN", "Build staging"],
				["CLOUDFLARE_API_TOKEN", "Deploy Worker"],
			],
		],
		[
			"preview.yml",
			[
				["PREVIEW_CONVEX_DEPLOY_KEY", "Convex preview deploy + build"],
				["PREVIEW_SENTRY_AUTH_TOKEN", "Convex preview deploy + build"],
				["PREVIEW_CONVEX_DEPLOY_KEY", "Seed Convex preview"],
				["PREVIEW_CLOUDFLARE_API_TOKEN", "Deploy Worker (per-PR)"],
				["PREVIEW_CONVEX_DEPLOY_KEY", "Delete Convex preview"],
				["PREVIEW_CLOUDFLARE_API_TOKEN", "Delete Worker"],
			],
		],
		[
			"eas-local-build.yml",
			[
				["PREVIEW_EXPO_TOKEN", "Check Expo token"],
				["PREVIEW_EXPO_TOKEN", "eas build --local"],
			],
		],
	])("%s sets each secret only on the steps that use it", (name, expected) => {
		const found = stepSecrets(name);
		for (const { secret, parent } of found) expect(parent, `${name}: ${secret}`).toBe("        env:");
		expect(found.map(({ secret, step }) => [secret, step])).toEqual(expected);
	});

	// Staging shares the production backend: a merge must not hold its key.
	it("gives staging no Convex deploy key", () => {
		const web = read("deploy-web.yml");
		const keys = web.match(/^ {10}CONVEX_DEPLOY_KEY: .+$/gm);
		expect(keys).toEqual([
			"          CONVEX_DEPLOY_KEY: ${{ inputs.environment == 'production' && secrets.CONVEX_DEPLOY_KEY || '' }}",
			"          CONVEX_DEPLOY_KEY: ${{ secrets.CONVEX_DEPLOY_KEY }}",
			"          CONVEX_DEPLOY_KEY: ${{ secrets.CONVEX_DEPLOY_KEY }}",
		]);
		for (const step of ["Convex deploy + build", "Sync course catalog"]) {
			expect(web).toContain(`- name: ${step}\n        if: inputs.environment == 'production'\n`);
		}
	});
});

// APP-1999: install scripts share a runner with every later step of their
// job, and could leave a git hook or edit the checkout. So the publish jobs,
// which install, are read-only and check out without persisted credentials;
// a tag job that installs and runs nothing from the repository moves the tags.
describe("OTA tag isolation", () => {
	const production = read("mobile-update-production.yml");
	const job = (workflow, name) => {
		const from = workflow.indexOf(`\n  ${name}:\n`);
		expect(from, `workflow has a ${name} job`).not.toBe(-1);
		const rest = workflow.slice(from + 1);
		const next = rest.slice(1).search(/\n {2}[a-z][\w-]*:\n/);
		return next === -1 ? rest : rest.slice(0, next + 1);
	};
	const stepsWith = (workflow, pattern) => {
		const names = [];
		let step;
		for (const line of workflow.split("\n")) {
			const start = line.match(/^ {6}- (?:name|uses): (.+)$/);
			if (start) step = start[1];
			if (pattern.test(line)) names.push(step);
		}
		return names;
	};
	const workflows = [
		["mobile-update.yml", mobileUpdate],
		["mobile-update-production.yml", production],
	];

	it.each(workflows)("%s checks out without persisted credentials everywhere", (_name, workflow) => {
		const checkouts = [...code(workflow).matchAll(/- uses: actions\/checkout@.+\n((?: {8}.+\n)+)/g)];
		expect(checkouts.length).toBeGreaterThan(0);
		for (const [, block] of checkouts) expect(block).toContain("persist-credentials: false");
	});

	it.each(workflows)("%s: publish can only read; tag can write and runs nothing from the repository", (_name, workflow) => {
		const run = code(workflow);
		expect(job(run, "publish")).toMatch(/\n {4}permissions:\n {6}contents: read\n/);
		expect(job(run, "publish")).not.toContain("contents: write");
		const tag = job(run, "tag");
		expect(tag).toMatch(/\n {4}needs: publish\n/);
		expect(tag).toMatch(/\n {4}permissions:\n {6}contents: write\n/);
		for (const forbidden of ["./.github/actions/", "pnpm", "node ", "npx", "secrets.", "working-directory"]) {
			expect(tag, forbidden).not.toContain(forbidden);
		}
		expect(run.match(/contents: write/g)).toHaveLength(1);
	});

	it.each([
		["mobile-update.yml", mobileUpdate, ["Guard stale re-run", "Move ota-preview tag"], ["Move ota-preview tag"]],
		[
			"mobile-update-production.yml",
			production,
			["Resolve hotfix ref", "Changed and deployed", "Move OTA tags"],
			["Move OTA tags"],
		],
	])("%s gives GH_TOKEN and pushes only to the steps that need them", (_name, workflow, tokens, pushes) => {
		const run = code(workflow);
		expect(stepsWith(run, /^ {10}GH_TOKEN: /)).toEqual(tokens);
		expect(stepsWith(run, /\bgit push\b/)).toEqual(pushes);
	});

	it("refuses a re-run of the preview tag job alone", () => {
		const tag = job(mobileUpdate, "tag");
		expect(tag).toContain("PUBLISHED_ATTEMPT: ${{ needs.publish.outputs.attempt }}");
		expect(job(mobileUpdate, "publish")).toContain("attempt: ${{ steps.publish.outputs.attempt }}");
		expect(stepScript(mobileUpdate, "eas update")).toContain('echo "attempt=$GITHUB_RUN_ATTEMPT"');
		expect(tag.indexOf("- name: Check publish attempt")).toBeLessThan(tag.indexOf("git push"));
		const check = (published, attempt) =>
			spawnSync("bash", ["-e", "-c", stepScript(tag, "Check publish attempt")], {
				encoding: "utf8",
				env: { PATH: process.env.PATH, PUBLISHED_ATTEMPT: published, GITHUB_RUN_ATTEMPT: attempt },
			});
		expect(check("1", "1").status).toBe(0);
		expect(check("2", "2").status).toBe(0);
		const rerun = check("1", "2");
		expect(rerun.status).toBe(1);
		expect(rerun.stdout).toContain("::error::This attempt did not publish; ota-preview unchanged.");
	});

	it("tags preview only after a publish", () => {
		expect(job(mobileUpdate, "publish")).toContain("published: ${{ steps.publish.outputs.published }}");
		expect(job(mobileUpdate, "publish")).toMatch(/- name: eas update\n {8}id: publish\n/);
		expect(stepScript(mobileUpdate, "eas update")).toContain(
			'{\n  echo "published=true"\n  echo "attempt=$GITHUB_RUN_ATTEMPT"\n} >> "$GITHUB_OUTPUT"',
		);
		expect(job(mobileUpdate, "tag")).toContain("if: needs.publish.outputs.published == 'true'");
	});

	it.each([
		["mobile-update.yml", mobileUpdate, "Move ota-preview tag", {}, [
			["tag", "-f", "ota-preview", "c".repeat(40)],
			["push", "-f", "origin", "refs/tags/ota-preview"],
		]],
		["mobile-update-production.yml", production, "Move OTA tags", { HOTFIX_REF: "" }, [
			["-c", "user.name=github-actions", "-c", "user.email=github-actions@users.noreply.github.com", "tag", "-fa", "ota-runtime-ios-R1", "c".repeat(40), "-m", "eas-group g1"],
			["tag", "-f", "ota-production-ios", "c".repeat(40)],
			["push", "--atomic", "-f", "origin", "refs/tags/ota-production-ios", "refs/tags/ota-runtime-ios-R1"],
		]],
	])("%s authenticates only its push with the job token", (_name, workflow, step, env, calls) => {
		const dir = mkdtempSync(join(tmpdir(), "fairway-ota-push-"));
		const log = join(dir, "git.jsonl");
		writeFileSync(
			join(dir, "git"),
			`#!/usr/bin/env node\nrequire("node:fs").appendFileSync(${JSON.stringify(log)}, JSON.stringify({ args: process.argv.slice(2), count: process.env.GIT_CONFIG_COUNT, key: process.env.GIT_CONFIG_KEY_0, value: process.env.GIT_CONFIG_VALUE_0 }) + "\\n");\n`,
		);
		chmodSync(join(dir, "git"), 0o755);
		const result = spawnSync("bash", ["-e", "-c", stepScript(workflow, step)], {
			cwd: dir,
			encoding: "utf8",
			env: {
				PATH: `${dir}:${process.env.PATH}`,
				GH_TOKEN: "test-token",
				GITHUB_SHA: "c".repeat(40),
				GITHUB_STEP_SUMMARY: join(dir, "summary"),
				TAG: workflow === production ? "ota-production-ios" : "ota-preview",
				PLATFORM: "ios",
				COMMIT: "c".repeat(40),
				RUNTIME_TAG: "ota-runtime-ios-R1",
				GROUP: "g1",
				HOTFIX_BASE: "",
				...env,
			},
		});
		expect(result.status, result.stderr).toBe(0);
		const auth = Buffer.from("x-access-token:test-token").toString("base64");
		expect(result.stdout).toBe(`::add-mask::${auth}\n`);
		const logged = readFileSync(log, "utf8").trim().split("\n").map((line) => JSON.parse(line));
		expect(logged.map(({ args }) => args)).toEqual(calls);
		const header = { count: "1", key: "http.https://github.com/.extraheader", value: `AUTHORIZATION: basic ${auth}` };
		for (const call of logged.slice(0, -1)) expect(call.value, call.args.join(" ")).toBeUndefined();
		expect(logged.at(-1)).toMatchObject(header);
	});
});

// APP-2015: the workspace install and Metro run dependency code, so no job
// that installs holds EXPO_TOKEN. The token jobs run eas-cli from
// .github/actions/eas-cli, installed apart from the workspace.
describe("OTA token isolation", () => {
	const production = read("mobile-update-production.yml");
	const jobs = (workflow) => {
		const body = code(workflow).slice(code(workflow).indexOf("\njobs:\n") + 7);
		return body.split(/\n(?= {2}[a-z][\w-]*:\n)/).map((block) => [block.match(/^ {2}([a-z][\w-]*):/)[1], block]);
	};
	const workflows = [
		["mobile-update.yml", mobileUpdate, ["prepare", "export", "publish", "tag"]],
		["mobile-update-production.yml", production, ["prepare", "export", "publish", "tag"]],
	];

	// The export job can replace any artifact of the run (review of #337).
	describe("production candidate handoff", () => {
		const job = (name) => jobs(production).find(([n]) => n === name)[1];
		const readCandidate = (want, contents, attempt = "1") => {
			const dir = mkdtempSync(join(tmpdir(), "fairway-ota-candidate-"));
			mkdirSync(join(dir, "ota-candidate"));
			writeFileSync(join(dir, "ota-candidate", "candidate.json"), contents);
			const out = join(dir, "out");
			writeFileSync(out, "");
			const result = spawnSync("bash", ["-euo", "pipefail", "-c", stepScript(job("publish"), "Read candidate")], {
				encoding: "utf8",
				env: { PATH: process.env.PATH, RUNNER_TEMP: dir, GITHUB_RUN_ATTEMPT: attempt, GITHUB_OUTPUT: out, PLATFORM: "ios", WANT: want },
			});
			return { status: result.status, stdout: result.stdout, output: readFileSync(out, "utf8") };
		};
		const sha = (text) => createHash("sha256").update(text).digest("hex");
		const recorded = `${JSON.stringify({ ok: true, commit: "a".repeat(40), ref: "", base: "", attempt: "1", publicEnv: {} })}\n`;
		const swapped = recorded.replace("a".repeat(40), "b".repeat(40));

		it("passes each platform's candidate digest as its own prepare output", () => {
			expect(job("prepare")).toContain("candidate_ios: ${{ steps.record.outputs.candidate_ios }}");
			expect(job("prepare")).toContain("candidate_android: ${{ steps.record.outputs.candidate_android }}");
			expect(stepScript(job("prepare"), "Record candidate")).toContain('echo "candidate_$PLATFORM=$sum" >> "$GITHUB_OUTPUT"');
			expect(job("publish")).toContain("needs: [prepare, export]");
			expect(job("publish")).toContain("WANT: ${{ needs.prepare.outputs[format('candidate_{0}', matrix.platform)] }}");
		});

		it("reads the candidate prepare recorded", () => {
			const result = readCandidate(sha(recorded), recorded);
			expect(result.status).toBe(0);
			expect(result.output).toContain(`commit=${"a".repeat(40)}`);
		});

		it("refuses a substituted or unrecorded candidate before checkout", () => {
			for (const [want, contents] of [
				[sha(recorded), swapped],
				["", recorded],
			]) {
				const result = readCandidate(want, contents);
				expect(result.status).toBe(1);
				expect(result.stdout).toContain("is not the one prepare recorded");
				expect(result.output).toBe("");
			}
			const checkout = job("publish").indexOf("actions/checkout@");
			expect(job("publish").indexOf("- name: Read candidate")).toBeLessThan(checkout);
		});

		// A local action's post step reads its action.yml from the workspace at
		// the end of the job. The first run after #337 failed there: the
		// candidate predated .github/actions/eas-cli (APP-2022).
		it.each(["export", "publish"])("%s checks the workflow commit out again after the candidate", (name) => {
			const block = job(name);
			const steps = [...block.matchAll(/^ {6}- (?:name|uses): (.+)$/gm)].map((match) => match[1]);
			expect(block.indexOf("- uses: ./.github/actions/")).toBeLessThan(block.indexOf("- name: Check out candidate commit"));
			expect(steps.at(-1)).toBe("Check out workflow commit");
			// The first checkout is the one the cleanup can restore from.
			expect(block).toMatch(/- uses: actions\/checkout@\S+ # v[\d.]+\n {8}id: checkout\n/);
			const last = block.slice(block.indexOf("- name: Check out workflow commit"));
			expect(last).toContain("\n        if: ${{ always() && steps.checkout.outcome == 'success' }}\n");
			// From the repository root: the job's default directory may not exist.
			expect(last).toContain("\n        working-directory: .\n");
			expect(last).toMatch(/\n {8}run: git checkout (?:-\S+ )*--detach "\$GITHUB_SHA"\n?$/);
			expect(last).toContain("--force");
		});

		it("keeps each platform's chain and attempt apart", () => {
			for (const name of ["export", "publish"]) expect(job(name)).toContain("if: ${{ !cancelled() && ");
			expect(production.match(/name: ota-candidate-\$\{\{ matrix\.platform \}\}-\$\{\{ github\.run_attempt \}\}\n/g)).toHaveLength(3);
			expect(production.match(/name: ota-export-\$\{\{ matrix\.platform \}\}-\$\{\{ github\.run_attempt \}\}\n/g)).toHaveLength(2);
		});
	});

	it.each(workflows)("%s splits prepare, export, publish and tag", (_name, workflow, names) => {
		expect(jobs(workflow).map(([name]) => name)).toEqual(names);
	});

	it.each(workflows)("%s: no job that holds EXPO_TOKEN installs or runs the workspace", (_name, workflow) => {
		const holders = jobs(workflow).filter(([, block]) => block.includes("EXPO_TOKEN"));
		expect(holders.map(([name]) => name)).toEqual(["prepare", "publish"]);
		for (const [name, block] of holders) {
			expect(block, name).not.toContain("./.github/actions/setup");
			// The token-check message names a pnpm env script for the owner's Mac.
			expect(block, name).not.toMatch(/\b(?:pnpm|npm|npx|yarn) (?!env:apply)/);
			expect(block, name).toContain("- uses: ./.github/actions/eas-cli\n");
			expect(block.indexOf("- uses: ./.github/actions/eas-cli"), name).toBeLessThan(block.indexOf("eas "));
		}
	});

	it.each(workflows)("%s: the export job installs and holds no secret", (_name, workflow) => {
		const [, exportJob] = jobs(workflow).find(([name]) => name === "export");
		expect(exportJob).toContain("- uses: ./.github/actions/setup\n");
		expect(exportJob).not.toContain("secrets.");
		expect(exportJob).not.toContain("GH_TOKEN");
		expect(exportJob).toMatch(/\n {4}permissions:\n {6}contents: read\n {4}[a-z]/);
		expect(exportJob).toContain("with-public-env");
	});

	it.each(workflows)("%s publishes the export without bundling", (_name, workflow) => {
		const update = stepScript(workflow, "eas update");
		expect(update).toMatch(/eas update --skip-bundler --input-dir "dist-\$(?:platform|PLATFORM)" --channel "\$CHANNEL" --environment (?:preview|production)/);
		expect(code(workflow)).not.toContain("pnpm exec eas");
	});

	it("installs eas-cli from its lockfile, without install scripts, outside the workspace", () => {
		const dir = new URL("../.github/actions/eas-cli/", import.meta.url);
		const action = readFileSync(new URL("action.yml", dir), "utf8");
		expect(action).toContain('dir="$RUNNER_TEMP/eas-cli"');
		expect(action).toContain("pnpm install --frozen-lockfile --ignore-scripts");
		expect(action).not.toMatch(/\bnpm (?:ci|install)\b/);
		const pkg = JSON.parse(readFileSync(new URL("package.json", dir), "utf8"));
		expect(pkg.dependencies["eas-cli"]).toMatch(/^\d+\.\d+\.\d+$/);
		// ota-publish.test.mjs checks the publish project against apps/mobile's eas-cli.
		const mobile = JSON.parse(readFileSync(new URL("../apps/mobile/package.json", import.meta.url), "utf8"));
		expect(pkg.dependencies["eas-cli"]).toBe(mobile.devDependencies?.["eas-cli"] ?? mobile.dependencies["eas-cli"]);
		// Its own workspace root, with the repository's cooldown.
		const workspace = readFileSync(new URL("pnpm-workspace.yaml", dir), "utf8");
		expect(workspace).toMatch(/^minimumReleaseAge: 4320$/m);
		expect(workspace).not.toMatch(/^packages:/m);
		const lock = readFileSync(new URL("pnpm-lock.yaml", dir), "utf8");
		expect(lock).toMatch(new RegExp(`\\n {6}eas-cli:\\n {8}specifier: ${pkg.dependencies["eas-cli"]}\\n {8}version: ${pkg.dependencies["eas-cli"]}[(\\n]`));
		// Registry packages only, each pinned by a sha512 integrity hash.
		const resolutions = lock.match(/^ {4}resolution: .*$/gm);
		expect(resolutions.length).toBeGreaterThan(100);
		for (const line of resolutions) expect(line).toMatch(/^ {4}resolution: \{integrity: sha512-[A-Za-z0-9+/=]+\}$/);
	});
});

// APP-2331: deploy.yml's production job and mobile-update-production.yml's
// jobs are gated by a job-level `if: github.ref == 'refs/heads/main'`, which
// compares ignoring case. The shell guards refuse a branch named `Main`.
describe("case-sensitive production ref guards", () => {
	const bash = (script, env) =>
		spawnSync("bash", ["-e", "-c", script], { encoding: "utf8", env: { PATH: process.env.PATH, ...env } });
	const refused = ["refs/heads/feature", "refs/heads/Main", "refs/heads/MAIN", "refs/tags/main"];

	it("deploy-web.yml refuses production from any ref but main and leaves staging to branches", () => {
		const web = code(deployWeb);
		const steps = [...web.matchAll(/^ {6}- (?:name|uses): (.+)$/gm)].map((match) => match[1]);
		expect(steps.slice(0, 2)).toEqual(["Guard stale re-run", "Guard production ref"]);
		const step = web.slice(web.indexOf("- name: Guard production ref"), web.indexOf("run: |", web.indexOf("- name: Guard production ref")));
		expect(step).not.toMatch(/\bif:/);
		const script = stepScript(deployWeb, "Guard production ref");
		expect(bash(script, { ENVIRONMENT_NAME: "production", GITHUB_REF: "refs/heads/main" }).status).toBe(0);
		for (const ref of refused) {
			const result = bash(script, { ENVIRONMENT_NAME: "production", GITHUB_REF: ref });
			expect(result.status, ref).toBe(1);
			expect(result.stdout).toContain(`::error::Production deploys run from main only (got ${ref}).`);
			expect(bash(script, { ENVIRONMENT_NAME: "staging", GITHUB_REF: ref }).status, ref).toBe(0);
		}
	});

	const production = code(read("mobile-update-production.yml"));
	const job = (name) => {
		const body = production.slice(production.indexOf("\njobs:\n") + 7);
		return body.split(/\n(?= {2}[a-z][\w-]*:\n)/).find((block) => block.startsWith(`  ${name}:\n`));
	};
	it.each([
		["prepare", "Production OTA runs from main only"],
		["tag", "Production OTA tags move from main only"],
	])("mobile-update-production.yml %s guards the ref first, case-sensitively", (name, message) => {
		const block = job(name);
		const steps = [...block.matchAll(/^ {6}- (?:name|uses): (.+)$/gm)].map((match) => match[1]);
		expect(steps[0]).toBe("Guard ref");
		const script = stepScript(block, "Guard ref");
		expect(bash(script, { GITHUB_REF: "refs/heads/main" }).status).toBe(0);
		for (const ref of refused) {
			const result = bash(script, { GITHUB_REF: ref });
			expect(result.status, ref).toBe(1);
			expect(result.stdout).toContain(`::error::${message} (got ${ref}).`);
		}
	});
});
