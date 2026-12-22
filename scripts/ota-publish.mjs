// OTA export/publish split (APP-2015). The OTA workflows bundle the app in a
// job without EXPO_TOKEN, since the workspace install and Metro run
// dependency code there, and publish the bundle from a job that installs
// nothing from the workspace and runs eas-cli from .github/actions/eas-cli.
//
// eas-cli still needs a project to publish from. `project` writes one into the
// checkout: app.json, eas.json and package.json, with no app.config.ts, no
// config plugins and no workspace node_modules, so eas-cli loads no repository
// code. Identity fields come from the checkout's apps/mobile/app.json; the
// exported public config must match them. A small expo-updates stand-in
// answers `runtimeversion:resolve` with the export job's result, so the update
// carries the same runtime and fingerprint sources as before the split.
//
// The export is untrusted input to the token job. `project` refuses a
// symlink anywhere in it, a metadata.json path outside its folder, and a
// runtime that is not a plain fingerprint: eas-cli uploads every file
// metadata.json names, and a path such as /proc/self/environ would publish
// the token.
//
//   node scripts/ota-publish.mjs public-env <file>          # under `eas env:exec`
//   node scripts/ota-publish.mjs with-public-env <cmd...>   # PUBLIC_ENV=<json>
//   node scripts/ota-publish.mjs project <dir> [<export-dir> <platform>...]
//
// Only Node built-ins: the token jobs never install the workspace.
import { spawnSync } from "node:child_process";
import {
	appendFileSync,
	chmodSync,
	cpSync,
	existsSync,
	lstatSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	realpathSync,
	writeFileSync,
} from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const MOBILE = "apps/mobile";
const PLATFORMS = new Set(["ios", "android"]);
const PUBLIC_NAME_RE = /^EXPO_PUBLIC_[A-Z0-9_]+$/;
const RUNTIME_RE = /^[A-Za-z0-9_.-]+$/;
// Set by the workflow for the build itself, never taken from EAS.
const WORKFLOW_OWNED = new Set(["EXPO_PUBLIC_COMMIT_SHA"]);

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const writeJson = (file, value) => writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);

/** The EXPO_PUBLIC_ values of an environment: what `eas update --environment` inlined into the bundle. */
export function publicEnv(env = process.env) {
	const values = {};
	for (const [name, value] of Object.entries(env)) {
		if (!PUBLIC_NAME_RE.test(name) || WORKFLOW_OWNED.has(name) || !value) continue;
		if (/[\r\n]/.test(value)) throw new Error(`${name} spans lines.`);
		values[name] = value;
	}
	return values;
}

/** Parses PUBLIC_ENV and keeps only EXPO_PUBLIC_ names, so the export job's env cannot be widened. */
export function parsePublicEnv(text) {
	let parsed;
	try {
		parsed = JSON.parse(text ?? "");
	} catch {
		throw new Error("PUBLIC_ENV is not JSON.");
	}
	if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("PUBLIC_ENV is not an object.");
	const values = {};
	for (const [name, value] of Object.entries(parsed)) {
		if (!PUBLIC_NAME_RE.test(name) || WORKFLOW_OWNED.has(name) || typeof value !== "string" || /[\r\n]/.test(value)) {
			throw new Error(`PUBLIC_ENV has an unexpected entry "${name}".`);
		}
		values[name] = value;
	}
	if (!Object.keys(values).length) throw new Error("PUBLIC_ENV has no EXPO_PUBLIC_ values; the bundle would have no backend.");
	return values;
}

function trustedIdentity(root) {
	const { expo } = readJson(join(root, MOBILE, "app.json"));
	const identity = {
		slug: expo?.slug,
		owner: expo?.owner,
		projectId: expo?.extra?.eas?.projectId,
		updatesUrl: expo?.updates?.url,
	};
	for (const [key, value] of Object.entries(identity)) {
		if (typeof value !== "string" || !value) throw new Error(`${MOBILE}/app.json has no ${key}.`);
	}
	return identity;
}

function expoUpdatesVersion(root) {
	const spec = readJson(join(root, MOBILE, "package.json")).dependencies?.["expo-updates"];
	const version = typeof spec === "string" ? spec.replace(/^[~^]/, "") : "";
	if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Cannot read the expo-updates version from "${spec}".`);
	return version;
}

/** The exported public config, checked against the checkout's identity, without anything eas-cli would load as code. */
export function publishConfig(config, identity) {
	if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error("The exported config is not an object.");
	const found = {
		slug: config.slug,
		owner: config.owner,
		projectId: config.extra?.eas?.projectId,
		updatesUrl: config.updates?.url,
	};
	for (const [key, value] of Object.entries(identity)) {
		if (found[key] !== value) throw new Error(`The exported config's ${key} "${found[key]}" is not "${value}".`);
	}
	const { plugins: _plugins, hooks: _hooks, _internal, ...rest } = config;
	return rest;
}

export function readRuntime(file, platform) {
	const runtime = readJson(file);
	if (!runtime || typeof runtime.runtimeVersion !== "string" || !RUNTIME_RE.test(runtime.runtimeVersion)) {
		throw new Error(`The exported ${platform} runtime is not a plain runtime version.`);
	}
	if (runtime.fingerprintSources !== undefined && !Array.isArray(runtime.fingerprintSources)) {
		throw new Error(`The exported ${platform} fingerprint sources are not a list.`);
	}
	return runtime;
}

function assertNoSymlinks(dir) {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isSymbolicLink()) throw new Error(`The export holds a symlink: ${path}.`);
		if (entry.isDirectory()) assertNoSymlinks(path);
		else if (!entry.isFile()) throw new Error(`The export holds a special file: ${path}.`);
	}
}

