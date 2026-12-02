// CI and EAS builds (APP-1088, APP-1124): turn `allowBuilds` entries off in
// pnpm-workspace.yaml before `pnpm install`, for packages whose build script
// no CI job or app build needs.
//
//   node scripts/ci-skip-builds.mjs [--file <path>] [--if-listed] <package>...
//
// pnpm 11 reads `allowBuilds` only from pnpm-workspace.yaml (no env or CLI
// override), so `.github/actions/setup` edits the checkout's copy, and
// apps/mobile's `eas-build-pre-install` hook edits the EAS build's copy. Leave
// the edit in place for the whole job: with `verifyDepsBeforeRun: install`,
// restoring it makes the next `pnpm run` reinstall and run the script after
// all. EAS runs the hook as `pnpm run`, before node_modules exists, so
// eas.json sets `pnpm_config_verify_deps_before_run=false`; without it pnpm
// installs, and runs the build script, before the hook. `false` keeps the
// package listed, so the install does not fail with ERR_PNPM_IGNORED_BUILDS,
// and the lockfile and the runtime fingerprint stay the same. A job that
// checks out or installs another commit (mobile-runtime's base,
// mobile-update-production's soaked commit) edits that copy too, with
// `--if-listed`, because an older commit may not list the package. The EAS
// hook uses `--if-listed` as well, so it is a no-op on a copy CI already
// edited (`eas build --local` after `.github/actions/setup`).
// Only node built-ins: this runs before the install.
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Returns `workspaceYaml` with each named `allowBuilds: true` entry set to
 * `false`. Throws unless each name has exactly one such entry; with
 * `ifListed`, a name with no `true` entry is left alone instead.
 */
export function skipBuilds(workspaceYaml, packages, { ifListed = false } = {}) {
	const lines = workspaceYaml.split("\n");
	const start = lines.indexOf("allowBuilds:");
	if (start === -1) {
		if (ifListed) {
			console.log("No allowBuilds block; nothing to skip");
			return workspaceYaml;
		}
		throw new Error("pnpm-workspace.yaml has no allowBuilds");
	}
	let end = start + 1;
	while (end < lines.length && /^\s+\S/.test(lines[end])) end++;

	for (const name of packages) {
		const key = new RegExp(`^(\\s+)("${escape(name)}"|${escape(name)}):\\s*true\\b.*$`);
		const matches = [];
		for (let i = start + 1; i < end; i++) if (key.test(lines[i])) matches.push(i);
		if (matches.length === 0 && ifListed) {
			console.log(`allowBuilds lists no "${name}: true"; nothing to skip`);
			continue;
		}
		if (matches.length !== 1) {
			throw new Error(
				`allowBuilds has ${matches.length} "${name}: true" entries; expected 1. Update its callers (.github/actions/setup, apps/mobile eas-build-pre-install) when the ledger changes.`,
			);
		}
		const i = matches[0];
		lines[i] = lines[i].replace(key, "$1$2: false # skipped by scripts/ci-skip-builds.mjs (APP-1088)");
	}
	return lines.join("\n");
}

function escape(text) {
	return text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

// realpath: argv[1] keeps a symlinked path (macOS /var, $RUNNER_TEMP), the URL does not.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const args = process.argv.slice(2);
	let file = "pnpm-workspace.yaml";
	let ifListed = false;
	const packages = [];
	for (let i = 0; i < args.length; i++) {
		if (args[i] === "--file") file = args[++i];
		else if (args[i] === "--if-listed") ifListed = true;
		else packages.push(args[i]);
	}
	if (packages.length === 0 || !file) {
		console.error("Usage: node scripts/ci-skip-builds.mjs [--file <path>] [--if-listed] <package>...");
		process.exit(1);
	}
	const before = readFileSync(file, "utf8");
	const after = skipBuilds(before, packages, { ifListed });
	if (after !== before) {
		writeFileSync(file, after);
		console.log(`${file}: allowBuilds skips ${packages.join(", ")} for this job`);
	}
}
