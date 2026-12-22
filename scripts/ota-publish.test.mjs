// @vitest-environment node
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parsePublicEnv, publicEnv, writeProject } from "./ota-publish.mjs";

const scriptPath = fileURLToPath(new URL("./ota-publish.mjs", import.meta.url));
const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const PROJECT_ID = "e42512f9-8d86-4f78-8dd5-85383f239df7";
const RUNTIME = "0447ec7467dd2c331a234c2026154accf5035307";

const write = (file, text) => {
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, typeof text === "string" ? text : JSON.stringify(text));
};
const git = (cwd, args) => spawnSync("git", args, { cwd, encoding: "utf8" });

// A checkout with the mobile files the project reads, and an iOS export as
// the export job leaves it.
function fixture({ config = {}, runtime = {}, metadata, extraDist } = {}) {
	const root = mkdtempSync(join(tmpdir(), "fairway-ota-publish-"));
	const checkout = join(root, "checkout");
	const identity = {
		slug: "fairway",
		owner: "appelent",
		extra: { eas: { projectId: PROJECT_ID } },
		updates: { url: `https://u.expo.dev/${PROJECT_ID}` },
	};
	write(join(checkout, "apps/mobile/app.json"), { expo: { ...identity, runtimeVersion: { policy: "fingerprint" } } });
	write(join(checkout, "apps/mobile/package.json"), { dependencies: { "expo-updates": "~58.0.23" } });
	write(join(checkout, "apps/mobile/eas.json"), { cli: { appVersionSource: "remote" } });
	git(checkout, ["init", "-q"]);
	git(checkout, ["add", "."]);
	git(checkout, ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "init"]);

	const exported = join(root, "export");
	write(join(exported, "config.json"), {
		...identity,
		name: "Fairway Preview",
		version: "1.0.0",
		sdkVersion: "58.0.0",
		runtimeVersion: { policy: "fingerprint" },
		plugins: ["expo-router", ["@sentry/react-native/expo", {}]],
		hooks: { postPublish: [] },
		extra: { ...identity.extra, appVariant: "preview" },
		...config,
	});
	write(join(exported, "runtime-ios.json"), { runtimeVersion: RUNTIME, fingerprintSources: [], workflow: "managed", ...runtime });
	const dist = join(exported, "dist-ios");
	write(join(dist, "_expo/static/js/ios/index.hbc"), "bundle");
	write(join(dist, "assets/abc"), "png");
	write(
		join(dist, "metadata.json"),
		metadata ?? {
			version: 0,
			bundler: "metro",
			fileMetadata: { ios: { bundle: "_expo/static/js/ios/index.hbc", assets: [{ path: "assets/abc", ext: "png" }] } },
		},
	);
	extraDist?.(dist);
	return { root, checkout, exported };
}

describe("public values", () => {
	it("keeps EXPO_PUBLIC_ values from EAS, never the workflow's commit", () => {
		expect(
			publicEnv({
				EXPO_PUBLIC_CONVEX_URL: "https://x.convex.cloud",
				EXPO_PUBLIC_COMMIT_SHA: "abc",
				EXPO_PUBLIC_EMPTY: "",
				EXPO_TOKEN: "secret",
				SENTRY_AUTH_TOKEN: "secret",
			}),
		).toEqual({ EXPO_PUBLIC_CONVEX_URL: "https://x.convex.cloud" });
		expect(() => publicEnv({ EXPO_PUBLIC_X: "a\nb" })).toThrow("spans lines");
	});

	it("refuses a handoff that would widen the export job's environment", () => {
		expect(parsePublicEnv('{"EXPO_PUBLIC_A":"1"}')).toEqual({ EXPO_PUBLIC_A: "1" });
		for (const text of ['{"PATH":"/tmp"}', '{"NODE_OPTIONS":"--require x"}', '{"EXPO_PUBLIC_COMMIT_SHA":"x"}', '{"EXPO_PUBLIC_A":1}']) {
			expect(() => parsePublicEnv(text), text).toThrow("unexpected entry");
		}
		expect(() => parsePublicEnv("{}")).toThrow("no EXPO_PUBLIC_ values");
		expect(() => parsePublicEnv("")).toThrow("not JSON");
		expect(() => parsePublicEnv("[]")).toThrow("not an object");
	});

	it("runs the export command with the values and without dotenv files", () => {
		const result = spawnSync(
			"node",
			[scriptPath, "with-public-env", "node", "-e", "console.log(JSON.stringify([process.env.EXPO_PUBLIC_A, process.env.EXPO_NO_DOTENV, process.env.PUBLIC_ENV ?? null]))"],
			{ encoding: "utf8", env: { PATH: process.env.PATH, PUBLIC_ENV: '{"EXPO_PUBLIC_A":"1"}' } },
		);
		expect(result.status, result.stdout + result.stderr).toBe(0);
		expect(JSON.parse(result.stdout)).toEqual(["1", "1", null]);
	});
});