/** Every file metadata.json names must be a regular file inside dist; eas-cli uploads each one. */
export function checkDist(dist, platform) {
	if (!existsSync(dist) || !lstatSync(dist).isDirectory()) throw new Error(`No ${platform} export at ${dist}.`);
	assertNoSymlinks(dist);
	const metadata = readJson(join(dist, "metadata.json"));
	const files = metadata?.fileMetadata;
	if (!files || typeof files !== "object" || Object.keys(files).join() !== platform) {
		throw new Error(`The ${platform} export's metadata.json must describe ${platform} only.`);
	}
	const { bundle, assets } = files[platform] ?? {};
	if (!Array.isArray(assets)) throw new Error(`The ${platform} export lists no assets.`);
	const root = realpathSync(dist);
	for (const path of [bundle, ...assets.map((asset) => asset?.path)]) {
		if (typeof path !== "string" || !path || isAbsolute(path)) throw new Error(`metadata.json names "${path}".`);
		const target = resolve(root, path);
		if (!target.startsWith(root + sep) || !existsSync(target) || !lstatSync(target).isFile()) {
			throw new Error(`metadata.json names "${path}", which is not a file in the export.`);
		}
	}
}

const EXPO_UPDATES_STAND_IN = `#!/usr/bin/env node
// Written by scripts/ota-publish.mjs: answers eas-cli with the export job's runtime.
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const args = process.argv.slice(2);
const platform = args[args.indexOf("--platform") + 1];
if (args[0] !== "runtimeversion:resolve" || !["ios", "android"].includes(platform)) {
	console.error("Invalid command: " + args.join(" "));
	process.exit(1);
}
process.stdout.write(readFileSync(join(__dirname, "..", "runtime-" + platform + ".json"), "utf8"));
`;

function excludeFromGit(root, dir) {
	const result = spawnSync("git", ["rev-parse", "--git-path", "info/exclude"], { cwd: root, encoding: "utf8" });
	if (result.status !== 0) throw new Error("The publish project must sit in a git checkout: eas-cli records its commit.");
	const exclude = resolve(root, result.stdout.trim());
	mkdirSync(resolve(exclude, ".."), { recursive: true });
	appendFileSync(exclude, `/${relative(root, dir).split(sep).join("/")}/\n`);
}

/**
 * Writes the project eas-cli publishes from. Without an export, a project
 * with only the identity, for reads such as `update:list` and `env:exec`.
 */
export function writeProject(root, dir, exportDir, platforms = []) {
	const out = resolve(root, dir);
	if (!out.startsWith(resolve(root) + sep)) throw new Error("The publish project must sit inside the checkout.");
	if (existsSync(out)) throw new Error(`${dir} already exists.`);
	const identity = trustedIdentity(root);
	const updates = join(out, "node_modules", "expo-updates");
	mkdirSync(join(updates, "bin"), { recursive: true });
	excludeFromGit(root, out);

	let config = {
		name: identity.slug,
		slug: identity.slug,
		owner: identity.owner,
		extra: { eas: { projectId: identity.projectId } },
		updates: { url: identity.updatesUrl },
	};
	if (exportDir) {
		if (!platforms.length || platforms.some((platform) => !PLATFORMS.has(platform))) {
			throw new Error(`Unknown platforms "${platforms.join(" ")}".`);
		}
		config = publishConfig(readJson(join(exportDir, "config.json")), identity);
		for (const platform of platforms) {
			writeJson(join(updates, `runtime-${platform}.json`), readRuntime(join(exportDir, `runtime-${platform}.json`), platform));
			const dist = join(exportDir, `dist-${platform}`);
			checkDist(dist, platform);
			cpSync(dist, join(out, `dist-${platform}`), { recursive: true });
		}
	}
	const version = expoUpdatesVersion(root);
	writeJson(join(out, "app.json"), { expo: config });
	cpSync(join(root, MOBILE, "eas.json"), join(out, "eas.json"));
	writeJson(join(out, "package.json"), {
		name: "fairway-ota-publish",
		private: true,
		dependencies: { "expo-updates": version },
	});
	writeJson(join(updates, "package.json"), { name: "expo-updates", version });
	writeFileSync(join(updates, "bin", "cli"), EXPO_UPDATES_STAND_IN);
	chmodSync(join(updates, "bin", "cli"), 0o755);
	return out;
}

function runCli() {
	const [command, ...args] = process.argv.slice(2);
	try {
		if (command === "public-env" && args.length === 1) {
			const values = publicEnv();
			if (!Object.keys(values).length) throw new Error("The EAS environment has no EXPO_PUBLIC_ values.");
			writeJson(args[0], values);
			console.log(`EXPO_PUBLIC_ values from EAS: ${Object.keys(values).sort().join(", ")}`);
			return;
		}
		if (command === "with-public-env" && args.length) {
			const env = { ...process.env, ...parsePublicEnv(process.env.PUBLIC_ENV), EXPO_NO_DOTENV: "1" };
			delete env.PUBLIC_ENV;
			const result = spawnSync(args[0], args.slice(1), { stdio: "inherit", env });
			if (result.error) throw result.error;
			process.exit(result.status ?? 1);
		}
		if (command === "project" && args.length >= 1 && args.length !== 2) {
			const [dir, exportDir, ...platforms] = args;
			writeProject(process.cwd(), dir, exportDir, platforms);
			return;
		}
		console.error(
			"Usage: node scripts/ota-publish.mjs <public-env <file> | with-public-env <cmd...> | project <dir> [<export-dir> <platform>...]>",
		);
		process.exit(1);
	} catch (error) {
		console.log(`::error::${String(error instanceof Error ? error.message : error).replace(/\r?\n/g, " ")}`);
		process.exit(1);
	}
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
	runCli();
}
