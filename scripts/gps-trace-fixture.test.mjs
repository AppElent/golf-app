// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { parseArgs } from "./gps-trace-fixture.mjs";

const script = fileURLToPath(new URL("./gps-trace-fixture.mjs", import.meta.url));
const sample = fileURLToPath(
	new URL("../packages/core/src/__fixtures__/gps-trace-sample.jsonl", import.meta.url),
);

let out;
afterEach(() => {
	if (out) rmSync(out, { recursive: true, force: true });
});

// Run as a user would, in Node itself: the script loads core's TypeScript.
const run = (...args) =>
	execFileSync(process.execPath, [script, ...args], { encoding: "utf8", stdio: "pipe" });

describe("gps-trace-fixture", () => {
	it("turns the sample export into a fixture and a README without hand edits", () => {
		out = mkdtempSync(join(tmpdir(), "gps-trace-"));
		run(sample, "--out", out);
		const fixture = JSON.parse(
			readFileSync(join(out, "2026-12-28-golfbaan-sample.json"), "utf8"),
		);
		expect(fixture.format).toBe("fairway-gps-trace-fixture");
		expect(fixture.fixes).toHaveLength(12);
		expect(fixture.shots).toHaveLength(4);
		expect(JSON.stringify(fixture)).not.toContain("r_sample");
		const readme = readFileSync(join(out, "2026-12-28-golfbaan-sample.md"), "utf8");
		expect(readme).toContain("# Golfbaan Sample, 2026-12-28");
		expect(readme).toContain("Marked shots: 4 (per hole, from 1: 1: 3, 2: 1)");
		expect(readme).toContain("Lines skipped when reading the export: 1");
	});

	it("reads every input, with or without --out", () => {
		expect(parseArgs(["a.jsonl"])).toEqual({ inputs: ["a.jsonl"], out: undefined });
		expect(parseArgs(["a.jsonl", "b.jsonl"])?.inputs).toEqual(["a.jsonl", "b.jsonl"]);
		expect(parseArgs(["--out", "dir", "a.jsonl"])).toEqual({ inputs: ["a.jsonl"], out: "dir" });
		expect(parseArgs(["a.jsonl", "--out", "dir"])).toEqual({ inputs: ["a.jsonl"], out: "dir" });
		expect(parseArgs([])).toBeNull();
		expect(parseArgs(["a.jsonl", "--out"])).toBeNull();
		expect(parseArgs(["--out", "dir"])).toBeNull();
	});

	it("never overwrites a fixture", () => {
		out = mkdtempSync(join(tmpdir(), "gps-trace-"));
		run(sample, "--out", out);
		expect(() => run(sample, "--out", out)).toThrow(/not overwriting/);
	});
});
