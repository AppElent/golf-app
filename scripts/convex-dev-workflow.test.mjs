// @vitest-environment node
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// APP-1119: the Convex dev push. Checks its triggers, its isolation from the
// staging and production deploy, and runs its guard steps against sample keys.
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const workflow = read(".github/workflows/convex-dev.yml");
const deploy = read(".github/workflows/deploy.yml");
const deployWeb = read(".github/workflows/deploy-web.yml");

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
		expect(workflow).toMatch(/^concurrency:\n {2}group: deploy-dev\n {2}cancel-in-progress: false$/m);
		expect(deploy).not.toMatch(/deploy-dev|convex-dev/);
		expect(deployWeb).not.toMatch(/deploy-dev/);
		expect(workflow).not.toMatch(/^\s+needs:/m);
		const code = workflow
			.split("\n")
			.filter((line) => !/^\s*#/.test(line))
			.join("\n");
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

	it("allows only main", () => {
		expect(workflow).toMatch(/- name: Guard ref\n\s+if: github\.ref != 'refs\/heads\/main'\n/);
		const result = run(stepScript("Guard ref"), { GITHUB_REF: "refs/heads/feature" });
		expect(result.status).toBe(1);
		expect(result.stdout).toMatch(/^::error::Dev pushes run from main only \(got refs\/heads\/feature\)\.$/m);
	});

	it("lists the functions on dev in the run summary", () => {
		const dir = mkdtempSync(join(tmpdir(), "convex-dev-"));
		const spec = {
			url: "https://amiable-cuttlefish-923.convex.cloud",
			functions: [
				{ identifier: "rounds.js:list", functionType: "Query" },
				{ identifier: "auth.js:me", functionType: "Query" },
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
			"### Functions on dev: 2\n```\nauth.js:me\nrounds.js:list\n```\n",
		);
	});
});