describe("publish project", () => {
	it("holds only data from the export, identity from the checkout, and a runtime stand-in", () => {
		const { checkout, exported } = fixture();
		const out = writeProject(checkout, ".ota-publish", exported, ["ios"]);
		const app = JSON.parse(readFileSync(join(out, "app.json"), "utf8")).expo;
		expect(app.plugins).toBeUndefined();
		expect(app.hooks).toBeUndefined();
		expect(app).toMatchObject({ name: "Fairway Preview", owner: "appelent", extra: { appVariant: "preview" } });
		expect(JSON.parse(readFileSync(join(out, "package.json"), "utf8")).dependencies).toEqual({ "expo-updates": "58.0.23" });
		expect(readFileSync(join(out, "dist-ios/_expo/static/js/ios/index.hbc"), "utf8")).toBe("bundle");

		const resolved = spawnSync(join(out, "node_modules/expo-updates/bin/cli"), ["runtimeversion:resolve", "--platform", "ios", "--workflow", "managed"], { encoding: "utf8" });
		expect(resolved.status, resolved.stderr).toBe(0);
		expect(JSON.parse(resolved.stdout).runtimeVersion).toBe(RUNTIME);
		expect(spawnSync(join(out, "node_modules/expo-updates/bin/cli"), ["fingerprint:generate"]).status).toBe(1);

		// eas-cli marks the update's commit dirty for an untracked project.
		expect(git(checkout, ["status", "--porcelain"]).stdout).toBe("");
	});

	it("writes an identity-only project for EAS reads", () => {
		const { checkout } = fixture();
		const out = writeProject(checkout, ".ota-publish");
		expect(JSON.parse(readFileSync(join(out, "app.json"), "utf8")).expo).toEqual({
			name: "fairway",
			slug: "fairway",
			owner: "appelent",
			extra: { eas: { projectId: PROJECT_ID } },
			updates: { url: `https://u.expo.dev/${PROJECT_ID}` },
		});
	});

	it.each([
		["another project", { config: { extra: { eas: { projectId: "other" } } } }, "projectId"],
		["another owner", { config: { owner: "someone" } }, "owner"],
		["another update URL", { config: { updates: { url: "https://u.expo.dev/other" } } }, "updatesUrl"],
		["a runtime with a path", { runtime: { runtimeVersion: "../x" } }, "not a plain runtime"],
		["a metadata path outside the export", {
			metadata: { fileMetadata: { ios: { bundle: "../../../proc/self/environ", assets: [] } } },
		}, "not a file in the export"],
		["an absolute metadata path", {
			metadata: { fileMetadata: { ios: { bundle: "_expo/static/js/ios/index.hbc", assets: [{ path: "/proc/self/environ" }] } } },
		}, "names \"/proc/self/environ\""],
		["a second platform", {
			metadata: { fileMetadata: { ios: { bundle: "_expo/static/js/ios/index.hbc", assets: [] }, android: { bundle: "x", assets: [] } } },
		}, "ios only"],
		["a symlink", { extraDist: (dist) => symlinkSync("/proc/self/environ", join(dist, "assets/env")) }, "symlink"],
	])("refuses an export with %s", (_name, options, message) => {
		const { checkout, exported } = fixture(options);
		expect(() => writeProject(checkout, ".ota-publish", exported, ["ios"])).toThrow(message);
	});

	it("stays inside the checkout and never reuses a folder", () => {
		const { checkout, exported } = fixture();
		expect(() => writeProject(checkout, "../outside", exported, ["ios"])).toThrow("inside the checkout");
		writeProject(checkout, ".ota-publish");
		expect(() => writeProject(checkout, ".ota-publish")).toThrow("already exists");
	});

	// The eas-cli calls `eas update --skip-bundler` makes before it reaches EAS,
	// against the written project: config without plugins or app.config.ts, the
	// stand-in's runtime and fingerprint, managed workflow, the checkout's commit.
	it("is what eas-cli publishes from without loading workspace code", async () => {
		const { checkout, exported } = fixture();
		const out = writeProject(checkout, ".ota-publish", exported, ["ios"]);
		// CI sets EAS_CLI_DIR to the publish jobs' own install (.github/actions/eas-cli).
		const require = createRequire(join(process.env.EAS_CLI_DIR ?? join(repoRoot, "apps/mobile"), "package.json"));
		const build = join(dirname(require.resolve("eas-cli/package.json")), "build");
		const load = (path) => require(join(build, path));
		const { getPublicExpoConfigAsync } = load("project/expoConfig");
		const { getRuntimeVersionInfoObjectsAsync } = load("project/publish");
		const { resolveWorkflowPerPlatformAsync } = load("project/workflow");
		const { ensureEASUpdateIsConfiguredAsync } = load("update/configure");
		const { resolveVcsClient } = load("vcs");
		const { isExpoInstalled } = load("project/projectUtils");

		const cwd = process.cwd();
		process.chdir(out);
		try {
			expect(isExpoInstalled(out)).toBe(false);
			const exp = await getPublicExpoConfigAsync(out);
			expect(exp.name).toBe("Fairway Preview");
			expect(exp.plugins).toBeUndefined();
			const vcsClient = resolveVcsClient(false);
			await ensureEASUpdateIsConfiguredAsync({
				exp, projectId: PROJECT_ID, projectDir: out, vcsClient, platform: "ios", env: undefined, manifestHostOverride: null,
			});
			const workflows = await resolveWorkflowPerPlatformAsync(out, vcsClient);
			expect(workflows.ios).toBe("managed");
			const [{ runtimeVersionInfo }] = await getRuntimeVersionInfoObjectsAsync({ exp, platforms: ["ios"], workflows, projectDir: out, env: {} });
			expect(runtimeVersionInfo.runtimeVersion).toBe(RUNTIME);
			expect(runtimeVersionInfo.expoUpdatesRuntimeFingerprintHash).toBe(RUNTIME);
			expect(await vcsClient.getCommitHashAsync()).toBe(git(checkout, ["rev-parse", "HEAD"]).stdout.trim());
			expect(await vcsClient.hasUncommittedChangesAsync()).toBe(false);
		} finally {
			process.chdir(cwd);
		}
	});
});
