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
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dirname, "../..");
const geometryDir = join(root, "convex/catalog/geometry");

const args = process.argv.slice(2);
const runFlag = args.indexOf("--run");
const fn = runFlag >= 0 ? args[runFlag + 1] : "courseCatalog:sync";
if (!fn || fn.startsWith("-")) {
	console.error("--run needs a function name, such as seedPreview:seedPreview");
	process.exit(1);
}
const target = args.filter((_, i) => runFlag < 0 || (i !== runFlag && i !== runFlag + 1));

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

const lines = catalogGeometryLines(geometryDir);
const dir = mkdtempSync(join(tmpdir(), "catalog-geometry-"));
const file = join(dir, "catalogGeometry.jsonl");
try {
	writeFileSync(file, `${lines.join("\n")}\n`);
	console.log(`Importing ${lines.length} catalog geometry rows…`);
	convex("import", "--table", "catalogGeometry", "--replace", "--yes", file);
	convex("run", fn);
} catch (error) {
	console.error(error.message);
	process.exitCode = 1;
} finally {
	rmSync(dir, { recursive: true, force: true });
}
