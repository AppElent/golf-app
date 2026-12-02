// @vitest-environment node
import { execSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { skipBuilds } from "./ci-skip-builds.mjs";

// A fixture, not the real file: in CI the setup action has already edited it.
const workspace = `packages:
  - "apps/*"

allowBuilds:
  esbuild: true # bundler binary
  node-datachannel: true # Expo Device Hub's Android streaming binary
  "@sentry/cli": true # downloads sentry-cli
  core-js: false # postinstall is a sponsorship notice

overrides:
  "tar@<7.5.21": "^7.5.21"
`;

describe("skipBuilds", () => {
	it("turns node-datachannel's build off and leaves every other line alone", () => {
		const result = skipBuilds(workspace, ["node-datachannel"]);
		const before = workspace.split("\n");
		const after = result.split("\n");
		expect(after).toHaveLength(before.length);
		const changed = after.filter((line, i) => line !== before[i]);
		expect(changed).toEqual([
			"  node-datachannel: false # skipped by scripts/ci-skip-builds.mjs (APP-1088)",
		]);
	});

	it("handles quoted scoped names", () => {
		const yaml = 'allowBuilds:\n  "@sentry/cli": true # binary\n  esbuild: true\n';
		expect(skipBuilds(yaml, ["@sentry/cli"])).toBe(
			'allowBuilds:\n  "@sentry/cli": false # skipped by scripts/ci-skip-builds.mjs (APP-1088)\n  esbuild: true\n',
		);
	});

	it("fails when the entry is missing, already false, or outside allowBuilds", () => {
		expect(() => skipBuilds(workspace, ["not-a-package"])).toThrow(/0 "not-a-package: true"/);
		expect(() => skipBuilds(workspace, ["core-js"])).toThrow(/0 "core-js: true"/);
		const outside = "allowBuilds:\n  esbuild: true\nother:\n  node-datachannel: true\n";
		expect(() => skipBuilds(outside, ["node-datachannel"])).toThrow();
	});

	it("with ifListed, leaves an older workspace without the entry alone", () => {
		const older = "allowBuilds:\n  esbuild: true\n";
		expect(skipBuilds(older, ["node-datachannel"], { ifListed: true })).toBe(older);
		expect(skipBuilds("packages: []\n", ["node-datachannel"], { ifListed: true })).toBe(
			"packages: []\n",
		);
		expect(skipBuilds(workspace, ["node-datachannel"], { ifListed: true })).toBe(
			skipBuilds(workspace, ["node-datachannel"]),
		);
	});

	it("with ifListed, leaves an already skipped entry alone, so the EAS hook can run twice", () => {
		const once = skipBuilds(workspace, ["node-datachannel"], { ifListed: true });
		expect(skipBuilds(once, ["node-datachannel"], { ifListed: true })).toBe(once);
	});

	it("does not match a package whose name only starts with the requested one", () => {
		const yaml = "allowBuilds:\n  esbuild-wasm: true\n";
		expect(() => skipBuilds(yaml, ["esbuild"])).toThrow();
	});
});

// APP-1124: EAS runs `pnpm run eas-build-pre-install` in apps/mobile before the
// install. Without pnpm_config_verify_deps_before_run=false, pnpm installs
// first and runs node-datachannel's build script before the hook can skip it.
describe("EAS pre-install hook", () => {
	const mobile = fileURLToPath(new URL("../apps/mobile/", import.meta.url));
	const hook = JSON.parse(readFileSync(join(mobile, "package.json"), "utf8")).scripts[
		"eas-build-pre-install"
	];
	const eas = JSON.parse(readFileSync(join(mobile, "eas.json"), "utf8"));

	it("turns off verifyDepsBeforeRun in every build profile", () => {
		const env = (name) => {
			const profile = eas.build[name];
			return { ...(profile.extends ? env(profile.extends) : {}), ...profile.env };
		};
		for (const name of Object.keys(eas.build)) {
			expect(env(name).pnpm_config_verify_deps_before_run, name).toBe("false");
		}
	});

	it("skips node-datachannel in the root workspace file, and is a no-op the second time", () => {
		const dir = mkdtempSync(join(tmpdir(), "eas-hook-"));
		const cwd = join(dir, "apps", "mobile");
		mkdirSync(join(dir, "scripts"), { recursive: true });
		mkdirSync(cwd, { recursive: true });
		copyFileSync(
			fileURLToPath(new URL("./ci-skip-builds.mjs", import.meta.url)),
			join(dir, "scripts", "ci-skip-builds.mjs"),
		);
		writeFileSync(join(dir, "pnpm-workspace.yaml"), workspace);
		const run = () => execSync(hook, { cwd, encoding: "utf8" });

		try {
			run();
			const once = readFileSync(join(dir, "pnpm-workspace.yaml"), "utf8");
			expect(once).toBe(skipBuilds(workspace, ["node-datachannel"]));
			run();
			expect(readFileSync(join(dir, "pnpm-workspace.yaml"), "utf8")).toBe(once);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
