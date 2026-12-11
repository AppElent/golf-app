// @vitest-environment node
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

// APP-1557: `t3.json` is what "Import from t3.json" copies into the T3 project.
// `appelent.json` selects a cloud backend, so the command must opt out of it or
// every new worktree costs one Convex deployment.
const root = fileURLToPath(new URL("..", import.meta.url));
const { scripts } = JSON.parse(readFileSync(new URL("../t3.json", import.meta.url), "utf8"));
const action = scripts.find(({ name }) => name === "Prepare worktree");

it("prepares a new worktree before the thread starts, and never stops it", () => {
	expect(action).toMatchObject({ runOnWorktreeCreate: true, async: false });
	expect(action.command).toMatch(/ \|\| true$/);
});

it("plans no Convex deployment for the worktree", () => {
	// Always a dry run, also when the command loses its `|| true`.
	const command = `${action.command.replace(/ \|\| true$/, "")} --dry-run`;
	const { status, stdout } = spawnSync("bash", ["-c", command], { cwd: root, encoding: "utf8" });
	expect(status).toBe(0);
	expect(stdout).toContain("write local environment files");
	expect(stdout).not.toContain("backend");
});
