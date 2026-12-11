// @vitest-environment node
// Runs in the root Vitest suite (`pnpm test`), like the other script tests here.
//
// Mobile keeps three variants, each with one build (mobile-distribution 3.0,
// APP-1380): Dev (`development`), Preview (`preview-internal`, ad hoc) and
// Production (`production`, which TestFlight takes). No Test variant and no
// store-distribution `preview` profile.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import appConfig from "../app.config.ts";

const appRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const eas = JSON.parse(readFileSync(join(appRoot, "eas.json"), "utf8"));
const original = process.env.APP_VARIANT;

function configFor(variant) {
	if (variant === undefined) delete process.env.APP_VARIANT;
	else process.env.APP_VARIANT = variant;
	return appConfig({ config: { name: "", slug: "" } });
}

afterEach(() => {
	if (original === undefined) delete process.env.APP_VARIANT;
	else process.env.APP_VARIANT = original;
});

describe("eas.json build profiles", () => {
	it("has exactly development, preview-internal and production", () => {
		expect(Object.keys(eas.build).sort()).toEqual([
			"development",
			"preview-internal",
			"production",
		]);
	});

	it("uses no extends", () => {
		for (const profile of Object.values(eas.build)) {
			expect(profile).not.toHaveProperty("extends");
		}
	});

	it("keeps preview-internal an ad hoc Preview build on the preview channel", () => {
		expect(eas.build["preview-internal"]).toEqual({
			distribution: "internal",
			autoIncrement: true,
			channel: "preview",
			environment: "preview",
			android: { buildType: "apk" },
			env: {
				APP_VARIANT: "preview",
				SHARP_IGNORE_GLOBAL_LIBVIPS: "1",
				pnpm_config_verify_deps_before_run: "false",
			},
		});
	});

	it("submits only the production build", () => {
		expect(Object.keys(eas.submit)).toEqual(["production"]);
	});
});

describe("app.config.ts variants", () => {
	it.each([
		[
			undefined,
			"Fairway Dev",
			"fairway-dev",
			"com.appelent.fairway.dev",
			"-dev",
		],
		[
			"development",
			"Fairway Dev",
			"fairway-dev",
			"com.appelent.fairway.dev",
			"-dev",
		],
		[
			"preview",
			"Fairway Preview",
			"fairway-preview",
			"com.appelent.fairway.preview",
			"-preview",
		],
		["production", "Fairway", "fairway", "com.appelent.fairway", ""],
	])("APP_VARIANT=%s is %s", (variant, name, scheme, id, icon) => {
		const config = configFor(variant);
		expect(config.name).toBe(name);
		expect(config.scheme).toBe(scheme);
		expect(config.ios.bundleIdentifier).toBe(id);
		expect(config.android.package).toBe(id);
		expect(config.icon).toBe(`./assets/images/icon${icon}.png`);
		expect(config.android.adaptiveIcon.foregroundImage).toBe(
			`./assets/images/android-icon-foreground${icon}.png`,
		);
		expect(existsSync(join(appRoot, config.icon))).toBe(true);
	});

	it("rejects the removed Test variant", () => {
		expect(() => configFor("test")).toThrow('Unknown APP_VARIANT "test"');
	});

	it("ships no TEST icons", () => {
		expect(existsSync(join(appRoot, "assets/images/icon-test.png"))).toBe(
			false,
		);
		expect(
			existsSync(
				join(appRoot, "assets/images/android-icon-foreground-test.png"),
			),
		).toBe(false);
	});
});
