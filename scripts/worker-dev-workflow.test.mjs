// @vitest-environment node
import { spawnSync } from "node:child_process";
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Guards .github/workflows/worker-dev.yml (APP-1966, deployments 4.4.0): main's
// web app reaches the golf-app-dev Worker on dev services only, never another
// Worker, without touching the staging or production deploy.
const root = fileURLToPath(new URL("..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const workflow = read(".github/workflows/worker-dev.yml");
const wrangler = read("wrangler.jsonc");
// wrangler.jsonc without its whole-line comments.
const config = JSON.parse(wrangler.replace(/^\s*\/\/.*$/gm, ""));
const worker = config.name;
const manifest = read("env.manifest.ts");
const deployment = (name) =>
	manifest.match(
		new RegExp(`deployments: \\{[^}]*\\b${name}: "([\\w-]+)"`),
	)?.[1];
const devDeployment = deployment("dev");
const prodDeployment = deployment("production");

const steps = workflow
	.split("\n    steps:\n")[1]
	.split(/(?<!^ {6}#.*)\n(?=(?: {6}#.*\n)* {6}- )/m)
	.map((block) => ({
		name: block
			.match(/^ {6}- (?:name: (.+)|uses: ([^@\s]+))/m)
			?.slice(1)
			.find(Boolean),
		block,
	}));
const step = (name) => steps.find((s) => s.name === name)?.block ?? "";
const names = steps.map((s) => s.name);
const script = (name) =>
	step(name)
		.split("run: |\n")[1]
		.split("\n")
		.map((line) => line.slice(10))
		.join("\n");
const run = (name, env, cwd = root) =>
	spawnSync("bash", ["-e", "-c", script(name)], {
		cwd,
		env: { PATH: process.env.PATH, ...env },
		encoding: "utf8",
	});

describe("Worker dev workflow", () => {
	it("runs on shipping main pushes and by hand, in its own group", () => {
		expect(workflow).toMatch(/\n {2}push:\n {4}branches: \[main\]\n/);
		expect(workflow).toMatch(/\n {2}workflow_dispatch:\n/);
		expect(workflow).toMatch(/cancel-in-progress: false/);
		expect(workflow).toMatch(/'deploy-dev-worker'/);
		expect(workflow).not.toMatch(/group: deploy\n/);
		expect(workflow).not.toMatch(/\n {4}needs:/);
		expect(workflow).toMatch(/\n {4}environment:\n {6}name: dev\n/);
	});

	it("builds and publishes only the dev Worker", () => {
		expect(worker).toBe("golf-app");
		expect(config.env.dev).toMatchObject({
			name: `${worker}-dev`,
			workers_dev: true,
			routes: [],
		});
		expect(workflow).toMatch(/\n {6}CLOUDFLARE_ENV: dev\n/);
		expect(workflow).toMatch(
			new RegExp(`\\n {6}EXPECTED_WORKER: ${worker}-dev\\n`),
		);
		expect(step("Deploy Worker")).toMatch(
			/\n {8}run: pnpm exec wrangler deploy\s*$/,
		);
	});

	it("publishes main's head, whichever run starts, so no run rolls dev back", () => {
		expect(step("actions/checkout")).toMatch(/\n {8}with: \{ ref: main \}/);
		// The build names the commit it checked out, which the smoke check expects.
		expect(step("Pick commit")).toMatch(
			/\{ echo "COMMIT=\$commit"; echo "GIT_COMMIT=\$commit"; \} >> "\$GITHUB_ENV"/,
		);
		const vite = read("vite.config.ts");
		expect(vite.indexOf("process.env.GIT_COMMIT")).toBeGreaterThan(-1);
		const sha = vite.indexOf("process.env.GITHUB_SHA");
		if (sha > -1) expect(vite.indexOf("process.env.GIT_COMMIT")).toBeLessThan(sha);
	});

	it("guards ref, services and Worker name before it deploys, then smoke checks", () => {
		const order = [
			"Guard ref",
			"Check dev services",
			"actions/checkout",
			"Pick commit",
			"./.github/actions/setup",
			"Stamp build",
			"Build",
			"Guard Worker name",
			"Deploy Worker",
			"Smoke check",
		];
		expect(names).toEqual(order);
	});

	it("gives the Cloudflare token to the deploy step alone", () => {
		const users = steps.filter((s) => s.block.includes("secrets."));
		expect(users.map((s) => s.name)).toEqual(["Deploy Worker"]);
		expect(workflow.split("\n    steps:\n")[0]).not.toMatch(/secrets\./);
	});

	it("refuses production or foreign service values", () => {
		const dev = {
			VITE_CLERK_PUBLISHABLE_KEY: "pk_test_abc",
			VITE_CONVEX_URL: `https://${devDeployment}.eu-west-1.convex.cloud`,
		};
		expect(run("Check dev services", dev).status).toBe(0);
		const live = run("Check dev services", {
			...dev,
			VITE_CLERK_PUBLISHABLE_KEY: "pk_live_abc",
		});
		expect(live.status).toBe(1);
		expect(live.stdout).toMatch(/::error::.*pk_test_/);
		const prod = run("Check dev services", {
			...dev,
			VITE_CONVEX_URL: `https://${prodDeployment}.eu-west-1.convex.cloud`,
		});
		expect(prod.status).toBe(1);
		expect(prod.stdout).toMatch(new RegExp(`::error::.*${prodDeployment}`));
		expect(
			run("Check dev services", { ...dev, VITE_CONVEX_URL: "" }).status,
		).toBe(1);
	});

	it("refuses a build for any other Worker", () => {
		const built = (name, extra = { workers_dev: true, routes: [] }) => {
			const dir = mkdtempSync(join(tmpdir(), "worker-dev-"));
			mkdirSync(join(dir, "dist/server"), { recursive: true });
			writeFileSync(
				join(dir, "dist/server/wrangler.json"),
				JSON.stringify({ name, ...extra }),
			);
			return run(
				"Guard Worker name",
				{ EXPECTED_WORKER: `${worker}-dev` },
				dir,
			);
		};
		expect(built(`${worker}-dev`).status).toBe(0);
		for (const other of [worker, `${worker}-staging`, `${worker}-pr`]) {
			const result = built(other);
			expect(result.status).toBe(1);
			expect(result.stdout).toMatch(
				new RegExp(`::error::Built Worker is ${other},`),
			);
		}
	});
	it("refuses a dev Worker that would take a route", () => {
		const built = (config) => {
			const dir = mkdtempSync(join(tmpdir(), "worker-dev-"));
			mkdirSync(join(dir, "dist/server"), { recursive: true });
			writeFileSync(
				join(dir, "dist/server/wrangler.json"),
				JSON.stringify({ name: `${worker}-dev`, ...config }),
			);
			return run(
				"Guard Worker name",
				{ EXPECTED_WORKER: `${worker}-dev` },
				dir,
			);
		};
		for (const config of [
			{
				workers_dev: true,
				routes: [{ pattern: "example.appelent.nl", custom_domain: true }],
			},
			{ workers_dev: true, routes: [], route: "example.appelent.nl/*" },
			{ workers_dev: false, routes: [] },
			{ workers_dev: true },
		]) {
			const result = built(config);
			expect(result.status).toBe(1);
			expect(result.stdout).toMatch(/::error::.*workers\.dev only/);
		}
	});

	it("smoke check passes only on this build of main's head on dev", () => {
		const COMMIT = "a".repeat(40);
		const BUILT_AT = "2026-12-28T10:00:00.000Z";
		const smoke = (version, home = "200") => {
			const dir = mkdtempSync(join(tmpdir(), "worker-dev-smoke-"));
			mkdirSync(join(dir, "bin"));
			const curl = join(dir, "bin/curl");
			writeFileSync(
				curl,
				`#!/bin/bash\ncase "$*" in\n  *"/version"*) printf '%s' '${JSON.stringify(version)}' ;;\n  *) printf '${home}' ;;\nesac\n`,
			);
			chmodSync(curl, 0o755);
			writeFileSync(join(dir, "bin/sleep"), "#!/bin/bash\n");
			chmodSync(join(dir, "bin/sleep"), 0o755);
			return run("Smoke check", {
				PATH: `${join(dir, "bin")}:${process.env.PATH}`,
				COMMIT,
				BUILT_AT,
				DEV_DEPLOYMENT: devDeployment,
				ORIGIN: "https://dev.example",
				GITHUB_STEP_SUMMARY: join(dir, "summary.md"),
			});
		};
		const good = {
			commit: COMMIT,
			deployedAt: BUILT_AT,
			convex: devDeployment,
		};
		expect(smoke(good).status).toBe(0);
		for (const stale of [
			{ ...good, commit: "b".repeat(40) },
			{ ...good, deployedAt: "2026-12-27T10:00:00.000Z" },
			{ ...good, convex: prodDeployment },
		]) {
			const result = smoke(stale);
			expect(result.status).toBe(1);
			expect(result.stdout).toMatch(/::error::.*\/version reports/);
		}
		const missing = smoke(good, "404");
		expect(missing.status).toBe(1);
		expect(missing.stdout).toMatch(/::error::.*answered 404/);
	});
});
