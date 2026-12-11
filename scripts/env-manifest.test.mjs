// @vitest-environment node
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
	applyEnvironment,
	loadEnvironmentManifest,
	parseEnvText,
	renderGeneratedEnv,
} from "./lib/env/index.mjs";

// APP-1543: `convex-deployment` is declared, so it raises no standing warning,
// but its Infisical value never reaches .env.local, where a cloud deployment
// makes the local Convex guard deny every anonymous command.
const manifest = await loadEnvironmentManifest(fileURLToPath(new URL("..", import.meta.url)));

async function applyLocal(existing) {
	const root = mkdtempSync(join(tmpdir(), "fairway-env-"));
	const file = join(root, ".env.local");
	if (existing) writeFileSync(file, renderGeneratedEnv("@appelent/dev env apply local", existing));
	const fairway = { "convex-deployment": "dev:from-infisical" };
	const values = Object.fromEntries(
		manifest.ENTRIES.map((entry) => [entry.infisicalKey, `value-of-${entry.infisicalKey}`]),
	);
	const { findings } = await applyEnvironment({
		root,
		manifest,
		environment: "local",
		source: {
			values: { ...values, ...fairway },
			folders: { "/": {}, "/fairway": fairway },
			overrides: [],
		},
		options: { only: "file" },
	});
	return { findings, written: parseEnvText(readFileSync(file, "utf8")) };
}

describe("convex-deployment in env.manifest.ts", () => {
	it("is declared, and not written to a fresh .env.local", async () => {
		const { findings, written } = await applyLocal();
		expect(findings.filter((finding) => finding.level !== "note")).toEqual([]);
		expect(written.VITE_CONVEX_URL).toBe("value-of-convex-url");
		expect(written).not.toHaveProperty("CONVEX_DEPLOYMENT");
	});

	it("keeps the deployment `convex dev` selected", async () => {
		const { written } = await applyLocal({ CONVEX_DEPLOYMENT: "anonymous:local-test" });
		expect(written.VITE_CONVEX_URL).toBe("value-of-convex-url");
		expect(written.CONVEX_DEPLOYMENT).toBe("anonymous:local-test");
	});
});
