// @vitest-environment node
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// APP-1119, APP-1770 (deployments 3.2.0): the Convex dev push. Checks its
// triggers, its isolation from the staging and production deploy, and runs its
// guard steps against sample keys.
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const workflow = read(".github/workflows/convex-dev.yml");
const deploy = read(".github/workflows/deploy.yml");
const deployWeb = read(".github/workflows/deploy-web.yml");
// The workflow without comment lines, so the checks read only what runs.
const code = workflow
	.split("\n")
	.filter((line) => !/^\s*#/.test(line))
	.join("\n");

// The `run: |` block of the step with this name, dedented.
function stepScript(name) {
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

function run(script, env) {
	return spawnSync("bash", ["-e", "-c", script], {
		env: { PATH: process.env.PATH, ...env },
		encoding: "utf8",
	});
}

describe("convex-dev.yml", () => {
	it("runs on backend merges to main and by manual dispatch", () => {
		expect(workflow).toMatch(/^on:\n {2}push:\n {4}branches: \[main\]\n {4}paths:\n/m);
		for (const path of ["convex/**", "packages/core/**", "pnpm-lock.yaml"]) {
			expect(workflow).toContain(`      - "${path}"`);
		}
		expect(workflow).toMatch(/^ {2}workflow_dispatch:$/m);
	});

	it("has its own queue and never touches staging or production", () => {
		// APP-2331: github.ref_protected keeps a branch named Main out of main's queue.
		expect(workflow).toMatch(
			/^concurrency:\n {2}group: \$\{\{ github\.ref == 'refs\/heads\/main' && github\.ref_protected && 'deploy-dev' \|\| format\('dev-refused-\{0\}', github\.run_id\) \}\}\n {2}cancel-in-progress: false$/m,
		);
		expect(deploy).not.toMatch(/deploy-dev|convex-dev/);
		expect(deployWeb).not.toMatch(/deploy-dev/);
		expect(workflow).not.toMatch(/^\s+needs:/m);
		expect(code).not.toMatch(/production|staging|preview|--prod|--cmd|--preview/);
		expect(workflow).toMatch(/^ {4}environment: dev$/m);
		expect(workflow).toMatch(/run: pnpm exec convex deploy$/m);
	});

	it("checks the key before checkout and accepts only the shared dev deployment's key", () => {
		expect(workflow.indexOf("- name: Check dev key")).toBeLessThan(workflow.indexOf("actions/checkout@"));
		const script = stepScript("Check dev key");
		const cases = [
			{ key: "dev:amiable-cuttlefish-923|secret", ok: true },
			{ key: undefined, ok: false },
			{ key: "", ok: false },
			{ key: "prod:giddy-pelican-141|secret", ok: false },
			{ key: "preview:eric-jansen:golf|secret", ok: false },
			{ key: " dev:leading-space|secret", ok: false },
			{ key: "dev:someone-elses-123|secret", ok: false },
			{ key: "dev:amiable-cuttlefish-923", ok: false },
		];
		for (const { key, ok } of cases) {
			const result = run(script, key === undefined ? {} : { CONVEX_DEPLOY_KEY: key });
			expect(result.status === 0, `key ${JSON.stringify(key)}: ${result.stdout}${result.stderr}`).toBe(ok);
			if (!ok) {
				expect(result.stdout).toMatch(
					/^::error::CONVEX_DEPLOY_KEY in the dev Environment is missing or not a dev: key for amiable-cuttlefish-923\.$/m,
				);
				if (key) expect(result.stdout).not.toContain(key);
			}
		}
	});

	it("scopes the deploy key to the steps that use it and bounds the run", () => {
		const job = workflow.slice(workflow.indexOf("  push-dev:"), workflow.indexOf("    steps:"));
		expect(job).not.toMatch(/^ {4}env:/m);
		expect(job).toMatch(/^ {4}timeout-minutes: 15$/m);
		const keyed = [
			...code.matchAll(
				/\n {6}- name: ([^\n]+)\n(?:(?! {6}- )[^\n]*\n)*? {10}CONVEX_DEPLOY_KEY: \$\{\{ secrets\.CONVEX_DEPLOY_KEY \}\}/g,
			),
		].map((match) => match[1]);
		expect(keyed).toEqual(["Check dev key", "Push functions to dev", "Function spec"]);
		expect(workflow.match(/secrets\.CONVEX_DEPLOY_KEY/g)).toHaveLength(keyed.length);
		expect(code).toMatch(/- name: Push functions to dev\n {8}timeout-minutes: 10\n/);
	});

	it("blocks a re-run of an older commit, after checkout and before install and push", () => {
		const checkout = code.indexOf("actions/checkout@");
		const guard = code.indexOf("- name: Guard stale re-run");
		expect(checkout).toBeGreaterThan(-1);
		expect(guard).toBeGreaterThan(checkout);
		expect(guard).toBeLessThan(code.indexOf("uses: ./.github/actions/setup"));
		expect(guard).toBeLessThan(code.indexOf("run: pnpm exec convex deploy"));
		expect(code).toMatch(/- name: Guard stale re-run\n {8}if: github\.run_attempt != '1'\n/);
		const script = stepScript("Guard stale re-run");
		const dir = mkdtempSync(join(tmpdir(), "stale-rerun-"));
		writeFileSync(
			join(dir, "git"),
			'#!/usr/bin/env bash\ncase "$*" in\n  "fetch -q origin main") ;;\n  "rev-parse FETCH_HEAD") echo "$MAIN_HEAD" ;;\n  *) exit 9 ;;\nesac\n',
		);
		chmodSync(join(dir, "git"), 0o755);
		const path = `${dir}:${process.env.PATH}`;
		const current = run(script, { PATH: path, MAIN_HEAD: "aaa", GITHUB_SHA: "aaa" });
		expect(current.status, current.stdout + current.stderr).toBe(0);
		const stale = run(script, { PATH: path, MAIN_HEAD: "bbb", GITHUB_SHA: "aaa" });
		expect(stale.status).toBe(1);
		expect(stale.stdout).toMatch(/^::error::This run pushes aaa but main is at bbb\./m);
	});

	// APP-2331: expressions compare strings ignoring case, so the step has no
	// `if:` and checks the ref in the shell.
	it("allows only main, case-sensitively", () => {
		expect(workflow).toMatch(/- name: Guard ref\n\s+run: \|\n/);
		expect(run(stepScript("Guard ref"), { GITHUB_REF: "refs/heads/main" }).status).toBe(0);
		for (const ref of ["refs/heads/feature", "refs/heads/Main", "refs/heads/MAIN", "refs/tags/main"]) {
			const result = run(stepScript("Guard ref"), { GITHUB_REF: ref });
			expect(result.status, ref).toBe(1);
			expect(result.stdout).toContain(`::error::Dev pushes run from main only (got ${ref}).`);
		}
	});


	it("lists the functions on dev in the run summary", () => {
		const dir = mkdtempSync(join(tmpdir(), "convex-dev-"));
		const spec = {
			url: "https://amiable-cuttlefish-923.convex.cloud",
			functions: [
				{ identifier: "rounds.js:list", functionType: "Query" },
				{ identifier: "auth.js:me", functionType: "Query" },
				{ functionType: "HttpAction", method: "POST", path: "/clerk/webhook" },
			],
		};
		writeFileSync(
			join(dir, "pnpm"),
			`#!/usr/bin/env bash\n[ "$*" = "exec convex function-spec" ] || exit 9\necho '${JSON.stringify(spec)}'\n`,
		);
		chmodSync(join(dir, "pnpm"), 0o755);
		const summary = join(dir, "summary.md");
		const result = run(stepScript("Function spec"), {
			PATH: `${dir}:${process.env.PATH}`,
			RUNNER_TEMP: dir,
			GITHUB_STEP_SUMMARY: summary,
		});
		expect(result.status, result.stderr).toBe(0);
		expect(readFileSync(summary, "utf8")).toBe(
			"### Functions on dev: 3\n```\nPOST /clerk/webhook\nauth.js:me\nrounds.js:list\n```\n",
		);
	});

	it.each(["not-json", '{"functions":[{"functionType":"Query"}]}'])(
		"fails the function summary on output it cannot read: %s",
		(output) => {
			expect(workflow).toMatch(/- name: Function spec\n {8}shell: bash\n/);
			const dir = mkdtempSync(join(tmpdir(), "convex-dev-bad-"));
			writeFileSync(join(dir, "pnpm"), `#!/usr/bin/env bash\necho '${output}'\n`);
			chmodSync(join(dir, "pnpm"), 0o755);
			// `shell: bash` runs the step with -eo pipefail.
			const result = spawnSync("bash", ["-eo", "pipefail", "-c", stepScript("Function spec")], {
				env: { PATH: `${dir}:${process.env.PATH}`, RUNNER_TEMP: dir, GITHUB_STEP_SUMMARY: join(dir, "summary.md") },
				encoding: "utf8",
			});
			expect(result.status).not.toBe(0);
		},
	);
});
