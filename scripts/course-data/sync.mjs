/**
 * Sync the course catalog into a Convex deployment.
 *
 *   node scripts/course-data/sync.mjs [--run <function>] [convex flags…]
 *
 * 1. Writes every convex/catalog/geometry/<osmRelationId>.json into one JSON
 *    Lines file, one row per relation and hole.
 * 2. `convex import --table catalogGeometry --replace --yes` loads it. Safe:
 *    nothing references catalogGeometry ids, and Play never reads it.
 * 3. `convex run courseCatalog:sync` (or `--run <function>`, such as
 *    `seedPreview:seedPreview`) writes the courses and projects the geometry
 *    into holeGeometry.
 *
 * The geometry stays out of the functions bundle (APP-2063); the data comes
 * from the checked-out commit, with no network call beyond the deployment.
 * Other flags pass to both convex commands, so the target is chosen the same
 * way as theirs: the dev deployment by default, `--preview-name pr-<N>` with a
 * preview deploy key, or the deployment a CONVEX_DEPLOY_KEY names (CI's
 * production job). docs/runbooks/course-catalog.md.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dirname, "../..");
const catalogDir = join(root, "convex/catalog");
const geometryDir = join(catalogDir, "geometry");

const args = process.argv.slice(2);
const force = args.includes("--force");
const runFlag = args.indexOf("--run");
const fn = runFlag >= 0 ? args[runFlag + 1] : "courseCatalog:sync";
if (!fn || fn.startsWith("-")) {
	console.error("--run needs a function name, such as seedPreview:seedPreview");
	process.exit(1);
}
const target = args.filter(
	(arg, i) =>
		arg !== "--force" && (runFlag < 0 || (i !== runFlag && i !== runFlag + 1)),
);

/** Deterministic SHA-256 of the committed catalog, geometry and sync code. */
function computeCatalogHash() {
	const hash = createHash("sha256");
	const walk = (dir, prefix) => {
		for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
			a.name.localeCompare(b.name),
		)) {
			const rel = `${prefix}/${entry.name}`;
			const full = join(dir, entry.name);
			if (entry.isDirectory()) walk(full, rel);
			else if (
				!entry.name.endsWith(".test.ts") &&
				entry.name !== "geometry.files.ts" &&
				entry.name !== "LICENSE.md"
			) {
				hash.update(rel);
				hash.update("\0");
				hash.update(readFileSync(full));
				hash.update("\0");
			}
		}
	};
	walk(catalogDir, "convex/catalog");
	for (const rel of [
		"convex/courseCatalog.ts",
		"scripts/course-data/sync.mjs",
		"packages/core/src/geo.ts",
		"packages/core/src/hole-view.ts",
	]) {
		hash.update(rel);
		hash.update("\0");
		hash.update(readFileSync(join(root, rel)));
		hash.update("\0");
	}
	return hash.digest("hex");
}

/** One `catalogGeometry` row per hole of every geometry file. */
function catalogGeometryLines(dir) {
	const lines = [];
	for (const file of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
		const { osmRelationId, holes } = JSON.parse(readFileSync(join(dir, file), "utf8"));
		if (!Number.isInteger(osmRelationId) || `${osmRelationId}.json` !== file) {
			throw new Error(`${file}: osmRelationId ${osmRelationId} does not match the file name`);
		}
		for (const hole of holes) lines.push(JSON.stringify({ osmRelationId, ...hole }));
	}
	return lines;
}

function convex(...convexArgs) {
	const result = spawnSync("pnpm", ["exec", "convex", ...convexArgs, ...target], {
		cwd: root,
		stdio: "inherit",
	});
	if (result.status !== 0) {
		throw new Error(`convex ${convexArgs[0]} failed (exit ${result.status ?? result.signal}).`);
	}
}

function deployedCatalogHash() {
	const result = spawnSync(
		"pnpm",
		["exec", "convex", "run", "courseCatalog:catalogHash", ...target],
		{ cwd: root, encoding: "utf8" },
	);
	if (result.status !== 0) return null;
	try {
		const parsed = JSON.parse(result.stdout.trim());
		return typeof parsed === "string" ? parsed : null;
	} catch {
		return null;
	}
}

const hash = computeCatalogHash();
if (fn === "courseCatalog:sync" && !force && deployedCatalogHash() === hash) {
	console.log(`Course catalog unchanged (${hash.slice(0, 12)}); skipping import and sync.`);
	process.exit(0);
}

const lines = catalogGeometryLines(geometryDir);
const dir = mkdtempSync(join(tmpdir(), "catalog-geometry-"));
const file = join(dir, "catalogGeometry.jsonl");
try {
	writeFileSync(file, `${lines.join("\n")}\n`);
	console.log(`Importing ${lines.length} catalog geometry rows…`);
	convex("import", "--table", "catalogGeometry", "--replace", "--yes", file);
	if (fn === "courseCatalog:sync") {
		convex("run", fn, JSON.stringify({ catalogHash: hash }));
	} else {
		convex("run", fn);
	}
} catch (error) {
	console.error(error.message);
	process.exitCode = 1;
} finally {
	rmSync(dir, { recursive: true, force: true });
}
