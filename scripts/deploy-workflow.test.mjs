// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (name) => readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), "utf8");
const deploy = read("deploy.yml");

// APP-1750: staging and production share a Convex backend.
describe("deploy.yml queue", () => {
	it("runs one whole Deploy at a time and cancels nothing in progress", () => {
		expect(deploy).toMatch(/^concurrency:\n {2}group: deploy\n {2}cancel-in-progress: false$/m);
		expect(deploy.match(/^\s*concurrency:/gm)).toHaveLength(1);
	});

	it("calls no workflow that waits on the same queue", () => {
		const called = [...deploy.matchAll(/uses: \.\/\.github\/workflows\/(\S+)/g)].map((match) => match[1]);
		expect(new Set(called)).toEqual(new Set(["ci.yml", "deploy-web.yml", "mobile-update.yml"]));
		for (const name of called) expect(read(name), name).not.toMatch(/^\s*group: deploy$/m);
	});
});
