// @vitest-environment node
// Runs in the root Vitest suite (`pnpm test`), like the other script tests here.
import { existsSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const targetsDir = join(
	dirname(fileURLToPath(import.meta.url)),
	"..",
	"targets",
);
const configs = readdirSync(targetsDir)
	.map((folder) => [folder, join(targetsDir, folder, "expo-target.config.js")])
	.filter(([, file]) => existsSync(file));

// EAS looks up a target's credentials by the sanitized product name that
// @bacons/apple-targets hands it, while the Xcode target keeps `name` as
// written. A hyphen makes the two differ and fails every EAS build.
describe("Apple target names", () => {
	it("finds the watch targets", () => {
		expect(configs.map(([folder]) => folder)).toEqual(
			expect.arrayContaining(["watch", "watch-widget"]),
		);
	});

	it.each(configs)(
		"targets/%s is named in letters and digits only",
		(_, file) => {
			const { name } = require(file)({
				name: "Fairway",
				icon: "./assets/icon.png",
				ios: { bundleIdentifier: "com.appelent.fairway" },
			});
			expect(name).toMatch(/^[A-Za-z0-9]+$/);
		},
	);
});
