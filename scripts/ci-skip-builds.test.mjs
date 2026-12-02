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
			"  node-datachannel: false # skipped in CI (APP-1088)",
		]);
	});

	it("handles quoted scoped names", () => {
		const yaml = 'allowBuilds:\n  "@sentry/cli": true # binary\n  esbuild: true\n';
		expect(skipBuilds(yaml, ["@sentry/cli"])).toBe(
			'allowBuilds:\n  "@sentry/cli": false # skipped in CI (APP-1088)\n  esbuild: true\n',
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

	it("does not match a package whose name only starts with the requested one", () => {
		const yaml = "allowBuilds:\n  esbuild-wasm: true\n";
		expect(() => skipBuilds(yaml, ["esbuild"])).toThrow();
	});
});
